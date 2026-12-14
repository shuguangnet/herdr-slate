import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { openOverlay, run, shared, setShared } from "herdr";
import { STATUSES, getPalette, resolvePaletteMode } from "./theme.js";
import {
  ensureStoreLoaded,
  getVisibleCards,
  resolveCurrentSpace,
  openCardDetail,
} from "./store.js";
import { buildRuntimeIndex, summarizeCardRuntime, getDefaultAgentSpec } from "./agents.js";
import { icon, statusDot, shortenHome } from "./ui.js";

export function initStatusbar(_view, cx) {
  ensureStoreLoaded(cx);
}

function cycleThemeMode() {
  const cur = resolvePaletteMode();
  const next = cur === "light" ? "dark" : cur === "dark" ? "herdr" : "light";
  setShared("slate.themeOverride", next);
}

export function renderStatusbar(_view, _cx) {
  const p = getPalette();
  const rt = buildRuntimeIndex();
  const { mode, space } = resolveCurrentSpace();
  const cards = getVisibleCards();

  const counts = { todo: 0, doing: 0, review: 0, done: 0 };
  const blockedCards = [];
  for (const c of cards) {
    if (counts[c.status] !== undefined) counts[c.status] += 1;
    if (summarizeCardRuntime(c, rt).hasBlocked) blockedCards.push(c);
  }

  const defAgent = getDefaultAgentSpec(space);
  const folderText = mode === "all" ? "全部工作空间" : shortenHome(space?.folder);
  const paletteMode = resolvePaletteMode();
  const themeTitle = paletteMode === "light" ? "暖纸亮色" : paletteMode === "dark" ? "暖炭暗色" : paletteMode === "herdr" ? "跟随 Herdr" : "自动亮暗";

  return h_flex()
    .id("slate-statusbar")
    .size_full()
    .bg(p.barBg)
    .border_t(1)
    .border_color(p.border)
    .px(14)
    .gap(12)
    .items_center()
    .text_size(11.8)
    .text_color(p.inkSecondary)
    // Settings + theme quick switch
    .child(
      h_flex()
        .gap(4)
        .items_center()
        .child(
          div()
            .id("sb-settings")
            .size(24)
            .flex()
            .items_center()
            .justify_center()
            .rounded(6)
            .text_color(p.inkMuted)
            .cursor_pointer()
            .hover((s) => s.bg(p.hover).text_color(p.ink))
            .tooltip("打开 Herdr 外观设置")
            .on_click(() => run("app.settings", { section: "look" }))
            .child(icon("settings", 13.5)),
        )
        .child(
          h_flex()
            .id("sb-theme-toggle")
            .h(22)
            .px(7)
            .gap(4)
            .items_center()
            .rounded(6)
            .text_size(11.2)
            .text_color(p.inkMuted)
            .cursor_pointer()
            .hover((s) => s.bg(p.hover).text_color(p.ink))
            .tooltip("点击切换配色：暖纸亮色 / 暖炭暗色 / 跟随 Herdr")
            .on_click(() => cycleThemeMode())
            .child(icon(p.dark ? "moon" : "sun", 12, p.inkMuted))
            .child(themeTitle),
        ),
    )
    .child(div().w(1).h(12).bg(p.border))
    // Current folder
    .child(
      h_flex()
        .gap(5)
        .items_center()
        .max_w(240)
        .child(icon("folder", 12.5, p.inkMuted))
        .child(div().truncate().text_color(p.inkSecondary).child(folderText)),
    )
    .child(div().w(1).h(12).bg(p.border))
    // Default Agent selector
    .child(
      h_flex()
        .id("sb-default-agent")
        .h(22)
        .px(7)
        .gap(5)
        .items_center()
        .rounded(6)
        .cursor_pointer()
        .hover((s) => s.bg(p.hover).text_color(p.ink))
        .tooltip("点击设置当前空间默认协作者")
        .on_click(() =>
          openOverlay({
            mod: "slate",
            kind: "popup",
            width: 260,
            height: 300,
            props: { part: "default-agent-picker" },
          }),
        )
        .child(icon("star", 11.5, p.review))
        .child(div().text_color(p.inkMuted).child("默认 Agent:"))
        .child(div().font_semibold().text_color(p.ink).child(defAgent?.name ?? "未选择"))
        .child(icon("chevron-down", 11, p.inkMuted)),
    )
    .child(div().flex_1())
    // Center blocked decision callout pill
    .when(blockedCards.length > 0, (el) =>
      el.child(
        h_flex()
          .id("sb-blocked-callout")
          .h(24)
          .px(11)
          .gap(6)
          .items_center()
          .rounded(12)
          .bg(p.blockedBg)
          .border_1()
          .border_color(p.blockedBorder)
          .text_size(11.5)
          .font_semibold()
          .text_color(p.blocked)
          .cursor_pointer()
          .on_click(() => openCardDetail(blockedCards[0].id))
          .child(statusDot(p.blocked, 7))
          .child(`${blockedCards.length} 项待确认 · 点击处理`),
      ),
    )
    .child(div().flex_1())
    // Right status breakdown
    .child(
      h_flex()
        .gap(10)
        .items_center()
        .children(
          STATUSES.map((st) =>
            h_flex()
              .gap(4)
              .items_center()
              .child(statusDot(p[st.dotKey], 7))
              .child(div().text_color(p.inkMuted).child(`${st.label} ${counts[st.id]}`)),
          ),
        )
        .child(div().w(1).h(12).bg(p.border))
        .child(div().font_medium().text_color(p.inkSecondary).child(`共 ${cards.length} 项任务`)),
    );
}
