# 大家一起打飞机（Babylon.js + Blender GLB 版）

按《燕京小学平面图》重建的桌面浏览器低多边形 3D 教室空战游戏。玩家驾驶小飞机在教学楼西段二楼的教室里起飞，直行穿过南立面原白窗带的二楼窗，进入按平面图比例校准的校园空域，与局域网内 2–4 名玩家实时对战。

## 技术栈

- **前端**：Babylon.js 9 + Babylon GUI + 原生 TypeScript + Vite（无 React / Three.js）。
- **模型**：全部由 Blender 4.4.1 脚本程序化重建并导出 GLB，中文黑板、楼名、门牌与街道牌均烘焙进模型。
- **服务端**：Go 从零重写，60Hz 权威飞行、碰撞、伤害、复活、计分；JSON WebSocket 协议。
- **单一数据源**：`packages/shared/src/layout.ts` 用平面图像素标定（`PLAN_ORIGIN_PX`、`PLAN_SCALE = 0.18 m/px`）生成所有建筑/场地/碰撞体坐标，同时导出给 Go 服务端与 Blender 生成器。

## 坐标系与模型对齐

- 世界坐标（glTF / Babylon 右手系）：`+X` 东、`+Y` 上、`+Z` 南（`-Z` 北）。
- Blender 建模坐标：`(x, y, z)_world → (x, -z, y)_blender`；`export_yup=True` 导出 GLB 后还原为世界坐标。
- Babylon 场景启用 `scene.useRightHandedSystem = true`，GLB 与服务端碰撞体坐标 1:1 对齐。
- 战机模型朝 `+Z`，姿态映射 `rotation.set(-pitch, yaw, roll)`，螺旋桨节点 `Propeller_*` 绕局部 Z 轴旋转。

## 环境要求

- Node.js 20+、Go 1.22+、桌面 Chrome / Edge。
- 重新生成模型需本机 Blender（由 `python <skill>/scripts/detect_blender.py --workspace .` 自动绑定，写入 `.blender-env.json`）。
- 局域网对战需防火墙放行 TCP 60000，静态页面由任意静态 Web 服务器托管。

## 安装与开发

```powershell
cd c:\Users\Administrator\Desktop\3d-airplane
npm install
npm run export:game-data
npm run export:blender-layout

# 终端 1：Vite 客户端（5173）
npm run dev

# 终端 2：Go 权威服务（60000）
npm run server:run
```

浏览器访问 `http://localhost:5173`。其他玩家访问 `http://你的开发机IP:5173`，并在服务器地址栏填写 `ws://你的开发机IP:60000/ws`。

## 重建 Blender 模型

```powershell
# 1. 确保布局导出最新
npm run export:blender-layout

# 2. 一键重建全部 .blend 与 GLB（输出到 packages/client/public/models/）
python "$env:USERPROFILE\.codebuddy\skills\blender-modeling-workflow\scripts\run_blender.py" `
  --script "C:\Users\Administrator\Desktop\3d-airplane\tools\blender\build_all.py" `
  --workspace "C:\Users\Administrator\Desktop\3d-airplane"
```

| 脚本 | 产物 |
| --- | --- |
| `tools/blender/common.py` | 坐标转换、材质、放样、中文文字网格等公共库 |
| `tools/blender/generate_classroom.py` | `classroom.glb`：二楼墙体窗洞（与外立面窗带对齐）、黑板标语、顶灯、12 套课桌椅与书本 |
| `tools/blender/generate_campus.py` | `campus.glb`：烘焙地面贴图、10 栋建筑、跑道足球场、双篮球场、围墙校门、标牌与远景 |
| `tools/blender/generate_planes.py` | `plane-{sparrow,falcon,anvil,dragonfly,comet}.glb`：5 种机型，含 `Propeller_*` |
| `tools/blender/generate_effects.py` | `effects.glb`：子弹与火花粒子 |
| `tools/blender/generate_calibration.py` | 坐标系与中文烘焙标定模型 |
| `tools/blender/render_preview.py` | 带贴图的核对渲染（与 `校园平面图.jpg` 目视比对） |

每次改动后执行完整校验链：重新生成 `.blend` → GLB → `build_html.py` → `show_html.py` → `validate_clearance.py` → `render_check.py` / `render_preview.py`。

## 操作

| 按键 | 动作 |
| --- | --- |
| `W` / `S` | 加速 / 减速（停放时 `W` 从课桌起飞） |
| 鼠标左右/上下移动 | 偏航 / 俯仰（点击画面锁定指针） |
| `Q` / `E` | 左滚 / 右滚 |
| 鼠标左键 | 开火（起飞后可用） |
| `Esc` | 释放指针并暂停输入 |

## 对战流程

1. 主菜单填写昵称与 WebSocket 地址，连接后创建房间或输入 5 位房间码加入。
2. 机库选择 5 种机型之一并准备；至少 2 名玩家全部准备后开始 3 秒倒计时。
3. 自由对战 180 秒，穿窗飞向操场，击坠得分；时间结束后展示结算排行，可「再来一局」。

## 验证

```powershell
npm run check          # 漂移校验 + TS 类型检查 + 布局单测 + Vite 构建 + Go vet/test
npm run server:build
npm run server:run     # 另开终端
npm run server:smoke   # WebSocket 冒烟：停放稳定、起飞、快照广播
```

修改 `packages/shared/src/constants.ts` 或 `layout.ts` 后，必须重新执行 `npm run export:game-data` 和 `npm run export:blender-layout`，并重建 GLB，否则 `npm run check` 的漂移校验会失败。

## 项目结构

- `packages/shared`：布局单一数据源（`layout.ts`）、常量、物理公式、协议类型与配置导出。
- `packages/client`：Babylon.js 渲染与原生 TS UI；`render/` 负责 GLB 加载、场景、战机/特效与相机，`ui/` 负责 Babylon GUI HUD 与 DOM 菜单，`net/`、`systems/` 负责网络与输入。
- `server`：Go 权威服务（`cmd/server`、`cmd/smoke`、`internal/{config,protocol,sim,rooms,ws,observability}`）。
- `tools/blender`：Blender 程序化建模脚本与核对渲染。
- `assets/blender`：布局 JSON、`.blend` 源文件、地面贴图与核对渲染图。
