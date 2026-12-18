# CardPilot

索尼存储卡素材自动归类工具，提供 macOS 与 Windows 两个版本。

把 JSON / WAV / CUBE 文件放进存储卡时，不用再手动一层层建目录。CardPilot 会自动识别已连接的卡，按规则把文件复制到对应位置；也可以输入网址，自动下载并解压压缩包后归类。

## 功能

- 自动扫描已连接磁盘，识别可弹出的存储卡；CFA / SD 自动推断，支持在界面上手动切换
- 本地文件：拖入窗口或用文件选择器，支持多选文件与整个文件夹
- 网址导入：输入 http/https 链接，自动下载并解压 zip / rar / 7z / tar.gz / tgz / bz2 / xz，再按规则归类
- 自动创建缺失目录；同名文件可选覆盖、跳过或自动改名
- 目标路径可修改并自动保存；带运行日志

## 文件归类规则

| 文件类型 | CFA 卡 | SD 卡 |
| --- | --- | --- |
| `.json` | `PRIVATE/M4ROOT/GENERAL/LUT/` | `PRIVATE/M4ROOT/GENERAL/LUT/` |
| `.wav` | `PRIVATE/M4ROOT/GENERAL/SOUNDS/` | `PRIVATE/M4ROOT/GENERAL/SOUNDS/` |
| `.cube` | `Sony/PRO/LUT/` | `PRIVATE/Sony/PRO/LUT/` |

以上路径均相对于存储卡根目录。

## 下载（两个平台分开）

| 平台 | 下载 | 说明 |
| --- | --- | --- |
| macOS (Apple Silicon) | [CardPilot.app.zip](https://github.com/Sumu559/CardPilot/releases/download/v1.0/CardPilot.app.zip) | 解压得到 `CardPilot.app`，双击运行 |
| Windows (x64) | [CardPilot-Windows.zip](https://github.com/Sumu559/CardPilot/releases/download/v1.0/CardPilot-Windows.zip) | 解压得到 `CardPilot-Windows.exe`，双击运行，免安装 |

也可以在 [Releases](https://github.com/Sumu559/CardPilot/releases) 页面查看全部版本。

### macOS 首次运行

如果提示「无法打开，因为来自身份不明的开发者」，在解压目录执行：

```bash
xattr -cr CardPilot.app
```

首次访问存储卡时，请在系统弹窗中允许访问「可移动卷」。

### Windows 首次运行

Windows 10/11 x64 直接用；若 SmartScreen 提示，点「更多信息」→「仍要运行」。

## 从源码编译

两个平台的源码都在本仓库：`main.swift` / `AppModel.swift` / `ContentView.swift` / `build.sh` 是 macOS 版，`CardPilot-Windows/` 目录是 Windows 版（Electron）。

macOS：

```bash
git clone https://github.com/Sumu559/CardPilot.git
cd CardPilot
./build.sh
```

Windows：

```bash
cd CardPilot-Windows
npm install
npx electron-builder --win portable --x64
```

## 注意

- 加密压缩包暂不支持
- 应用完全本地处理，文件不会上传到任何服务器
- 从网上下载的应用请确认来源后再运行
