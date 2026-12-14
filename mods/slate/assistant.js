import { div } from "gpui-kit";
import { v_flex, h_flex, TextareaState, Textarea } from "gpui-base";
import { notify } from "herdr";
import { getPalette } from "./theme.js";
import {
  ensureStoreLoaded,
  resolveCurrentSpace,
  getVisibleCards,
  createCard,
  openCardDetail,
  closeDrawer,
} from "./store.js";
import {
  buildRuntimeIndex,
  summarizeCardRuntime,
  getUnboundRunningAgents,
  getDefaultAgentSpec,
} from "./agents.js";
import { icon, statusDot, agentGraphic } from "./ui.js";

export function initAssistant(view, cx) {
  ensureStoreLoaded(cx);
  view.handle = cx.focus_handle();
  view.tab = "focus"; // "focus" | "risk" | "sessions" | "plan"
  view.draftInput = TextareaState.new({
    placeholder: "粘贴多行想法或需求清单（每行一条），帮你整理成待确认的新建任务卡片...",
    rows: 3,
  });
  view.draftInput.on("change", (_e, cx) => cx.notify());
  view.proposals = []; // [{ id, title, checked }]
}

function parseProposals(view, cx) {
  const raw = view.draftInput.value().trim();
  if (!raw) return;
  const lines = raw
    .split(/\n+/)
    .map((l) => l.replace(/^[-*•\d.)\]]+\s*/, "").trim())
    .filter(Boolean);
  view.proposals = lines.map((title, idx) => ({
    id: `prop_${Date.now().toString(36)}_${idx}`,
    title,
    checked: true,
  }));
  view.draftInput.set_value("");
  cx.notify();
}

function applyProposals(view, cx) {
  const { space } = resolveCurrentSpace();
  const picked = view.proposals.filter((p) => p.checked);
  if (!picked.length) return;
  for (const item of picked) {
    createCard({
      spaceId: space?.id ?? "",
      title: item.title,
      status: "todo",
      color: "cream",
    });
  }
  view.proposals = [];
  notify({ title: `已创建 ${picked.length} 张待办任务卡`, level: "success" });
  cx.notify();
}

function importRunningAgent(ag, cx) {
  const mappedStatus = ag.status === "working" || ag.status === "blocked" ? "doing" : ag.status === "done" ? "review" : "todo";
  const card = createCard({
    spaceId: ag.space,
    title: ag.tab_name && !/^\d+$/.test(ag.tab_name) ? ag.tab_name : `${ag.program?.name ?? ag.app ?? "Agent"} 会话任务`,
    body: ag.title ? `导入自 Herdr 实时会话：${ag.title}` : "导入自 Herdr 实时 Agent 会话。",
    status: mappedStatus,
    color: mappedStatus === "doing" ? "amber" : mappedStatus === "review" ? "mint" : "sky",
    tags: [ag.program?.name ?? "Agent"],
    collaborators: [
      {
        mode: "session",
        programKey: ag.program?.key ?? ag.app ?? "agent",
        name: ag.program?.name ?? ag.app ?? "Agent",
        icon: ag.program?.icon ?? null,
        tint: Boolean(ag.program?.tint),
        terminal: ag.address,
        tabId: ag.tab,
        paneId: ag.pane,
        startedAt: ag.since ?? Date.now(),
      },
    ],
  });
  openCardDetail(card.id);
  notify({ title: "已导入为看板任务", body: card.title, level: "success" });
  cx.notify();
}

export function renderAssistant(view, cx) {
  const p = getPalette();
  const rt = buildRuntimeIndex();
  const { mode, space } = resolveCurrentSpace();
  const cards = getVisibleCards();
  const defAgent = getDefaultAgentSpec(space);

  const blocked = cards.filter((c) => summarizeCardRuntime(c, rt).hasBlocked);
  const working = cards.filter((c) => summarizeCardRuntime(c, rt).hasWorking);
  const review = cards.filter((c) => c.status === "review");
  const todo = cards.filter((c) => c.status === "todo");
  const unbound = getUnboundRunningAgents(mode === "single" ? space?.id : null);

  const tabs = [
    { id: "focus", label: "今日聚焦" },
    { id: "risk", label: `风险与阻塞 (${blocked.length})` },
    { id: "sessions", label: `在线会话 (${unbound.length})` },
    { id: "plan", label: "批量拆卡" },
  ];

  const cardLink = (c, subtitle, accentColor) =>
    v_flex()
      .id(`as-card-${c.id}`)
      .p(10)
      .gap(4)
      .rounded(9)
      .bg(p.surface)
      .border_1()
      .border_color(p.border)
      .cursor_pointer()
      .hover((s) => s.bg(p.hover))
      .on_click(() => openCardDetail(c.id))
      .child(
        h_flex()
          .gap(6)
          .items_center()
          .child(statusDot(accentColor, 7))
          .child(div().flex_1().truncate().text_size(12.5).font_semibold().text_color(p.ink).child(c.title)),
      )
      .child(div().text_size(11.2).text_color(p.inkMuted).truncate().child(subtitle));

  const checkedCount = view.proposals.filter((x) => x.checked).length;

  return v_flex()
    .id("drawer-assistant")
    .size_full()
    .min_h(0)
    .bg(p.drawerBg)
    .text_color(p.ink)
    .track_focus(view.handle)
    .on_key_down((e, cx) => {
      if (e.key === "escape") {
        closeDrawer();
        cx.stop_propagation();
      }
    })
    // Header
    .child(
      h_flex()
        .h(46)
        .px(14)
        .gap(8)
        .flex_none()
        .items_center()
        .border_b(1)
        .border_color(p.border)
        .child(icon("assistant", 15, p.accent))
        .child(div().text_size(14).font_bold().child("空间助手"))
        .child(div().flex_1())
        .when(Boolean(defAgent), (el) =>
          el.child(
            h_flex()
              .h(24)
              .px(8)
              .gap(5)
              .items_center()
              .rounded(7)
              .bg(p.surfaceWell)
              .border_1()
              .border_color(p.border)
              .text_size(11.5)
              .text_color(p.inkSecondary)
              .child(statusDot(p.done, 6))
              .child(defAgent.name),
          ),
        )
        .child(
          div()
            .id("as-close")
            .size(26)
            .flex()
            .items_center()
            .justify_center()
            .rounded(6)
            .text_color(p.inkMuted)
            .cursor_pointer()
            .hover((s) => s.bg(p.hover).text_color(p.ink))
            .on_click(() => closeDrawer())
            .child(icon("x", 15)),
        ),
    )
    // Quick mode pills
    .child(
      h_flex()
        .px(14)
        .py(10)
        .gap(6)
        .flex_wrap()
        .border_b(1)
        .border_color(p.border)
        .children(
          tabs.map((tb) => {
            const on = view.tab === tb.id;
            return div()
              .id(`as-tab-${tb.id}`)
              .px(9)
              .py(4)
              .rounded(7)
              .bg(on ? p.accentSoft : p.surfaceWell)
              .border_1()
              .border_color(on ? p.accentBorder : p.border)
              .text_size(11.5)
              .font_medium()
              .text_color(on ? p.accent : p.inkSecondary)
              .cursor_pointer()
              .on_click((_e, cx) => {
                view.tab = tb.id;
                cx.notify();
              })
              .child(tb.label);
          }),
        ),
    )
    // Body
    .child(
      v_flex()
        .id("as-body")
        .flex_1()
        .min_h(0)
        .overflow_y_scrollbar()
        .p(14)
        .gap(12)
        // Overview summary message
        .child(
          v_flex()
            .p(11)
            .gap(6)
            .rounded(10)
            .bg(p.surface)
            .border_1()
            .border_color(p.border)
            .child(div().text_size(12.2).font_semibold().child("当前空间进展汇总"))
            .child(
              div()
                .text_size(12)
                .text_color(p.inkSecondary)
                .child(
                  `共 ${cards.length} 项任务：${blocked.length} 项待确认、${working.length} 项 Agent 执行中、${review.length} 项待你验收、${todo.length} 项待办排队中。`,
                ),
            ),
        )
        // Focus / Risk cards
        .when(view.tab === "focus" || view.tab === "risk", (el) =>
          el
            .when(blocked.length > 0, (r) =>
              r
                .child(div().text_size(11.5).font_semibold().text_color(p.blocked).child("需要你立即拍板"))
                .children(blocked.map((c) => cardLink(c, "协作者正在等待你的确认或授权", p.blocked))),
            )
            .when(view.tab === "focus" && review.length > 0, (r) =>
              r
                .child(div().text_size(11.5).font_semibold().text_color(p.review).child("等待你验收交付"))
                .children(review.map((c) => cardLink(c, c.body || "已完成执行，点击核对结果并验收", p.review))),
            )
            .when(view.tab === "focus" && todo.length > 0, (r) =>
              r
                .child(div().text_size(11.5).font_semibold().text_color(p.todo).child("建议启动的待办"))
                .children(todo.slice(0, 4).map((c) => cardLink(c, c.body || "点击打开并指派协作者执行", p.todo))),
            )
            .when(view.tab === "risk" && blocked.length === 0, (r) =>
              r.child(div().text_size(12).text_color(p.inkMuted).child("当前没有阻塞或待确认的任务，一切推进顺利。")),
            ),
        )
        // Unbound running Herdr agents import
        .when(view.tab === "sessions" || (view.tab === "focus" && unbound.length > 0), (el) =>
          el
            .child(
              div()
                .text_size(11.5)
                .font_semibold()
                .text_color(p.inkMuted)
                .child(`Herdr 未纳管的在线 Agent (${unbound.length})`),
            )
            .when(unbound.length === 0, (r) =>
              r.child(div().text_size(12).text_color(p.inkMuted).child("当前空间所有在线 Agent 均已纳入看板管理。")),
            )
            .children(
              unbound.map((ag) =>
                h_flex()
                  .id(`as-unb-${ag.address}`)
                  .p(9)
                  .gap(8)
                  .items_center()
                  .rounded(9)
                  .bg(p.surface)
                  .border_1()
                  .border_color(p.border)
                  .child(agentGraphic(ag.program, 15, p.ink))
                  .child(
                    v_flex()
                      .flex_1()
                      .min_w(0)
                      .child(
                        div()
                          .text_size(12.2)
                          .font_semibold()
                          .truncate()
                          .child(`${ag.program?.name ?? ag.app ?? "Agent"} · ${ag.tab_name}`),
                      )
                      .child(div().text_size(11).text_color(p.inkMuted).truncate().child(`${ag.space_name} · ${ag.status}`)),
                  )
                  .child(
                    div()
                      .id(`as-imp-${ag.address}`)
                      .px(8)
                      .py(4)
                      .rounded(6)
                      .bg(p.accentSoft)
                      .border_1()
                      .border_color(p.accentBorder)
                      .text_size(11.2)
                      .font_medium()
                      .text_color(p.accent)
                      .cursor_pointer()
                      .on_click((_e, cx) => importRunningAgent(ag, cx))
                      .child("导入建卡"),
                  ),
              ),
            ),
        )
        // Pending proposals checklist (mirrors Screenshot 3!)
        .when(view.proposals.length > 0, (el) =>
          el.child(
            v_flex()
              .p(11)
              .gap(8)
              .rounded(10)
              .bg(p.surface)
              .border_1()
              .border_color(p.borderStrong)
              .child(
                h_flex()
                  .justify_between()
                  .child(div().text_size(12).font_semibold().child("待确认行动清单"))
                  .child(div().text_size(11.2).text_color(p.inkMuted).child(`${view.proposals.length} 项`)),
              )
              .children(
                view.proposals.map((prop) =>
                  h_flex()
                    .id(`as-prop-${prop.id}`)
                    .gap(8)
                    .items_center()
                    .cursor_pointer()
                    .on_click((_e, cx) => {
                      prop.checked = !prop.checked;
                      cx.notify();
                    })
                    .child(
                      div()
                        .size(15)
                        .flex()
                        .items_center()
                        .justify_center()
                        .rounded(4)
                        .bg(prop.checked ? p.accent : p.surfaceWell)
                        .border_1()
                        .border_color(prop.checked ? p.accent : p.borderStrong)
                        .when(prop.checked, (b) => b.child(icon("check", 10.5, "#ffffff"))),
                    )
                    .child(div().flex_1().text_size(12).child(`新建《${prop.title}》`)),
                ),
              )
              .child(
                h_flex()
                  .pt(4)
                  .justify_end()
                  .gap(6)
                  .child(
                    div()
                      .id("as-prop-clear")
                      .px(9)
                      .py(5)
                      .rounded(7)
                      .text_size(11.5)
                      .text_color(p.inkMuted)
                      .cursor_pointer()
                      .on_click((_e, cx) => {
                        view.proposals = [];
                        cx.notify();
                      })
                      .child("清空"),
                  )
                  .child(
                    div()
                      .id("as-prop-apply")
                      .px(11)
                      .py(5)
                      .rounded(7)
                      .bg(p.ink)
                      .text_size(11.8)
                      .font_semibold()
                      .text_color(p.bg)
                      .cursor_pointer()
                      .on_click((_e, cx) => applyProposals(view, cx))
                      .child(`执行已选 (${checkedCount})`),
                  ),
              ),
          ),
        ),
    )
    // Bottom composer to paste requirements -> batch generate todo proposals
    .child(
      v_flex()
        .p(12)
        .gap(8)
        .border_t(1)
        .border_color(p.border)
        .bg(p.barBg)
        .child(
          Textarea.new(view.draftInput)
            .h(68)
            .p(9)
            .rounded(9)
            .bg(p.surface)
            .border_1()
            .border_color(p.border)
            .text_size(12)
            .text_color(p.ink),
        )
        .child(
          h_flex()
            .items_center()
            .justify_between()
            .child(div().text_size(11).text_color(p.inkMuted).child("每行一条需求，先确认再写入待办"))
            .child(
              h_flex()
                .id("as-parse")
                .h(28)
                .px(11)
                .gap(5)
                .items_center()
                .rounded(7)
                .bg(p.primary)
                .text_size(11.8)
                .font_semibold()
                .text_color(p.primaryFg)
                .cursor_pointer()
                .hover((s) => s.bg(p.primaryHover))
                .on_click((_e, cx) => parseProposals(view, cx))
                .child(icon("sparkles", 12, p.primaryFg))
                .child("整理为待办"),
            ),
        ),
    );
}
