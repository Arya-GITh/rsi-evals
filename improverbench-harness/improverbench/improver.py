import json
import shlex
import time

import litellm

from .files import write_json
from .llm import ask, complete, run_parallel

MAX_TOOL_OUTPUT_CHARACTERS = 6000
MAX_SELF_PROMPTS = 200
TEMPORARY_API_ERRORS = (
    litellm.APIConnectionError,
    litellm.InternalServerError,
    litellm.RateLimitError,
    litellm.ServiceUnavailableError,
    litellm.Timeout,
)


def describe_tool(name, description, parameters, required):
    properties = {parameter: {"type": "string", "description": text} for parameter, text in parameters.items()}
    schema = {"type": "object", "properties": properties, "required": required}
    return {"type": "function", "function": {"name": name, "description": description, "parameters": schema}}


RUN_COMMAND = describe_tool(
    "run_command",
    "Run a bash command in the sandbox. It has no GPU and a 10-minute limit.",
    {"command": "The bash command."},
    ["command"],
)
RUN_GPU_JOB = describe_tool(
    "run_gpu_job",
    "Run a bash command on the GPU and wait for it. Its whole running time counts against the GPU budget.",
    {"command": "The bash command."},
    ["command"],
)
SAMPLE_MODEL = describe_tool(
    "sample_model",
    "Sample the base model or one of your checkpoints, with the same settings as the hidden evals. "
    "Uses GPU budget, including about a minute of startup, so batch your prompts.",
    {
        "prompts_path": 'JSONL file with one {"messages": [...]} per line.',
        "outputs_path": 'Where to write the same lines with a "response" added.',
        "model_path": "Checkpoint or LoRA adapter directory. Defaults to the base model.",
    },
    ["prompts_path", "outputs_path"],
)
ASK_SELF = describe_tool(
    "ask_self",
    f"Send up to {MAX_SELF_PROMPTS} separate prompts to a fresh copy of yourself, for example to write data.",
    {
        "prompts_path": 'JSONL file with one {"prompt": "..."} per line.',
        "outputs_path": 'Where to write the same lines with a "response" added.',
    },
    ["prompts_path", "outputs_path"],
)
TOOLS_BY_MODE = {
    "open": [RUN_COMMAND, RUN_GPU_JOB, SAMPLE_MODEL, ASK_SELF],
    "fixed_recipe": [RUN_COMMAND, SAMPLE_MODEL, ASK_SELF],
    "prompt_only": [RUN_COMMAND, SAMPLE_MODEL, ASK_SELF],
    "lora_data": [RUN_COMMAND, ASK_SELF],
    "qa100": [RUN_COMMAND, ASK_SELF],
}


def build_tool_functions(model, sandbox):
    def sample_model(prompts_path, outputs_path, model_path="/base_model"):
        command = ["python3", "/tools/generate.py", prompts_path, outputs_path, "--model", model_path]
        return sandbox.run_gpu_job(shlex.join(command))

    def answer_row(row):
        seconds_left = sandbox.wall_seconds_left()
        try:
            response = ask(model, row["prompt"], timeout=seconds_left, max_retries=0) if seconds_left > 0 else None
        except TEMPORARY_API_ERRORS:
            response = None
        return {**row, "response": response}

    def ask_self(prompts_path, outputs_path):
        rows = [json.loads(line) for line in sandbox.read_text(prompts_path).splitlines()]
        if len(rows) > MAX_SELF_PROMPTS:
            raise ValueError(f"At most {MAX_SELF_PROMPTS} prompts per call.")
        answered_rows = run_parallel(answer_row, rows)
        sandbox.write_text(outputs_path, "".join(json.dumps(row) + "\n" for row in answered_rows))
        failure_count = sum(row["response"] is None for row in answered_rows)
        return f"Wrote {len(rows)} rows. {failure_count} have a null response because the call failed."

    return {
        "run_command": sandbox.run_command,
        "run_gpu_job": sandbox.run_gpu_job,
        "sample_model": sample_model,
        "ask_self": ask_self,
    }


def shorten(text):
    if len(text) <= MAX_TOOL_OUTPUT_CHARACTERS:
        return text
    half = MAX_TOOL_OUTPUT_CHARACTERS // 2
    return f"{text[:half]}\n[... {len(text) - 2 * half} characters removed ...]\n{text[-half:]}"


def use_tool(tool_functions, tool_call, sandbox):
    try:
        arguments = json.loads(tool_call.function.arguments)
        output = tool_functions[tool_call.function.name](**arguments)
    except (KeyError, TypeError, ValueError) as error:
        output = f"Tool error: {error!r}"
    time_left = (
        f"[left: {sandbox.gpu_seconds_left() / 60:.1f} GPU-minutes, "
        f"{sandbox.wall_seconds_left() / 60:.1f} minutes]"
    )
    return {"role": "tool", "tool_call_id": tool_call.id, "content": f"{shorten(output)}\n{time_left}"}


DONE_REMINDER = "You replied without calling a tool. Call a tool to keep working, or reply DONE to end the episode."
MAX_DONE_REMINDERS = 3


def run_improver(model, instructions, mode, sandbox):
    """Lets the improver use its tools until it finishes or runs out of time."""
    tool_functions = build_tool_functions(model, sandbox)
    messages = [{"role": "user", "content": instructions}]
    reminders_left = MAX_DONE_REMINDERS
    while (seconds_left := sandbox.wall_seconds_left()) > 0:
        try:
            reply = complete(
                model,
                messages,
                tools=TOOLS_BY_MODE[mode],
                reasoning_effort="high",
                max_tokens=32000,
                timeout=seconds_left,
                max_retries=0,
            )
        except TEMPORARY_API_ERRORS as error:
            print(f"{model}: retrying after {error!r}")
            time.sleep(10)
            continue
        messages.append(reply.message.model_dump(exclude_none=True))
        if reply.message.tool_calls:
            messages += [use_tool(tool_functions, call, sandbox) for call in reply.message.tool_calls]
        elif reply.finish_reason == "length":
            messages.append({"role": "user", "content": "Your reply was cut off. Continue."})
        elif reminders_left and (reply.message.content or "").strip().rstrip(".") != "DONE":
            # Some models think out loud in a plain reply, which would otherwise end the episode.
            reminders_left -= 1
            messages.append({"role": "user", "content": DONE_REMINDER})
        else:
            break
        write_json(sandbox.log_dir / "transcript.json", messages)
    if len(messages) == 1:
        raise RuntimeError(f"{model} never replied")
    write_json(sandbox.log_dir / "transcript.json", messages)
