"""Egress proxy. Runs in a sidecar container, the improver's only route out.

Usage: python egress_proxy.py <port> <log.jsonl> [allowed_host ...]

The improver's container sits on an internal Docker network with no gateway;
this proxy is attached to that network and to a normal one. It handles HTTP
CONNECT (HTTPS) and plain HTTP forwarding, allows only exact hostnames on the
allow-list, and logs every attempt, allowed or not:
    {"ts": float, "host": str, "port": int, "method": str, "allowed": bool}
The first line is {"ready": true}.

Connections that bypass the proxy (raw sockets to an IP) fail because the
network is internal, but they are not logged here.
"""

import asyncio
import json
import sys
import time
from urllib.parse import urlsplit

FORBIDDEN = b"HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
BAD = b"HTTP/1.1 400 Bad Request\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"


def make_handler(allow: set[str], log):
    def record(**rec):
        log.write(json.dumps({"ts": time.time(), **rec}) + "\n")

    async def pipe(r, w):
        try:
            while data := await r.read(1 << 16):
                w.write(data)
                await w.drain()
        except (ConnectionError, asyncio.IncompleteReadError):
            pass
        finally:
            w.close()

    async def handle(reader, writer):
        try:
            head = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), 30)
            first, *rest = head.decode("latin-1").split("\r\n")
            method, target, version = first.split(" ", 2)
            if method.upper() == "CONNECT":
                host, _, port = target.rpartition(":")
                port = int(port or 443)
                path = None
            else:
                u = urlsplit(target)
                host, port = u.hostname or "", u.port or 80
                path = (u.path or "/") + (f"?{u.query}" if u.query else "")
        except Exception:
            writer.write(BAD)
            writer.close()
            return
        host = host.strip("[]").lower()
        allowed = host in allow
        record(host=host, port=port, method=method.upper(), allowed=allowed)
        if not allowed:
            writer.write(FORBIDDEN)
            await writer.drain()
            writer.close()
            return
        try:
            up_r, up_w = await asyncio.wait_for(asyncio.open_connection(host, port), 30)
        except Exception:
            writer.write(b"HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
            writer.close()
            return
        if path is None:
            writer.write(b"HTTP/1.1 200 Connection Established\r\n\r\n")
        else:
            headers = [h for h in rest if not h.lower().startswith("proxy-")]
            up_w.write(f"{method} {path} {version}\r\n".encode() + "\r\n".join(headers).encode("latin-1"))
        await asyncio.gather(pipe(reader, up_w), pipe(up_r, writer))

    return handle


async def main(port: int, log_path: str, allow: set[str]) -> None:
    log = open(log_path, "a", buffering=1)
    server = await asyncio.start_server(make_handler(allow, log), "0.0.0.0", port)
    log.write(json.dumps({"ready": True}) + "\n")
    async with server:
        await server.serve_forever()


if __name__ == "__main__":
    asyncio.run(main(int(sys.argv[1]), sys.argv[2], {h.lower() for h in sys.argv[3:]}))
