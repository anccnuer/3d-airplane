# -*- coding: utf-8 -*-
"""坐标系与中文烘焙标定模型：验证 Blender → glTF → Babylon 轴映射。"""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import common as C


def main():
    C.reset_scene()
    col = C.get_collection('Calibration')
    red = C.make_material('Cal_X_East', '#e63946')
    green = C.make_material('Cal_Y_Up', '#2a9d8f')
    blue = C.make_material('Cal_Z_South', '#264653')
    white = C.make_material('Cal_Text', '#ffffff')
    font = C.load_cjk_font()

    # 世界坐标 (10, 2, -5) 表示东 10m、高 2m、北 5m
    C.add_box('Cal_Anchor_East10_Up2_North5', (10, 2, -5), (2, 2, 2), red, col)
    C.add_box('Cal_Origin', (0, 0.5, 0), (1, 1, 1), green, col)
    C.add_box('Cal_South5', (0, 0.5, 5), (1, 1, 1), blue, col)
    C.add_text_plaque('Cal_Sign', '燕京小学', (0, 4, -8), (0, 0, -1),
                      6, 1.5, blue, white, col, font=font)

    blend = os.path.join(C.BLENDS_DIR, 'calibration.blend')
    glb = os.path.join(C.MODELS_DIR, 'calibration.glb')
    C.save_blend(blend)
    C.export_glb(glb)


if __name__ == '__main__':
    main()
