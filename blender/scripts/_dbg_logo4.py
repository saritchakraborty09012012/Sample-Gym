import bpy, sys, os, math
sys.path.insert(0, os.path.join(os.getcwd(), "blender", "scripts"))
from t3lib import reset, std_mats, join_group, render_views, setup_world, add_area
import t3_env
reset("TEST_LOGO4"); m = std_mats(); parts = t3_env.build_text_wall(m)
g = join_group("T3_LogoTest", parts, export=False)
setup_world("#0A0A0C", 0.4)
add_area("L1", (0, 3.0, 3.2), (0, 0.1, 2.7), power=300, size=3.0, color="#FFFFFF", shadow=False)
add_area("L2", (0, -3.0, 3.2), (0, 0.1, 2.7), power=300, size=3.0, color="#FFFFFF", shadow=False)
out = os.path.join(os.getcwd(), "qa", "tmp", "logo_check")
views = [
    {"name": "from_inside_plusY", "loc": (0.0, 3.2, 2.75), "target": (0.0, 0.05, 2.78), "lens": 30},
    {"name": "from_outside_minusY", "loc": (0.0, -3.2, 2.75), "target": (0.0, 0.05, 2.78), "lens": 30},
]
files = render_views(views, out, res=(720, 480), samples=16)
print("DBG rendered", [f["path"] for f in files])
