# deskset

[English](README.md)

在 macOS 上，重启或换屏后，把应用放回指定显示器和桌面。布局记录每个应用属于哪块屏、哪个桌面。窗口坐标、尺寸、浏览器标签页和文档内容不在记录范围内。

## 从源码运行

需要 macOS、Node.js 22.18 或更高版本，以及 Xcode Command Line Tools。首次使用时会编译原生工具。命令行没有运行时包依赖，直接用这个仓库就能运行，无需额外的账号。

```sh
node src/cli/main.ts plugins
node src/cli/main.ts doctor
node src/cli/main.ts snapshot
node src/cli/main.ts status
node src/cli/main.ts apply --dry-run
node src/cli/main.ts ui
```

先排好窗口，再用 `snapshot` 记录。第一次会直接写入本机。之后有改动时，先看预览，再加 `--yes` 确认。未连接的显示器和忽略列表会保留。重新记录的屏幕会丢失手填的文件路径和网址。`ui` 会打印本机面板地址，按 Ctrl+C 停止。

### 恢复布局

要自动整理桌面，先启动 [Hammerspoon](https://www.hammerspoon.org/)，授予辅助功能权限，再根据 `doctor` 的提示操作。先用 `node src/cli/main.ts install` 查看安装计划，再加 `--yes` 确认。默认加载 Hammerspoon 的进程间通信模块，绑定 Ctrl+Opt+Cmd+D，并设置登录时恢复。安装程序拒绝覆盖其他来源的配置。首次安装可能需要重新加载 Hammerspoon 配置。

暂时不用键盘和鼠标时，再执行 `node src/cli/main.ts apply`。它会按需打开应用、切换桌面、补齐缺少的桌面，仅移除末尾未显示的空桌面。已有窗口保持原尺寸，应用不会被关闭。应用只有一个窗口时才会移动错位的已有窗口。运行后用 `status` 查看仍需手动处理的窗口。

直接移动使用 macOS 私有接口。系统升级后可能失效。关掉 `direct-move` 可以改用桌面切换和 Dock 分配。只有确认执行 `doctor --fix --yes` 才会关闭桌面自动重排并重启 Dock。

## 按需开关内置插件

```sh
node src/cli/main.ts plugins disable at-login notifications
node src/cli/main.ts plugins disable automation
node src/cli/main.ts plugins enable automation
node src/cli/main.ts plugins --json
```

12 个插件默认开启。开启插件不会授权或启动自动化。关闭父插件时，子插件暂停，保留各自的设置。按上例重新开启自动化后，登录恢复和结果通知仍然关闭。

| 插件 | 关闭后的行为 |
| --- | --- |
| `automation` | 停止恢复和安装。仍能查看、预览、记录布局和卸载。 |
| ↳ `direct-move` | 跳过原生直接移动。 |
| ↳ `desktop-sync` | 保持现有桌面数量。 |
| ↳ `window-fit` | 保留新窗口的初始尺寸。 |
| ↳ `browser-profiles` | 不读取 Chrome 和 Edge 上次使用的配置。 |
| ↳ `notifications` | 不发送恢复结果通知。 |
| ↳ `hotkey` | 安装时跳过快捷键，拒绝新版快捷键发起的恢复。 |
| ↳ `at-login` | 跳过登录项安装，保留 Hammerspoon 原有的启动设置，拒绝登录时恢复。 |
| ↳ `dock-settings` | 跳过桌面自动重排检查和修复。 |
| `panel` | 拒绝启动独立面板，阻止嵌入面板读写桌面数据。 |
| ↳ `app-icons` | 用首字母显示应用，不提取本机图标。 |
| ↳ `portal-ai` | 即使宿主要求，也隐藏向 AI 发送检查项的入口。 |

开关影响后续操作，不会删除已安装的文件。升级旧版快捷键、修改绑定或 XDG 目录后，重新预览 `install`，确认安装并重新加载 Hammerspoon。`uninstall` 会移除两份托管文件，保留 Hammerspoon 自身的登录启动偏好。

## 保护个人配置

- 默认文件是 `~/.config/deskset/layout.json` 和 `~/.config/deskset/config.json`。设置绝对路径 `XDG_CONFIG_HOME` 可以替换 `~/.config`。`DESKSET_LAYOUT` 只改变布局路径。请把两份文件放在仓库外。
- 使用 `plugins enable` 和 `plugins disable` 保存个人偏好。配置示例为 `{"schemaVersion":1,"plugins":{"notifications":false}}`。仅允许已知插件的布尔开关和可选的整数端口 `panelPort`，范围为 1 至 65535。新文件的权限是 `0600`，即仅当前用户可读写。手动创建的配置也需要限制权限，且不能用链接。
- 命令行 `ui --port` 优先于 `panelPort`，两者都没指定时由系统分配本机端口。独立面板没有 AI 桥接。嵌入面板中，点击**让 AI 修复**后会复查权限，再把选中的检查项交给同源宿主。
- 布局可以打开应用、文件和网址，应用前请检查内容。分享日志或诊断结果前，请隐去显示器标识、应用名和路径。插件配置无法指定要执行的代码。

## 参与开发

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm build
```

在 `src/plugins/registry.ts` 注册可选功能，并测试关闭时的行为。核心负责规划、窗口匹配和安全检查。测试使用模拟桌面和临时用户目录。详见[布局说明](skills/deskset/references/layout.md)、[安装说明](skills/deskset/references/setup.md)、[许可证](LICENSE)和[来源说明](NOTICE.md)。
