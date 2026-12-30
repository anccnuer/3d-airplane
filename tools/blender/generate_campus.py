# -*- coding: utf-8 -*-
"""按燕京小学平面图重建校园：地面贴图烘焙、建筑、跑道球场设施、围墙校门与远景。"""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(__file__))
import common as C


def add_ground_quad(name, min_x, max_x, min_z, max_z, y, material, collection):
    """世界坐标水平四边形，UV 北边 v=1、南边 v=0，与 numpy 贴图行序一致。"""
    nw = C.world_to_blender((min_x, y, min_z))
    ne = C.world_to_blender((max_x, y, min_z))
    se = C.world_to_blender((max_x, y, max_z))
    sw = C.world_to_blender((min_x, y, max_z))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([nw, ne, se, sw], [], [(0, 3, 2, 1)])
    mesh.update()
    uv_layer = mesh.uv_layers.new(name='UVMap')
    uvs = {0: (0.0, 1.0), 1: (1.0, 1.0), 2: (1.0, 0.0), 3: (0.0, 0.0)}
    for polygon in mesh.polygons:
        for loop_idx in polygon.loop_indices:
            vertex_idx = mesh.loops[loop_idx].vertex_index
            uv_layer.data[loop_idx].uv = uvs[vertex_idx]
    obj = bpy.data.objects.new(name, mesh)
    collection.objects.link(obj)
    obj.data.materials.append(material)
    return obj


def hex_rgb(hex_color):
    text = hex_color.lstrip('#')
    return np.array([int(text[i:i + 2], 16) / 255.0 for i in (0, 2, 4)], dtype=np.float32)


def build_ground_image(layout):
    """按实拍烘焙：灰方砖庭院、旧红胶跑道、深绿条纹人工草皮与深灰沥青球场。"""
    campus = layout['campus']
    palette = layout['groundPalette']
    width, height = 1536, 1536
    pixels = np.zeros((height, width, 4), dtype=np.float32)
    pixels[:, :, :3] = hex_rgb('#7fa96a')
    pixels[:, :, 3] = 1.0

    xs = (np.arange(width, dtype=np.float32) + 0.5) / width * campus['width'] - campus['width'] / 2
    zs = (np.arange(height, dtype=np.float32) + 0.5) / height * campus['depth'] - campus['depth'] / 2
    xx, zz = np.meshgrid(xs, zs)

    def noise(scale):
        ix = np.floor(xx * scale).astype(np.int32)
        iz = np.floor(zz * scale).astype(np.int32)
        h = ((ix * 73856093) ^ (iz * 19349663) ^ ((ix + iz) * 83492791)) & 255
        return (h.astype(np.float32) / 255.0) - 0.5

    def paint(mask, color, alpha=1.0):
        rgb = hex_rgb(color) if isinstance(color, str) else color
        if alpha >= 1.0:
            pixels[mask, :3] = rgb
        else:
            pixels[mask, :3] = pixels[mask, :3] * (1 - alpha) + rgb * alpha

    def rect_mask(rect, inset=0.0):
        return ((xx >= rect['minX'] + inset) & (xx <= rect['maxX'] - inset) &
                (zz >= rect['minZ'] + inset) & (zz <= rect['maxZ'] - inset))

    def rect(rect, color, alpha=1.0, inset=0.0):
        paint(rect_mask(rect, inset), color, alpha)

    def capsule_mask(cx, radius, min_z, max_z, inset=0.0):
        rad = max(0.1, radius - inset)
        straight = (zz >= min_z) & (zz <= max_z) & (np.abs(xx - cx) <= rad)
        top = (zz < min_z) & (np.hypot(xx - cx, zz - min_z) <= rad)
        bottom = (zz > max_z) & (np.hypot(xx - cx, zz - max_z) <= rad)
        return straight | top | bottom

    def capsule_outline(cx, radius, min_z, max_z, inset, thickness, color, alpha=1.0):
        outer = capsule_mask(cx, radius, min_z, max_z, inset - thickness / 2)
        inner = capsule_mask(cx, radius, min_z, max_z, inset + thickness / 2)
        paint(outer & ~inner, color, alpha)

    def line_mask(x1, z1, x2, z2, thickness):
        dx, dz = x2 - x1, z2 - z1
        length_sq = dx * dx + dz * dz
        if length_sq < 1e-8:
            return np.zeros_like(xx, dtype=bool)
        t = np.clip(((xx - x1) * dx + (zz - z1) * dz) / length_sq, 0.0, 1.0)
        return np.hypot(xx - (x1 + t * dx), zz - (z1 + t * dz)) <= thickness / 2

    def line(x1, z1, x2, z2, thickness, color, alpha=1.0):
        paint(line_mask(x1, z1, x2, z2, thickness), color, alpha)

    def circle_mask(cx, cz, radius, thickness=None):
        dist = np.hypot(xx - cx, zz - cz)
        if thickness is None:
            return dist <= radius
        return np.abs(dist - radius) <= thickness / 2

    def circle(cx, cz, radius, thickness, color, alpha=1.0):
        paint(circle_mask(cx, cz, radius, thickness), color, alpha)

    # 1) 灰色方砖校园地面（带砖缝、细微色差与轻微磨损）
    paving = layout['paving']
    p_mask = rect_mask(paving)
    tile = 1.05
    tx = np.mod(xx - paving['minX'], tile)
    tz = np.mod(zz - paving['minZ'], tile)
    grout = (tx < 0.055) | (tz < 0.055)
    tone = np.clip(1.0 + noise(0.9) * 0.07 + noise(4.0) * 0.03, 0.88, 1.12)
    base = np.broadcast_to(hex_rgb(palette['paving']), (height, width, 3)).copy()
    base *= tone[:, :, None]
    base[grout & p_mask] *= 0.82
    pixels[p_mask, :3] = base[p_mask]
    for belt in layout['greenBelts']:
        rect(belt, '#7fa96a')
    rect(layout['westStreet'], '#8d8b87')
    rect(layout['southStreet'], '#8d8b87')
    line(layout['westStreet']['minX'] + 5.5, -80, layout['westStreet']['minX'] + 5.5, 80, 0.3, '#e8e5dc', 0.75)
    # 人行道、牙石与黄色边线
    line(paving['minX'] - 0.6, paving['minZ'], paving['minX'] - 0.6, paving['maxZ'], 1.6, '#c9c5bc')
    line(paving['minX'], paving['maxZ'] + 0.6, paving['maxX'], paving['maxZ'] + 0.6, 1.6, '#c9c5bc')
    line(paving['minX'] - 1.45, paving['minZ'], paving['minX'] - 1.45, paving['maxZ'], 0.22, '#d8b44a', 0.8)
    for z in np.arange(-78, 82, 8):
        line(layout['westStreet']['minX'] + 5.5, z, layout['westStreet']['minX'] + 5.5, z + 3.5, 0.28, '#f4f1e9')
    for x in np.arange(-84, 90, 8):
        line(x, layout['southStreet']['minZ'] + 5.5, x + 3.5, layout['southStreet']['minZ'] + 5.5, 0.28, '#f4f1e9')
    # 西门广场红砖镶边与彩色运动数字地砖
    west_gate_x = paving['minX']
    for gz in [13.0, 15.5, 24.5, 27.0]:
        line(west_gate_x, gz, west_gate_x + 26, gz, 0.36, '#b0574b', 0.75)
    tile_colors = ['#5a95b8', '#6ea663', '#c96b5c', '#d8b84e', '#7a78b2']
    for row in range(3):
        for col in range(9):
            cx = west_gate_x + 5 + col * 2.6
            cz = 6.0 + row * 2.6
            if (row * 7 + col * 3) % 4 != 0:
                continue
            color = tile_colors[(row * 5 + col * 2) % len(tile_colors)]
            rect({'minX': cx - 0.65, 'maxX': cx + 0.65, 'minZ': cz - 0.65, 'maxZ': cz + 0.65},
                 color, 0.55)
    # 庭院淡黄/橙色旧运动标线
    for x0, z0, x1, z1 in [
        (-66, -66, -30, -66), (-66, -30, -30, -30), (-66, -66, -66, -30),
        (-20, -20, 16, -20), (-20, 8, 16, 8)
    ]:
        line(x0, z0, x1, z1, 0.14, '#d7b264', 0.32)
    # 建筑投影与墙脚残雪
    for building in layout['buildings']:
        shadow = {'minX': building['minX'] + 1.6, 'maxX': building['maxX'] + 1.6,
                  'minZ': building['minZ'] + 2.4, 'maxZ': building['maxZ'] + 2.4}
        rect(shadow, '#2d3237', 0.08)
        bed = {'minX': building['minX'] - 1.5, 'maxX': building['maxX'] + 1.5,
               'minZ': building['minZ'] - 1.5, 'maxZ': building['maxZ'] + 1.5}
        snow = rect_mask(bed) & ~rect_mask(building) & (noise(0.8) > 0.28) & (noise(2.2) > 0.0)
        paint(snow, '#edf2f2', 0.6)

    # 2) 操场旧红胶区（矩形铺装 + 椭圆四道跑道 + 内圈条纹草坪）
    apron = layout['trackRect']
    oval = layout['trackOval']
    field = layout['trackField']
    oval_mask = capsule_mask(oval['centerX'], oval['radius'],
                             oval['straightMinZ'], oval['straightMaxZ'])
    rect(apron, palette['rubber'])
    rubber_grain = rect_mask(apron) & (noise(3.5) > 0.0)
    paint(rubber_grain, palette['rubberDark'], 0.25)
    # 椭圆外侧右上角的浅灰铺装
    corner = (rect_mask(apron) & (zz < oval['straightMinZ']) &
              (xx > oval['centerX']) & ~oval_mask)
    paint(corner, palette['paving'])
    for inset in oval['laneInsets']:
        capsule_outline(oval['centerX'], oval['radius'], oval['straightMinZ'], oval['straightMaxZ'],
                        inset, 0.24, palette['line'], 0.62)

    grass_mask = capsule_mask(field['centerX'], field['radius'],
                              field['straightMinZ'], field['straightMaxZ'])
    stripe = 3.4
    stripe_start = field['straightMinZ'] - field['radius']
    stripe_end = field['straightMaxZ'] + field['radius']
    for index in range(30):
        z0 = stripe_start + index * stripe
        if z0 > stripe_end:
            break
        paint(grass_mask & (zz >= z0) & (zz < z0 + stripe),
              palette['grassLight'] if index % 2 == 0 else palette['grassDark'])
    paint(grass_mask & (noise(4.0) > 0.25), '#214c29', 0.09)
    capsule_outline(field['centerX'], field['radius'], field['straightMinZ'], field['straightMaxZ'],
                    0.0, 0.24, '#274029', 0.7)

    # 3) 草坪上的足球白线与篮球罚球区/三分线（实拍为多功能人工草皮）
    pitch = layout['pitch']
    marks = layout['pitchMarkings']
    lw = marks['lineWidth']
    line_color = palette['line']
    line_alpha = 0.85
    pcx = (pitch['minX'] + pitch['maxX']) / 2
    pcz = (pitch['minZ'] + pitch['maxZ']) / 2
    line(pitch['minX'], pitch['minZ'], pitch['maxX'], pitch['minZ'], lw, line_color, line_alpha)
    line(pitch['minX'], pitch['maxZ'], pitch['maxX'], pitch['maxZ'], lw, line_color, line_alpha)
    line(pitch['minX'], pitch['minZ'], pitch['minX'], pitch['maxZ'], lw, line_color, line_alpha)
    line(pitch['maxX'], pitch['minZ'], pitch['maxX'], pitch['maxZ'], lw, line_color, line_alpha)
    line(pitch['minX'], pcz, pitch['maxX'], pcz, lw, line_color, line_alpha)
    circle(pcx, pcz, marks['centerCircleRadius'], lw, line_color, line_alpha)
    for end in ('minZ', 'maxZ'):
        sign = 1 if end == 'minZ' else -1
        for half_w, depth in [(marks['penaltyBoxHalfWidth'], marks['penaltyBoxDepth']),
                              (marks['goalBoxHalfWidth'], marks['goalBoxDepth'])]:
            box = {'minX': pcx - half_w, 'maxX': pcx + half_w,
                   'minZ': pitch[end], 'maxZ': pitch[end] + sign * depth}
            z_min, z_max = min(box['minZ'], box['maxZ']), max(box['minZ'], box['maxZ'])
            line(box['minX'], z_min, box['maxX'], z_min, lw * 0.85, line_color, line_alpha)
            line(box['minX'], z_max, box['maxX'], z_max, lw * 0.85, line_color, line_alpha)
            line(box['minX'], z_min, box['minX'], z_max, lw * 0.85, line_color, line_alpha)
            line(box['maxX'], z_min, box['maxX'], z_max, lw * 0.85, line_color, line_alpha)
        arc_z = pitch[end] + sign * marks['penaltyBoxDepth']
        paint(circle_mask(pcx, arc_z, marks['penaltyArcRadius'], lw * 0.85) &
              ((zz > arc_z) if sign > 0 else (zz < arc_z)), line_color, line_alpha)

    # 4) 智慧楼前双篮球场：深灰沥青 + 红褐边 + 白线
    courts = layout['courts']
    split = layout['courtSplitX']
    rect(courts, '#596462')
    for x1, z1, x2, z2 in [
        (courts['minX'], courts['minZ'], courts['maxX'], courts['minZ']),
        (courts['minX'], courts['maxZ'], courts['maxX'], courts['maxZ']),
        (courts['minX'], courts['minZ'], courts['minX'], courts['maxZ']),
        (courts['maxX'], courts['minZ'], courts['maxX'], courts['maxZ'])
    ]:
        line(x1, z1, x2, z2, 0.42, '#96493f', 0.9)
        line(x1, z1, x2, z2, 0.18, '#ffffff', 0.9)
    line(split, courts['minZ'], split, courts['maxZ'], 0.18, '#ffffff', 0.9)
    court_z = (courts['minZ'] + courts['maxZ']) / 2
    for left, right in [(courts['minX'], split), (split, courts['maxX'])]:
        center = (left + right) / 2
        line(center, courts['minZ'], center, courts['maxZ'], 0.16, '#ffffff', 0.9)
        circle(center, court_z, 3.0, 0.16, '#ffffff', 0.9)
        key = {'minX': left + 0.4, 'maxX': left + 5.6,
               'minZ': court_z - 3.6, 'maxZ': court_z + 3.6}
        paint(rect_mask(key), '#734b46', 0.9)
        line(key['minX'], key['minZ'], key['maxX'], key['minZ'], 0.15, '#ffffff', 0.9)
        line(key['minX'], key['maxZ'], key['maxX'], key['maxZ'], 0.15, '#ffffff', 0.9)
        line(key['maxX'], key['minZ'], key['maxX'], key['maxZ'], 0.15, '#ffffff', 0.9)
        key2 = {'minX': right - 5.6, 'maxX': right - 0.4,
                'minZ': court_z - 3.6, 'maxZ': court_z + 3.6}
        paint(rect_mask(key2), '#734b46', 0.9)
        line(key2['minX'], key2['minZ'], key2['maxX'], key2['minZ'], 0.15, '#ffffff', 0.9)
        line(key2['minX'], key2['maxZ'], key2['maxX'], key2['maxZ'], 0.15, '#ffffff', 0.9)
        line(key2['minX'], key2['minZ'], key2['minX'], key2['maxZ'], 0.15, '#ffffff', 0.9)
        circle(left + 5.6, court_z, 2.4, 0.15, '#ffffff', 0.9)
        circle(right - 5.6, court_z, 2.4, 0.15, '#ffffff', 0.9)

    # 5) 南侧红色橡胶上的三列两行练习区（褪色白线）
    sand = layout['sandPit']
    grid = layout['sandPitGrid']
    rect(sand, palette['rubberDark'])
    border_w, border_a = 0.2, 0.42
    line(sand['minX'], sand['minZ'], sand['maxX'], sand['minZ'], border_w, line_color, border_a)
    line(sand['minX'], sand['maxZ'], sand['maxX'], sand['maxZ'], border_w, line_color, border_a)
    line(sand['minX'], sand['minZ'], sand['minX'], sand['maxZ'], border_w, line_color, border_a)
    line(sand['maxX'], sand['minZ'], sand['maxX'], sand['maxZ'], border_w, line_color, border_a)
    for col in grid['columns']:
        line(col, sand['minZ'], col, sand['maxZ'], border_w, line_color, border_a)
    for row in grid['rows']:
        line(sand['minX'], row, sand['maxX'], row, border_w, line_color, border_a)

    image = bpy.data.images.new('Campus_Ground', width=width, height=height, alpha=True)
    image.colorspace_settings.name = 'sRGB'
    image.pixels.foreach_set(np.flipud(pixels).ravel().tolist())
    image.pack()
    return image


def side_placement(side, center_x, center_z, half_w, half_d, offset):
    if side == 'north':
        return (center_x, 0, center_z - half_d - offset), math.pi
    if side == 'west':
        return (center_x - half_w - offset, 0, center_z), -math.pi / 2
    if side == 'east':
        return (center_x + half_w + offset, 0, center_z), math.pi / 2
    return (center_x, 0, center_z + half_d + offset), 0.0


SIDE_NORMALS = {
    'north': (0, 0, -1), 'south': (0, 0, 1),
    'west': (-1, 0, 0), 'east': (1, 0, 0)
}


def facade_anchor(building, side, offset=0.0, out=0.0):
    """返回立面上指定偏移处的世界坐标与外法线。"""
    cx = (building['minX'] + building['maxX']) / 2
    cz = (building['minZ'] + building['maxZ']) / 2
    half_w = (building['maxX'] - building['minX']) / 2
    half_d = (building['maxZ'] - building['minZ']) / 2
    if side == 'north':
        return (cx + offset, building['minZ'] - out), SIDE_NORMALS[side]
    if side == 'south':
        return (cx + offset, building['maxZ'] + out), SIDE_NORMALS[side]
    if side == 'west':
        return (building['minX'] - out, cz + offset), SIDE_NORMALS[side]
    return (building['maxX'] + out, cz + offset), SIDE_NORMALS[side]


def create_building(building, col, mats, font, layout, cavity=None):
    bid = building['id']
    width = building['maxX'] - building['minX']
    depth = building['maxZ'] - building['minZ']
    cx = (building['minX'] + building['maxX']) / 2
    cz = (building['minZ'] + building['maxZ']) / 2
    height = building['height']
    attached = set(building.get('attachedSides') or [])
    stairwells = building.get('stairwells') or []
    small_windows = building.get('windowStyle') == 'small'
    annex = building.get('windowStyle') == 'annex'
    room_cavity = cavity['room'] if cavity and cavity['buildingId'] == bid else None
    exit_window = cavity['window'] if room_cavity else None
    entrances = [e for e in layout['entrances'] if e['buildingId'] == bid]
    motto_signs = [s for s in layout['mottoSigns'] if s['buildingId'] == bid]

    body_mat = C.make_material('Bld_Wall_%s' % bid, building['wall'], roughness=0.88)
    roof_mat = C.make_material('Bld_Roof_%s' % bid, building['roof'], roughness=0.82)
    cornice_mat = mats['cornice']
    window_band = mats['window_band']
    window_glass = mats['window_glass']
    door_mat = C.make_material('Bld_Door_%s' % bid, building['doorColor'], roughness=0.8) \
        if building.get('doorColor') else mats['door']

    def body_box(name, min_v, max_v, material=None):
        center = [(min_v[i] + max_v[i]) / 2 for i in range(3)]
        size = [max_v[i] - min_v[i] for i in range(3)]
        if min(size) > 0.01:
            C.add_box(name, center, size, material or body_mat, col)

    if room_cavity:
        # 二楼内嵌起始教室：楼体拆成楼板与三面墙，南墙由教室墙段承担
        bx0, bx1 = building['minX'], building['maxX']
        bz0, bz1 = building['minZ'], building['maxZ']
        rx0, rx1 = room_cavity['min'][0], room_cavity['max'][0]
        ry0, ry1 = room_cavity['min'][1], room_cavity['max'][1]
        rz0 = room_cavity['min'][2]
        body_box('Bld_%s_FloorLow' % bid, (bx0, 0, bz0), (bx1, ry0, bz1))
        body_box('Bld_%s_FloorHigh' % bid, (bx0, ry1, bz0), (bx1, height, bz1))
        body_box('Bld_%s_WallNorth' % bid, (bx0, ry0, bz0), (bx1, ry1, rz0))
        body_box('Bld_%s_WallWest' % bid, (bx0, ry0, rz0), (rx0, ry1, bz1))
        body_box('Bld_%s_WallEast' % bid, (rx1, ry0, rz0), (bx1, ry1, bz1))
    else:
        C.add_box('Bld_%s_Body' % bid, (cx, height / 2, cz),
                  (width, height, depth), body_mat, col)

    # 平屋顶 + 白色檐口 + 红色女儿墙（实拍均无深色坡顶）
    overhang = lambda side: 0.1 if side in attached else (0.75 if annex else 0.55)
    ow, oe = overhang('west'), overhang('east')
    on, os = overhang('north'), overhang('south')
    C.add_box('Bld_%s_Cornice' % bid,
              (cx + (oe - ow) / 2, height + 0.08, cz + (os - on) / 2),
              (width + ow + oe + 0.3, 0.34, depth + on + os + 0.3), cornice_mat, col)
    C.add_box('Bld_%s_Roof' % bid,
              (cx + (oe - ow) / 2, height + 0.5, cz + (os - on) / 2),
              (width + ow + oe - 0.2, 0.52, depth + on + os - 0.2), roof_mat, col)

    floors = building.get('floors') or max(1, round(height / 4))
    floor_height = height / floors
    door_specs = building.get('doors') or [
        {'side': building.get('doorSide') or 'south', 'offset': 0}
    ]

    def door_width(side):
        if small_windows:
            return 1.6
        return min(4.0, (width if side in ('north', 'south') else depth) * 0.35)

    def blocked_by_stair(side, offset, pad=0.8):
        return any(stair['side'] == side and
                   abs(offset - stair['offset']) < stair['width'] / 2 + pad
                   for stair in stairwells)

    def near_door(side, offset, pad=1.0):
        for entrance in entrances:
            if entrance['side'] == side and abs(entrance['offset'] - offset) < \
                    (entrance.get('width') or 2.2) / 2 + pad:
                return True
        return any(door['side'] == side and abs(door['offset'] - offset) < dw / 2 + pad
                   for door in door_specs for dw in [door_width(side)])

    def door_gaps(side, pad=0.4):
        """立面门洞区间（沿立面相对中心），供勒脚、雨水管和栅栏横杆避让。"""
        intervals = []
        for entrance in entrances:
            if entrance['side'] == side:
                half = (entrance.get('width') or 2.2) / 2 + pad
                intervals.append((entrance['offset'] - half, entrance['offset'] + half))
        for door in door_specs:
            if door['side'] == side and not blocked_by_stair(side, door['offset'], pad=0.0):
                half = door_width(side) / 2 + pad
                intervals.append((door['offset'] - half, door['offset'] + half))
        intervals.sort()
        merged = []
        for start, end in intervals:
            if merged and start <= merged[-1][1]:
                merged[-1] = (merged[-1][0], max(merged[-1][1], end))
            else:
                merged.append((start, end))
        return merged

    def add_facade(side, x, z, length, along_x, sign):
        if side in attached:
            return
        spacing = 9.0 if small_windows else (6.0 if annex else building.get('bandSpacing', 4.5))
        band_w = 1.7 if small_windows else (2.6 if annex else building.get('bandWidth', 1.8))
        columns = max(2, int(length / spacing))
        tag = 'Bld_%s_%s' % (bid, side)

        def pos(offset, y, out):
            return (x + offset, y, z + sign * out) if along_x else (x + sign * out, y, z + offset)

        def box_at(name, offset, y, out, size, material):
            if not along_x:
                size = (size[2], size[1], size[0])
            C.add_box(name, pos(offset, y, out), size, material, col)

        # 厕所西立面由彩绘墙统一绘制窗与门，避免重复
        if bid == 'toilet' and side == 'west':
            return

        # 勒脚在门洞处断开，避免横穿门口；楼层水平分缝与檐下横线保持完整
        plinth_cursor = -length / 2
        plinth_idx = 0
        for gap_start, gap_end in door_gaps(side, pad=0.35) + [(length / 2, length / 2)]:
            if gap_start > plinth_cursor + 0.05:
                box_at(tag + '_Plinth_%d' % plinth_idx, (plinth_cursor + gap_start) / 2, 0.22, 0.05,
                       (gap_start - plinth_cursor, 0.44, 0.12), mats['concrete'])
                plinth_idx += 1
            plinth_cursor = max(plinth_cursor, gap_end)
        for floor in range(1, floors):
            box_at(tag + '_Seam_%d' % floor, 0, floor_height * floor, 0.035,
                   (length + 0.05, 0.055, 0.08), roof_mat)
        if annex:
            box_at(tag + '_TrimLow', 0, 0.62, 0.05, (length + 0.1, 0.14, 0.12), cornice_mat)
            box_at(tag + '_TrimHigh', 0, height - 0.6, 0.05, (length + 0.1, 0.16, 0.12), cornice_mat)
        # 每隔一段距离一根白色落水管与墙脚小方通风口（避开门口）
        pipe_count = max(2, int(length / 10))
        for idx in range(1, pipe_count):
            off = -length / 2 + idx * (length / pipe_count)
            if not near_door(side, off, 0.6):
                box_at(tag + '_Pipe_%d' % idx, off, height / 2, 0.14,
                       (0.14, height - 0.3, 0.14), cornice_mat)
            if not near_door(side, off + 0.55, 0.6):
                box_at(tag + '_Vent_%d' % idx, off + 0.55, 0.85, 0.06,
                       (0.55, 0.36, 0.1), mats['metal'])

        for column in range(columns):
            offset = -length / 2 + ((column + 0.5) / columns) * length
            if blocked_by_stair(side, offset) or near_door(side, offset):
                continue
            bx = x + (offset if along_x else 0)
            bz = z + (0 if along_x else offset)
            if small_windows:
                wy = height - 0.95
                frame_size = (band_w, 1.05, 0.08) if along_x else (0.08, 1.05, band_w)
                glass_size = (band_w - 0.35, 0.72, 0.05) if along_x else (0.05, 0.72, band_w - 0.35)
                frame_pos = pos(offset, wy, 0.04)
                glass_pos = pos(offset, wy, 0.09)
                C.add_box(tag + '_WinFrame_%d' % column, frame_pos, frame_size, window_band, col)
                C.add_box(tag + '_Win_%d' % column, glass_pos, glass_size, window_glass, col)
                continue
            if annex:
                # 单层附属房：白色框大窗（双扇）+ 白色横竖窗棂
                wy = height * 0.56
                box_at(tag + '_WinFrame_%d' % column, offset, wy, 0.05,
                       (band_w + 0.3, 1.95, 0.1), window_band)
                box_at(tag + '_Win_%d' % column, offset, wy, 0.11,
                       (band_w - 0.1, 1.55, 0.06), window_glass)
                box_at(tag + '_Mullion_%d' % column, offset, wy, 0.15,
                       (0.07, 1.55, 0.04), window_band)
                box_at(tag + '_Transom_%d' % column, offset, wy + 0.32, 0.15,
                       (band_w - 0.1, 0.06, 0.04), window_band)
                continue
            # 竖向白色窗带：起飞窗所在列上下分段，确保 1.8 x 2.4 m 洞口完全贯通
            is_exit_col = bool(exit_window and side == 'south' and along_x and
                               abs(bx - exit_window['x']) < 0.15)
            if is_exit_col:
                lo = exit_window['yMin'] - 0.15
                hi = exit_window['yMax'] + 0.15
                for part, (y0, y1) in enumerate([(0.2, lo), (hi, height - 0.2)]):
                    if y1 - y0 > 0.05:
                        part_size = (band_w, y1 - y0, 0.08) if along_x else (0.08, y1 - y0, band_w)
                        C.add_box(tag + '_Band_%d_%d' % (column, part),
                                  pos(offset, (y0 + y1) / 2, 0.04), part_size,
                                  window_band, col)
            else:
                band_size = (band_w, height - 0.4, 0.08) if along_x else (0.08, height - 0.4, band_w)
                C.add_box(tag + '_Band_%d' % column,
                          pos(offset, height / 2, 0.04), band_size, window_band, col)
            glass_w = band_w * 0.72
            glass_h = min(1.65, floor_height * 0.42)
            for floor in range(floors):
                y = floor_height * (floor + 0.5) + 0.18
                if y + glass_h / 2 > height - 0.3:
                    continue
                if (exit_window and side == 'south' and along_x and
                        abs(bx - exit_window['x']) < 0.15 and
                        abs(y - exit_window['y']) < floor_height * 0.6):
                    continue
                box_at(tag + '_Win_%d_%d' % (column, floor), offset, y, 0.09,
                       (glass_w, glass_h, 0.05), window_glass)
                box_at(tag + '_Mullion_%d_%d' % (column, floor), offset, y, 0.13,
                       (0.06, glass_h, 0.04), window_band)
                box_at(tag + '_Transom_%d_%d' % (column, floor), offset, y + glass_h * 0.18, 0.13,
                       (glass_w, 0.06, 0.04), window_band)
                box_at(tag + '_Sill_%d_%d' % (column, floor), offset, y - glass_h / 2 - 0.08, 0.12,
                       (band_w + 0.16, 0.1, 0.2), window_band)
                # 空调外机（隔列布置）
                if (column + floor) % 3 == 0 and floor > 0:
                    box_at(tag + '_AC_%d_%d' % (column, floor),
                           offset + band_w / 2 + 0.55, y - glass_h / 2 - 0.55, 0.35,
                           (0.78, 0.55, 0.42), mats['ac'])
                    box_at(tag + '_ACGrille_%d_%d' % (column, floor),
                           offset + band_w / 2 + 0.55, y - glass_h / 2 - 0.55, 0.58,
                           (0.58, 0.4, 0.04), mats['metal'])

    add_facade('north', cx, building['minZ'], width, True, -1)
    add_facade('south', cx, building['maxZ'], width, True, 1)
    add_facade('west', building['minX'], cz, depth, False, -1)
    add_facade('east', building['maxX'], cz, depth, False, 1)

    # 凸出的楼梯间塔楼（智慧楼东西两端、北小楼东西楼梯）
    for idx, stair in enumerate(stairwells):
        side = stair['side']
        along_x = side in ('north', 'south')
        sw, sp = stair['width'], stair['protrusion']
        (tx, tz), normal = facade_anchor(building, side, stair['offset'], sp / 2)
        nx, _, nz = normal
        ox, oz = tx + nx * sp / 2, tz + nz * sp / 2
        tower_size = (sw, height, sp) if along_x else (sp, height, sw)
        cornice_size = (sw + 1.2, 0.34, sp + 1.2) if along_x else (sp + 1.2, 0.34, sw + 1.2)
        roof_size = (sw + 1.0, 0.52, sp + 1.0) if along_x else (sp + 1.0, 0.52, sw + 1.0)
        canopy_size = (min(4.6, sw * 0.8), 0.22, 0.9) if along_x else (0.9, 0.22, min(4.6, sw * 0.8))
        frame_size = (2.0, 1.5, 0.08) if along_x else (0.08, 1.5, 2.0)
        glass_size = (1.6, 1.15, 0.05) if along_x else (0.05, 1.15, 1.6)
        C.add_box('Bld_%s_Stair_%d' % (bid, idx), (tx, height / 2, tz),
                  tower_size, body_mat, col)
        C.add_box('Bld_%s_StairCornice_%d' % (bid, idx), (tx, height + 0.08, tz),
                  cornice_size, cornice_mat, col)
        C.add_box('Bld_%s_StairRoof_%d' % (bid, idx), (tx, height + 0.5, tz),
                  roof_size, roof_mat, col)
        C.add_box('Bld_%s_StairCanopy_%d' % (bid, idx),
                  (ox + nx * 0.45, 3.15, oz + nz * 0.45), canopy_size, cornice_mat, col)
        C.add_text_plaque('Bld_%s_StairSign_%d' % (bid, idx), building['name'],
                          (ox + nx * 0.45, 4.6, oz + nz * 0.45), normal,
                          min(5.2, sw * 0.65), 1.2,
                          mats['sign_board'], mats['red_sign'], col, font=font,
                          text_ratio=0.7, offset=0.06)
        for floor in range(1, floors):
            wy = floor_height * (floor + 0.5) + 1.5
            if wy + 0.8 > height:
                continue
            C.add_box('Bld_%s_StairWinFrame_%d_%d' % (bid, idx, floor),
                      (ox + nx * 0.04, wy, oz + nz * 0.04), frame_size, window_band, col)
            C.add_box('Bld_%s_StairWin_%d_%d' % (bid, idx, floor),
                      (ox + nx * 0.09, wy, oz + nz * 0.09), glass_size, window_glass, col)

    # 入口：内凹门洞 + 深蓝双开门（带亮窗/把手）+ 白色门套雨棚 + 台阶 + 门牌号
    for index, entrance in enumerate(entrances):
        side = entrance['side']
        along_x = side in ('north', 'south')
        tx, tz = (1.0, 0.0) if along_x else (0.0, 1.0)
        dw = entrance.get('width') or door_width(side)
        dh = min(3.0, max(2.35, floor_height * 0.72)) if not annex else 2.35
        stair = next((s for s in stairwells
                      if s['side'] == side and
                      abs(s['offset'] - entrance['offset']) < s['width'] / 2 + 0.5), None)
        door_out = stair['protrusion'] + 0.16 if stair is not None else 0.14
        (dx, dz), normal = facade_anchor(building, side, entrance['offset'], door_out)
        nx, _, nz = normal

        def door_box(name, along, y, out, size, material):
            px, pz = dx + tx * along + nx * out, dz + tz * along + nz * out
            if not along_x:
                size = (size[2], size[1], size[0])
            C.add_box(name, (px, y, pz), size, material, col)

        # 深色门洞阴影底板，让门体相对墙面形成内凹层次
        door_box('Bld_%s_DoorRecess_%d' % (bid, index), 0, dh / 2, door_out - 0.08,
                 (dw + 0.12, dh + 0.08, 0.12), mats['metal'])
        leaf_h = dh - 0.38
        leaf_w = dw / 2 - 0.05
        for leaf_sign in (-1, 1):
            tag = 'Bld_%s_DoorLeaf_%d_%d' % (bid, index, leaf_sign)
            door_box(tag, leaf_sign * dw / 4, leaf_h / 2, door_out,
                     (leaf_w, leaf_h, 0.14), door_mat)
            door_box(tag + '_Glass', leaf_sign * dw / 4, leaf_h - 0.52, door_out + 0.08,
                     (leaf_w - 0.28, 0.62, 0.04), window_glass)
            door_box(tag + '_Handle', leaf_sign * 0.15, 1.05, door_out + 0.11,
                     (0.05, 0.34, 0.06), mats['silver'])
        # 门楣亮窗与白色门套（左右门柱 + 上过梁）
        door_box('Bld_%s_DoorTransom_%d' % (bid, index), 0, dh - 0.19, door_out + 0.03,
                 (dw - 0.12, 0.30, 0.08), window_glass)
        jamb_w = 0.18
        for jamb_sign in (-1, 1):
            door_box('Bld_%s_DoorJamb_%d_%d' % (bid, index, jamb_sign),
                     jamb_sign * (dw / 2 + jamb_w / 2), (dh + 0.22) / 2, door_out + 0.04,
                     (jamb_w, dh + 0.22, 0.28), window_band)
        door_box('Bld_%s_DoorLintel_%d' % (bid, index), 0, dh + 0.11, door_out + 0.04,
                 (dw + 2 * jamb_w, 0.24, 0.28), window_band)
        door_box('Bld_%s_DoorThreshold_%d' % (bid, index), 0, 0.08, door_out + 0.16,
                 (dw + 0.5, 0.14, 0.42), mats['steps'])
        if entrance.get('canopy'):
            door_box('Bld_%s_Canopy_%d' % (bid, index), 0, dh + 0.44, door_out + 0.68,
                     (dw + 1.4, 0.22, 1.42), cornice_mat)
            for bracket_sign in (-1, 1):
                door_box('Bld_%s_CanopyBracket_%d_%d' % (bid, index, bracket_sign),
                         bracket_sign * (dw / 2 + 0.45), dh + 0.2, door_out + 0.35,
                         (0.12, 0.44, 0.74), mats['concrete'])
        # 台阶
        step_count = entrance.get('steps') or 2
        for step in range(step_count):
            out = door_out + 0.42 + step * 0.42
            door_box('Bld_%s_Step_%d_%d' % (bid, index, step), 0,
                     0.24 - step * 0.08, out,
                     (dw + 0.9, 0.16, 0.45), mats['steps'])
        if entrance.get('number'):
            plaque_pos = (dx + nx * 0.2 + tx * (dw / 2 + 0.95), dh + 0.85,
                          dz + nz * 0.2 + tz * (dw / 2 + 0.95))
            C.add_text_plaque('Bld_%s_DoorNo_%d' % (bid, index), entrance['number'],
                              plaque_pos, normal, 0.9, 0.65,
                              mats['sign_board'], mats['sign_ink'], col, font=font,
                              text_ratio=0.7, offset=0.05)
        if entrance.get('ramp'):
            # 不锈钢扶手坡道
            for side_sign in (-1, 1):
                rx = dx + nx * 1.4 + tx * side_sign * dw / 2
                rz = dz + nz * 1.4 + tz * side_sign * dw / 2
                C.add_box('Bld_%s_Ramp_%d_%d' % (bid, index, side_sign),
                          (rx, 0.55, rz), (0.08, 0.9, 0.08), mats['silver'], col)

    # 兼容保留了 doors 字段但未列入 entrances 的门（如智慧楼楼梯间门）
    for index, door in enumerate(door_specs):
        stair = next((s for s in stairwells
                      if s['side'] == door['side'] and
                      abs(s['offset'] - door['offset']) < s['width'] / 2 + 0.5), None)
        if stair is None:
            continue
        if any(e['side'] == door['side'] and abs(e['offset'] - stair['offset']) < 0.5
               for e in entrances):
            continue
        dw = door_width(door['side'])
        dh = 2.5
        (dx, dz), _ = facade_anchor(building, door['side'], stair['offset'],
                                    stair['protrusion'] + 0.16)
        size = (dw, dh, 0.3) if door['side'] in ('north', 'south') else (0.3, dh, dw)
        C.add_box('Bld_%s_StairDoor_%d' % (bid, index), (dx, dh / 2, dz), size, door_mat, col)

    # 金色竖排校训与绿叶片/太阳徽标
    for idx, sign in enumerate(motto_signs):
        side = sign['side']
        if side in attached:
            continue
        (dx, dz), normal = facade_anchor(building, side, sign['offset'], 0.16)
        nx, _, nz = normal
        ink = mats['gold'] if sign['color'] == 'gold' else (
            mats['blue_sign'] if sign['color'] == 'blue' else cornice_mat)
        lines = list(reversed(sign['lines']))
        step = sign['charHeight'] * 1.65
        base_y = sign['y'] - (len(lines) - 1) * step / 2
        for line_idx, text in enumerate(lines):
            C.add_text_sign('Bld_%s_Motto_%d_%d' % (bid, idx, line_idx), text,
                            (dx + nx * 0.04, base_y + line_idx * step, dz + nz * 0.04),
                            normal, sign['charHeight'], ink, col, font=font)
        if sign.get('emblem') == 'leaf':
            ey = base_y + len(lines) * step + 0.6
            C.add_box('Bld_%s_Emblem_%d' % (bid, idx), (dx + nx * 0.16, ey, dz + nz * 0.16),
                      (0.14, 1.3, 0.9), mats['emblem_green'], col, rotation_y=0.4)
        elif sign.get('emblem') == 'sun':
            ey = base_y + len(lines) * step + 0.6
            C.add_cylinder('Bld_%s_Emblem_%d' % (bid, idx), (dx + nx * 0.16, ey, dz + nz * 0.16),
                           0.65, 0.12, mats['gold'], col, vertices=10)

    if building.get('showLabel') is not False and not building.get('signOnStairwell'):
        label_width = min(10, max(3.4, len(building['name']) * 1.7 + 1.2))
        label_height = label_width / 4
        placement, _ = side_placement(building['labelSide'], cx, cz,
                                      width / 2, depth / 2, 0.09)
        normal = SIDE_NORMALS[building['labelSide']]
        center = (placement[0], max(1.9, height - 0.8 - label_height / 2), placement[2])
        C.add_text_plaque('Bld_%s_Sign' % bid, building['name'],
                          center, normal, label_width, label_height,
                          mats['sign_board'], mats['sign_ink'], col, font=font,
                          text_ratio=0.7, offset=0.05)


def add_leafless_tree(idx, tree, mats, col):
    """冬季落叶树：树干与分叉枝条，不带绿色球冠。"""
    x, z = tree['x'], tree['z']
    scale = tree['scale']
    poplar = tree.get('kind') == 'poplar'
    height = (9.0 if poplar else 4.0) * scale
    radius = (0.19 if poplar else 0.14) * scale
    C.add_cylinder('Prop_TreeTrunk_%d' % idx, (x, height / 2, z),
                   radius, height, mats['trunk'], col,
                   radius_top=radius * 0.45, vertices=6)
    branches = 5 if poplar else 4
    for branch in range(branches):
        angle = (branch / branches) * math.pi * 2 + idx * 0.7
        tilt = 0.42 if poplar else 0.62
        by = height * (0.45 + 0.1 * (branch % 3))
        blen = (2.6 if poplar else 1.5) * scale
        # 世界方向 (dx, dy, dz) -> Blender 方向 (dx, -dz, dy)
        dx = math.cos(angle) * math.sin(tilt)
        dz = math.sin(angle) * math.sin(tilt)
        dy = math.cos(tilt)
        direction = Vector((dx, -dz, dy)).normalized()
        center = Vector(C.world_to_blender((x, by, z))) + direction * (blen / 2)
        obj = C.add_cylinder('Prop_TreeBranch_%d_%d' % (idx, branch),
                             (0, 0, 0), radius * 0.3, blen, mats['trunk'], col,
                             radius_top=radius * 0.1, vertices=5)
        obj.location = center
        obj.rotation_euler = direction.to_track_quat('Z', 'Y').to_euler()


def add_picket_beds(layout, mats, col):
    """建筑墙脚白色 PVC 栅栏 + 绿篱 + 残雪（避让门与起飞窗）。"""
    entrances = layout['entrances']
    exit_window = layout['classroomCavity']['window']
    for building in layout['buildings']:
        bid = building['id']
        if bid == 'toilet':
            continue
        attached = set(building.get('attachedSides') or [])
        width = building['maxX'] - building['minX']
        depth = building['maxZ'] - building['minZ']
        for side in ('north', 'south', 'east', 'west'):
            if side in attached:
                continue
            length = width if side in ('north', 'south') else depth
            if length < 6:
                continue
            along_x = side in ('north', 'south')
            gaps = []
            for e in entrances:
                if e['buildingId'] == bid and e['side'] == side:
                    half = (e.get('width') or 2.2) / 2 + 1.0
                    gaps.append((e['offset'] - half, e['offset'] + half))
            for door in building.get('doors') or []:
                if door['side'] == side:
                    gaps.append((door['offset'] - 2.0, door['offset'] + 2.0))
            if bid == 'teaching-west' and side == 'south':
                cx = (building['minX'] + building['maxX']) / 2
                win_off = exit_window['x'] - cx
                gaps.append((win_off - 2.2, win_off + 2.2))
            gaps.sort()
            merged = []
            for start, end in gaps:
                if merged and start <= merged[-1][1]:
                    merged[-1] = (merged[-1][0], max(merged[-1][1], end))
                else:
                    merged.append((start, end))
            count = max(3, int(length / 0.75))
            for idx in range(count):
                offset = -length / 2 + (idx + 0.5) * (length / count)
                if any(start <= offset <= end for start, end in merged):
                    continue
                (px, pz), normal = facade_anchor(building, side, offset, 0.78)
                tag = 'Prop_Picket_%s_%s_%d' % (bid, side, idx)
                C.add_box(tag, (px, 0.3, pz), (0.08, 0.6, 0.08), mats['picket'], col)
                # 栅栏内侧低矮绿篱与残雪
                bx, bz = px - normal[0] * 0.28, pz - normal[2] * 0.28
                if idx % 2 == 0:
                    C.add_icosphere('Prop_Shrub_%s_%s_%d' % (bid, side, idx),
                                    (bx, 0.42, bz), 0.34, mats['shrub'], col, subdivisions=1)
                if idx % 5 == 0:
                    C.add_box('Prop_Snow_%s_%s_%d' % (bid, side, idx),
                              (bx, 0.06, bz), (0.8, 0.1, 0.65), mats['snow'], col)
            # 栅栏横杆按门洞与起飞窗分段，避免横穿入口
            rail_cursor = -length / 2
            rail_idx = 0
            for gap_start, gap_end in merged + [(length / 2, length / 2)]:
                seg_start = max(rail_cursor, -length / 2)
                seg_end = min(gap_start, length / 2)
                if seg_end - seg_start > 0.3:
                    (px, pz), _ = facade_anchor(building, side,
                                                (seg_start + seg_end) / 2, 0.78)
                    rail_size = ((seg_end - seg_start, 0.06, 0.05) if along_x
                                 else (0.05, 0.06, seg_end - seg_start))
                    C.add_box('Prop_PicketRail_%s_%s_%d' % (bid, side, rail_idx),
                              (px, 0.48, pz), rail_size, mats['picket'], col)
                    rail_idx += 1
                rail_cursor = max(rail_cursor, gap_end)


def add_wall_art(layout, mats, col, font):
    """操场边儿童运动彩绘矮墙与体育横幅围栏。"""
    for idx, art in enumerate(layout['wallArt']):
        min_v, max_v = art['min'], art['max']
        cx = (min_v[0] + max_v[0]) / 2
        cz = (min_v[2] + max_v[2]) / 2
        sx = max_v[0] - min_v[0]
        sz = max_v[2] - min_v[2]
        height = max_v[1]
        along_x = sx > sz
        normal = SIDE_NORMALS[art['facing']]
        nx, _, nz = normal
        length = sx if along_x else sz
        face_offset = (sz if along_x else sx) / 2 + 0.07
        tag = 'Prop_WallArt_%d' % idx
        if art['style'] == 'sportsMural':
            body_mat = mats['mural_sky']
            C.add_box(tag + '_Wall', (cx, height / 2, cz), (sx, height, sz), body_mat, col)
            C.add_box(tag + '_Coping', (cx, height + 0.1, cz),
                      (sx + 0.2, 0.2, sz + 0.2), mats['coping'], col)
            # 草地色带与彩色卡通人物
            grass_size = (sx - 0.06, 0.72, 0.06) if along_x else (0.06, 0.72, sz - 0.06)
            C.add_box(tag + '_Grass',
                      (cx + nx * face_offset, 0.36, cz + nz * face_offset),
                      grass_size, mats['mural_grass'], col)
            for fig in range(max(2, int(length / 7))):
                off = -length / 2 + (fig + 0.5) * (length / max(2, int(length / 7)))
                fx = cx + (off if along_x else nx * face_offset)
                fz = cz + (nz * face_offset if along_x else off)
                color = [mats['banner_blue'], mats['banner_yellow'], mats['red_sign'],
                         mats['banner_green']][fig % 4]
                C.add_box(tag + '_Fig_%d' % fig,
                          (fx + nx * 0.05, 1.0, fz + nz * 0.05),
                          (0.42, 0.62, 0.08) if along_x else (0.08, 0.62, 0.42), color, col)
                C.add_icosphere(tag + '_Head_%d' % fig,
                                (fx + nx * 0.05, 1.48, fz + nz * 0.05),
                                0.22, mats['wall'], col)
                # 高位小横窗
                if fig % 2 == 0:
                    wx = cx + (off + 2.0 if along_x else nx * face_offset)
                    wz = cz + (nz * face_offset if along_x else off + 2.0)
                    C.add_box(tag + '_Win_%d' % fig, (wx, 1.92, wz),
                              (0.95, 0.42, 0.07) if along_x else (0.07, 0.42, 0.95),
                              mats['window_glass'], col)
                # 蓝紫拱门 + 紫帘
                if fig % 3 == 1:
                    dx = cx + (off + 3.2 if along_x else nx * face_offset)
                    dz = cz + (nz * face_offset if along_x else off + 3.2)
                    C.add_box(tag + '_Door_%d' % fig, (dx, 0.95, dz),
                              (0.95, 1.9, 0.1) if along_x else (0.1, 1.9, 0.95),
                              mats['door'], col)
                    curtain_x = dx + nx * 0.08 - (0.45 if along_x else 0)
                    curtain_z = dz + nz * 0.08 - (0 if along_x else 0.45)
                    C.add_box(tag + '_Curtain_%d' % fig, (curtain_x, 0.95, curtain_z),
                              (0.32, 1.85, 0.08) if along_x else (0.08, 1.85, 0.32),
                              mats['purple'], col)
            C.add_text_plaque(tag + '_Text', '夏满芒夏 相连',
                              (cx + nx * (face_offset + 0.04), 1.55,
                               cz + nz * (face_offset + 0.04)), normal,
                              min(8.0, length * 0.32), 0.7,
                              mats['sign_board'], mats['blue_sign'], col, font=font,
                              text_ratio=0.68, offset=0.05)
        else:
            # 深色铁艺围栏 + 彩色运动横幅
            length = sx if along_x else sz
            C.add_box(tag + '_Rail', (cx, 1.0, cz),
                      (sx, 0.08, 0.08) if along_x else (0.08, 0.08, sz), mats['metal'], col)
            for bar in range(max(3, int(length / 2.5))):
                off = -length / 2 + (bar + 0.5) * (length / max(3, int(length / 2.5)))
                bx = cx + (off if along_x else 0)
                bz = cz + (0 if along_x else off)
                C.add_box(tag + '_Bar_%d' % bar, (bx, 1.0, bz),
                          (0.06, 2.0, 0.06), mats['metal'], col)
            for wave, color in enumerate([mats['banner_blue'], mats['banner_green'], mats['banner_yellow']]):
                C.add_box(tag + '_Wave_%d' % wave,
                          (cx + nx * face_offset, 0.55 + wave * 0.42,
                           cz + nz * face_offset),
                          (sx - 0.2, 0.28, 0.06) if along_x else (0.06, 0.28, sz - 0.2),
                          color, col)
            C.add_text_plaque(tag + '_Banner', '运动·改变·于体育',
                              (cx + nx * (face_offset + 0.04), 2.25,
                               cz + nz * (face_offset + 0.04)), normal,
                              min(18.0, length * 0.75), 0.95,
                              mats['sign_board'], mats['blue_sign'], col, font=font,
                              text_ratio=0.68, offset=0.05)


def add_west_gate_detail(layout, mats, col, font):
    """西门银色伸缩门、铁艺围栏、砖柱与安全宣传牌。"""
    beams = layout['gateBeams']
    west = beams[0]
    z0 = west['z'] - west['length'] / 2 + 1.0
    z1 = west['z'] + west['length'] / 2 - 1.0
    count = max(6, int((z1 - z0) / 0.55))
    for idx in range(count):
        z = z0 + (idx + 0.5) * (z1 - z0) / count
        C.add_box('Prop_GateBar_%d' % idx, (west['x'], 1.1, z),
                  (0.08, 2.2, 0.08), mats['silver'], col)
        if idx % 3 == 0:
            C.add_box('Prop_GateCross_%d' % idx, (west['x'], 2.2, z),
                      (0.1, 0.1, 0.42), mats['silver'], col)
    for idx, post in enumerate(layout['gatePosts']):
        cx = (post['min'][0] + post['max'][0]) / 2
        cz = (post['min'][2] + post['max'][2]) / 2
        C.add_box('Prop_GatePier_%d' % idx, (cx, 1.6, cz),
                  (1.0, 3.2, 1.0), mats['brick_pier'], col)
        C.add_box('Prop_GatePierCap_%d' % idx, (cx, 3.3, cz),
                  (1.2, 0.2, 1.2), mats['coping'], col)
    # 黑色铁艺围栏装饰与门侧安全牌
    fence_x = layout['fence'][2]['min'][0]
    for idx, z in enumerate([11.5, 10.0, 8.5, 29.0, 30.5, 32.0]):
        C.add_box('Prop_IronPost_%d' % idx, (fence_x, 1.4, z),
                  (0.1, 2.8, 0.1), mats['metal'], col)
    C.add_text_plaque('Prop_Sign_Jingye', '敬业奉献',
                      (fence_x + 0.35, 2.3, 11.0), (1, 0, 0),
                      2.4, 0.8, mats['sign_board'], mats['blue_sign'], col,
                      font=font, text_ratio=0.65, offset=0.05)
    C.add_text_plaque('Prop_Sign_Risk', '风险四色',
                      (fence_x + 0.35, 1.8, 30.0), (1, 0, 0),
                      2.6, 1.4, mats['mural_sky'], mats['sign_ink'], col,
                      font=font, text_ratio=0.45, offset=0.05)


def add_campus_props(layout, mats, col, font):
    """实拍中的宣传栏、展示台、LED 屏、垃圾桶、蓝底座篮架等设施。"""
    for idx, prop in enumerate(layout['props']):
        kind = prop['kind']
        x, z = prop['x'], prop['z']
        rot = prop.get('rotationY') or 0.0
        along_z = abs(rot) > 0.5
        tag = 'Prop_%s_%d' % (kind, idx)
        if kind == 'bulletin':
            size = (0.14, 1.45, 2.8) if along_z else (2.8, 1.45, 0.14)
            C.add_box(tag + '_Case', (x, 1.35, z), size, mats['metal'], col)
            face = (0.04, 1.25, 2.5) if along_z else (2.5, 1.25, 0.04)
            off = 0.09 if along_z else 0.09
            C.add_box(tag + '_Face',
                      (x + (off if along_z else 0), 1.35, z + (0 if along_z else off)),
                      face, mats['sign_board'], col)
            canopy = (0.5, 0.14, 3.2) if along_z else (3.2, 0.14, 0.5)
            C.add_box(tag + '_Canopy', (x, 2.2, z), canopy, mats['concrete'], col)
        elif kind == 'displayStand':
            obj = C.add_box(tag, (x, 0.55, z + 0.3), (1.2, 0.72, 0.08), mats['sign_board'], col)
            obj.rotation_euler = (0.32, 0.0, 0.0)
        elif kind == 'led':
            w = prop.get('width') or 4.0
            h = prop.get('height') or 2.6
            size = (0.24, h, w) if along_z else (w, h, 0.24)
            C.add_box(tag + '_Screen', (x, 2.4 + h / 2, z), size, mats['led'], col)
            frame = (0.1, h + 0.16, w + 0.16) if along_z else (w + 0.16, h + 0.16, 0.1)
            C.add_box(tag + '_Frame', (x - (0.14 if along_z else 0), 2.4 + h / 2,
                                       z - (0 if along_z else 0.14)),
                      frame, mats['silver'], col)
        elif kind == 'notice':
            w = prop.get('width') or 2.4
            h = prop.get('height') or 1.5
            C.add_box(tag + '_Post', (x, 1.0, z - 0.12), (0.1, 2.0, 0.1), mats['metal'], col)
            C.add_text_plaque(tag, '小学生守则', (x, 1.9, z), (0, 0, 1),
                              w, h, mats['sign_board'], mats['red_sign'], col,
                              font=font, text_ratio=0.5, offset=0.05)
        elif kind == 'bin':
            C.add_box(tag + '_Blue', (x, 0.5, z), (0.5, 1.0, 0.45), mats['bin_blue'], col)
            C.add_box(tag + '_Green', (x + 0.56, 0.5, z), (0.5, 1.0, 0.45), mats['bin_green'], col)
        elif kind == 'mailbox':
            C.add_box(tag, (x, 0.85, z), (1.6, 1.7, 0.5), mats['silver'], col)
        elif kind == 'booth':
            C.add_box(tag, (x, 1.15, z), (1.05, 2.3, 0.95), mats['metal'], col)
            C.add_box(tag + '_Glass', (x, 1.35, z + 0.5), (0.8, 1.1, 0.05), mats['window_glass'], col)
        elif kind == 'planter':
            C.add_cylinder(tag, (x, 0.42, z), 0.85, 0.84, mats['wood'], col, vertices=10)
        elif kind == 'bench':
            C.add_box(tag, (x, 0.45, z), (1.6, 0.1, 0.55), mats['wood'], col)
        elif kind == 'bollard':
            C.add_cylinder(tag, (x, 0.45, z), 0.13, 0.9, mats['banner_yellow'], col, vertices=8)
        elif kind == 'flagpole':
            C.add_cylinder(tag, (x, (prop.get('height') or 11) / 2, z),
                           0.07, prop.get('height') or 11, mats['silver'], col, vertices=8)
        elif kind == 'courtHoop':
            board_size = (0.08, 1.05, 1.8) if along_z else (1.8, 1.05, 0.08)
            fx, fz = math.sin(rot), math.cos(rot)
            pole_x, pole_z = x - fx * 1.0, z - fz * 1.0
            C.add_box(tag + '_Base', (pole_x, 0.32, pole_z), (1.25, 0.64, 1.25), mats['bin_blue'], col)
            C.add_box(tag + '_Pole', (pole_x, 2.0, pole_z), (0.16, 3.6, 0.16), mats['hoop'], col)
            C.add_box(tag + '_Board', (x, 3.15, z), board_size, mats['hoop'], col)
            C.add_cylinder(tag + '_Rim', (x + fx * 0.45, 3.05, z + fz * 0.45),
                           0.35, 0.08, mats['rim'], col, vertices=10)


def add_neighborhood(layout, mats, col):
    """周边 5-6 层住宅与远处高层塔楼 + 架空电线。"""
    for idx, block in enumerate(layout['neighborhood']):
        cx = (block['minX'] + block['maxX']) / 2
        cz = (block['minZ'] + block['maxZ']) / 2
        w = block['maxX'] - block['minX']
        d = block['maxZ'] - block['minZ']
        h = block['height']
        tone = block['tone']
        tag = 'Prop_Neighbor_%d' % idx
        if block['style'] == 'apartment':
            body = mats['apartment_red'] if tone < 0.55 else mats['apartment_cream']
            C.add_box(tag + '_Body', (cx, h / 2, cz), (w, h, d), body, col)
            # 红坡顶（用扁棱台近似）
            roof_base = [(block['minX'] - 0.6, h, block['minZ'] - 0.6),
                         (block['maxX'] + 0.6, h, block['minZ'] - 0.6),
                         (block['maxX'] + 0.6, h, block['maxZ'] + 0.6),
                         (block['minX'] - 0.6, h, block['maxZ'] + 0.6)]
            roof_top = [(block['minX'] + 1.2, h + 2.4, block['minZ'] + 1.2),
                        (block['maxX'] - 1.2, h + 2.4, block['minZ'] + 1.2),
                        (block['maxX'] - 1.2, h + 2.4, block['maxZ'] - 1.2),
                        (block['minX'] + 1.2, h + 2.4, block['maxZ'] - 1.2)]
            C.add_prism(tag + '_Roof', roof_base, roof_top, mats['roof_tile'], col)
            # 封闭阳台与空调外机
            floors = max(4, int(h / 3.0))
            for floor in range(1, floors):
                fy = floor * (h / floors)
                C.add_box(tag + '_Balcony_%d' % floor,
                          (cx, fy, cz + d / 2 + 0.35),
                          (w - 2.0, 1.5, 0.7), mats['window_glass'], col)
                C.add_box(tag + '_Rail_%d' % floor,
                          (cx, fy - 0.6, cz + d / 2 + 0.7),
                          (w - 2.0, 0.85, 0.08), mats['cornice'], col)
                if floor % 2 == 0:
                    C.add_box(tag + '_AC_%d' % floor,
                              (cx - w / 3, fy - 1.0, cz + d / 2 + 0.25),
                              (0.7, 0.5, 0.4), mats['ac'], col)
        else:
            body = mats['tower_orange'] if tone > 0.72 else (
                mats['tower_cream'] if tone > 0.35 else mats['tower_grey'])
            C.add_box(tag + '_Body', (cx, h / 2, cz), (w, h, d), body, col)
            floors = max(10, int(h / 3.2))
            for floor in range(1, floors):
                fy = floor * (h / floors)
                C.add_box(tag + '_Band_%d' % floor,
                          (cx, fy, cz), (w + 0.06, 0.55, d + 0.06),
                          mats['window_glass'], col)
            C.add_box(tag + '_Cap', (cx, h + 0.8, cz),
                      (w * 0.5, 1.6, d * 0.5), body, col)
    for idx, wire in enumerate(layout['wires']):
        a = Vector(C.world_to_blender(wire['from']))
        b = Vector(C.world_to_blender(wire['to']))
        delta = b - a
        obj = C.add_cylinder('Prop_Wire_%d' % idx,
                             tuple((a + b) / 2), 0.03, delta.length,
                             mats['metal'], col, vertices=4)
        obj.rotation_euler = delta.to_track_quat('Z', 'Y').to_euler()


def main():
    layout = C.load_layout()
    C.reset_scene()
    col = C.get_collection('Campus')
    font = C.load_cjk_font()
    facade = layout['facade']
    campus = layout['campus']

    mats = {
        'grass': C.make_material('Campus_Grass', '#7fa96a', roughness=1.0),
        'wall': C.make_material('Campus_Wall', '#f0ede5', roughness=0.9),
        'wall_red': C.make_material('Campus_WallRed', facade['wall'], roughness=0.88),
        'cornice': C.make_material('Campus_Cornice', facade['cornice'], roughness=0.75),
        'coping': C.make_material('Campus_Coping', '#e8e2c8', roughness=0.85),
        'concrete': C.make_material('Campus_Concrete', '#b9b7b1', roughness=0.95),
        'steps': C.make_material('Campus_Steps', '#8c8a85', roughness=0.95),
        'silver': C.make_material('Campus_Silver', '#c4c9cc', roughness=0.45, metallic=0.5),
        'metal': C.make_material('Campus_Metal', '#4b5055', roughness=0.7, metallic=0.3),
        'ac': C.make_material('Campus_AC', '#e2e0d8', roughness=0.7),
        'led': C.make_material('Campus_LED', '#1f2326', roughness=0.4, metallic=0.15),
        'wood': C.make_material('Campus_Wood', '#b8894c', roughness=0.9),
        'brick_pier': C.make_material('Campus_BrickPier', '#5b2d29', roughness=0.9),
        'purple': C.make_material('Campus_Purple', '#7a4b7a', roughness=0.9),
        'bin_blue': C.make_material('Campus_BinBlue', '#2a5c9a', roughness=0.75),
        'bin_green': C.make_material('Campus_BinGreen', '#3b7d4e', roughness=0.75),
        'mural_sky': C.make_material('Campus_MuralSky', '#5ca8c9', roughness=0.9),
        'mural_grass': C.make_material('Campus_MuralGrass', '#4e8a46', roughness=0.95),
        'banner_blue': C.make_material('Campus_BannerBlue', '#2f8fc0', roughness=0.85),
        'banner_green': C.make_material('Campus_BannerGreen', '#86bf5c', roughness=0.85),
        'banner_yellow': C.make_material('Campus_BannerYellow', '#ecd75c', roughness=0.85),
        'hedge': C.make_material('Campus_Hedge', '#4d6b3c', roughness=0.95),
        'shrub': C.make_material('Campus_Shrub', '#3f5f36', roughness=0.95),
        'snow': C.make_material('Campus_Snow', '#edf2f2', roughness=0.95),
        'trunk': C.make_material('Campus_Trunk', '#7d756b', roughness=0.95),
        'picket': C.make_material('Campus_Picket', facade['picket'], roughness=0.8),
        'window_band': C.make_material('Campus_WindowBand', facade['window'], roughness=0.72),
        'window_glass': C.make_material('Campus_WindowGlass', facade['glass'], roughness=0.3, metallic=0.18),
        'door': C.make_material('Campus_Door', facade['door'], roughness=0.75),
        'gold': C.make_material('Campus_Gold', facade['gold'], roughness=0.45, metallic=0.35),
        'blue_sign': C.make_material('Campus_BlueSign', '#2a6fb0', roughness=0.8),
        'emblem_green': C.make_material('Campus_EmblemGreen', '#5d9b4c', roughness=0.8),
        'sign_board': C.make_material('Campus_SignBoard', '#f7f4ec', roughness=0.9),
        'sign_ink': C.make_material('Campus_SignInk', '#253a4d', roughness=0.9),
        'red_sign': C.make_material('Campus_RedSign', '#8b2e2e', roughness=0.9),
        'hoop': C.make_material('Campus_Hoop', '#f4f1e9', roughness=0.8),
        'rim': C.make_material('Campus_Rim', '#d9822b', roughness=0.6, metallic=0.2),
        'stone': C.make_material('Campus_Stone', '#cbb99c', roughness=0.9),
        'signpost': C.make_material('Campus_SignPost', '#6f7a80', roughness=0.8),
        'street_blue': C.make_material('Campus_StreetBlue', '#2f5d86', roughness=0.8),
        'road': C.make_material('Campus_Road', '#8d8b87', roughness=1.0),
        'apartment_red': C.make_material('Campus_ApartmentRed', '#a35e55', roughness=0.94),
        'apartment_cream': C.make_material('Campus_ApartmentCream', '#d8cdb8', roughness=0.94),
        'roof_tile': C.make_material('Campus_RoofTile', '#8f4940', roughness=0.9),
        'tower_grey': C.make_material('Campus_TowerGrey', '#b9c0c6', roughness=0.95),
        'tower_cream': C.make_material('Campus_TowerCream', '#d8d1c3', roughness=0.95),
        'tower_orange': C.make_material('Campus_TowerOrange', '#c98c61', roughness=0.95),
    }

    # 校园外的地面
    C.add_box('Field_OuterGround', (0, -0.12, 0), (700, 0.08, 700), mats['road'], col)

    # 校园地面（按实拍烘焙的贴图）
    ground_image = build_ground_image(layout)
    ground_mat = C.textured_material('Field_GroundMat', ground_image, roughness=0.96)
    add_ground_quad('Field_Ground',
                    -campus['width'] / 2, campus['width'] / 2,
                    -campus['depth'] / 2, campus['depth'] / 2,
                    -0.02, ground_mat, col)

    # 建筑
    for building in layout['buildings']:
        create_building(building, col, mats, font, layout, layout.get('classroomCavity'))

    # 围墙、校门门楣与门牌
    for idx, seg in enumerate(layout['fence']):
        C.add_box_aabb('Prop_Fence_%d' % idx, seg, mats['wall'], col)
        C.add_box('Prop_FenceCoping_%d' % idx,
                  ((seg['min'][0] + seg['max'][0]) / 2, 2.45,
                   (seg['min'][2] + seg['max'][2]) / 2),
                  (seg['max'][0] - seg['min'][0] + 0.16, 0.18,
                   seg['max'][2] - seg['min'][2] + 0.16), mats['coping'], col)
    for idx, beam in enumerate(layout['gateBeams']):
        C.add_box('Prop_GateBeam_%d' % idx, (beam['x'], 2.9, beam['z']),
                  (0.5, 0.45, beam['length']), mats['coping'], col)
    for idx, sign in enumerate(layout['gateSigns']):
        normal = (1, 0, 0) if sign['x'] < 0 else (-1, 0, 0)
        C.add_text_plaque('Prop_GateSign_%d' % idx, sign['text'],
                          (sign['x'], 2.9, sign['z']), normal, 3.2, 1.0,
                          mats['red_sign'], C.make_material('Prop_GateSignFg', '#ffffff', roughness=0.9),
                          col, font=font, text_ratio=0.75, offset=0.05)
    add_west_gate_detail(layout, mats, col, font)

    # 绿篱与花坛
    for idx, box in enumerate(layout['hedges'] + layout['planters']):
        C.add_box_aabb('Prop_Hedge_%d' % idx, box, mats['hedge'], col)
    add_picket_beds(layout, mats, col)

    # 冬季无叶树
    for idx, tree in enumerate(layout['trees']):
        add_leafless_tree(idx, tree, mats, col)

    add_wall_art(layout, mats, col, font)
    add_campus_props(layout, mats, col, font)

    # 校名石与街道名牌
    stone = layout['schoolStone']
    C.add_box('Prop_SchoolStone', (stone['x'], 0.6, stone['z']),
              (0.6, 1.2, 2.8), mats['stone'], col)
    C.add_text_plaque('Prop_SchoolStoneSign', '燕京小学',
                      (stone['x'] + 0.34, 0.72, stone['z']), (1, 0, 0),
                      2.4, 0.6, mats['sign_board'], mats['red_sign'], col,
                      font=font, text_ratio=0.72, offset=0.04)
    sign_pos = layout['streetSign']
    C.add_box('Prop_StreetSignPost', (sign_pos['x'], 1.4, sign_pos['z']),
              (0.16, 2.8, 0.16), mats['signpost'], col)
    C.add_text_plaque('Prop_StreetSign_West', '燕京南北街',
                      (sign_pos['x'] + 0.1, 2.35, sign_pos['z']), (1, 0, 0),
                      3.6, 0.8, mats['street_blue'],
                      C.make_material('Campus_StreetText', '#ffffff', roughness=0.9),
                      col, font=font, text_ratio=0.7, offset=0.04)
    C.add_text_plaque('Prop_StreetSign_South', '南新西道',
                      (sign_pos['x'], 1.45, sign_pos['z'] + 0.1), (0, 0, 1),
                      3.6, 0.8, mats['street_blue'],
                      C.make_material('Campus_StreetText', '#ffffff', roughness=0.9),
                      col, font=font, text_ratio=0.7, offset=0.04)

    # 周边居民楼、高层与架空线
    add_neighborhood(layout, mats, col)

    # 保存地面贴图用于核对
    tex_dir = os.path.join(C.ROOT, 'assets', 'blender', 'textures')
    os.makedirs(tex_dir, exist_ok=True)
    ground_image.filepath_raw = os.path.join(tex_dir, 'campus_ground.png')
    ground_image.file_format = 'PNG'
    ground_image.save()

    blend = os.path.join(C.BLENDS_DIR, 'campus.blend')
    glb = os.path.join(C.MODELS_DIR, 'campus.glb')
    C.save_blend(blend)
    C.export_glb(glb, merge_by_material=True)


if __name__ == '__main__':
    main()
