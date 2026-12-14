import { div, svg, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { home } from "herdr";

export const I = (name) => `mods/slate/icons/${name}.svg`;

export function icon(name, size, color) {
  const el = svg(I(name)).size(size).flex_none();
  return color ? el.text_color(color) : el;
}

const FULL_COLOR_ICONS = new Set([
  "icons/codex.svg",
  "icons/claude.svg",
  "icons/antigravity.svg",
  "icons/gemini.svg",
  "icons/cursor.svg",
]);

export function agentGraphic(item, size, color) {
  const iconPath = item?.icon;
  if (!iconPath) return icon("sparkles", size, color);
  const useTint = Boolean(item?.tint) && !FULL_COLOR_ICONS.has(iconPath);
  return useTint
    ? svg(iconPath).size(size).flex_none().text_color(color)
    : image(iconPath).w(size).h(size).flex_none();
}

export function shortenHome(path) {
  if (!path) return "~";
  const h = home().replace(/\\/g, "/");
  const p = path.replace(/\\/g, "/");
  return p.startsWith(h) ? `~${p.slice(h.length) || ""}` : path;
}

export function formatDuration(ms) {
  if (!ms || ms < 0) return "";
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h ${m % 60}m` : `${Math.floor(h / 24)}d`;
}

export function formatTime(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

export function statusDot(color, size = 8) {
  return div().size(size).flex_none().rounded(size / 2).bg(color);
}

export function pillButton(id, p, { iconName, label, active, primary, danger, onClick, tooltip }) {
  const bg = primary ? p.primary : danger ? p.dangerSoft : active ? p.accentSoft : p.surfaceRaised;
  const fg = primary ? p.primaryFg : danger ? p.danger : active ? p.accent : p.ink;
  const border = primary ? p.primary : danger ? p.danger : active ? p.accentBorder : p.border;

  const el = h_flex()
    .id(id)
    .h(30)
    .px(10)
    .gap(5)
    .flex_none()
    .items_center()
    .rounded(8)
    .bg(bg)
    .border_1()
    .border_color(border)
    .text_size(12.2)
    .font_medium()
    .text_color(fg)
    .cursor_pointer()
    .hover((s) => (primary ? s.bg(p.primaryHover) : s.bg(p.hover)))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click(onClick);

  if (tooltip) el.tooltip(tooltip);
  if (iconName) el.child(icon(iconName, 13, fg));
  if (label) el.child(div().whitespace_nowrap().child(label));
  return el;
}

export function collabBadge(id, p, collab, runtime, onClick) {
  const working = runtime?.status === "working";
  const blocked = runtime?.status === "blocked";
  const bg = working ? p.doing : blocked ? p.blockedBg : p.surfaceRaised;
  const fg = working ? "#ffffff" : blocked ? p.blocked : p.ink;
  const border = working ? p.doing : blocked ? p.blockedBorder : p.border;

  const el = h_flex()
    .id(id)
    .h(22)
    .px(7)
    .gap(5)
    .flex_none()
    .items_center()
    .rounded(6)
    .bg(bg)
    .border_1()
    .border_color(border)
    .text_size(11.2)
    .font_medium()
    .text_color(fg)
    .when(Boolean(onClick), (e) =>
      e
        .cursor_pointer()
        .on_mouse_down("left", (_ev, cx) => cx.stop_propagation())
        .on_click(onClick),
    );

  if (working) {
    el.child(div().size(6).rounded(3).bg("#ffffff").loop("opacity", { from: 0.35, to: 1, period: 1000 }));
  } else {
    el.child(agentGraphic(collab, 12, fg));
  }
  el.child(div().whitespace_nowrap().child(collab.name));
  return el;
}
