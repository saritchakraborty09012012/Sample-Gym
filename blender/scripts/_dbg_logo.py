import bpy, sys, os
sys.path.insert(0, os.path.join(os.getcwd(), "blender", "scripts"))
from t3lib import reset, std_mats
from mathutils import Vector
import t3_env
reset("TEST_LOGO"); m = std_mats(); parts = t3_env.build_text_wall(m)
for o in parts:
    if o.name.startswith("logo_club") or o.name.startswith("logo_gym") or o.name.startswith("slogan_train"):
        bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
        print("DBG", o.name, "loc", tuple(round(v, 2) for v in o.location), "rot", tuple(round(v, 2) for v in o.rotation_euler),
              "xmin", round(min(v.x for v in bb), 2), "xmax", round(max(v.x for v in bb), 2),
              "ymin", round(min(v.y for v in bb), 2), "ymax", round(max(v.y for v in bb), 2))
