# GifCapture - 跨平台截图/GIF录制工具 实施计划

## 概要

构建一个跨 Windows/macOS 的截图和 GIF 录制工具。以 Electron 作为运行时（无主窗口，仅系统托盘 + 按需弹出的透明选区覆盖层），TypeScript 编写全部逻辑。

## 技术架构

### 为什么选择 Electron（而不是纯 Node.js）

纯 Node.js 无法创建透明覆盖窗口来做区域选择。系统托盘、全局快捷键、剪贴板也都需要原生 OS 集成。Electron 一次性提供所有这些能力，且该应用**不会有任何持久可见窗口**——它是一个后台托盘应用，仅在截图时短暂弹出透明覆盖层。

- macOS: `app.dock.hide()` 隐藏 Dock 图标
- 覆盖窗口按需创建，选区完成后立即销毁
- 用户体验上与原生工具无异

### 核心依赖

| 功能 | 方案 |
|------|------|
| 屏幕截取 (macOS) | 系统自带 `screencapture` CLI |
| 屏幕截取 (Windows) | `screenshot-desktop` |
| 图像裁剪/合成 | `sharp` (libvips) |
| GIF 编码 | `gif-encoder-2` (Worker Thread 中运行) |
| GIF 帧采集 | `ffmpeg` (macOS: avfoundation, Windows: gdigrab) |
| 系统托盘 | Electron Tray API |
| 全局快捷键 | Electron globalShortcut API |
| 剪贴板 | Electron clipboard API |
| 标注绘制 | `@napi-rs/canvas` |
| CLI 解析 | `commander` |

## 目录结构

```
gifcapture/
├── package.json
├── tsconfig.json
├── electron-builder.yml
├── src/
│   ├── main/                          # 主进程（托盘+快捷键+业务逻辑）
│   │   ├── index.ts                   # 入口：CLI 解析、启动
│   │   ├── app.ts                     # 应用生命周期、流程编排
│   │   ├── tray.ts                    # 系统托盘图标和菜单
│   │   ├── hotkeys.ts                 # 全局快捷键注册
│   │   ├── capture/
│   │   │   ├── screenshot.ts          # 全屏截图（每个显示器）
│   │   │   ├── gif-recorder.ts        # GIF 录制流程编排
│   │   │   ├── gif-encoder.ts         # GIF 编码（Worker Thread）
│   │   │   └── region.ts             # 区域坐标类型和计算
│   │   ├── display/
│   │   │   └── monitor.ts            # 多显示器检测和坐标映射
│   │   ├── annotation/
│   │   │   └── renderer.ts           # 标注合成到图片上
│   │   ├── output/
│   │   │   ├── clipboard.ts          # 复制到剪贴板
│   │   │   └── filesystem.ts         # 保存到磁盘
│   │   └── util/
│   │       └── config.ts             # 用户配置加载
│   ├── overlay/                       # 覆盖层进程（按需启动）
│   │   ├── main.ts                    # 覆盖层 Electron 窗口创建
│   │   ├── preload.ts                 # IPC 预加载脚本
│   │   └── renderer/
│   │       ├── index.html             # 覆盖层 HTML
│   │       ├── overlay.ts             # 选区逻辑（鼠标事件）
│   │       ├── canvas.ts             # Canvas 渲染（十字线、选框、暗化）
│   │       ├── annotation-ui.ts       # 标注工具栏和绘制
│   │       └── styles.css
│   └── shared/
│       ├── types.ts                   # 共享类型定义
│       ├── constants.ts               # 常量
│       └── ipc-protocol.ts            # IPC 消息协议
├── assets/
│   ├── tray-iconTemplate.png          # macOS 托盘图标（自动适配深色/浅色）
│   ├── tray-iconTemplate@2x.png       # Retina
│   └── tray-icon.ico                  # Windows 托盘图标
└── test/
```

## 核心流程

### 截图流程

```
用户按快捷键 (如 Cmd+Shift+1)
    ↓
主进程捕获全部显示器的全屏截图
    ↓
为每个显示器创建一个透明全屏 BrowserWindow
  - transparent: true, frame: false, alwaysOnTop: true
  - 将该显示器的截图作为背景发送给覆盖层
    ↓
覆盖层渲染：截图 + 半透明黑色蒙层(0.35)
用户拖拽选区 → 选区内清除蒙层显示原图
显示选区尺寸标签 (如 "640 x 480")
    ↓
松开鼠标 → 选区坐标通过 IPC 发回主进程
（如需标注：显示工具栏 → 绘制 → 确认）
    ↓
主进程裁剪截图 → 合成标注 → 保存文件 + 复制到剪贴板
```

### GIF 录制流程

```
用户按快捷键 (如 Cmd+Shift+2)
    ↓
同上：显示覆盖层，用户选区
    ↓
选区完成，覆盖层关闭
    ↓
启动 ffmpeg 采集选区内画面
  - macOS: ffmpeg -f avfoundation + crop 滤镜
  - Windows: ffmpeg -f gdigrab + offset/size 参数
  - 输出 rawvideo RGBA 到 stdout pipe
    ↓
Worker Thread 中 gif-encoder-2 接收帧并编码
托盘图标变为录制状态（红色）
    ↓
用户再次按快捷键 → 停止录制
ffmpeg 退出 → 编码器 finish → GIF 文件写入磁盘
```

## 多显示器处理

- 使用 `electron.screen.getAllDisplays()` 获取所有显示器信息
- 每个显示器创建独立的覆盖层窗口，精确定位到该显示器的 bounds
- 截图坐标乘以 `scaleFactor` 转换为物理像素用于裁剪
- 初始版本：选区限制在单个显示器内（覆盖层窗口天然隔离）

```typescript
// 坐标转换示例
function screenToPixel(screenX: number, screenY: number, monitor: MonitorInfo) {
  return {
    x: (screenX - monitor.bounds.x) * monitor.scaleFactor,
    y: (screenY - monitor.bounds.y) * monitor.scaleFactor,
  };
}
```

## 标注功能

覆盖层中选区完成后，显示一个小工具栏（箭头、文字、颜色选择、确认/取消）：
- 箭头：点击拖拽绘制，带箭头头部
- 文字：点击放置，内联输入

标注数据以结构化格式（非像素）通过 IPC 发回主进程，由 `@napi-rs/canvas` + `sharp` 合成到截图上。

## 配置文件

路径：`~/.gifcapture/config.json`

```json
{
  "hotkeys": {
    "screenshot": "CommandOrControl+Shift+1",
    "gifRecord": "CommandOrControl+Shift+2"
  },
  "output": {
    "directory": "~/Desktop",
    "copyToClipboard": true
  },
  "gif": {
    "fps": 10,
    "maxDuration": 30,
    "quality": 10
  },
  "annotation": {
    "defaultColor": "#ff0000",
    "arrowStrokeWidth": 3,
    "textFontSize": 16
  }
}
```

## 分阶段实施步骤

### Phase 1: 项目基础
1. 初始化项目：`package.json`、`tsconfig.json`、目录结构
2. Electron 主进程：`app.dock.hide()`、基础生命周期
3. 系统托盘图标和菜单
4. 全局快捷键注册（占位处理器）
5. 验证：应用作为后台托盘进程运行

### Phase 2: 截图核心
6. 多显示器检测模块 (`display/monitor.ts`)
7. 全屏截图采集（macOS `screencapture`、Windows `screenshot-desktop`）
8. 透明覆盖层窗口创建和显示
9. 覆盖层 Canvas：蒙层 + 选区绘制 + 尺寸标签 + 十字光标
10. IPC：选区坐标回传主进程
11. `sharp` 裁剪截图到选区
12. 保存到文件 + 复制到剪贴板 + 系统通知

### Phase 3: GIF 录制
13. ffmpeg 屏幕采集集成（avfoundation / gdigrab）
14. Worker Thread GIF 编码器
15. 录制开始/停止流程 + 托盘状态切换
16. 录制时长限制和文件大小控制
17. GIF 保存到文件

### Phase 4: 标注功能
18. 覆盖层标注工具栏 UI
19. 箭头绘制（Canvas）
20. 文字放置和输入
21. 标注数据 IPC 传输 + 主进程合成

### Phase 5: 完善和打包
22. Windows 平台测试和适配
23. 配置文件支持
24. 错误处理（权限拒绝、ffmpeg 缺失等）
25. electron-builder 打包：macOS DMG + Windows NSIS
26. macOS Screen Recording 权限引导

## 关键注意事项

| 问题 | 对策 |
|------|------|
| macOS 屏幕录制权限 | 启动时检测 `systemPreferences.getMediaAccessStatus('screen')`，未授权则通知引导 |
| 覆盖层需覆盖全屏应用 | `win.setAlwaysOnTop(true, 'screen-saver')` |
| Retina/HiDPI 坐标不匹配 | 覆盖层 Canvas 使用 `devicePixelRatio`，裁剪时乘以 `scaleFactor` |
| GIF 文件过大 | 限制 10fps、30s 时长、neuquant 量化、大区域自动缩放 |
| ffmpeg 不可用 | 启动时检查 PATH，缺失则托盘通知；生产版本可打包精简 ffmpeg |
| 默认快捷键冲突 | 避开系统自带的 Cmd+Shift+3/4/5，使用 Cmd+Shift+1/2 |

## 验证方式

1. `npm run dev` 启动应用，确认托盘图标出现、Dock 无图标
2. 按截图快捷键 → 覆盖层出现 → 拖拽选区 → PNG 保存到桌面并复制到剪贴板
3. 按 GIF 快捷键 → 选区 → 录制开始（托盘变红）→ 再次按快捷键停止 → GIF 保存
4. 连接外接显示器测试：两个屏幕都能正常截图和选区
5. 标注：选区后画箭头、加文字 → 确认 → 标注出现在输出图片中
6. Windows 上重复以上测试
