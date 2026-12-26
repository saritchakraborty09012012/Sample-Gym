"""Shared helpers for the night Shree Mansion exterior (original geometry / CC0 / in-house textures).

tex_mat() keeps node graphs to the exact patterns the Blender glTF exporter understands
(image -> Base Color, image -> Emission Color -> Emission Strength, image -> Normal Map, image -> Roughness)
so the exported GLB looks like the Blender renders in three.js.
"""
import math
import os

import bpy
from mathutils import Vector

import t3lib
from t3lib import TEX, STATE, hex_rgb


# ── textured PBR material (glTF-safe node graph) ─────────────────────────────
def tex_mat(name, texture=None, tint="#808080", roughness=0.6, metallic=0.0, normal=None, normal_strength=1.0,
            rough_tex=None, emission=None, emission_tex=None, emission_strength=0.0, alpha=1.0, coat=0.0,
            spec=None, alpha_from_tex=False):
    if name in STATE["mat_cache"]:
        return STATE["mat_cache"][name]
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    nt = m.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if bsdf is None:
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        nt.links.new(bsdf.outputs[0], out.inputs[0])
    bsdf.inputs["Base Color"].default_value = hex_rgb(tint)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["IOR"].default_value = 1.45
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if alpha < 1.0 and "Alpha" in bsdf.inputs:
        bsdf.inputs["Alpha"].default_value = alpha
        try:
            m.surface_render_method = "BLENDED"
        except Exception:
            pass

    def add_img(fn, noncolor=False, loc=(-520, 200)):
        path = fn if os.path.isabs(fn) else os.path.join(TEX, fn)
        if not os.path.exists(path):
            print("tex_mat WARN missing texture", path)
            return None
        node = nt.nodes.new("ShaderNodeTexImage")
        img = bpy.data.images.load(path, check_existing=True)
        node.image = img
        if noncolor:
            try:
                img.colorspace_settings.name = "Non-Color"
            except Exception:
                pass
        node.location = loc
        return node

    if texture:
        tn = add_img(texture, loc=(-560, 260))
        if tn:
            nt.links.new(tn.outputs["Color"], bsdf.inputs["Base Color"])
            if alpha_from_tex:
                nt.links.new(tn.outputs["Alpha"], bsdf.inputs["Alpha"])
                try:
                    m.surface_render_method = "BLENDED"
                except Exception:
                    pass
    if rough_tex:
        rn = add_img(rough_tex, noncolor=True, loc=(-560, -340))
        if rn:
            nt.links.new(rn.outputs["Color"], bsdf.inputs["Roughness"])
    if normal:
        nn = add_img(normal, noncolor=True, loc=(-760, -140))
        if nn:
            nmap = nt.nodes.new("ShaderNodeNormalMap")
            nmap.inputs["Strength"].default_value = normal_strength
            nmap.location = (-360, -140)
            nt.links.new(nn.outputs["Color"], nmap.inputs["Color"])
            nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    if emission_strength > 0:
        if emission_tex:
            en = add_img(emission_tex, loc=(-560, -40))
            if en:
                nt.links.new(en.outputs["Color"], bsdf.inputs["Emission Color"])
        elif emission:
            bsdf.inputs["Emission Color"].default_value = hex_rgb(emission)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    m["t3_material"] = True
    STATE["mat_cache"][name] = m
    STATE["materials"][name] = m
    return m


# ── custom-UV geometry ───────────────────────────────────────────────────────
def quad(name, bl, br, tr, tl, material, uvs=((0, 0), (1, 0), (1, 1), (0, 1))):
    """Single textured quad; winding bl->br->tr->tl so the normal follows the right-hand rule."""
    me = bpy.data.meshes.new(name + "_mesh")
    me.from_pydata([tuple(bl), tuple(br), tuple(tr), tuple(tl)], [], [(0, 1, 2, 3)])
    me.update()
    uvl = me.uv_layers.new(name="UVMap")
    for i, uv in enumerate(uvs):
        uvl.data[i].uv = uv
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    if material is not None:
        me.materials.append(material)
    return obj


def front_panel(name, x0, x1, z0, z1, y, material, u0=0.0, u1=1.0, v0=0.0, v1=1.0):
    """Textured panel on an XZ plane facing -Y (toward the street / camera)."""
    return quad(name, (x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1), material,
                uvs=((u0, v0), (u1, v0), (u1, v1), (u0, v1)))


def side_panel_x(name, x, y0, y1, z0, z1, material, facing=1, u0=0.0, u1=1.0, v0=0.0, v1=1.0):
    """Textured panel on a YZ plane. facing=+1 -> normal +X; facing=-1 -> normal -X."""
    if facing > 0:
        return quad(name, (x, y1, z0), (x, y0, z0), (x, y0, z1), (x, y1, z1), material,
                    uvs=((u0, v0), (u1, v0), (u1, v1), (u0, v1)))
    return quad(name, (x, y0, z0), (x, y1, z0), (x, y1, z1), (x, y0, z1), material,
                uvs=((u0, v0), (u1, v0), (u1, v1), (u0, v1)))


def glow_card(name, center, w, h, material, face_y=-1.0, uv_full=True):
    """Soft additive-looking glow sprite (alpha-blended texture) in the XZ plane."""
    x, y, z = center
    return quad(name, (x - w / 2, y, z - h / 2), (x + w / 2, y, z - h / 2),
                (x + w / 2, y, z + h / 2), (x - w / 2, y, z + h / 2), material)


def wire(name, p0, p1, sag, radius, material, n=14, vertices=6):
    """Sagging cable from p0 to p1 as a thin poly-curve converted to mesh."""
    p0 = Vector(p0)
    p1 = Vector(p1)
    cu = bpy.data.curves.new(name + "_curve", type="CURVE")
    cu.dimensions = "3D"
    cu.resolution_u = 2
    cu.bevel_depth = radius
    cu.bevel_resolution = 1
    cu.use_fill_caps = True
    sp = cu.splines.new("POLY")
    sp.points.add(n)
    for i in range(n + 1):
        t = i / n
        p = p0.lerp(p1, t)
        p.z -= sag * 4.0 * t * (1.0 - t)
        sp.points[i].co = (p.x, p.y, p.z, 1.0)
    obj = bpy.data.objects.new(name, cu)
    bpy.context.collection.objects.link(obj)
    if material is not None:
        cu.materials.append(material)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.convert(target="MESH")
    return bpy.context.active_object


def blob(name, loc, radii, material, segs=12, rings=8, seed=0):
    """Lumpy low-poly foliage blob: slightly jittered UV sphere."""
    obj = bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=1.0, location=loc)
    o = bpy.context.active_object
    import random as _r
    rng = _r.Random(seed)
    for v in o.data.vertices:
        k = 1.0 + rng.uniform(-0.16, 0.16)
        v.co.x *= radii[0] * k
        v.co.y *= radii[1] * k
        v.co.z *= radii[2] * k
    o.name = name
    if material is not None:
        o.data.materials.append(material)
    for p in o.data.polygons:
        p.use_smooth = True
    return o
