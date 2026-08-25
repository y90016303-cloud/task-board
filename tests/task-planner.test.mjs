import test from "node:test";
import assert from "node:assert/strict";
import planner from "../desktop/task-planner.cjs";

const { buildTodayTaskPlan, normalizeTaskCount, normalizeTaskSource } = planner;

test("today task planner respects source and requested count", () => {
  const plan = buildTodayTaskPlan({
    source: "both",
    count: 3,
    todayKey: "2026-08-13",
    generatedAt: Date.parse("2026-08-13T09:00:00"),
    obsidianTasks: [
      { id: "1", title: "整理普通笔记", file: "Daily.md", done: false },
      { id: "2", title: "重要：完成实验报告", file: "Projects.md", done: false },
      { id: "3", title: "已完成事项", file: "Daily.md", done: true },
    ],
    codexTasks: [
      { title: "[P0] 修复今日发布阻塞", updatedAt: Date.parse("2026-08-13T08:00:00") },
      { title: "紧急处理构建失败", updatedAt: Date.parse("2026-08-12T08:00:00") },
    ],
  });

  assert.equal(plan.items.length, 3);
  assert.deepEqual(plan.items.map((item) => item.priority), ["critical", "urgent", "important"]);
  assert.deepEqual(plan.items.map((item) => item.origin), ["codex", "codex", "obsidian"]);
});

test("today task planner recognises due dates and removes duplicate titles", () => {
  const plan = buildTodayTaskPlan({
    source: "all",
    count: 20,
    todayKey: "2026-08-13",
    generatedAt: Date.parse("2026-08-13T09:00:00"),
    obsidianTasks: [
      { title: "提交材料 📅 2026-08-13", file: "Daily.md", done: false },
      { title: "重复任务", file: "One.md", done: false },
    ],
    codexTasks: [{ title: "重复任务", updatedAt: Date.parse("2026-08-13T08:00:00") }],
  });

  assert.equal(plan.source, "both");
  assert.equal(plan.requestedCount, 20);
  assert.equal(plan.items.length, 2);
  assert.equal(plan.items[0].priority, "urgent");
  assert.equal(plan.items[0].dueDate, "2026-08-13");
});

test("task planner settings are bounded", () => {
  assert.equal(normalizeTaskCount(0), 1);
  assert.equal(normalizeTaskCount(99), 20);
  assert.equal(normalizeTaskCount("8"), 8);
  assert.equal(normalizeTaskSource("all"), "both");
  assert.equal(normalizeTaskSource("unknown"), "obsidian");
});
