import bpy, sys, os
sys.path.insert(0, os.path.join(os.getcwd(), "blender", "scripts"))
from t3lib import reset, std_mats
import t3_env
reset("TEST_LOGO3"); m = std_mats(); parts = t3_env.build_text_wall(m)
print("DBG count", len(parts))
for o in parts:
    print("DBG", o.name, "loc", tuple(round(v, 2) for v in o.location), "rot", tuple(round(v, 2) for v in o.rotation_euler), "dims", tuple(round(v, 2) for v in o.dimensions))
print("DBG scene objs", [o.name for o in bpy.data.objects])
