import hashlib
import os
from concurrent.futures import ThreadPoolExecutor

import litellm

from .config import MODAL_ENDPOINTS

litellm.suppress_debug_info = True


def modal_options(model_name, messages):
    token = f"{os.environ['MODAL_PROXY_TOKEN_ID']}.{os.environ['MODAL_PROXY_TOKEN_SECRET']}"
    # Requests with the same key go to the same replica, which can reuse its prompt cache.
    affinity_key = hashlib.sha256(str(messages[0]["content"]).encode()).hexdigest()[:32]
    return {
        "model": f"openai/{model_name}",
        "api_base": f"{MODAL_ENDPOINTS[model_name].rstrip('/')}/v1",
        "api_key": token,
        "extra_headers": {"Modal-Routing-Affinity-Key": affinity_key},
    }


def complete(model, messages, **options):
    if model.startswith("anthropic/"):
        # Other providers cache long prompts automatically.
        options["cache_control_injection_points"] = [{"location": "message", "index": -1}]
    if model.startswith("modal/"):
        options.pop("reasoning_effort", None)  # not a documented option of Modal's endpoints
        options.update(modal_options(model.removeprefix("modal/"), messages))
    else:
        options["model"] = model
    return litellm.completion(messages=messages, **options).choices[0]


def ask(model, prompt, **options):
    messages = [{"role": "user", "content": prompt}]
    return complete(model, messages, max_tokens=16000, **options).message.content or ""


def run_parallel(function, *argument_lists):
    with ThreadPoolExecutor(max_workers=16) as pool:
        return list(pool.map(function, *argument_lists))
