"""Core Blender helpers for Club T3 GYM assets.
Runs INSIDE the installed Blender 5.3.0 application (via background MCP socket server).
All geometry, materials and textures are original/procedural or generated in-house.
Units: 1 Blender unit = 1 metre. Axes: X width (right), Y depth (into gym from entrance), Z up.
GLB export maps to glTF/Three.js Y-up automatically (x, z, -y).
"""
import bpy
import bmesh
import math
import os
import json
import time
from mathutils import Vector, Euler

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
BLENDER_DIR = os.path.join(ROOT, "blender")
TEX = os.path.join(BLENDER_DIR, "assets", "textures")
FONTS = os.path.join(BLENDER_DIR, "assets", "fonts")
RENDERS = os.path.join(BLENDER_DIR, "renders")
EXPORTS = os.path.join(BLENDER_DIR, "exports")
PROJECTS = os.path.join(BLENDER_DIR, "projects")
PUBLIC_MODELS = os.path.join(ROOT, "public", "models")
for _d in (RENDERS, EXPORTS, PROJECTS, PUBLIC_MODELS):
    os.makedirs(_d, exist_ok=True)

STATE = {
    "asset_objects": [],
    "asset_id": None,
    "mat_cache": {},
    "materials": {},
}


# ── colour helpers ──────────────────────────────────────────────────────────
def hex_rgb(value, alpha=1.0):
    value = value.lstrip("#")
    rgb = [int(value[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    lin = [(c / 12.92) if c <= 0.04045 else (((c + 0.055) / 1.055) ** 2.4) for c in rgb]
    return (lin[0], lin[1], lin[2], alpha)


def hex_srgb(value):
    value = value.lstrip("#")
    return tuple(int(value[i:i + 2], 16) / 255.0 for i in (0, 2, 4))


# ── scene lifecycle ────────────────────────────────────────────────────────
def reset(asset_id=None):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    STATE["asset_objects"] = []
    STATE["asset_id"] = asset_id
    STATE["mat_cache"] = {}
    STATE["materials"] = {}
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    return scene


def _ensure_nodes(mat):
    try:
        mat.use_nodes = True
    except Exception:
        pass
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if bsdf is None:
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        out = nt.nodes.get("Material Output") or nt.nodes.new("ShaderNodeOutputMaterial")
        nt.links.new(bsdf.outputs[0], out.inputs[0])
    return nt, bsdf


def _set_input(bsdf, name, value):
    if name in bsdf.inputs:
        try:
            bsdf.inputs[name].default_value = value
            return True
        except Exception:
            pass
    return False


def mat(name, color="#808080", metallic=0.0, roughness=0.5, emission=None, emission_strength=0.0,
        alpha=1.0, transmission=0.0, ior=1.45, coat=0.0, texture=None, normal=None, normal_strength=1.0,
        raw_color=False):
    """Create (or reuse) a PBR material. Textures are file names inside blender/assets/textures."""
    if name in STATE["mat_cache"]:
        return STATE["mat_cache"][name]
    m = bpy.data.materials.new(name)
    nt, bsdf = _ensure_nodes(m)
    base = hex_rgb(color) if not raw_color else color
    _set_input(bsdf, "Base Color", base)
    _set_input(bsdf, "Metallic", metallic)
    _set_input(bsdf, "Roughness", roughness)
    _set_input(bsdf, "IOR", ior)
    _set_input(bsdf, "Coat Weight", coat)
    if alpha < 1.0:
        _set_input(bsdf, "Alpha", alpha)
        try:
            m.surface_render_method = "BLENDED"
            m.use_transparency_overlap = False
        except Exception:
            pass
    if transmission > 0:
        _set_input(bsdf, "Transmission Weight", transmission)
        try:
            m.use_raytrace_refraction = True
        except Exception:
            pass
    if emission:
        _set_input(bsdf, "Emission Color", hex_rgb(emission))
        _set_input(bsdf, "Emission Strength", emission_strength)
    if texture:
        path = texture if os.path.isabs(texture) else os.path.join(TEX, texture)
        if os.path.exists(path):
            tex_node = nt.nodes.new("ShaderNodeTexImage")
            tex_node.image = bpy.data.images.load(path, check_existing=True)
            tex_node.location = (-420, 220)
            nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])
            if normal:
                npath = normal if os.path.isabs(normal) else os.path.join(TEX, normal)
                if os.path.exists(npath):
                    ntex = nt.nodes.new("ShaderNodeTexImage")
                    ntex.image = bpy.data.images.load(npath, check_existing=True)
                    try:
                        ntex.image.colorspace_settings.name = "Non-Color"
                    except Exception:
                        pass
                    ntex.location = (-640, -220)
                    nmap = nt.nodes.new("ShaderNodeNormalMap")
                    nmap.inputs["Strength"].default_value = normal_strength
                    nmap.location = (-300, -220)
                    nt.links.new(ntex.outputs["Color"], nmap.inputs["Color"])
                    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    m["t3_material"] = True
    STATE["mat_cache"][name] = m
    STATE["materials"][name] = m
    return m


def std_mats():
    """Shared palette (all cached per scene)."""
    return {
        "ink": mat("T3_Ink_Black", "#0B0C10", roughness=0.55),
        "charcoal": mat("T3_Charcoal_Metal", "#1B1D22", metallic=0.35, roughness=0.42),
        "black_matte": mat("T3_Matte_Black", "#121318", roughness=0.82),
        "rubber": mat("T3_Rubber_Black", "#141519", roughness=0.9),
        "cream": mat("T3_Warm_Cream_Wall", "#E8E0D0", roughness=0.86),
        "offwhite": mat("T3_Offwhite_Paint", "#EDE9DF", roughness=0.58),
        "white": mat("T3_White_Plastic", "#F1F1EC", roughness=0.32),
        "steel": mat("T3_Brushed_Steel", "#C2C6CC", metallic=0.95, roughness=0.24, texture="brushed_steel.png"),
        "darksteel": mat("T3_Dark_Steel", "#474C56", metallic=0.82, roughness=0.36),
        "gunmetal": mat("T3_Gunmetal", "#262A31", metallic=0.7, roughness=0.34),
        "orange": mat("T3_Orange_Trim", "#F28A2E", roughness=0.38, coat=0.25),
        "orange_emit": mat("T3_Orange_Emissive", "#F97316", roughness=0.4, emission="#FF7A1A", emission_strength=5.0),
        "volt": mat("T3_Volt", "#C8F53B", roughness=0.32, coat=0.2),
        "volt_emit": mat("T3_Volt_Emissive", "#D4FF3A", roughness=0.4, emission="#C8F53B", emission_strength=4.5),
        "warm_emit": mat("T3_Warm_LED", "#FFE0B8", roughness=0.4, emission="#FFD2A0", emission_strength=9.0),
        "blue_emit": mat("T3_Cool_LED", "#4D8DFF", roughness=0.4, emission="#2F7BFF", emission_strength=8.0),
        "cyan_emit": mat("T3_Cyan_LED", "#6ED6FF", roughness=0.4, emission="#37B6FF", emission_strength=8.0),
        "red_body": mat("T3_Spin_Red", "#C51F2C", metallic=0.25, roughness=0.28, coat=0.5),
        "red_dark": mat("T3_Deep_Red", "#7E111B", metallic=0.2, roughness=0.35, coat=0.3),
        "wood": mat("T3_Wood_Laminate", "#A66B3C", roughness=0.38, texture="wood_floor.png", normal="wood_floor_n.png", normal_strength=0.6),
        "rubber_floor": mat("T3_Rubber_Floor", "#2F3136", roughness=0.78, texture="rubber_floor.png", normal="rubber_floor_n.png", normal_strength=0.4),
        "turf": mat("T3_Turf", "#2E6E35", roughness=0.92, texture="turf.png", normal="turf_n.png", normal_strength=0.6),
        "stucco": mat("T3_Stucco_Beige", "#CBB998", roughness=0.9, texture="stucco.png", normal="stucco_n.png", normal_strength=0.5),
        "charcoal_panel": mat("T3_Charcoal_Panel", "#1D1E22", roughness=0.55, metallic=0.15, texture="charcoal_panel.png"),
        "pavement": mat("T3_Street_Pavement", "#5C5D5C", roughness=0.9),
        "asphalt": mat("T3_Asphalt", "#2A2C30", roughness=0.94),
        "glass": mat("T3_Glass_Clear", "#B9D6E4", roughness=0.04, metallic=0.0, alpha=0.22, transmission=0.65, ior=1.45),
        "glass_dark": mat("T3_Glass_Dark", "#1B2633", roughness=0.08, metallic=0.45, alpha=0.55, transmission=0.2, ior=1.45),
        "mirror": mat("T3_Mirror", "#DDE5EC", metallic=1.0, roughness=0.025),
        "screen": mat("T3_Screen_Glass", "#080B10", roughness=0.12, metallic=0.2, coat=0.6),
        "pad": mat("T3_Pad_Black_Vinyl", "#18191D", roughness=0.62),
        "pad_grey": mat("T3_Pad_Grey", "#3B3E45", roughness=0.7),
        "cork": mat("T3_Cork", "#B98B58", roughness=0.88),
        "yoga_purple": mat("T3_Yoga_Plum", "#6D3F8C", roughness=0.86),
        "yoga_teal": mat("T3_Yoga_Teal", "#2A8C86", roughness=0.86),
        "yellow": mat("T3_Handle_Yellow", "#E7C52A", roughness=0.35, coat=0.2),
    }


# ── primitive geometry helpers ─────────────────────────────────────────────
def _finish(obj, material, name):
    if material is not None:
        obj.data.materials.append(material)
    if name:
        obj.name = name
    return obj


def apply_world_uv(obj, tile=1.0, offset=(0.0, 0.0)):
    if obj.type != "MESH":
        return
    me = obj.data
    if not me.uv_layers:
        me.uv_layers.new(name="UVMap")
    uv = me.uv_layers.active.data
    for poly in me.polygons:
        n = poly.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            if az >= ax and az >= ay:
                u, v = co.x, co.y
            elif ay >= ax:
                u, v = co.x, co.z
            else:
                u, v = co.y, co.z
            uv[li].uv = (u / tile + offset[0], v / tile + offset[1])


def box(name, size, loc=(0, 0, 0), material=None, rot=(0, 0, 0), bevel=0.0, segments=2, uv_tile=None,
        uv_offset=(0.0, 0.0), smooth=False):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.scale = (size[0], size[1], size[2])
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    _finish(obj, material, name)
    if uv_tile:
        apply_world_uv(obj, uv_tile, uv_offset)
    if bevel and bevel > 0:
        mod = obj.modifiers.new("Bevel", "BEVEL")
        mod.width = bevel
        mod.segments = segments
        mod.limit_method = "ANGLE"
        mod.angle_limit = math.radians(40)
        try:
            mod.harden_normals = True
        except Exception:
            pass
    if smooth:
        for p in obj.data.polygons:
            p.use_smooth = True
    return obj


def plane(name, size_x, size_y, loc=(0, 0, 0), material=None, rot=(0, 0, 0), uv_tile=None, uv_offset=(0.0, 0.0)):
    bpy.ops.mesh.primitive_plane_add(size=1, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.scale = (size_x, size_y, 1)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    _finish(obj, material, name)
    if uv_tile:
        apply_world_uv(obj, uv_tile, uv_offset)
    return obj


def cyl(name, radius, depth, loc=(0, 0, 0), material=None, rot=(0, 0, 0), vertices=24, radius2=None,
        bevel=0.0, segments=2, smooth=True, uv_tile=None):
    if radius2 is not None:
        bpy.ops.mesh.primitive_cone_add(vertices=vertices, radius1=radius, radius2=radius2, depth=depth, location=loc, rotation=rot)
    else:
        bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    _finish(obj, material, name)
    if uv_tile:
        apply_world_uv(obj, uv_tile)
    if bevel and bevel > 0:
        mod = obj.modifiers.new("Bevel", "BEVEL")
        mod.width = bevel
        mod.segments = segments
        mod.limit_method = "ANGLE"
        mod.angle_limit = math.radians(45)
        try:
            mod.harden_normals = True
        except Exception:
            pass
    if smooth:
        for p in obj.data.polygons:
            p.use_smooth = True
    return obj


def sphere(name, radius, loc=(0, 0, 0), material=None, segments=24, rings=12, scale=(1, 1, 1), rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings, radius=radius, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    _finish(obj, material, name)
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def torus(name, major_radius, minor_radius, loc=(0, 0, 0), material=None, rot=(0, 0, 0), major_segments=32, minor_segments=10, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_torus_add(major_radius=major_radius, minor_radius=minor_radius, major_segments=major_segments, minor_segments=minor_segments, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    _finish(obj, material, name)
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def tube(name, p1, p2, radius, material=None, vertices=12, bevel=0.0, segments=2):
    p1 = Vector(p1); p2 = Vector(p2)
    v = p2 - p1
    length = max(v.length, 1e-5)
    mid = (p1 + p2) * 0.5
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=length, location=mid)
    obj = bpy.context.active_object
    obj.rotation_euler = v.to_track_quat("Z", "Y").to_euler()
    _finish(obj, material, name)
    if bevel and bevel > 0:
        mod = obj.modifiers.new("Bevel", "BEVEL"); mod.width = bevel; mod.segments = segments; mod.limit_method = "ANGLE"
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj


def beam(name, p1, p2, width, depth, material=None, bevel=0.0, segments=2, uv_tile=None):
    """Rectangular-section bar from p1 to p2. width = local X, depth = local Y, length along local Z."""
    p1 = Vector(p1); p2 = Vector(p2)
    v = p2 - p1
    length = max(v.length, 1e-5)
    mid = (p1 + p2) * 0.5
    bpy.ops.mesh.primitive_cube_add(size=1, location=mid)
    obj = bpy.context.active_object
    obj.scale = (width, depth, length)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.rotation_euler = v.to_track_quat("Z", "Y").to_euler()
    _finish(obj, material, name)
    if uv_tile:
        apply_world_uv(obj, uv_tile)
    if bevel and bevel > 0:
        mod = obj.modifiers.new("Bevel", "BEVEL"); mod.width = bevel; mod.segments = segments; mod.limit_method = "ANGLE"
        try:
            mod.harden_normals = True
        except Exception:
            pass
    return obj


def text_mesh(name, body, size, loc, material, font="SairaCondensed-ExtraBold.ttf", extrude=0.02,
              bevel_depth=0.0, align="CENTER", italic=0.0, rotation_z=0.0, spacing=1.0, line_spacing=1.0,
              valign="CENTER", scale_x=1.0, smooth=False):
    font_path = os.path.join(FONTS, font)
    curve = bpy.data.curves.new(name=name + "_curve", type="FONT")
    curve.body = body
    curve.size = size
    curve.align_x = align
    curve.align_y = valign
    curve.extrude = extrude
    curve.bevel_depth = bevel_depth
    curve.bevel_resolution = 2
    curve.space_character = spacing
    curve.space_line = line_spacing
    curve.resolution_u = 3
    if os.path.exists(font_path):
        try:
            curve.font = bpy.data.fonts.load(font_path, check_existing=True)
        except Exception:
            pass
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.convert(target="MESH")
    obj = bpy.context.active_object
    if italic:
        for v in obj.data.vertices:
            v.co.x -= italic * v.co.y  # shear: lean right for positive italic
    if scale_x != 1.0:
        for v in obj.data.vertices:
            v.co.x *= scale_x
    _finish(obj, material, None)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    obj.rotation_euler = (math.radians(90), 0, rotation_z)
    obj.location = loc
    if smooth:
        for p in obj.data.polygons:
            p.use_smooth = True
    return obj


# ── joining, naming, exporting ─────────────────────────────────────────────
def _flatten(items):
    out = []
    for it in items:
        if it is None:
            continue
        if isinstance(it, (list, tuple, set)):
            out.extend(_flatten(it))
        elif isinstance(it, dict):
            out.extend(_flatten(list(it.values())))
        else:
            out.append(it)
    return out


def bake_modifiers(obj):
    bpy.context.view_layer.objects.active = obj
    try:
        obj.select_set(True)
    except Exception:
        pass
    for mod in list(obj.modifiers):
        try:
            bpy.ops.object.modifier_apply(modifier=mod.name)
        except Exception as e:
            print("modifier apply warn", obj.name, mod.name, e)
            try:
                obj.modifiers.remove(mod)
            except Exception:
                pass


def move_obj(obj, loc=(0, 0, 0), rot_z=0.0, rot=None):
    """Move/rotate an object or list of objects around world origin offsets."""
    objs = _flatten([obj])
    rz = Euler((0, 0, rot_z), "XYZ")
    R = rot if rot is not None else (0, 0, rot_z)
    Rm = Euler(R, "XYZ").to_matrix()
    for o in objs:
        o.location = Rm @ Vector(o.location) + Vector(loc)
        if rot is None:
            o.rotation_euler.rotate_axis("Z", rot_z)
        else:
            o.rotation_euler = (Rm @ o.rotation_euler.to_matrix()).to_euler()
    return obj


def join_group(name, items, export=True, asset_id=None):
    """Apply modifiers, join a list of geometry objects into a single clean mesh, origin at world origin."""
    objs = [o for o in _flatten([items]) if o is not None and o.type == "MESH"]
    if not objs:
        raise ValueError("join_group: no mesh objects for " + name)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        bake_modifiers(o)
        try:
            bpy.ops.object.select_all(action="DESELECT")
            o.select_set(True)
            bpy.context.view_layer.objects.active = o
            bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        except Exception:
            pass
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    active = objs[0]
    bpy.context.view_layer.objects.active = active
    if len(objs) > 1:
        bpy.ops.object.join()
    result = bpy.context.active_object
    result.name = name
    result.data.name = name + "_mesh"
    scene = bpy.context.scene
    scene.cursor.location = (0, 0, 0)
    bpy.ops.object.origin_set(type="ORIGIN_CURSOR")
    # clean unused material slots
    try:
        bpy.ops.object.material_slot_remove_unused()
    except Exception:
        pass
    result["t3_asset"] = asset_id or STATE.get("asset_id") or name
    result["t3_approximate"] = True
    if export:
        STATE["asset_objects"].append(result)
    return result


def place(items, loc=(0, 0, 0), rot_z=0.0, scale=1.0):
    objs = _flatten([items])
    if scale != 1.0:
        for o in objs:
            o.scale = (o.scale[0] * scale, o.scale[1] * scale, o.scale[2] * scale)
    return move_obj(objs, loc=loc, rot_z=rot_z)


def export_glb(path, compress_test=True):
    O = STATE["asset_objects"]
    O = [o for o in O if o is not None and o.name in bpy.data.objects]
    if not O:
        raise RuntimeError("No asset objects registered for export")
    bpy.ops.object.select_all(action="DESELECT")
    for o in O:
        o.select_set(True)
    bpy.context.view_layer.objects.active = O[0]
    os.makedirs(os.path.dirname(path), exist_ok=True)
    # Ensure all transforms are clean before export
    for o in O:
        o.select_set(True)
    bpy.context.view_layer.objects.active = O[0]
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_tangents=False,
        export_materials="EXPORT",
        export_image_format="AUTO",
        export_jpeg_quality=86,
        export_cameras=False,
        export_lights=False,
        export_extras=True,
        export_animations=False,
    )
    return os.path.getsize(path)


def asset_stats():
    O = STATE["asset_objects"]
    verts = tris = polys = 0
    mats = set()
    for o in O:
        if o.type != "MESH":
            continue
        me = o.data
        me.calc_loop_triangles()
        verts += len(me.vertices); tris += len(me.loop_triangles); polys += len(me.polygons)
        for m in me.materials:
            if m:
                mats.add(m.name)
    return {"objects": len(O), "vertices": verts, "triangles": tris, "polygons": polys, "materials": sorted(mats)}


def save_blend(asset_id):
    path = os.path.join(PROJECTS, f"{asset_id}.blend")
    os.makedirs(PROJECTS, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=path)
    return path


def write_metrics(asset_id, info):
    metrics_path = os.path.join(PROJECTS, "assets_metrics.json")
    data = {}
    if os.path.exists(metrics_path):
        try:
            with open(metrics_path, "r", encoding="utf-8") as f:
                data = json.load(f)
        except Exception:
            data = {}
    data[asset_id] = info
    with open(metrics_path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2)
    return metrics_path


# ── lighting / staging / cameras ───────────────────────────────────────────
def setup_render(samples=32, res=(960, 720)):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x, scene.render.resolution_y = res
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"
    scene.render.image_settings.color_depth = "8"
    scene.render.image_settings.compression = 35
    scene.render.film_transparent = False
    for attr, val in (("taa_render_samples", samples), ("use_shadows", True), ("use_raytracing", True), ("use_fast_gi", True)):
        try:
            setattr(scene.eevee, attr, val)
        except Exception:
            pass
    try:
        scene.eevee.ray_tracing_options.resolution_scale = "1"
        scene.eevee.ray_tracing_options.trace_max_roughness = 0.5
        scene.eevee.ray_tracing_options.use_denoise = True
    except Exception:
        pass
    try:
        scene.view_settings.view_transform = "AgX"
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        try:
            scene.view_settings.look = "Medium High Contrast"
        except Exception:
            pass
    try:
        scene.view_settings.exposure = 0.0
        scene.view_settings.gamma = 1.0
    except Exception:
        pass
    scene.render.fps = 30


def setup_world(color="#0B0D12", strength=0.35):
    scene = bpy.context.scene
    world = bpy.data.worlds.new("T3_World")
    scene.world = world
    try:
        world.use_nodes = True
    except Exception:
        pass
    nt = world.node_tree
    bg = nt.nodes.get("Background")
    if bg is None:
        bg = nt.nodes.new("ShaderNodeBackground")
        out = nt.nodes.get("World Output") or nt.nodes.new("ShaderNodeOutputWorld")
        nt.links.new(bg.outputs[0], out.inputs[0])
    bg.inputs[0].default_value = hex_rgb(color)
    bg.inputs[1].default_value = strength
    return world


def add_area(name, loc, target, power=500, size=3.0, color="#FFFFFF", size_y=None, shadow=True):
    bpy.ops.object.light_add(type="AREA", location=loc)
    lt = bpy.context.active_object
    lt.name = name
    v = Vector(target) - Vector(loc)
    lt.rotation_euler = v.to_track_quat("-Z", "Y").to_euler()
    lt.data.energy = power
    lt.data.color = hex_srgb(color) if isinstance(color, str) else color
    if size_y is not None:
        lt.data.shape = "RECTANGLE"; lt.data.size = size; lt.data.size_y = size_y
    else:
        lt.data.shape = "DISK"; lt.data.size = size
    try:
        lt.data.use_shadow = shadow
    except Exception:
        pass
    return lt


def add_point(name, loc, power=80, color="#FFE2C4", radius=0.15):
    bpy.ops.object.light_add(type="POINT", location=loc)
    lt = bpy.context.active_object
    lt.name = name
    lt.data.energy = power
    lt.data.color = hex_srgb(color) if isinstance(color, str) else color
    lt.data.shadow_soft_size = radius
    return lt


def add_spot(name, loc, target, power=400, color="#FFFFFF", size=55, blend=0.4):
    bpy.ops.object.light_add(type="SPOT", location=loc)
    lt = bpy.context.active_object
    lt.name = name
    v = Vector(target) - Vector(loc)
    lt.rotation_euler = v.to_track_quat("-Z", "Y").to_euler()
    lt.data.energy = power
    lt.data.color = hex_srgb(color) if isinstance(color, str) else color
    lt.data.spot_size = math.radians(size)
    lt.data.spot_blend = blend
    return lt


def add_sun(name, direction, power=3.0, color="#FFE3BD", angle=6.0):
    """direction = vector pointing FROM the sun TOWARD the scene (light travel direction)."""
    bpy.ops.object.light_add(type="SUN", location=(0, 0, 30))
    lt = bpy.context.active_object
    lt.name = name
    lt.rotation_euler = Vector(direction).to_track_quat("-Z", "Y").to_euler()
    lt.data.energy = power
    lt.data.color = hex_srgb(color) if isinstance(color, str) else color
    lt.data.angle = math.radians(angle)
    return lt


def add_camera(name, loc, target, lens=40, ortho_scale=None):
    cam_data = bpy.data.cameras.new(name)
    cam = bpy.data.objects.new(name, cam_data)
    bpy.context.collection.objects.link(cam)
    cam.location = loc
    v = Vector(target) - Vector(loc)
    cam.rotation_euler = v.to_track_quat("-Z", "Y").to_euler()
    cam_data.lens = lens
    cam_data.clip_start = 0.05
    cam_data.clip_end = 3000
    if ortho_scale:
        cam_data.type = "ORTHO"; cam_data.ortho_scale = ortho_scale
    return cam


def stage_studio(floor_z=0.0, floor_color="#1B1D22", floor_rough=0.35, floor_size=40, bg="#0B0D12", bg_strength=0.28,
                 key_power=900, key_loc=(4.5, -5.0, 5.5), fill_power=380, rim_power=1100, key_color="#FFF4E6",
                 rim_color="#BFD7FF", floor_rough_floor=None):
    setup_world(bg, bg_strength)
    ground = box("STAGE_Floor", (floor_size, floor_size, 0.05), (0, 0, floor_z - 0.026),
                 mat("T3_Stage_Floor", floor_color, roughness=floor_rough, metallic=0.12), bevel=0)
    ground["stage"] = True
    add_area("STAGE_Key", key_loc, (0, 0, 1.0), power=key_power, size=4.5, color=key_color)
    add_area("STAGE_Fill", (-5.5, -3.0, 3.4), (0, 0, 1.0), power=fill_power, size=5.0, color="#DCE8FF")
    add_area("STAGE_Rim", (-2.0, 6.0, 5.0), (0, 0, 1.2), power=rim_power, size=3.0, color=rim_color)
    return ground


def stage_gym(extra_fill=True):
    """Interior stage: dark world; relies on practical lights added by the scene."""
    setup_world("#07090D", 0.35)
    if extra_fill:
        add_area("GYM_SoftFill_A", (-2.5, -3.0, 3.05), (-1.5, 1.0, 1.2), power=120, size=4.0, color="#CFE0FF", shadow=False)
        add_area("GYM_SoftFill_B", (2.5, 2.0, 3.05), (3.2, 2.0, 1.2), power=110, size=4.0, color="#FFE4C7", shadow=False)


def render_views(views, outdir, res=(960, 720), samples=32, prefix=""):
    scene = bpy.context.scene
    setup_render(samples=samples, res=res)
    os.makedirs(outdir, exist_ok=True)
    files = []
    for view in views:
        name = view["name"]
        if view.get("res"):
            scene.render.resolution_x, scene.render.resolution_y = view["res"]
        cam = add_camera("CAM_" + name, view["loc"], view["target"], lens=view.get("lens", 35), ortho_scale=view.get("ortho"))
        scene.camera = cam
        out = os.path.join(outdir, prefix + name + ".png")
        scene.render.filepath = out
        t0 = time.time()
        bpy.ops.render.render(write_still=True)
        files.append({"view": name, "path": out, "seconds": round(time.time() - t0, 2)})
        # keep only active camera to avoid clutter? retain cameras, harmless
    return files


def finalize_asset(asset_id, view_specs, outdir=None, glb_filename=None, res=(960, 720), samples=32, extra_info=None,
                   save=True, export=True, prefix=""):
    """Export GLB, save .blend, render all views, write metrics."""
    t0 = time.time()
    glb_path = os.path.join(EXPORTS, glb_filename or f"{asset_id}.glb")
    public_glb = os.path.join(PUBLIC_MODELS, glb_filename or f"{asset_id}.glb")
    glb_size = 0
    stats = asset_stats()
    if export:
        glb_size = export_glb(glb_path)
        with open(glb_path, "rb") as src, open(public_glb, "wb") as dst:
            dst.write(src.read())
        stats = asset_stats()
    blend_path = save_blend(asset_id) if save else None
    outdir = outdir or os.path.join(RENDERS, asset_id)
    files = render_views(view_specs, outdir, res=res, samples=samples, prefix=prefix)
    info = {
        "asset_id": asset_id,
        "approximate": True,
        "blender_version": bpy.app.version_string,
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "glb": os.path.relpath(glb_path, ROOT).replace("\\", "/") if export else None,
        "public_glb": os.path.relpath(public_glb, ROOT).replace("\\", "/") if export else None,
        "glb_bytes": glb_size,
        "blend": os.path.relpath(blend_path, ROOT).replace("\\", "/") if blend_path else None,
        "stats": stats,
        "renders": [{"view": f["view"], "path": os.path.relpath(f["path"], ROOT).replace("\\", "/"), "seconds": f["seconds"]} for f in files],
        "total_seconds": round(time.time() - t0, 2),
    }
    if extra_info:
        info.update(extra_info)
    write_metrics(asset_id, info)
    return info
