import { View, div } from "gpui-kit";
import { props, shared } from "herdr";
import { initTopbar, renderTopbar } from "./topbar.js";
import { initBoard, renderBoard } from "./board.js";
import { initDetail, renderDetail } from "./detail.js";
import { initAssistant, renderAssistant } from "./assistant.js";
import { initStatusbar, renderStatusbar } from "./statusbar.js";
import { renderTabs } from "./tabs.js";
import { initModal, renderModal } from "./modal.js";

const MODAL_PARTS = new Set([
  "new-task",
  "collab-picker",
  "space-picker",
  "filter-menu",
  "default-agent-picker",
  "term-window-bar",
]);

export default class SlateMod extends View {
  init(_props, cx) {
    const part = props()?.part ?? "board";
    this.part = part;
    if (part === "topbar") initTopbar(this, cx);
    else if (part === "board") initBoard(this, cx);
    else if (part === "detail") initDetail(this, cx);
    else if (part === "assistant") initAssistant(this, cx);
    else if (part === "statusbar") initStatusbar(this, cx);
    else if (MODAL_PARTS.has(part)) initModal(this, part, cx);
  }

  render(cx) {
    // Subscribe all slate copies to shared store & UI revisions
    shared("slate.rev");
    shared("slate.ui");
    shared("slate.themeOverride");
    shared("slate.knownAgents");

    const part = props()?.part ?? this.part ?? "board";
    if (part === "topbar") return renderTopbar(this, cx);
    if (part === "board") return renderBoard(this, cx);
    if (part === "detail") return renderDetail(this, cx);
    if (part === "assistant") return renderAssistant(this, cx);
    if (part === "statusbar") return renderStatusbar(this, cx);
    if (part === "tabs") return renderTabs(this, cx);
    if (MODAL_PARTS.has(part)) return renderModal(this, part, cx);
    return div();
  }
}
