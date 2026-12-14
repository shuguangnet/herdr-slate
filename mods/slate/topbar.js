import { div, image } from "gpui-kit";
import { h_flex, InputState, Input } from "gpui-base";
import { spaces, agents, focused, run, openOverlay, window, layout, layoutOptions, settings, checking } from "herdr";
import { getPalette } from "./theme.js";
import {
  ALL_SPACES,
  ensureStoreLoaded,
  getUiState,
  setUiState,
  resolveCurrentSpace,
  switchMainView,
  openAssistant,
  toggleSidebar,
  openCardDetail,
  getVisibleCards,
  isAutoTerminalSwitchSuppressed,
  suppressAutoTerminalSwitch,
} from "./store.js";
import { buildRuntimeIndex, summarizeCardRuntime, refreshKnownAgents } from "./agents.js";
import { I, icon, pillButton } from "./ui.js";

function isSidebarVisible() {
  const find = (n) => (n?.id === "sidebar" ? n : (n?.children ?? []).map(find).find(Boolean));
  const node = find(layout());
  return Boolean(node && !node.hidden);
}

export function initTopbar(view, cx) {
  ensureStoreLoaded(cx);
  const ui = getUiState();
  view.searchInput = InputState.new({
    placeholder: "搜索任务...",
    value: ui.search ?? "",
  });
  view.searchInput.on("change", (_e, cx) => {
    setUiState({ search: view.searchInput.value() });
    cx.notify();
  });
  view.searchFocused = false;
  view.searchInput.on("focus", (_e, cx) => {
    view.searchFocused = true;
    cx.notify();
  });
  view.searchInput.on("blur", (_e, cx) => {
    view.searchFocused = false;
    cx.notify();
  });

  view.lastFocusedKey = `${focused()?.space ?? ""}|${focused()?.pane ?? ""}|${focused()?.terminal ?? ""}`;
  view.lastSpaceId = spaces().find((s) => s.active)?.id ?? null;

  if (!checking()) {
    const sp = resolveCurrentSpace().space;
    refreshKnownAgents(sp?.machine ?? null, cx);
  }
}

export function renderTopbar(view, cx) {
  const p = getPalette();
  const ui = getUiState();
  const win = window();
  const { mode, space } = resolveCurrentSpace();
  const rt = buildRuntimeIndex();

  // Detect external agent click in the left sidebar and auto-switch to terminal view
  const curSpaceId = spaces().find((s) => s.active)?.id ?? null;
  const f = focused();
  const curFocusKey = `${f?.space ?? ""}|${f?.pane ?? ""}|${f?.terminal ?? ""}`;
  if (curSpaceId !== view.lastSpaceId) {
    view.lastSpaceId = curSpaceId;
    // Switching spaces in sidebar focuses a new pane too; only auto-switch if focus changed to an agent while staying or clicking sidebar agent
    suppressAutoTerminalSwitch(450);
  }
  if (curFocusKey !== view.lastFocusedKey) {
    view.lastFocusedKey = curFocusKey;
    const isAgentFocused = Boolean(f?.terminal && rt.agentByTerminal.has(f.terminal));
    if (
      !checking() &&
      ui.view !== "terminal" &&
      layoutOptions()?.auto_switch_terminal !== false &&
      isAgentFocused &&
      !isAutoTerminalSwitchSuppressed()
    ) {
      cx.timer.after(0, () => switchMainView("terminal"));
    }
  }

  // Keep input synchronized if cleared externally
  if (view.searchInput && view.searchInput.value() !== (ui.search ?? "")) {
    view.searchInput.set_value(ui.search ?? "");
  }

  const cards = getVisibleCards();
  const workingAgents = agents().filter((a) => a.status === "working" && (mode === "all" || !space || a.space === space.id));
  const blockedCards = cards.filter((c) => summarizeCardRuntime(c, rt).hasBlocked);

  const filterCount =
    (ui.filterTag ? 1 : 0) +
    (ui.filterCollaborator ? 1 : 0) +
    (ui.filterPriority ? 1 : 0) +
    (ui.blockedOnly ? 1 : 0) +
    (ui.showArchived ? 1 : 0);

  const root = layout();
  const macInset =
    win?.platform === "macos" && win?.titlebar === "none" && !win?.fullscreen && root?.traffic_lights
      ? Math.max(12, Math.round((root.traffic_lights[0] + 68) / (settings()?.zoom || 1)))
      : 12;
  const spaceLabel = mode === "all" ? "全部空间" : space?.name || "默认空间";
  const machineBadge = mode === "single" && space?.machine ? space.machine : null;

  return h_flex()
    .id("slate-topbar")
    .size_full()
    .bg(p.barBg)
    .border_b(1)
    .border_color(p.border)
    .pl(macInset)
    .pr(14)
    .gap(10)
    .items_center()
    // Sidebar toggle
    .child(
      div()
        .id("tb-sidebar")
        .size(28)
        .flex()
        .items_center()
        .justify_center()
        .rounded(7)
        .text_color(isSidebarVisible() ? p.accent : p.inkMuted)
        .cursor_pointer()
        .hover((s) => s.bg(p.hover).text_color(p.ink))
        .tooltip("切换工作区边栏")
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click(() => toggleSidebar())
        .child(icon("sidebar", 15)),
    )
    // Brand + space switcher
    .child(
      h_flex()
        .gap(6)
        .items_center()
        .flex_none()
        .child(image(I("slate-logo")).w(18).h(18).flex_none())
        .child(div().text_size(14.5).font_bold().text_color(p.ink).child("slate"))
        .child(div().text_size(13).text_color(p.borderStrong).px(2).child("/"))
        .child(
          h_flex()
            .id("tb-space-picker")
            .h(28)
            .px(8)
            .gap(5)
            .items_center()
            .rounded(7)
            .cursor_pointer()
            .hover((s) => s.bg(p.hover))
            .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
            .on_click(() =>
              openOverlay({
                mod: "slate",
                kind: "popup",
                width: 260,
                height: Math.min(360, 108 + spaces().length * 36),
                props: { part: "space-picker" },
              }),
            )
            .child(div().text_size(13.5).font_semibold().text_color(p.ink).max_w(160).truncate().child(spaceLabel))
            .when(Boolean(machineBadge), (el) =>
              el.child(
                div()
                  .px(5)
                  .py(1)
                  .rounded(4)
                  .bg(p.surfaceWell)
                  .text_size(10)
                  .text_color(p.inkMuted)
                  .child(machineBadge),
              ),
            )
            .child(icon("chevron-down", 13, p.inkMuted)),
        ),
    )
    // View switcher: Board <-> Terminal
    .child(
      h_flex()
        .h(30)
        .p(2)
        .gap(2)
        .rounded(9)
        .bg(p.surfaceWell)
        .border_1()
        .border_color(p.border)
        .flex_none()
        .child(
          h_flex()
            .id("tb-view-board")
            .h(24)
            .px(9)
            .gap(5)
            .items_center()
            .rounded(7)
            .bg(ui.view !== "terminal" ? p.surfaceRaised : "#00000000")
            .text_size(12)
            .font_medium()
            .text_color(ui.view !== "terminal" ? p.ink : p.inkMuted)
            .cursor_pointer()
            .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
            .on_click(() => switchMainView("board"))
            .child(icon("columns", 12.5, ui.view !== "terminal" ? p.accent : p.inkMuted))
            .child("看板"),
        )
        .child(
          h_flex()
            .id("tb-view-term")
            .h(24)
            .px(9)
            .gap(5)
            .items_center()
            .rounded(7)
            .bg(ui.view === "terminal" ? p.surfaceRaised : "#00000000")
            .text_size(12)
            .font_medium()
            .text_color(ui.view === "terminal" ? p.ink : p.inkMuted)
            .cursor_pointer()
            .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
            .on_click(() => switchMainView("terminal"))
            .child(icon("terminal", 12.5, ui.view === "terminal" ? p.accent : p.inkMuted))
            .child("终端"),
        ),
    )
    .child(div().flex_1())
    // Search input
    .child(
      h_flex()
        .id("tb-search-wrap")
        .w(210)
        .h(30)
        .px(9)
        .gap(6)
        .items_center()
        .rounded(8)
        .bg(p.surfaceWell)
        .border_1()
        .border_color(view.searchFocused ? p.accent : p.border)
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .child(icon("search", 13, p.inkMuted))
        .child(
          Input.new(view.searchInput)
            .flex_1()
            .min_w(0)
            .text_size(12.2)
            .text_color(p.ink),
        )
        .when(Boolean(ui.search), (el) =>
          el.child(
            div()
              .id("tb-search-clear")
              .size(16)
              .flex()
              .items_center()
              .justify_center()
              .rounded(4)
              .text_color(p.inkMuted)
              .cursor_pointer()
              .hover((s) => s.bg(p.hover).text_color(p.ink))
              .on_click((_e, cx) => {
                view.searchInput.set_value("");
                setUiState({ search: "" });
                cx.notify();
              })
              .child(icon("x", 11)),
          ),
        ),
    )
    // Filter button
    .child(
      pillButton("tb-filter", p, {
        iconName: "filter",
        label: filterCount > 0 ? `筛选 (${filterCount})` : "筛选",
        active: filterCount > 0,
        onClick: () =>
          openOverlay({
            mod: "slate",
            kind: "popup",
            width: 300,
            height: 330,
            props: { part: "filter-menu" },
          }),
      }),
    )
    // Active agents indicator
    .when(workingAgents.length > 0 || blockedCards.length > 0, (el) =>
      el.child(
        h_flex()
          .id("tb-agent-pill")
          .h(30)
          .px(10)
          .gap(6)
          .flex_none()
          .items_center()
          .rounded(8)
          .bg(blockedCards.length > 0 ? p.blockedBg : p.doingSoft)
          .border_1()
          .border_color(blockedCards.length > 0 ? p.blockedBorder : p.doing)
          .text_size(12)
          .font_medium()
          .text_color(blockedCards.length > 0 ? p.blocked : p.doing)
          .cursor_pointer()
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click(() => {
            if (blockedCards.length > 0) {
              openCardDetail(blockedCards[0].id);
            } else if (workingAgents.length > 0) {
              switchMainView("terminal");
              run("pane.focus", { terminal: workingAgents[0].address });
            }
          })
          .child(
            div()
              .size(7)
              .rounded(4)
              .bg(blockedCards.length > 0 ? p.blocked : p.doing)
              .loop("opacity", { from: 0.35, to: 1, period: 1100 }),
          )
          .child(
            blockedCards.length > 0
              ? `${blockedCards.length} 项待确认`
              : `${workingAgents.length} 个 Agent 执行中`,
          ),
      ),
    )
    // Space Assistant button
    .child(
      pillButton("tb-assistant", p, {
        iconName: "assistant",
        label: "助手",
        active: ui.drawer === "assistant",
        onClick: () => openAssistant(),
        tooltip: "打开或收起空间助手",
      }),
    )
    // Primary CTA: New Task
    .child(
      pillButton("tb-new-task", p, {
        iconName: "plus",
        label: "新建任务",
        primary: true,
        onClick: () =>
          openOverlay({
            mod: "slate",
            kind: "dialog",
            width: 560,
            height: 540,
            props: { part: "new-task" },
          }),
      }),
    )
    // Non-macOS window controls
    .when(Boolean(win?.buttons), (el) =>
      el.child(
        h_flex()
          .gap(2)
          .pl(6)
          .items_center()
          .child(
            div()
              .id("tb-win-min")
              .size(26)
              .flex()
              .items_center()
              .justify_center()
              .rounded(6)
              .text_color(p.inkMuted)
              .hover((s) => s.bg(p.hover).text_color(p.ink))
              .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
              .on_click(() => run("window.minimize"))
              .child("—"),
          )
          .child(
            div()
              .id("tb-win-max")
              .size(26)
              .flex()
              .items_center()
              .justify_center()
              .rounded(6)
              .text_color(p.inkMuted)
              .hover((s) => s.bg(p.hover).text_color(p.ink))
              .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
              .on_click(() => run("window.maximize"))
              .child(win.maximized ? "❐" : "□"),
          )
          .child(
            div()
              .id("tb-win-close")
              .size(26)
              .flex()
              .items_center()
              .justify_center()
              .rounded(6)
              .text_color(p.inkMuted)
              .hover((s) => s.bg(p.dangerSoft).text_color(p.danger))
              .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
              .on_click(() => run("window.close"))
              .child(icon("x", 13)),
          ),
      ),
    );
}
