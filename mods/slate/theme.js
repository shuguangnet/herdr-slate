import { theme, settings, layoutOptions, shared } from "herdr";

export const STATUSES = [
  { id: "todo", label: "待办", en: "Todo", dotKey: "todo" },
  { id: "doing", label: "进行中", en: "Doing", dotKey: "doing" },
  { id: "review", label: "待验收", en: "Review", dotKey: "review" },
  { id: "done", label: "已完成", en: "Done", dotKey: "done" },
];

export const PRIORITIES = [
  { id: "high", label: "高优先", short: "高", color: "#e5484d", bgLight: "#fde8e8", bgDark: "#451c20" },
  { id: "medium", label: "中优先", short: "中", color: "#3262d9", bgLight: "#e7efff", bgDark: "#1c2b4a" },
  { id: "low", label: "低优先", short: "低", color: "#6e7781", bgLight: "#efede7", bgDark: "#2d2c29" },
];

export const CARD_COLOR_ORDER = ["cream", "coral", "amber", "mint", "sky", "lavender"];

const CARD_COLORS_LIGHT = {
  cream: { label: "米白", bg: "#fbf9f3", top: "#efe9dc", border: "#ddd4c2", dot: "#c4b49a" },
  coral: { label: "柔粉", bg: "#fdf0ed", top: "#f9d5cc", border: "#ebbcb1", dot: "#eb836b" },
  amber: { label: "柠檬", bg: "#fdf4cf", top: "#f6e49b", border: "#e3c864", dot: "#e5b832" },
  mint: { label: "薄荷", bg: "#e6f7ef", top: "#bde9d4", border: "#9bd6ba", dot: "#36b37e" },
  sky: { label: "天蓝", bg: "#eaf2fe", top: "#c6defe", border: "#a5c6f5", dot: "#4c8bf5" },
  lavender: { label: "薰衣草", bg: "#f3ecfe", top: "#dfd0fc", border: "#c3adf2", dot: "#9370db" },
};

const CARD_COLORS_DARK = {
  cream: { label: "暖炭", bg: "#292825", top: "#35332f", border: "#44413a", dot: "#a89d8b" },
  coral: { label: "赤陶", bg: "#322422", top: "#4a2e2a", border: "#663f38", dot: "#f2846b" },
  amber: { label: "琥珀", bg: "#332d1e", top: "#4a3f24", border: "#6b5a2d", dot: "#f5c451" },
  mint: { label: "青黛", bg: "#1f2e27", top: "#274437", border: "#35614e", dot: "#3dd696" },
  sky: { label: "靛蓝", bg: "#202938", top: "#283954", border: "#39527a", dot: "#6da4ff" },
  lavender: { label: "暮紫", bg: "#2b2538", top: "#3b3052", border: "#554478", dot: "#b294ff" },
};

const LIGHT_PALETTE = {
  mode: "light",
  dark: false,
  bg: "#f2ede3",
  barBg: "#f6f2e8",
  laneBg: "#ebe5d9",
  laneBorder: "#ded7c8",
  laneDropBg: "#e3eaf9",
  laneDropBorder: "#3262d9",
  surface: "#fbf9f3",
  surfaceSubtle: "#f3eee3",
  surfaceRaised: "#ffffff",
  surfaceWell: "#e9e3d6",
  popover: "#fdfbf6",
  border: "#dcd4c4",
  borderStrong: "#c8beaa",
  hover: "#e9e2d4",
  selected: "#e2eaf9",
  ink: "#26231e",
  inkSecondary: "#575147",
  inkMuted: "#867e70",
  accent: "#3262d9",
  accentSoft: "#e7efff",
  accentBorder: "#b7ccfa",
  primary: "#e85a2a",
  primaryHover: "#d64d1f",
  primaryFg: "#ffffff",
  todo: "#3262d9",
  todoSoft: "#e4ecfc",
  doing: "#e85a2a",
  doingSoft: "#fcebe4",
  review: "#c88400",
  reviewSoft: "#fbf0d4",
  done: "#129b62",
  doneSoft: "#dff4ea",
  blocked: "#c97a00",
  blockedBg: "#fef3c7",
  blockedBorder: "#d99b1e",
  danger: "#d92d4f",
  dangerSoft: "#fde8ec",
  tapeBg: "#fffdf399",
  tapeBorder: "#cfc2a555",
  drawerBg: "#fbf8f1",
  cards: CARD_COLORS_LIGHT,
};

const DARK_PALETTE = {
  mode: "dark",
  dark: true,
  bg: "#1b1a18",
  barBg: "#22211e",
  laneBg: "#242320",
  laneBorder: "#33312c",
  laneDropBg: "#222d44",
  laneDropBorder: "#6894ff",
  surface: "#2a2825",
  surfaceSubtle: "#2f2d29",
  surfaceRaised: "#35332e",
  surfaceWell: "#1f1e1c",
  popover: "#2b2926",
  border: "#3b3832",
  borderStrong: "#4f4b43",
  hover: "#38352f",
  selected: "#283652",
  ink: "#f4efe7",
  inkSecondary: "#ccc5b9",
  inkMuted: "#958d80",
  accent: "#7aa5ff",
  accentSoft: "#21304f",
  accentBorder: "#39558c",
  primary: "#ff7242",
  primaryHover: "#ff885e",
  primaryFg: "#1b1310",
  todo: "#7aa5ff",
  todoSoft: "#223152",
  doing: "#ff7649",
  doingSoft: "#42271e",
  review: "#f5ba38",
  reviewSoft: "#3d3219",
  done: "#28c78a",
  doneSoft: "#1a382c",
  blocked: "#ffd166",
  blockedBg: "#423519",
  blockedBorder: "#b58524",
  danger: "#fb5678",
  dangerSoft: "#421e27",
  tapeBg: "#fff8e41c",
  tapeBorder: "#fff8e428",
  drawerBg: "#23221f",
  cards: CARD_COLORS_DARK,
};

function herdrPalette() {
  const t = theme();
  const isDark = Boolean(settings()?.dark);
  const baseCards = isDark ? CARD_COLORS_DARK : CARD_COLORS_LIGHT;
  return {
    mode: "herdr",
    dark: isDark,
    bg: t.canvas ?? t.background,
    barBg: t.chrome ?? t.surface,
    laneBg: t.chrome ?? t.surface,
    laneBorder: t.border,
    laneDropBg: t.selected ?? t.hover,
    laneDropBorder: t.accent,
    surface: t.surface ?? t.background,
    surfaceSubtle: t.raised ?? t.surface,
    surfaceRaised: t.raised ?? t.popover,
    surfaceWell: t.background,
    popover: t.popover ?? t.surface,
    border: t.border,
    borderStrong: t.input ?? t.border,
    hover: t.hover,
    selected: t.selected,
    ink: t.foreground,
    inkSecondary: t.muted ?? t.foreground,
    inkMuted: t.dim ?? t.muted,
    accent: t.accent,
    accentSoft: t.selected ?? t.hover,
    accentBorder: t.accent,
    primary: t.solid ?? t.accent,
    primaryHover: t.accent,
    primaryFg: t.solid_foreground ?? t.accent_foreground ?? "#ffffff",
    todo: t.ansi4 ?? t.accent,
    todoSoft: t.selected ?? t.hover,
    doing: t.working ?? t.ansi3 ?? t.accent,
    doingSoft: t.raised ?? t.hover,
    review: t.blocked ?? t.ansi3 ?? "#e5a00d",
    reviewSoft: t.raised ?? t.hover,
    done: t.done ?? t.ansi2 ?? "#28c78a",
    doneSoft: t.raised ?? t.hover,
    blocked: t.blocked ?? "#f5ba38",
    blockedBg: isDark ? "#3d3118" : "#fef3c7",
    blockedBorder: t.blocked ?? "#d99b1e",
    danger: t.ansi1 ?? "#e5484d",
    dangerSoft: isDark ? "#3d1e24" : "#fde8ec",
    tapeBg: isDark ? "#ffffff14" : "#ffffff88",
    tapeBorder: t.border,
    drawerBg: t.surface ?? t.chrome,
    cards: {
      ...baseCards,
      cream: {
        label: "默认",
        bg: t.surface ?? t.background,
        top: t.raised ?? t.chrome,
        border: t.border,
        dot: t.dim ?? t.muted,
      },
    },
  };
}

export function resolvePaletteMode() {
  const override = shared("slate.themeOverride");
  if (override === "light" || override === "dark" || override === "herdr") return override;
  const opt = layoutOptions()?.palette_mode;
  if (opt === "light" || opt === "dark" || opt === "herdr" || opt === "auto") return opt;
  return "light";
}

export function getPalette() {
  const mode = resolvePaletteMode();
  if (mode === "herdr") return herdrPalette();
  if (mode === "light") return LIGHT_PALETTE;
  if (mode === "dark") return DARK_PALETTE;
  return settings()?.dark ? DARK_PALETTE : LIGHT_PALETTE;
}

export function cardStyle(palette, colorKey) {
  return palette.cards[colorKey] ?? palette.cards.cream;
}

export function statusMeta(status) {
  return STATUSES.find((s) => s.id === status) ?? STATUSES[0];
}

export function priorityMeta(priority) {
  return PRIORITIES.find((p) => p.id === priority) ?? PRIORITIES[1];
}
