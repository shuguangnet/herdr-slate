# Slate Board

A sticky-note Kanban task board layout for Herdr App inspired by `az-zephyr/slate`, combining the native Herdr Spaces & Agents sidebar on the left, a four-column persistent task board (`Todo`, `Doing`, `Review`, `Done`) with live terminal view switching in the center, slide-over Task Detail and Space Assistant drawers on the right, and a status bar with default collaborator selection and blocked-agent callouts along the bottom.

![Slate Board](preview.png)

## What you see

- **Top bar (48 px, full width, window drag):** Left-to-right shows a sidebar toggle button, the three-bar Slate logo and wordmark, a space switcher dropdown (`全部空间` or the active Herdr space with remote machine badge), a `看板 / 终端` segmented switcher, a search input (`210 px`), a filter button, a live `N 个 Agent 执行中` or `N 项待确认` pill when active, an `助手` drawer toggle, and a primary `#e85a2a` / `#ff7242` `+ 新建任务` button.
- **Left sidebar (`248 px`, resizable `76–420 px`, visible by default):** Herdr's shipped `spaces` mod stacked above the shipped `agents` mod so local and remote spaces and live agent statuses (`Pinned`, `Needs you`, `Working`, `Idle`) remain visible alongside the board.
- **Center workspace (`stack`, fills remaining width):**
  - **Board view (`board-view`):** Four equal-width scrollable lanes (`min 185 px`, horizontal scroll fallback) for `待办`, `进行中`, `待验收`, and `已完成`. Cards use tactile sticky-note styling in six presets (`cream`, `coral`, `amber`, `mint`, `sky`, `lavender`) with a centered translucent washi-tape strip, a `5 px` top color band, title, 2-line preview, tags, checklist progress (`1/3`), comment count, and collaborator pills or a `▶ 执行` button. The `待办` column ends with an inline `+ 快速添加待办` input.
  - **Terminal view (`terminal-view`):** A `38 px` tab bar (`← 返回看板`, space tabs with status dots, `+` new menu, and linked task shortcut) above Herdr's native `{ tab: "active" }` terminal pane area.
- **Right drawer (`450 px`, resizable `340–760 px`, hidden by default):** Switches between:
  - **Task Detail (`drawer-detail`):** Color-matched header bar with status/priority/color selectors, bookmark pin, 2-click delete, editable title and tags, a highlighted `待确认` decision response box whenever a bound collaborator is `blocked`, collaborator rows with `执行 / 输出 / 浮窗 / 终端 >` controls, Markdown task body (`TextView.markdown` + `Textarea` editor), interactive checklist with progress bar, and activity log.
  - **Space Assistant (`drawer-assistant`):** Progress overview, focus/blocked card shortcuts, one-click import of running Herdr agents not yet tracked on the board, and a multi-line requirement splitter with checkboxes to batch-create todo cards.
- **Bottom status bar (`34 px`):** Settings shortcut, one-click theme cycler (`暖纸亮色` / `暖炭暗色` / `跟随 Herdr`), current folder path, `★ 默认 Agent` picker, centered yellow `N 项待确认 · 点击处理` pill when any bound agent is blocked, and per-column task counts.

## How it behaves

- **Agent statuses:**
  - `working`: Collaborator badge turns orange (`#e85a2a` / `#ff7649`) with a pulsing white dot; top bar displays active working agent count.
  - `blocked`: Card receives an amber border and a `待确认` badge; bottom status bar and top bar surface a clickable callout; opening the card shows recent terminal output via `hc read` and an inline reply box that calls `hc send`.
  - `done` / `idle`: When `auto_advance_review` is enabled in Settings > Look, a `doing` card whose linked collaborators transition from `working` to `done`/`idle` (without `blocked`) automatically moves to `review` and posts a notification.
- **Collaborator selection & dispatch:**
  - Users can pick any installed agent from `knownAgents({ on: space.machine })` (launching a dedicated Herdr tab via `tab.new { space, folder, name, argv, task, focus: false }` and auto-binding its terminal address) or pick an already-running Herdr agent session (dispatching immediately via `hc send`).
- **Persistence:** All tasks, checklists, tags, notes, collaborator bindings, and per-space default agents are persisted to `~/.config/herdr-app/data/slate-board/tasks.json` (with `localStorage` fast restore) and synchronized across all mod copies via `shared("slate.rev")` and `shared("slate.ui")`.
- **Drag & click:** Drag a card across columns (> 7 px threshold) to move its status; dragging a `todo` card with no live collaborator into `doing` dispatches it automatically. Click a card to open its detail drawer; click a live collaborator pill to open a draggable terminal window overlay.

## Built from

- **Layout:** `layouts/slate.json` (`titlebar: "none"`, `traffic_lights: [12, 16]`, root `column` → `topbar`, `body` (`sidebar` + `workspace-view` stack + `drawer` stack), `statusbar`).
- **Layout options:** `palette_mode` (`light` | `dark` | `auto` | `herdr`), `auto_advance_review` (switch, default `true`), and `auto_switch_terminal` (switch, default `true`, switches from board to terminal when clicking an agent in the left sidebar).
- **Shipped mods used:** `spaces`, `agents`, `pane`, `new-menu`, `worktree`.
- **Custom mod:** `mods/slate/` using `props.part` (`topbar`, `board`, `detail`, `assistant`, `statusbar`, `tabs`, `new-task`, `collab-picker`, `space-picker`, `filter-menu`, `default-agent-picker`, `term-window-bar`).
- **Herdr APIs:** `spaces`, `agents`, `terminals`, `panes`, `focused`, `knownAgents`, `run`, `hc`, `exec`, `pickFiles`, `openOverlay`, `closeOverlay`, `notify`, `shared`, `setShared`, `theme`, `settings`, `layout`, `layoutOptions`, `window`, `appHome`, `home`, `readTextFile`, `checking`, `nextCommand`, plus `fs/promises` for persisting `tasks.json`.
- **Assets:** `layouts/slate.svg` and 33 self-contained icons in `mods/slate/icons/*.svg`.

## Watch out

- Do not bind `sidebar.hidden` inside a layout option `set` patch: Herdr rejects `layout.toggle` on nodes whose visibility is owned by a layout option.
- `gpui-kit` does not expose `.line_clamp(...)`; truncate text in JS and bound vertical height with `.max_h(...).overflow_hidden()`.
- Full-color icons under `icons/` (`codex.svg`, `claude.svg`, `antigravity.svg`, `gemini.svg`, `cursor.svg`) must render via `image(...)` rather than tinted `svg(...)`, otherwise background shapes become solid rectangles.
- Guard all file writes, `knownAgents`, and timers with `checking()` so `herdr-app check` remains side-effect free.

## Done when

- `herdr-app check ~/.config/herdr-app/mods/slate` exits 0 with `check passed`.
- Switching to `slate` (`herdr-app do layout.switch --name slate`) leaves `herdr-app status` with `"errors": []` and no `*.error` files in `~/.config/herdr-app/`.
- Creating a todo task persists across `layout.switch` / app restart in `~/.config/herdr-app/data/slate-board/tasks.json`.
- Selecting a collaborator and clicking `执行` launches the chosen agent tab or sends the task to the chosen live session, binds the terminal address, and moves the card to `进行中`.
- Left Spaces & Agents sidebar is visible by default and toggles cleanly via the top-left sidebar button.
