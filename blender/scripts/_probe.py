import bpy, json
scene = bpy.context.scene
_eevee = [p for p in dir(scene.eevee) if not p.startswith('_')]
mat = bpy.data.materials.new('probe')
_mat = [p for p in dir(mat) if not p.startswith('_') and any(k in p.lower() for k in ('blend','surface','shadow','transp','raytrace','refraction'))]
_bsdf = None
mat.use_nodes = True
bsdf = mat.node_tree.nodes.get('Principled BSDF')
if bsdf:
    _bsdf = [i.name for i in bsdf.inputs]
try:
    _gltf_props = [p.identifier for p in bpy.ops.export_scene.gltf.get_rna_type().properties]
except Exception as e:
    _gltf_props = str(e)
_result = {'eevee': _eevee, 'mat': _mat, 'principled_inputs': _bsdf, 'gltf_props': _gltf_props, 'view_transforms': [v.name for v in scene.view_settings.bl_rna.properties['view_transform'].enum_items] if False else 'n/a'}
print(json.dumps(_result)[:12000])
