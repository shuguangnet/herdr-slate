import { div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, TextareaState, Textarea } from "gpui-base";
import { spaces, closeOverlay, props, run, pickFiles, checking } from "herdr";
import { CARD_COLOR_ORDER, PRIORITIES, getPalette, cardStyle } from "./theme.js";
import {
  ALL_SPACES,
  ensureStoreLoaded,
  getUiState,
  setUiState,
  resolveCurrentSpace,
  getAllCards,
  getCardById,
  getAllTags,
  createCard,
  addCollaborator,
  getDefaultAgentKey,
  setDefaultAgentKey,
  openCardDetail,
  suppressAutoTerminalSwitch,
} from "./store.js";
import {
  buildRuntimeIndex,
  getCachedKnownAgents,
  refreshKnownAgents,
  getDefaultAgentSpec,
  dispatchCardToCollaborator,
  jumpToTerminal,
} from "./agents.js";
import { icon, agentGraphic, statusDot } from "./ui.js";

export function initModal(view, part, cx) {
  ensureStoreLoaded(cx);
  view.handle = cx.focus_handle();
  view.handle.focus();
  const { space } = resolveCurrentSpace();
  if (!checking()) refreshKnownAgents(space?.machine ?? null, cx);

  if (part === "new-task") {
    view.titleInput = InputState.new({ placeholder: "例如：核对自动化测试结果" });
    view.bodyInput = TextareaState.new({ placeholder: "任务目标、背景、验收标准（支持 Markdown）...", rows: 4 });
    view.tagsInput = InputState.new({ placeholder: "标签，用逗号分隔，例如：设计, 性能" });
    view.chkInput = InputState.new({ placeholder: "添加初始清单项，按回车加入..." });

    view.titleInput.on("change", (_e, cx) => cx.notify());
    view.bodyInput.on("change", (_e, cx) => cx.notify());
    view.tagsInput.on("change", (_e, cx) => cx.notify());
    view.chkInput.on("submit", (_e, cx) => {
      const txt = view.chkInput.value().trim();
      if (!txt) return;
      view.draftChecklist.push(txt);
      view.chkInput.set_value("");
      cx.notify();
    });

    view.draftColor = "coral";
    view.draftPriority = "medium";
    view.draftChecklist = [];
    view.draftAttachments = [];
    const def = getDefaultAgentSpec(space);
    view.selectedCollabs = def
      ? [{ mode: "agent", programKey: def.key, name: def.name, icon: def.icon, tint: def.tint, argv: def.run }]
      : [];
    view.titleInput.focus();
  }
}

function renderNewTaskModal(view, p, cx) {
  const { space } = resolveCurrentSpace();
  const known = getCachedKnownAgents(space?.machine);
  const installed = known.filter((a) => a.installed);
  const rt = buildRuntimeIndex();
  const liveSessions = rt.allAgents.filter((a) => !space || a.space === space.id);

  const isSelected = (spec) =>
    view.selectedCollabs.some((c) =>
      spec.mode === "session" ? c.terminal === spec.terminal : c.mode === "agent" && c.programKey === spec.programKey,
    );

  const toggleCollab = (spec, cx) => {
    if (isSelected(spec)) {
      view.selectedCollabs = view.selectedCollabs.filter((c) =>
        spec.mode === "session" ? c.terminal !== spec.terminal : !(c.mode === "agent" && c.programKey === spec.programKey),
      );
    } else {
      view.selectedCollabs = [...view.selectedCollabs, spec];
    }
    cx.notify();
  };

  const submit = (autoExecute, cx) => {
    const title = view.titleInput.value().trim();
    if (!title) return;
    const tags = view.tagsInput
      .value()
      .split(/[,，\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const checklist = view.draftChecklist.map((text, idx) => ({
      id: `chk_${Date.now().toString(36)}_${idx}`,
      text,
      done: false,
    }));

    const card = createCard({
      spaceId: space?.id ?? "",
      title,
      body: view.bodyInput.value().trim(),
      status: "todo",
      priority: view.draftPriority,
      color: view.draftColor,
      tags,
      checklist,
      attachments: view.draftAttachments.map((path, idx) => ({
        id: `att_${Date.now().toString(36)}_${idx}`,
        path,
        name: path.split(/[\\/]/).pop() || path,
      })),
      collaborators: autoExecute ? [] : view.selectedCollabs,
    });

    closeOverlay(props().overlay);
    if (autoExecute) {
      const targets = view.selectedCollabs.length
        ? view.selectedCollabs
        : getDefaultAgentSpec(space)
          ? [
              {
                mode: "agent",
                programKey: getDefaultAgentSpec(space).key,
                name: getDefaultAgentSpec(space).name,
                icon: getDefaultAgentSpec(space).icon,
                tint: getDefaultAgentSpec(space).tint,
                argv: getDefaultAgentSpec(space).run,
              },
            ]
          : [];
      for (const target of targets) {
        dispatchCardToCollaborator(card, target, cx);
      }
    }
    openCardDetail(card.id);
  };

  const label = (text) => div().text_size(11.5).font_semibold().text_color(p.inkMuted).child(text);

  return v_flex()
    .id("modal-new-task")
    .size_full()
    .bg(p.popover)
    .text_color(p.ink)
    .p(18)
    .gap(12)
    .track_focus(view.handle)
    .on_key_down((e, cx) => {
      if (e.key === "escape") {
        closeOverlay(props().overlay);
        cx.stop_propagation();
      }
    })
    // Header
    .child(
      h_flex()
        .items_center()
        .justify_between()
        .child(
          h_flex()
            .gap(8)
            .items_center()
            .child(div().text_size(15.5).font_bold().child("新建任务卡片"))
            .when(Boolean(space?.name), (el) =>
              el.child(
                div()
                  .px(7)
                  .py(2)
                  .rounded(6)
                  .bg(p.surfaceWell)
                  .text_size(11)
                  .text_color(p.inkMuted)
                  .child(space.name),
              ),
            ),
        )
        .child(
          div()
            .id("nt-close")
            .size(26)
            .flex()
            .items_center()
            .justify_center()
            .rounded(6)
            .text_color(p.inkMuted)
            .cursor_pointer()
            .hover((s) => s.bg(p.hover).text_color(p.ink))
            .on_click(() => closeOverlay(props().overlay))
            .child(icon("x", 15)),
        ),
    )
    // Scrollable form body
    .child(
      v_flex()
        .id("nt-body")
        .flex_1()
        .min_h(0)
        .overflow_y_scrollbar()
        .gap(12)
        .pr(4)
        // Title
        .child(
          v_flex()
            .gap(5)
            .child(label("任务标题"))
            .child(
              Input.new(view.titleInput)
                .h(36)
                .px(10)
                .rounded(8)
                .bg(p.surfaceWell)
                .border_1()
                .border_color(p.border)
                .text_size(13.5)
                .text_color(p.ink),
            ),
        )
        // Description
        .child(
          v_flex()
            .gap(5)
            .child(label("任务说明"))
            .child(
              Textarea.new(view.bodyInput)
                .h(84)
                .p(10)
                .rounded(8)
                .bg(p.surfaceWell)
                .border_1()
                .border_color(p.border)
                .text_size(12.5)
                .text_color(p.ink),
            ),
        )
        // Color & Priority row
        .child(
          h_flex()
            .gap(16)
            .items_center()
            .justify_between()
            .child(
              v_flex()
                .gap(5)
                .child(label("便签配色"))
                .child(
                  h_flex()
                    .gap(7)
                    .children(
                      CARD_COLOR_ORDER.map((ck) => {
                        const cs = cardStyle(p, ck);
                        const on = view.draftColor === ck;
                        return div()
                          .id(`nt-color-${ck}`)
                          .size(22)
                          .rounded(11)
                          .bg(cs.dot)
                          .border(on ? 2.5 : 1)
                          .border_color(on ? p.ink : cs.border)
                          .cursor_pointer()
                          .tooltip(cs.label)
                          .on_click((_e, cx) => {
                            view.draftColor = ck;
                            cx.notify();
                          });
                      }),
                    ),
                ),
            )
            .child(
              v_flex()
                .gap(5)
                .child(label("优先级"))
                .child(
                  h_flex()
                    .gap(6)
                    .children(
                      PRIORITIES.map((pri) => {
                        const on = view.draftPriority === pri.id;
                        return div()
                          .id(`nt-pri-${pri.id}`)
                          .px(9)
                          .py(4)
                          .rounded(7)
                          .bg(on ? p.accentSoft : p.surfaceWell)
                          .border_1()
                          .border_color(on ? p.accentBorder : p.border)
                          .text_size(11.8)
                          .font_medium()
                          .text_color(on ? p.accent : p.inkSecondary)
                          .cursor_pointer()
                          .on_click((_e, cx) => {
                            view.draftPriority = pri.id;
                            cx.notify();
                          })
                          .child(pri.label);
                      }),
                    ),
                ),
            ),
        )
        // Collaborator picker section
        .child(
          v_flex()
            .gap(6)
            .child(label("选择协作者（可多选，支持新建 Agent Tab 或指派在线会话）"))
            .child(
              h_flex()
                .flex_wrap()
                .gap(6)
                .children(
                  installed.map((ag) => {
                    const spec = {
                      mode: "agent",
                      programKey: ag.key,
                      name: ag.name,
                      icon: ag.icon,
                      tint: ag.tint,
                      argv: ag.run,
                    };
                    const on = isSelected(spec);
                    return h_flex()
                      .id(`nt-ag-${ag.key}`)
                      .h(28)
                      .px(9)
                      .gap(6)
                      .items_center()
                      .rounded(7)
                      .bg(on ? p.accentSoft : p.surfaceWell)
                      .border_1()
                      .border_color(on ? p.accent : p.border)
                      .text_size(12)
                      .text_color(on ? p.accent : p.ink)
                      .cursor_pointer()
                      .on_click((_e, cx) => toggleCollab(spec, cx))
                      .child(agentGraphic(ag, 13, on ? p.accent : p.ink))
                      .child(ag.name)
                      .when(on, (el) => el.child(icon("check", 12, p.accent)));
                  }),
                )
                .when(installed.length === 0, (el) =>
                  el.child(div().text_size(11.5).text_color(p.inkMuted).child("正在检测本机已安装 Agent...")),
                ),
            )
            .when(liveSessions.length > 0, (el) =>
              el.child(
                v_flex()
                  .gap(5)
                  .pt(2)
                  .child(div().text_size(11).text_color(p.inkMuted).child("或直接指派给当前在线会话："))
                  .child(
                    h_flex()
                      .flex_wrap()
                      .gap(6)
                      .children(
                        liveSessions.map((s) => {
                          const spec = {
                            mode: "session",
                            programKey: s.program?.key ?? s.app ?? "agent",
                            name: `${s.program?.name ?? s.app ?? "Agent"} · ${s.tab_name}`,
                            icon: s.program?.icon ?? null,
                            tint: Boolean(s.program?.tint),
                            terminal: s.address,
                            tabId: s.tab,
                            paneId: s.pane,
                          };
                          const on = isSelected(spec);
                          return h_flex()
                            .id(`nt-sess-${s.address}`)
                            .h(26)
                            .px(8)
                            .gap(5)
                            .items_center()
                            .rounded(7)
                            .bg(on ? p.doingSoft : p.surfaceWell)
                            .border_1()
                            .border_color(on ? p.doing : p.border)
                            .text_size(11.5)
                            .text_color(on ? p.doing : p.inkSecondary)
                            .cursor_pointer()
                            .on_click((_e, cx) => toggleCollab(spec, cx))
                            .child(statusDot(s.status === "working" ? p.doing : s.status === "blocked" ? p.blocked : p.done, 6))
                            .child(spec.name);
                        }),
                      ),
                  ),
              ),
            ),
        )
        // Tags & initial checklist
        .child(
          v_flex()
            .gap(5)
            .child(label("标签"))
            .child(
              Input.new(view.tagsInput)
                .h(32)
                .px(10)
                .rounded(8)
                .bg(p.surfaceWell)
                .border_1()
                .border_color(p.border)
                .text_size(12.2)
                .text_color(p.ink),
            ),
        )
        // Attachments picker
        .child(
          v_flex()
            .gap(5)
            .child(
              h_flex()
                .items_center()
                .justify_between()
                .child(label(`参考附件 (${view.draftAttachments.length})`))
                .child(
                  div()
                    .id("nt-pick-files")
                    .px(8)
                    .py(3)
                    .rounded(6)
                    .bg(p.surfaceWell)
                    .border_1()
                    .border_color(p.border)
                    .text_size(11.2)
                    .text_color(p.accent)
                    .cursor_pointer()
                    .on_click((_e, cx) => {
                      cx.spawn(async (cx) => {
                        try {
                          const picked = await pickFiles({ prompt: "选择任务参考文件", multiple: true });
                          if (picked?.length) {
                            const existing = new Set(view.draftAttachments);
                            for (const fp of picked) {
                              if (!existing.has(fp)) view.draftAttachments.push(fp);
                            }
                          }
                        } catch {}
                        cx.notify();
                      });
                    })
                    .child("+ 选择文件"),
                ),
            )
            .when(view.draftAttachments.length > 0, (el) =>
              el.child(
                h_flex()
                  .flex_wrap()
                  .gap(5)
                  .children(
                    view.draftAttachments.map((fp, idx) =>
                      h_flex()
                        .id(`nt-att-${idx}`)
                        .h(22)
                        .px(7)
                        .gap(5)
                        .items_center()
                        .rounded(6)
                        .bg(p.surfaceWell)
                        .border_1()
                        .border_color(p.border)
                        .text_size(11)
                        .text_color(p.inkSecondary)
                        .child(div().max_w(160).truncate().child(fp.split(/[\\/]/).pop() || fp))
                        .child(
                          div()
                            .id(`nt-att-rm-${idx}`)
                            .text_color(p.inkMuted)
                            .cursor_pointer()
                            .on_click((_e, cx) => {
                              view.draftAttachments.splice(idx, 1);
                              cx.notify();
                            })
                            .child(icon("x", 10)),
                        ),
                    ),
                  ),
              ),
            ),
        )
        .child(
          v_flex()
            .gap(5)
            .child(label(`初始清单 (${view.draftChecklist.length})`))
            .children(
              view.draftChecklist.map((txt, idx) =>
                h_flex()
                  .id(`nt-chk-${idx}`)
                  .px(8)
                  .py(4)
                  .gap(6)
                  .items_center()
                  .rounded(6)
                  .bg(p.surfaceWell)
                  .child(div().flex_1().text_size(12).child(`• ${txt}`))
                  .child(
                    div()
                      .id(`nt-chk-del-${idx}`)
                      .text_color(p.inkMuted)
                      .cursor_pointer()
                      .hover((s) => s.text_color(p.danger))
                      .on_click((_e, cx) => {
                        view.draftChecklist.splice(idx, 1);
                        cx.notify();
                      })
                      .child(icon("x", 12)),
                  ),
              ),
            )
            .child(
              Input.new(view.chkInput)
                .h(32)
                .px(10)
                .rounded(8)
                .bg(p.surfaceWell)
                .border_1()
                .border_color(p.border)
                .text_size(12.2)
                .text_color(p.ink),
            ),
        ),
    )
    // Footer buttons
    .child(
      h_flex()
        .pt(6)
        .gap(8)
        .justify_end()
        .border_t(1)
        .border_color(p.border)
        .child(
          div()
            .id("nt-cancel")
            .px(12)
            .py(7)
            .rounded(8)
            .bg(p.surfaceWell)
            .text_size(12.5)
            .text_color(p.inkSecondary)
            .cursor_pointer()
            .hover((s) => s.bg(p.hover))
            .on_click(() => closeOverlay(props().overlay))
            .child("取消"),
        )
        .child(
          div()
            .id("nt-save-todo")
            .px(13)
            .py(7)
            .rounded(8)
            .bg(p.surfaceRaised)
            .border_1()
            .border_color(p.borderStrong)
            .text_size(12.5)
            .font_medium()
            .text_color(p.ink)
            .cursor_pointer()
            .hover((s) => s.bg(p.hover))
            .on_click((_e, cx) => submit(false, cx))
            .child("保存为待办"),
        )
        .child(
          h_flex()
            .id("nt-save-run")
            .px(14)
            .py(7)
            .gap(5)
            .items_center()
            .rounded(8)
            .bg(p.primary)
            .text_size(12.5)
            .font_semibold()
            .text_color(p.primaryFg)
            .cursor_pointer()
            .hover((s) => s.bg(p.primaryHover))
            .on_click((_e, cx) => submit(true, cx))
            .child(icon("play", 11, p.primaryFg))
            .child("创建并立即执行"),
        ),
    );
}

function renderCollabPickerModal(view, p, cx) {
  const cardId = props()?.cardId;
  const autoRun = Boolean(props()?.autoRun);
  const card = getCardById(cardId);
  const { space } = resolveCurrentSpace();
  const targetSpace = spaces().find((s) => s.id === card?.spaceId) ?? space;
  const known = getCachedKnownAgents(targetSpace?.machine);
  const installed = known.filter((a) => a.installed);
  const rt = buildRuntimeIndex();
  const liveSessions = rt.allAgents.filter((a) => !targetSpace || a.space === targetSpace.id);

  const pick = (spec, shouldRun, cx) => {
    if (!card) return;
    closeOverlay(props().overlay);
    if (shouldRun) {
      dispatchCardToCollaborator(card, spec, cx);
    } else {
      addCollaborator(card.id, spec);
    }
    cx.notify();
  };

  return v_flex()
    .id("modal-collab-picker")
    .size_full()
    .bg(p.popover)
    .text_color(p.ink)
    .p(16)
    .gap(12)
    .track_focus(view.handle)
    .on_key_down((e, cx) => {
      if (e.key === "escape") {
        closeOverlay(props().overlay);
        cx.stop_propagation();
      }
    })
    .child(
      h_flex()
        .items_center()
        .justify_between()
        .child(div().text_size(14.5).font_bold().child(autoRun ? "选择协作者并执行" : "添加 / 指派协作者"))
        .child(
          div()
            .id("cp-close")
            .size(24)
            .flex()
            .items_center()
            .justify_center()
            .rounded(6)
            .text_color(p.inkMuted)
            .cursor_pointer()
            .hover((s) => s.bg(p.hover))
            .on_click(() => closeOverlay(props().overlay))
            .child(icon("x", 14)),
        ),
    )
    .child(
      v_flex()
        .id("cp-scroll")
        .flex_1()
        .min_h(0)
        .overflow_y_scrollbar()
        .gap(10)
        .child(div().text_size(11.2).font_semibold().text_color(p.inkMuted).child("启动新 Agent 会话（本机 / 目标机器已安装）"))
        .children(
          installed.map((ag) => {
            const spec = {
              mode: "agent",
              programKey: ag.key,
              name: ag.name,
              icon: ag.icon,
              tint: ag.tint,
              argv: ag.run,
            };
            return h_flex()
              .id(`cp-ag-${ag.key}`)
              .px(10)
              .py(8)
              .gap(10)
              .items_center()
              .rounded(8)
              .bg(p.surfaceWell)
              .border_1()
              .border_color(p.border)
              .child(agentGraphic(ag, 16, p.ink))
              .child(div().flex_1().text_size(13).font_medium().child(ag.name))
              .child(
                div()
                  .id(`cp-ag-add-${ag.key}`)
                  .px(8)
                  .py(4)
                  .rounded(6)
                  .bg(p.surfaceRaised)
                  .border_1()
                  .border_color(p.border)
                  .text_size(11.5)
                  .text_color(p.inkSecondary)
                  .cursor_pointer()
                  .hover((s) => s.bg(p.hover).text_color(p.ink))
                  .on_click((_e, cx) => pick(spec, false, cx))
                  .child("仅添加"),
              )
              .child(
                h_flex()
                  .id(`cp-ag-run-${ag.key}`)
                  .px(9)
                  .py(4)
                  .gap(4)
                  .items_center()
                  .rounded(6)
                  .bg(p.primary)
                  .text_size(11.5)
                  .font_semibold()
                  .text_color(p.primaryFg)
                  .cursor_pointer()
                  .hover((s) => s.bg(p.primaryHover))
                  .on_click((_e, cx) => pick(spec, true, cx))
                  .child(icon("play", 10, p.primaryFg))
                  .child("立即执行"),
              );
          }),
        )
        .when(liveSessions.length > 0, (el) =>
          el
            .child(div().pt(6).text_size(11.2).font_semibold().text_color(p.inkMuted).child("指派给当前正在运行的 Agent 会话"))
            .children(
              liveSessions.map((s) => {
                const spec = {
                  mode: "session",
                  programKey: s.program?.key ?? s.app ?? "agent",
                  name: s.program?.name ?? s.app ?? "Agent",
                  icon: s.program?.icon ?? null,
                  tint: Boolean(s.program?.tint),
                  terminal: s.address,
                  tabId: s.tab,
                  paneId: s.pane,
                };
                return h_flex()
                  .id(`cp-sess-${s.address}`)
                  .px(10)
                  .py(8)
                  .gap(9)
                  .items_center()
                  .rounded(8)
                  .bg(p.surfaceWell)
                  .border_1()
                  .border_color(p.border)
                  .child(statusDot(s.status === "working" ? p.doing : s.status === "blocked" ? p.blocked : p.done, 8))
                  .child(
                    v_flex()
                      .flex_1()
                      .min_w(0)
                      .child(div().text_size(12.5).font_medium().truncate().child(`${spec.name} · ${s.tab_name}`))
                      .child(div().text_size(11).text_color(p.inkMuted).truncate().child(`${s.address} · ${s.status}`)),
                  )
                  .child(
                    div()
                      .id(`cp-sess-bind-${s.address}`)
                      .px(8)
                      .py(4)
                      .rounded(6)
                      .bg(p.surfaceRaised)
                      .border_1()
                      .border_color(p.border)
                      .text_size(11.2)
                      .cursor_pointer()
                      .hover((s) => s.bg(p.hover))
                      .on_click((_e, cx) => pick(spec, false, cx))
                      .child("仅关联"),
                  )
                  .child(
                    div()
                      .id(`cp-sess-send-${s.address}`)
                      .px(9)
                      .py(4)
                      .rounded(6)
                      .bg(p.accentSoft)
                      .border_1()
                      .border_color(p.accentBorder)
                      .text_size(11.2)
                      .font_semibold()
                      .text_color(p.accent)
                      .cursor_pointer()
                      .on_click((_e, cx) => pick(spec, true, cx))
                      .child("派发任务"),
                  );
              }),
            ),
        ),
    );
}

function renderSpacePickerPopup(p) {
  const ui = getUiState();
  const all = spaces();
  const cards = getAllCards();
  const countOf = (sid) => cards.filter((c) => !sid || c.spaceId === sid).length;

  const row = (id, title, sub, active, count, onClick) =>
    h_flex()
      .id(id)
      .h(34)
      .px(10)
      .gap(8)
      .items_center()
      .rounded(7)
      .bg(active ? p.selected : "#00000000")
      .text_color(p.ink)
      .cursor_pointer()
      .hover((s) => s.bg(p.hover))
      .on_click(() => {
        closeOverlay(props().overlay);
        onClick();
      })
      .child(div().flex_1().min_w(0).truncate().text_size(12.8).font_medium().child(title))
      .when(Boolean(sub), (el) => el.child(div().text_size(10.5).text_color(p.inkMuted).child(sub)))
      .child(div().text_size(11).text_color(p.inkMuted).child(String(count)))
      .when(active, (el) => el.child(icon("check", 13, p.accent)));

  return v_flex()
    .id("popup-spaces")
    .size_full()
    .bg(p.popover)
    .p(6)
    .gap(3)
    .child(div().px(8).py(4).text_size(11).font_semibold().text_color(p.inkMuted).child("切换看板工作空间"))
    .child(
      row("sp-all", "全部空间", "聚合", ui.spaceFilter === ALL_SPACES, cards.length, () =>
        setUiState({ spaceFilter: ALL_SPACES }),
      ),
    )
    .child(div().h(1).mx(6).my(3).bg(p.border))
    .child(
      v_flex()
        .id("sp-list")
        .flex_1()
        .min_h(0)
        .overflow_y_scrollbar()
        .gap(2)
        .children(
          all.map((s) => {
            const active = ui.spaceFilter !== ALL_SPACES && ((ui.spaceFilter ?? all.find((x) => x.active)?.id) === s.id);
            return row(`sp-${s.id}`, s.name, s.machine ?? "", active, countOf(s.id), () => {
              suppressAutoTerminalSwitch(700);
              setUiState({ spaceFilter: null });
              run("space.select", { id: s.id });
            });
          }),
        ),
    );
}

function renderFilterPopup(p) {
  const ui = getUiState();
  const tags = getAllTags();
  const cards = getAllCards();
  const collabNames = [...new Set(cards.flatMap((c) => c.collaborators.map((col) => col.name)))];

  const chip = (id, label, active, onClick) =>
    div()
      .id(id)
      .px(8)
      .py(4)
      .rounded(6)
      .bg(active ? p.accentSoft : p.surfaceWell)
      .border_1()
      .border_color(active ? p.accentBorder : p.border)
      .text_size(11.8)
      .text_color(active ? p.accent : p.inkSecondary)
      .cursor_pointer()
      .on_click(onClick)
      .child(label);

  return v_flex()
    .id("popup-filter")
    .size_full()
    .bg(p.popover)
    .text_color(p.ink)
    .p(14)
    .gap(12)
    .child(
      h_flex()
        .items_center()
        .justify_between()
        .child(div().text_size(13.5).font_bold().child("筛选看板任务"))
        .child(
          div()
            .id("flt-reset")
            .text_size(11.5)
            .text_color(p.accent)
            .cursor_pointer()
            .on_click(() =>
              setUiState({
                filterTag: null,
                filterCollaborator: null,
                filterPriority: null,
                blockedOnly: false,
                showArchived: false,
              }),
            )
            .child("清空筛选"),
        ),
    )
    .child(
      v_flex()
        .id("flt-body")
        .flex_1()
        .min_h(0)
        .overflow_y_scrollbar()
        .gap(12)
        // Blocked only toggle
        .child(
          h_flex()
            .id("flt-blocked")
            .px(10)
            .py(7)
            .rounded(8)
            .bg(ui.blockedOnly ? p.blockedBg : p.surfaceWell)
            .border_1()
            .border_color(ui.blockedOnly ? p.blockedBorder : p.border)
            .items_center()
            .justify_between()
            .cursor_pointer()
            .on_click(() => setUiState({ blockedOnly: !ui.blockedOnly }))
            .child(div().text_size(12.2).text_color(ui.blockedOnly ? p.blocked : p.ink).child("仅显示「待确认」任务"))
            .when(ui.blockedOnly, (el) => el.child(icon("check", 13, p.blocked))),
        )
        // Archived toggle
        .child(
          h_flex()
            .id("flt-archived")
            .px(10)
            .py(7)
            .rounded(8)
            .bg(ui.showArchived ? p.accentSoft : p.surfaceWell)
            .border_1()
            .border_color(ui.showArchived ? p.accentBorder : p.border)
            .items_center()
            .justify_between()
            .cursor_pointer()
            .on_click(() => setUiState({ showArchived: !ui.showArchived }))
            .child(div().text_size(12.2).text_color(ui.showArchived ? p.accent : p.ink).child("显示已归档任务"))
            .when(ui.showArchived, (el) => el.child(icon("check", 13, p.accent))),
        )
        // Priority
        .child(
          v_flex()
            .gap(6)
            .child(div().text_size(11.2).font_semibold().text_color(p.inkMuted).child("优先级"))
            .child(
              h_flex()
                .gap(6)
                .children(
                  PRIORITIES.map((pri) =>
                    chip(`flt-pri-${pri.id}`, pri.label, ui.filterPriority === pri.id, () =>
                      setUiState({ filterPriority: ui.filterPriority === pri.id ? null : pri.id }),
                    ),
                  ),
                ),
            ),
        )
        // Collaborators
        .when(collabNames.length > 0, (el) =>
          el.child(
            v_flex()
              .gap(6)
              .child(div().text_size(11.2).font_semibold().text_color(p.inkMuted).child("协作者"))
              .child(
                h_flex()
                  .flex_wrap()
                  .gap(6)
                  .children(
                    collabNames.map((name) =>
                      chip(`flt-col-${name}`, name, ui.filterCollaborator === name, () =>
                        setUiState({ filterCollaborator: ui.filterCollaborator === name ? null : name }),
                      ),
                    ),
                  ),
              ),
          ),
        )
        // Tags
        .when(tags.length > 0, (el) =>
          el.child(
            v_flex()
              .gap(6)
              .child(div().text_size(11.2).font_semibold().text_color(p.inkMuted).child("标签"))
              .child(
                h_flex()
                  .flex_wrap()
                  .gap(6)
                  .children(
                    tags.map((tag) =>
                      chip(`flt-tag-${tag}`, tag, ui.filterTag === tag, () =>
                        setUiState({ filterTag: ui.filterTag === tag ? null : tag }),
                      ),
                    ),
                  ),
              ),
          ),
        ),
    );
}

function renderDefaultAgentPopup(p) {
  const { space } = resolveCurrentSpace();
  const known = getCachedKnownAgents(space?.machine);
  const currentKey = getDefaultAgentKey(space?.id) ?? getDefaultAgentSpec(space)?.key;

  return v_flex()
    .id("popup-default-agent")
    .size_full()
    .bg(p.popover)
    .text_color(p.ink)
    .p(6)
    .gap(3)
    .child(div().px(8).py(5).text_size(11.2).font_semibold().text_color(p.inkMuted).child("选择当前空间默认协作者"))
    .child(
      v_flex()
        .id("da-list")
        .flex_1()
        .min_h(0)
        .overflow_y_scrollbar()
        .gap(2)
        .children(
          known.map((ag) => {
            const on = ag.key === currentKey;
            return h_flex()
              .id(`da-${ag.key}`)
              .h(32)
              .px(9)
              .gap(8)
              .items_center()
              .rounded(7)
              .bg(on ? p.selected : "#00000000")
              .text_color(ag.installed ? p.ink : p.inkMuted)
              .when(ag.installed, (el) =>
                el
                  .cursor_pointer()
                  .hover((s) => s.bg(p.hover))
                  .on_click(() => {
                    setDefaultAgentKey(space?.id, ag.key);
                    closeOverlay(props().overlay);
                  }),
              )
              .child(agentGraphic(ag, 14, ag.installed ? p.ink : p.inkMuted))
              .child(div().flex_1().text_size(12.5).child(ag.name))
              .when(!ag.installed, (el) => el.child(div().text_size(10.5).text_color(p.inkMuted).child("未安装")))
              .when(on && ag.installed, (el) => el.child(icon("check", 13, p.accent)));
          }),
        ),
    );
}

function renderTermWindowBar(p) {
  const { terminal, title, overlay } = props() ?? {};
  return h_flex()
    .id("term-win-bar")
    .size_full()
    .bg(p.barBg)
    .border_b(1)
    .border_color(p.border)
    .px(12)
    .gap(8)
    .items_center()
    .child(icon("terminal", 13.5, p.accent))
    .child(div().flex_1().truncate().text_size(12.5).font_semibold().text_color(p.ink).child(title || terminal || "终端"))
    .child(div().text_size(11).text_color(p.inkMuted).child(terminal || ""))
    .child(
      h_flex()
        .id("tw-jump")
        .h(22)
        .px(8)
        .gap(4)
        .items_center()
        .rounded(6)
        .bg(p.surfaceRaised)
        .border_1()
        .border_color(p.border)
        .text_size(11.2)
        .text_color(p.ink)
        .cursor_pointer()
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click(() => {
          closeOverlay(overlay);
          jumpToTerminal(terminal, null);
        })
        .child(icon("external-link", 11, p.ink))
        .child("切到终端页"),
    )
    .child(
      div()
        .id("tw-close")
        .size(24)
        .flex()
        .items_center()
        .justify_center()
        .rounded(6)
        .text_color(p.inkMuted)
        .cursor_pointer()
        .hover((s) => s.bg(p.dangerSoft).text_color(p.danger))
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click(() => closeOverlay(overlay))
        .child(icon("x", 13)),
    );
}

export function renderModal(view, part, cx) {
  const p = getPalette();
  if (part === "new-task") return renderNewTaskModal(view, p, cx);
  if (part === "collab-picker") return renderCollabPickerModal(view, p, cx);
  if (part === "space-picker") return renderSpacePickerPopup(p);
  if (part === "filter-menu") return renderFilterPopup(p);
  if (part === "default-agent-picker") return renderDefaultAgentPopup(p);
  if (part === "term-window-bar") return renderTermWindowBar(p);
  return div();
}
