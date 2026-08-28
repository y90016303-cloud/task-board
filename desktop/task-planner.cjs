"use strict";

const PRIORITY = Object.freeze({
  critical: { label: "重要紧急", rank: 4 },
  urgent: { label: "紧急", rank: 3 },
  important: { label: "重要", rank: 2 },
  routine: { label: "常规", rank: 1 },
});

function normalizeTaskSource(value) {
  if (value === "all") return "both";
  return ["obsidian", "codex", "both"].includes(value) ? value : "obsidian";
}

function normalizeTaskCount(value) {
  const count = Math.round(Number(value));
  return Number.isFinite(count) ? Math.min(20, Math.max(1, count)) : 6;
}

function localDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function normalizedTimestamp(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) return 0;
  return numeric < 1e12 ? numeric * 1000 : numeric;
}

function dueDateFromTitle(title) {
  const match = String(title || "").match(/(?:📅|due\s*[:：]?|截止\s*[:：]?)\s*(\d{4}-\d{2}-\d{2})/i);
  return match?.[1] || "";
}

function scoreCandidate(candidate, todayKey, now) {
  const title = String(candidate.title || "");
  const lower = title.toLowerCase();
  const dueDate = dueDateFromTitle(title);
  const today = Date.parse(`${todayKey}T00:00:00`);
  const due = dueDate ? Date.parse(`${dueDate}T00:00:00`) : NaN;
  const overdue = Number.isFinite(due) && due < today;
  const dueToday = Number.isFinite(due) && due === today;
  const dueSoon = Number.isFinite(due) && due > today && due - today <= 2 * 86400000;
  const p0 = /(?:^|\s|\[|#)p0(?:\]|\s|$)/i.test(title) || /⏫|🔺/.test(title);
  const important = p0 || /重要|关键|核心|必须|优先|important|must\b|(?:^|\s|\[|#)p1(?:\]|\s|$)|⭐|‼/.test(lower);
  const urgent = p0 || overdue || dueToday || dueSoon || /紧急|尽快|马上|今天|今日|urgent|asap|立即|!!!/.test(lower);
  const priorityKey = urgent && important ? "critical" : urgent ? "urgent" : important ? "important" : "routine";
  let score = PRIORITY[priorityKey].rank * 100;
  if (overdue) score += 45;
  else if (dueToday) score += 35;
  else if (dueSoon) score += 18;
  const updatedAt = normalizedTimestamp(candidate.updatedAt);
  if (updatedAt) {
    const age = Math.max(0, now - updatedAt);
    if (age <= 86400000) score += 12;
    else if (age <= 7 * 86400000) score += 6;
  }
  return { priorityKey, dueDate, score, updatedAt };
}

function buildTodayTaskPlan({ obsidianTasks = [], codexTasks = [], source = "obsidian", count = 6, todayKey = localDateKey(), generatedAt = Date.now() } = {}) {
  const normalizedSource = normalizeTaskSource(source);
  const normalizedCount = normalizeTaskCount(count);
  const candidates = [];
  if (normalizedSource !== "codex") {
    obsidianTasks.filter((task) => task && !task.done && String(task.title || "").trim()).forEach((task, index) => {
      candidates.push({ ...task, origin: "obsidian", sourceIndex: index });
    });
  }
  if (normalizedSource !== "obsidian") {
    codexTasks.filter((task) => task && String(task.title || "").trim()).forEach((task, index) => {
      candidates.push({ ...task, origin: "codex", sourceIndex: index });
    });
  }

  const seen = new Set();
  const ranked = candidates.map((candidate) => ({ candidate, ...scoreCandidate(candidate, todayKey, generatedAt) }))
    .filter(({ candidate }) => {
      const key = String(candidate.title).replace(/\s+/g, " ").trim().toLocaleLowerCase();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => b.score - a.score || b.updatedAt - a.updatedAt || a.candidate.sourceIndex - b.candidate.sourceIndex)
    .slice(0, normalizedCount)
    .map(({ candidate, priorityKey, dueDate }, index) => ({
      id: `${candidate.origin}:${candidate.origin === "obsidian" ? candidate.file || index : candidate.id || index}:${String(candidate.title).slice(0, 80)}`,
      // Preserve the scan id for both sources.  For Obsidian it identifies
      // the exact Markdown checkbox (file plus byte offset) to update.
      originId: String(candidate.id || ""),
      origin: candidate.origin,
      title: String(candidate.title).replace(/\s+/g, " ").trim(),
      file: candidate.origin === "obsidian" ? String(candidate.file || "") : "",
      priority: priorityKey,
      priorityLabel: PRIORITY[priorityKey].label,
      dueDate,
      done: false,
    }));

  return { version: 1, date: todayKey, source: normalizedSource, requestedCount: normalizedCount, generatedAt, items: ranked };
}

module.exports = { PRIORITY, normalizeTaskSource, normalizeTaskCount, localDateKey, buildTodayTaskPlan };
