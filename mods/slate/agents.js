import {
  agents,
  terminals,
  panes,
  spaces,
  knownAgents,
  run,
  hc,
  notify,
  openOverlay,
  shared,
  setShared,
  checking,
  layoutOptions,
} from "herdr";
import {
  getAllCards,
  getDefaultAgentKey,
  resolveCurrentSpace,
  addCollaborator,
  updateCollaborator,
  moveCardStatus,
  addActivity,
  switchMainView,
} from "./store.js";

const KNOWN_CACHE_KEY = "slate.knownAgents";
const agentCache = {
  fetching: new Set(),
  lastStatus: new Map(), // cardId -> { wasWorking: boolean }
};

export function getCachedKnownAgents(machine) {
  const key = machine ?? "";
  const all = shared(KNOWN_CACHE_KEY);
  const list = all && typeof all === "object" ? all[key] : null;
  if (Array.isArray(list) && list.length > 0) return list;
  // Also fallback to Herdr's built-in new-menu cache if available
  const nm = shared("new-menu.agents");
  const nmList = nm && typeof nm === "object" ? nm[key] : null;
  return Array.isArray(nmList) ? nmList : [];
}

export function refreshKnownAgents(machine, cx) {
  if (checking()) return;
  const key = machine ?? "";
  if (agentCache.fetching.has(key)) return;
  agentCache.fetching.add(key);
  cx.spawn(async (cx) => {
    try {
      const list = await knownAgents({ on: machine ?? null });
      const prev = shared(KNOWN_CACHE_KEY);
      const next = prev && typeof prev === "object" ? { ...prev, [key]: list } : { [key]: list };
      setShared(KNOWN_CACHE_KEY, next);
    } catch (err) {
      console.log("[slate] knownAgents error:", String(err));
    } finally {
      agentCache.fetching.delete(key);
      cx.notify();
    }
  });
}

export function buildRuntimeIndex() {
  const allAgents = agents();
  const allTerminals = terminals();
  const allPanes = panes();
  const allSpaces = spaces();

  const agentByTerminal = new Map(allAgents.map((a) => [a.address, a]));
  const terminalByAddress = new Map(allTerminals.map((t) => [t.address, t]));
  const paneByTerminal = new Map(allPanes.filter((p) => p.terminal).map((p) => [p.terminal, p]));
  const spaceById = new Map(allSpaces.map((s) => [s.id, s]));

  return {
    allAgents,
    allTerminals,
    allPanes,
    allSpaces,
    agentByTerminal,
    terminalByAddress,
    paneByTerminal,
    spaceById,
  };
}

export function resolveCollabRuntime(collab, rt) {
  if (!collab.terminal) {
    return {
      attached: false,
      status: collab.pendingTabName ? "working" : "idle",
      live: false,
      since: collab.startedAt ?? null,
      title: "",
      pane: collab.paneId ?? null,
      terminal: null,
      spaceName: "",
      tabName: "",
      program: null,
    };
  }
  const ag = rt.agentByTerminal.get(collab.terminal);
  const term = rt.terminalByAddress.get(collab.terminal);
  const pane = rt.paneByTerminal.get(collab.terminal);
  const live = Boolean(ag || (term && term.state === "live"));
  const status = ag?.status ?? (term?.status === "error" ? "blocked" : term?.status ?? (live ? "idle" : "offline"));

  return {
    attached: true,
    live,
    status,
    since: ag?.since ?? term?.status_ms ?? collab.startedAt ?? null,
    title: ag?.title ?? pane?.title ?? term?.name ?? "",
    pane: ag?.pane ?? pane?.pane ?? collab.paneId ?? null,
    terminal: collab.terminal,
    spaceName: ag?.space_name ?? "",
    tabName: ag?.tab_name ?? "",
    program: ag?.program ?? pane?.program ?? term?.program ?? null,
  };
}

export function summarizeCardRuntime(card, rt) {
  let hasBlocked = false;
  let hasWorking = false;
  let hasDone = false;
  let liveCount = 0;
  let attachedCount = 0;
  const details = [];

  for (const col of card.collaborators) {
    const info = resolveCollabRuntime(col, rt);
    details.push({ collab: col, info });
    if (info.attached) attachedCount += 1;
    if (info.live) liveCount += 1;
    if (info.status === "blocked") hasBlocked = true;
    if (info.status === "working") hasWorking = true;
    if (info.status === "done") hasDone = true;
  }

  return { hasBlocked, hasWorking, hasDone, liveCount, attachedCount, details };
}

export function syncAutoAdvance(rt) {
  if (checking()) return;
  const autoAdvance = layoutOptions()?.auto_advance_review !== false;
  for (const card of getAllCards()) {
    // Lazy-match pending newly launched tabs
    for (const col of card.collaborators) {
      if (!col.terminal && col.pendingTabName) {
        const sp = rt.spaceById.get(card.spaceId);
        const tab = sp?.tabs?.find((t) => t.name === col.pendingTabName);
        if (tab) {
          const pane = rt.allPanes.find((p) => p.tab === tab.id && p.terminal);
          if (pane?.terminal) {
            updateCollaborator(card.id, col.id, {
              terminal: pane.terminal,
              tabId: tab.id,
              paneId: pane.pane,
              pendingTabName: null,
            });
          }
        }
      }
    }

    const summary = summarizeCardRuntime(card, rt);
    const prev = agentCache.lastStatus.get(card.id);
    if (card.status === "doing" && summary.attachedCount > 0) {
      if (summary.hasWorking) {
        agentCache.lastStatus.set(card.id, { wasWorking: true });
      } else if (autoAdvance && prev?.wasWorking && !summary.hasBlocked && (summary.hasDone || summary.liveCount > 0)) {
        agentCache.lastStatus.set(card.id, { wasWorking: false });
        moveCardStatus(card.id, "review", "关联协作者已完成本轮执行，自动移入待验收", "系统");
        notify({
          title: `待验收：${card.title}`,
          body: "协作者已完成任务，点击检查结果",
          level: "success",
        });
      }
    } else {
      agentCache.lastStatus.set(card.id, { wasWorking: false });
    }
  }
}

export function buildTaskPrompt(card) {
  const lines = [`# 任务：${card.title}`];
  if (card.body?.trim()) {
    lines.push("", card.body.trim());
  }
  const openItems = (card.checklist ?? []).filter((i) => !i.done);
  if (openItems.length > 0) {
    lines.push("", "## 待完成清单");
    for (const item of openItems) {
      lines.push(`- [ ] ${item.text}`);
    }
  }
  lines.push("", "完成后请简明总结你的改动、验证结果与注意点。");
  return lines.join("\n");
}

export function getUnboundRunningAgents(spaceId) {
  const rt = buildRuntimeIndex();
  const bound = new Set();
  for (const c of getAllCards()) {
    for (const col of c.collaborators) {
      if (col.terminal) bound.add(col.terminal);
    }
  }
  return rt.allAgents.filter((a) => !bound.has(a.address) && (!spaceId || a.space === spaceId));
}

export function getDefaultAgentSpec(space) {
  const list = getCachedKnownAgents(space?.machine);
  const installed = list.filter((a) => a.installed);
  const prefKey = getDefaultAgentKey(space?.id);
  if (prefKey) {
    const exact = installed.find((a) => a.key === prefKey) ?? list.find((a) => a.key === prefKey);
    if (exact) return exact;
  }
  return installed[0] ?? list[0] ?? null;
}

export function dispatchCardToCollaborator(card, spec, cx) {
  if (checking()) return;
  const allSpaces = spaces();
  const targetSpace = allSpaces.find((s) => s.id === card.spaceId) ?? resolveCurrentSpace().space ?? allSpaces[0];
  if (!targetSpace) {
    notify({ title: "未找到可用工作空间", body: "请先在 Herdr 中打开或创建一个 Space", level: "warning" });
    return;
  }

  const prompt = buildTaskPrompt(card);

  // Mode 1: Dispatch directly to an existing running agent session
  if (spec?.mode === "session" && spec.terminal) {
    const col = addCollaborator(card.id, {
      mode: "session",
      programKey: spec.programKey ?? spec.program?.key ?? "agent",
      name: spec.name ?? spec.program?.name ?? "Agent",
      icon: spec.icon ?? spec.program?.icon ?? null,
      tint: Boolean(spec.tint ?? spec.program?.tint),
      terminal: spec.terminal,
      tabId: spec.tabId ?? null,
      paneId: spec.paneId ?? null,
      startedAt: Date.now(),
    });
    if (card.status === "todo" || card.status === "review") {
      moveCardStatus(card.id, "doing", `指派给在线会话 ${col.name} (${spec.terminal})`, "我");
    } else {
      addActivity(card.id, "我", "dispatch", `向在线会话 ${col.name} (${spec.terminal}) 发送了任务指令`);
    }
    cx.spawn(async (cx) => {
      try {
        const res = await hc(["send", spec.terminal, prompt]);
        if (res.code !== 0) {
          notify({ title: "发送指令失败", body: res.stderr || "hc send 返回错误", level: "error" });
        } else {
          notify({ title: `已派发给 ${col.name}`, body: card.title, level: "info" });
        }
      } catch (err) {
        notify({ title: "发送指令失败", body: String(err), level: "error" });
      }
      cx.notify();
    });
    return;
  }

  // Mode 2: Launch a dedicated Agent tab in targetSpace
  const known = getCachedKnownAgents(targetSpace.machine);
  const chosen =
    spec?.argv?.length
      ? spec
      : known.find((a) => a.key === spec?.programKey || a.key === spec?.key) ?? getDefaultAgentSpec(targetSpace);

  if (!chosen || !Array.isArray(chosen.run ?? chosen.argv) || !(chosen.run ?? chosen.argv).length) {
    notify({
      title: "未检测到可启动的协作者",
      body: "请点击底栏或卡片选择已安装的 Agent，或直接指派给运行中的终端会话",
      level: "warning",
    });
    return;
  }

  const argv = chosen.run ?? chosen.argv;
  const tabName = `${card.title.slice(0, 22)}`;
  const existingTabIds = new Set((targetSpace.tabs ?? []).map((t) => t.id));
  const col = addCollaborator(card.id, {
    mode: "agent",
    programKey: chosen.key ?? chosen.programKey ?? "agent",
    name: chosen.name ?? "Agent",
    icon: chosen.icon ?? null,
    tint: Boolean(chosen.tint),
    argv,
    pendingTabName: tabName,
    startedAt: Date.now(),
  });

  if (card.status === "todo" || card.status === "review") {
    moveCardStatus(card.id, "doing", `已唤醒 ${col.name} 开始执行`, "我");
  } else {
    addActivity(card.id, "我", "dispatch", `启动协作者 ${col.name} 执行任务`);
  }

  run("tab.new", {
    space: targetSpace.id,
    folder: targetSpace.folder || undefined,
    name: tabName,
    argv,
    task: prompt,
    focus: false,
  });

  notify({ title: `已启动 ${col.name}`, body: card.title, level: "info" });

  // Poll briefly to bind the newly created tab & terminal back to the collaborator record
  cx.spawn(async (cx) => {
    for (let i = 0; i < 24; i += 1) {
      await cx.sleep(300);
      const sp = spaces().find((s) => s.id === targetSpace.id);
      const createdTab =
        sp?.tabs?.find((t) => !existingTabIds.has(t.id) && t.name === tabName) ??
        sp?.tabs?.find((t) => !existingTabIds.has(t.id));
      if (!createdTab) continue;
      const pane = panes().find((p) => p.tab === createdTab.id && p.terminal);
      if (pane?.terminal) {
        updateCollaborator(card.id, col.id, {
          terminal: pane.terminal,
          tabId: createdTab.id,
          paneId: pane.pane,
          pendingTabName: null,
        });
        cx.notify();
        return;
      }
    }
  });
}

export function openTerminalWindow(terminal, title = "Agent 终端") {
  if (!terminal) return;
  openOverlay({
    kind: "window",
    key: `slate-term-${terminal}`,
    width: 780,
    height: 500,
    layout: {
      id: "term-win-root",
      type: "column",
      children: [
        {
          id: "term-win-bar",
          type: "block",
          size: { px: 36 },
          content: {
            mod: "slate",
            props: { part: "term-window-bar", terminal, title },
          },
        },
        {
          id: "term-win-body",
          type: "block",
          content: { terminal },
        },
      ],
    },
  });
}

export function jumpToTerminal(terminal, pane) {
  if (!terminal && !pane) return;
  switchMainView("terminal");
  if (pane) run("pane.focus", { pane });
  else run("pane.focus", { terminal });
}

export async function readTerminalSnippet(terminal, lines = 30) {
  if (!terminal || checking()) return "";
  try {
    const res = await hc(["read", terminal, "--lines", String(lines)]);
    if (res.code !== 0) return "";
    return (res.stdout ?? "").trim();
  } catch {
    return "";
  }
}

export async function sendReplyToTerminal(terminal, text) {
  const clean = (text ?? "").trim();
  if (!terminal || !clean || checking()) return { ok: false, error: "缺少终端或内容" };
  try {
    const res = await hc(["send", terminal, clean]);
    if (res.code !== 0) return { ok: false, error: res.stderr || "发送失败" };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}
