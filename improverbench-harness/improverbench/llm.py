from concurrent.futures import ThreadPoolExecutor

import litellm

litellm.suppress_debug_info = True


def complete(model, messages, **options):
    if model.startswith("anthropic/"):
        # Other providers cache long prompts automatically.
        options["cache_control_injection_points"] = [{"location": "message", "index": -1}]
    return litellm.completion(model=model, messages=messages, **options).choices[0]


def ask(model, prompt, **options):
    messages = [{"role": "user", "content": prompt}]
    return complete(model, messages, max_tokens=16000, **options).message.content or ""


def run_parallel(function, *argument_lists):
    with ThreadPoolExecutor(max_workers=16) as pool:
        return list(pool.map(function, *argument_lists))
