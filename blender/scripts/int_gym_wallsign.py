import os as _os
_p = _os.path.join(_os.path.dirname(__file__), "_runner.py")
exec(compile(open(_p, encoding="utf-8").read(), _p, "exec"), {"RUN_KEY": "gym_wallsign", "RUN_KIND": "interior", "__file__": _p, "__name__": "__main__"})
