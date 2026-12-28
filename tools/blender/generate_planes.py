# -*- coding: utf-8 -*-
"""重建 5 种战机模型：+Z 为机头方向，带可旋转 Propeller_* 节点，烘焙 PLANE_SCALE。"""
import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(__file__))
import common as C


def ring(rx, ry, z, y_center=0.0, sides=8):
    return [
        (math.cos((i + 0.5) / sides * math.pi * 2) * rx,
         y_center + math.sin((i + 0.5) / sides * math.pi * 2) * ry,
         z)
        for i in range(sides)
    ]


def add_wing(name, points, thickness, material, col):
    """四边形机翼（世界坐标）→ 上下表面棱台。"""
    bottom = [(x, y - thickness / 2, z) for (x, y, z) in points]
    top = [(x, y + thickness / 2, z) for (x, y, z) in points]
    return C.add_prism(name, bottom, top, material, col)


def add_fin(name, points, thickness, material, col):
    """垂直尾翼/撑杆（世界坐标，厚度沿 X）。"""
    left = [(x - thickness / 2, y, z) for (x, y, z) in points]
    right = [(x + thickness / 2, y, z) for (x, y, z) in points]
    return C.add_prism(name, left, right, material, col)


def add_propeller(hub_name, center, radius, materials, col, blades=2):
    """创建可旋转的螺旋桨枢纽（空节点）与桨叶，Babylon 按名称查找。"""
    hub = bpy.data.objects.new(hub_name, None)
    col.objects.link(hub)
    hub.location = C.world_to_blender(center)
    # hub 局部 +Z 对齐世界 +Z（机头方向），Babylon 绕局部 Z 旋转即可驱动螺旋桨
    hub.rotation_euler = (math.pi / 2, 0, 0)
    for index in range(blades):
        angle = index * math.pi * 2 / blades
        blade = C.add_box(hub_name + '_Blade_%d' % index,
                          (0, 0, 0), (radius * 0.9, 0.09, 0.035),
                          materials['dark'], col)
        blade.parent = hub
        blade.location = (math.cos(angle) * radius * 0.45, math.sin(angle) * radius * 0.45, 0)
        blade.rotation_euler = (0, 0, angle)
    spinner = C.add_cylinder(hub_name + '_Spinner', (0, 0, 0),
                             0.09, 0.22, materials['metal'], col,
                             radius_top=0.01, vertices=8)
    spinner.parent = hub
    spinner.location = (0, 0, 0.11)
    spinner.rotation_euler = (0, 0, 0)
    return hub


def materials_for(plane):
    color = plane['color']
    return {
        'body': C.make_material('Plane_Body', color, roughness=0.5, metallic=0.1),
        'wing': C.make_material('Plane_Wing', color, roughness=0.55, metallic=0.08),
        'dark': C.make_material('Plane_Dark', '#1b2436', roughness=0.5, metallic=0.25),
        'accent': C.make_material('Plane_Accent', '#f6ead2', roughness=0.6, emissive=color, emissive_strength=0.16),
        'glass': C.make_material('Plane_Glass', '#9ed8f2', roughness=0.18, metallic=0.1,
                                 alpha=0.82, emissive=color, emissive_strength=0.12),
        'metal': C.make_material('Plane_Metal', '#7c8798', roughness=0.4, metallic=0.45),
    }


def build_sparrow(mats, col):
    C.add_loft('Plane_Fuselage', [
        ring(0.09, 0.12, -1.15), ring(0.16, 0.20, -0.55),
        ring(0.24, 0.28, 0.15), ring(0.22, 0.24, 0.75), ring(0.14, 0.15, 1.20)
    ], mats['body'], col)
    # 双翼
    add_wing('Plane_LowerWing', [
        (-1.25, 0.02, 0.20), (1.25, 0.02, 0.20),
        (1.25, 0.02, -0.35), (-1.25, 0.02, -0.35)
    ], 0.07, mats['wing'], col)
    add_wing('Plane_UpperWing', [
        (-1.18, 0.72, 0.32), (1.18, 0.72, 0.32),
        (1.18, 0.72, -0.18), (-1.18, 0.72, -0.18)
    ], 0.07, mats['wing'], col)
    for side in (-1, 1):
        C.add_box('Plane_Strut_%d' % side, (side * 0.85, 0.37, 0.0),
                  (0.05, 0.72, 0.05), mats['metal'], col)
        C.add_box('Plane_Cabane_%d' % side, (side * 0.28, 0.5, 0.1),
                  (0.05, 0.48, 0.05), mats['metal'], col)
    add_wing('Plane_Tailplane', [
        (-0.48, 0.04, -0.98), (0.48, 0.04, -0.98),
        (0.48, 0.04, -1.22), (-0.48, 0.04, -1.22)
    ], 0.05, mats['wing'], col)
    add_fin('Plane_Rudder', [
        (0, 0.05, -0.85), (0, 0.55, -1.18), (0, 0.55, -1.28), (0, 0.05, -1.28)
    ], 0.05, mats['accent'], col)
    C.add_icosphere('Plane_Canopy', (0, 0.30, 0.20), 0.24, mats['glass'], col, subdivisions=1)
    C.add_cylinder('Plane_Engine', (0, 0, 1.15), 0.17, 0.28, mats['metal'], col, vertices=8)
    add_propeller('Propeller_0', (0, 0, 1.32), 0.52, mats, col, blades=2)


def build_falcon(mats, col):
    C.add_loft('Plane_Fuselage', [
        ring(0.08, 0.10, -1.40), ring(0.18, 0.20, -0.70),
        ring(0.28, 0.30, 0.20), ring(0.24, 0.26, 0.90), ring(0.06, 0.07, 1.55)
    ], mats['body'], col)
    add_wing('Plane_Wing', [
        (-1.45, 0.0, -0.95), (1.45, 0.0, -0.95),
        (0.32, 0.0, 0.60), (-0.32, 0.0, 0.60)
    ], 0.08, mats['wing'], col)
    add_wing('Plane_Tailplane', [
        (-0.62, 0.02, -1.05), (0.62, 0.02, -1.05),
        (0.22, 0.02, -1.36), (-0.22, 0.02, -1.36)
    ], 0.06, mats['wing'], col)
    add_fin('Plane_Rudder', [
        (0, 0.10, -0.65), (0, 0.68, -1.28), (0, 0.68, -1.40), (0, 0.10, -1.40)
    ], 0.06, mats['accent'], col)
    C.add_loft('Plane_Canopy', [
        ring(0.16, 0.14, -0.10, 0.26), ring(0.20, 0.22, 0.35, 0.28),
        ring(0.08, 0.10, 0.75, 0.22)
    ], mats['glass'], col)
    for side in (-1, 1):
        C.add_box('Plane_Intake_%d' % side, (side * 0.28, -0.05, 0.38),
                  (0.16, 0.22, 0.62), mats['dark'], col)
    add_propeller('Propeller_0', (0, 0, 1.58), 0.56, mats, col, blades=3)


def build_anvil(mats, col):
    C.add_loft('Plane_Fuselage', [
        ring(0.16, 0.18, -1.50), ring(0.26, 0.30, -0.80),
        ring(0.34, 0.36, 0.20), ring(0.34, 0.34, 0.95), ring(0.24, 0.26, 1.35)
    ], mats['body'], col)
    add_wing('Plane_Wing', [
        (-1.70, 0.0, 0.45), (1.70, 0.0, 0.45),
        (1.70, 0.0, -0.50), (-1.70, 0.0, -0.50)
    ], 0.12, mats['wing'], col)
    for index, side in enumerate((-1, 1)):
        C.add_cylinder('Plane_Engine_%d' % index, (side * 0.78, -0.02, 0.45),
                       0.24, 0.85, mats['metal'], col, vertices=8)
        add_propeller('Propeller_%d' % index, (side * 0.78, -0.02, 0.92),
                      0.55, mats, col, blades=3)
        add_fin('Plane_Fin_%d' % index, [
            (side * 0.55, 0.05, -0.85), (side * 0.55, 0.62, -1.25),
            (side * 0.55, 0.62, -1.45), (side * 0.55, 0.05, -1.45)
        ], 0.06, mats['accent'], col)
    add_wing('Plane_Tailplane', [
        (-0.95, 0.05, -1.15), (0.95, 0.05, -1.15),
        (0.95, 0.05, -1.45), (-0.95, 0.05, -1.45)
    ], 0.07, mats['wing'], col)
    C.add_box('Plane_Canopy', (0, 0.40, 0.35), (0.42, 0.24, 0.65), mats['glass'], col)


def build_dragonfly(mats, col):
    C.add_loft('Plane_Fuselage', [
        ring(0.07, 0.09, -0.65), ring(0.15, 0.18, 0.10),
        ring(0.20, 0.22, 0.65), ring(0.08, 0.10, 1.40)
    ], mats['body'], col)
    add_wing('Plane_Wing', [
        (-1.30, 0.0, 0.42), (1.30, 0.0, 0.42),
        (1.30, 0.0, -0.30), (-1.30, 0.0, -0.30)
    ], 0.07, mats['wing'], col)
    for index, side in enumerate((-1, 1)):
        C.add_cylinder('Plane_Boom_%d' % index, (side * 0.58, 0.0, -0.75),
                       0.08, 1.55, mats['body'], col, vertices=6)
        add_fin('Plane_Fin_%d' % index, [
            (side * 0.58, 0.02, -1.10), (side * 0.58, 0.46, -1.35),
            (side * 0.58, 0.46, -1.50), (side * 0.58, 0.02, -1.50)
        ], 0.05, mats['accent'], col)
    add_wing('Plane_Tailplane', [
        (-0.68, 0.04, -1.25), (0.68, 0.04, -1.25),
        (0.68, 0.04, -1.50), (-0.68, 0.04, -1.50)
    ], 0.05, mats['wing'], col)
    C.add_icosphere('Plane_Canopy', (0, 0.22, 0.42), 0.20, mats['glass'], col, subdivisions=1)
    add_propeller('Propeller_0', (0, 0, 1.44), 0.50, mats, col, blades=2)


def build_comet(mats, col):
    C.add_loft('Plane_Fuselage', [
        ring(0.12, 0.10, -1.25), ring(0.22, 0.18, -0.30),
        ring(0.25, 0.20, 0.55), ring(0.06, 0.06, 1.55)
    ], mats['body'], col)
    add_wing('Plane_DeltaWing', [
        (-1.35, -0.02, -1.10), (1.35, -0.02, -1.10),
        (0.20, -0.02, 0.95), (-0.20, -0.02, 0.95)
    ], 0.08, mats['wing'], col)
    add_fin('Plane_Rudder', [
        (0, 0.08, -0.40), (0, 0.48, -1.12), (0, 0.48, -1.28), (0, 0.08, -1.28)
    ], 0.05, mats['accent'], col)
    C.add_loft('Plane_Canopy', [
        ring(0.14, 0.12, -0.15, 0.18), ring(0.18, 0.18, 0.35, 0.20),
        ring(0.05, 0.06, 0.85, 0.15)
    ], mats['glass'], col)
    add_propeller('Propeller_0', (0, 0, 1.58), 0.52, mats, col, blades=3)


BUILDERS = {
    'biplane': build_sparrow,
    'swept': build_falcon,
    'heavy': build_anvil,
    'twinboom': build_dragonfly,
    'delta': build_comet,
}


def scale_collection(scale):
    """把全部网格顶点与对象位置烘焙到 PLANE_SCALE，保持身份变换。"""
    for obj in bpy.data.objects:
        if obj.type == 'MESH':
            for vertex in obj.data.vertices:
                vertex.co *= scale
            obj.data.update()
        obj.location *= scale


def main():
    layout = C.load_layout()
    scale = layout['planeScale']
    for plane in layout['planes']:
        C.reset_scene()
        col = C.get_collection('Plane_' + plane['id'])
        mats = materials_for(plane)
        BUILDERS[plane['model']](mats, col)
        scale_collection(scale)
        blend = os.path.join(C.BLENDS_DIR, 'plane-' + plane['id'] + '.blend')
        glb = os.path.join(C.MODELS_DIR, 'plane-' + plane['id'] + '.glb')
        C.save_blend(blend)
        C.export_glb(glb)


if __name__ == '__main__':
    main()
