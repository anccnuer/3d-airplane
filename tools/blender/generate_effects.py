# -*- coding: utf-8 -*-
"""重建战斗特效模型：子弹与火花粒子，均由 GLB 实例化渲染。"""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import common as C


def main():
    C.reset_scene()
    col = C.get_collection('Effects')
    bullet_mat = C.make_material('Fx_Bullet', '#a5f3fc', roughness=0.3,
                                 emissive='#67e8f9', emissive_strength=1.4)
    spark_mat = C.make_material('Fx_Spark', '#fbbf24', roughness=0.4,
                                emissive='#fb923c', emissive_strength=1.0)
    # 子弹沿 +Z 拉长（Babylon 按弹道方向旋转）
    C.add_box('Fx_Bullet', (0, 0, 0), (0.16, 0.16, 0.72), bullet_mat, col)
    C.add_icosphere('Fx_Spark', (0, 0, 0), 0.14, spark_mat, col, subdivisions=1)
    blend = os.path.join(C.BLENDS_DIR, 'effects.blend')
    glb = os.path.join(C.MODELS_DIR, 'effects.glb')
    C.save_blend(blend)
    C.export_glb(glb)


if __name__ == '__main__':
    main()
