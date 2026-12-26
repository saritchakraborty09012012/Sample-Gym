"""Background Blender MCP-compatible server.

Runs INSIDE the installed Blender application (not pip `bpy`), started with:
  blender.exe --background --factory-startup --python blender/scripts/mcp_bg_server.py

It exposes the same JSON-line capability protocol as the installed Blender MCP
addon (`blender.get_scene`, `blender.execute_script`, ...) on 127.0.0.1:9877 so
the project can be driven headlessly in the background with no visible window.
Every request/response pair is appended to blender/scripts/_rpc_audit.jsonl.
"""
import io
import json
import os
import sys
import time
import traceback

import bpy

WORKSPACE = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
HOST = "127.0.0.1"
PORT = int(os.environ.get("T3_BLENDER_MCP_PORT", "9877"))
LOG_DIR = os.path.join(WORKSPACE, "logs")
STATUS_PATH = os.path.join(LOG_DIR, "blender_mcp_status.json")
AUDIT_PATH = os.path.join(WORKSPACE, "blender", "scripts", "_rpc_audit.jsonl")
os.makedirs(LOG_DIR, exist_ok=True)


def now():
    return time.time()


def write_status(state, extra=None):
    data = {
        "transport": "background Blender MCP-compatible socket server (inside installed blender.exe)",
        "state": state,
        "updated_at_epoch": now(),
        "host": HOST,
        "port": PORT,
        "pid": os.getpid(),
        "blender_version": bpy.app.version_string,
        "blender_version_tuple": list(bpy.app.version),
        "build_hash": str(bpy.app.build_hash),
        "background": bool(bpy.app.background),
        "workspace": WORKSPACE,
    }
    if extra:
        data.update(extra)
    with open(STATUS_PATH, "w", encoding="utf-8") as handle:
        json.dump(data, handle, indent=2)


def audit(entry):
    try:
        with open(AUDIT_PATH, "a", encoding="utf-8") as handle:
            handle.write(json.dumps(entry, ensure_ascii=False)[:2000] + "\n")
    except Exception:
        pass


def scene_info():
    scene = bpy.context.scene
    stats = {
        "scene_name": scene.name,
        "object_count": len(scene.objects),
        "mesh_objects": sum(1 for o in scene.objects if o.type == "MESH"),
        "vertex_count": sum(len(o.data.vertices) for o in scene.objects if o.type == "MESH" and o.data),
        "face_count": sum(len(o.data.polygons) for o in scene.objects if o.type == "MESH" and o.data),
    }
    return {
        "stats": stats,
        "render": {
            "engine": scene.render.engine,
            "resolution": [scene.render.resolution_x, scene.render.resolution_y],
        },
        "timeline": {
            "frame_current": scene.frame_current,
            "frame_start": scene.frame_start,
            "frame_end": scene.frame_end,
        },
        "version": {
            "blender_version": list(bpy.app.version),
            "blender_version_string": bpy.app.version_string,
            "build_hash": str(bpy.app.build_hash),
        },
        "background": bool(bpy.app.background),
    }


def execute_script(payload):
    code = payload.get("code")
    if code is None and payload.get("path"):
        with open(payload["path"], "r", encoding="utf-8") as handle:
            code = handle.read()
    if not isinstance(code, str) or not code.strip():
        return {"ok": False, "result": None, "error": {"code": "invalid_params", "message": "code or path required"}}
    stdout = io.StringIO()
    stderr = io.StringIO()
    old_out, old_err = sys.stdout, sys.stderr
    return_value = None
    error = None
    started = time.perf_counter()
    try:
        sys.stdout, sys.stderr = stdout, stderr
        globals_dict = {"bpy": bpy, "__name__": "__main__", "__file__": payload.get("path") or "<mcp-script>"}
        try:
            return_value = eval(compile(code, payload.get("path") or "<mcp-script>", "eval"), globals_dict)
        except SyntaxError:
            exec(compile(code, payload.get("path") or "<mcp-script>", "exec"), globals_dict)
            return_value = globals_dict.get("_result")
    except Exception as exc:  # keep server alive
        error = {"code": "execution_error", "message": f"{type(exc).__name__}: {exc}", "traceback": traceback.format_exc()}
    finally:
        sys.stdout, sys.stderr = old_out, old_err
    try:
        json.dumps(return_value)
    except Exception:
        return_value = str(return_value)
    if error:
        return {"ok": False, "result": None, "error": error}
    return {
        "ok": True,
        "error": None,
        "result": {
            "success": True,
            "return_value": return_value,
            "output": (stdout.getvalue() + stderr.getvalue())[:20000],
            "execution_time_ms": round((time.perf_counter() - started) * 1000, 2),
        },
    }


def dispatch(request):
    started = time.perf_counter()
    capability = request.get("capability") if isinstance(request, dict) else None
    payload = request.get("payload") if isinstance(request, dict) else None
    if payload is None:
        payload = {}
    if capability == "blender.get_scene":
        response = {"ok": True, "result": scene_info(), "error": None}
    elif capability == "blender.execute_script":
        response = execute_script(payload)
    elif capability == "blender.ping":
        response = {"ok": True, "result": {"pong": True, "blender_version": bpy.app.version_string}, "error": None}
    else:
        response = {"ok": False, "result": None, "error": {"code": "unsupported_capability", "message": str(capability)}}
    response["timing_ms"] = round((time.perf_counter() - started) * 1000, 2)
    return response


def serve():
    import socket

    server = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    server.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    server.bind((HOST, PORT))
    server.listen(8)
    write_status("ready")
    print(f"T3_BLENDER_MCP_BG_READY port={PORT} blender={bpy.app.version_string} pid={os.getpid()}", flush=True)
    while True:
        conn, _addr = server.accept()
        try:
            conn.settimeout(10.0)
            data = b""
            while b"\n" not in data and len(data) < 8_000_000:
                chunk = conn.recv(65536)
                if not chunk:
                    break
                data += chunk
            raw = data.decode("utf-8", errors="replace").strip()
            if raw:
                try:
                    request = json.loads(raw)
                    audit({"at": now(), "capability": request.get("capability"), "code_len": len(str((request.get("payload") or {}).get("code", ""))), "path": (request.get("payload") or {}).get("path")})
                    response = dispatch(request)
                except Exception as exc:
                    response = {"ok": False, "result": None, "error": {"code": "server_error", "message": str(exc), "traceback": traceback.format_exc()}}
                conn.settimeout(60.0)
                conn.sendall((json.dumps(response, ensure_ascii=False) + "\n").encode("utf-8"))
        except Exception as exc:
            print("T3_BG_SERVER_CONN_ERROR", repr(exc), flush=True)
        finally:
            try:
                conn.close()
            except Exception:
                pass


if __name__ == "__main__":
    write_status("starting")
    try:
        serve()
    except Exception as exc:
        write_status("crashed", {"error": f"{type(exc).__name__}: {exc}"})
        raise
