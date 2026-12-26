import os as _os
_p = _os.path.join(_os.path.dirname(__file__), "_runner.py")
exec(compile(open(_p, encoding="utf-8").read(), _p, "exec"), {"RUN_KEY": "bench_dumbbell", "RUN_KIND": "equipment", "__file__": _p, "__name__": "__main__"})
