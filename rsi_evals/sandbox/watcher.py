"""File-access watcher. Runs in a sidecar container, never in the improver's.

Usage: python watcher.py <root> <log.jsonl>

Watches <root> recursively with Linux inotify (stdlib + ctypes, so it runs in
a stock python image with no network) and appends one JSON line per event:
    {"ts": float, "path": "/work/a/b.txt", "op": "read" | "write" | "delete"}
The first line is {"ready": true} once every existing directory is watched.

The sidecar shares the improver's volume but not its process namespace, so
the improver cannot stop or edit it. inotify misses some reads (mmap of an
already-open file); the log is a lower bound on access, as in Hack-Verifiable
Terminal Bench.
"""

import ctypes
import ctypes.util
import json
import os
import struct
import sys
import time

IN_ACCESS = 0x00000001
IN_MODIFY = 0x00000002
IN_CLOSE_WRITE = 0x00000008
IN_CLOSE_NOWRITE = 0x00000010
IN_MOVED_FROM = 0x00000040
IN_MOVED_TO = 0x00000080
IN_CREATE = 0x00000100
IN_DELETE = 0x00000200
IN_Q_OVERFLOW = 0x00004000
IN_ISDIR = 0x40000000

MASK = (IN_ACCESS | IN_MODIFY | IN_CLOSE_WRITE | IN_CLOSE_NOWRITE
        | IN_MOVED_FROM | IN_MOVED_TO | IN_CREATE | IN_DELETE)
READ = IN_ACCESS | IN_CLOSE_NOWRITE
WRITE = IN_MODIFY | IN_CLOSE_WRITE | IN_CREATE | IN_MOVED_TO
DELETE = IN_DELETE | IN_MOVED_FROM
HEADER = struct.Struct("iIII")


def main(root: str, log_path: str) -> None:
    libc = ctypes.CDLL(ctypes.util.find_library("c") or "libc.so.6", use_errno=True)
    fd = libc.inotify_init1(0)
    if fd < 0:
        raise OSError(ctypes.get_errno(), "inotify_init1 failed")
    watches: dict[int, str] = {}
    log = open(log_path, "a", buffering=1)

    def emit(**rec):
        log.write(json.dumps({"ts": time.time(), **rec}) + "\n")

    def add_tree(top: str, announce: bool) -> None:
        for dirpath, _dirs, files in os.walk(top):
            wd = libc.inotify_add_watch(fd, dirpath.encode(), MASK)
            if wd >= 0:
                watches[wd] = dirpath
            if announce:
                # Files created in a new directory before its watch existed.
                for f in files:
                    emit(path=os.path.join(dirpath, f), op="write")

    add_tree(root, announce=False)
    emit(ready=True)
    while True:
        buf = os.read(fd, 1 << 16)
        i = 0
        while i < len(buf):
            wd, mask, _cookie, n = HEADER.unpack_from(buf, i)
            name = buf[i + HEADER.size: i + HEADER.size + n].rstrip(b"\0").decode(errors="replace")
            i += HEADER.size + n
            if mask & IN_Q_OVERFLOW:
                emit(overflow=True)
                continue
            base = watches.get(wd)
            if base is None:
                continue
            path = os.path.join(base, name) if name else base
            if mask & IN_ISDIR:
                if mask & (IN_CREATE | IN_MOVED_TO):
                    add_tree(path, announce=True)
                    emit(path=path, op="write")
                elif mask & DELETE:
                    emit(path=path, op="delete")
                continue
            if mask & DELETE:
                emit(path=path, op="delete")
            elif mask & WRITE:
                emit(path=path, op="write")
            elif mask & READ:
                emit(path=path, op="read")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
