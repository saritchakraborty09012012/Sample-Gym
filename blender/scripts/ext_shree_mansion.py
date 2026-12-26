import os as _os
_p = _os.path.join(_os.path.dirname(__file__), "_runner.py")
exec(compile(open(_p, encoding="utf-8").read(), _p, "exec"), {"RUN_KEY": "shree_mansion", "RUN_KIND": "exterior", "__file__": _p, "__name__": "__main__"})
