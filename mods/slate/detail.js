import { div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, TextareaState, Textarea, TextView } from "gpui-base";
import { openOverlay, notify, pickFiles, spaces, checking } from "herdr";
import { STATUSES, PRIORITIES, CARD_COLOR_ORDER, getPalette, cardStyle, statusMeta, priorityMeta } from "./theme.js";
import {
  ensureStoreLoaded,
  getUiState,
  getCardById,
  updateCard,
  moveCardStatus,
  toggleArchiveCard,
  deleteCard,
  toggleChecklist,
  addChecklistItem,
  removeChecklistItem,
  addTag,
  removeTag,
  addAttachments,
  removeAttachment,
  removeCollaborator,
  addActivity,
  closeDrawer,
} from "./store.js";
import {
  buildRuntimeIndex,
  summarizeCardRuntime,
  dispatchCardToCollaborator,
  openTerminalWindow,
  jumpToTerminal,
  readTerminalSnippet,
  sendReplyToTerminal,
  sendKeyToTerminal,
  stopCollaboratorTerminal,
  parkCollaboratorTerminal,
  getCachedGitSummary,
  refreshGitSummary,
} from "./agents.js";
import { icon, agentGraphic, statusDot, formatDuration, formatTime } from "./ui.js";

export function initDetail(view, cx) {
  ensureStoreLoaded(cx);
  view.handle = cx.focus_handle();
  view.editingTitle = false;
  view.editingBody = false;
  view.addingTag = false;
  view.confirmDeleteId = null;
  view.loadedCardId = null;
  view.snippetByTerminal = {};
  view.expandedTerminal = null;

  view.titleInput = InputState.new({ placeholder: "任务标题..." });
  view.titleInput.on("submit", (_e, cx) => saveTitle(view, cx));
  view.titleInput.on("change", (_e, cx) => cx.notify());

  view.bodyInput = TextareaState.new({ placeholder: "编写 Markdown 任务文档...", rows: 6 });
  view.bodyInput.on("change", (_e, cx) => cx.notify());

  view.tagInput = InputState.new({ placeholder: "输入标签回车..." });
  view.tagInput.on("submit", (_e, cx) => {
    const card = currentCard();
    const val = view.tagInput.value().trim();
    if (card && val) {
      addTag(card.id, val);
      view.tagInput.set_value("");
    }
    view.addingTag = false;
    cx.notify();
  });

  view.chkInput = InputState.new({ placeholder: "+ 添加清单步骤，按回车保存..." });
  view.chkInput.on("submit", (_e, cx) => {
    const card = currentCard();
    const val = view.chkInput.value().trim();
    if (card && val) {
      addChecklistItem(card.id, val);
      view.chkInput.set_value("");
    }
    cx.notify();
  });

  view.replyInput = InputState.new({ placeholder: "输入答复或补充要求，回车直接发送给 Agent..." });
  view.replyInput.on("submit", (_e, cx) => {
    const card = currentCard();
    if (!card) return;
    const rt = buildRuntimeIndex();
    const sum = summarizeCardRuntime(card, rt);
    const target = sum.details.find((d) => d.info.status === "blocked") ?? sum.details.find((d) => d.info.live);
    if (target?.info.terminal) sendReply(view, card, target.collab, target.info.terminal, cx);
  });
  view.replyInput.on("change", (_e, cx) => cx.notify());

  view.noteInput = InputState.new({ placeholder: "记录进展备注，回车保存..." });
  view.noteInput.on("submit", (_e, cx) => {
    const card = currentCard();
    const val = view.noteInput.value().trim();
    if (card && val) {
      addActivity(card.id, "我", "note", val);
      view.noteInput.set_value("");
    }
    cx.notify();
  });
}

function currentCard() {
  const ui = getUiState();
  return ui.selectedCardId ? getCardById(ui.selectedCardId) : null;
}

function saveTitle(view, cx) {
  const card = currentCard();
  const next = view.titleInput.value().trim();
  if (card && next && next !== card.title) {
    updateCard(card.id, { title: next });
  }
  view.editingTitle = false;
  cx.notify();
}

function saveBody(view, cx) {
  const card = currentCard();
  if (card) {
    updateCard(card.id, { body: view.bodyInput.value() });
  }
  view.editingBody = false;
  cx.notify();
}

function fetchSnippet(view, terminal, cx) {
  if (!terminal || checking()) return;
  cx.spawn(async (cx) => {
    const text = await readTerminalSnippet(terminal, 24);
    view.snippetByTerminal[terminal] = text || "（终端暂无可读输出）";
    cx.notify();
  });
}

function sendReply(view, card, collab, terminal, cx) {
  const text = view.replyInput.value().trim();
  if (!text || !terminal) return;
  view.replyInput.set_value("");
  cx.spawn(async (cx) => {
    const res = await sendReplyToTerminal(terminal, text);
    if (res.ok) {
      addActivity(card.id, "我", "reply", `回复 @${collab.name}：${text}`);
      notify({ title: `已发送给 ${collab.name}`, body: text.slice(0, 60), level: "info" });
      await cx.sleep(600);
      fetchSnippet(view, terminal, cx);
    } else {
      notify({ title: "回复发送失败", body: res.error, level: "error" });
    }
    cx.notify();
  });
}

function cycleStatus(card) {
  const idx = STATUSES.findIndex((s) => s.id === card.status);
  const next = STATUSES[(idx + 1) % STATUSES.length];
  moveCardStatus(card.id, next.id);
}

function cyclePriority(card) {
  const idx = PRIORITIES.findIndex((p) => p.id === card.priority);
  const next = PRIORITIES[(idx + 1) % PRIORITIES.length];
  updateCard(card.id, { priority: next.id });
}

export function renderDetail(view, cx) {
  const p = getPalette();
  const card = currentCard();
  if (!card) {
    return v_flex()
      .id("drawer-detail-empty")
      .size_full()
      .bg(p.drawerBg)
      .items_center()
      .justify_center()
      .gap(8)
      .child(icon("columns", 24, p.inkMuted))
      .child(div().text_size(13).text_color(p.inkMuted).child("点击任意任务卡片查看详情"));
  }

  // Reset edit flags when switching to a different card
  if (view.loadedCardId !== card.id) {
    view.loadedCardId = card.id;
    view.editingTitle = false;
    view.editingBody = false;
    view.addingTag = false;
    view.confirmDeleteId = null;
    view.expandedTerminal = null;
  }

  const cs = cardStyle(p, card.color);
  const st = statusMeta(card.status);
  const pri = priorityMeta(card.priority);
  const rt = buildRuntimeIndex();
  const summary = summarizeCardRuntime(card, rt);
  const blockedTarget = summary.details.find((d) => d.info.status === "blocked") ?? null;
  const now = Date.now();

  if (blockedTarget?.info.terminal && !view.snippetByTerminal[blockedTarget.info.terminal]) {
    fetchSnippet(view, blockedTarget.info.terminal, cx);
  }

  const totalChk = card.checklist.length;
  const doneChk = card.checklist.filter((i) => i.done).length;
  const pct = totalChk > 0 ? Math.round((doneChk / totalChk) * 100) : 0;

  const targetSpace = spaces().find((s) => s.id === card.spaceId) ?? spaces().find((s) => s.active) ?? null;
  const activePaneCwd =
    summary.details
      .map((d) => (d.info.pane ? rt.allPanes.find((pn) => pn.pane === d.info.pane)?.cwd : null))
      .find(Boolean) ??
    targetSpace?.folder ??
    null;
  if (activePaneCwd) refreshGitSummary(activePaneCwd, targetSpace?.machine ?? null, cx);
  const git = activePaneCwd ? getCachedGitSummary(activePaneCwd, targetSpace?.machine ?? null) : null;

  const quickApprove = (collab, terminal, labelText, payload, keyName, cx) => {
    cx.spawn(async (cx) => {
      if (keyName) {
        sendKeyToTerminal(terminal, keyName);
      } else {
        await sendReplyToTerminal(terminal, payload);
      }
      addActivity(card.id, "我", "reply", `快捷响应 @${collab.name}：${labelText}`);
      notify({ title: `已发送「${labelText}」给 ${collab.name}`, level: "info" });
      await cx.sleep(600);
      fetchSnippet(view, terminal, cx);
      cx.notify();
    });
  };

  return v_flex()
    .id("drawer-detail")
    .size_full()
    .min_h(0)
    .bg(p.drawerBg)
    .text_color(p.ink)
    .track_focus(view.handle)
    .on_key_down((e, cx) => {
      if (e.key === "escape" && !view.editingTitle && !view.editingBody && !view.addingTag) {
        closeDrawer();
        cx.stop_propagation();
      }
    })
    // Colored top header bar (matches card paper tint)
    .child(
      h_flex()
        .h(46)
        .px(14)
        .gap(8)
        .flex_none()
        .items_center()
        .bg(cs.top)
        .border_b(1)
        .border_color(cs.border)
        // Status pill
        .child(
          h_flex()
            .id("dt-status")
            .h(26)
            .px(9)
            .gap(5)
            .items_center()
            .rounded(7)
            .bg(p.surfaceRaised)
            .border_1()
            .border_color(p.border)
            .text_size(12)
            .font_medium()
            .cursor_pointer()
            .tooltip("点击切换任务状态")
            .on_click((_e, cx) => {
              cycleStatus(card);
              cx.notify();
            })
            .child(statusDot(p[st.dotKey], 7))
            .child(st.label)
            .child(icon("chevron-down", 11, p.inkMuted)),
        )
        // Priority pill
        .child(
          h_flex()
            .id("dt-priority")
            .h(26)
            .px(9)
            .gap(5)
            .items_center()
            .rounded(7)
            .bg(p.surfaceRaised)
            .border_1()
            .border_color(p.border)
            .text_size(12)
            .cursor_pointer()
            .tooltip("点击切换优先级")
            .on_click((_e, cx) => {
              cyclePriority(card);
              cx.notify();
            })
            .child(statusDot(pri.color, 6))
            .child(pri.label),
        )
        // Color dots selector
        .child(
          h_flex()
            .gap(4)
            .pl(4)
            .items_center()
            .children(
              CARD_COLOR_ORDER.map((ck) => {
                const c = cardStyle(p, ck);
                const on = card.color === ck;
                return div()
                  .id(`dt-col-${ck}`)
                  .size(14)
                  .rounded(7)
                  .bg(c.dot)
                  .border(on ? 2 : 1)
                  .border_color(on ? p.ink : c.border)
                  .cursor_pointer()
                  .tooltip(`便签颜色：${c.label}`)
                  .on_click((_e, cx) => {
                    updateCard(card.id, { color: ck });
                    cx.notify();
                  });
              }),
            ),
        )
        .child(div().flex_1())
        // Archive toggle
        .child(
          div()
            .id("dt-archive")
            .h(24)
            .px(7)
            .flex()
            .items_center()
            .rounded(6)
            .bg(card.archived ? p.accentSoft : "#00000000")
            .text_size(11)
            .text_color(card.archived ? p.accent : p.inkMuted)
            .cursor_pointer()
            .hover((s) => s.bg(p.hover).text_color(p.ink))
            .tooltip(card.archived ? "恢复此归档任务" : "归档收纳此任务")
            .on_click((_e, cx) => {
              toggleArchiveCard(card.id);
              cx.notify();
            })
            .child(card.archived ? "已归档" : "归档"),
        )
        // Pin bookmark toggle
        .child(
          div()
            .id("dt-pin")
            .size(26)
            .flex()
            .items_center()
            .justify_center()
            .rounded(6)
            .text_color(card.pinned ? p.review : p.inkMuted)
            .cursor_pointer()
            .hover((s) => s.bg(p.hover))
            .tooltip(card.pinned ? "取消置顶/标记" : "置顶/书签标记")
            .on_click((_e, cx) => {
              updateCard(card.id, { pinned: !card.pinned });
              cx.notify();
            })
            .child(icon("bookmark", 13.5)),
        )
        // Delete button (2-click confirm)
        .child(
          div()
            .id("dt-delete")
            .h(26)
            .px(view.confirmDeleteId === card.id ? 8 : 6)
            .flex()
            .items_center()
            .justify_center()
            .rounded(6)
            .bg(view.confirmDeleteId === card.id ? p.danger : "#00000000")
            .text_size(11.5)
            .text_color(view.confirmDeleteId === card.id ? "#ffffff" : p.inkMuted)
            .cursor_pointer()
            .hover((s) => s.bg(p.dangerSoft).text_color(p.danger))
            .tooltip("删除此任务卡片")
            .on_click((_e, cx) => {
              if (view.confirmDeleteId === card.id) {
                view.confirmDeleteId = null;
                deleteCard(card.id);
              } else {
                view.confirmDeleteId = card.id;
              }
              cx.notify();
            })
            .child(view.confirmDeleteId === card.id ? "确认删除" : icon("trash", 14)),
        )
        // Close drawer
        .child(
          div()
            .id("dt-close")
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
    // Main scrollable content
    .child(
      v_flex()
        .id("dt-scroll")
        .flex_1()
        .min_h(0)
        .overflow_y_scrollbar()
        .p(16)
        .gap(16)
        // Title & tags
        .child(
          v_flex()
            .gap(10)
            .child(
              view.editingTitle
                ? h_flex()
                    .gap(6)
                    .items_center()
                    .child(
                      Input.new(view.titleInput)
                        .flex_1()
                        .h(34)
                        .px(10)
                        .rounded(8)
                        .bg(p.surfaceWell)
                        .border_1()
                        .border_color(p.accent)
                        .text_size(16)
                        .font_bold()
                        .text_color(p.ink),
                    )
                    .child(
                      div()
                        .id("dt-title-save")
                        .px(10)
                        .py(6)
                        .rounded(7)
                        .bg(p.primary)
                        .text_size(12)
                        .font_medium()
                        .text_color(p.primaryFg)
                        .cursor_pointer()
                        .on_click((_e, cx) => saveTitle(view, cx))
                        .child("保存"),
                    )
                : div()
                    .id("dt-title-view")
                    .text_size(19)
                    .font_bold()
                    .text_color(p.ink)
                    .cursor_pointer()
                    .hover((s) => s.text_color(p.accent))
                    .tooltip("点击编辑标题")
                    .on_click((_e, cx) => {
                      view.titleInput.set_value(card.title);
                      view.editingTitle = true;
                      view.titleInput.focus();
                      cx.notify();
                    })
                    .child(card.title),
            )
            // Tags bar
            .child(
              h_flex()
                .flex_wrap()
                .gap(6)
                .items_center()
                .child(icon("tag", 12.5, p.inkMuted))
                .children(
                  card.tags.map((tag) =>
                    h_flex()
                      .id(`dt-tag-${tag}`)
                      .h(22)
                      .px(8)
                      .gap(5)
                      .items_center()
                      .rounded(6)
                      .bg(p.surfaceWell)
                      .border_1()
                      .border_color(p.border)
                      .text_size(11.5)
                      .text_color(p.inkSecondary)
                      .child(tag)
                      .child(
                        div()
                          .id(`dt-tag-x-${tag}`)
                          .text_color(p.inkMuted)
                          .cursor_pointer()
                          .hover((s) => s.text_color(p.danger))
                          .on_click((_e, cx) => {
                            removeTag(card.id, tag);
                            cx.notify();
                          })
                          .child(icon("x", 10)),
                      ),
                  ),
                )
                .child(
                  view.addingTag
                    ? Input.new(view.tagInput)
                        .w(110)
                        .h(24)
                        .px(7)
                        .rounded(6)
                        .bg(p.surfaceWell)
                        .border_1()
                        .border_color(p.accent)
                        .text_size(11.5)
                        .text_color(p.ink)
                    : div()
                        .id("dt-tag-add")
                        .h(22)
                        .px(8)
                        .flex()
                        .items_center()
                        .rounded(6)
                        .border_1()
                        .border_color(p.border)
                        .text_size(11.2)
                        .text_color(p.inkMuted)
                        .cursor_pointer()
                        .hover((s) => s.bg(p.hover).text_color(p.ink))
                        .on_click((_e, cx) => {
                          view.addingTag = true;
                          view.tagInput.focus();
                          cx.notify();
                        })
                        .child("+ 标签"),
                ),
            ),
        )
        // Quick status action bar for review/todo/doing
        .child(
          h_flex()
            .gap(8)
            .flex_wrap()
            .when(card.status === "todo", (el) =>
              el.child(
                h_flex()
                  .id("dt-act-run")
                  .h(30)
                  .px(12)
                  .gap(5)
                  .items_center()
                  .rounded(8)
                  .bg(p.primary)
                  .text_size(12.2)
                  .font_semibold()
                  .text_color(p.primaryFg)
                  .cursor_pointer()
                  .hover((s) => s.bg(p.primaryHover))
                  .on_click((_e, cx) => {
                    const target = card.collaborators[0];
                    if (target) dispatchCardToCollaborator(card, target, cx);
                    else
                      openOverlay({
                        mod: "slate",
                        kind: "dialog",
                        width: 440,
                        height: 420,
                        props: { part: "collab-picker", cardId: card.id, autoRun: true },
                      });
                  })
                  .child(icon("play", 11, p.primaryFg))
                  .child("唤醒协作者执行"),
              ),
            )
            .when(card.status === "doing", (el) =>
              el
                .child(
                  h_flex()
                    .id("dt-act-review")
                    .h(30)
                    .px(12)
                    .gap(5)
                    .items_center()
                    .rounded(8)
                    .bg(p.reviewSoft)
                    .border_1()
                    .border_color(p.review)
                    .text_size(12)
                    .font_semibold()
                    .text_color(p.review)
                    .cursor_pointer()
                    .on_click((_e, cx) => {
                      moveCardStatus(card.id, "review", "已提交至待验收", "我");
                      cx.notify();
                    })
                    .child("提交待验收"),
                )
                .child(
                  div()
                    .id("dt-act-back-todo")
                    .h(30)
                    .px(10)
                    .flex()
                    .items_center()
                    .rounded(8)
                    .bg(p.surfaceWell)
                    .border_1()
                    .border_color(p.border)
                    .text_size(12)
                    .text_color(p.inkSecondary)
                    .cursor_pointer()
                    .hover((s) => s.bg(p.hover))
                    .on_click((_e, cx) => {
                      moveCardStatus(card.id, "todo", "退回待办队列", "我");
                      cx.notify();
                    })
                    .child("退回待办"),
                ),
            )
            .when(card.status === "review", (el) =>
              el
                .child(
                  h_flex()
                    .id("dt-act-done")
                    .h(30)
                    .px(12)
                    .gap(5)
                    .items_center()
                    .rounded(8)
                    .bg(p.done)
                    .text_size(12.2)
                    .font_semibold()
                    .text_color("#ffffff")
                    .cursor_pointer()
                    .on_click((_e, cx) => {
                      moveCardStatus(card.id, "done", "人工验收通过并标记完成", "我");
                      cx.notify();
                    })
                    .child(icon("check", 12, "#ffffff"))
                    .child("验收通过 · 标记已完成"),
                )
                .child(
                  div()
                    .id("dt-act-rework")
                    .h(30)
                    .px(10)
                    .flex()
                    .items_center()
                    .rounded(8)
                    .bg(p.surfaceWell)
                    .border_1()
                    .border_color(p.border)
                    .text_size(12)
                    .text_color(p.inkSecondary)
                    .cursor_pointer()
                    .hover((s) => s.bg(p.hover))
                    .on_click((_e, cx) => {
                      moveCardStatus(card.id, "doing", "验收退回继续修改", "我");
                      cx.notify();
                    })
                    .child("退回修改"),
                ),
            ),
        )
        // Git workspace & worktree summary bar
        .when(Boolean(git?.isRepo), (el) =>
          el.child(
            h_flex()
              .px(10)
              .py(7)
              .gap(8)
              .items_center()
              .rounded(8)
              .bg(p.surface)
              .border_1()
              .border_color(p.border)
              .text_size(11.5)
              .child(icon("folder", 12.5, p.inkMuted))
              .child(div().font_semibold().text_color(p.ink).truncate().child(git.branch || "git"))
              .child(
                git.files > 0
                  ? h_flex()
                      .gap(5)
                      .items_center()
                      .child(div().text_color(p.inkSecondary).child(`${git.files} 改动`))
                      .when(git.insertions > 0, (r) => r.child(div().text_color(p.done).child(`+${git.insertions}`)))
                      .when(git.deletions > 0, (r) => r.child(div().text_color(p.danger).child(`-${git.deletions}`)))
                  : div().text_color(p.inkMuted).child("工作区干净"),
              )
              .child(div().flex_1())
              .child(
                div()
                  .id("dt-worktree")
                  .px(7)
                  .py(3)
                  .rounded(6)
                  .bg(p.surfaceWell)
                  .border_1()
                  .border_color(p.border)
                  .text_size(11)
                  .text_color(p.accent)
                  .cursor_pointer()
                  .hover((s) => s.bg(p.accentSoft))
                  .tooltip("为此任务创建或切换独立 Git Worktree 分支")
                  .on_click(() =>
                    openOverlay({
                      mod: "worktree",
                      kind: "dialog",
                      width: 460,
                      height: 280,
                      props: { space: targetSpace?.id, folder: activePaneCwd, action: "new" },
                    }),
                  )
                  .child("Worktree"),
              ),
          ),
        )
        // Highlighted Blocked / Decision card (mirrors Screenshot 2!)
        .when(Boolean(blockedTarget), (el) => {
          const { collab, info } = blockedTarget;
          const snippet = view.snippetByTerminal[info.terminal] ?? "正在读取 Agent 终端提问...";
          return el.child(
            v_flex()
              .id("dt-blocked-card")
              .p(13)
              .gap(10)
              .rounded(11)
              .bg(p.blockedBg)
              .border_1()
              .border_color(p.blockedBorder)
              .child(
                h_flex()
                  .items_center()
                  .justify_between()
                  .child(
                    h_flex()
                      .gap(7)
                      .items_center()
                      .child(
                        div()
                          .px(6)
                          .py(2)
                          .rounded(5)
                          .border_1()
                          .border_color(p.blockedBorder)
                          .text_size(10.8)
                          .font_semibold()
                          .text_color(p.blocked)
                          .child("待确认"),
                      )
                      .child(agentGraphic(collab, 14, p.ink))
                      .child(div().text_size(12.5).font_semibold().text_color(p.ink).child(collab.name)),
                  )
                  .child(
                    h_flex()
                      .gap(6)
                      .child(
                        div()
                          .id("dt-blk-refresh")
                          .px(7)
                          .py(3)
                          .rounded(5)
                          .text_size(11)
                          .text_color(p.inkSecondary)
                          .cursor_pointer()
                          .hover((s) => s.bg(p.hover))
                          .on_click((_e, cx) => fetchSnippet(view, info.terminal, cx))
                          .child("刷新屏幕"),
                      )
                      .child(
                        div()
                          .id("dt-blk-pop")
                          .px(7)
                          .py(3)
                          .rounded(5)
                          .bg(p.surfaceRaised)
                          .border_1()
                          .border_color(p.border)
                          .text_size(11)
                          .text_color(p.ink)
                          .cursor_pointer()
                          .on_click(() => openTerminalWindow(info.terminal, `${card.title} · ${collab.name}`))
                          .child("悬浮窗响应"),
                      ),
                  ),
              )
              .child(
                div()
                  .p(9)
                  .rounded(8)
                  .bg(p.surfaceRaised)
                  .border_1()
                  .border_color(p.border)
                  .text_size(11.5)
                  .text_color(p.inkSecondary)
                  .max_h(120)
                  .overflow_y_scrollbar()
                  .id("dt-blk-snippet")
                  .child(snippet),
              )
              .child(
                h_flex()
                  .gap(6)
                  .flex_wrap()
                  .child(
                    div()
                      .id("dt-blk-yes")
                      .px(9)
                      .py(4)
                      .rounded(6)
                      .bg(p.doneSoft)
                      .border_1()
                      .border_color(p.done)
                      .text_size(11.2)
                      .font_semibold()
                      .text_color(p.done)
                      .cursor_pointer()
                      .on_click((_e, cx) => quickApprove(collab, info.terminal, "允许 (y)", "y", null, cx))
                      .child("允许 (y)"),
                  )
                  .child(
                    div()
                      .id("dt-blk-enter")
                      .px(9)
                      .py(4)
                      .rounded(6)
                      .bg(p.surfaceRaised)
                      .border_1()
                      .border_color(p.border)
                      .text_size(11.2)
                      .text_color(p.ink)
                      .cursor_pointer()
                      .hover((s) => s.bg(p.hover))
                      .on_click((_e, cx) => quickApprove(collab, info.terminal, "回车确认", "", "enter", cx))
                      .child("回车继续"),
                  )
                  .child(
                    div()
                      .id("dt-blk-no")
                      .px(9)
                      .py(4)
                      .rounded(6)
                      .bg(p.dangerSoft)
                      .border_1()
                      .border_color(p.danger)
                      .text_size(11.2)
                      .text_color(p.danger)
                      .cursor_pointer()
                      .on_click((_e, cx) => quickApprove(collab, info.terminal, "拒绝 (n)", "n", null, cx))
                      .child("拒绝 (n)"),
                  )
                  .child(
                    div()
                      .id("dt-blk-esc")
                      .px(8)
                      .py(4)
                      .rounded(6)
                      .bg(p.surfaceRaised)
                      .border_1()
                      .border_color(p.border)
                      .text_size(11.2)
                      .text_color(p.inkMuted)
                      .cursor_pointer()
                      .hover((s) => s.bg(p.hover).text_color(p.ink))
                      .on_click((_e, cx) => quickApprove(collab, info.terminal, "中断 (Esc)", "", "escape", cx))
                      .child("Esc"),
                  ),
              )
              .child(
                h_flex()
                  .gap(7)
                  .items_center()
                  .child(
                    Input.new(view.replyInput)
                      .flex_1()
                      .h(32)
                      .px(9)
                      .rounded(8)
                      .bg(p.surfaceRaised)
                      .border_1()
                      .border_color(p.accent)
                      .text_size(12)
                      .text_color(p.ink),
                  )
                  .child(
                    div()
                      .id("dt-blk-send")
                      .h(32)
                      .px(11)
                      .flex()
                      .items_center()
                      .rounded(8)
                      .bg(p.primary)
                      .text_size(12)
                      .font_semibold()
                      .text_color(p.primaryFg)
                      .cursor_pointer()
                      .hover((s) => s.bg(p.primaryHover))
                      .on_click((_e, cx) => sendReply(view, card, collab, info.terminal, cx))
                      .child(`确认并唤醒 @${collab.name}`),
                  ),
              ),
          );
        })
        // Collaborators section
        .child(
          v_flex()
            .gap(8)
            .child(
              h_flex()
                .items_center()
                .justify_between()
                .child(div().text_size(12.5).font_semibold().text_color(p.ink).child(`协作者 (${card.collaborators.length})`))
                .child(
                  h_flex()
                    .id("dt-add-collab")
                    .h(24)
                    .px(8)
                    .gap(4)
                    .items_center()
                    .rounded(6)
                    .bg(p.surfaceWell)
                    .border_1()
                    .border_color(p.border)
                    .text_size(11.5)
                    .text_color(p.accent)
                    .cursor_pointer()
                    .hover((s) => s.bg(p.accentSoft))
                    .on_click(() =>
                      openOverlay({
                        mod: "slate",
                        kind: "dialog",
                        width: 460,
                        height: 440,
                        props: { part: "collab-picker", cardId: card.id, autoRun: false },
                      }),
                    )
                    .child(icon("plus", 11.5, p.accent))
                    .child("选择协作者"),
                ),
            )
            .when(card.collaborators.length === 0, (el) =>
              el.child(
                div()
                  .p(10)
                  .rounded(8)
                  .bg(p.surfaceWell)
                  .text_size(12)
                  .text_color(p.inkMuted)
                  .child("暂未指定协作者。点击右上角「+ 选择协作者」指定已安装 Agent 或运行中的终端会话。"),
              ),
            )
            .children(
              summary.details.map(({ collab, info }) => {
                const stText =
                  info.status === "working"
                    ? "执行中"
                    : info.status === "blocked"
                      ? "待确认"
                      : info.status === "done"
                        ? "已完成"
                        : info.live
                          ? "空闲"
                          : "未启动";
                const stColor =
                  info.status === "working"
                    ? p.doing
                    : info.status === "blocked"
                      ? p.blocked
                      : info.status === "done"
                        ? p.done
                        : p.inkMuted;
                const dur = info.since ? formatDuration(now - info.since) : "";
                const expanded = view.expandedTerminal && view.expandedTerminal === info.terminal;

                return v_flex()
                  .id(`dt-col-row-${collab.id}`)
                  .rounded(9)
                  .bg(p.surface)
                  .border_1()
                  .border_color(p.border)
                  .p(9)
                  .gap(7)
                  .child(
                    h_flex()
                      .gap(8)
                      .items_center()
                      .child(statusDot(stColor, 7))
                      .child(agentGraphic(collab, 15, p.ink))
                      .child(div().text_size(12.8).font_semibold().text_color(p.ink).child(collab.name))
                      .child(div().text_size(11.5).text_color(stColor).child(stText))
                      .child(div().flex_1())
                      .when(Boolean(dur), (r) => r.child(div().text_size(11).text_color(p.inkMuted).child(dur)))
                      // Start button if not live
                      .when(!info.live, (r) =>
                        r.child(
                          h_flex()
                            .id(`dt-col-run-${collab.id}`)
                            .h(22)
                            .px(8)
                            .gap(4)
                            .items_center()
                            .rounded(6)
                            .bg(p.doingSoft)
                            .border_1()
                            .border_color(p.doing)
                            .text_size(11)
                            .font_medium()
                            .text_color(p.doing)
                            .cursor_pointer()
                            .on_click((_e, cx) => dispatchCardToCollaborator(card, collab, cx))
                            .child(icon("play", 9.5, p.doing))
                            .child("执行"),
                        ),
                      )
                      // Live terminal controls
                      .when(info.live && Boolean(info.terminal), (r) =>
                        r
                          .child(
                            div()
                              .id(`dt-col-peek-${collab.id}`)
                              .h(22)
                              .px(7)
                              .flex()
                              .items_center()
                              .rounded(6)
                              .bg(p.surfaceWell)
                              .border_1()
                              .border_color(p.border)
                              .text_size(11)
                              .text_color(p.inkSecondary)
                              .cursor_pointer()
                              .hover((s) => s.bg(p.hover).text_color(p.ink))
                              .on_click((_e, cx) => {
                                if (expanded) {
                                  view.expandedTerminal = null;
                                } else {
                                  view.expandedTerminal = info.terminal;
                                  fetchSnippet(view, info.terminal, cx);
                                }
                                cx.notify();
                              })
                              .child(expanded ? "收起" : "输出"),
                          )
                          .child(
                            div()
                              .id(`dt-col-win-${collab.id}`)
                              .h(22)
                              .px(7)
                              .flex()
                              .items_center()
                              .rounded(6)
                              .bg(p.surfaceWell)
                              .border_1()
                              .border_color(p.border)
                              .text_size(11)
                              .text_color(p.inkSecondary)
                              .cursor_pointer()
                              .hover((s) => s.bg(p.hover).text_color(p.ink))
                              .on_click(() => openTerminalWindow(info.terminal, `${card.title} · ${collab.name}`))
                              .child("浮窗"),
                          )
                          .child(
                            div()
                              .id(`dt-col-jump-${collab.id}`)
                              .h(22)
                              .px(7)
                              .flex()
                              .items_center()
                              .rounded(6)
                              .bg(p.accentSoft)
                              .text_size(11)
                              .font_medium()
                              .text_color(p.accent)
                              .cursor_pointer()
                              .on_click(() => jumpToTerminal(info.terminal, info.pane))
                              .child("终端 >"),
                          )
                          .child(
                            div()
                              .id(`dt-col-park-${collab.id}`)
                              .h(22)
                              .px(6)
                              .flex()
                              .items_center()
                              .rounded(6)
                              .text_size(10.8)
                              .text_color(p.inkMuted)
                              .cursor_pointer()
                              .hover((s) => s.bg(p.hover).text_color(p.ink))
                              .tooltip("关闭其分屏但保持后台运行")
                              .on_click((_e, cx) => {
                                parkCollaboratorTerminal(card, collab);
                                cx.notify();
                              })
                              .child("后台"),
                          )
                          .child(
                            div()
                              .id(`dt-col-stop-${collab.id}`)
                              .h(22)
                              .px(6)
                              .flex()
                              .items_center()
                              .rounded(6)
                              .text_size(10.8)
                              .text_color(p.danger)
                              .cursor_pointer()
                              .hover((s) => s.bg(p.dangerSoft))
                              .tooltip("终止该协作者终端进程")
                              .on_click((_e, cx) => {
                                stopCollaboratorTerminal(card, collab);
                                cx.notify();
                              })
                              .child("停止"),
                          ),
                      )
                      .child(
                        div()
                          .id(`dt-col-rm-${collab.id}`)
                          .size(20)
                          .flex()
                          .items_center()
                          .justify_center()
                          .rounded(5)
                          .text_color(p.inkMuted)
                          .cursor_pointer()
                          .hover((s) => s.bg(p.dangerSoft).text_color(p.danger))
                          .on_click((_e, cx) => {
                            removeCollaborator(card.id, collab.id);
                            cx.notify();
                          })
                          .child(icon("x", 11)),
                      ),
                  )
                  // Expanded live terminal output & quick reply bar
                  .when(expanded, (el) =>
                    el
                      .child(
                        div()
                          .id(`dt-col-out-${collab.id}`)
                          .p(8)
                          .rounded(7)
                          .bg(p.surfaceWell)
                          .text_size(11)
                          .text_color(p.inkSecondary)
                          .max_h(130)
                          .overflow_y_scrollbar()
                          .child(view.snippetByTerminal[info.terminal] ?? "加载终端输出中..."),
                      )
                      .child(
                        h_flex()
                          .gap(6)
                          .child(
                            Input.new(view.replyInput)
                              .flex_1()
                              .h(28)
                              .px(8)
                              .rounded(7)
                              .bg(p.surfaceWell)
                              .border_1()
                              .border_color(p.border)
                              .text_size(11.5)
                              .text_color(p.ink),
                          )
                          .child(
                            div()
                              .id(`dt-col-send-${collab.id}`)
                              .h(28)
                              .px(9)
                              .flex()
                              .items_center()
                              .rounded(7)
                              .bg(p.accent)
                              .text_size(11.5)
                              .font_medium()
                              .text_color("#ffffff")
                              .cursor_pointer()
                              .on_click((_e, cx) => sendReply(view, card, collab, info.terminal, cx))
                              .child("发送"),
                          ),
                      ),
                  );
              }),
            ),
        )
        // Markdown task document
        .child(
          v_flex()
            .gap(8)
            .child(
              h_flex()
                .items_center()
                .justify_between()
                .child(div().text_size(12.5).font_semibold().text_color(p.ink).child("任务文档"))
                .child(
                  view.editingBody
                    ? h_flex()
                        .gap(6)
                        .child(
                          div()
                            .id("dt-body-cancel")
                            .px(8)
                            .py(3)
                            .rounded(6)
                            .text_size(11.5)
                            .text_color(p.inkMuted)
                            .cursor_pointer()
                            .on_click((_e, cx) => {
                              view.editingBody = false;
                              cx.notify();
                            })
                            .child("取消"),
                        )
                        .child(
                          div()
                            .id("dt-body-save")
                            .px(9)
                            .py(3)
                            .rounded(6)
                            .bg(p.primary)
                            .text_size(11.5)
                            .font_medium()
                            .text_color(p.primaryFg)
                            .cursor_pointer()
                            .on_click((_e, cx) => saveBody(view, cx))
                            .child("保存"),
                        )
                    : h_flex()
                        .id("dt-body-edit")
                        .gap(4)
                        .px(7)
                        .py(3)
                        .items_center()
                        .rounded(6)
                        .text_size(11.5)
                        .text_color(p.inkMuted)
                        .cursor_pointer()
                        .hover((s) => s.bg(p.hover).text_color(p.ink))
                        .on_click((_e, cx) => {
                          view.bodyInput.set_value(card.body ?? "");
                          view.editingBody = true;
                          view.bodyInput.focus();
                          cx.notify();
                        })
                        .child(icon("edit", 12))
                        .child("编辑"),
                ),
            )
            .child(
              view.editingBody
                ? Textarea.new(view.bodyInput)
                    .h(140)
                    .p(10)
                    .rounded(9)
                    .bg(p.surfaceWell)
                    .border_1()
                    .border_color(p.accent)
                    .text_size(12.5)
                    .text_color(p.ink)
                : div()
                    .p(11)
                    .rounded(9)
                    .bg(p.surface)
                    .border_1()
                    .border_color(p.border)
                    .text_size(12.5)
                    .text_color(card.body ? p.inkSecondary : p.inkMuted)
                    .child(
                      card.body
                        ? TextView.markdown(`dt-md-${card.id}`, card.body).selectable(true)
                        : "暂无任务说明，点击右上角「编辑」补充目标与验收标准。",
                    ),
            ),
        )
        // Attachments section (local reference files fed into prompt)
        .child(
          v_flex()
            .gap(6)
            .child(
              h_flex()
                .items_center()
                .justify_between()
                .child(div().text_size(12.2).font_semibold().text_color(p.ink).child(`参考附件 (${card.attachments.length})`))
                .child(
                  h_flex()
                    .id("dt-att-add")
                    .h(24)
                    .px(8)
                    .gap(4)
                    .items_center()
                    .rounded(6)
                    .bg(p.surfaceWell)
                    .border_1()
                    .border_color(p.border)
                    .text_size(11.2)
                    .text_color(p.inkSecondary)
                    .cursor_pointer()
                    .hover((s) => s.bg(p.hover).text_color(p.ink))
                    .on_click((_e, cx) => {
                      cx.spawn(async (cx) => {
                        try {
                          const picked = await pickFiles({ prompt: "选择任务参考文件", multiple: true });
                          if (picked?.length) addAttachments(card.id, picked);
                        } catch (err) {
                          notify({ title: "无法选择文件", body: String(err), level: "error" });
                        }
                        cx.notify();
                      });
                    })
                    .child(icon("plus", 11, p.inkSecondary))
                    .child("添加附件"),
                ),
            )
            .when(card.attachments.length > 0, (el) =>
              el.child(
                h_flex()
                  .flex_wrap()
                  .gap(6)
                  .children(
                    card.attachments.map((att) =>
                      h_flex()
                        .id(`dt-att-${att.id}`)
                        .h(24)
                        .px(8)
                        .gap(5)
                        .items_center()
                        .rounded(6)
                        .bg(p.surface)
                        .border_1()
                        .border_color(p.border)
                        .text_size(11.2)
                        .text_color(p.inkSecondary)
                        .tooltip(att.path)
                        .child(icon("folder", 11, p.inkMuted))
                        .child(div().max_w(160).truncate().child(att.name))
                        .child(
                          div()
                            .id(`dt-att-rm-${att.id}`)
                            .text_color(p.inkMuted)
                            .cursor_pointer()
                            .hover((s) => s.text_color(p.danger))
                            .on_click((_e, cx) => {
                              removeAttachment(card.id, att.id);
                              cx.notify();
                            })
                            .child(icon("x", 10)),
                        ),
                    ),
                  ),
              ),
            ),
        )
        // Checklist section with progress bar
        .child(
          v_flex()
            .gap(8)
            .child(
              h_flex()
                .items_center()
                .justify_between()
                .child(div().text_size(12.5).font_semibold().text_color(p.ink).child("任务清单"))
                .child(
                  h_flex()
                    .gap(8)
                    .items_center()
                    .child(div().text_size(11.5).text_color(p.inkMuted).child(`${doneChk}/${totalChk}`))
                    .child(
                      div()
                        .w(56)
                        .h(5)
                        .rounded(3)
                        .bg(p.surfaceWell)
                        .child(div().h_full().w(`${pct}%`).rounded(3).bg(p.done)),
                    ),
                ),
            )
            .children(
              card.checklist.map((item) =>
                h_flex()
                  .id(`dt-chk-${item.id}`)
                  .px(8)
                  .py(6)
                  .gap(8)
                  .items_center()
                  .rounded(7)
                  .bg(p.surface)
                  .border_1()
                  .border_color(p.border)
                  .child(
                    div()
                      .id(`dt-chk-box-${item.id}`)
                      .size(16)
                      .flex()
                      .items_center()
                      .justify_center()
                      .rounded(4)
                      .bg(item.done ? p.done : p.surfaceWell)
                      .border_1()
                      .border_color(item.done ? p.done : p.borderStrong)
                      .cursor_pointer()
                      .on_click((_e, cx) => {
                        toggleChecklist(card.id, item.id);
                        cx.notify();
                      })
                      .when(item.done, (el) => el.child(icon("check", 11, "#ffffff"))),
                  )
                  .child(
                    div()
                      .flex_1()
                      .text_size(12.2)
                      .text_color(item.done ? p.inkMuted : p.ink)
                      .when(item.done, (el) => el.line_through())
                      .child(item.text),
                  )
                  .when(Boolean(item.by), (el) => el.child(div().text_size(10.8).text_color(p.inkMuted).child(item.by)))
                  .child(
                    div()
                      .id(`dt-chk-rm-${item.id}`)
                      .text_color(p.inkMuted)
                      .cursor_pointer()
                      .hover((s) => s.text_color(p.danger))
                      .on_click((_e, cx) => {
                        removeChecklistItem(card.id, item.id);
                        cx.notify();
                      })
                      .child(icon("x", 11)),
                  ),
              ),
            )
            .child(
              Input.new(view.chkInput)
                .h(30)
                .px(9)
                .rounded(8)
                .bg(p.surfaceWell)
                .border_1()
                .border_color(p.border)
                .text_size(12)
                .text_color(p.ink),
            ),
        )
        // Activity / Comments timeline
        .child(
          v_flex()
            .gap(8)
            .child(div().text_size(12.5).font_semibold().text_color(p.ink).child(`协作记录 (${card.activity.length})`))
            .children(
              card.activity
                .slice(-8)
                .reverse()
                .map((act) =>
                  v_flex()
                    .p(8)
                    .gap(3)
                    .rounded(7)
                    .bg(p.surface)
                    .border_1()
                    .border_color(p.border)
                    .child(
                      h_flex()
                        .justify_between()
                        .text_size(11)
                        .text_color(p.inkMuted)
                        .child(div().font_semibold().text_color(p.inkSecondary).child(act.author))
                        .child(formatTime(act.at)),
                    )
                    .child(div().text_size(12).text_color(p.ink).child(act.text)),
                ),
            )
            .child(
              Input.new(view.noteInput)
                .h(32)
                .px(9)
                .rounded(8)
                .bg(p.surfaceWell)
                .border_1()
                .border_color(p.border)
                .text_size(12)
                .text_color(p.ink),
            ),
        ),
    );
}
