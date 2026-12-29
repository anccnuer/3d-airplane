# -*- coding: utf-8 -*-
"""Blender 程序化建模公共库（针对本项目全栈重写）。

坐标约定：
  世界坐标（与 glTF / Babylon 右手系一致）：+X 东，+Y 上，+Z 南（-Z 北）。
  Blender 坐标：+X 东，+Y 南，+Z 上。
  转换：world_to_blender(x, y, z) = (x, -z, y)

  export_yup=True 把 Blender (xb, yb, zb) 导出为 glTF (xb, zb, -yb)，
  即还原为世界坐标 (x, y, z)。Babylon 场景启用 useRightHandedSystem = true。

所有几何体的世界尺寸/位置直接来自 assets/blender/layout.json，
禁止硬编码与 layout.ts 不一致的常量。
"""
import bpy
import bmesh
import json
import math
import os
from mathutils import Vector, Matrix, Euler

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
LAYOUT_JSON = os.path.join(ROOT, 'assets', 'blender', 'layout.json')
MODELS_DIR = os.path.join(ROOT, 'packages', 'client', 'public', 'models')
BLENDS_DIR = os.path.join(ROOT, 'assets', 'blender', 'blends')
FONT_CANDIDATES = [
    'C:/Windows/Fonts/simhei.ttf',
    'C:/Windows/Fonts/msyh.ttc',
    'C:/Windows/Fonts/simsun.ttc',
]


def load_layout(path=None):
    with open(path or LAYOUT_JSON, 'r', encoding='utf-8') as handle:
        return json.load(handle)


def world_to_blender(point):
    x, y, z = point
    return (x, -z, y)


def world_vec_to_blender(vec):
    return Vector(world_to_blender(vec))


def srgb_to_linear(channel):
    return channel / 12.92 if channel <= 0.04045 else ((channel + 0.055) / 1.055) ** 2.4


def hex_to_linear(hex_color):
    text = hex_color.lstrip('#')
    if len(text) == 3:
        text = ''.join(char * 2 for char in text)
    r = int(text[0:2], 16) / 255.0
    g = int(text[2:4], 16) / 255.0
    b = int(text[4:6], 16) / 255.0
    return (srgb_to_linear(r), srgb_to_linear(g), srgb_to_linear(b), 1.0)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = 'METRIC'
    scene.unit_settings.scale_length = 1.0
    if scene.world is None:
        scene.world = bpy.data.worlds.new('World')
    return scene


def get_collection(name, parent=None):
    existing = bpy.data.collections.get(name)
    if existing:
        return existing
    collection = bpy.data.collections.new(name)
    (parent or bpy.context.scene.collection).children.link(collection)
    return collection


def make_material(name, hex_color, roughness=0.85, metallic=0.0, emissive=None,
                  emissive_strength=0.0, alpha=1.0, double_sided=False):
    existing = bpy.data.materials.get(name)
    if existing:
        return existing
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.diffuse_color = hex_to_linear(hex_color)
    mat.roughness = roughness
    mat.metallic = metallic
    if alpha < 1.0:
        mat.blend_method = 'BLEND'
    bsdf = next((node for node in mat.node_tree.nodes if node.bl_idname == 'ShaderNodeBsdfPrincipled'), None)
    if bsdf:
        color = hex_to_linear(hex_color)
        bsdf.inputs['Base Color'].default_value = color
        bsdf.inputs['Roughness'].default_value = roughness
        bsdf.inputs['Metallic'].default_value = metallic
        if 'Alpha' in bsdf.inputs:
            bsdf.inputs['Alpha'].default_value = alpha
        if emissive and 'Emission Color' in bsdf.inputs:
            bsdf.inputs['Emission Color'].default_value = hex_to_linear(emissive)
            bsdf.inputs['Emission Strength'].default_value = emissive_strength
    if double_sided:
        mat.use_backface_culling = False
    return mat


def link_object(obj, collection):
    collection.objects.link(obj)
    return obj


def _new_mesh_object(name, verts, faces, center_blender, material, collection, rotation=None):
    """直接构造网格，避免大量 bpy.ops 调用的开销。"""
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    collection.objects.link(obj)
    obj.location = center_blender
    if rotation:
        obj.rotation_euler = rotation
    obj.data.materials.append(material)
    return obj


def add_box(name, center_world, size_world, material, collection, rotation_y=0.0):
    """按世界坐标建长方体；rotation_y 为绕世界 Y 轴的弧度。"""
    sx, sy, sz = size_world
    hx, hy, hz = sx / 2, sz / 2, sy / 2
    verts = [(-hx, -hy, -hz), (hx, -hy, -hz), (hx, hy, -hz), (-hx, hy, -hz),
             (-hx, -hy, hz), (hx, -hy, hz), (hx, hy, hz), (-hx, hy, hz)]
    faces = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4),
             (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    rot = (0.0, 0.0, rotation_y) if rotation_y else None
    return _new_mesh_object(name, verts, faces, world_to_blender(center_world),
                            material, collection, rot)


def add_box_aabb(name, box, material, collection):
    """按世界 AABB（min/max）建长方体。"""
    min_v, max_v = box['min'], box['max']
    center = [(min_v[i] + max_v[i]) / 2 for i in range(3)]
    size = [max_v[i] - min_v[i] for i in range(3)]
    return add_box(name, center, size, material, collection)


def add_cylinder(name, center_world, radius, height, material, collection,
                 radius_top=None, vertices=8, rotation=None):
    r2 = radius if radius_top is None else radius_top
    hz = height / 2
    verts, faces = [], []
    for i in range(vertices):
        angle = i * 2 * math.pi / vertices
        verts.append((radius * math.cos(angle), radius * math.sin(angle), -hz))
    apex = None
    if r2 <= 1e-5:
        apex = len(verts)
        verts.append((0.0, 0.0, hz))
    else:
        for i in range(vertices):
            angle = i * 2 * math.pi / vertices
            verts.append((r2 * math.cos(angle), r2 * math.sin(angle), hz))
    faces.append(tuple(reversed(range(vertices))))
    for i in range(vertices):
        nxt = (i + 1) % vertices
        if apex is None:
            faces.append((i, nxt, vertices + nxt, vertices + i))
        else:
            faces.append((i, nxt, apex))
    if apex is None:
        faces.append(tuple(range(vertices, vertices * 2)))
    return _new_mesh_object(name, verts, faces, world_to_blender(center_world),
                            material, collection, rotation)


def add_uv_sphere(name, center_world, radius, material, collection, segments=8, rings=5):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segments, v_segments=rings, radius=radius)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    collection.objects.link(obj)
    obj.location = world_to_blender(center_world)
    obj.data.materials.append(material)
    return obj


def add_icosphere(name, center_world, radius, material, collection, subdivisions=1):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdivisions, radius=radius)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    collection.objects.link(obj)
    obj.location = world_to_blender(center_world)
    obj.data.materials.append(material)
    return obj


def add_loft(name, sections, material, collection, cap_start=True, cap_end=True):
    """沿 +Z 世界方向放样，每个 section 是等点数的世界坐标点列。"""
    verts = []
    for section in sections:
        for point in section:
            verts.append(world_to_blender(point))
    side_count = len(sections[0])
    faces = []
    def at(section_idx, point_idx):
        return section_idx * side_count + (point_idx % side_count)
    for s in range(len(sections) - 1):
        for p in range(side_count):
            a, b = at(s, p), at(s, p + 1)
            c, d = at(s + 1, p + 1), at(s + 1, p)
            faces.append((a, b, c, d))
    def add_cap(section_idx, reverse):
        section = sections[section_idx]
        center = world_to_blender((
            sum(p[0] for p in section) / side_count,
            sum(p[1] for p in section) / side_count,
            sum(p[2] for p in section) / side_count,
        ))
        center_idx = len(verts)
        verts.append(center)
        for p in range(side_count):
            first, second = at(section_idx, p), at(section_idx, p + 1)
            faces.append((center_idx, second, first) if reverse else (center_idx, first, second))
    if cap_start:
        add_cap(0, True)
    if cap_end:
        add_cap(len(sections) - 1, False)
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    collection.objects.link(obj)
    obj.data.materials.append(material)
    return obj


def add_prism(name, bottom_world, top_world, material, collection):
    """以世界坐标四边形底面/顶面生成棱台（点序一致）。"""
    return add_loft(name, [bottom_world, top_world], material, collection)


def load_cjk_font():
    for path in FONT_CANDIDATES:
        if os.path.isfile(path):
            return bpy.data.fonts.load(path)
    raise RuntimeError('No CJK font found in: ' + ', '.join(FONT_CANDIDATES))


def add_text_sign(name, text, center_world, normal_world, height, material,
                  collection, font=None, extrude=0.008, align_x='CENTER'):
    """把中文标牌文字转成 GLB 自包含网格。

    local +Z 朝向 normal_world（世界法线），local +Y 对齐世界上方（Blender +Z）。
    """
    font = font or load_cjk_font()
    curve = bpy.data.curves.new(name + '_curve', type='FONT')
    curve.body = text
    curve.font = font
    curve.size = height
    curve.align_x = align_x
    curve.align_y = 'CENTER'
    curve.extrude = extrude
    curve.resolution_u = 3
    obj = bpy.data.objects.new(name, curve)
    collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.convert(target='MESH')
    obj = bpy.context.active_object
    obj.select_set(False)
    # 局部居中，避免字体基线偏移
    mesh = obj.data
    if mesh.vertices:
        xs = [v.co.x for v in mesh.vertices]
        ys = [v.co.y for v in mesh.vertices]
        zs = [v.co.z for v in mesh.vertices]
        cx, cy, cz = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, (min(zs) + max(zs)) / 2
        for vertex in mesh.vertices:
            vertex.co.x -= cx
            vertex.co.y -= cy
            vertex.co.z -= cz
        mesh.update()
    obj.location = world_vec_to_blender(center_world)
    normal_b = world_vec_to_blender(normal_world).normalized()
    obj.rotation_euler = normal_b.to_track_quat('Z', 'Y').to_euler()
    obj.data.materials.append(material)
    return obj


def add_text_plaque(name, text, center_world, normal_world, width, height,
                    bg_material, text_material, collection, font=None,
                    text_ratio=0.62, offset=0.02):
    """带底板的中文标牌，底板与文字均为 GLB 网格。"""
    nx, ny, nz = normal_world
    # 法线沿 Z（朝南/朝北）时牌面沿 X 展开；法线沿 X 时沿 Z 展开
    along_x = abs(nz) > 0.5
    if along_x:
        size = (width, height, 0.06)
    else:
        size = (0.06, height, width)
    plaque = add_box(name + '_Board', center_world, size, bg_material, collection)
    text_center = (
        center_world[0] + nx * offset,
        center_world[1] + ny * offset,
        center_world[2] + nz * offset,
    )
    label = add_text_sign(name + '_Text', text, text_center, normal_world,
                          height * text_ratio, text_material, collection, font=font)
    return plaque, label


def make_ground_texture(name, width_px, height_px, painter):
    """用 Blender 内置 numpy 生成 RGBA 贴图并打包进 GLB。"""
    import numpy as np
    image = bpy.data.images.new(name, width=width_px, height=height_px, alpha=True)
    pixels = np.zeros((height_px, width_px, 4), dtype=np.float32)
    painter(pixels, width_px, height_px)
    # Blender 图像像素原点在左下角，从上往下绘制需翻转
    image.pixels.foreach_set(np.flipud(pixels).ravel().tolist())
    image.pack()
    return image


def textured_material(name, image, roughness=0.95):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = image
    bsdf = next((node for node in nt.nodes if node.bl_idname == 'ShaderNodeBsdfPrincipled'), None)
    if bsdf:
        nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
        bsdf.inputs['Roughness'].default_value = roughness
    return mat


def save_blend(path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=path)
    print('BLEND_SAVED', path)


def merge_meshes_by_material():
    """按材质合并静态网格（仅用于无节点命名依赖的校园模型）。"""
    bpy.context.view_layer.update()
    groups = {}
    for obj in list(bpy.data.objects):
        if obj.type != 'MESH' or not obj.data.materials:
            continue
        groups.setdefault(obj.data.materials[0].name, []).append(obj)
    for mat_name, objs in groups.items():
        if len(objs) < 2:
            continue
        bpy.ops.object.select_all(action='DESELECT')
        for obj in objs:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.join()
        objs[0].name = 'Merged_' + mat_name
    bpy.ops.object.select_all(action='DESELECT')
    print('MERGED_MESHES', len(bpy.data.objects))


def export_glb(path, merge_by_material=False):
    """导出 GLB（与 skill 的 export_glb.py 参数一致）。"""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if merge_by_material:
        merge_meshes_by_material()
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format='GLB',
        export_apply=True,
        export_yup=True,
        export_materials='EXPORT',
        export_cameras=False,
        export_lights=False,
        use_visible=True,
        use_renderable=True,
    )
    print('GLB_SAVED', path, os.path.getsize(path))
