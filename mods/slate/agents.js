import {
  agents,
  terminals,
  panes,
  spaces,
  knownAgents,
  run,
  hc,
  exec,
  notify,
  openOverlay,
  shared,
  setShared,
  checking,
  layoutOptions,
  window,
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
  suppressAutoTerminalSwitch,
} from "./store.js";

const KNOWN_CACHE_KEY = "slate.knownAgents";
const GIT_TTL_MS = 12000;
const agentCache = {
  fetching: new Set(),
  lastStatus: new Map(), // cardId -> { wasWorking: boolean }
  dispatching: new Set(), // cardId currently launching a tab
  git: new Map(), // "machine|cwd" -> { data, fetchedAt, loading }
};

export function isCardDispatching(cardId) {
  return agentCache.dispatching.has(cardId);
}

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
  const cards = getAllCards();
  const cardById = new Map(cards.map((c) => [c.id, c]));

  // Reverse-reconcile terminals tagged with `slate.card=<cardId>` via hc label
  for (const term of rt.allTerminals) {
    if (term.state !== "live") continue;
    const taggedCardId = term.labels?.["slate.card"];
    if (!taggedCardId) continue;
    const card = cardById.get(taggedCardId);
    if (!card || card.archived) continue;
    const pane = rt.paneByTerminal.get(term.address);
    const existing = card.collaborators.find((c) => c.terminal === term.address);
    if (existing) {
      if (pane && (existing.paneId !== pane.pane || existing.tabId !== pane.tab)) {
        updateCollaborator(card.id, existing.id, { paneId: pane.pane, tabId: pane.tab });
      }
      continue;
    }
    // Bind back to a pending collaborator or create one if missing
    const pending = card.collaborators.find((c) => !c.terminal);
    if (pending) {
      updateCollaborator(card.id, pending.id, {
        terminal: term.address,
        paneId: pane?.pane ?? null,
        tabId: pane?.tab ?? null,
        pendingTabName: null,
      });
    } else {
      addCollaborator(card.id, {
        mode: "session",
        programKey: term.program?.key ?? "agent",
        name: term.program?.name ?? term.name ?? "Agent",
        icon: term.program?.icon ?? null,
        tint: Boolean(term.program?.tint),
        terminal: term.address,
        paneId: pane?.pane ?? null,
        tabId: pane?.tab ?? null,
        startedAt: term.status_ms ?? Date.now(),
      });
    }
  }

  for (const card of cards) {
    if (card.archived) continue;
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
            hc(["label", pane.terminal, `slate.card=${card.id}`]).catch(() => {});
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
  if (Array.isArray(card.attachments) && card.attachments.length > 0) {
    lines.push("", "## 参考文件");
    for (const att of card.attachments) {
      lines.push(`- ${att.path}`);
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
  if (agentCache.dispatching.has(card.id)) {
    notify({ title: "正在启动协作者", body: "请稍候，避免重复创建会话", level: "info" });
    return;
  }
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
        await hc(["label", spec.terminal, `slate.card=${card.id}`]).catch(() => {});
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

  agentCache.dispatching.add(card.id);
  suppressAutoTerminalSwitch(1200);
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

  // Poll briefly to bind the newly created tab & terminal back to the collaborator record and tag via hc label
  cx.spawn(async (cx) => {
    try {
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
          await hc(["label", pane.terminal, `slate.card=${card.id}`]).catch(() => {});
          cx.notify();
          return;
        }
      }
    } finally {
      agentCache.dispatching.delete(card.id);
      cx.notify();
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

export function sendKeyToTerminal(terminal, keys) {
  if (!terminal || !keys || checking()) return;
  run("terminal.send_key", { terminal, keys });
}

export function stopCollaboratorTerminal(card, collab) {
  if (!collab?.terminal || checking()) return;
  run("terminal.kill", { terminal: collab.terminal });
  updateCollaborator(card.id, collab.id, { terminal: null, tabId: null, paneId: null, pendingTabName: null });
  addActivity(card.id, "我", "status", `停止并解绑了协作者终端 ${collab.name} (${collab.terminal})`);
  notify({ title: `已停止 ${collab.name}`, body: card.title, level: "info" });
}

export function parkCollaboratorTerminal(card, collab) {
  if (!collab?.terminal || checking()) return;
  run("terminal.park", { terminal: collab.terminal });
  addActivity(card.id, "我", "status", `将协作者终端 ${collab.name} 退回后台运行`);
  notify({ title: `已移至后台：${collab.name}`, level: "info" });
}

export function getCachedGitSummary(cwd, machine) {
  if (!cwd) return null;
  const key = `${machine ?? ""}|${cwd}`;
  return agentCache.git.get(key)?.data ?? null;
}

export function refreshGitSummary(cwd, machine, cx) {
  if (!cwd || checking() || window()?.visible === false) return;
  const key = `${machine ?? ""}|${cwd}`;
  const entry = agentCache.git.get(key);
  const now = Date.now();
  if (entry?.loading || (entry && now - entry.fetchedAt < GIT_TTL_MS)) return;

  const next = { data: entry?.data ?? null, fetchedAt: now, loading: true };
  agentCache.git.set(key, next);
  cx.spawn(async (cx) => {
    try {
      const st = await exec("git", ["--no-optional-locks", "status", "--porcelain=v1", "--branch"], {
        cwd,
        on: machine ?? null,
        timeout: 5000,
      });
      if (st.code !== 0) {
        next.data = { isRepo: false };
      } else {
        const lines = (st.stdout ?? "").split("\n").filter(Boolean);
        const head = lines[0] ?? "";
        const branch = head.startsWith("## ") ? head.slice(3).split("...")[0].trim() : "";
        const files = Math.max(0, lines.length - 1);
        let insertions = 0;
        let deletions = 0;
        if (files > 0) {
          const num = await exec("git", ["--no-optional-locks", "diff", "HEAD", "--numstat"], {
            cwd,
            on: machine ?? null,
            timeout: 5000,
          });
          if (num.code === 0) {
            for (const row of (num.stdout ?? "").split("\n").filter(Boolean)) {
              const [ins, del] = row.split("\t");
              insertions += Number(ins) || 0;
              deletions += Number(del) || 0;
            }
          }
        }
        next.data = { isRepo: true, branch, files, insertions, deletions };
      }
    } catch {
      next.data = null;
    } finally {
      next.fetchedAt = Date.now();
      next.loading = false;
      cx.notify();
    }
  });
}
