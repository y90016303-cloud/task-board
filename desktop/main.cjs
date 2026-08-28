const { app, BrowserWindow, ipcMain, dialog, shell, session, clipboard, screen, net } = require("electron");
const fs = require("node:fs/promises");
const fsNative = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const crypto = require("node:crypto");
const { execFile } = require("node:child_process");
const { normalizeTaskSource, normalizeTaskCount, localDateKey, buildTodayTaskPlan } = require("./task-planner.cjs");
const { getAutoLaunchState, setAutoLaunchState } = require("./auto-launch.cjs");

// Keep the unpacked Electron launcher, the EXE shortcut and the embedded page
// on one durable local profile instead of Electron's temporary default folder.
app.setName("nebula-note-dashboard");
app.setPath("userData", path.join(app.getPath("appData"), "nebula-note-dashboard"));

let mainWindow;
let petWindow;
let embedServer;
let embedUrl = "";
let vaultWatcher;
let watchedVaultPath = "";
let vaultChangeTimer;
let marketQuoteTimer;
let marketQuoteInflight;
let marketQuoteCache = { key: "", items: [], updatedAt: 0 };
const marketHistoryCache = new Map();
const marketHistoryInflight = new Map();
const miniWindows = new Map();
const widgetWindows = new Map();
let widgetStateWriteQueue = Promise.resolve();
let workerWOperationQueue = Promise.resolve();
let settingsWriteQueue = Promise.resolve();
const widgetDefaults = {
  capture: { width: 430, height: 360, title: "灵感便签" },
  calendar: { width: 430, height: 430, title: "日历与习惯" },
  tasks: { width: 560, height: 430, title: "今日任务" },
  vault: { width: 390, height: 430, title: "知识库目录" },
  focus: { width: 460, height: 430, title: "专注计时" },
  research: { width: 700, height: 430, title: "研究雷达" },
  pulse: { width: 520, height: 430, title: "开源热点" },
  briefing: { width: 440, height: 430, title: "今日资讯" },
  market: { width: 440, height: 430, title: "市场关注" },
  progress: { width: 440, height: 500, title: "微信读书书柜" },
  podcast: { width: 460, height: 430, title: "小宇宙" },
};
const widgetModules = {
  capture: "core", calendar: "core", tasks: "core", vault: "core", focus: "core",
  research: "research", pulse: "research", market: "market", progress: "reading", podcast: "podcast",
};
const petDefaults = { width: 282, height: 412 };
const defaultMarketSymbols = ["1.000001", "0.399001", "1.000300", "1.600519", "0.300750"];
const settingsFile = () => path.join(app.getPath("userData"), "settings.json");
const userDataRoot = () => app.getPath("userData");
const userModuleDataDir = () => path.join(userDataRoot(), "modules");
const userCacheDir = () => path.join(userDataRoot(), "cache");
const builtinModules = Object.freeze({
  core: { title: "Nebula Core", required: true, description: "窗口、桌面组件、本地数据与 Obsidian 审核流程" },
  research: { title: "科研雷达", defaultEnabled: true, description: "论文、GitHub 与 Hugging Face 热点" },
  market: { title: "市场关注", defaultEnabled: true, description: "自选行情、K 线与数据源适配" },
  reading: { title: "阅读书架", defaultEnabled: true, description: "微信读书与阅读进度" },
  english: { title: "英语角", defaultEnabled: true, description: "单词、句子、新闻与学习进度" },
  podcast: { title: "小宇宙", defaultEnabled: true, description: "节目 URL 与播放入口" },
  pet: { title: "Lumpa 桌宠", defaultEnabled: true, description: "独立桌宠窗口与状态" },
  agent: { title: "本地自动化", defaultEnabled: false, description: "未来按需启动；默认不常驻、不读取隐私" },
});
const localPage = path.join(__dirname, "dist", "index.html");
const bridgeScriptFile = path.join(__dirname, "page-bridge.js");
const petPage = path.join(__dirname, "pet.html");

if (!process.env.NEBULA_CAPTURE_PATH) {
  const hasInstanceLock = app.requestSingleInstanceLock();
  if (!hasInstanceLock) app.quit();
  else app.on("second-instance", () => { if (mainWindow && !mainWindow.isDestroyed()) { mainWindow.show(); mainWindow.focus(); } });
}

function normalizeSettings(value = {}) {
  const enabledModules = {};
  for (const [id, module] of Object.entries(builtinModules)) {
    enabledModules[id] = module.required ? true : value.modules?.[id]?.enabled ?? Boolean(module.defaultEnabled);
  }
  return {
    schemaVersion: 2,
    vaultPath: "",
    theme: "#a9d8ff",
    taskSource: "obsidian",
    taskAutoCount: 6,
    // Initial interests come from the user's stated research scope. They are
    // editable local preferences, never a claim inferred from private notes.
    researchInterests: ["artificial intelligence", "computer vision", "medical imaging", "bioinformatics"],
    // All content refresh cadences are stored in minutes so the scheduler can
    // compare them consistently.  The UI may present the same value as
    // minutes, hours or days.
    refreshSchedule: {
      papers: 1440,
      hotspots: 60,
      news: 180,
      lastRun: {},
      ...(value.refreshSchedule || {}),
      lastRun: { ...(value.refreshSchedule?.lastRun || {}) },
    },
    layouts: {},
    connectors: {},
    ...value,
    modules: Object.fromEntries(Object.entries(builtinModules).map(([id, module]) => [id, {
      enabled: enabledModules[id],
      required: Boolean(module.required),
      updatedAt: value.modules?.[id]?.updatedAt || 0,
    }])),
  };
}

async function ensureUserDataLayout() {
  await Promise.all([
    fs.mkdir(userDataRoot(), { recursive: true }),
    fs.mkdir(userModuleDataDir(), { recursive: true }),
    fs.mkdir(userCacheDir(), { recursive: true }),
    ...Object.keys(builtinModules).map((id) => fs.mkdir(path.join(userModuleDataDir(), id), { recursive: true })),
  ]);
}

async function readSettings() {
  try { return normalizeSettings(JSON.parse(await fs.readFile(settingsFile(), "utf8"))); }
  catch (error) {
    // An interrupted legacy write must never silently look like a valid
    // disconnected profile. Preserve it for recovery, then let the next
    // serialized save create a clean settings file.
    try {
      const raw = await fs.readFile(settingsFile(), "utf8");
      if (raw.trim()) await fs.copyFile(settingsFile(), `${settingsFile()}.corrupt-${Date.now()}.json`);
    } catch {}
    return normalizeSettings();
  }
}

async function writeSettings(next, { broadcast = true } = {}) {
  const normalized = normalizeSettings(next);
  const write = async () => {
    const file = settingsFile();
    const temp = `${file}.${process.pid}.${crypto.randomUUID()}.tmp`;
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(temp, JSON.stringify(normalized, null, 2), "utf8");
    let renameError;
    for (let attempt = 0; attempt < 7; attempt += 1) {
      try { await fs.rename(temp, file); renameError = undefined; break; }
      catch (error) {
        renameError = error;
        if (!["EPERM", "EBUSY", "EACCES"].includes(error?.code) || attempt === 6) break;
        await new Promise((resolve) => setTimeout(resolve, 35 * (attempt + 1)));
      }
    }
    if (renameError) {
      try { await fs.unlink(temp); } catch {}
      throw renameError;
    }
  };
  // Timers, login completion and card refreshes may all save at once.
  // Queue + atomic rename prevents a partial JSON file from resetting every
  // local connection to “未连接”.
  settingsWriteQueue = settingsWriteQueue.then(write, write);
  await settingsWriteQueue;
  if (broadcast) broadcastToNebulaWindows("settings:changed", normalized);
  return normalized;
}

async function listModules() {
  const settings = await readSettings();
  return Object.entries(builtinModules).map(([id, definition]) => ({
    id,
    ...definition,
    enabled: Boolean(settings.modules?.[id]?.enabled),
    dataDirectory: path.join(userModuleDataDir(), id),
  }));
}

async function setModuleEnabled(id, enabled) {
  if (!builtinModules[id]) throw new Error("未知模块");
  if (builtinModules[id].required && !enabled) throw new Error("核心模块不能关闭");
  const settings = await readSettings();
  return writeSettings({
    ...settings,
    modules: { ...(settings.modules || {}), [id]: { ...(settings.modules?.[id] || {}), enabled: Boolean(enabled), updatedAt: Date.now() } },
  });
}

// BrowserWindow can be destroyed between isDestroyed() and webContents.send()
// when a login/web popup is closed.  A notification must never terminate the
// desktop process, so broadcasts are explicitly best-effort.
function broadcastToNebulaWindows(channel, payload) {
  for (const target of BrowserWindow.getAllWindows()) {
    try {
      if (!target.isDestroyed() && !target.webContents.isDestroyed()) {
        target.webContents.send(channel, payload);
      }
    } catch {
      // A window disappeared during this iteration; the remaining widgets
      // still receive the event and the next settings read is authoritative.
    }
  }
}

function watchVault(vaultPath) {
  if (vaultWatcher) { try { vaultWatcher.close(); } catch {} vaultWatcher = undefined; }
  watchedVaultPath = "";
  if (!vaultPath) return;
  try {
    vaultWatcher = fsNative.watch(vaultPath, { recursive: true }, (_event, filename) => {
      if (!filename || !String(filename).toLowerCase().endsWith(".md")) return;
      clearTimeout(vaultChangeTimer);
      vaultChangeTimer = setTimeout(() => broadcastToNebulaWindows("vault:changed", { vaultPath, file: String(filename) }), 350);
    });
    watchedVaultPath = vaultPath;
  } catch {
    // Some network/sync folders do not support recursive watching. The renderer
    // retains its periodic scan fallback for those folders.
  }
}

function clampNumber(value, min, max, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
}

function normalizePetState(value = {}) {
  const x = clampNumber(value.x, -10000, 10000, undefined);
  const y = clampNumber(value.y, -10000, 10000, undefined);
  return {
    version: 1,
    name: String(value.name || "Lumpa").replace(/[\r\n]+/g, " ").trim().slice(0, 24) || "Lumpa",
    scale: clampNumber(value.scale, 0.72, 1.35, 1),
    opacity: clampNumber(value.opacity, 0.45, 1, 1),
    fullness: Math.round(clampNumber(value.fullness, 0, 100, 72)),
    lastFed: Math.max(0, Math.trunc(clampNumber(value.lastFed, 0, Number.MAX_SAFE_INTEGER, 0))),
    compact: Boolean(value.compact),
    locked: Boolean(value.locked),
    ...(Number.isFinite(x) ? { x: Math.round(x) } : {}),
    ...(Number.isFinite(y) ? { y: Math.round(y) } : {}),
  };
}

async function readPetState() {
  return normalizePetState((await readSettings()).pet);
}

async function savePetState(patch = {}) {
  const settings = await readSettings();
  const pet = normalizePetState({ ...normalizePetState(settings.pet), ...patch });
  // Moving or styling a pet must not reload the dashboard: positions are
  // persisted for the pet window only and do not alter dashboard content.
  await writeSettings({ ...settings, pet }, { broadcast: false });
  return pet;
}

function petBounds(state) {
  return {
    width: state.compact ? 222 : petDefaults.width,
    height: state.compact ? 310 : petDefaults.height,
  };
}

function broadcastPetState(state) {
  if (petWindow && !petWindow.isDestroyed()) petWindow.webContents.send("pet:state-changed", state);
}

function resizePetWindow(state) {
  if (!petWindow || petWindow.isDestroyed()) return;
  const current = petWindow.getBounds();
  petWindow.setBounds({ ...current, ...petBounds(state) });
}

async function createPetWindow() {
  if (petWindow && !petWindow.isDestroyed()) {
    petWindow.showInactive();
    return { open: true, ...(await readPetState()) };
  }
  const state = await readPetState();
  const bounds = petBounds(state);
  const savedPosition = {
    ...(Number.isFinite(state.x) ? { x: state.x } : {}),
    ...(Number.isFinite(state.y) ? { y: state.y } : {}),
  };
  const window = new BrowserWindow({
    ...bounds,
    ...savedPosition,
    transparent: true,
    frame: false,
    resizable: false,
    movable: !state.locked,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
    backgroundColor: "#00000000",
    title: "Lumpa",
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, nodeIntegration: false },
  });
  petWindow = window;
  window.setAlwaysOnTop(true, "floating");
  window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  let saveTimer;
  const persistPosition = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const position = window.getBounds();
      savePetState({ x: position.x, y: position.y }).catch(console.error);
    }, 180);
  };
  window.on("move", persistPosition);
  window.on("closed", () => {
    clearTimeout(saveTimer);
    if (petWindow === window) petWindow = undefined;
  });
  window.webContents.on("did-finish-load", async () => {
    broadcastPetState(state);
    if (process.env.NEBULA_CAPTURE_PET && process.env.NEBULA_CAPTURE_PATH) {
      await new Promise((resolve) => setTimeout(resolve, 700));
      const image = await window.webContents.capturePage();
      await fs.writeFile(process.env.NEBULA_CAPTURE_PATH, image.toPNG());
      app.quit();
    }
  });
  await window.loadFile(petPage);
  window.showInactive();
  return { open: true, ...state };
}

async function showPetSettings() {
  await createPetWindow();
  if (petWindow && !petWindow.isDestroyed()) {
    petWindow.showInactive();
    petWindow.webContents.send("pet:open-settings");
  }
  return true;
}

function isPetWindowSender(event) {
  return Boolean(petWindow && !petWindow.isDestroyed() && BrowserWindow.fromWebContents(event.sender) === petWindow);
}

const petPhrases = [
  "先完成最小的一步，我们就已经在前进啦。",
  "写下一句实验假设，今天就有了一个好开始。",
  "要不要先整理一条输入到 Obsidian Inbox？",
  "专注二十五分钟，然后回来和我击个掌。",
];

async function performPetAction(payload = {}) {
  const type = String(payload?.type || "");
  const current = await readPetState();
  if (type === "close") {
    if (petWindow && !petWindow.isDestroyed()) petWindow.close();
    return { state: current, closed: true };
  }
  if (type === "talk") return { state: current, message: petPhrases[Math.floor(Math.random() * petPhrases.length)] };
  if (type === "feed") {
    const state = await savePetState({ fullness: 100, lastFed: Date.now() });
    broadcastPetState(state);
    return { state, message: "谢谢你的投喂！我已经元气满满啦。" };
  }
  if (type === "toggle-lock") {
    const state = await savePetState({ locked: !current.locked });
    if (petWindow && !petWindow.isDestroyed()) petWindow.setMovable(!state.locked);
    broadcastPetState(state);
    return { state };
  }
  if (type === "toggle-compact") {
    const state = await savePetState({ compact: !current.compact });
    resizePetWindow(state);
    broadcastPetState(state);
    return { state };
  }
  if (type === "set-display") {
    const state = await savePetState({
      scale: clampNumber(payload.scale, 0.72, 1.35, current.scale),
      opacity: clampNumber(payload.opacity, 0.45, 1, current.opacity),
    });
    broadcastPetState(state);
    return { state };
  }
  throw new Error("Unsupported pet action");
}

async function ensureEmbedIdentity() {
  const settings = await readSettings();
  if (settings.embedToken) return settings.embedToken;
  const embedToken = crypto.randomBytes(18).toString("hex");
  await writeSettings({ ...settings, embedToken });
  return embedToken;
}

function sendJson(response, status, body) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  response.end(JSON.stringify(body));
}

async function rpc(action, payload = {}) {
  if (action === "settings:get") return { ...(await readSettings()), embedUrl };
  if (action === "settings:set") return writeSettings({ ...(await readSettings()), ...(payload || {}) });
  if (action === "auto-launch:get") return getAutoLaunchState(app);
  if (action === "auto-launch:set") return setAutoLaunchState(app, payload.enabled);
  if (action === "vault:scan") return scanVault(payload.vaultPath || (await readSettings()).vaultPath);
  if (action === "codex:scan") return scanCodexTasks(payload.codexPath || (await readSettings()).codexPath);
  if (action === "tasks:generate") return generateTodayTasks(payload);
  if (action === "review:list") return (await readSettings()).reviewInbox || [];
  if (action === "review:replace") return writeSettings({ ...(await readSettings()), reviewInbox: Array.isArray(payload.items) ? payload.items : [] });
  if (action === "feed:fetch") return fetchFeed(payload);
  if (action === "papers:fetch") return fetchPapers(payload);
  if (action === "research:refresh") return syncResearchRadar(payload);
  if (action === "research:get") {
    const context = ["obsidian", "codex"].includes(payload.context) ? payload.context : "both";
    return connectorRecord(context === "both" ? "research:radar" : `research:radar:${context}`);
  }
  if (action === "market:fetch") return (await getMarketSnapshot(payload)).items;
  if (action === "market:snapshot") return getMarketSnapshot(payload);
  if (action === "market:history") return fetchMarketHistory(payload);
  if (action === "market:search") return searchMarketSymbols(payload);
  if (action === "market:watchlist:set") return setMarketWatchlist(payload.symbols);
  if (action === "vault:capture") return captureToVault(payload.vaultPath, payload.text);
  if (action === "pet:open") return createPetWindow();
  if (action === "pet:settings") return showPetSettings();
  if (action === "pet:state") return readPetState();
  if (action === "widget:open") return createWidgetWindow(payload.id);
  if (action === "widget:desktop") return pinWidgetToDesktop(payload.id);
  if (action === "widget:workerw") return pinWidgetToWorkerW(payload.id);
  if (action === "widget:open-all") { for (const id of Object.keys(widgetDefaults)) await createWidgetWindow(id); return true; }
  if (action === "widget:list") return Object.entries(widgetDefaults).map(([id, value]) => ({ id, ...value }));
  throw new Error("不支持的本地网页操作");
}

async function startEmbedServer() {
  const token = await ensureEmbedIdentity();
  const indexHtml = await fs.readFile(localPage, "utf8");
  const routes = new Map([
    ["/app/globals.css", path.join(__dirname, "..", "src", "app", "globals.css")],
    ["/desktop/dist/local-entry.js", path.join(__dirname, "dist", "local-entry.js")],
    ["/desktop/web-shim.js", path.join(__dirname, "web-shim.js")],
    ["/desktop/page-bridge.js", bridgeScriptFile],
  ]);
  embedServer = http.createServer(async (request, response) => {
    try {
      const url = new URL(request.url, "http://127.0.0.1");
      if (request.method === "GET" && url.pathname === "/") {
        const html = indexHtml
          .replace('href="../../app/globals.css"', 'href="/app/globals.css"')
          .replace('src="./local-entry.js"', 'src="/desktop/dist/local-entry.js"')
          .replace("</body>", '<script src="/desktop/web-shim.js"></script><script src="/desktop/page-bridge.js"></script></body>');
        response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Content-Security-Policy": "frame-ancestors 'self' app://obsidian.md obsidian://*" });
        response.end(html); return;
      }
      if (request.method === "GET" && routes.has(url.pathname)) {
        const file = routes.get(url.pathname);
        const type = file.endsWith(".css") ? "text/css" : "text/javascript";
        response.writeHead(200, { "Content-Type": `${type}; charset=utf-8`, "Cache-Control": "no-store" });
        response.end(await fs.readFile(file)); return;
      }
      if (request.method === "POST" && url.pathname === "/api/rpc") {
        if (url.searchParams.get("token") !== token) { sendJson(response, 403, { error: "无效的本地访问令牌" }); return; }
        let raw = "";
        for await (const chunk of request) { raw += chunk; if (raw.length > 1_000_000) throw new Error("请求过大"); }
        const { action, payload } = JSON.parse(raw || "{}");
        sendJson(response, 200, { data: await rpc(action, payload) }); return;
      }
      response.writeHead(404); response.end("Not found");
    } catch (error) { sendJson(response, 500, { error: error.message || "本地服务错误" }); }
  });
  await new Promise((resolve, reject) => { embedServer.once("error", reject); embedServer.listen(34771, "127.0.0.1", resolve); });
  embedUrl = `http://127.0.0.1:34771/?token=${token}`;
  return embedUrl;
}

function saveWidgetState(id, patch) {
  const operation = widgetStateWriteQueue.then(async () => {
    const settings = await readSettings();
    const widgets = { ...(settings.widgets || {}) };
    widgets[id] = { ...(widgets[id] || {}), ...patch };
    // Moving, resizing or pinning a widget is window state, not a dashboard
    // configuration change. A global broadcast reloads every surface and is
    // the source of the visible flash while attaching to the desktop layer.
    await writeSettings({ ...settings, widgets }, { broadcast: false });
    return widgets[id];
  });
  widgetStateWriteQueue = operation.catch(() => {});
  return operation;
}

function widgetBoundsOverlap(a, b, gap = 16) {
  return a.x < b.x + b.width + gap
    && a.x + a.width + gap > b.x
    && a.y < b.y + b.height + gap
    && a.y + a.height + gap > b.y;
}

function widgetPlacement(id, width, height, settings, saved = {}) {
  const liveBounds = [...widgetWindows.entries()]
    .filter(([otherId, window]) => otherId !== id && window && !window.isDestroyed())
    .map(([, window]) => window.getBounds());
  const savedPosition = Number.isFinite(saved.x) && Number.isFinite(saved.y)
    ? { x: Number(saved.x), y: Number(saved.y), width, height }
    : null;
  const duplicatesLivePosition = savedPosition && liveBounds.some((bounds) => (
    Math.abs(bounds.x - savedPosition.x) < 18 && Math.abs(bounds.y - savedPosition.y) < 18
  ));
  if (savedPosition && !duplicatesLivePosition) return { x: savedPosition.x, y: savedPosition.y };

  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const workArea = display.workArea;
  const occupied = [...liveBounds];
  for (const [otherId, value] of Object.entries(settings.widgets || {})) {
    if (otherId === id || !Number.isFinite(value?.x) || !Number.isFinite(value?.y)) continue;
    occupied.push({
      x: Number(value.x),
      y: Number(value.y),
      width: Math.max(280, Number(value.width) || widgetDefaults[otherId]?.width || 400),
      height: Math.max(220, Number(value.height) || widgetDefaults[otherId]?.height || 340),
    });
  }

  const margin = 18;
  const stepX = Math.max(52, Math.min(110, Math.round(width / 3)));
  const stepY = Math.max(52, Math.min(110, Math.round(height / 3)));
  const right = workArea.x + Math.max(0, workArea.width - width - margin);
  const bottom = workArea.y + Math.max(0, workArea.height - height - margin);
  for (let y = workArea.y + margin; y <= bottom; y += stepY) {
    for (let x = workArea.x + margin; x <= right; x += stepX) {
      const candidate = { x, y, width, height };
      if (!occupied.some((bounds) => widgetBoundsOverlap(candidate, bounds))) return { x, y };
    }
  }

  const offset = widgetWindows.size * 28;
  return {
    x: workArea.x + margin + (offset % Math.max(1, workArea.width - width - margin * 2)),
    y: workArea.y + margin + (offset % Math.max(1, workArea.height - height - margin * 2)),
  };
}

function queueWorkerWOperation(operation) {
  const task = workerWOperationQueue.then(operation, operation);
  workerWOperationQueue = task.catch(() => {});
  return task;
}

function nativeWindowHandle(window) {
  const buffer = window.getNativeWindowHandle();
  return process.arch === "x64" ? buffer.readBigUInt64LE(0).toString() : String(buffer.readUInt32LE(0));
}

function runWorkerW(action, window, bounds) {
  if (process.platform !== "win32") return Promise.reject(new Error("桌面固定仅支持 Windows"));
  const script = path.join(__dirname, "workerw.ps1");
  const args = ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script, "-Action", action, "-Hwnd", nativeWindowHandle(window), "-X", String(bounds.x), "-Y", String(bounds.y), "-Width", String(bounds.width), "-Height", String(bounds.height)];
  return new Promise((resolve, reject) => execFile("powershell.exe", args, { windowsHide: true, timeout: 10000 }, (error, stdout, stderr) => error ? reject(new Error(stderr || error.message)) : resolve(stdout.trim())));
}

function setDesktopPinned(id, window, pinned) {
  return queueWorkerWOperation(async () => {
    if (!window || window.isDestroyed()) throw new Error("Widget window is unavailable");
    const bounds = window.getBounds();
    if (pinned) {
      await runWorkerW("attach", window, bounds);
      window.setAlwaysOnTop(false);
      window.setSkipTaskbar(true);
    } else {
      await runWorkerW("detach", window, bounds);
      window.setBounds(bounds);
    }
    window.setMovable(true);
    window.setResizable(true);
    await saveWidgetState(id, { ...bounds, desktopPinned: pinned, locked: false });
    if (pinned && !window.isDestroyed()) window.showInactive();
    return { desktopPinned: pinned };
  });
}

async function setFloatingPinned(id, window, pinned) {
  if (pinned) {
    const settings = await readSettings();
    if (settings.widgets?.[id]?.desktopPinned) await setDesktopPinned(id, window, false);
  }
  window.setAlwaysOnTop(pinned, pinned ? "floating" : "normal");
  window.setVisibleOnAllWorkspaces(pinned, { visibleOnFullScreen: false });
  window.setSkipTaskbar(true);
  if (pinned) window.showInactive();
  await saveWidgetState(id, { ...window.getBounds(), floatingPinned: pinned, desktopPinned: false });
  return { floatingPinned: pinned, desktopPinned: false };
}

async function createWidgetWindow(id, { showOnReady = true } = {}) {
  if (!widgetDefaults[id]) throw new Error("未知桌面组件");
  const moduleId = widgetModules[id] || "core";
  const settingsForModule = await readSettings();
  if (!settingsForModule.modules?.[moduleId]?.enabled) throw new Error("该组件所属模块未启用");
  const existing = widgetWindows.get(id);
  if (existing && !existing.isDestroyed()) {
    if (showOnReady) { existing.show(); existing.focus(); }
    return true;
  }
  const settings = await readSettings();
  const saved = settings.widgets?.[id] || {};
  const defaults = widgetDefaults[id];
  const bounds = {
    width: Math.max(280, Number(saved.width) || defaults.width),
    height: Math.max(220, Number(saved.height) || defaults.height),
  };
  Object.assign(bounds, widgetPlacement(id, bounds.width, bounds.height, settings, saved));
  const locked = Boolean(saved.locked);
  const widgetWindow = new BrowserWindow({
    ...bounds,
    minWidth: 280,
    minHeight: 220,
    transparent: true,
    frame: false,
    show: false,
    resizable: !locked,
    movable: !locked,
    alwaysOnTop: Boolean(saved.floatingPinned),
    skipTaskbar: true,
    backgroundColor: "#00000000",
    title: `Nebula · ${defaults.title}`,
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, nodeIntegration: false },
  });
  widgetWindows.set(id, widgetWindow);
  widgetWindow.setVisibleOnAllWorkspaces(Boolean(saved.floatingPinned), { visibleOnFullScreen: false });
  widgetWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedWebUrl(url)) openMiniWeb(url);
    else if (/^(obsidian|zotero):/i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  let saveTimer;
  const persistBounds = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => saveWidgetState(id, widgetWindow.getBounds()).catch(console.error), 180);
  };
  widgetWindow.on("move", persistBounds);
  widgetWindow.on("resize", persistBounds);
  widgetWindow.on("closed", () => widgetWindows.delete(id));
  let firstLoadSettled = false;
  let resolveFirstLoad;
  let rejectFirstLoad;
  const firstLoadReady = new Promise((resolve, reject) => {
    resolveFirstLoad = resolve;
    rejectFirstLoad = reject;
  });
  widgetWindow.webContents.on("did-finish-load", async () => {
    try {
      const bridgeScript = await fs.readFile(bridgeScriptFile, "utf8");
      await widgetWindow.webContents.executeJavaScript(bridgeScript);
      const latestSettings = await readSettings();
      const latestSaved = latestSettings.widgets?.[id] || saved;
      if (latestSaved.floatingPinned) await setFloatingPinned(id, widgetWindow, true);
      if (latestSaved.desktopPinned) {
        try { await setDesktopPinned(id, widgetWindow, true); }
        catch (error) { console.error("Nebula WorkerW restore failed:", error); await saveWidgetState(id, { desktopPinned: false }); }
      }
      if (showOnReady && !latestSaved.floatingPinned && !latestSaved.desktopPinned) widgetWindow.showInactive();
      if (!firstLoadSettled) {
        firstLoadSettled = true;
        resolveFirstLoad(true);
      }
      if (process.env.NEBULA_CAPTURE_WIDGET === id && process.env.NEBULA_CAPTURE_PATH) {
        if (process.env.NEBULA_CAPTURE_STATE === "focus-settings") {
          await widgetWindow.webContents.executeJavaScript(`new Promise((resolve) => {
            const startedAt = Date.now();
            const openWhenReady = () => {
              const trigger = document.body.classList.contains("nebula-widget-mode")
                ? document.querySelector(".focus-settings-trigger")
                : null;
              if (trigger) { trigger.click(); resolve(true); return; }
              if (Date.now() - startedAt > 7000) { resolve(false); return; }
              setTimeout(openWhenReady, 50);
            };
            openWhenReady();
          })`);
        }
        if (process.env.NEBULA_CAPTURE_STATE === "desktop-pin") {
          await setDesktopPinned(id, widgetWindow, true);
          const parentClass = await runWorkerW("status", widgetWindow, widgetWindow.getBounds());
          if (!["WorkerW", "Progman"].includes(parentClass)) throw new Error(`组件未进入桌面层：${parentClass || "no parent"}`);
          await fs.writeFile(`${process.env.NEBULA_CAPTURE_PATH}.json`, JSON.stringify({ parentClass, desktopPinned: true }, null, 2), "utf8");
        }
        await new Promise((resolve) => setTimeout(resolve, 900));
        const image = await widgetWindow.webContents.capturePage();
        await fs.writeFile(process.env.NEBULA_CAPTURE_PATH, image.toPNG());
        if (process.env.NEBULA_CAPTURE_STATE === "desktop-pin") {
          await setDesktopPinned(id, widgetWindow, false);
        }
        app.quit();
      }
    } catch (error) {
      console.error("Nebula widget bridge failed:", error);
      if (!firstLoadSettled) {
        firstLoadSettled = true;
        rejectFirstLoad(error);
      }
      if (process.env.NEBULA_CAPTURE_PATH) {
        await fs.writeFile(`${process.env.NEBULA_CAPTURE_PATH}.error.txt`, String(error?.stack || error), "utf8").catch(() => {});
        app.quit();
      }
    }
  });
  await widgetWindow.loadFile(localPage, { query: { widget: id } });
  await firstLoadReady;
  return true;
}

async function pinWidgetToDesktop(id) {
  await createWidgetWindow(id, { showOnReady: false });
  const widgetWindow = widgetWindows.get(id);
  if (!widgetWindow || widgetWindow.isDestroyed()) throw new Error("组件窗口创建失败");
  return setFloatingPinned(id, widgetWindow, true);
}

async function pinWidgetToWorkerW(id) {
  await createWidgetWindow(id, { showOnReady: false });
  const widgetWindow = widgetWindows.get(id);
  if (!widgetWindow || widgetWindow.isDestroyed()) throw new Error("组件窗口创建失败");
  await setFloatingPinned(id, widgetWindow, false);
  return setDesktopPinned(id, widgetWindow, true);
}

function inside(root, target) {
  const relative = path.relative(path.resolve(root), path.resolve(target));
  return relative && !relative.startsWith("..") && !path.isAbsolute(relative);
}

async function walkMarkdown(root, max = 250) {
  const output = [];
  async function walk(dir) {
    if (output.length >= max) return;
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      if (entry.name.startsWith(".")) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (entry.isFile() && entry.name.toLowerCase().endsWith(".md")) output.push(full);
      if (output.length >= max) return;
    }
  }
  await walk(root);
  return output;
}

async function scanVault(vaultPath) {
  if (!vaultPath) return { files: 0, tasks: [], recent: [], stats: { total: 0, done: 0, open: 0 }, activity: [], folders: [] };
  const files = await walkMarkdown(vaultPath);
  const tasks = [];
  const recent = [];
  for (const file of files) {
    const stat = await fs.stat(file);
    const content = await fs.readFile(file, "utf8");
    for (const match of content.matchAll(/^\s*- \[([ xX])\]\s+(.+)$/gm)) {
      tasks.push({ id: `${file}:${match.index}`, done: match[1].toLowerCase() === "x", title: match[2].trim(), file: path.relative(vaultPath, file) });
    }
    recent.push({ name: path.basename(file, ".md"), file: path.relative(vaultPath, file), modified: stat.mtimeMs });
  }
  recent.sort((a, b) => b.modified - a.modified);
  const now = new Date();
  const activity = Array.from({ length: 7 }, (_, index) => {
    const day = new Date(now); day.setHours(0, 0, 0, 0); day.setDate(day.getDate() - (6 - index));
    const end = new Date(day); end.setDate(end.getDate() + 1);
    return { date: day.toISOString().slice(0, 10), label: day.toLocaleDateString("zh-CN", { weekday: "short" }), value: recent.filter((note) => note.modified >= day.getTime() && note.modified < end.getTime()).length };
  });
  const folderMap = new Map();
  recent.forEach((note) => { const root = note.file.split(/[\\/]/)[0]; folderMap.set(root, (folderMap.get(root) || 0) + 1); });
  const folders = [...folderMap.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, 8);
  const done = tasks.filter((task) => task.done).length;
  return { files: files.length, tasks: tasks.slice(0, 30), recent: recent.slice(0, 12), stats: { total: tasks.length, done, open: tasks.length - done }, activity, folders };
}

async function setVaultTaskDone(vaultPath, taskId, done) {
  if (!vaultPath || !taskId) throw new Error("缺少待办或 Vault 信息");
  const separator = String(taskId).lastIndexOf(":");
  if (separator < 1) throw new Error("无效的待办标识");
  const file = String(taskId).slice(0, separator);
  const offset = Number(String(taskId).slice(separator + 1));
  if (!Number.isInteger(offset) || !inside(vaultPath, file) || path.extname(file).toLowerCase() !== ".md") throw new Error("无效的待办位置");
  const content = await fs.readFile(file, "utf8");
  const lineEnd = content.indexOf("\n", offset);
  const line = content.slice(offset, lineEnd === -1 ? content.length : lineEnd);
  if (!/^\s*- \[[ xX]\]\s+/.test(line)) throw new Error("原始待办已变化，请重新扫描");
  const nextLine = line.replace(/^(\s*- \[)[ xX](\])/, `$1${done ? "x" : " "}$2`);
  await fs.writeFile(file, `${content.slice(0, offset)}${nextLine}${content.slice(offset + line.length)}`, "utf8");
  return { file: path.relative(vaultPath, file), done: Boolean(done) };
}

async function scanCodexTasks(codexPath) {
  if (!codexPath) return { tasks: [], updatedAt: 0 };
  const indexFile = path.join(codexPath, "session_index.jsonl");
  try {
    const content = await fs.readFile(indexFile, "utf8");
    const tasks = content.split(/\r?\n/).filter(Boolean).map((line) => {
      try { return JSON.parse(line); } catch { return null; }
    }).filter(Boolean).map((row) => ({
      title: safeLine(row.thread_name),
      updatedAt: Number.isFinite(Number(row.updated_at)) ? Number(row.updated_at) : (Date.parse(row.updated_at) || 0),
    })).filter((row) => row.title).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 20);
    return { tasks, updatedAt: tasks[0]?.updatedAt || 0 };
  } catch { return { tasks: [], updatedAt: 0 }; }
}

async function generateTodayTasks({ source, count, force = false } = {}) {
  const settings = await readSettings();
  const taskSource = normalizeTaskSource(source || settings.taskSource);
  const taskAutoCount = normalizeTaskCount(count ?? settings.taskAutoCount);
  const date = localDateKey();
  const cached = settings.todayTaskPlan;
  if (!force && cached?.date === date && cached.source === taskSource && cached.requestedCount === taskAutoCount && Array.isArray(cached.items)) return cached;

  const [vault, codex] = await Promise.all([
    taskSource === "codex" ? Promise.resolve({ tasks: [] }) : scanVault(settings.vaultPath),
    taskSource === "obsidian" ? Promise.resolve({ tasks: [] }) : scanCodexTasks(settings.codexPath),
  ]);
  const plan = buildTodayTaskPlan({
    obsidianTasks: vault.tasks || [],
    codexTasks: codex.tasks || [],
    source: taskSource,
    count: taskAutoCount,
    todayKey: date,
  });
  plan.connected = { obsidian: Boolean(settings.vaultPath), codex: Boolean(settings.codexPath) };
  if (!plan.items.length) {
    const missing = taskSource === "both" ? "Obsidian 或 Codex" : taskSource === "codex" ? "Codex" : "Obsidian";
    plan.message = `没有可用于生成今日计划的任务，请先连接 ${missing} 或添加未完成任务。`;
  } else if (plan.items.length < taskAutoCount) {
    plan.message = `当前来源只有 ${plan.items.length} 条可用任务。`;
  } else {
    plan.message = `已按轻重缓急生成 ${plan.items.length} 条今日任务。`;
  }
  await writeSettings({ ...settings, taskSource, taskAutoCount, todayTaskPlan: plan });
  return plan;
}

function researchProfileKeywords(text, limit = 8) {
  const english = String(text || "").match(/[A-Za-z][A-Za-z0-9+.#/-]{2,}/g) || [];
  const chinese = String(text || "").match(/[\u4e00-\u9fff]{2,10}/g) || [];
  const stop = new Set(["obsidian", "codex", "markdown", "notes", "note", "todo", "task", "this", "that", "with", "from", "以及", "有关", "研究", "项目", "任务", "笔记", "知识库"]);
  const seen = new Set();
  return [...english, ...chinese].map((word) => safeLine(word).toLowerCase()).filter((word) => word && !stop.has(word) && !seen.has(word) && seen.add(word)).slice(0, limit);
}

async function readVaultResearchHeadings(vaultPath) {
  if (!vaultPath) return [];
  const files = await walkMarkdown(vaultPath, 160);
  const stamped = await Promise.all(files.map(async (file) => ({ file, stat: await fs.stat(file) })));
  const recent = stamped.sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs).slice(0, 18);
  const headings = [];
  for (const { file } of recent) {
    const content = await fs.readFile(file, "utf8");
    for (const line of content.split(/\r?\n/)) {
      const heading = line.match(/^#{1,3}\s+(.{3,160})$/)?.[1];
      if (heading) headings.push(safeLine(heading));
      if (headings.length >= 24) return headings;
    }
  }
  return headings;
}

function isResearchTopic(value) {
  return /artificial intelligence|\bai\b|machine learning|deep learning|computer vision|medical imag|biomedical|bioinformatic|multimodal|vision language|segmentation|\bllm\b|lightrag|gmix|s²denet|s2denet|model evaluation|evaluation|医学|影像|生物|人工智能|深度学习|计算机视觉|多模态|分割/i.test(String(value || ""));
}
async function buildResearchProfile({ vaultPath = "", codexPath = "", interests = [], context = "both" } = {}) {
  const useVault = context !== "codex";
  const useCodex = context !== "obsidian";
  const [vault, codex] = await Promise.all([scanVault(useVault ? vaultPath : ""), scanCodexTasks(useCodex ? codexPath : "")]);
  const headings = await readVaultResearchHeadings(useVault ? vaultPath : "");
  const allVaultTopics = [...headings, ...(vault.tasks || []).filter((item) => !item.done).map((item) => item.title), ...(vault.recent || []).slice(0, 10).map((item) => item.name)];
  const allCodexTopics = (codex.tasks || []).slice(0, 12).map((item) => item.title);
  const vaultTopics = allVaultTopics.filter(isResearchTopic);
  const codexTopics = allCodexTopics.filter(isResearchTopic);
  const localKeywords = researchProfileKeywords([...vaultTopics, ...codexTopics].join(" "));
  const preferenceKeywords = (Array.isArray(interests) ? interests : []).map(safeLine).filter(Boolean).slice(0, 6);
  const keywords = [...new Set([...preferenceKeywords, ...localKeywords])].slice(0, 12);
  const sources = {
    obsidian: { connected: useVault && Boolean(vaultPath), matchedTopics: vaultTopics.length, samples: vaultTopics.slice(0, 3) },
    codex: { connected: useCodex && Boolean(codexPath), matchedTopics: codexTopics.length, samples: codexTopics.slice(0, 3) },
    interests: { used: preferenceKeywords.length > 0, values: preferenceKeywords },
  };
  const summaryParts = [];
  if (vaultTopics.length) summaryParts.push(`Obsidian ${vaultTopics.length} topics`);
  if (codexTopics.length) summaryParts.push(`Codex ${codexTopics.length} tasks`);
  if (preferenceKeywords.length) summaryParts.push(`saved interests ${preferenceKeywords.length}`);
  return { version: 5, generatedAt: Date.now(), context, sources, keywords, query: keywords.join(" "), summary: summaryParts.join(" · ") || "No readable local research topics", vault: { files: vault.files || 0, openTasks: vault.stats?.open || 0, headings: headings.length, matchedTopics: vaultTopics.length }, codex: { tasks: codex.tasks?.length || 0, matchedTopics: codexTopics.length } };
}
function safeLine(value) {
  return String(value ?? "").replace(/[\r\n]+/g, " ").trim();
}

async function captureToVault(vaultPath, text) {
  const content = safeLine(text);
  if (!vaultPath) throw new Error("请先连接 Obsidian Vault");
  if (!content) throw new Error("灵感内容不能为空");
  const folder = path.join(vaultPath, "00 Inbox", "Nebula Capture");
  if (!inside(vaultPath, folder)) throw new Error("无效的写入路径");
  await fs.mkdir(folder, { recursive: true });
  const now = new Date();
  const date = now.toLocaleDateString("sv-SE");
  const time = now.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false });
  const file = path.join(folder, `${date}.md`);
  let exists = true;
  try { await fs.access(file); } catch { exists = false; }
  if (!exists) {
    await fs.writeFile(file, `---\nsource: nebula-desktop\ncreated: ${now.toISOString()}\n---\n\n# ${date} 灵感收件箱\n\n`, "utf8");
  }
  await fs.appendFile(file, `- ${time} ${content}\n`, "utf8");
  return { file: path.relative(vaultPath, file), text: content, time };
}

function marketSecid(value) {
  const input = safeLine(value).toUpperCase();
  if (/^\d{1,3}\.[A-Z0-9]{1,12}$/.test(input)) return input;
  if (/^\d{6}$/.test(input)) return `${/^[569]/.test(input) ? "1" : "0"}.${input}`;
  if (/^[A-Z]{1,6}$/.test(input)) return `105.${input}`;
  return "";
}

function normalizeMarketSymbols(symbols = []) {
  return [...new Set((Array.isArray(symbols) ? symbols : []).map(marketSecid).filter(Boolean))].slice(0, 8);
}

function marketExternalUrl(secid, symbol) {
  const market = Number(String(secid).split(".")[0]);
  if (market >= 100) return `https://quote.eastmoney.com/usstock/${encodeURIComponent(symbol)}.html`;
  return `https://quote.eastmoney.com/${market === 1 ? "sh" : "sz"}${encodeURIComponent(symbol)}.html`;
}

async function fetchMarketResource(url) {
  return net.fetch(String(url), {
    headers: {
      Accept: "application/json, text/plain, */*",
      "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.7",
      Referer: "https://quote.eastmoney.com/",
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36",
    },
    signal: AbortSignal.timeout(8000),
  });
}

// Use Electron's Chromium networking stack for public research sources.
// It follows the same proxy/TLS configuration as the desktop login windows;
// Node's global fetch can otherwise fail while the signed-in app can browse.
async function fetchPublicResource(url, headers = {}) {
  return net.fetch(String(url), {
    headers: {
      Accept: "application/json, application/atom+xml, application/rss+xml, text/xml, text/plain, */*",
      "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.7",
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36",
      ...headers,
    },
    signal: AbortSignal.timeout(15000),
  });
}

async function fetchMarket({ symbols = [] } = {}) {
  const requested = normalizeMarketSymbols(symbols);
  const secids = requested.length ? requested : defaultMarketSymbols;
  const url = new URL("https://push2.eastmoney.com/api/qt/ulist.np/get");
  url.searchParams.set("fltt", "2");
  url.searchParams.set("invt", "2");
  url.searchParams.set("fields", "f12,f13,f14,f2,f3,f4,f5,f6,f15,f16,f17,f18");
  url.searchParams.set("secids", secids.join(","));
  const response = await fetchMarketResource(url);
  if (!response.ok) throw new Error(`东方财富行情 ${response.status}`);
  const payload = await response.json();
  return (payload?.data?.diff || []).map((item) => ({
    symbol: String(item.f12 || ""), name: String(item.f14 || item.f12 || ""),
    price: Number(item.f2), changePercent: Number(item.f3), change: Number(item.f4),
    open: Number(item.f17), previousClose: Number(item.f18), high: Number(item.f15), low: Number(item.f16),
    volume: Number(item.f5), amount: Number(item.f6), secid: `${item.f13}.${item.f12}`,
    url: marketExternalUrl(`${item.f13}.${item.f12}`, String(item.f12 || "")),
  })).filter((item) => item.secid && Number.isFinite(item.price));
}

async function getMarketSnapshot({ symbols = [], force = false } = {}) {
  const normalized = normalizeMarketSymbols(symbols);
  const secids = normalized.length ? normalized : defaultMarketSymbols;
  const key = secids.join(",");
  const now = Date.now();
  if (!force && marketQuoteCache.key === key && marketQuoteCache.items.length && now - marketQuoteCache.updatedAt < 8000) {
    return { ...marketQuoteCache, stale: false, error: "", source: "eastmoney" };
  }
  if (marketQuoteInflight?.key === key) return marketQuoteInflight.promise;
  const inflight = { key, promise: null };
  inflight.promise = (async () => {
    try {
      const items = await fetchMarket({ symbols: secids });
      if (!items.length) throw new Error("行情源未返回有效数据");
      marketQuoteCache = { key, items, updatedAt: Date.now() };
      const snapshot = { ...marketQuoteCache, stale: false, error: "", source: "eastmoney" };
      broadcastToNebulaWindows("market:changed", snapshot);
      return snapshot;
    } catch (error) {
      const cached = marketQuoteCache.key === key ? marketQuoteCache : { key, items: [], updatedAt: 0 };
      const snapshot = { ...cached, stale: true, error: String(error?.message || error), source: "eastmoney" };
      broadcastToNebulaWindows("market:changed", snapshot);
      return snapshot;
    }
  })().finally(() => { if (marketQuoteInflight === inflight) marketQuoteInflight = undefined; });
  marketQuoteInflight = inflight;
  return inflight.promise;
}

async function setMarketWatchlist(symbols) {
  const marketSymbols = normalizeMarketSymbols(symbols);
  const settings = await readSettings();
  await writeSettings({ ...settings, marketSymbols }, { broadcast: false });
  marketQuoteCache = { key: "", items: [], updatedAt: 0 };
  broadcastToNebulaWindows("market:watchlist-changed", { symbols: marketSymbols });
  return marketSymbols;
}

async function searchMarketSymbols({ query = "", count = 8 } = {}) {
  const input = safeLine(query).trim();
  if (!input) return [];
  const aliases = {
    "上证指数": "1.000001", "上证": "1.000001", "深证成指": "0.399001", "深证": "0.399001",
    "沪深300": "1.000300", "创业板": "0.399006", "贵州茅台": "1.600519", "茅台": "1.600519",
    "宁德时代": "0.300750", "宁德": "0.300750", "NVDA": "105.NVDA", "AAPL": "105.AAPL", "TSLA": "105.TSLA",
  };
  const direct = aliases[input.toUpperCase()] || aliases[input] || marketSecid(input);
  if (direct) {
    const quotes = await fetchMarket({ symbols: [direct] }).catch(() => []);
    return quotes.length ? quotes : [{ secid: direct, symbol: direct.split(".").slice(1).join("."), name: input }];
  }
  const url = new URL("https://searchapi.eastmoney.com/api/suggest/get");
  url.searchParams.set("input", input);
  url.searchParams.set("type", "14");
  url.searchParams.set("count", String(Math.max(1, Math.min(8, Number(count) || 8))));
  url.searchParams.set("token", "D43BF722C8E33BDC906FB84D85E326E8");
  const response = await fetchMarketResource(url);
  if (!response.ok) throw new Error(`行情搜索 ${response.status}`);
  const payload = await response.json();
  const rows = payload?.QuotationCodeTable?.Data || [];
  return rows.map((row) => {
    const code = String(row.Code || "").toUpperCase();
    const secid = marketSecid(row.QuoteID || `${row.MktNum}.${code}` || code);
    return { secid, symbol: code, name: String(row.Name || code), url: marketExternalUrl(secid, code) };
  }).filter((item) => item.secid).slice(0, 8);
}

function decodeXml(value = "") {
  return String(value).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
}

async function fetchPapers({ query = "", count = 4 } = {}) {
  const safeQuery = safeLine(query).slice(0, 160);
  if (!safeQuery) return [];
  const maxResults = Math.max(1, Math.min(12, Number(count) || 4));
  const url = new URL("https://export.arxiv.org/api/query");
  url.searchParams.set("search_query", `all:${safeQuery}`);
  url.searchParams.set("start", "0");
  url.searchParams.set("max_results", String(maxResults));
  url.searchParams.set("sortBy", "submittedDate");
  url.searchParams.set("sortOrder", "descending");
  const response = await fetchPublicResource(url);
  if (!response.ok) throw new Error(`arXiv ${response.status}`);
  const xml = await response.text();
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map((match) => {
    const entry = match[1];
    const id = decodeXml(entry.match(/<id>([\s\S]*?)<\/id>/)?.[1] || "");
    const title = decodeXml(entry.match(/<title>([\s\S]*?)<\/title>/)?.[1] || "Untitled");
    const summary = decodeXml(entry.match(/<summary>([\s\S]*?)<\/summary>/)?.[1] || "");
    const published = decodeXml(entry.match(/<published>([\s\S]*?)<\/published>/)?.[1] || "").slice(0, 10);
    return { title, summary, published, url: id.replace(/^http:/, "https:") };
  }).filter((item) => item.url);
}

function stripRss(value = "") {
  return decodeXml(String(value).replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

function decodeSearchJson(value = "") {
  try { return JSON.parse(`"${String(value)}"`); }
  catch { return String(value).replace(/\\\//g, "/").replace(/\\"/g, '"'); }
}

function cleanSearchText(value = "") {
  return decodeSearchJson(value).replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
}

function toutiaoQueriesFromProfileQuery(query = "") {
  const normalized = String(query).toLowerCase();
  const aliases = [];
  if (normalized.includes("artificial intelligence") || normalized.includes(" ai")) aliases.push("人工智能");
  if (normalized.includes("computer vision")) aliases.push("计算机视觉");
  if (normalized.includes("medical imaging")) aliases.push("医学影像");
  if (normalized.includes("bioinformatics")) aliases.push("生物信息学");
  const raw = safeLine(query).slice(0, 80);
  return [...new Set([...aliases, raw || "人工智能"])].filter(Boolean);
}

async function fetchToutiaoSearchPage(keyword) {
  const url = new URL("https://so.toutiao.com/search");
  url.searchParams.set("keyword", keyword);
  const response = await fetchPublicResource(url, { Referer: "https://www.toutiao.com/" });
  if (!response.ok) throw new Error(`Toutiao search ${response.status}`);
  return response.text();
}

function extractToutiaoResults(html, keyword = "", limit = 3) {
  const results = [];
  const seen = new Set();
  const titlePattern = /"title":"((?:\\.|[^"\\])*)"/g;
  for (let match; (match = titlePattern.exec(html));) {
    const segment = html.slice(match.index, match.index + 10000);
    const link = segment.match(/"(?:article_url|share_url)":"((?:\\.|[^"\\])*)"/);
    if (!link) continue;
    const itemUrl = decodeSearchJson(link[1]);
    const title = cleanSearchText(match[1]);
    if (!title || !/^https?:\/\/(?:www\.)?(?:toutiao\.com|www\.toutiao\.com)\//.test(itemUrl) || seen.has(itemUrl)) continue;
    const abstract = segment.match(/"abstract":"((?:\\.|[^"\\])*)"/);
    const source = segment.match(/"source":"((?:\\.|[^"\\])*)"/);
    const published = segment.match(/"publish_time":"?(\d{10,13})"?/);
    const timestamp = Number(published?.[1] || 0);
    results.push({
      title,
      url: itemUrl,
      summary: `今日头条 · ${cleanSearchText(source?.[1] || "搜索结果")}`,
      meta: timestamp ? new Date(timestamp < 100000000000 ? timestamp * 1000 : timestamp).toLocaleString("zh-CN", { hour12: false }) : `关键词：${keyword}`,
    });
    seen.add(itemUrl);
    if (results.length >= limit) break;
  }
  return results;
}

async function fetchToutiaoNews({ query = "", count = 3 } = {}) {
  const limit = Math.max(1, Math.min(8, Number(count) || 3));
  const results = [];
  const seen = new Set();
  const queries = toutiaoQueriesFromProfileQuery(query);
  for (const keyword of queries) {
    try {
      const html = await fetchToutiaoSearchPage(keyword);
      // One top article per keyword preserves the connection to each part of the local research profile.
      const items = extractToutiaoResults(html, keyword, 1);
      for (const item of items) {
        if (seen.has(item.url)) continue;
        results.push(item);
        seen.add(item.url);
        if (results.length >= limit) return results;
      }
    } catch {}
  }
  if (!results.length) throw new Error("Toutiao search returned no readable articles");
  return results;
}
async function fetchNews({ query = "", count = 3 } = {}) {
  // Personal briefing only uses the user-selected Toutiao source; it never sends the local profile to another news provider.
  return fetchToutiaoNews({ query: safeLine(query).slice(0, 160) || "人工智能", count });
}
async function fetchMarketHistory({ secid = "1.000001", limit = 120, period = "daily", force = false } = {}) {
  const safeSecid = marketSecid(secid) || "1.000001";
  const klt = ({ daily: "101", weekly: "102", monthly: "103" })[period] || "101";
  const safeLimit = Math.max(20, Math.min(240, Number(limit) || 120));
  const cacheKey = `${safeSecid}:${klt}:${safeLimit}`;
  const cached = marketHistoryCache.get(cacheKey);
  if (!force && cached && Date.now() - cached.updatedAt < 60000) return cached.items;
  if (marketHistoryInflight.has(cacheKey)) return marketHistoryInflight.get(cacheKey);
  const url = new URL("https://push2his.eastmoney.com/api/qt/stock/kline/get");
  Object.entries({ secid: safeSecid, klt, fqt: "1", lmt: String(safeLimit), end: "20500101", iscca: "1", fields1: "f1,f2,f3,f4,f5,f6,f7,f8", fields2: "f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61" }).forEach(([key, value]) => url.searchParams.set(key, value));
  const request = (async () => {
    try {
      const response = await fetchMarketResource(url);
      if (!response.ok) throw new Error(`东方财富历史行情 ${response.status}`);
      const payload = await response.json();
      const items = (payload?.data?.klines || []).map((line) => {
        const [date, open, close, high, low, volume, amount] = String(line).split(",");
        return { date, open: Number(open), close: Number(close), high: Number(high), low: Number(low), volume: Number(volume), amount: Number(amount) };
      }).filter((item) => [item.open, item.close, item.high, item.low].every(Number.isFinite));
      if (!items.length) throw new Error("历史行情为空");
      marketHistoryCache.set(cacheKey, { items, updatedAt: Date.now() });
      return items;
    } catch (error) {
      if (cached?.items?.length) return cached.items;
      throw error;
    } finally {
      marketHistoryInflight.delete(cacheKey);
    }
  })();
  marketHistoryInflight.set(cacheKey, request);
  return request;
}

function startMarketQuoteTimer() {
  clearInterval(marketQuoteTimer);
  const refresh = async () => {
    const settings = await readSettings();
    await getMarketSnapshot({ symbols: settings.marketSymbols || [], force: true });
  };
  refresh().catch(() => {});
  marketQuoteTimer = setInterval(() => refresh().catch(() => {}), 10000);
}

function isAllowedWebUrl(url) {
  try { return ["http:", "https:"].includes(new URL(url).protocol); }
  catch { return false; }
}

function openMiniWeb(url) {
  if (!isAllowedWebUrl(url)) throw new Error("只允许打开网页地址");
  const hostname = new URL(url).hostname.toLowerCase();
  const serviceId = hostname.includes("github.com") ? "github" : hostname.includes("huggingface.co") ? "huggingface" : hostname.includes("toutiao.com") ? "toutiao" : hostname.includes("xiaoyuzhoufm.com") ? "xiaoyuzhou" : `web:${hostname}`;
  // A login transition is recorded locally before the sign-in window opens.
  // No card treats the presence of this window as a successful data sync.
  commitConnectorRecord(serviceId, { state: "logging-in", lastAttemptAt: Date.now(), lastError: "" }).catch(() => {});
  // Keep every Toutiao subdomain in one persistent browser session.  Search,
  // article and homepage hosts otherwise receive separate cookie jars and
  // make the user sign in again after each jump.
  const sessionHost = hostname.endsWith("toutiao.com") ? "toutiao.com" : hostname;
  const partition = `persist:nebula-${sessionHost.replace(/[^a-z0-9.-]/g, "-")}`;
  const connectorSession = session.fromPartition(partition);
  // Warm the target connection before Chromium begins navigation.  This makes
  // repeat article jumps noticeably snappier without changing page content or
  // bypassing a site's normal login/cookie flow.
  try { connectorSession.preconnect({ url, numSockets: 4 }); } catch {}
  const existing = miniWindows.get(partition);
  if (existing && !existing.isDestroyed()) { existing.show(); existing.focus(); existing.loadURL(url); return true; }
  const miniWindow = new BrowserWindow({ width: 980, height: 720, parent: mainWindow, modal: false, title: `Nebula · ${hostname}`, autoHideMenuBar: true, backgroundColor: "#e9f5ff", webPreferences: { partition, contextIsolation: true, sandbox: true } });
  miniWindows.set(partition, miniWindow);
  const notifyConnectorChanged = () => {
    broadcastToNebulaWindows("connector:changed", url);
  };
  let collectTimers = [];
  const clearCollectors = () => {
    collectTimers.forEach((timer) => clearTimeout(timer));
    collectTimers = [];
  };
  const collectToutiaoBriefing = async () => {
    if (!hostname.endsWith("toutiao.com") || miniWindow.isDestroyed()) return;
    try {
      const rows = await miniWindow.webContents.executeJavaScript(`(() => [...document.querySelectorAll('a[href]')]
        .map(a => ({ title: (a.innerText || a.textContent || '').replace(/\\s+/g, ' ').trim(), url: a.href }))
        .filter(x => x.title.length >= 12 && x.title.length <= 90 && /^https?:/.test(x.url))
        .filter((x, i, list) => list.findIndex(y => y.title === x.title) === i)
        .slice(0, 6))()`, true);
      if (!Array.isArray(rows) || !rows.length) return;
      const settings = await readSettings();
      const existingSignature = (settings.briefingItems || []).map((item) => `${item.title}|${item.url}`).join("\n");
      const nextSignature = rows.map((item) => `${safeLine(item.title)}|${String(item.url)}`).join("\n");
      if (existingSignature === nextSignature) return;
      await writeSettings({ ...settings, briefingItems: rows.map((row) => ({ title: safeLine(row.title), url: String(row.url), source: "今日头条", fetchedAt: Date.now() })), briefingUpdatedAt: Date.now() });
    } catch {
      // The page can still be navigating or block DOM access; the next load or
      // login cookie change schedules another collection attempt.
    }
  };
  const collectXiaoyuzhouEpisode = async () => {
    if (!hostname.endsWith("xiaoyuzhoufm.com") || miniWindow.isDestroyed()) return;
    try {
      const data = await miniWindow.webContents.executeJavaScript(`(() => {
        const meta = (name) => document.querySelector('meta[property="' + name + '"]')?.content || document.querySelector('meta[name="' + name + '"]')?.content || '';
        const text = (selector) => [...document.querySelectorAll(selector)].map((node) => (node.innerText || node.textContent || '').replace(/\\s+/g, ' ').trim()).find((value) => value.length > 8) || '';
        return {
          title: meta('og:title') || document.title || text('h1,h2'),
          image: meta('og:image'),
          description: meta('og:description') || text('article p,.episode-description,.description,p'),
          url: location.href
        };
      })()`, true);
      if (!data?.title || String(data.title).length < 3) return;
      const settings = await readSettings();
      const previous = settings.podcastMeta || {};
      const unchanged = previous.title === safeLine(data.title).replace(/\s*[-_|]\s*小宇宙.*$/i, "").slice(0, 100)
        && previous.description === safeLine(data.description || "").slice(0, 180)
        && previous.image === (/^https:\/\//i.test(String(data.image || "")) ? String(data.image) : "")
        && previous.url === String(data.url || url);
      if (unchanged) return;
      await writeSettings({
        ...settings,
        podcastUrl: String(data.url || url),
        podcastMeta: {
          title: safeLine(data.title).replace(/\\s*[-_|]\\s*小宇宙.*$/i, "").slice(0, 100),
          description: safeLine(data.description || "").slice(0, 180),
          image: /^https:\/\//i.test(String(data.image || "")) ? String(data.image) : "",
          url: String(data.url || url),
          fetchedAt: Date.now(),
        },
      });
    } catch {
      // The page may be protected or still loading. The retries below keep the
      // existing card intact instead of replacing it with placeholder content.
    }
  };
  const schedulePageCollection = () => {
    clearCollectors();
    [1600, 4300, 9000].forEach((delay) => {
      collectTimers.push(setTimeout(() => {
        collectToutiaoBriefing();
        collectXiaoyuzhouEpisode();
      }, delay));
    });
  };
  const notifyCookieChanged = () => {
    commitConnectorRecord(serviceId, { state: "authorized", authorizedAt: Date.now(), lastError: "" }).catch(() => {});
    notifyConnectorChanged(); schedulePageCollection();
  };
  connectorSession.cookies.on("changed", notifyCookieChanged);
  miniWindow.webContents.setWindowOpenHandler(({ url: nextUrl }) => {
    if (isAllowedWebUrl(nextUrl)) miniWindow.loadURL(nextUrl);
    return { action: "deny" };
  });
  miniWindow.webContents.on("did-navigate", () => { notifyConnectorChanged(); schedulePageCollection(); });
  miniWindow.webContents.on("did-finish-load", schedulePageCollection);
  miniWindow.webContents.on("did-navigate-in-page", notifyConnectorChanged);
  miniWindow.webContents.on("did-finish-load", async () => {
    const currentUrl = miniWindow.webContents.getURL();
    const currentHost = (() => { try { return new URL(currentUrl).hostname; } catch { return ""; } })();
    if (!currentHost || currentHost.includes("translate.google.")) return;
    const translated = `https://translate.google.com/translate?sl=auto&tl=zh-CN&u=${encodeURIComponent(currentUrl)}`;
    try {
      await miniWindow.webContents.executeJavaScript(`(() => {
        if (document.querySelector('#nebula-web-controls')) return;
        const bar=document.createElement('div'); bar.id='nebula-web-controls';
        Object.assign(bar.style,{position:'fixed',zIndex:'2147483647',left:'50%',top:'12px',transform:'translateX(-50%)',display:'flex',gap:'6px',alignItems:'center',padding:'6px',border:'1px solid rgba(255,255,255,.82)',borderRadius:'999px',background:'rgba(225,241,255,.9)',backdropFilter:'blur(18px)',boxShadow:'0 10px 30px rgba(17,52,87,.2)',fontFamily:'system-ui,sans-serif'});
        const add=(label,title,fn,strong=false)=>{const b=document.createElement('button');b.textContent=label;b.title=title;Object.assign(b.style,{height:'32px',minWidth:'36px',border:'0',borderRadius:'999px',padding:'0 12px',background:strong?'#17375e':'rgba(255,255,255,.82)',color:strong?'white':'#17375e',fontSize:'13px',cursor:'pointer'});b.onclick=fn;bar.appendChild(b)};
        add('←','上一页',()=>history.back()); add('→','下一页',()=>history.forward()); add('↻','刷新',()=>location.reload());
        add('译','译为中文',()=>location.href=${JSON.stringify(translated)}); add('完成','返回 Nebula',()=>window.close(),true);
        document.documentElement.appendChild(bar);
      })()`);
    } catch {}
    notifyConnectorChanged();
  });
  miniWindow.on("closed", () => {
    clearCollectors();
    connectorSession.cookies.removeListener("changed", notifyCookieChanged);
    miniWindows.delete(partition);
    notifyConnectorChanged();
  });
  miniWindow.loadURL(url);
  return true;
}

async function fetchFeed({ source, count = 3, query = "" }) {
  const limit = Math.max(1, Math.min(12, Number(count) || 3));
  const search = String(query || "").trim();
  if (source === "github") {
    const since = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
    const q = search ? `${search} in:name,description` : `created:>${since}`;
    const response = await fetchPublicResource(`https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=${limit}`, { Accept: "application/vnd.github+json" });
    if (!response.ok) throw new Error(`GitHub ${response.status}`);
    const data = await response.json();
    return (data.items || []).slice(0, limit).map((item) => ({ title: item.full_name, summary: item.description || "暂无项目简介", url: item.html_url, meta: `★ ${item.stargazers_count}` }));
  }
  if (source === "huggingface") {
    const params = new URLSearchParams({ sort: "trendingScore", direction: "-1", limit: String(Math.max(limit * 3, 12)), full: "false" });
    if (search) params.set("search", search);
    const response = await fetchPublicResource(`https://huggingface.co/api/models?${params}`);
    if (!response.ok) throw new Error(`Hugging Face ${response.status}`);
    const data = await response.json();
    return (Array.isArray(data) ? data : []).slice(0, limit).map((item) => ({ title: item.modelId || item.id, summary: (item.tags || []).slice(0, 3).join(" · ") || "模型详情", url: `https://huggingface.co/${item.modelId || item.id}`, meta: `♥ ${item.likes || 0}` }));
  }
  throw new Error("未知热点来源");
}

// A connector never writes directly into a renderer. It first commits a
// snapshot to the local repository; app, widgets and embedded page then read
// the same persisted record.
function connectorStore(settings) {
  return { version: 1, records: {}, ...(settings.connectorStore || {}), records: { ...(settings.connectorStore?.records || {}) } };
}

async function connectorRecord(id) {
  const settings = await readSettings();
  return connectorStore(settings).records[id] || { id, state: "disconnected", items: [], updatedAt: 0, lastSuccessAt: 0, lastError: "" };
}

async function commitConnectorRecord(id, patch) {
  const settings = await readSettings();
  const store = connectorStore(settings);
  const previous = store.records[id] || { id, state: "disconnected", items: [], updatedAt: 0, lastSuccessAt: 0, lastError: "" };
  const record = { ...previous, ...patch, id, updatedAt: Date.now() };
  store.records[id] = record;
  // Connector snapshots are written by background refreshes (including the
  // market card's initial fetch).  Broadcasting a global settings change here
  // makes the dashboard reload, which starts another fetch and creates a
  // visible reload loop.  Consumers receive the purpose-built store event
  // below instead; user-initiated settings keep their normal reload path.
  await writeSettings({ ...settings, connectorStore: store }, { broadcast: false });
  broadcastToNebulaWindows("connector:store-changed", { id, record });
  return record;
}

async function syncFeedConnector({ source = "github", count = 3, query = "", trigger = "manual" } = {}) {
  const id = `feed:${source}`;
  const previous = await connectorRecord(id);
  await commitConnectorRecord(id, { state: "syncing", lastAttemptAt: Date.now(), trigger, lastError: "" });
  try {
    const items = await fetchFeed({ source, count, query });
    const record = await commitConnectorRecord(id, { state: "synced", items, query: String(query || ""), count: Number(count), lastSuccessAt: Date.now(), lastError: "" });
    if (trigger !== "schedule") await markRefreshRun(await readSettings(), ["hotspots"]);
    return record;
  } catch (error) {
    // Keep the most recent valid data when a refresh fails.
    return await commitConnectorRecord(id, { state: "failed", items: previous.items || [], lastError: String(error?.message || error), lastAttemptAt: Date.now() });
  }
}

function reviewItemFromResearch(item, source) {
  const url = String(item?.url || "").trim();
  const title = safeLine(item?.title || "");
  if (!url || !title || !/^https?:\/\//i.test(url)) return null;
  return {
    id: `research:${crypto.createHash("sha1").update(`${source}:${url}`).digest("hex").slice(0, 18)}`,
    title,
    url,
    source,
    summary: safeLine(item?.summary || item?.meta || ""),
    createdAt: Date.now(),
  };
}

// A successful external search only stages links locally. Nothing is written
// into Obsidian until the user checks entries in the review inbox.
async function stageResearchForReview(data) {
  const staged = [
    ...(data?.papers || []).map((item) => reviewItemFromResearch(item, "arXiv")),
    ...(data?.github || []).map((item) => reviewItemFromResearch(item, "GitHub")),
    ...(data?.huggingface || []).map((item) => reviewItemFromResearch(item, "Hugging Face")),
    ...(data?.news || []).map((item) => reviewItemFromResearch(item, "研究相关资讯")),
  ].filter(Boolean);
  if (!staged.length) return { items: [], added: 0 };
  const settings = await readSettings();
  const existing = Array.isArray(settings.reviewInbox) ? settings.reviewInbox : [];
  const ids = new Set(existing.map((item) => item.id || item.url));
  const additions = staged.filter((item) => !ids.has(item.id) && !ids.has(item.url));
  if (!additions.length) return { items: existing, added: 0 };
  const reviewInbox = [...additions, ...existing].slice(0, 160);
  await writeSettings({ ...settings, reviewInbox }, { broadcast: false });
  broadcastToNebulaWindows("review:changed", { items: reviewInbox, added: additions.length });
  return { items: reviewInbox, added: additions.length };
}

async function syncPersonalBriefing({ profile, news = [], trigger = "manual" } = {}) {
  const id = "briefing:personal";
  const previous = await connectorRecord(id);
  await commitConnectorRecord(id, { state: "syncing", lastAttemptAt: Date.now(), trigger, lastError: "" });
  try {
    if (!profile?.keywords?.length) throw new Error("No local research profile available");
    const items = news.slice(0, 3).map((item) => ({
      title: safeLine(item.title).slice(0, 160),
      url: String(item.url || ""),
      source: safeLine(item.summary || "Personal briefing").slice(0, 70),
      meta: safeLine(item.meta || ""),
      fetchedAt: Date.now(),
    })).filter((item) => item.title && /^https?:\/\//.test(item.url));
    if (!items.length) throw new Error("No successful personal-news result to save");
    const current = await readSettings();
    const briefingProfile = { keywords: profile.keywords, query: profile.query, context: profile.context, trigger, generatedAt: profile.generatedAt };
    await writeSettings({ ...current, briefingItems: items, briefingUpdatedAt: Date.now(), briefingProfile });
    return await commitConnectorRecord(id, { state: "synced", data: { items, profile: briefingProfile }, lastSuccessAt: Date.now(), lastError: "" });
  } catch (error) {
    return await commitConnectorRecord(id, { state: "failed", data: previous.data || null, lastError: String(error?.message || error), lastAttemptAt: Date.now() });
  }
}
async function syncResearchRadar({ trigger = "manual", count = 4, context = "both" } = {}) {
  const settings = await readSettings();
  const safeContext = ["obsidian", "codex", "both"].includes(context) ? context : "both";
  const id = safeContext === "both" ? "research:radar" : `research:radar:${safeContext}`;
  const previous = await connectorRecord(id);
  await commitConnectorRecord(id, { state: "syncing", lastAttemptAt: Date.now(), trigger, lastError: "" });
  try {
    const profile = await buildResearchProfile({ vaultPath: settings.vaultPath, codexPath: settings.codexPath, interests: settings.researchInterests, context: safeContext });
    if (!profile.keywords.length) throw new Error("请先连接 Obsidian Vault 或可选的本地任务目录，并确保其中有可读取的标题或待办");
    const query = profile.query;
    const limit = Math.max(1, Math.min(8, Number(count) || 4));
    const settled = await Promise.allSettled([
      fetchPapers({ query, count: limit }),
      fetchFeed({ source: "github", count: limit, query }),
      fetchFeed({ source: "huggingface", count: limit, query }),
      fetchNews({ query, count: Math.min(3, limit) }),
    ]);
    const [papers, github, huggingface, news] = settled.map((entry) => entry.status === "fulfilled" ? entry.value : []);
    const failures = settled.flatMap((entry, index) => entry.status === "rejected" ? [`${["arXiv", "GitHub", "Hugging Face", "新闻"][index]}：${String(entry.reason?.message || entry.reason)}`] : []);
    const data = { profile, papers, github, huggingface, news };
    if (![papers, github, huggingface, news].some((items) => items.length)) throw new Error(failures.join("；") || "所有公开来源均未返回结果");
    const record = await commitConnectorRecord(id, { state: "synced", data, query, count: limit, context: safeContext, lastSuccessAt: Date.now(), lastError: failures.join("；") });
    if (trigger !== "schedule") await markRefreshRun(await readSettings(), ["papers", "hotspots", "news"]);
    // Project the same local research profile into the briefing card; no Toutiao login is required.
    if (safeContext === "both") await syncPersonalBriefing({ profile, news, trigger });
    await stageResearchForReview(data);
    return record;
  } catch (error) {
    // Preserve the latest usable personalised snapshot on an intermittent failure.
    return await commitConnectorRecord(id, { state: "failed", data: previous.data || null, lastError: String(error?.message || error), lastAttemptAt: Date.now() });
  }
}

async function syncMarketConnector({ symbols = [], trigger = "manual" } = {}) {
  const id = "market:eastmoney";
  const previous = await connectorRecord(id);
  await commitConnectorRecord(id, { state: "syncing", lastAttemptAt: Date.now(), trigger, lastError: "" });
  try {
    const snapshot = await getMarketSnapshot({ symbols, force: true });
    if (!snapshot.items.length) throw new Error(snapshot.error || "行情源未返回有效数据");
    let history = previous.data?.history || [];
    let historyError = "";
    try { history = await fetchMarketHistory({ secid: snapshot.items[0].secid, limit: 120 }); }
    catch (error) { historyError = String(error?.message || error); }
    return await commitConnectorRecord(id, { state: "synced", data: { items: snapshot.items, history }, symbols, lastSuccessAt: snapshot.updatedAt, lastError: historyError });
  } catch (error) {
    // Preserve both the price list and the chart, so a network failure never
    // replaces a usable visualisation with an empty error card.
    return await commitConnectorRecord(id, { state: "failed", data: previous.data || { items: [], history: [] }, symbols, lastError: String(error?.message || error), lastAttemptAt: Date.now() });
  }
}

let connectorRetryTimer;
const MIN_REFRESH_MINUTES = 5;
const MAX_REFRESH_MINUTES = 7 * 24 * 60;

function refreshIntervalMinutes(settings, kind) {
  const value = Number(settings.refreshSchedule?.[kind]);
  return Math.max(MIN_REFRESH_MINUTES, Math.min(MAX_REFRESH_MINUTES, Number.isFinite(value) ? value : 60));
}

function refreshIsDue(settings, kind, now = Date.now()) {
  const lastRun = Number(settings.refreshSchedule?.lastRun?.[kind]) || 0;
  return now - lastRun >= refreshIntervalMinutes(settings, kind) * 60000;
}

async function markRefreshRun(settings, kinds) {
  const lastRun = { ...(settings.refreshSchedule?.lastRun || {}) };
  for (const kind of kinds) lastRun[kind] = Date.now();
  return writeSettings({ ...settings, refreshSchedule: { ...settings.refreshSchedule, lastRun } }, { broadcast: false });
}

async function refreshScheduledContent() {
  const settings = await readSettings();
  const records = connectorStore(settings).records;
  const radar = records["research:radar"] || records["research:radar:obsidian"] || records["research:radar:codex"];
  const papersDue = refreshIsDue(settings, "papers");
  const newsDue = refreshIsDue(settings, "news");
  const hotspotsDue = refreshIsDue(settings, "hotspots");
  const jobs = [];

  // Papers and the personal news briefing share the research profile and
  // snapshot, so refresh them together when either configured cadence expires.
  if (radar && ["authorized", "synced", "failed"].includes(radar.state) && (papersDue || newsDue)) {
    jobs.push(syncResearchRadar({ count: radar.count || 4, context: radar.context || (radar.id.split(":")[2] || "both"), trigger: "schedule" })
      .then((record) => record.state === "synced" && markRefreshRun(settings, [
        ...(papersDue ? ["papers"] : []), ...(newsDue ? ["news"] : []),
      ])));
  }
  if (hotspotsDue) {
    const feeds = ["github", "huggingface"].map((source) => records[`feed:${source}`])
      .filter((record) => record && ["authorized", "synced", "failed"].includes(record.state));
    if (feeds.length) jobs.push(Promise.all(feeds.map((record) => syncFeedConnector({ source: record.id.slice(5), count: record.count || 3, query: record.query || "", trigger: "schedule" })))
      .then((results) => results.some((record) => record.state === "synced") && markRefreshRun(settings, ["hotspots"])));
  }
  await Promise.allSettled(jobs);
}

async function retryLocalConnectors() {
  const settings = await readSettings();
  const records = connectorStore(settings).records;
  await Promise.all(Object.values(records)
    .filter((record) => ["authorized", "syncing", "synced", "failed"].includes(record.state))
    .map((record) => {
      if (/^feed:(github|huggingface)$/.test(record.id || "")) return syncFeedConnector({ source: record.id.slice(5), count: record.count || 3, query: record.query || "", trigger: "timer" });
      if (/^research:radar(?::(obsidian|codex))?$/.test(record.id || "")) return syncResearchRadar({ count: record.count || 4, context: record.context || (record.id.split(":")[2] || "both"), trigger: "timer" });
      if (record.id === "market:eastmoney") return syncMarketConnector({ symbols: record.symbols || [], trigger: "timer" });
      return null;
    }).filter(Boolean));
}

function startConnectorRetryTimer() {
  clearInterval(connectorRetryTimer);
  // Check every minute, but only fetch a source when its own cadence is due.
  connectorRetryTimer = setInterval(() => { refreshScheduledContent().catch(() => {}); }, 60 * 1000);
  refreshScheduledContent().catch(() => {});
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1380, height: 900, minWidth: 640, minHeight: 480,
    transparent: true, frame: false, backgroundColor: "#00000000",
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), contextIsolation: true, nodeIntegration: false },
  });
  mainWindow.webContents.on("did-finish-load", async () => {
    try {
      const bridgeScript = await fs.readFile(bridgeScriptFile, "utf8");
      await mainWindow.webContents.executeJavaScript(bridgeScript);
      if (process.env.NEBULA_CAPTURE_PATH && !process.env.NEBULA_CAPTURE_WIDGET) {
        if (process.env.NEBULA_CAPTURE_STATE === "settings") {
          await mainWindow.webContents.executeJavaScript('window.__nebulaDesktopQA?.openSettings()');
        }
        if (process.env.NEBULA_CAPTURE_STATE === "appearance") {
          await mainWindow.webContents.executeJavaScript('window.__nebulaDesktopQA?.openAppearance()');
        }
        if (process.env.NEBULA_CAPTURE_STATE === "review") {
          await mainWindow.webContents.executeJavaScript('window.__nebulaDesktopQA?.openReview()');
        }
        if (process.env.NEBULA_CAPTURE_STATE === "feed") {
          await mainWindow.webContents.executeJavaScript('document.querySelector(".pulse-card")?.scrollIntoView({block:"center"})');
        }
        if (process.env.NEBULA_CAPTURE_STATE === "market") {
          await mainWindow.webContents.executeJavaScript('document.querySelector(".market-card")?.scrollIntoView({block:"center"})');
        }
        const captureDelay = process.env.NEBULA_CAPTURE_STATE === "market" ? 9000 : process.env.NEBULA_CAPTURE_STATE === "feed" ? 3200 : 1200;
        await new Promise((resolve) => setTimeout(resolve, captureDelay));
        if (process.env.NEBULA_CAPTURE_STATE === "market") {
          const marketProbe = await mainWindow.webContents.executeJavaScript("window.nebula.getMarketSnapshot({ force: true })", true);
          await new Promise((resolve) => setTimeout(resolve, 1000));
          const marketDom = await mainWindow.webContents.executeJavaScript(`({
            installed: Boolean(window.__nebulaDesktopBridgeInstalled),
            card: Boolean(document.querySelector('.market-card.nebula-market-terminal')),
            price: document.querySelector('[data-market-price]')?.textContent || '',
            status: document.querySelector('.market-terminal-status span')?.textContent || '',
            loading: document.querySelector('.market-chart-loading')?.hidden === false,
            chartNodes: document.querySelector('.market-chart')?.childNodes?.length || 0,
            bodyText: document.body.innerText.slice(0, 400)
          })`, true);
          await fs.writeFile(`${process.env.NEBULA_CAPTURE_PATH}.json`, JSON.stringify({ snapshot: marketProbe, dom: marketDom }, null, 2), "utf8");
        }
        const image = await mainWindow.webContents.capturePage();
        await fs.writeFile(process.env.NEBULA_CAPTURE_PATH, image.toPNG());
        app.quit();
      }
    } catch (error) {
      console.error("Nebula page bridge failed:", error);
    }
  });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedWebUrl(url)) openMiniWeb(url);
    else if (/^(obsidian|zotero):/i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  mainWindow.loadFile(localPage);
}

app.whenReady().then(async () => {
  await ensureUserDataLayout();
  try { await startEmbedServer(); } catch (error) { console.error("Nebula embed server failed:", error); }
  startConnectorRetryTimer();
  ipcMain.handle("settings:get", readSettings);
  ipcMain.handle("auto-launch:get", () => getAutoLaunchState(app));
  ipcMain.handle("auto-launch:set", (_, enabled) => setAutoLaunchState(app, enabled));
  ipcMain.handle("modules:list", listModules);
  ipcMain.handle("modules:set-enabled", async (_, { id, enabled } = {}) => setModuleEnabled(String(id || ""), enabled));
  ipcMain.handle("settings:set", async (_, patch) => {
    const next = await writeSettings({ ...(await readSettings()), ...patch });
    if (next.vaultPath !== watchedVaultPath) watchVault(next.vaultPath);
    return next;
  });
  ipcMain.handle("vault:choose", async () => {
    const result = await dialog.showOpenDialog(mainWindow, { properties: ["openDirectory"], title: "选择 Obsidian Vault" });
    if (result.canceled) return null;
    const vaultPath = result.filePaths[0];
    await writeSettings({ ...(await readSettings()), vaultPath, researchSearchAuthorized: true });
    watchVault(vaultPath);
    const data = await scanVault(vaultPath);
    // Connecting a local source is a complete consented action: create the
    // profile and refresh the cached recommendations immediately, rather than
    // waiting for an extra card click or the 15-minute timer.
    const radar = await syncResearchRadar({ trigger: "vault-connected", count: 4 });
    return { vaultPath, data, radar };
  });
  ipcMain.handle("codex:choose", async () => {
    const result = await dialog.showOpenDialog(mainWindow, { properties: ["openDirectory"], title: "选择本地 Codex 数据目录（仅读取任务标题）" });
    if (result.canceled) return null;
    const codexPath = result.filePaths[0];
    const data = await scanCodexTasks(codexPath);
    if (!data.tasks.length) throw new Error("该目录未找到可读取的 session_index.jsonl 任务索引");
    await writeSettings({ ...(await readSettings()), codexPath, researchSearchAuthorized: true });
    const radar = await syncResearchRadar({ trigger: "codex-connected", count: 4 });
    return { codexPath, data, radar };
  });
  ipcMain.handle("wallpaper:choose", async () => {
    const result = await dialog.showOpenDialog(mainWindow, { properties: ["openFile"], title: "选择拼贴背景图", filters: [{ name: "Images", extensions: ["jpg", "jpeg", "png", "webp"] }] });
    if (result.canceled) return null;
    const wallpaper = result.filePaths[0];
    await writeSettings({ ...(await readSettings()), wallpaper });
    return wallpaper;
  });
  ipcMain.handle("vault:scan", async (_, vaultPath) => scanVault(vaultPath));
  ipcMain.handle("vault:task:set-done", (_, { vaultPath, taskId, done }) => setVaultTaskDone(vaultPath, taskId, done));
  ipcMain.handle("codex:scan", async (_, codexPath) => scanCodexTasks(codexPath));
  ipcMain.handle("tasks:generate", (_, options) => generateTodayTasks(options || {}));
  ipcMain.handle("review:list", async () => {
    const settings = await readSettings();
    return Array.isArray(settings.reviewInbox) ? settings.reviewInbox : [];
  });
  ipcMain.handle("review:replace", async (_, items) => {
    const settings = await readSettings();
    const reviewInbox = Array.isArray(items) ? items : [];
    await writeSettings({ ...settings, reviewInbox }, { broadcast: false });
    broadcastToNebulaWindows("review:changed", { items: reviewInbox, added: 0 });
    return reviewInbox;
  });
  ipcMain.handle("feed:fetch", async (_, options) => {
    const record = await syncFeedConnector({ ...(options || {}), trigger: "card" });
    return record.items || [];
  });
  ipcMain.handle("research:refresh", async (_, options) => syncResearchRadar(options || {}));
  ipcMain.handle("research:get", async (_, options) => {
    const context = ["obsidian", "codex"].includes(options?.context) ? options.context : "both";
    return connectorRecord(context === "both" ? "research:radar" : `research:radar:${context}`);
  });
  ipcMain.handle("connector:data:get", (_, id) => connectorRecord(String(id || "")));
  ipcMain.handle("connector:data:refresh", (_, options) => syncFeedConnector({ ...(options || {}), trigger: "manual" }));
  ipcMain.handle("papers:fetch", (_, options) => fetchPapers(options || {}));
  ipcMain.handle("market:fetch", async (_, options) => {
    return (await getMarketSnapshot(options || {})).items;
  });
  ipcMain.handle("market:snapshot", (_, options) => getMarketSnapshot(options || {}));
  ipcMain.handle("market:history", (_, options) => fetchMarketHistory(options || {}));
  ipcMain.handle("market:search", (_, options) => searchMarketSymbols(options || {}));
  ipcMain.handle("market:watchlist:set", (_, symbols) => setMarketWatchlist(symbols));
  ipcMain.handle("vault:capture", (_, { vaultPath, text }) => captureToVault(vaultPath, text));
  ipcMain.handle("pet:open", () => createPetWindow());
  ipcMain.handle("pet:settings", () => showPetSettings());
  ipcMain.handle("pet:state", () => readPetState());
  ipcMain.handle("pet:action", async (event, payload) => {
    if (!isPetWindowSender(event)) throw new Error("Pet actions are only available from the pet window");
    return performPetAction(payload);
  });
  ipcMain.handle("pet:drag:start", (event) => {
    if (!isPetWindowSender(event)) throw new Error("Pet dragging is only available from the pet window");
    return petWindow.getBounds();
  });
  ipcMain.on("pet:drag:move", (event, position) => {
    if (!isPetWindowSender(event)) return;
    const x = clampNumber(position?.x, -10000, 10000, undefined);
    const y = clampNumber(position?.y, -10000, 10000, undefined);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    petWindow.setPosition(Math.round(x), Math.round(y));
  });
  ipcMain.handle("widget:list", async () => {
    const settings = await readSettings();
    return Object.entries(widgetDefaults).map(([id, value]) => ({ id, title: value.title, ...(settings.widgets?.[id] || {}), open: Boolean(widgetWindows.get(id) && !widgetWindows.get(id).isDestroyed()) }));
  });
  ipcMain.handle("widget:open", (_, id) => createWidgetWindow(id));
  ipcMain.handle("widget:desktop", (_, id) => pinWidgetToDesktop(id));
  ipcMain.handle("widget:workerw", (_, id) => pinWidgetToWorkerW(id));
  ipcMain.handle("widget:open-all", async () => {
    const settings = await readSettings();
    for (const id of Object.keys(widgetDefaults)) {
      if (settings.modules?.[widgetModules[id] || "core"]?.enabled) await createWidgetWindow(id);
    }
    return true;
  });
  ipcMain.handle("widget:state", async (_, id) => {
    const settings = await readSettings();
    return { id, locked: Boolean(settings.widgets?.[id]?.locked), bounds: settings.widgets?.[id] || {} };
  });
  ipcMain.handle("widget:action", async (event, { id, action }) => {
    const widgetWindow = BrowserWindow.fromWebContents(event.sender);
    if (!widgetWindow || !widgetDefaults[id]) return false;
    if (action === "close") { widgetWindow.close(); return true; }
    if (action === "lock") {
      const settings = await readSettings();
      const locked = !Boolean(settings.widgets?.[id]?.locked);
      widgetWindow.setMovable(!locked);
      widgetWindow.setResizable(!locked);
      await saveWidgetState(id, { ...widgetWindow.getBounds(), locked });
      return { locked };
    }
    if (action === "desktop") {
      const settings = await readSettings();
      const pinned = !Boolean(settings.widgets?.[id]?.desktopPinned);
      return setDesktopPinned(id, widgetWindow, pinned);
    }
    if (action === "pin") {
      const settings = await readSettings();
      const pinned = !Boolean(settings.widgets?.[id]?.floatingPinned);
      return setFloatingPinned(id, widgetWindow, pinned);
    }
    return false;
  });
  ipcMain.handle("connector:status", async (_, url) => {
    if (!/^https?:\/\//i.test(url)) return { signedIn: false, dataConnected: false };
    const hostname = new URL(url).hostname.toLowerCase();
    const partition = `persist:nebula-${hostname.replace(/[^a-z0-9.-]/g, "-")}`;
    const allCookies = await session.fromPartition(partition).cookies.get({});
    const cookies = allCookies.filter((cookie) => hostname === cookie.domain.replace(/^\./, "") || hostname.endsWith(`.${cookie.domain.replace(/^\./, "")}`) || cookie.domain.replace(/^\./, "").endsWith(hostname));
    const names = new Set(cookies.map((cookie) => cookie.name));
    let signedIn = false;
    if (hostname.includes("github.com")) signedIn = names.has("user_session") || cookies.some((cookie) => cookie.name === "logged_in" && cookie.value === "yes");
    else if (hostname.includes("huggingface.co")) signedIn = cookies.some((cookie) => /token|session|auth|hf/i.test(cookie.name));
    else if (hostname.includes("weread.qq.com")) signedIn = cookies.some((cookie) => /wr_skey|wr_vid|wr_rt|session|token/i.test(cookie.name));
    else signedIn = cookies.some((cookie) => /session|token|auth|login/i.test(cookie.name));
    return { signedIn, dataConnected: false, hostname };
  });
  ipcMain.handle("vault:sync", async (_, { vaultPath, items }) => {
    if (!vaultPath || !Array.isArray(items) || !items.length) throw new Error("没有选择同步内容");
    const folder = path.join(vaultPath, "00 Inbox", "Nebula Sync");
    if (!inside(vaultPath, folder)) throw new Error("无效的写入路径");
    await fs.mkdir(folder, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const file = path.join(folder, `${stamp}.md`);
    const syncedAt = new Date().toISOString();
    const markdown = (value) => String(value || "").replace(/[\r\n]+/g, " ").replace(/([\\`*_{}\[\]<>])/g, "\\$1").trim();
    const body = [
      "---", "source: nebula-desktop", `created: ${syncedAt}`, "tags:", "  - nebula-sync", "  - review", "---", "", "# 已审核同步", "",
      ...items.flatMap((item, index) => {
        const title = markdown(item.title) || `未命名条目 ${index + 1}`;
        const source = markdown(item.source) || "桌面组件";
        const summary = markdown(item.summary || item.meta);
        const url = String(item.url || "").trim();
        const link = /^https?:\/\//i.test(url) ? url.replace(/[<>\s]/g, "") : "";
        return [
          `## ${index + 1}. ${title}`,
          `- 来源：${source}`,
          `- 同步时间：${syncedAt}`,
          link ? `- 原文链接：${link}` : "- 原文链接：未提供",
          "",
          "### 摘要",
          summary || "该条目尚未提供可用摘要；可通过原文链接继续阅读。",
          "",
          "### 后续动作",
          "- [ ] 阅读原文并补充自己的笔记",
          "- [ ] 判断是否归档到项目或资源库",
          "",
        ];
      }),
    ].join("\n");
    await fs.writeFile(file, body, { encoding: "utf8", flag: "wx" });
    return { file: path.relative(vaultPath, file), count: items.length };
  });
  ipcMain.handle("external:open", (_, url) => shell.openExternal(url));
  ipcMain.handle("web:open-mini", (_, url) => openMiniWeb(url));
  ipcMain.handle("embed:url", () => embedUrl);
  ipcMain.handle("clipboard:write", (_, text) => { clipboard.writeText(String(text || "")); return true; });
  ipcMain.on("window:minimize", () => mainWindow.minimize());
  ipcMain.handle("window:maximize", () => {
    if (mainWindow.isMaximized()) mainWindow.unmaximize(); else mainWindow.maximize();
    return mainWindow.isMaximized();
  });
  ipcMain.on("window:close", () => mainWindow.close());
  const settings = await readSettings();
  watchVault(settings.vaultPath);
  // Keep a single background quote loop alive even when the market card is
  // currently hidden or has been moved into a desktop widget.
  startMarketQuoteTimer();
  createWindow();
  if (process.env.NEBULA_CAPTURE_PET) createPetWindow().catch(console.error);
  if (process.env.NEBULA_CAPTURE_WIDGET) createWidgetWindow(process.env.NEBULA_CAPTURE_WIDGET).catch(console.error);
});

app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
app.on("before-quit", () => embedServer?.close());
