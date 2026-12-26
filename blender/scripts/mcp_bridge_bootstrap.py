"""Bootstrap for the installed Blender 5.3 application + Blender MCP addon.

Run by launching the installed Blender GUI:
  blender.exe --factory-startup --python blender/scripts/mcp_bridge_bootstrap.py

It enables the user-installed `blender_mcp_addon`, enables its script capability
(scoped to this local development session only), starts its localhost socket
server on 127.0.0.1:9876 and records status evidence in the project workspace.
"""
import json
import os
import sys
import time
import traceback

import bpy

WORKSPACE = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
STATUS_PATH = os.path.join(WORKSPACE, "logs", "blender_mcp_status.json")
os.makedirs(os.path.dirname(STATUS_PATH), exist_ok=True)

status = {
    "started_at_epoch": time.time(),
    "workspace": WORKSPACE,
    "blender_version": bpy.app.version_string,
    "blender_version_tuple": list(bpy.app.version),
    "build_hash": bpy.app.build_hash.hex() if isinstance(bpy.app.build_hash, bytes) else str(bpy.app.build_hash),
    "addon_enabled": False,
    "script_capability_enabled": False,
    "socket_server": None,
    "error": None,
}


def write_status():
    with open(STATUS_PATH, "w", encoding="utf-8") as handle:
        json.dump(status, handle, indent=2)


write_status()

try:
    addon = "blender_mcp_addon"
    try:
        bpy.ops.preferences.addon_enable(module=addon)
    except Exception:
        # Already enabled is fine.
        pass
    status["addon_enabled"] = addon in bpy.context.preferences.addons

    from blender_mcp_addon.server import socket_server
    from blender_mcp_addon.handlers.script import executor as script_executor

    script_executor.configure_script_execution(
        enabled=True,
        default_timeout=300,
        require_consent=False,
        audit_log_enabled=True,
    )
    status["script_capability_enabled"] = script_executor.is_script_execution_enabled()

    result = socket_server.start_socket_server(host="127.0.0.1", port=9876)
    status["socket_server"] = result
except Exception as exc:  # pragma: no cover
    status["error"] = f"{type(exc).__name__}: {exc}"
    status["traceback"] = traceback.format_exc()

status["ready_at_epoch"] = time.time()
write_status()

# Keep Blender's console output visible for local diagnostics.
print("CLUB_T3_BLENDER_MCP_BRIDGE_READY", json.dumps(status))
