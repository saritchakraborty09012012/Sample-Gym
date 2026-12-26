"""Localhost client for the project's background Blender MCP server (inside installed Blender).

Usage:
  python blender/scripts/mcp_client.py info
  python blender/scripts/mcp_client.py exec path/to/script.py [timeout]
  python blender/scripts/mcp_client.py capability '{"capability":"blender.get_scene","payload":{}}'

Port defaults to 9877 (T3_BLENDER_MCP_PORT); uses JSON-line protocol compatible with the Blender MCP addon.
"""
import json
import os
import socket
import sys
import time


HOST = "127.0.0.1"
PORT = int(os.environ.get("T3_BLENDER_MCP_PORT", "9877"))


def call(request, host=HOST, port=PORT, timeout=600):
    payload = (json.dumps(request, ensure_ascii=False) + "\n").encode("utf-8")
    with socket.create_connection((host, port), timeout=10) as sock:
        sock.settimeout(timeout)
        sock.sendall(payload)
        chunks = []
        while True:
            try:
                chunk = sock.recv(65536)
            except socket.timeout:
                break
            if not chunk:
                break
            chunks.append(chunk)
            if b"\n" in chunk:
                break
    raw = b"".join(chunks).decode("utf-8", errors="replace").strip()
    if not raw:
        raise RuntimeError("Empty response from Blender MCP socket server")
    return json.loads(raw)


def execute_code(code, timeout=300, path=None):
    payload = {"code": code, "timeout": timeout}
    if path:
        payload["path"] = path
    return call({"capability": "blender.execute_script", "payload": payload}, timeout=timeout + 60)


def run_file(path, timeout=300):
    with open(path, "r", encoding="utf-8") as handle:
        code = handle.read()
    started = time.time()
    response = execute_code(code, timeout=timeout, path=os.path.abspath(path))
    return response, round(time.time() - started, 2)


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(2)
    cmd = sys.argv[1]
    if cmd == "info":
        print(json.dumps(call({"capability": "blender.get_scene", "payload": {}}), indent=2)[:4000])
    elif cmd == "ping":
        print(json.dumps(call({"capability": "blender.ping", "payload": {}}), indent=2))
    elif cmd == "exec":
        path = sys.argv[2]
        timeout = int(sys.argv[3]) if len(sys.argv) > 3 else 300
        response, elapsed = run_file(path, timeout=timeout)
        print(json.dumps(response, ensure_ascii=False, indent=2)[:16000])
        print(f"[elapsed {elapsed}s]", file=sys.stderr)
        ok = bool(response.get("ok"))
        sys.exit(0 if ok else 1)
    elif cmd == "capability":
        req = json.loads(sys.argv[2])
        print(json.dumps(call(req), indent=2))
    else:
        print(__doc__)
        sys.exit(2)


if __name__ == "__main__":
    main()
