import * as fs from "fs/promises";
import { appHome, checking, spaces, shared, setShared, run, readTextFile, layout } from "herdr";

export const ALL_SPACES = "__all__";
const DATA_DIR = () => `${appHome()}/data/slate-board`;
const DATA_FILE = () => `${DATA_DIR()}/tasks.json`;

const DEFAULT_UI = {
  spaceFilter: null, // null = active Herdr space, ALL_SPACES = all spaces, else spaceId
  view: "board", // "board" | "terminal"
  drawer: "none", // "none" | "detail" | "assistant"
  selectedCardId: null,
  search: "",
  filterTag: null,
  filterCollaborator: null,
  filterPriority: null,
  blockedOnly: false,
  showArchived: false,
};

const store = {
  loaded: false,
  loading: false,
  rev: 0,
  suppressAutoSwitchUntil: 0,
  writeChain: Promise.resolve(),
  data: {
    version: 1,
    defaultAgents: {},
    cards: [],
  },
};

function uid(prefix = "id") {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function normalizeCard(raw, idx = 0) {
  const now = Date.now();
  return {
    id: typeof raw?.id === "string" && raw.id ? raw.id : uid("card"),
    spaceId: typeof raw?.spaceId === "string" ? raw.spaceId : "",
    title: typeof raw?.title === "string" ? raw.title : "未命名任务",
    body: typeof raw?.body === "string" ? raw.body : "",
    status: ["todo", "doing", "review", "done"].includes(raw?.status) ? raw.status : "todo",
    priority: ["high", "medium", "low"].includes(raw?.priority) ? raw.priority : "medium",
    color: ["cream", "coral", "amber", "mint", "sky", "lavender"].includes(raw?.color) ? raw.color : "cream",
    tags: Array.isArray(raw?.tags) ? raw.tags.filter((x) => typeof x === "string" && x.trim()).map((x) => x.trim()) : [],
    checklist: Array.isArray(raw?.checklist)
      ? raw.checklist
          .filter((i) => i && typeof i.text === "string" && i.text.trim())
          .map((i) => ({
            id: typeof i.id === "string" && i.id ? i.id : uid("chk"),
            text: i.text.trim(),
            done: Boolean(i.done),
            by: typeof i.by === "string" ? i.by : "",
          }))
      : [],
    collaborators: Array.isArray(raw?.collaborators)
      ? raw.collaborators
          .filter((c) => c && typeof c.name === "string")
          .map((c) => ({
            id: typeof c.id === "string" && c.id ? c.id : uid("col"),
            mode: c.mode === "session" ? "session" : "agent",
            programKey: typeof c.programKey === "string" ? c.programKey : "",
            name: c.name,
            icon: typeof c.icon === "string" ? c.icon : null,
            tint: Boolean(c.tint),
            argv: Array.isArray(c.argv) ? c.argv : null,
            terminal: typeof c.terminal === "string" ? c.terminal : null,
            tabId: typeof c.tabId === "string" ? c.tabId : null,
            paneId: typeof c.paneId === "string" ? c.paneId : null,
            pendingTabName: typeof c.pendingTabName === "string" ? c.pendingTabName : null,
            startedAt: typeof c.startedAt === "number" ? c.startedAt : null,
          }))
      : [],
    activity: Array.isArray(raw?.activity)
      ? raw.activity.slice(-60).map((a) => ({
          id: typeof a.id === "string" ? a.id : uid("act"),
          at: typeof a.at === "number" ? a.at : now,
          author: typeof a.author === "string" ? a.author : "系统",
          kind: typeof a.kind === "string" ? a.kind : "note",
          text: typeof a.text === "string" ? a.text : "",
        }))
      : [],
    attachments: Array.isArray(raw?.attachments)
      ? raw.attachments
          .filter((a) => a && typeof a.path === "string" && a.path.trim())
          .map((a) => ({
            id: typeof a.id === "string" && a.id ? a.id : uid("att"),
            path: a.path.trim(),
            name: typeof a.name === "string" && a.name ? a.name : a.path.trim().split(/[\\/]/).pop() || a.path.trim(),
          }))
      : [],
    archived: Boolean(raw?.archived),
    pinned: Boolean(raw?.pinned),
    createdAt: typeof raw?.createdAt === "number" ? raw.createdAt : now,
    updatedAt: typeof raw?.updatedAt === "number" ? raw.updatedAt : now,
    order: typeof raw?.order === "number" ? raw.order : idx,
  };
}

function normalizeData(raw) {
  const defaultAgents = raw?.defaultAgents && typeof raw.defaultAgents === "object" && !Array.isArray(raw.defaultAgents)
    ? { ...raw.defaultAgents }
    : {};
  const cards = Array.isArray(raw?.cards) ? raw.cards.map((c, i) => normalizeCard(c, i)) : [];
  return { version: 1, defaultAgents, cards };
}

function bumpRev() {
  store.rev += 1;
  if (!checking()) setShared("slate.rev", store.rev);
}

function persist() {
  if (checking()) return;
  const snapshot = JSON.stringify(store.data, null, 2);
  try {
    localStorage.setItem("slate.tasks.backup", snapshot);
  } catch {}
  store.writeChain = store.writeChain
    .then(async () => {
      await fs.mkdir(DATA_DIR(), { recursive: true });
      await fs.writeFile(DATA_FILE(), snapshot);
    })
    .catch((err) => {
      console.log("[slate] persist error:", String(err));
    });
}

export function ensureStoreLoaded(cx) {
  if (store.loaded || store.loading) return;
  if (checking()) {
    store.loaded = true;
    return;
  }
  store.loading = true;
  // Restore fast from localStorage backup first so the initial paint is never blank.
  try {
    const cached = localStorage.getItem("slate.tasks.backup");
    if (cached) {
      store.data = normalizeData(JSON.parse(cached));
    }
  } catch {}

  cx.spawn(async (cx) => {
    try {
      const raw = await readTextFile(DATA_FILE());
      if (raw) {
        store.data = normalizeData(JSON.parse(raw));
      } else {
        await fs.mkdir(DATA_DIR(), { recursive: true });
        await fs.writeFile(DATA_FILE(), JSON.stringify(store.data, null, 2));
      }
    } catch (err) {
      console.log("[slate] load error:", String(err));
    } finally {
      store.loaded = true;
      store.loading = false;
      bumpRev();
      cx.notify();
    }
  });
}

export function isStoreLoaded() {
  return store.loaded;
}

export function getUiState() {
  const saved = shared("slate.ui");
  if (!saved || typeof saved !== "object") return { ...DEFAULT_UI };
  return { ...DEFAULT_UI, ...saved };
}

export function setUiState(patch) {
  const next = { ...getUiState(), ...patch };
  if (!checking()) setShared("slate.ui", next);
  return next;
}

export function resolveCurrentSpace() {
  const all = spaces();
  const ui = getUiState();
  if (ui.spaceFilter === ALL_SPACES) {
    return { mode: "all", space: all.find((s) => s.active) ?? all[0] ?? null };
  }
  if (ui.spaceFilter) {
    const found = all.find((s) => s.id === ui.spaceFilter);
    if (found) return { mode: "single", space: found };
  }
  return { mode: "single", space: all.find((s) => s.active) ?? all[0] ?? null };
}

export function getAllCards() {
  return store.data.cards;
}

export function getCardById(cardId) {
  return store.data.cards.find((c) => c.id === cardId) ?? null;
}

export function getVisibleCards() {
  const ui = getUiState();
  const { mode, space } = resolveCurrentSpace();
  const q = (ui.search ?? "").trim().toLowerCase();

  return store.data.cards
    .filter((c) => {
      if (!ui.showArchived && c.archived) return false;
      if (mode === "single" && space && c.spaceId && c.spaceId !== space.id) return false;
      if (ui.filterTag && !c.tags.includes(ui.filterTag)) return false;
      if (ui.filterPriority && c.priority !== ui.filterPriority) return false;
      if (ui.filterCollaborator) {
        const has = c.collaborators.some(
          (col) => col.programKey === ui.filterCollaborator || col.name === ui.filterCollaborator,
        );
        if (!has) return false;
      }
      if (q) {
        const hay = `${c.title}\n${c.body}\n${c.tags.join(" ")}\n${c.collaborators.map((x) => x.name).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.order - b.order || b.updatedAt - a.updatedAt);
}

export function getAllTags() {
  const { mode, space } = resolveCurrentSpace();
  const set = new Set();
  for (const c of store.data.cards) {
    if (mode === "single" && space && c.spaceId && c.spaceId !== space.id) continue;
    for (const tag of c.tags) set.add(tag);
  }
  return [...set].sort();
}

export function getDefaultAgentKey(spaceId) {
  const key = spaceId || resolveCurrentSpace().space?.id || "__global__";
  return store.data.defaultAgents[key] ?? store.data.defaultAgents.__global__ ?? null;
}

export function setDefaultAgentKey(spaceId, programKey) {
  const key = spaceId || resolveCurrentSpace().space?.id || "__global__";
  store.data.defaultAgents[key] = programKey;
  store.data.defaultAgents.__global__ = programKey;
  persist();
  bumpRev();
}

export function createCard(input) {
  const now = Date.now();
  const spaceId = input.spaceId ?? resolveCurrentSpace().space?.id ?? "";
  const status = input.status ?? "todo";
  const sameCol = store.data.cards.filter((c) => c.status === status);
  const nextOrder = sameCol.length ? Math.max(...sameCol.map((c) => c.order)) + 1 : 0;

  const card = normalizeCard(
    {
      id: uid("card"),
      spaceId,
      title: (input.title ?? "").trim() || "新任务",
      body: input.body ?? "",
      status,
      priority: input.priority ?? "medium",
      color: input.color ?? (status === "todo" ? "coral" : status === "doing" ? "amber" : status === "review" ? "mint" : "sky"),
      tags: input.tags ?? [],
      checklist: input.checklist ?? [],
      collaborators: input.collaborators ?? [],
      attachments: input.attachments ?? [],
      archived: Boolean(input.archived),
      activity: [
        {
          id: uid("act"),
          at: now,
          author: "我",
          kind: "status",
          text: `创建了任务并放入「${status === "todo" ? "待办" : status === "doing" ? "进行中" : status === "review" ? "待验收" : "已完成"}」`,
        },
      ],
      pinned: Boolean(input.pinned),
      createdAt: now,
      updatedAt: now,
      order: nextOrder,
    },
    nextOrder,
  );
  store.data.cards.push(card);
  persist();
  bumpRev();
  return card;
}

export function updateCard(cardId, patch) {
  const card = getCardById(cardId);
  if (!card) return null;
  Object.assign(card, patch, { updatedAt: Date.now() });
  persist();
  bumpRev();
  return card;
}

export function moveCardStatus(cardId, nextStatus, note = "", author = "我") {
  const card = getCardById(cardId);
  if (!card || card.status === nextStatus) return card;
  const labelMap = { todo: "待办", doing: "进行中", review: "待验收", done: "已完成" };
  const sameCol = store.data.cards.filter((c) => c.status === nextStatus && c.id !== cardId);
  card.status = nextStatus;
  card.order = sameCol.length ? Math.min(...sameCol.map((c) => c.order)) - 1 : 0;
  card.updatedAt = Date.now();
  card.activity.push({
    id: uid("act"),
    at: Date.now(),
    author,
    kind: "status",
    text: note || `将状态调整为「${labelMap[nextStatus] ?? nextStatus}」`,
  });
  persist();
  bumpRev();
  return card;
}

export function reorderCard(cardId, targetStatus, beforeCardId = null) {
  const card = getCardById(cardId);
  if (!card) return null;
  const changedStatus = card.status !== targetStatus;
  if (changedStatus) {
    const labelMap = { todo: "待办", doing: "进行中", review: "待验收", done: "已完成" };
    card.status = targetStatus;
    card.activity.push({
      id: uid("act"),
      at: Date.now(),
      author: "我",
      kind: "status",
      text: `将状态调整为「${labelMap[targetStatus] ?? targetStatus}」`,
    });
  }
  const peers = store.data.cards
    .filter((c) => c.status === targetStatus && c.id !== cardId && !c.archived)
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.order - b.order || b.updatedAt - a.updatedAt);

  const insertAt = beforeCardId ? peers.findIndex((c) => c.id === beforeCardId) : -1;
  if (insertAt >= 0) peers.splice(insertAt, 0, card);
  else peers.unshift(card);

  peers.forEach((c, idx) => {
    c.order = idx;
  });
  card.updatedAt = Date.now();
  persist();
  bumpRev();
  return card;
}

export function archiveDoneCards(spaceId = null) {
  let count = 0;
  const now = Date.now();
  for (const c of store.data.cards) {
    if (c.status === "done" && !c.archived && (!spaceId || c.spaceId === spaceId)) {
      c.archived = true;
      c.updatedAt = now;
      count += 1;
    }
  }
  if (count > 0) {
    persist();
    bumpRev();
  }
  return count;
}

export function toggleArchiveCard(cardId) {
  const card = getCardById(cardId);
  if (!card) return;
  card.archived = !card.archived;
  card.updatedAt = Date.now();
  persist();
  bumpRev();
}

export function addAttachments(cardId, paths) {
  const card = getCardById(cardId);
  if (!card || !Array.isArray(paths) || !paths.length) return;
  const existing = new Set(card.attachments.map((a) => a.path));
  let changed = false;
  for (const rawPath of paths) {
    const clean = String(rawPath ?? "").trim();
    if (!clean || existing.has(clean)) continue;
    existing.add(clean);
    card.attachments.push({
      id: uid("att"),
      path: clean,
      name: clean.split(/[\\/]/).pop() || clean,
    });
    changed = true;
  }
  if (changed) {
    card.updatedAt = Date.now();
    persist();
    bumpRev();
  }
}

export function removeAttachment(cardId, attId) {
  const card = getCardById(cardId);
  if (!card) return;
  card.attachments = card.attachments.filter((a) => a.id !== attId);
  card.updatedAt = Date.now();
  persist();
  bumpRev();
}

export function suppressAutoTerminalSwitch(ms = 700) {
  store.suppressAutoSwitchUntil = Date.now() + ms;
}

export function isAutoTerminalSwitchSuppressed() {
  return Date.now() < store.suppressAutoSwitchUntil;
}

export function deleteCard(cardId) {
  const before = store.data.cards.length;
  store.data.cards = store.data.cards.filter((c) => c.id !== cardId);
  if (store.data.cards.length === before) return false;
  const ui = getUiState();
  if (ui.selectedCardId === cardId) {
    closeDrawer();
  }
  persist();
  bumpRev();
  return true;
}

export function toggleChecklist(cardId, itemId) {
  const card = getCardById(cardId);
  if (!card) return;
  const item = card.checklist.find((i) => i.id === itemId);
  if (!item) return;
  item.done = !item.done;
  item.by = item.done ? "我" : "";
  card.updatedAt = Date.now();
  persist();
  bumpRev();
}

export function addChecklistItem(cardId, text) {
  const card = getCardById(cardId);
  const clean = (text ?? "").trim();
  if (!card || !clean) return;
  card.checklist.push({ id: uid("chk"), text: clean, done: false, by: "" });
  card.updatedAt = Date.now();
  persist();
  bumpRev();
}

export function removeChecklistItem(cardId, itemId) {
  const card = getCardById(cardId);
  if (!card) return;
  card.checklist = card.checklist.filter((i) => i.id !== itemId);
  card.updatedAt = Date.now();
  persist();
  bumpRev();
}

export function addTag(cardId, tag) {
  const card = getCardById(cardId);
  const clean = (tag ?? "").trim();
  if (!card || !clean || card.tags.includes(clean)) return;
  card.tags.push(clean);
  card.updatedAt = Date.now();
  persist();
  bumpRev();
}

export function removeTag(cardId, tag) {
  const card = getCardById(cardId);
  if (!card) return;
  card.tags = card.tags.filter((t) => t !== tag);
  card.updatedAt = Date.now();
  persist();
  bumpRev();
}

export function addCollaborator(cardId, collab) {
  const card = getCardById(cardId);
  if (!card) return null;
  // Avoid duplicating the exact same terminal or unattached agent key
  const existing = card.collaborators.find((c) =>
    collab.terminal ? c.terminal === collab.terminal : !c.terminal && c.programKey === collab.programKey && c.mode === collab.mode,
  );
  if (existing) {
    Object.assign(existing, collab);
    card.updatedAt = Date.now();
    persist();
    bumpRev();
    return existing;
  }
  const entry = {
    id: uid("col"),
    mode: collab.mode === "session" ? "session" : "agent",
    programKey: collab.programKey ?? "",
    name: collab.name ?? "Agent",
    icon: collab.icon ?? null,
    tint: Boolean(collab.tint),
    argv: Array.isArray(collab.argv) ? collab.argv : null,
    terminal: collab.terminal ?? null,
    tabId: collab.tabId ?? null,
    paneId: collab.paneId ?? null,
    pendingTabName: collab.pendingTabName ?? null,
    startedAt: collab.startedAt ?? null,
  };
  card.collaborators.push(entry);
  card.updatedAt = Date.now();
  persist();
  bumpRev();
  return entry;
}

export function updateCollaborator(cardId, collabId, patch) {
  const card = getCardById(cardId);
  if (!card) return null;
  const target = card.collaborators.find((c) => c.id === collabId);
  if (!target) return null;
  Object.assign(target, patch);
  card.updatedAt = Date.now();
  persist();
  bumpRev();
  return target;
}

export function removeCollaborator(cardId, collabId) {
  const card = getCardById(cardId);
  if (!card) return;
  card.collaborators = card.collaborators.filter((c) => c.id !== collabId);
  card.updatedAt = Date.now();
  persist();
  bumpRev();
}

export function addActivity(cardId, author, kind, text) {
  const card = getCardById(cardId);
  const clean = (text ?? "").trim();
  if (!card || !clean) return;
  card.activity.push({ id: uid("act"), at: Date.now(), author, kind, text: clean });
  if (card.activity.length > 80) card.activity = card.activity.slice(-80);
  card.updatedAt = Date.now();
  persist();
  bumpRev();
}

// Layout & drawer navigation helpers
function findNode(node, id) {
  if (!node) return null;
  if (node.id === id) return node;
  for (const ch of node.children ?? []) {
    const hit = findNode(ch, id);
    if (hit) return hit;
  }
  return null;
}

export function isDrawerVisible() {
  const node = findNode(layout(), "drawer");
  return Boolean(node && !node.hidden);
}

export function openCardDetail(cardId) {
  setUiState({ selectedCardId: cardId, drawer: "detail" });
  run("layout.select", { stack: "drawer-stack", child: "drawer-detail" });
  run("layout.show", { id: "drawer" });
}

export function openAssistant() {
  const ui = getUiState();
  if (ui.drawer === "assistant" && isDrawerVisible()) {
    closeDrawer();
    return;
  }
  setUiState({ drawer: "assistant" });
  run("layout.select", { stack: "drawer-stack", child: "drawer-assistant" });
  run("layout.show", { id: "drawer" });
}

export function closeDrawer() {
  setUiState({ drawer: "none", selectedCardId: null });
  run("layout.hide", { id: "drawer" });
}

export function switchMainView(view) {
  const target = view === "terminal" ? "terminal" : "board";
  if (target === "board") suppressAutoTerminalSwitch(800);
  setUiState({ view: target });
  run("layout.select", {
    stack: "workspace-view",
    child: target === "terminal" ? "terminal-view" : "board-view",
  });
}

export function toggleSidebar() {
  run("layout.toggle", { id: "sidebar" });
}

export function seedSampleTasks(spaceId) {
  const sid = spaceId ?? resolveCurrentSpace().space?.id ?? "";
  const samples = [
    {
      spaceId: sid,
      title: "写一段发布摘要",
      body: "用通俗的中英文介绍本次版本的核心更新，挑出对新用户最有用的三项变化写入 CHANGELOG。",
      status: "todo",
      priority: "medium",
      color: "coral",
      tags: ["文案"],
      checklist: [
        { id: uid("chk"), text: "梳理近两周关键 PR 与修复项", done: false },
        { id: uid("chk"), text: "撰写中英文双语摘要草稿", done: false },
        { id: uid("chk"), text: "校对命令与截图路径", done: false },
      ],
    },
    {
      spaceId: sid,
      title: "规划下一轮回归测试",
      body: "根据慢测试清单和构建体积告警，列出下一轮回归验证顺序与覆盖优先级。",
      status: "todo",
      priority: "low",
      color: "cream",
      tags: ["测试"],
      checklist: [
        { id: uid("chk"), text: "整理慢测试 Top 5", done: false },
        { id: uid("chk"), text: "列出核心端到端回归路径", done: false },
        { id: uid("chk"), text: "输出回归执行清单", done: false },
      ],
    },
    {
      spaceId: sid,
      title: "制作测试成绩单",
      body: "已核算全部模块测试通过情况，待确认图表展示重点后导出最终交付图。",
      status: "doing",
      priority: "high",
      color: "amber",
      tags: ["设计"],
      checklist: [
        { id: uid("chk"), text: "读取测试汇总并独立核算数据", done: true, by: "Codex" },
        { id: uid("chk"), text: "确认图表视觉重点与配色方案", done: false },
        { id: uid("chk"), text: "导出并验收交付文件", done: false },
      ],
      collaborators: [
        { id: uid("col"), mode: "agent", programKey: "codex", name: "Codex", icon: "icons/codex.svg", tint: false, argv: ["codex", "--no-daemon"] },
      ],
    },
    {
      spaceId: sid,
      title: "检查前端包体积",
      body: "排查超过构建告警阈值的分包资源，分析可按需拆分的依赖并提出瘦身建议。",
      status: "doing",
      priority: "medium",
      color: "lavender",
      tags: ["构建"],
      checklist: [
        { id: uid("chk"), text: "运行生产构建并采集分包大小", done: true, by: "Antigravity" },
        { id: uid("chk"), text: "定位超阈值的核心模块", done: false },
        { id: uid("chk"), text: "整理拆包优化建议", done: false },
      ],
      collaborators: [
        { id: uid("col"), mode: "agent", programKey: "antigravity", name: "Antigravity", icon: "icons/antigravity.svg", tint: false, argv: ["antigravity"] },
      ],
    },
    {
      spaceId: sid,
      title: "定位最慢的测试",
      body: "已找出耗时前三的测试文件，并定位到重复初始化造成的等待开销。",
      status: "review",
      priority: "medium",
      color: "mint",
      tags: ["性能"],
      pinned: true,
      checklist: [
        { id: uid("chk"), text: "采集单测耗时分布", done: true, by: "Antigravity" },
        { id: uid("chk"), text: "定位瓶颈用例原因", done: true, by: "Antigravity" },
        { id: uid("chk"), text: "产出优化方案说明", done: true, by: "Antigravity" },
      ],
      collaborators: [
        { id: uid("col"), mode: "agent", programKey: "antigravity", name: "Antigravity", icon: "icons/antigravity.svg", tint: false, argv: ["antigravity"] },
      ],
    },
    {
      spaceId: sid,
      title: "核对自动化测试结果",
      body: "已复算全部单测与集成用例，合计 164 项全部通过，无跳过或静默失败。",
      status: "done",
      priority: "medium",
      color: "sky",
      tags: ["测试"],
      checklist: [
        { id: uid("chk"), text: "复核核心包测试数", done: true, by: "Codex" },
        { id: uid("chk"), text: "确认类型检查与构建通过", done: true, by: "Claude Code" },
        { id: uid("chk"), text: "归档验收记录", done: true, by: "我" },
      ],
      collaborators: [
        { id: uid("col"), mode: "agent", programKey: "codex", name: "Codex", icon: "icons/codex.svg", tint: false, argv: ["codex", "--no-daemon"] },
        { id: uid("col"), mode: "agent", programKey: "claude", name: "Claude Code", icon: "icons/claude.svg", tint: false, argv: ["claude"] },
      ],
    },
  ];
  const existingTitles = new Set(
    store.data.cards.filter((c) => !c.archived && (!sid || c.spaceId === sid)).map((c) => c.title),
  );
  let added = 0;
  for (const s of samples) {
    if (existingTitles.has(s.title)) continue;
    createCard(s);
    added += 1;
  }
  return added;
}
