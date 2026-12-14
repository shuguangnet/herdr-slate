import { div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { openOverlay, spaces, window, checking, nextCommand, notify } from "herdr";
import { STATUSES, getPalette, cardStyle, priorityMeta } from "./theme.js";
import {
  ALL_SPACES,
  ensureStoreLoaded,
  getUiState,
  getVisibleCards,
  resolveCurrentSpace,
  createCard,
  moveCardStatus,
  reorderCard,
  archiveDoneCards,
  openCardDetail,
  openAssistant,
  switchMainView,
  seedSampleTasks,
} from "./store.js";
import {
  buildRuntimeIndex,
  summarizeCardRuntime,
  syncAutoAdvance,
  dispatchCardToCollaborator,
  isCardDispatching,
  getDefaultAgentSpec,
  openTerminalWindow,
  getUnboundRunningAgents,
  refreshKnownAgents,
  getCachedGitSummary,
  refreshGitSummary,
} from "./agents.js";
import { icon, statusDot, collabBadge } from "./ui.js";

function cleanSnippet(md) {
  return (md ?? "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[#>*_`~\[\]()]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function initBoard(view, cx) {
  ensureStoreLoaded(cx);
  view.quickAddOpen = false;
  view.quickInput = InputState.new({ placeholder: "输入待办标题，回车保存..." });
  view.quickInput.on("submit", (_e, cx) => submitQuickAdd(view, cx));
  view.quickInput.on("change", (_e, cx) => cx.notify());

  view.hoveredCard = null;
  view.drag = null; // { cardId, fromStatus, startX, startY, moved }
  view.hoverLane = null;
  view.hoverDropCardId = null;

  if (!checking()) {
    const sp = resolveCurrentSpace().space;
    refreshKnownAgents(sp?.machine ?? null, cx);

    // Gentle periodic sync for running durations & auto-advance checks when visible
    cx.timer.every(3000, (cx) => {
      if (window()?.visible === false) return;
      const rt = buildRuntimeIndex();
      syncAutoAdvance(rt);
      cx.notify();
    });

    // Listen to palette / key commands routed to `slate.<cmd>`
    cx.spawn(async (cx) => {
      for (;;) {
        const cmd = await nextCommand();
        if (cmd === "new_task") {
          openOverlay({
            mod: "slate",
            kind: "dialog",
            width: 560,
            height: 540,
            props: { part: "new-task" },
          });
        } else if (cmd === "toggle_view") {
          const ui = getUiState();
          switchMainView(ui.view === "terminal" ? "board" : "terminal");
        } else if (cmd === "toggle_assistant") {
          openAssistant();
        }
        cx.notify();
      }
    });
  }
}

function submitQuickAdd(view, cx) {
  const title = view.quickInput.value().trim();
  if (!title) {
    view.quickAddOpen = false;
    cx.notify();
    return;
  }
  const { space } = resolveCurrentSpace();
  createCard({
    spaceId: space?.id ?? "",
    title,
    status: "todo",
    color: "cream",
  });
  view.quickInput.set_value("");
  view.quickInput.focus();
  cx.notify();
}

function executeCard(card, cx) {
  const sp = spaces().find((s) => s.id === card.spaceId) ?? resolveCurrentSpace().space;
  const preferredCollab = card.collaborators[0] ?? null;
  if (preferredCollab) {
    dispatchCardToCollaborator(card, preferredCollab, cx);
    return;
  }
  const def = getDefaultAgentSpec(sp);
  if (def) {
    dispatchCardToCollaborator(
      card,
      {
        mode: "agent",
        programKey: def.key,
        name: def.name,
        icon: def.icon,
        tint: def.tint,
        argv: def.run,
      },
      cx,
    );
  } else {
    openOverlay({
      mod: "slate",
      kind: "dialog",
      width: 440,
      height: 420,
      props: { part: "collab-picker", cardId: card.id, autoRun: true },
    });
  }
}

function renderCard(view, p, card, rt, ui, showSpaceChip, cx) {
  const cs = cardStyle(p, card.color);
  const summary = summarizeCardRuntime(card, rt);
  const selected = ui.selectedCardId === card.id && ui.drawer === "detail";
  const isHovered = view.hoveredCard === card.id;
  const isDraggingThis = view.drag?.moved && view.drag?.cardId === card.id;

  const totalChk = card.checklist.length;
  const doneChk = card.checklist.filter((i) => i.done).length;
  const snippet = cleanSnippet(card.body);
  const pri = priorityMeta(card.priority);
  const spaceObj = rt.spaceById.get(card.spaceId);
  const spaceName = showSpaceChip ? spaceObj?.name : null;
  const dispatching = isCardDispatching(card.id);
  const dropBeforeThis =
    Boolean(view.drag?.moved) &&
    view.drag?.cardId !== card.id &&
    view.hoverDropCardId === card.id;

  const gitInfo =
    (card.status === "doing" || card.status === "review") && spaceObj?.folder
      ? getCachedGitSummary(spaceObj.folder, spaceObj.machine)
      : null;

  const borderColor = selected
    ? p.accent
    : summary.hasBlocked
      ? p.blockedBorder
      : summary.hasWorking
        ? p.doing
        : cs.border;

  return v_flex()
    .id(`card-wrap-${card.id}`)
    .w_full()
    .gap(5)
    .when(dropBeforeThis, (el) => el.child(div().w_full().h(3).rounded(2).bg(p.accent)))
    .child(
      v_flex()
        .id(`card-${card.id}`)
        .relative()
        .w_full()
        .rounded(10)
        .bg(cs.bg)
        .border(selected || summary.hasBlocked ? 1.5 : 1)
        .border_color(borderColor)
        .shadow_sm()
        .cursor_pointer()
        .when(isDraggingThis, (el) => el.opacity(0.45))
        .when(card.archived, (el) => el.opacity(0.65))
        .on_hover((on, cx) => {
          if (on) {
            view.hoveredCard = card.id;
            if (view.drag?.moved && view.drag.cardId !== card.id) {
              view.hoverDropCardId = card.id;
              view.hoverLane = card.status;
            }
          } else {
            if (view.hoveredCard === card.id) view.hoveredCard = null;
            if (view.hoverDropCardId === card.id) view.hoverDropCardId = null;
          }
          cx.notify();
        })
        .on_mouse_down("left", (e, cx) => {
          const pos = e.position ?? { x: 0, y: 0 };
          view.drag = {
            cardId: card.id,
            fromStatus: card.status,
            startX: pos.x,
            startY: pos.y,
            moved: false,
          };
          cx.notify();
        })
        .on_click((_e, cx) => {
          if (view.drag?.moved) return;
          openCardDetail(card.id);
          cx.notify();
        })
    // Washi tape decorative strip centered on top edge
    .child(
      h_flex()
        .w_full()
        .justify_center()
        .mt(-5)
        .mb(-3)
        .child(
          div()
            .w(54)
            .h(9)
            .rounded(2)
            .bg(p.tapeBg)
            .border_1()
            .border_color(p.tapeBorder),
        ),
    )
    // Colored sticky header strip
    .child(div().w_full().h(5).rounded_tl(9).rounded_tr(9).bg(cs.top))
    // Card inner body
    .child(
      v_flex()
        .px(12)
        .pt(9)
        .pb(10)
        .gap(7)
        // Title + status corner badge
        .child(
          h_flex()
            .gap(8)
            .items_start()
            .child(
              div()
                .flex_1()
                .min_w(0)
                .text_size(13.5)
                .font_semibold()
                .text_color(p.ink)
                .child(card.title),
            )
            .when(summary.hasBlocked, (el) =>
              el.child(
                div()
                  .px(6)
                  .py(2)
                  .rounded(6)
                  .bg(p.blockedBg)
                  .border_1()
                  .border_color(p.blockedBorder)
                  .text_size(10.5)
                  .font_semibold()
                  .text_color(p.blocked)
                  .flex_none()
                  .child("待确认"),
              ),
            )
            .when(!summary.hasBlocked && card.status === "review" && card.pinned, (el) =>
              el.child(icon("bookmark", 14, p.review)),
            )
            .when(!summary.hasBlocked && card.status === "done", (el) =>
              el.child(icon("check-circle", 15, p.done)),
            ),
        )
        // Body summary snippet
        .when(Boolean(snippet), (el) =>
          el.child(
            div()
              .text_size(12)
              .text_color(p.inkSecondary)
              .max_h(38)
              .overflow_hidden()
              .child(snippet.length > 84 ? `${snippet.slice(0, 84)}…` : snippet),
          ),
        )
        // Tags & optional priority/space pills
        .when(card.tags.length > 0 || card.priority === "high" || Boolean(spaceName), (el) =>
          el.child(
            h_flex()
              .flex_wrap()
              .gap(5)
              .items_center()
              .when(card.priority === "high", (r) =>
                r.child(
                  div()
                    .px(6)
                    .py(1)
                    .rounded(5)
                    .bg(p.dark ? pri.bgDark : pri.bgLight)
                    .text_size(10.5)
                    .font_medium()
                    .text_color(pri.color)
                    .child("高优"),
                ),
              )
              .when(Boolean(spaceName), (r) =>
                r.child(
                  div()
                    .px(6)
                    .py(1)
                    .rounded(5)
                    .bg(p.surfaceWell)
                    .text_size(10.5)
                    .text_color(p.inkMuted)
                    .child(spaceName),
                ),
              )
              .children(
                card.tags.slice(0, 4).map((tag) =>
                  div()
                    .px(6)
                    .py(1)
                    .rounded(5)
                    .bg(p.surfaceRaised)
                    .border_1()
                    .border_color(p.border)
                    .text_size(10.8)
                    .text_color(p.inkSecondary)
                    .child(tag),
                ),
              ),
          ),
        )
        // Footer row: checklist/comments stats + action / collaborator pills
        .child(
          h_flex()
            .pt(2)
            .gap(6)
            .items_center()
            .justify_between()
            .child(
              h_flex()
                .gap(8)
                .items_center()
                .text_size(11.2)
                .text_color(p.inkMuted)
                .when(totalChk > 0, (r) =>
                  r.child(
                    h_flex()
                      .gap(3)
                      .items_center()
                      .child(icon("checklist", 12, doneChk === totalChk ? p.done : p.inkMuted))
                      .child(`${doneChk}/${totalChk}`),
                  ),
                )
                .when(card.activity.length > 1, (r) =>
                  r.child(
                    h_flex()
                      .gap(3)
                      .items_center()
                      .child(icon("message", 11.5, p.inkMuted))
                      .child(String(card.activity.length - 1)),
                  ),
                )
                .when(card.attachments.length > 0, (r) =>
                  r.child(
                    h_flex()
                      .gap(3)
                      .items_center()
                      .child(icon("folder", 11, p.inkMuted))
                      .child(String(card.attachments.length)),
                  ),
                )
                .when(Boolean(gitInfo?.isRepo && gitInfo.files > 0), (r) =>
                  r.child(
                    div()
                      .px(5)
                      .py(1)
                      .rounded(4)
                      .bg(p.surfaceWell)
                      .text_size(10.2)
                      .text_color(p.inkSecondary)
                      .child(`Δ${gitInfo.files}`),
                  ),
                ),
            )
            .child(
              h_flex()
                .gap(5)
                .items_center()
                .flex_wrap()
                // Quick accept button on hover for review cards
                .when(card.status === "review" && isHovered, (r) =>
                  r.child(
                    h_flex()
                      .id(`done-btn-${card.id}`)
                      .h(22)
                      .px(7)
                      .gap(4)
                      .items_center()
                      .rounded(6)
                      .bg(p.doneSoft)
                      .border_1()
                      .border_color(p.done)
                      .text_size(11)
                      .font_semibold()
                      .text_color(p.done)
                      .hover((s) => s.bg(p.done).text_color("#ffffff"))
                      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
                      .on_click((_e, cx) => {
                        cx.stop_propagation();
                        moveCardStatus(card.id, "done", "已验收通过并标记完成", "我");
                        cx.notify();
                      })
                      .child(icon("check", 11, p.done))
                      .child("验收"),
                  ),
                )
                // Execute button for Todo cards
                .when(card.status === "todo", (r) =>
                  r.child(
                    h_flex()
                      .id(`run-btn-${card.id}`)
                      .h(24)
                      .px(9)
                      .gap(4)
                      .items_center()
                      .rounded(7)
                      .bg(p.doingSoft)
                      .border_1()
                      .border_color(p.doing)
                      .text_size(11.5)
                      .font_semibold()
                      .text_color(p.doing)
                      .hover((s) => s.bg(p.doing).text_color("#ffffff"))
                      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
                      .on_click((_e, cx) => {
                        cx.stop_propagation();
                        if (!dispatching) executeCard(card, cx);
                      })
                      .child(icon("play", 10, p.doing))
                      .child(dispatching ? "启动中..." : "执行"),
                  ),
                )
                // Collaborator pills for non-todo or assigned cards
                .when(card.status !== "todo" || card.collaborators.length > 0, (r) =>
                  r.children(
                    summary.details.slice(0, 2).map(({ collab, info }) =>
                      collabBadge(`col-${card.id}-${collab.id}`, p, collab, info, (_e, cx) => {
                        cx.stop_propagation();
                        if (info.live && info.terminal) {
                          openTerminalWindow(info.terminal, `${card.title} · ${collab.name}`);
                        } else {
                          openCardDetail(card.id);
                          cx.notify();
                        }
                      }),
                    ),
                  ),
                ),
            ),
        ),
    ),
    );
}

export function renderBoard(view, cx) {
  const p = getPalette();
  const ui = getUiState();
  const rt = buildRuntimeIndex();
  const { mode, space } = resolveCurrentSpace();
  const showSpaceChip = mode === "all";

  if (!checking() && space?.folder) {
    refreshGitSummary(space.folder, space.machine ?? null, cx);
  }

  let cards = getVisibleCards();
  if (ui.blockedOnly) {
    cards = cards.filter((c) => summarizeCardRuntime(c, rt).hasBlocked);
  }

  const byStatus = { todo: [], doing: [], review: [], done: [] };
  for (const c of cards) {
    if (byStatus[c.status]) byStatus[c.status].push(c);
  }

  const isEmptyBoard = cards.length === 0 && !ui.search && !ui.filterTag && !ui.filterCollaborator && !ui.filterPriority && !ui.blockedOnly;
  const unboundAgents = getUnboundRunningAgents(mode === "single" ? space?.id : null);
  const dragging = Boolean(view.drag?.moved);

  return h_flex()
    .id("slate-board-root")
    .size_full()
    .min_h(0)
    .bg(p.bg)
    .px(14)
    .py(12)
    .gap(12)
    .overflow_x_scroll()
    .on_window_mouse_move((e, cx) => {
      if (!view.drag) return;
      if (e.pressed_button !== "left") {
        view.drag = null;
        view.hoverLane = null;
        cx.notify();
        return;
      }
      if (!view.drag.moved) {
        const dx = (e.position?.x ?? 0) - view.drag.startX;
        const dy = (e.position?.y ?? 0) - view.drag.startY;
        if (Math.hypot(dx, dy) >= 7) {
          view.drag.moved = true;
          cx.notify();
        }
      }
    })
    .on_window_mouse_up("left", (_e, cx) => {
      if (!view.drag) return;
      const { cardId, fromStatus, moved } = view.drag;
      const targetLane = view.hoverLane;
      const beforeId = view.hoverDropCardId;
      view.drag = null;
      view.hoverLane = null;
      view.hoverDropCardId = null;
      if (moved && targetLane) {
        const card = cards.find((c) => c.id === cardId);
        if (card) {
          if (targetLane === "doing" && fromStatus === "todo") {
            const sum = summarizeCardRuntime(card, rt);
            if (sum.liveCount === 0) {
              executeCard(card, cx);
            } else {
              reorderCard(cardId, targetLane, beforeId);
            }
          } else if (targetLane !== fromStatus || (beforeId && beforeId !== cardId)) {
            reorderCard(cardId, targetLane, beforeId);
          }
        }
      }
      cx.notify();
    })
    .children(
      STATUSES.map((st) => {
        const list = byStatus[st.id];
        const dotColor = p[st.dotKey];
        const dropHot = dragging && view.hoverLane === st.id && view.drag?.fromStatus !== st.id;

        return v_flex()
          .id(`lane-${st.id}`)
          .flex_1()
          .min_w(185)
          .h_full()
          .min_h(0)
          .rounded(14)
          .bg(dropHot ? p.laneDropBg : p.laneBg)
          .border(dropHot ? 1.5 : 1)
          .border_color(dropHot ? p.laneDropBorder : p.laneBorder)
          .p(10)
          .gap(10)
          .on_hover((on, cx) => {
            if (!view.drag?.moved) return;
            if (on) view.hoverLane = st.id;
            else if (view.hoverLane === st.id) view.hoverLane = null;
            cx.notify();
          })
          // Column header
          .child(
            h_flex()
              .px(4)
              .h(26)
              .flex_none()
              .items_center()
              .justify_between()
              .child(
                h_flex()
                  .gap(7)
                  .items_center()
                  .child(statusDot(dotColor, 8))
                  .child(div().text_size(13.2).font_semibold().text_color(p.ink).child(st.label))
                  .child(
                    div()
                      .px(7)
                      .py(1)
                      .rounded(10)
                      .bg(p.surfaceRaised)
                      .border_1()
                      .border_color(p.border)
                      .text_size(11.2)
                      .font_medium()
                      .text_color(p.inkSecondary)
                      .child(String(list.length)),
                  ),
              )
              .when(dropHot, (el) =>
                el.child(
                  div()
                    .px(7)
                    .py(1)
                    .rounded(6)
                    .bg(p.accentSoft)
                    .text_size(11)
                    .font_medium()
                    .text_color(p.accent)
                    .child("释放移入"),
                ),
              )
              .when(!dropHot && st.id === "done" && list.length > 0, (el) =>
                el.child(
                  div()
                    .id("lane-archive-done")
                    .px(7)
                    .py(2)
                    .rounded(6)
                    .text_size(11)
                    .text_color(p.inkMuted)
                    .cursor_pointer()
                    .hover((s) => s.bg(p.hover).text_color(p.ink))
                    .tooltip("归档当前所有已完成任务")
                    .on_click((_e, cx) => {
                      const n = archiveDoneCards(mode === "single" ? space?.id : null);
                      if (n > 0) notify({ title: `已归档 ${n} 项已完成任务`, body: "可在筛选器中开启「显示已归档」找回", level: "info" });
                      cx.notify();
                    })
                    .child("归档全部"),
                ),
              ),
          )
          // Scrollable card stack
          .child(
            v_flex()
              .id(`lane-scroll-${st.id}`)
              .flex_1()
              .min_h(0)
              .overflow_y_scrollbar()
              .pt(6)
              .pb(8)
              .px(2)
              .gap(12)
              .when(list.length === 0 && st.id !== "todo", (el) =>
                el.child(
                  div()
                    .py(28)
                    .flex()
                    .items_center()
                    .justify_center()
                    .text_size(12)
                    .text_color(p.inkMuted)
                    .child(`暂无${st.label}任务`),
                ),
              )
              .children(list.map((card) => renderCard(view, p, card, rt, ui, showSpaceChip, cx)))
              // Quick add widget in Todo column
              .when(st.id === "todo", (el) =>
                el.child(
                  view.quickAddOpen
                    ? v_flex()
                        .id("quick-add-box")
                        .w_full()
                        .p(10)
                        .gap(8)
                        .rounded(10)
                        .bg(p.surface)
                        .border_1()
                        .border_color(p.accent)
                        .child(
                          Input.new(view.quickInput)
                            .h(30)
                            .px(8)
                            .rounded(7)
                            .bg(p.surfaceWell)
                            .text_size(12.5)
                            .text_color(p.ink),
                        )
                        .child(
                          h_flex()
                            .gap(6)
                            .justify_end()
                            .child(
                              div()
                                .id("qa-cancel")
                                .px(9)
                                .py(4)
                                .rounded(6)
                                .text_size(11.5)
                                .text_color(p.inkMuted)
                                .cursor_pointer()
                                .hover((s) => s.bg(p.hover).text_color(p.ink))
                                .on_click((_e, cx) => {
                                  view.quickAddOpen = false;
                                  view.quickInput.set_value("");
                                  cx.notify();
                                })
                                .child("取消"),
                            )
                            .child(
                              div()
                                .id("qa-save")
                                .px(10)
                                .py(4)
                                .rounded(6)
                                .bg(p.primary)
                                .text_size(11.5)
                                .font_medium()
                                .text_color(p.primaryFg)
                                .cursor_pointer()
                                .hover((s) => s.bg(p.primaryHover))
                                .on_click((_e, cx) => submitQuickAdd(view, cx))
                                .child("记住待办"),
                            ),
                        )
                    : h_flex()
                        .id("quick-add-trigger")
                        .w_full()
                        .h(38)
                        .px(12)
                        .gap(6)
                        .items_center()
                        .rounded(10)
                        .border_1()
                        .border_color(p.borderStrong)
                        .text_size(12.5)
                        .text_color(p.inkMuted)
                        .cursor_pointer()
                        .hover((s) => s.bg(p.surface).text_color(p.ink))
                        .on_click((_e, cx) => {
                          view.quickAddOpen = true;
                          view.quickInput.focus();
                          cx.notify();
                        })
                        .child(icon("plus", 13, p.inkMuted))
                        .child("快速添加待办"),
                ),
              )
              // Empty board onboarding helpers in Todo column
              .when(st.id === "todo" && isEmptyBoard, (el) =>
                el.child(
                  v_flex()
                    .mt(6)
                    .p(12)
                    .gap(8)
                    .rounded(10)
                    .bg(p.surface)
                    .border_1()
                    .border_color(p.border)
                    .child(div().text_size(12).font_semibold().text_color(p.ink).child("开始使用 Slate 任务看板"))
                    .child(
                      div()
                        .text_size(11.5)
                        .text_color(p.inkMuted)
                        .child("所有待办与协作者记录都会持久保存在本地。你可以直接快速添加，或加载演示卡片预览完整流转。"),
                    )
                    .child(
                      h_flex()
                        .gap(6)
                        .flex_wrap()
                        .child(
                          div()
                            .id("empty-seed")
                            .px(9)
                            .py(5)
                            .rounded(7)
                            .bg(p.accentSoft)
                            .border_1()
                            .border_color(p.accentBorder)
                            .text_size(11.5)
                            .font_medium()
                            .text_color(p.accent)
                            .cursor_pointer()
                            .on_click((_e, cx) => {
                              const added = seedSampleTasks(space?.id ?? "");
                              if (added === 0) notify({ title: "示例卡片已存在", level: "info" });
                              cx.notify();
                            })
                            .child("加载示例卡片"),
                        )
                        .when(unboundAgents.length > 0, (r) =>
                          r.child(
                            div()
                              .id("empty-import")
                              .px(9)
                              .py(5)
                              .rounded(7)
                              .bg(p.surfaceRaised)
                              .border_1()
                              .border_color(p.border)
                              .text_size(11.5)
                              .text_color(p.ink)
                              .cursor_pointer()
                              .hover((s) => s.bg(p.hover))
                              .on_click(() => openAssistant())
                              .child(`导入 ${unboundAgents.length} 个运行中 Agent`),
                          ),
                        ),
                    ),
                ),
              ),
          );
      }),
    );
}
