# -*- coding: utf-8 -*-
"""按燕京小学平面图重建校园：地面贴图烘焙、建筑、跑道球场设施、围墙校门与远景。"""
import math
import os
import sys

import bpy
import numpy as np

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
    campus = layout['campus']
    palette = layout['groundPalette']
    width, height = 1536, 1536
    pixels = np.zeros((height, width, 4), dtype=np.float32)
    pixels[:, :, :3] = hex_rgb('#94b879')
    pixels[:, :, 3] = 1.0

    xs = (np.arange(width, dtype=np.float32) + 0.5) / width * campus['width'] - campus['width'] / 2
    zs = (np.arange(height, dtype=np.float32) + 0.5) / height * campus['depth'] - campus['depth'] / 2
    xx, zz = np.meshgrid(xs, zs)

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

    # 1) 街道、绿化带与建筑投影（投影先铺，避免压暗操场红橡胶）
    rect(layout['paving'], palette['paving'])
    for belt in layout['greenBelts']:
        rect(belt, '#7fa96a')
    rect(layout['westStreet'], '#9b9891')
    rect(layout['southStreet'], '#9b9891')
    # 人行道（街道与校园分界）
    paving = layout['paving']
    line(paving['minX'] - 0.6, paving['minZ'], paving['minX'] - 0.6, paving['maxZ'], 1.6, '#c9c5bc')
    line(paving['minX'], paving['maxZ'] + 0.6, paving['maxX'], paving['maxZ'] + 0.6, 1.6, '#c9c5bc')
    # 街道虚线
    for z in np.arange(-80, 82, 8):
        line(layout['westStreet']['minX'] + 5.5, z, layout['westStreet']['minX'] + 5.5, z + 3.5, 0.3, '#f4f1e9')
    for x in np.arange(-84, 90, 8):
        line(x, layout['southStreet']['minZ'] + 5.5, x + 3.5, layout['southStreet']['minZ'] + 5.5, 0.3, '#f4f1e9')
    for building in layout['buildings']:
        shadow = {'minX': building['minX'] + 1.6, 'maxX': building['maxX'] + 1.6,
                  'minZ': building['minZ'] + 2.4, 'maxZ': building['maxZ'] + 2.4}
        rect(shadow, '#2d3237', 0.07)

    # 2) 操场红色橡胶区（矩形铺装 + 椭圆四道跑道 + 内圈条纹草坪）
    apron = layout['trackRect']
    oval = layout['trackOval']
    field = layout['trackField']
    oval_mask = capsule_mask(oval['centerX'], oval['radius'],
                             oval['straightMinZ'], oval['straightMaxZ'])
    rect(apron, palette['rubber'])
    # 平面图右上角的浅黄铺装：椭圆外侧至矩形边界
    yellow_corner = (rect_mask(apron) & (zz < oval['straightMinZ']) &
                     (xx > oval['centerX']) & ~oval_mask)
    paint(yellow_corner, palette['paving'])
    for inset in oval['laneInsets']:
        capsule_outline(oval['centerX'], oval['radius'], oval['straightMinZ'], oval['straightMaxZ'],
                        inset, 0.22, palette['line'], 0.45)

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
    capsule_outline(field['centerX'], field['radius'], field['straightMinZ'], field['straightMaxZ'],
                    0.0, 0.22, '#3a4f35', 0.65)

    # 3) 足球场白线（全部落在内圈草坪中，不压跑道）
    pitch = layout['pitch']
    marks = layout['pitchMarkings']
    lw = marks['lineWidth']
    line_color = palette['line']
    line_alpha = 0.82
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

    # 4) 双篮球场
    courts = layout['courts']
    split = layout['courtSplitX']
    rect(courts, '#63b7c9')
    line(courts['minX'], courts['minZ'], courts['maxX'], courts['minZ'], 0.18, '#ffffff', 0.9)
    line(courts['minX'], courts['maxZ'], courts['maxX'], courts['maxZ'], 0.18, '#ffffff', 0.9)
    line(courts['minX'], courts['minZ'], courts['minX'], courts['maxZ'], 0.18, '#ffffff', 0.9)
    line(courts['maxX'], courts['minZ'], courts['maxX'], courts['maxZ'], 0.18, '#ffffff', 0.9)
    line(split, courts['minZ'], split, courts['maxZ'], 0.18, '#ffffff', 0.9)
    court_z = (courts['minZ'] + courts['maxZ']) / 2
    for left, right in [(courts['minX'], split), (split, courts['maxX'])]:
        center = (left + right) / 2
        line(center, courts['minZ'], center, courts['maxZ'], 0.16, '#ffffff', 0.9)
        circle(center, court_z, 3.0, 0.16, '#ffffff', 0.9)
        # 两个半场的罚球区位于左右两端（与平面图一致），竖向居中
        key = {'minX': left + 0.4, 'maxX': left + 5.6,
               'minZ': court_z - 4, 'maxZ': court_z + 4}
        paint(rect_mask(key), '#c25b51', 0.92)
        key2 = {'minX': right - 5.6, 'maxX': right - 0.4,
                'minZ': court_z - 4, 'maxZ': court_z + 4}
        paint(rect_mask(key2), '#c25b51', 0.92)
        circle(left + 5.6, court_z, 2.4, 0.16, '#ffffff', 0.9)
        circle(right - 5.6, court_z, 2.4, 0.16, '#ffffff', 0.9)

    # 5) 南侧红色橡胶上的三列两行练习区（白色网格）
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


def create_building(building, col, mats, font, cavity=None):
    bid = building['id']
    width = building['maxX'] - building['minX']
    depth = building['maxZ'] - building['minZ']
    cx = (building['minX'] + building['maxX']) / 2
    cz = (building['minZ'] + building['maxZ']) / 2
    height = building['height']
    attached = set(building.get('attachedSides') or [])
    stairwells = building.get('stairwells') or []
    small_windows = building.get('windowStyle') == 'small'
    room_cavity = cavity['room'] if cavity and cavity['buildingId'] == bid else None
    exit_window = cavity['window'] if room_cavity else None

    body_mat = C.make_material('Bld_Wall_%s' % bid, building['wall'], roughness=0.88)
    roof_mat = C.make_material('Bld_Roof_%s' % bid, building['roof'], roughness=0.82)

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
    overhang = lambda side: 0.1 if side in attached else 0.7
    ow, oe = overhang('west'), overhang('east')
    on, os = overhang('north'), overhang('south')
    C.add_box('Bld_%s_Roof' % bid,
              (cx + (oe - ow) / 2, height + 0.45, cz + (os - on) / 2),
              (width + ow + oe, 0.9, depth + on + os), roof_mat, col)
    if building.get('trim'):
        C.add_box('Bld_%s_Trim' % bid, (cx, height - 0.1, cz),
                  (width + 1.2, 0.4, depth + 1.2),
                  C.make_material('Bld_Trim_%s' % bid, building['trim'], roughness=0.8), col)

    floors = building.get('floors') or max(1, round(height / 4))
    floor_height = height / floors
    door_specs = building.get('doors') or [
        {'side': building.get('doorSide') or 'south', 'offset': 0}
    ]
    window_band = mats['window_band']
    window_glass = mats['window_glass']
    door_mat = C.make_material('Bld_Door_%s' % bid, building['doorColor'], roughness=0.8) \
        if building.get('doorColor') else mats['door']

    def door_width(side):
        if small_windows:
            return 1.6
        return min(4.0, (width if side in ('north', 'south') else depth) * 0.35)

    def blocked_by_stair(side, offset, pad=0.8):
        return any(stair['side'] == side and
                   abs(offset - stair['offset']) < stair['width'] / 2 + pad
                   for stair in stairwells)

    def add_facade(side, x, z, length, along_x, sign):
        if side in attached:
            return
        spacing = 9.0 if small_windows else building.get('bandSpacing', 4.5)
        band_w = 1.7 if small_windows else building.get('bandWidth', 1.8)
        columns = max(2, int(length / spacing))
        dw = door_width(side)
        for column in range(columns):
            offset = -length / 2 + ((column + 0.5) / columns) * length
            if blocked_by_stair(side, offset):
                continue
            if any(door['side'] == side and abs(door['offset'] - offset) < dw / 2 + 0.8
                   for door in door_specs):
                continue
            bx = x + (offset if along_x else 0)
            bz = z + (0 if along_x else offset)
            if small_windows:
                # 单层厕所：靠近檐口的小方窗（带白色窗框）
                wy = height - 0.95
                frame_size = (band_w, 1.05, 0.08) if along_x else (0.08, 1.05, band_w)
                glass_size = (band_w - 0.35, 0.72, 0.05) if along_x else (0.05, 0.72, band_w - 0.35)
                frame_pos = (bx, wy, bz + sign * 0.04 if not along_x else bz)
                glass_pos = (bx + (0 if along_x else sign * 0.09), wy,
                             bz + (sign * 0.09 if along_x else 0))
                C.add_box('Bld_%s_WinFrame_%s_%d' % (bid, side, column),
                          frame_pos, frame_size, window_band, col)
                C.add_box('Bld_%s_Win_%s_%d' % (bid, side, column),
                          glass_pos, glass_size, window_glass, col)
                continue
            # 白色竖向窗带：每层窗，贯穿楼体形成照片中的白色竖条
            band_size = (band_w, height - 0.4, 0.08) if along_x else (0.08, height - 0.4, band_w)
            C.add_box('Bld_%s_Band_%s_%d' % (bid, side, column),
                      (bx, height / 2, bz + sign * 0.04 if not along_x else bz),
                      band_size, window_band, col)
            glass_w = band_w * 0.78
            glass_h = min(1.85, floor_height * 0.55)
            for floor in range(floors):
                y = floor_height * (floor + 0.5)
                if y + 1.0 > height:
                    continue
                if (exit_window and side == 'south' and along_x and
                        abs(bx - exit_window['x']) < 0.1 and
                        abs(y - exit_window['y']) < floor_height * 0.6):
                    continue
                gx = bx + (0 if along_x else sign * 0.09)
                gz = bz + (sign * 0.09 if along_x else 0)
                glass_size = (glass_w, glass_h, 0.05) if along_x else (0.05, glass_h, glass_w)
                C.add_box('Bld_%s_Win_%s_%d_%d' % (bid, side, column, floor),
                          (gx, y, gz), glass_size, window_glass, col)

    add_facade('north', cx, building['minZ'], width, True, -1)
    add_facade('south', cx, building['maxZ'], width, True, 1)
    add_facade('west', building['minX'], cz, depth, False, -1)
    add_facade('east', building['maxX'], cz, depth, False, 1)

    # 凸出的楼梯间塔楼（智慧楼东西两端）
    for idx, stair in enumerate(stairwells):
        sx = cx + stair['offset']
        sw, sp = stair['width'], stair['protrusion']
        if stair['side'] == 'north':
            sz, sign = building['minZ'] - sp / 2, -1
        else:
            sz, sign = building['maxZ'] + sp / 2, 1
        outer_z = sz + sign * sp / 2
        C.add_box('Bld_%s_Stair_%d' % (bid, idx), (sx, height / 2, sz),
                  (sw, height, sp), body_mat, col)
        C.add_box('Bld_%s_StairRoof_%d' % (bid, idx), (sx, height + 0.45, sz),
                  (sw + 1.4, 0.9, sp + 1.4), roof_mat, col)
        # 门头雨棚 + 智慧楼标牌 + 上层小窗
        C.add_box('Bld_%s_StairCanopy_%d' % (bid, idx),
                  (sx, 3.0, outer_z + sign * 0.4), (4.2, 0.22, 0.8), roof_mat, col)
        C.add_text_plaque('Bld_%s_StairSign_%d' % (bid, idx), building['name'],
                          (sx, 4.7, outer_z + sign * 0.45), (0, 0, sign),
                          min(5.2, sw * 0.65), 1.2,
                          mats['sign_board'], mats['red_sign'], col, font=font,
                          text_ratio=0.7, offset=0.06)
        for floor in range(1, floors):
            wy = floor_height * (floor + 0.5) + 1.5
            if wy + 0.8 > height:
                continue
            C.add_box('Bld_%s_StairWinFrame_%d_%d' % (bid, idx, floor),
                      (sx, wy, outer_z + sign * 0.04), (2.0, 1.5, 0.08), window_band, col)
            C.add_box('Bld_%s_StairWin_%d_%d' % (bid, idx, floor),
                      (sx, wy, outer_z + sign * 0.09), (1.6, 1.15, 0.05), window_glass, col)

    for index, door in enumerate(door_specs):
        dw = door_width(door['side'])
        dh = 2.2 if small_windows else min(3.4, max(2.2, height * 0.5))
        stair = next((s for s in stairwells
                      if s['side'] == door['side'] and
                      abs(s['offset'] - door['offset']) < s['width'] / 2 + 0.5), None)
        if stair is not None:
            if stair['side'] == 'north':
                dx, dz = cx + stair['offset'], building['minZ'] - stair['protrusion'] - 0.16
            else:
                dx, dz = cx + stair['offset'], building['maxZ'] + stair['protrusion'] + 0.16
            size = (dw, dh, 0.3)
        else:
            placement, _ = side_placement(door['side'], cx, cz, width / 2, depth / 2, 0.16)
            dx, dz = placement[0], placement[2]
            if door['side'] in ('north', 'south'):
                dx += door['offset']
                size = (dw, dh, 0.3)
            else:
                dz += door['offset']
                size = (0.3, dh, dw)
        C.add_box('Bld_%s_Door_%d' % (bid, index),
                  (dx, dh / 2, dz), size, door_mat, col)

    if building.get('showLabel') is not False and not building.get('signOnStairwell'):
        label_width = min(10, max(3.4, len(building['name']) * 1.7 + 1.2))
        label_height = label_width / 4
        placement, _ = side_placement(building['labelSide'], cx, cz,
                                      width / 2, depth / 2, 0.09)
        normal = {
            'north': (0, 0, -1), 'south': (0, 0, 1),
            'west': (-1, 0, 0), 'east': (1, 0, 0)
        }[building['labelSide']]
        center = (placement[0], max(1.9, height - 0.8 - label_height / 2), placement[2])
        C.add_text_plaque('Bld_%s_Sign' % bid, building['name'],
                          center, normal, label_width, label_height,
                          mats['sign_board'], mats['sign_ink'], col, font=font,
                          text_ratio=0.7, offset=0.05)


def main():
    layout = C.load_layout()
    C.reset_scene()
    col = C.get_collection('Campus')
    font = C.load_cjk_font()
    facade = layout['facade']
    campus = layout['campus']

    mats = {
        'grass': C.make_material('Campus_Grass', '#94b879', roughness=1.0),
        'wall': C.make_material('Campus_Wall', '#f0ede5', roughness=0.9),
        'hedge': C.make_material('Campus_Hedge', '#5f8f52', roughness=0.95),
        'trunk': C.make_material('Campus_Trunk', '#7a5a3d', roughness=0.92),
        'canopy': C.make_material('Campus_Canopy', '#5f9d57', roughness=0.94),
        'window_band': C.make_material('Campus_WindowBand', '#f3f0e8', roughness=0.72),
        'window_glass': C.make_material('Campus_WindowGlass', '#3d4c5c', roughness=0.35, metallic=0.12),
        'door': C.make_material('Campus_Door', facade['door'], roughness=0.8),
        'sign_board': C.make_material('Campus_SignBoard', '#f7f4ec', roughness=0.9),
        'sign_ink': C.make_material('Campus_SignInk', '#253a4d', roughness=0.9),
        'red_sign': C.make_material('Campus_RedSign', '#8b2e2e', roughness=0.9),
        'hoop': C.make_material('Campus_Hoop', '#f4f1e9', roughness=0.8),
        'rim': C.make_material('Campus_Rim', '#d9822b', roughness=0.6, metallic=0.2),
        'stone': C.make_material('Campus_Stone', '#cbb99c', roughness=0.9),
        'signpost': C.make_material('Campus_SignPost', '#6f7a80', roughness=0.8),
        'street_blue': C.make_material('Campus_StreetBlue', '#2f5d86', roughness=0.8),
        'road': C.make_material('Campus_Road', '#9b9891', roughness=1.0),
        'skyline': C.make_material('Campus_Skyline', '#9aa4ad', roughness=0.96),
        'hill': C.make_material('Campus_Hill', '#6f9a6a', roughness=1.0),
        'cloud': C.make_material('Campus_Cloud', '#fbfdff', roughness=1.0),
    }

    # 校园外的草地
    C.add_box('Field_OuterGrass', (0, -0.12, 0), (700, 0.08, 700), mats['grass'], col)

    # 校园地面（一张按平面图烘焙的贴图）
    ground_image = build_ground_image(layout)
    ground_mat = C.textured_material('Field_GroundMat', ground_image, roughness=0.96)
    add_ground_quad('Field_Ground',
                    -campus['width'] / 2, campus['width'] / 2,
                    -campus['depth'] / 2, campus['depth'] / 2,
                    -0.02, ground_mat, col)

    # 建筑
    for building in layout['buildings']:
        create_building(building, col, mats, font, layout.get('classroomCavity'))

    # 围墙
    for idx, seg in enumerate(layout['fence']):
        C.add_box_aabb('Prop_Fence_%d' % idx, seg, mats['wall'], col)
    for idx, post in enumerate(layout['gatePosts']):
        C.add_box_aabb('Prop_GatePost_%d' % idx, post, mats['wall'], col)
    for idx, beam in enumerate(layout['gateBeams']):
        C.add_box('Prop_GateBeam_%d' % idx, (beam['x'], 2.7, beam['z']),
                  (0.5, 0.6, beam['length']), mats['wall'], col)
    for idx, sign in enumerate(layout['gateSigns']):
        normal = (1, 0, 0) if sign['x'] < 0 else (-1, 0, 0)
        C.add_text_plaque('Prop_GateSign_%d' % idx, sign['text'],
                          (sign['x'], 2.7, sign['z']), normal, 3.2, 1.0,
                          C.make_material('Prop_GateSignBg', '#8a3b34', roughness=0.85),
                          C.make_material('Prop_GateSignFg', '#ffffff', roughness=0.9),
                          col, font=font, text_ratio=0.75, offset=0.05)

    # 绿篱与花坛
    for idx, box in enumerate(layout['hedges'] + layout['planters']):
        C.add_box_aabb('Prop_Hedge_%d' % idx, box, mats['hedge'], col)

    # 树（树干 + 双层多面体树冠）
    canopy_alt = C.make_material('Campus_CanopyAlt', '#7cb46a', roughness=0.94)
    for idx, tree in enumerate(layout['trees']):
        scale = tree['scale']
        height = 3.4 * scale
        C.add_cylinder('Prop_TreeTrunk_%d' % idx, (tree['x'], height / 2, tree['z']),
                       0.22 * scale, height, mats['trunk'], col,
                       radius_top=0.30 * scale, vertices=5)
        for layer in range(2):
            size = (2.5 - layer * 0.7) * scale
            C.add_icosphere('Prop_TreeCanopy_%d_%d' % (idx, layer),
                            (tree['x'] + (-0.3 if layer == 0 else 0.35) * scale,
                             height + layer * 1.5 * scale,
                             tree['z'] + (0.2 if layer == 0 else -0.3) * scale),
                            size, mats['canopy'] if layer == 0 else canopy_alt, col,
                            subdivisions=1)

    # 篮球架
    courts = layout['courts']
    court_z = (courts['minZ'] + courts['maxZ']) / 2
    hoops = [
        (courts['minX'] - 0.4, 1), (layout['courtSplitX'] - 0.6, -1),
        (layout['courtSplitX'] + 0.6, 1), (courts['maxX'] + 0.4, -1)
    ]
    for idx, (x, face) in enumerate(hoops):
        C.add_box('Prop_HoopPole_%d' % idx, (x - face * 0.4, 1.8, court_z),
                  (0.16, 3.6, 0.16), mats['hoop'], col)
        C.add_box('Prop_HoopBoard_%d' % idx, (x, 3.15, court_z),
                  (0.08, 1.05, 1.8), mats['hoop'], col)
        C.add_cylinder('Prop_HoopRim_%d' % idx, (x + face * 0.45, 3.05, court_z),
                       0.35, 0.08, mats['rim'], col, vertices=10)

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

    # 远景天际线、山丘、云
    for idx, block in enumerate(layout['skyline']):
        tone = 0.6 + block['tone'] * 0.1
        block_mat = C.make_material('Skyline_%d' % idx,
                                    '#%02x%02x%02x' % (int(tone * 200), int(tone * 215), int(tone * 230)),
                                    roughness=0.96)
        C.add_box('Prop_Skyline_%d' % idx,
                  ((block['minX'] + block['maxX']) / 2, block['height'] / 2,
                   (block['minZ'] + block['maxZ']) / 2),
                  (block['maxX'] - block['minX'], block['height'],
                   block['maxZ'] - block['minZ']), block_mat, col)
    for idx, hill in enumerate(layout['hills']):
        C.add_cylinder('Prop_Hill_%d' % idx, (hill['x'], hill['height'] / 2, hill['z']),
                       hill['radius'], hill['height'], mats['hill'], col,
                       radius_top=0.0, vertices=6)
    for idx, cloud in enumerate(layout['clouds']):
        for part in range(3):
            C.add_icosphere('Prop_Cloud_%d_%d' % (idx, part),
                            (cloud['x'] + (part - 1) * cloud['scale'] * 0.55,
                             cloud['y'] + (cloud['scale'] * 0.2 if part == 1 else 0),
                             cloud['z'] + (cloud['scale'] * 0.25 if part == 2 else 0)),
                            cloud['scale'] * 0.72, mats['cloud'], col, subdivisions=1)

    # 保存地面贴图用于核对
    tex_dir = os.path.join(C.ROOT, 'assets', 'blender', 'textures')
    os.makedirs(tex_dir, exist_ok=True)
    ground_image.filepath_raw = os.path.join(tex_dir, 'campus_ground.png')
    ground_image.file_format = 'PNG'
    ground_image.save()

    blend = os.path.join(C.BLENDS_DIR, 'campus.blend')
    glb = os.path.join(C.MODELS_DIR, 'campus.glb')
    C.save_blend(blend)
    C.export_glb(glb)


if __name__ == '__main__':
    main()
