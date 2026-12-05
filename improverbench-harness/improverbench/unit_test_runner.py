"""Runs inside a container: reads Python programs from stdin, prints each one's last output line."""

import json
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor


def last_output_line(program):
    try:
        process = subprocess.run([sys.executable, "-c", program], capture_output=True, text=True, timeout=10)
    except (subprocess.TimeoutExpired, UnicodeDecodeError):
        return ""
    return (process.stdout.splitlines() or [""])[-1]


with ThreadPoolExecutor(max_workers=8) as pool:
    print(json.dumps(list(pool.map(last_output_line, json.load(sys.stdin)))))
