# -*- coding: utf-8 -*-
"""重建二楼起始教室：内嵌在教学楼西段、南墙窗位与外立面窗带严格对齐。"""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import common as C


def main():
    layout = C.load_layout()
    C.reset_scene()
    col = C.get_collection('Classroom')
    win = layout['windowOpening']
    world = layout['world']
    ox, oz = layout['classroomOffset']
    floor_y = layout['classroomFloorY']
    half_w = world['width'] / 2
    half_d = world['depth'] / 2
    height = world['height']
    wall_half = world['wallThickness'] / 2
    win_y = win['y'] - floor_y
    bar = 0.06

    font = C.load_cjk_font()
    floor_mat = C.make_material('Room_Floor', '#cbb692', roughness=0.92)
    wall_mat = C.make_material('Room_Wall', '#e8eef7', roughness=0.86)
    ceiling_mat = C.make_material('Room_Ceiling', '#f8fafc', roughness=1.0)
    wood_mat = C.make_material('Room_Wood', '#9a6b46', roughness=0.72)
    wood_light = C.make_material('Room_WoodLight', '#c79562', roughness=0.64)
    wood_dark = C.make_material('Room_WoodDark', '#a97850', roughness=0.68)
    metal = C.make_material('Room_Metal', '#516273', roughness=0.48, metallic=0.3)
    glass = C.make_material('Room_Glass', '#bae6fd', roughness=0.2, alpha=0.72,
                            emissive='#7dd3fc', emissive_strength=0.35)
    wainscot = C.make_material('Room_Wainscot', '#d7e3d6', roughness=0.9)
    trim = C.make_material('Room_Trim', '#a9b8a5', roughness=0.75)
    baseboard = C.make_material('Room_Baseboard', '#7d6248', roughness=0.8)
    sill = C.make_material('Room_Sill', '#d8c3a0', roughness=0.72)
    curtain = C.make_material('Room_Curtain', '#cbd5e1', roughness=0.95)
    curtain_fold = C.make_material('Room_CurtainFold', '#9aa9bd', roughness=0.95)
    lamp = C.make_material('Room_Lamp', '#ffffff', roughness=0.3,
                           emissive='#fef3c7', emissive_strength=0.9)
    board_mat = C.make_material('Room_Board', '#173f35', roughness=0.9)
    board_ink = C.make_material('Room_BoardInk', '#eaf8f2', roughness=0.9)
    board_cyan = C.make_material('Room_BoardCyan', '#67e8f9', roughness=0.9)
    slogan_red = C.make_material('Room_SloganRed', '#c62828', roughness=0.9)
    slogan_blue = C.make_material('Room_SloganBlue', '#1e3a5f', roughness=0.9)
    cushion = C.make_material('Room_Cushion', '#355b75', roughness=0.9)

    # 二楼地板与天花（楼体本身提供楼板与顶板）
    C.add_box('Room_Floor', (0, -0.06, 0), (world['width'], 0.12, world['depth']), floor_mat, col)
    C.add_box('Room_Ceiling', (0, height - 0.02, 0),
              (world['width'], 0.04, world['depth']), ceiling_mat, col)

    # 墙体（与碰撞体同源，换算回局部坐标后由末尾统一平移）
    # 南墙同时是教学楼外立面，外侧用红墙、内侧贴浅色墙皮
    exterior_mat = C.make_material('Room_ExteriorWall', '#a44739', roughness=0.88)
    for idx, seg in enumerate(layout['roomWallSegments']):
        local = {
            'min': [seg['min'][0] - ox, seg['min'][1] - floor_y, seg['min'][2] - oz],
            'max': [seg['max'][0] - ox, seg['max'][1] - floor_y, seg['max'][2] - oz],
        }
        is_south = local['min'][2] > half_d - world['wallThickness']
        C.add_box_aabb('Room_Wall_%d' % idx, local, exterior_mat if is_south else wall_mat, col)
        if is_south:
            lining = {
                'min': [local['min'][0], local['min'][1], local['min'][2] - 0.02],
                'max': [local['max'][0], local['max'][1], local['min'][2]],
            }
            C.add_box_aabb('Room_WallLining_%d' % idx, lining, wall_mat, col)

    # 四面内墙腰线/踢脚线
    wall_trims = [
        (0, -half_d, world['width'] - world['wallThickness'], 0, 1, 0),
        (0, half_d, world['width'] - world['wallThickness'], 0, -1, 0),
        (-half_w, 0, world['depth'] - world['wallThickness'], 1, 0, 1),
        (half_w, 0, world['depth'] - world['wallThickness'], -1, 0, 1),
    ]
    for idx, (x, z, length, nx, nz, along_z) in enumerate(wall_trims):
        def surface(depth):
            return (x + nx * (wall_half + depth), z + nz * (wall_half + depth))
        size = (0.04, 0.5, length) if along_z else (length, 0.5, 0.04)
        px, pz = surface(0.02)
        C.add_box('Room_Wainscot_%d' % idx, (px, 0.3, pz), size, wainscot, col)
        size = (0.05, 0.05, length) if along_z else (length, 0.05, 0.05)
        px, pz = surface(0.03)
        C.add_box('Room_Trim_%d' % idx, (px, 0.58, pz), size, trim, col)
        size = (0.06, 0.12, length) if along_z else (length, 0.12, 0.06)
        px, pz = surface(0.04)
        C.add_box('Room_Baseboard_%d' % idx, (px, 0.06, pz), size, baseboard, col)

    # 南北墙窗位直接对齐教学楼南立面的白窗带列（间距 52.92/11 m）
    band_pitch = 52.92 / 11.0
    win_positions = [-band_pitch, 0.0, band_pitch]
    for side, tag in [(-1, 'N'), (1, 'S')]:
        for index, wx in enumerate(win_positions):
            is_open = side == 1 and abs(wx - (win['x'] - ox)) < 0.1
            w_width = win['width'] if is_open else 1.8
            w_height = win['height'] if is_open else 1.85
            frame_z = side * (half_d - wall_half - 0.03)
            prefix = 'Room_Window_%s_%d' % (tag, index)
            if not is_open:
                C.add_box(prefix + '_Glass', (wx, win_y, frame_z + side * 0.03),
                          (w_width - 0.35, w_height - 0.3, 0.04), glass, col)
            C.add_box(prefix + '_Top', (wx, win_y + w_height / 2 + bar / 2, frame_z),
                      (w_width + 2 * bar, bar, bar), metal, col)
            C.add_box(prefix + '_Bottom', (wx, win_y - w_height / 2 - bar / 2, frame_z),
                      (w_width + 2 * bar, bar, bar), metal, col)
            for edge in (-1, 1):
                C.add_box(prefix + '_Side_%d' % edge,
                          (wx + edge * (w_width / 2 + bar / 2), win_y, frame_z),
                          (bar, w_height, bar), metal, col)
            if not is_open:
                C.add_box(prefix + '_Mullion', (wx, win_y, frame_z),
                          (bar / 2, w_height, 0.04), metal, col)
                C.add_box(prefix + '_Cross', (wx, win_y, frame_z),
                          (w_width, bar / 2, 0.04), metal, col)
            C.add_box(prefix + '_Sill',
                      (wx, win_y - w_height / 2 - 0.06, side * (half_d - 0.3)),
                      (w_width + 0.3, 0.06, 0.3), sill, col)
            if is_open:
                continue
            for edge in (-1, 1):
                offset_x = edge * (w_width / 2 - 0.35)
                C.add_box(prefix + '_Curtain_%d' % edge,
                          (wx + offset_x, win_y, frame_z - side * 0.05),
                          (0.42, w_height * 0.86, 0.03), curtain, col)
                C.add_box(prefix + '_Fold_%d' % edge,
                          (wx + offset_x + edge * 0.14, win_y, frame_z - side * 0.08),
                          (0.05, w_height * 0.86, 0.04), curtain_fold, col)

    # 出口窗两扇外开窗扉（视觉提示）
    casement_width = win['width'] / 2 - 0.1
    casement_height = win['height'] - 0.12
    pivot_z = half_d - wall_half - 0.02
    for hinge_x, direction, angle in [
        (win['xMin'] - ox + 0.1, 1, 1.72),
        (win['xMax'] - ox - 0.1, -1, -1.72),
    ]:
        pane = C.add_box('Room_Casement_%d' % direction,
                         (hinge_x + direction * casement_width / 2, win_y, pivot_z + 0.25),
                         (casement_width, casement_height, 0.04), glass, col)
        pane.rotation_euler = (0.0, 0.0, angle * direction)
        edge = C.add_box('Room_CasementEdge_%d' % direction,
                         (hinge_x + direction * (casement_width - 0.03), win_y, pivot_z + 0.25),
                         (0.06, casement_height, 0.05), metal, col)
        edge.rotation_euler = (0.0, 0.0, angle * direction)

    # 北墙黑板与标语（中文烘焙进 GLB）
    board_z = -half_d + 0.22
    C.add_box('Room_BoardFrame', (0, 1.95, board_z - 0.05), (4.8, 1.35, 0.1), metal, col)
    C.add_box('Room_Board', (0, 1.95, board_z), (4.5, 1.15, 0.03), board_mat, col)
    C.add_text_sign('Room_BoardTitle', '大家一起打飞机',
                    (0, 2.2, board_z + 0.04), (0, 0, 1), 0.32, board_ink, col, font=font)
    C.add_text_sign('Room_BoardHelp', 'W 起飞/油门   Q/E 滚转   鼠标转向/俯仰   左键开火',
                    (0, 1.6, board_z + 0.04), (0, 0, 1), 0.13, board_cyan, col, font=font)
    C.add_text_sign('Room_TopSlogan', '好好学习 天天向上',
                    (0, 3.25, board_z + 0.03), (0, 0, 1), 0.22, slogan_red, col, font=font)
    for side, text, mat in [(-1, '团结 勤奋 求实 创新', slogan_blue), (1, '书籍是人类进步的阶梯', slogan_red)]:
        C.add_text_sign('Room_SideSlogan_%d' % side, text,
                        (side * (half_w - wall_half - 0.03), 2.5, 0),
                        (-side, 0, 0), 0.22, mat, col, font=font)

    # 讲台与顶灯
    C.add_box('Room_Platform', (0, 0.07, -half_d + 0.8), (5.0, 0.14, 0.9), wood_mat, col)
    for x in (-4.8, 0, 4.8):
        for z in (-2.2, 2.2):
            C.add_box('Room_Lamp_%d_%d' % (x, z),
                      (x, height - 0.08, z), (1.4, 0.08, 0.5), lamp, col)

    # 12 套课桌椅与课本（与 DESK_COLLIDERS 严格对齐）
    desk_width = 1.1
    desk_depth = 0.6
    top_thickness = 0.05
    book_colors = layout['playerColors'] + ['#FB7185']
    book_mats = [C.make_material('Room_Book_%d' % i, color, roughness=0.8)
                 for i, color in enumerate(book_colors)]
    for index, box in enumerate(layout['deskColliders']):
        x = (box['min'][0] + box['max'][0]) / 2
        z = (box['min'][2] + box['max'][2]) / 2
        top_y = box['max'][1] - top_thickness / 2
        leg_height = box['max'][1] - top_thickness - box['min'][1]
        prefix = 'Desk_%02d' % index
        C.add_box(prefix + '_Top', (x, top_y, z), (desk_width, top_thickness, desk_depth), wood_light, col)
        C.add_box(prefix + '_Drawer', (x, top_y - 0.18, z + 0.16),
                  (0.7, 0.26, 0.32), wood_dark, col)
        C.add_box(prefix + '_Handle', (x, top_y - 0.16, z + 0.32),
                  (0.2, 0.03, 0.03), metal, col)
        for lx in (-0.45, 0.45):
            for lz in (-0.22, 0.22):
                C.add_box(prefix + '_Leg_%d_%d' % (int(lx * 100), int(lz * 100)),
                          (x + lx, box['min'][1] + leg_height / 2, z + lz),
                          (0.05, leg_height, 0.05), metal, col)
        chair_z = z + 0.85
        C.add_box(prefix + '_ChairSeat', (x, 0.45, chair_z),
                  (0.46, 0.05, 0.46), wood_light, col)
        C.add_box(prefix + '_ChairCushion', (x, 0.49, chair_z),
                  (0.4, 0.04, 0.4), cushion, col)
        C.add_box(prefix + '_ChairBack', (x, 0.68, chair_z + 0.22),
                  (0.46, 0.4, 0.05), wood_light, col)
        for cx in (-0.2, 0.2):
            for cz in (-0.2, 0.2):
                C.add_box(prefix + '_ChairLeg_%d_%d' % (int(cx * 100), int(cz * 100)),
                          (x + cx, 0.225, chair_z + cz),
                          (0.04, 0.45, 0.04), metal, col)
        for book in range(2):
            C.add_box(prefix + '_Book_%d' % book,
                      (x - 0.3 + book * 0.16, box['max'][1] + 0.025 + book * 0.04, z - 0.1),
                      (0.24, 0.04, 0.32),
                      book_mats[(index + book) % len(book_mats)], col)

    # 平移到教学楼西段二楼（世界 +Z == Blender -Y，世界 +Y == Blender +Z）
    for obj in col.objects:
        obj.location.x += ox
        obj.location.y -= oz
        obj.location.z += floor_y

    blend = os.path.join(C.BLENDS_DIR, 'classroom.blend')
    glb = os.path.join(C.MODELS_DIR, 'classroom.glb')
    C.save_blend(blend)
    C.export_glb(glb)


if __name__ == '__main__':
    main()
