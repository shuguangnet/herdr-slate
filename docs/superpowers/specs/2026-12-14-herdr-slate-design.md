# Herdr Slate — 设计规格文档

> 日期：2026-12-14  
> 仓库：`shuguangnet/herdr-slate`（Public，`herdr-layout`）

## 1. 目标与范围

为 Herdr App 实现一套参考 [az-zephyr/slate](https://github.com/az-zephyr/slate) 的原生任务看板插件与窗口布局（`layouts/slate.json` + `mods/slate/`），提供：

1. **多状态任务看板**：四列看板（`待办 Todo`、`进行中 Doing`、`待验收 Review`、`已完成 Done`），结合 Herdr 原生 Agent 实时生命周期状态（`working`、`blocked`、`done`、`idle`）呈现与流转。
2. **持久化待办记忆**：将任务卡片、清单项、标签、便签颜色、Markdown 文档、协作者绑定、时间线与空间默认 Agent 原子持久化到 `~/.config/herdr-app/data/slate-board/tasks.json`（辅以 `shared` 实时广播与 `localStorage` 备份），跨重启与跨 Layout 切换不丢失。
3. **灵活协作者选择与双模式调度**：
   - 自动发现当前 Space 所在机器（含远程 SSH 机器）的 `knownAgents()` 已安装 Coding Agent（Codex、Claude Code、Antigravity、OpenCode、Gemini 等）；
   - 同时枚举当前运行的 Herdr Agent 终端会话；
   - 支持单选/多选协作者，执行时既可自动在目标 Space 新建 Tab 启动所选 Agent 并下发任务提示词（`tab.new { argv, task }`），也可向已有空闲会话直接派发任务（`hc send`），并实时双向同步状态。
4. **看板 ↔ 终端无缝工作流**：
   - 主视图通过 Herdr `stack` 在「任务看板」与「实时终端工作台」间一键切换；
   - 右侧支持滑出「任务详情抽屉」与「空间助手抽屉」；
   - 详情抽屉内可直接读取绑定终端的最近输出快照、向等待确认（`blocked`）的 Agent 快速回复、弹出独立可拖动终端浮窗（`openOverlay kind:"window"`）或跳转终端视图。
5. **视觉风格**：
   - 默认提供 Slate 暖纸便利贴风格（亮色暖米纸桌布 + 和纸胶带 + 6 色便签纸；暗色暖炭桌布 + 温润暗色便利贴）；
   - 通过 Layout Options 支持切换「Slate 暖纸（自动亮暗）/ Slate 亮色 / Slate 暗色 / 跟随 Herdr 主题色」。

## 2. 架构与模块划分

采用 **单一多视图 Mod（`mods/slate/`）+ 单一 Layout（`layouts/slate.json`）** 模式，所有子视图通过 `props.part` 分发，共享同一套状态、主题与图标资产：

```text
layouts/
  slate.json              # 窗口结构树、选项声明（options）、外观与分屏定义
  slate.svg               # Settings > Look 布局预览缩略图
mods/slate/
  mod.json                # place: "none", palette 命令注册
  main.js                 # View 入口，根据 props().part 分发到各视图模块
  store.js                # 原子 JSON 持久化（~/.config/herdr-app/data/slate-board/tasks.json）+ shared 同步 + 内存态
  theme.js                # Slate 亮/暗双套配色 + 跟随 Herdr theme() 映射 + 6 种便签纸色板
  agents.js               # knownAgents 发现、运行中 Agent 匹配、双模式调度执行、hc read/send、终端浮窗
  ui.js                   # 通用 UI 原语（图标、胶囊、徽章、按钮、便签胶带、状态点、时长格式化）
  topbar.js               # 顶栏：品牌、Space 切换、看板/终端切换、搜索、筛选、执行中统计、助手、新建任务
  board.js                # 四列任务看板：拖拽跨列、快速添加待办、卡片渲染与快捷执行/验收流转
  detail.js               # 右侧任务详情抽屉：元信息编辑、阻塞答复框、协作者管理与终端控制、文档/清单/时间线
  assistant.js            # 右侧空间助手抽屉：看板总览、未纳管活跃 Agent 一键导入、文本拆解批量建卡
  statusbar.js            # 底栏：设置入口、当前目录、默认 Agent 选择、待确认提醒胶囊、四列计数
  tabs.js                 # 终端视图顶部的极简页签与返回看板条
  modal.js                # 弹窗与浮层集合：新建任务、协作者选择、Space 切换、筛选器、默认 Agent、终端浮窗顶栏
  icons/*.svg             # 自包含单色线性图标集
```

## 3. 数据模型（`tasks.json`）

```json
{
  "version": 1,
  "defaultAgents": {
    "<spaceId>": "codex"
  },
  "cards": [
    {
      "id": "card_...",
      "spaceId": "<spaceId>",
      "title": "制作测试成绩单",
      "body": "Markdown 任务说明",
      "status": "todo | doing | review | done",
      "priority": "high | medium | low",
      "color": "cream | coral | amber | mint | sky | lavender",
      "tags": ["设计"],
      "checklist": [
        { "id": "chk_1", "text": "核对数据", "done": true, "by": "Codex" }
      ],
      "collaborators": [
        {
          "id": "col_1",
          "mode": "agent | session",
          "programKey": "codex",
          "name": "Codex",
          "icon": "icons/codex.svg",
          "tint": true,
          "argv": ["codex", "--no-daemon"],
          "terminal": "t13",
          "tabId": "tb...",
          "paneId": "p...",
          "startedAt": 1734180000000
        }
      ],
      "activity": [
        { "id": "act_1", "at": 1734180000000, "author": "我", "kind": "note | status | dispatch | reply", "text": "..." }
      ],
      "pinned": false,
      "createdAt": 1734180000000,
      "updatedAt": 1734180000000,
      "order": 0
    }
  ]
}
```

### 持久化与跨 Mod 联动规则
- 主数据文件：`~/.config/herdr-app/data/slate-board/tasks.json`。
- 写入前调用 `fs.mkdir(..., { recursive: true })` 确保目录存在，并通过 `writeFile` / `writeTextFile` 原子落盘；同时维护模块内共享内存缓存与 `setShared("slate.rev", rev)` 通知同窗口内所有 `slate` Mod 实例即时重绘。
- `checking()` 为 `true` 时跳过所有磁盘写入、终端执行与后台定时轮询。

## 4. 协作者调度与状态同步

1. **Agent 实时状态映射**：
   - 将 `agents()` 与 `terminals()` 按 `terminalAddress` 匹配回每张卡片的 `collaborators`；
   - 若任一绑定协作者为 `blocked`，卡片显示「待确认」角标且底栏弹出提醒胶囊；
   - 若绑定协作者为 `working`，卡片显示动态运行状态；
   - 当 `layoutOptions().auto_advance_review === true` 且处于 `doing` 列的卡片所有绑定协作者从 `working` 稳定转为 `done`/`idle` 时，自动将卡片流转至 `review`（待验收）并记入活动日志。
2. **双模式执行**：
   - **新建 Agent Tab**：调用 `run("tab.new", { space, folder, argv, task, name, focus: false })`，随后通过定时匹配新创建的同 Space/Tab 终端自动回填 `terminal`、`tabId`、`paneId`；
   - **指派已有会话**：调用 `hc(["send", terminalAddress, prompt])`，立即绑定该终端并切至 `doing`。
3. **非阻塞查看终端**：
   - 详情抽屉支持 `hc(["read", terminal, "--lines", "40"])` 预览最新输出；
   - 支持直接输入框 `hc(["send", terminal, replyText])` 响应审批/提问；
   - 支持打开独立可拖动终端浮窗 `openOverlay({ kind: "window", key: "slate-term-" + terminal, width: 760, height: 480, layout: ... })` 或调用 `run("layout.select", { stack: "workspace-view", child: "terminal" })` + `run("pane.focus", { terminal })`。

## 5. 验证计划

1. 运行 `herdr-app check ~/.config/herdr-app/mods/slate` 确认无语法、类型及 eager render 错误；
2. 校验 `layouts/slate.json` 加载无 `layout.error` 且 `herdr-app status` 无报错；
3. 在本地运行的 `herdr-app` 中切换到 `slate` 布局，测试待办新建、状态切换、协作者选择、详情抽屉、空间助手与终端切换；
4. 使用 `herdr-app shot` 实拍界面截图，人工审阅并优化排版与配色细节，保存为仓库 `preview.png`；
5. 创建公开 GitHub 仓库 `shuguangnet/herdr-slate`，添加 `herdr-layout` topic 并推送完整代码与 `RECIPE.md`。
