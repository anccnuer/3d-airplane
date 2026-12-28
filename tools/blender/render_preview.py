# -*- coding: utf-8 -*-
"""带贴图的核对渲染（Blender 4.4 EEVEE_NEXT），用于与参考平面图目视比对。

用法:
  blender --background campus.blend --python render_preview.py -- \
      --view top --out campus_textured_top.png --scale 195
"""
import os
import sys
import bpy
from mathutils import Vector


def argv():
    return sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def main():
    args = argv()
    def opt(name, default=None):
        return args[args.index(name) + 1] if name in args and args.index(name) + 1 < len(args) else default

    view = opt('--view', 'top')
    out = os.path.abspath(opt('--out', 'preview.png'))
    scale = float(opt('--scale', 195))
    res_x = int(opt('--res-x', 1200))
    res_y = int(opt('--res-y', 1200))
    target = Vector((float(opt('--target-x', 0)), float(opt('--target-y', 0)), float(opt('--target-z', 0))))

    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE_NEXT'
    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.view_settings.view_transform = 'Standard'
    scene.world.color = (0.85, 0.89, 0.93)

    # 简单太阳光 + 环境光，确保贴图颜色准确
    sun_data = bpy.data.lights.new('PreviewSun', type='SUN')
    sun_data.energy = 2.2
    sun = bpy.data.objects.new('PreviewSun', sun_data)
    scene.collection.objects.link(sun)
    sun.rotation_euler = (0.6, 0.2, 0.4)

    cam_data = bpy.data.cameras.new('PreviewCam')
    cam_data.type = 'ORTHO'
    cam_data.ortho_scale = scale
    cam = bpy.data.objects.new('PreviewCam', cam_data)
    scene.collection.objects.link(cam)
    if view == 'top':
        offset = Vector((0, 0, 3))
    elif view == 'iso':
        offset = Vector((0.8, -0.9, 0.9))
    else:
        offset = Vector((0.9, -0.8, 0.5))
    cam.location = target + offset
    cam.rotation_euler = (target - cam.location).to_track_quat('-Z', 'Y').to_euler()
    scene.camera = cam

    scene.render.filepath = out
    bpy.ops.render.render(write_still=True)
    print('RENDER_SAVED', out)


if __name__ == '__main__':
    main()
