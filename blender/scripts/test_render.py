import bpy, math, os, time
t0 = time.time()
ws = r"D:\SARIT\NOVEXA- NoirDemons\club t3 gym"
# clean scene
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
# add cube
bpy.ops.mesh.primitive_cube_add(size=1, location=(0,0,0.5))
cube = bpy.context.active_object
mat = bpy.data.materials.new("TestVolt"); mat.use_nodes = True
bsdf = mat.node_tree.nodes.get("Principled BSDF")
bsdf.inputs["Base Color"].default_value = (0.78, 0.96, 0.23, 1)
bsdf.inputs["Roughness"].default_value = 0.35
cube.data.materials.append(mat)
# floor
bpy.ops.mesh.primitive_plane_add(size=10, location=(0,0,0))
# light
bpy.ops.object.light_add(type='AREA', location=(2,-2,4)); light = bpy.context.active_object
light.data.energy = 500; light.data.size = 4
light.rotation_euler = (math.radians(40), 0, math.radians(45))
# camera
bpy.ops.object.camera_add(location=(3,-4,2.4))
cam = bpy.context.active_object
cam.rotation_euler = (math.radians(70), 0, math.radians(37))
scene.camera = cam
# world
world = bpy.data.worlds.new("W"); scene.world = world; world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (0.02,0.02,0.03,1)
# render
scene.render.engine = 'BLENDER_EEVEE'
scene.render.resolution_x = 640; scene.render.resolution_y = 640; scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.filepath = os.path.join(ws, "blender", "renders", "_test_eevee.png")
bpy.ops.render.render(write_still=True)
out = {"rendered": os.path.exists(scene.render.filepath), "size": os.path.getsize(scene.render.filepath) if os.path.exists(scene.render.filepath) else 0, "seconds": round(time.time()-t0,2)}
print("TEST_RESULT", out)
_result = out
