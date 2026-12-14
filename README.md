# Herdr Slate

一个为 [Herdr App](https://herdr.dev/) 打造的原生任务看板插件与窗口布局（`herdr-layout`），参考 [az-zephyr/slate](https://github.com/az-zephyr/slate) 的人机协同卡片体验，与 Herdr 原生多 Space / 多 Agent 终端无缝结合。

![Slate Board](preview.png)

## 核心特性

- **四列任务状态看板**：`待办 (Todo)`、`进行中 (Doing)`、`待验收 (Review)`、`已完成 (Done)`，支持指针拖拽跨列流转与悬停快捷操作，同时实时映射 Herdr Agent 状态（`working` / `blocked` / `done` / `idle`）。
- **左侧原生 Spaces & Agents 面板**：默认展示 Herdr 左侧工作区与 Agent 状态面板，支持本地与远程 SSH 机器（如 `mac-mini`），顶栏一键折叠/展开并与看板空间双向联动。
- **持久化待办记忆**：任务卡片、清单项（Checklist）、标签、便签配色、Markdown 文档、协作者绑定、时间线与各空间默认 Agent 全部持久化至 `~/.config/herdr-app/data/slate-board/tasks.json`，支持列内 `+ 快速添加待办` 与跨重启记忆。
- **灵活选择协作者与双模式调度**：
  - 自动发现当前 Space 所在机器已安装的 Coding Agent（`knownAgents`，如 Codex、Claude Code、Antigravity、OpenCode、Gemini 等）；
  - 支持**启动新 Agent Tab**（`tab.new { argv, task }`）或**直接指派给运行中的在线会话**（`hc send`），支持单卡多协作者分工；
  - 协作者处于 `blocked` 时自动高亮「待确认」角标与底栏提醒，可在详情抽屉内直接预览终端输出、发送回复、弹出独立终端悬浮窗或一键切入全屏终端视图。
- **空间助手抽屉**：总览当前空间聚焦任务与风险阻塞，支持一键将 Herdr 中未纳管的在线 Agent 导入建卡，以及将多行需求整理为可勾选的待办清单批量创建。
- **Slate 便利贴双套主题**：提供暖纸亮色、暖炭暗色、跟随系统亮暗与跟随 Herdr 主题色 4 种风格，底栏一键切换，亦可在 `Settings > Look` 中配置。

## 快速安装

```bash
git clone https://github.com/shuguangnet/herdr-slate.git
cd herdr-slate
./scripts/install.sh
```

安装完成后在 Herdr App 中切换布局：

```bash
herdr-app do layout.switch --name slate
```

或按 `Ctrl+Shift+L` 轮换布局至 **Slate Board**。

### 本地开发模式（软链）

```bash
./scripts/install.sh --link
```

## 目录结构

```text
layouts/
  slate.json          # Herdr 布局定义与 Look 选项
  slate.svg           # Settings > Look 预览图
mods/slate/
  mod.json            # Mod 元数据与命令面板注册
  main.js             # 多视图入口（按 props.part 分发）
  store.js            # tasks.json 本地持久化与 shared 同步
  theme.js            # Slate 亮/暗便签色板与 Herdr 主题适配
  agents.js           # knownAgents 发现、双模式调度与终端控制
  ui.js               # 通用 UI 原语与图标组件
  topbar.js           # 顶栏：空间切换、看板/终端切换、搜索、筛选、新建任务
  board.js            # 四列拖拽看板、快速添加待办与便签卡片
  detail.js           # 右侧任务详情抽屉与阻塞响应交互
  assistant.js        # 右侧空间助手抽屉
  statusbar.js        # 底栏：主题切换、目录、默认 Agent、待确认提示与统计
  tabs.js             # 终端视图页签与返回看板条
  modal.js            # 新建任务、协作者选择、空间/筛选/默认 Agent 弹窗与终端浮窗顶栏
  icons/              # 自包含线性 SVG 图标
scripts/
  install.sh          # 一键安装与校验脚本
RECIPE.md             # Herdr Layout 复现指南
preview.png           # 实机界面预览
```

## 致谢

- 看板视觉与人机协作交互灵感来自 [az-zephyr/slate](https://github.com/az-zephyr/slate)
- 运行于 [Herdr App](https://herdr.dev/) 原生 GPUI 插件体系

## License

MIT
