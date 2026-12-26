import bpy, sys, os, math
sys.path.insert(0, os.path.join(os.getcwd(), "blender", "scripts"))
from t3lib import reset, std_mats, text_mesh, mat
reset("TEST_LOGO2"); m = std_mats()
a = text_mesh("t_club", "CLUB", 0.30, (0.56, 0.055, 2.86), m["white"], font="SairaCondensed-Black.ttf", extrude=0.03, bevel_depth=0.004, italic=0.32, rotation_z=math.pi)
print("DBG a", a.name, tuple(round(v,2) for v in a.rotation_euler), tuple(round(v,2) for v in a.location))
b = text_mesh("t_gym", "GYM", 0.30, (-0.60, 0.055, 2.86), m["white"], font="SairaCondensed-Black.ttf", extrude=0.03, bevel_depth=0.004, italic=0.32, rotation_z=math.pi)
print("DBG b", b.name, tuple(round(v,2) for v in b.rotation_euler), tuple(round(v,2) for v in b.location))
