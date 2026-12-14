import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { spaces, panes, run, openOverlay } from "herdr";
import { getPalette } from "./theme.js";
import { switchMainView, getAllCards, openCardDetail } from "./store.js";
import { icon, statusDot } from "./ui.js";

export function renderTabs(_view, _cx) {
  const p = getPalette();
  const activeSpace = spaces().find((s) => s.active) ?? spaces()[0];
  const tabs = activeSpace?.tabs ?? [];
  const allPanes = panes();
  const cards = getAllCards();

  const activeTab = tabs.find((t) => t.active);
  const activeTabTerminals = new Set(allPanes.filter((pn) => pn.tab === activeTab?.id && pn.terminal).map((pn) => pn.terminal));
  const linkedCard = cards.find((c) => c.collaborators.some((col) => col.terminal && activeTabTerminals.has(col.terminal)));

  const statusColor = (st) =>
    st === "blocked" ? p.blocked : st === "working" ? p.doing : st === "done" ? p.done : p.inkMuted;

  return h_flex()
    .id("slate-term-tabs")
    .size_full()
    .bg(p.barBg)
    .border_b(1)
    .border_color(p.border)
    .px(12)
    .gap(8)
    .items_center()
    // Back to board CTA
    .child(
      h_flex()
        .id("tt-back-board")
        .h(26)
        .px(9)
        .gap(5)
        .flex_none()
        .items_center()
        .rounded(7)
        .bg(p.accentSoft)
        .border_1()
        .border_color(p.accentBorder)
        .text_size(12)
        .font_medium()
        .text_color(p.accent)
        .cursor_pointer()
        .hover((s) => s.opacity(0.9))
        .on_click(() => switchMainView("board"))
        .child(icon("arrow-left", 13, p.accent))
        .child("返回看板"),
    )
    .child(div().w(1).h(14).bg(p.border))
    // Space tabs strip
    .child(
      h_flex()
        .id("tt-strip")
        .flex_1()
        .min_w(0)
        .gap(5)
        .items_center()
        .overflow_x_scroll()
        .children(
          tabs.map((tab) =>
            h_flex()
              .id(`tt-tab-${tab.id}`)
              .h(26)
              .px(10)
              .gap(6)
              .flex_none()
              .items_center()
              .rounded(7)
              .bg(tab.active ? p.surfaceRaised : "#00000000")
              .border_1()
              .border_color(tab.active ? p.border : "#00000000")
              .text_size(12)
              .text_color(tab.active ? p.ink : p.inkMuted)
              .cursor_pointer()
              .hover((s) => s.bg(p.hover).text_color(p.ink))
              .on_click(() => run("tab.select", { id: tab.id }))
              .when(Boolean(tab.status), (el) => el.child(statusDot(statusColor(tab.status), 7)))
              .child(div().max_w(160).truncate().child(tab.name))
              .child(
                div()
                  .id(`tt-close-${tab.id}`)
                  .size(16)
                  .flex()
                  .items_center()
                  .justify_center()
                  .rounded(4)
                  .text_color(p.inkMuted)
                  .hover((s) => s.bg(p.hover).text_color(p.danger))
                  .on_click((_e, cx) => {
                    cx.stop_propagation();
                    run("tab.close", { id: tab.id });
                  })
                  .child(icon("x", 10.5)),
              ),
          ),
        )
        .child(
          div()
            .id("tt-new-tab")
            .size(24)
            .flex()
            .items_center()
            .justify_center()
            .rounded(6)
            .text_color(p.inkMuted)
            .cursor_pointer()
            .hover((s) => s.bg(p.hover).text_color(p.ink))
            .tooltip("打开新终端或 Agent")
            .on_click(() =>
              openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 340 }),
            )
            .child(icon("plus", 13)),
        ),
    )
    // Linked card shortcut
    .when(Boolean(linkedCard), (el) =>
      el.child(
        h_flex()
          .id("tt-linked-card")
          .h(26)
          .px(9)
          .gap(5)
          .flex_none()
          .items_center()
          .rounded(7)
          .bg(p.surfaceRaised)
          .border_1()
          .border_color(p.border)
          .text_size(11.8)
          .text_color(p.ink)
          .cursor_pointer()
          .hover((s) => s.bg(p.hover))
          .on_click(() => openCardDetail(linkedCard.id))
          .child(icon("columns", 12, p.accent))
          .child(div().max_w(180).truncate().child(`关联任务：${linkedCard.title}`)),
      ),
    );
}
