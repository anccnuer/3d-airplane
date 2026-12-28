# -*- coding: utf-8 -*-
"""一键重建全部 Blender 模型并导出 GLB（在 Blender 后台执行）。

用法：
  python run_blender.py --script tools/blender/build_all.py --workspace <workspace>
"""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import common as C
import generate_classroom
import generate_campus
import generate_planes
import generate_effects


def main():
    print('=== BUILD CLASSROOM ===')
    generate_classroom.main()
    print('=== BUILD CAMPUS ===')
    generate_campus.main()
    print('=== BUILD PLANES ===')
    generate_planes.main()
    print('=== BUILD EFFECTS ===')
    generate_effects.main()
    print('=== ALL GLB READY ===')
    for name in sorted(os.listdir(C.MODELS_DIR)):
        if name.endswith('.glb'):
            path = os.path.join(C.MODELS_DIR, name)
            print('ASSET', name, os.path.getsize(path))


if __name__ == '__main__':
    main()
