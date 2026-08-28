(() => {
  if (window.__nebulaDesktopBridgeInstalled || !window.nebula) return;
  window.__nebulaDesktopBridgeInstalled = true;

  const state = { settings: null, autoLaunch: null, embedUrl: "", vault: null, codex: null, todayPlan: null, review: [], devSource: "github", devMode: "mine", devContext: "both", devQuery: "", devCount: 3 };
  let marketTerminalController;
  const widgetId = new URLSearchParams(window.location.search).get("widget");
  // These are the two always-on board areas. They stay visible in every
  // board template, while DIY layout still lets people resize and reorder them.
  const fixedBoardSections = [
    { id: "finance", title: "财经", icon: "⌁", description: "时间日期 · 要闻晨报 · 自选行情", cards: ["market-card", "briefing-card"] },
    { id: "learning", title: "学习", icon: "Aa", description: "专注计划 · 阅读英语 · 研究雷达", cards: ["pomodoro-card", "progress-card", "papers-card"] },
  ];
  const fixedBoardCardIds = new Set(fixedBoardSections.flatMap((section) => section.cards));
  const dashboardDesigns = {
    balanced: {
      title: "综合工作台", eyebrow: "ALL IN ONE", description: "任务、市场与学习并排呈现", theme: "#79b8e8", opacity: 0.72, hidden: [],
      layout: [
        ["capture-card", 4, 320], ["calendar-card", 4, 320], ["tasks-card", 4, 320],
        ["papers-card", 7, 330], ["pulse-card", 5, 330], ["briefing-card", 4, 330],
        ["market-card", 4, 440], ["progress-card", 4, 330], ["pomodoro-card", 4, 330],
        ["podcast-card", 4, 260], ["nexus-card", 8, 320], ["pet-card", 12, 180],
      ],
    },
    finance: {
      title: "财经脉冲", eyebrow: "MARKET FOCUS", description: "先看行情与资讯，再回到今日行动", theme: "#36a6bf", opacity: 0.76, hidden: ["pulse-card", "podcast-card", "nexus-card", "pet-card"],
      layout: [
        ["market-card", 8, 520], ["briefing-card", 4, 520],
        ["calendar-card", 3, 300], ["tasks-card", 5, 300], ["capture-card", 4, 300],
        ["papers-card", 8, 340], ["progress-card", 4, 340], ["pomodoro-card", 4, 300],
      ],
    },
    learning: {
      title: "学习沉浸", eyebrow: "LEARN DEEPLY", description: "专注、阅读和研究构成一条学习路径", theme: "#8a78e7", opacity: 0.74, hidden: ["pulse-card", "podcast-card", "nexus-card", "pet-card"],
      layout: [
        ["calendar-card", 3, 300], ["pomodoro-card", 4, 300], ["progress-card", 5, 300],
        ["papers-card", 8, 380], ["tasks-card", 4, 380],
        ["market-card", 8, 450], ["briefing-card", 4, 450], ["capture-card", 4, 300],
      ],
    },
  };
  const escapeHtml = (value) => String(value ?? "").replace(/[&<>\"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#039;",
  }[char]));
  const shortPath = (value) => String(value || "").split(/[\\/]/).slice(-2).join(" / ");

  function toast(message) {
    let node = document.querySelector("#nebula-desktop-toast");
    if (!node) {
      node = document.createElement("div");
      node.id = "nebula-desktop-toast";
      Object.assign(node.style, {
        position: "fixed", left: "50%", bottom: "28px", zIndex: "100",
        transform: "translateX(-50%)", padding: "11px 16px", borderRadius: "999px",
        color: "white", background: "rgba(10,40,72,.92)", backdropFilter: "blur(16px)",
        boxShadow: "0 12px 30px rgba(8,35,66,.25)", fontSize: "11px",
      });
      document.body.appendChild(node);
    }
    node.textContent = message;
    node.style.opacity = "1";
    clearTimeout(node.__timer);
    node.__timer = setTimeout(() => { node.style.opacity = "0"; }, 2600);
  }

  function applyAppearance(settings = state.settings || {}) {
    const theme = settings.theme || "#2b70de";
    const hex = theme.replace("#", "");
    const normalized = hex.length === 3 ? hex.split("").map((char) => char + char).join("") : hex;
    const rgb = normalized.length === 6 ? [0, 2, 4].map((index) => parseInt(normalized.slice(index, index + 2), 16)).join(",") : "43,112,222";
    document.documentElement.style.setProperty("--blue", theme);
    document.documentElement.style.setProperty("--accent-rgb", rgb);
    document.documentElement.style.setProperty("--theme-deep", `color-mix(in srgb, ${theme} 42%, #071f3d)`);
    document.documentElement.style.setProperty("--theme-soft", `color-mix(in srgb, ${theme} 14%, white)`);
    const opacity = Math.max(0.35, Math.min(1, Number(settings.opacity ?? 0.72)));
    document.documentElement.style.setProperty("--glass", `rgba(255,255,255,${opacity})`);
    let overrides = document.querySelector("#nebula-theme-overrides");
    if (!overrides) { overrides = document.createElement("style"); overrides.id = "nebula-theme-overrides"; document.head.appendChild(overrides); }
    overrides.textContent = `
      :root{--ink:color-mix(in srgb,var(--blue) 31%,#071f3d);--muted:color-mix(in srgb,var(--blue) 28%,#60758e);--line:color-mix(in srgb,var(--blue) 20%,rgba(255,255,255,.86));--surface:color-mix(in srgb,white ${Math.round(opacity * 100)}%,var(--blue));--surface-soft:color-mix(in srgb,white 86%,var(--blue));--surface-tint:color-mix(in srgb,white 72%,var(--blue))}
      body{background-color:color-mix(in srgb,var(--blue) 16%,#f6f2fa)!important;color:var(--ink)!important}
      body:before{background-image:linear-gradient(rgba(var(--accent-rgb),.075) 1px,transparent 1px),linear-gradient(90deg,rgba(var(--accent-rgb),.075) 1px,transparent 1px)!important}
      .ambient.a1{background:rgba(var(--accent-rgb),.24)!important}.ambient.a2{background:color-mix(in srgb,var(--blue) 18%,white)!important}
      .card,.settings-panel,.route-preview,.focus-settings,.source-setting,.app-grid a,.paperlist a{background-color:var(--surface)!important;border-color:var(--line)!important}
      .tasks-card,.pomodoro-card,.podcast-card,.pet-card,.calendar-card{background:linear-gradient(145deg,var(--surface),var(--surface-tint))!important}
      .brandmark,.timer-actions button:first-child,.focus-apply,.primary-action,.source-setting>i.on,.player a,.GH,.sync-dock{background:var(--theme-deep)!important;color:white!important}
      .nexus-card{background:linear-gradient(115deg,var(--theme-deep) 0 28%,var(--surface-tint) 28% 100%)!important}
      .nexus-title{background:var(--theme-deep)!important}.cover{background:linear-gradient(160deg,var(--theme-deep) 0 55%,color-mix(in srgb,var(--blue) 54%,white) 55%)!important}
      .HF{background:color-mix(in srgb,var(--blue) 18%,#fff0b5)!important;color:var(--ink)!important}
      .leadnews{background:linear-gradient(135deg,var(--theme-deep),var(--blue))!important}.newsrow a,.source,.app-glyph,.live,.streak,.taskcopy small,.softlink,.seg{background:var(--theme-soft)!important}
      .timer-ring{background:conic-gradient(var(--blue) 0 var(--focus-progress,100%),color-mix(in srgb,white 72%,var(--blue)) var(--focus-progress,100%) 100%)!important}.timer-ring>div{background:var(--surface-soft)!important}
      h1 i,.kicker,.eyebrow,.cardhead>a,.softlink,.count,.folders span,.hotlist i,.live,.streak,.paper-no,.progress-item span{color:var(--blue)!important}
      .track{background:color-mix(in srgb,var(--blue) 16%,white)!important}.track span,.spark i{background:linear-gradient(90deg,rgba(var(--accent-rgb),.42),var(--blue))!important}
      .seg .active,.focus-settings>div button:hover{color:var(--blue)!important}.connect{border-color:rgba(var(--accent-rgb),.35)!important}
      input[type=checkbox]{accent-color:var(--blue)!important}::selection{background:color-mix(in srgb,var(--blue) 30%,white)}
      /* Market terminal follows the board DIY palette; red/green remain price semantics. */
      .market-card.nebula-market-terminal{--market-base:color-mix(in srgb,var(--blue) 34%,#07131f);--market-panel:color-mix(in srgb,var(--blue) 22%,#0c1823);--market-line:color-mix(in srgb,var(--blue) 38%,rgba(255,255,255,.18));--market-text:color-mix(in srgb,white 82%,var(--blue));background:linear-gradient(145deg,var(--market-base),var(--market-panel))!important;border-color:var(--market-line)!important;color:var(--market-text)!important}
      .market-card.nebula-market-terminal .market-terminal-shell,.market-card.nebula-market-terminal .market-chart,.market-card.nebula-market-terminal .market-chart-wrap{background:transparent!important;color:var(--market-text)!important}
      .market-card.nebula-market-terminal .market-terminal-head,.market-card.nebula-market-terminal .market-terminal-controls,.market-card.nebula-market-terminal .market-terminal-subbar,.market-card.nebula-market-terminal .market-terminal-foot{border-color:var(--market-line)!important}
      .market-card.nebula-market-terminal .market-terminal-brand,.market-card.nebula-market-terminal .market-terminal-brand b,.market-card.nebula-market-terminal .market-terminal-quote strong,.market-card.nebula-market-terminal .market-ohlc{color:var(--market-text)!important}
      .market-card.nebula-market-terminal .market-terminal-brand i,.market-card.nebula-market-terminal .market-periods button.active{background:var(--blue)!important;box-shadow:0 0 14px rgba(var(--accent-rgb),.42)!important}
      .market-card.nebula-market-terminal .market-search input,.market-card.nebula-market-terminal .market-search-results,.market-card.nebula-market-terminal .market-watchlist button{background:color-mix(in srgb,var(--market-panel) 78%,white)!important;border-color:var(--market-line)!important;color:var(--market-text)!important}
      .market-card.nebula-market-terminal .market-terminal-refresh,.market-card.nebula-market-terminal .market-search button{background:var(--blue)!important;color:white!important}
      .nebula-layout-library{color:var(--ink)!important;border-color:color-mix(in srgb,var(--blue) 46%,transparent)!important;background:color-mix(in srgb,var(--surface) 76%,transparent)!important}
      .nebula-layout-library h3,.nebula-layout-library .nebula-layout-kicker{color:var(--blue)!important}.nebula-layout-library p{color:var(--muted)!important}.nebula-layout-current{border-color:color-mix(in srgb,var(--blue) 34%,transparent)!important;background:var(--surface)!important;color:var(--theme-deep)!important}
      .nebula-layout-add{border-color:color-mix(in srgb,var(--blue) 38%,transparent)!important;background:var(--surface)!important;color:var(--theme-deep)!important}.nebula-layout-add:hover{background:var(--theme-soft)!important}
    `;
    if (settings.wallpaper) {
      const url = `file:///${String(settings.wallpaper).replace(/\\/g, "/")}`;
      document.body.style.backgroundImage = `linear-gradient(rgba(${rgb},.16),rgba(${rgb},.16)),url("${encodeURI(url)}")`;
      document.body.style.backgroundSize = "cover";
      document.body.style.backgroundAttachment = "fixed";
      document.body.style.backgroundPosition = "center";
    } else document.body.style.backgroundImage = "";
  }

  function renderDisconnected() {
    const taskList = document.querySelector(".tasklist");
    if (taskList) taskList.innerHTML = '<div style="padding:28px 2px;color:#6f8298;font-size:12px">未连接 Obsidian Vault</div>';
    const completion = document.querySelector(".completion");
    if (completion) completion.innerHTML = '<span>等待本地数据</span><div class="track"><span style="width:0%"></span></div>';
    if (state.todayPlan) renderTodayTaskPlan(state.todayPlan);
    const folders = document.querySelector(".folders");
    if (folders) folders.innerHTML = '<div style="padding:28px 0;color:#6f8298;font-size:12px">选择本地 Vault 后显示目录</div>';
    const count = document.querySelector(".vault-card .count");
    if (count) count.textContent = "—";
    document.querySelectorAll(".market-card .stocks, .market-card .spark").forEach((node) => { node.style.display = "none"; });
    const disclaimer = document.querySelector(".market-card .disclaimer");
    if (disclaimer) disclaimer.innerHTML = '<a href="https://www.cls.cn/" style="margin-right:12px;color:#3975bb">财联社 ↗</a><a href="https://quote.eastmoney.com/stockhotmap/" style="color:#3975bb">东方财富热力图 ↗</a>';
    const papers = document.querySelector(".paperlist");
    if (papers) papers.innerHTML = '<div style="padding:28px 2px;color:#6f8298;font-size:12px">连接研究来源并完成授权后，才会根据 Vault 研究主题显示推荐</div>';
    const hotList = document.querySelector(".hotlist");
    if (hotList) hotList.innerHTML = '<div style="padding:28px 2px;color:#6f8298;font-size:12px">正在读取真实热点…</div>';
    document.querySelectorAll(".progress-card .progress-item").forEach((node) => { node.style.display = "none"; });
    const progressCard = document.querySelector(".progress-card");
    if (progressCard) {
      const kicker = progressCard.querySelector(".kicker");
      const heading = progressCard.querySelector("h2");
      const streak = progressCard.querySelector(".streak");
      if (kicker) kicker.textContent = "READING & ENGLISH";
      if (heading) heading.textContent = "阅读与英语";
      if (streak) streak.textContent = "未连接";
      if (!progressCard.querySelector(".nebula-empty")) progressCard.insertAdjacentHTML("beforeend", '<div class="nebula-empty" style="padding:28px 2px;color:#6f8298;font-size:12px">微信读书、单词、句子、英语新闻与论文进度尚未连接</div>');
    }
    const podcastCopy = document.querySelector(".podcast-card .podcopy");
    if (podcastCopy) podcastCopy.innerHTML = '<span class="kicker">PODCAST</span><h2>小宇宙未连接</h2><p>授权后显示真实订阅与播放进度</p>';
    const podcastCover = document.querySelector(".podcast-card .cover");
    if (podcastCover) podcastCover.innerHTML = '<span>小宇宙</span><b>未连接</b>';
    const recap = document.querySelector(".recap");
    if (recap) recap.innerHTML = '<span class="kicker">YESTERDAY</span><b>等待 Obsidian 日记</b><small>只分析你手动选择的本地日记</small>';
    const recommend = document.querySelector(".recommend");
    if (recommend) recommend.innerHTML = '<span class="kicker">TODAY’S NEXT MOVE</span><b>等待人工确认</b><small>生成建议前先选择允许读取的日记</small>';
    const live = document.querySelector(".briefing-card .live");
    if (live) live.textContent = "未连接";
    const leadNews = document.querySelector(".briefing-card .leadnews");
    if (leadNews) {
      leadNews.href = "https://www.toutiao.com/";
      leadNews.dataset.newsSource = "toutiao";
      leadNews.innerHTML = '<small>今日头条 · 固定来源</small><b>连接来源后显示标题概要</b><span>默认 3 条，可在资讯来源中调整 <i>→</i></span>';
    }
    const newsRow = document.querySelector(".briefing-card .newsrow");
    if (newsRow) newsRow.innerHTML = '<a href="https://www.toutiao.com/"><small>今日头条</small><b>打开来源</b></a><a href="https://weixin.sogou.com/"><small>微信公众号</small><b>等待订阅地址</b></a>';
    const nexusTitle = document.querySelector(".nexus-title");
    if (nexusTitle) {
      const kicker = nexusTitle.querySelector(".kicker");
      const title = nexusTitle.querySelector("h2");
      const copy = nexusTitle.querySelector("p");
      if (kicker) kicker.textContent = "OBSIDIAN + N / LOCAL DESKTOP";
      if (title) title.textContent = "数据流与人工审核";
      if (copy) copy.textContent = "这里只展示数据如何进入 Obsidian；所有登录与授权统一从右上角“连接中心”进入。";
    }
    const flow = document.querySelector(".flowline");
    if (flow) flow.innerHTML = '<span>INPUT</span><b>网页 / App / 本地文件</b><i>→</i><span>REVIEW</span><b>人工筛选 · 勾选确认</b><i>→</i><span>CORE</span><b>Obsidian Inbox / Daily</b>';
    document.querySelectorAll(".app-grid a").forEach((item) => {
      const mode = item.querySelector("em");
      if (mode?.textContent === "AGENT" || mode?.textContent === "AUTO") mode.textContent = "未连接";
    });
  }

  function renderImportedBriefing() {
    const card = document.querySelector(".briefing-card");
    const items = Array.isArray(state.settings?.briefingItems) ? state.settings.briefingItems : [];
    if (!card || !items.length) return;
    const lead = card.querySelector(".leadnews");
    const rows = card.querySelector(".newsrow");
    const open = (item) => `<a href="${escapeHtml(item.url)}" data-open-briefing="${escapeHtml(item.url)}"><small>${escapeHtml(item.source || "今日头条")}</small><b>${escapeHtml(item.title)}</b><i>↗</i></a>`;
    const profile = state.settings?.briefingProfile;
    const localSources = profile?.sources ? [profile.sources.obsidian?.matchedTopics ? "Obsidian" : "", profile.sources.codex?.matchedTopics ? "Codex" : ""].filter(Boolean) : [];
    const sourceLabel = profile?.keywords?.length ? `${localSources.length ? `已读取 ${localSources.join(" + ")}` : "研究兴趣画像"} · ${profile.keywords.slice(0, 3).join(" · ")}` : "资讯已更新";    if (lead) lead.innerHTML = `<small>${escapeHtml(sourceLabel)}</small><b>${escapeHtml(items[0].title)}</b><span><em>${new Date(state.settings.briefingUpdatedAt || Date.now()).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}</em><i>↗</i></span>`;
    if (rows) rows.innerHTML = items.slice(1, 3).map(open).join("");
    card.querySelectorAll("[data-open-briefing]").forEach((node) => node.addEventListener("click", (event) => { event.preventDefault(); window.nebula.openMiniWeb(node.dataset.openBriefing); }));
    lead?.addEventListener("click", () => window.nebula.openMiniWeb(items[0].url), { once: true });
  }

  function renderTodayTaskPlan(plan) {
    state.todayPlan = plan;
    const taskList = document.querySelector(".tasks-card .tasklist");
    const completion = document.querySelector(".tasks-card .completion");
    const status = document.querySelector(".nebula-task-planner-status");
    if (!taskList || !completion) return;
    const items = Array.isArray(plan?.items) ? plan.items : [];
    const vaultTasks = state.vault?.tasks || [];
    const locallyCompleted = new Set(state.settings?.completedTaskIds || []);
    const isDone = (item) => item.origin === "obsidian"
      ? vaultTasks.some((task) => ((item.originId && task.id === item.originId) || (task.file === item.file && task.title === item.title)) && task.done)
      : locallyCompleted.has(`${item.origin}:${item.originId || item.title}`);
    const doneCount = items.filter(isDone).length;
    if (!items.length) {
      taskList.innerHTML = `<div class="nebula-task-empty">${escapeHtml(plan?.message || "没有可用于生成今日计划的任务")}</div>`;
    } else {
      taskList.innerHTML = items.map((item) => {
        const done = isDone(item);
        const sourceLabel = item.origin === "codex" ? "Codex" : "Obsidian";
        const due = item.dueDate ? ` · ${escapeHtml(item.dueDate.slice(5))}` : "";
        return `<button class="task nebula-planned-task ${done ? "is-done" : ""}" data-task-origin="${escapeHtml(item.origin)}" data-task-id="${escapeHtml(item.originId || "")}" data-task-title="${escapeHtml(item.title)}" data-note-file="${escapeHtml(item.file || "")}">
          <span class="check">${done ? "✓" : ""}</span>
          <span class="taskcopy"><b>${escapeHtml(item.title)}</b><small>${sourceLabel}${due}</small></span>
          <time class="task-priority task-priority-${escapeHtml(item.priority || "routine")}">${escapeHtml(item.priorityLabel || "常规")}</time>
        </button>`;
      }).join("");
    }
    const value = items.length ? Math.round(doneCount / items.length * 100) : 0;
    const generated = plan?.generatedAt ? new Date(plan.generatedAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", hour12: false }) : "--:--";
    completion.innerHTML = `<span>${doneCount} / ${items.length} 已完成 · ${generated} 生成</span><div class="track"><span style="width:${value}%"></span></div>`;
    if (status) status.textContent = plan?.message || `已生成 ${items.length} 条今日任务`;
  }

  async function toggleVaultTask(button) {
    if (!state.settings?.vaultPath) { toast("请先连接 Obsidian Vault"); return; }
    const taskId = button.dataset.taskId;
    if (!taskId) { toast("这条任务无法定位到原始 Markdown"); return; }
    const done = !button.classList.contains("is-done");
    button.disabled = true;
    try {
      await window.nebula.setVaultTaskDone({ vaultPath: state.settings.vaultPath, taskId, done });
      renderVault(await window.nebula.scanVault(state.settings.vaultPath));
      if (state.todayPlan) renderTodayTaskPlan(state.todayPlan);
      toast(done ? "已完成，并写回 Obsidian" : "已取消完成，并写回 Obsidian");
    } catch (error) { toast(`更新待办失败：${error.message || error}`); }
    finally { button.disabled = false; }
  }

  async function toggleCodexTask(button) {
    const id = `codex:${button.dataset.taskId || button.dataset.taskTitle || ""}`;
    if (id === "codex:") { toast("这条任务无法定位"); return; }
    const completed = new Set(state.settings?.completedTaskIds || []);
    const done = !completed.has(id);
    if (done) completed.add(id); else completed.delete(id);
    button.disabled = true;
    try {
      state.settings = await window.nebula.setSettings({ completedTaskIds: [...completed] });
      if (state.todayPlan) renderTodayTaskPlan(state.todayPlan);
      toast(done ? "已标记完成" : "已取消完成");
    } catch (error) { toast(`更新任务失败：${error.message || error}`); }
    finally { button.disabled = false; }
  }

  function renderVault(data) {
    state.vault = data;
    renderDisconnected();
    const taskList = document.querySelector(".tasklist");
    if (taskList) {
      taskList.innerHTML = data.tasks.length ? data.tasks.slice(0, 6).map((task) => `
        <button class="task ${task.done ? "is-done" : ""}" data-note-file="${escapeHtml(task.file)}">
          <span class="check">${task.done ? "✓" : ""}</span>
          <span class="taskcopy"><b>${escapeHtml(task.title)}</b><small>${escapeHtml(shortPath(task.file))}</small></span>
          <time>${task.done ? "完成" : "待办"}</time>
        </button>`).join("") : '<div style="padding:28px 2px;color:#6f8298;font-size:12px">Vault 中没有 Markdown 待办</div>';
    }
    const completion = document.querySelector(".completion");
    if (completion) {
      const value = data.stats.total ? Math.round(data.stats.done / data.stats.total * 100) : 0;
      completion.innerHTML = `<span>${data.stats.done} / ${data.stats.total} 已完成</span><div class="track"><span style="width:${value}%"></span></div>`;
    }
    if (state.todayPlan) renderTodayTaskPlan(state.todayPlan);
    const folders = document.querySelector(".folders");
    if (folders) folders.innerHTML = data.folders.length ? data.folders.slice(0, 4).map((folder) => `
      <a href="obsidian://open"><span>◌</span><b>${escapeHtml(folder.name)}</b><em>${folder.count}</em></a>`).join("") : '<div style="padding:28px 0;color:#6f8298;font-size:12px">Vault 根目录暂无笔记</div>';
    const count = document.querySelector(".vault-card .count");
    if (count) count.textContent = String(data.files);
    const sub = document.querySelector("header .sub");
    if (sub) sub.textContent = `已连接本地 Obsidian Vault · ${data.files} 篇 Markdown 笔记`;
  }

  function researchQueryFromVault(vault) {
    const raw = [...(vault?.tasks || []).filter((item) => !item.done).map((item) => item.title), ...(vault?.recent || []).map((item) => item.name)].join(" ");
    const words = raw.match(/[A-Za-z][A-Za-z0-9+.-]{3,}/g) || [];
    const unique = [...new Set(words.map((word) => word.toLowerCase()))].filter((word) => !["with", "from", "this", "that", "note", "notes", "task", "todo", "read", "wiki"].includes(word));
    return unique.slice(0, 5).join(" ");
  }

  function renderRadarNews(items = []) {
    const card = document.querySelector(".briefing-card");
    if (!card || !items.length) return;
    const lead = card.querySelector(".leadnews");
    const rows = card.querySelector(".newsrow");
    if (lead) {
      const item = items[0];
      lead.href = item.url;
      lead.innerHTML = `<small>研究相关资讯 · ${escapeHtml(item.summary || "新闻")}</small><b>${escapeHtml(item.title)}</b><span>${escapeHtml(item.meta || "刚刚更新")} <i>→</i></span>`;
      lead.onclick = (event) => { event.preventDefault(); window.nebula.openMiniWeb(item.url); };
    }
    if (rows) {
      rows.replaceChildren();
      items.slice(1, 3).forEach((item) => {
        const link = document.createElement("a");
        link.href = item.url;
        link.innerHTML = `<small>${escapeHtml(item.summary || "新闻")}</small><b>${escapeHtml(item.title)}</b>`;
        link.addEventListener("click", (event) => { event.preventDefault(); window.nebula.openMiniWeb(item.url); });
        rows.appendChild(link);
      });
    }
    const live = card.querySelector(".live");
    if (live) live.textContent = "已同步";
  }

  function renderRadarPapers(papers = [], profile = null) {
    const list = document.querySelector(".paperlist");
    const subtitle = document.querySelector(".papers-card .cardhead p");
    if (!list) return;
    if (subtitle) {
      const stamp = profile?.generatedAt ? new Date(profile.generatedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
      subtitle.textContent = profile?.keywords?.length ? `本地研究画像：${profile.keywords.join(" · ")} ${stamp ? `· ${stamp} 更新` : ""}` : "等待本地研究画像";
    }
    list.innerHTML = papers.length ? papers.map((paper, index) => `<a href="${escapeHtml(paper.url)}" data-open-paper="${escapeHtml(paper.url)}"><span class="paper-no">${String(index + 1).padStart(2, "0")}</span><span><em>arXiv · ${escapeHtml(paper.published || "new")}</em><b>${escapeHtml(paper.title)}</b><small>${escapeHtml(paper.summary.slice(0, 130))}</small></span><i>↗</i></a>`).join("") : '<div style="padding:28px 2px;color:#6f8298;font-size:12px">还没有成功缓存的个性化论文。点击“更新个人推荐”后生成。</div>';
    list.querySelectorAll("[data-open-paper]").forEach((node) => node.addEventListener("click", (event) => { event.preventDefault(); window.nebula.openMiniWeb(node.dataset.openPaper); }));
  }

  async function renderPersonalResearchRadar({ force = false } = {}) {
    const card = document.querySelector(".papers-card");
    if (!card || !window.nebula.getResearchRadar) return;
    let refresh = card.querySelector("[data-radar-refresh]");
    if (!refresh) {
      refresh = document.createElement("button");
      refresh.dataset.radarRefresh = "true";
      refresh.textContent = "更新个人推荐";
      refresh.style.cssText = "border:0;border-radius:999px;padding:7px 10px;background:var(--theme-deep);color:white;font-size:9px;cursor:pointer";
      card.querySelector(".cardhead")?.appendChild(refresh);
      refresh.addEventListener("click", async () => {
        state.settings = await window.nebula.setSettings({ researchSearchAuthorized: true });
        await renderPersonalResearchRadar({ force: true });
      });
    }
    let record = await window.nebula.getResearchRadar();
    // Do not silently crawl the web every time the dashboard opens.  The
    // persisted snapshot is refreshed only when its configured cadence is due
    // (or when the user presses the update button).
    const radarCadence = Math.max(5, Number(state.settings?.refreshSchedule?.papers) || 1440) * 60000;
    const briefingCadence = Math.max(5, Number(state.settings?.refreshSchedule?.news) || 180) * 60000;
    const stale = !record?.lastSuccessAt || record?.data?.profile?.version !== 3 || Date.now() - record.lastSuccessAt > radarCadence;
    const briefingStale = !state.settings?.briefingUpdatedAt || Date.now() - state.settings.briefingUpdatedAt > briefingCadence;
    const authorised = state.settings?.researchSearchAuthorized !== false && Boolean(state.settings?.vaultPath || state.settings?.codexPath);
    if (force || (authorised && (stale || briefingStale))) {
      refresh.disabled = true; refresh.textContent = "正在更新…";
      record = await window.nebula.refreshResearchRadar({ count: Math.max(1, Math.min(8, Number(state.settings?.paperCount) || 4)), trigger: force ? "user" : "startup" });
      refresh.disabled = false; refresh.textContent = "更新个人推荐";
    }
    state.radar = record?.data || null;
    renderRadarPapers(state.radar?.papers || [], state.radar?.profile || null);
    renderRadarNews(state.radar?.news || []);
    renderImportedBriefing();
    const count = state.review.length;
    if (refresh && state.radar?.profile) refresh.title = `本地画像：${state.radar.profile.summary || "已更新"}；${count} 条等待人工审核`;
    if (document.querySelector(".pulse-card .nebula-dev-controls")) await renderDevFeed();
  }

  function closeModal() {
    document.querySelector("#nebula-local-settings")?.remove();
  }

  async function refreshConnectorBadges(scope = document) {
    const buttons = [...scope.querySelectorAll("button[data-connector][data-url]")];
    await Promise.all(buttons.map(async (button) => {
      const status = await window.nebula.getConnectorStatus(button.dataset.url);
      const badge = button.querySelector("em");
      const detail = button.querySelector("small");
      const toggle = button.querySelector(":scope > i");
      if (status.signedIn) {
        if (badge) badge.textContent = "已登录";
        if (detail) detail.textContent = "登录会话已保存 · 数据读取连接器尚未实现";
        toggle?.classList.add("on");
      } else {
        if (badge) badge.textContent = "未登录";
        toggle?.classList.remove("on");
      }
    }));
  }

  function addDialogNavigation(shell, back = renderSettings) {
    const head = shell.querySelector(".settings-head");
    const close = head?.querySelector('button[data-action="close"]');
    if (!head || !close || head.querySelector('[data-action="back"]')) return;
    const actions = document.createElement("span");
    actions.style.cssText = "display:flex;gap:7px;align-items:center";
    const backButton = document.createElement("button");
    backButton.dataset.action = "back";
    backButton.type = "button";
    backButton.title = "返回连接中心";
    backButton.setAttribute("aria-label", "返回连接中心");
    backButton.textContent = "←";
    close.before(backButton);
    actions.append(backButton, close);
    head.appendChild(actions);
    shell.addEventListener("click", (event) => {
      if (event.target.closest('button[data-action="back"]')) back();
    });
  }

  function installReadingAndEnglishCards() {
    const bookCard = document.querySelector(".progress-card");
    if (!bookCard) return;
    bookCard.querySelector(".kicker")?.replaceChildren("WECHAT READING");
    bookCard.querySelector("h2")?.replaceChildren("微信读书书柜");
    const empty = bookCard.querySelector(".nebula-empty");
    if (empty) empty.textContent = "连接微信读书后显示真实书架与阅读进度";
    if (!bookCard.querySelector('[data-connector="weread"]')) {
      const connect = document.createElement("button");
      connect.className = "source-setting nebula-weread-connect";
      connect.dataset.connector = "weread";
      connect.dataset.url = "https://weread.qq.com/";
      connect.style.cssText = "width:100%;margin-top:10px;text-align:left";
      connect.innerHTML = '<span class="source-icon">书</span><span><b>连接微信读书</b><small>独立保存登录会话</small></span><em>检测中</em><i><u></u></i>';
      connect.addEventListener("click", () => window.nebula.openMiniWeb(connect.dataset.url));
      bookCard.appendChild(connect);
      refreshConnectorBadges(bookCard);
    }
    if (!document.querySelector(".english-card")) {
      const english = document.createElement("article");
      english.className = `${bookCard.className} english-card`;
      english.innerHTML = `<span class="kicker">ENGLISH CORNER</span><h2>英语角</h2><span class="streak">独立板块</span><div class="nebula-empty" style="padding:20px 2px 12px;color:#6f8298;font-size:12px">单词、句子、英语新闻、视频与论文阅读进度独立管理</div><form class="nebula-english-search" style="display:flex;gap:7px"><select aria-label="英语来源" style="border:1px solid var(--line);border-radius:999px;background:rgba(255,255,255,.72);padding:8px;font-size:9px"><option value="https://bbdc.cn/">不背单词</option><option value="https://www.bbc.com/news">BBC</option><option value="https://www.youtube.com/results?search_query=">英语视频</option></select><input aria-label="英语内容搜索" placeholder="搜索单词、句子或新闻" style="min-width:0;flex:1;border:1px solid var(--line);border-radius:999px;background:rgba(255,255,255,.72);padding:8px 11px;outline:none;font-size:9px"><button style="border:0;border-radius:999px;background:var(--theme-deep);color:white;padding:8px 12px;cursor:pointer">搜索</button></form>`;
      english.querySelector("form").addEventListener("submit", (event) => {
        event.preventDefault();
        const source = english.querySelector("select").value;
        const query = english.querySelector("input").value.trim();
        const url = source.includes("youtube.com/results") ? `${source}${encodeURIComponent(query || "English learning")}` : query ? `https://www.bing.com/search?q=${encodeURIComponent(`${query} site:${new URL(source).hostname}`)}` : source;
        window.nebula.openMiniWeb(url);
      });
      bookCard.after(english);
    }
  }

  function installPodcastUrl() {
    const card = document.querySelector(".podcast-card");
    if (!card || card.querySelector(".nebula-podcast-url")) return;
    const saved = state.settings?.podcastUrl || "";
    const meta = state.settings?.podcastMeta || null;
    const renderMeta = (nextMeta) => {
      if (!nextMeta?.title) return;
      const copy = card.querySelector(".podcopy");
      const cover = card.querySelector(".cover");
      if (cover) {
        cover.innerHTML = `<span>小宇宙 · 已读取</span><b>${escapeHtml(nextMeta.title).slice(0, 18)}</b><i>OPEN<br/>EPISODE</i>`;
        cover.style.backgroundImage = nextMeta.image ? `linear-gradient(160deg,rgba(11,39,76,.48),rgba(87,155,208,.35)),url("${escapeHtml(nextMeta.image)}")` : "";
        cover.style.backgroundSize = "cover";
        cover.style.backgroundPosition = "center";
      }
      if (copy) copy.innerHTML = `<span class="kicker">PODCAST / 已同步</span><h2>${escapeHtml(nextMeta.title)}</h2><p>${escapeHtml(nextMeta.description || "已从你打开的小宇宙页面读取节目资料；点击打开可在小窗口继续播放。")}</p><div class="player"><button type="button" data-podcast-open>↗</button><a href="${escapeHtml(nextMeta.url || saved)}" data-podcast-open aria-label="打开小宇宙节目">▶</a></div>`;
      card.querySelectorAll("[data-podcast-open]").forEach((node) => node.addEventListener("click", (event) => { event.preventDefault(); window.nebula.openMiniWeb(nextMeta.url || saved); }));
    };
    renderMeta(meta);
    const form = document.createElement("form");
    form.className = "nebula-podcast-url";
    form.style.cssText = "display:flex;gap:7px;margin-top:12px;position:relative;z-index:3";
    form.innerHTML = `<input aria-label="小宇宙节目或单集链接" placeholder="粘贴小宇宙节目或单集 URL" value="${escapeHtml(saved)}" style="min-width:0;flex:1;border:1px solid var(--line);border-radius:999px;background:rgba(255,255,255,.72);padding:8px 11px;outline:none;font-size:9px"><button type="submit" style="border:0;border-radius:999px;background:var(--theme-deep);color:white;padding:8px 12px;cursor:pointer;font-size:9px">${saved ? "打开" : "保存"}</button>`;
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const url = form.querySelector("input").value.trim();
      if (!/^https?:\/\//i.test(url)) { toast("请输入有效的小宇宙 URL"); return; }
      state.settings = await window.nebula.setSettings({ podcastUrl: url });
      form.querySelector("button").textContent = "打开";
      const copy = card.querySelector(".podcopy");
      if (copy) copy.innerHTML = '<span class="kicker">PODCAST</span><h2>小宇宙已设置</h2><p>点击打开你保存的节目或单集</p>';
      await window.nebula.openMiniWeb(url);
    });
    card.appendChild(form);
    const cover = card.querySelector(".cover");
    cover?.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      const url = state.settings?.podcastUrl;
      if (url) window.nebula.openMiniWeb(url);
      else form.querySelector("input").focus();
    }, true);
  }

  function installPetLawn() {
    const card = document.querySelector(".pet-card");
    if (!card || card.dataset.nebulaPetLawn) return;
    card.dataset.nebulaPetLawn = "true";
    card.classList.add("nebula-pet-lawn");
    card.classList.remove("span-12");
    card.classList.add("span-3", "nebula-pet-square");
    // The React starter layout gives `.pet-card` a narrow first column using
    // `!important`; set these values inline so the garden cannot collapse
    // when that legacy stylesheet loads after this bridge.
    card.style.setProperty("display", "grid", "important");
    card.style.setProperty("grid-template-columns", "1fr", "important");
    card.style.setProperty("gap", "0", "important");
    card.style.setProperty("padding", "0", "important");
    card.style.setProperty("min-height", "278px", "important");
    card.style.setProperty("background", "rgba(255,255,255,.72)", "important");
    if (!document.querySelector("#nebula-pet-lawn-style")) {
      const style = document.createElement("style");
      style.id = "nebula-pet-lawn-style";
      style.textContent = `
        article.card.pet-card.nebula-pet-lawn{position:relative!important;overflow:hidden!important;min-height:230px!important;display:grid!important;grid-template-columns:minmax(300px,.82fr) minmax(420px,1.18fr)!important;gap:0!important;padding:0!important;background:linear-gradient(125deg,#e5f7ff 0%,#effcff 55%,#d7f2ce 100%)!important}
        .pet-lawn-copy{position:relative;z-index:2;display:flex;flex-direction:column;justify-content:center;padding:34px 40px;background:linear-gradient(90deg,rgba(255,255,255,.84),rgba(255,255,255,.35));border-right:1px solid rgba(88,149,116,.14)}
        .pet-lawn-copy h2{margin:7px 0 9px;font:400 clamp(25px,2.1vw,34px) Georgia,"Microsoft YaHei",serif;color:#173f52}.pet-lawn-copy p{max-width:360px;margin:0;color:#56748a;font-size:11px;line-height:1.75}.pet-lawn-actions{display:flex;gap:8px;margin-top:17px}.pet-lawn-actions button{border:1px solid rgba(51,115,91,.18);border-radius:999px;padding:9px 13px;background:rgba(255,255,255,.76);color:#265d4d;font-size:10px;cursor:pointer}.pet-lawn-actions button:first-child{background:#397d61;color:white;border-color:#397d61}.pet-lawn-actions button:hover{transform:translateY(-1px);box-shadow:0 8px 18px rgba(47,107,82,.16)}
        .pet-lawn-stage{position:relative;min-height:205px;overflow:hidden;background:linear-gradient(#cceeff 0 48%,#c3edbd 48% 100%)}.pet-lawn-stage:before{content:"";position:absolute;inset:0;background:radial-gradient(circle at 70% 15%,rgba(255,255,255,.83) 0 7px,transparent 8px),radial-gradient(circle at 28% 26%,rgba(255,255,255,.55) 0 5px,transparent 6px);opacity:.75}.pet-lawn-cloud{position:absolute;width:82px;height:25px;border-radius:999px;background:rgba(255,255,255,.78);filter:blur(.2px)}.pet-lawn-cloud:before,.pet-lawn-cloud:after{content:"";position:absolute;border-radius:50%;background:inherit}.pet-lawn-cloud:before{width:32px;height:32px;left:13px;bottom:6px}.pet-lawn-cloud:after{width:43px;height:43px;right:10px;bottom:5px}.cloud-a{top:28px;left:12%}.cloud-b{top:58px;right:10%;transform:scale(.66);opacity:.78}.pet-lawn-hill{position:absolute;bottom:-53px;border-radius:50% 50% 0 0}.hill-back{left:-10%;width:85%;height:138px;background:#9bd59b}.hill-front{right:-14%;width:88%;height:122px;background:#73bd7a}.pet-lawn-path{position:absolute;z-index:1;right:11%;bottom:-23px;width:185px;height:110px;border:19px solid rgba(247,239,194,.82);border-bottom:0;border-radius:50% 50% 0 0;transform:rotate(-15deg)}.pet-lawn-bunny{position:absolute;z-index:3;right:28%;bottom:20px;border:0;background:transparent;font-size:78px;line-height:1;filter:drop-shadow(0 8px 5px rgba(26,83,48,.22));cursor:pointer;transition:transform .18s ease}.pet-lawn-bunny:hover{transform:translateY(-8px) rotate(-4deg)}.pet-lawn-stage small{position:absolute;z-index:4;right:16px;bottom:10px;color:rgba(20,91,53,.8);font-size:9px;letter-spacing:.06em}.pet-lawn-flower{position:absolute;z-index:2;color:#fff6a5;font-size:17px;text-shadow:0 1px 0 #dea4b7}.flower-a{bottom:34px;left:26%}.flower-b{bottom:63px;right:13%;font-size:12px}@media(max-width:760px){.nebula-pet-lawn{grid-template-columns:1fr!important}.pet-lawn-copy{padding:27px 25px}.pet-lawn-stage{min-height:170px}}
      `;
      document.head.appendChild(style);
    }
    card.innerHTML = `
      <section class="pet-lawn-copy"><span class="kicker">PET GARDEN / 独立平台</span><h2>Lumpa 在草坪上</h2><p>独立桌宠，不参与数据抓取；可单独移动、锁定位置和调整显示。</p><div class="pet-lawn-actions"><button type="button" data-open-pet>打开桌宠</button><button type="button" data-pet-settings>设置</button></div></section>
      <section class="pet-lawn-stage" aria-label="桌宠草坪空间"><div class="pet-lawn-cloud cloud-a"></div><div class="pet-lawn-cloud cloud-b"></div><div class="pet-lawn-hill hill-back"></div><div class="pet-lawn-hill hill-front"></div><div class="pet-lawn-path"></div><div class="pet-lawn-flower flower-a">✦</div><div class="pet-lawn-flower flower-b">✦</div><button type="button" class="pet-lawn-bunny" data-open-pet aria-label="打开可拖动的 Lumpa 桌宠"><img src="../pet-assets/lumpa-rabbit/talk_closed.png" alt="Lumpa 桌宠" /></button><small>独立窗口 · 可拖动 · 位置会记住</small></section>`;
    card.innerHTML = `
      <section class="pet-square-stage" aria-label="Lumpa 桌宠草坪">
        <div class="pet-square-sky"></div><div class="pet-square-hill pet-square-hill-a"></div><div class="pet-square-hill pet-square-hill-b"></div>
        <span class="pet-square-kicker">LUMPA / DESKTOP PET</span><strong>Lumpa</strong><small>桌宠平台</small>
        <button type="button" class="pet-lawn-bunny" data-open-pet aria-label="打开可移动的 Lumpa 桌宠"><img src="../pet-assets/lumpa-rabbit/talk_closed.png" alt="Lumpa 桌宠" /></button>
        <div class="pet-square-actions"><button type="button" data-open-pet>打开</button><button type="button" data-pet-settings>设置</button></div>
      </section>`;
    const squareStyle = document.querySelector("#nebula-pet-square-style") || document.head.appendChild(Object.assign(document.createElement("style"), { id: "nebula-pet-square-style" }));
    squareStyle.textContent = `
      article.card.pet-card.nebula-pet-square{border-radius:22px 22px 22px 7px!important;overflow:hidden!important;isolation:isolate!important}
      .pet-square-stage{position:relative;display:block;width:100%;height:276px;overflow:hidden;background:transparent}
      .pet-square-sky{position:absolute;inset:0 0 42%;background:radial-gradient(circle at 77% 23%,rgba(255,255,255,.88) 0 10px,transparent 11px),radial-gradient(circle at 31% 32%,rgba(255,255,255,.68) 0 6px,transparent 7px)}
      .pet-square-hill{position:absolute;bottom:-56px;border-radius:50% 50% 0 0}.pet-square-hill-a{left:-25%;width:110%;height:124px;background:color-mix(in srgb,var(--blue) 23%,#9fd797)}.pet-square-hill-b{right:-32%;width:115%;height:104px;background:color-mix(in srgb,var(--blue) 39%,#72bb75)}
      .pet-square-kicker{position:absolute;z-index:4;top:17px;left:18px;font:800 8px/1 Arial,"Microsoft YaHei",sans-serif;letter-spacing:1.7px;color:color-mix(in srgb,var(--blue) 45%,#8c6974)}
      .pet-square-stage>strong{position:absolute;z-index:4;top:32px;left:18px;font:400 27px/1 Georgia,"Microsoft YaHei",serif;color:color-mix(in srgb,var(--blue) 35%,#654c50)}.pet-square-stage>small{position:absolute;z-index:4;top:65px;left:19px;color:color-mix(in srgb,var(--blue) 30%,#90757a);font-size:9px;letter-spacing:.08em}
      .pet-square-stage .pet-lawn-bunny{right:calc(50% - 55px)!important;bottom:39px!important;width:112px!important;height:132px!important;z-index:5}.pet-square-stage .pet-lawn-bunny img{filter:drop-shadow(0 9px 7px rgba(84,76,70,.18))}
      .pet-square-sky,.pet-square-hill{display:none}.pet-square-stage:after{content:"";position:absolute;z-index:3;left:50%;bottom:36px;width:112px;height:31px;border:1px solid rgba(83,157,92,.34);border-radius:50%;background:radial-gradient(ellipse at 50% 38%,rgba(218,247,202,.72) 0 18%,rgba(152,210,132,.54) 49%,rgba(77,161,92,.34) 70%,rgba(60,142,86,0) 74%),repeating-linear-gradient(106deg,transparent 0 8px,rgba(70,147,77,.16) 9px 10px,transparent 11px 16px);box-shadow:inset 0 2px 5px rgba(255,255,255,.56),inset 0 -5px 9px rgba(39,121,67,.17),0 7px 16px rgba(42,112,65,.13);transform:translateX(-50%) perspective(80px) rotateX(52deg);transform-origin:center bottom;opacity:.88}
      .pet-square-actions{position:absolute;z-index:7;left:18px;bottom:16px;display:flex;gap:6px}.pet-square-actions button{border:1px solid color-mix(in srgb,var(--blue) 25%,rgba(125,92,86,.22));border-radius:999px;padding:6px 10px;background:rgba(255,255,255,.76);color:color-mix(in srgb,var(--blue) 40%,#71564f);font-size:9px;cursor:pointer}.pet-square-actions button:first-child{background:color-mix(in srgb,var(--blue) 42%,#6f5a55);border-color:transparent;color:#fff}.pet-square-actions button:hover{transform:translateY(-1px)}
    `;
    const bunny = card.querySelector(".pet-lawn-bunny");
    const copy = card.querySelector(".pet-lawn-copy");
    const stage = card.querySelector(".pet-lawn-stage");
    if (copy) Object.assign(copy.style, { padding: "20px 26px" });
    if (stage) Object.assign(stage.style, { minHeight: "164px", height: "164px" });
    if (bunny) {
      Object.assign(bunny.style, { width: "104px", height: "124px", right: "28%", bottom: "7px" });
      const image = bunny.querySelector("img");
      if (image) Object.assign(image.style, { display: "block", width: "100%", height: "100%", objectFit: "contain" });
    }
    const open = async () => {
      try { await window.nebula.openPet(); toast("Lumpa 已打开：直接拖动它到桌面任意位置。"); }
      catch { toast("桌宠暂时无法启动，请重试。"); }
    };
    card.querySelectorAll("[data-open-pet]").forEach((button) => button.addEventListener("click", open));
    card.querySelector("[data-pet-settings]")?.addEventListener("click", async () => {
      try {
        await window.nebula.openPetSettings();
        toast("Lumpa 的自定义面板已打开，可调整大小、透明度和位置锁定。");
      } catch {
        toast("桌宠设置暂时无法打开，请重试。");
      }
    });
  }

  function translationUrl(url) {
    return `https://translate.google.com/translate?sl=auto&tl=zh-CN&u=${encodeURIComponent(url)}`;
  }

  async function renderDevFeed() {
    const list = document.querySelector(".pulse-card .hotlist");
    if (!list) return;
    list.innerHTML = '<div style="padding:28px 2px;color:#6f8298;font-size:12px">正在读取真实热点…</div>';
    try {
      let contextRecord = null;
      if (state.devMode === "mine") {
        contextRecord = await window.nebula.getResearchRadar({ context: state.devContext });
        const stale = !contextRecord?.lastSuccessAt || contextRecord?.data?.profile?.version !== 3 || Date.now() - contextRecord.lastSuccessAt > 15 * 60 * 1000;
        if (stale) contextRecord = await window.nebula.refreshResearchRadar({ context: state.devContext, count: state.devCount, trigger: "open-source-filter" });
      }
      const effectiveQuery = state.devQuery || (state.devMode === "mine" ? contextRecord?.query || "" : "");
      if (state.devMode === "mine" && !effectiveQuery) {
        list.innerHTML = '<div style="padding:28px 2px;color:#6f8298;font-size:12px">当前来源没有可用的本地研究画像。请连接相应的 Obsidian 或本地 Codex 任务目录。</div>';
        return;
      }
      // “与我相关” reads the snapshot for the selected local source; “全站”
      // always reads the public source directly.
      const radarItems = state.devMode === "mine" ? contextRecord?.data?.[state.devSource] : null;
      const items = Array.isArray(radarItems) && radarItems.length
        ? radarItems.slice(0, state.devCount)
        : await window.nebula.fetchFeed({ source: state.devSource, count: state.devCount, query: effectiveQuery });
      // Use DOM nodes here: one malformed external title must never consume
      // the whole feed panel and leave the user with controls only.
      list.replaceChildren();
      if (!items.length) {
        const empty = document.createElement("div");
        empty.textContent = "没有匹配到公开热点。";
        empty.style.cssText = "padding:24px 2px;color:#6f8298;font-size:12px";
        list.appendChild(empty);
        return;
      }
      items.forEach((item) => {
        const row = document.createElement("div");
        row.className = "nebula-feed-row";
        row.style.cssText = "display:grid;grid-template-columns:34px minmax(0,1fr) auto;gap:10px;border-top:1px solid var(--line);padding:11px 0;align-items:center";
        row.innerHTML = `<span class="source ${state.devSource === "github" ? "GH" : "HF"}">${state.devSource === "github" ? "GH" : "HF"}</span><span class="nebula-feed-copy"><b></b><small></small></span><span class="nebula-feed-actions"><button type="button" data-translate>译</button><button type="button" data-open-feed>↗</button></span>`;
        row.querySelector("b").textContent = item.title || "Untitled";
        row.querySelector("small").textContent = `${item.summary || ""} · ${item.meta || ""}`;
        row.querySelector("[data-translate]").dataset.translate = item.url || "";
        row.querySelector("[data-open-feed]").dataset.openFeed = item.url || "";
        list.appendChild(row);
      });
      return;
      list.innerHTML = items.length ? items.map((item) => `<div class="nebula-feed-row" style="display:grid;grid-template-columns:34px 1fr auto;gap:10px;border-top:1px solid var(--line);padding:11px 0;align-items:center"><span class="source ${state.devSource === "github" ? "GH" : "HF"}">${state.devSource === "github" ? "GH" : "HF"}</span><span style="display:flex;flex-direction:column;gap:3px;min-width:0"><b style="font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(item.title)}</b><small style="font-size:9px;color:#8093aa;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(item.summary)} · ${escapeHtml(item.meta)}</small></span><span style="display:flex;gap:5px"><button data-translate="${escapeHtml(item.url)}" title="翻译为中文" style="border:0;border-radius:7px;padding:5px 7px;background:#e8f3ff;color:#3975bb;cursor:pointer">译</button><button data-open-feed="${escapeHtml(item.url)}" title="打开原文" style="border:0;border-radius:7px;padding:5px 7px;background:#17375e;color:white;cursor:pointer">↗</button></span></div>`).join("") : '<div style="padding:28px 2px;color:#6f8298;font-size:12px">没有匹配的真实结果</div>';
    } catch (error) {
      list.innerHTML = `<div style="padding:28px 2px;color:#9a5e64;font-size:12px">热点读取失败：${escapeHtml(error.message || error)}</div>`;
    }
  }

  function installDevFeedControls() {
    const card = document.querySelector(".pulse-card");
    const old = card?.querySelector(".seg");
    if (!card || !old) return;
    if (!document.getElementById("nebula-dev-feed-layout")) {
      const style = document.createElement("style");
      style.id = "nebula-dev-feed-layout";
      style.textContent = `
        .pulse-card .cardhead{display:flex!important;align-items:flex-start!important;justify-content:space-between!important;gap:14px!important;flex-wrap:wrap!important}
        .pulse-card .cardhead>div:first-child{flex:0 0 auto!important;min-width:118px!important}
        .pulse-card .cardhead h2{white-space:nowrap!important;word-break:keep-all!important}
        .pulse-card .nebula-dev-controls{margin-left:auto!important;flex:1 1 260px!important}
        .pulse-card .hotlist{min-width:0!important}
        .pulse-card .nebula-feed-row b,.pulse-card .nebula-feed-row small{display:block!important;overflow:hidden!important;text-overflow:ellipsis!important;white-space:nowrap!important}
        .pulse-card .nebula-feed-actions{display:flex!important;gap:5px!important}
        .pulse-card .nebula-feed-actions button{border:0!important;border-radius:7px!important;padding:5px 7px!important;background:#e8f3ff!important;color:#3975bb!important;cursor:pointer!important}
        .pulse-card .nebula-feed-actions button[data-open-feed]{background:var(--theme-deep)!important;color:#fff!important}
      `;
      document.head.appendChild(style);
    }
    state.devCount = Math.max(1, Math.min(12, Number(state.settings?.feedCount || 3)));
    const controls = document.createElement("div");
    controls.className = "nebula-dev-controls";
    controls.style.cssText = "display:flex;align-items:center;gap:4px;background:#e8f2fb;border-radius:14px;padding:4px;flex-wrap:wrap;justify-content:flex-end";
    controls.innerHTML = `<button data-feed-mode="mine" style="border:0;border-radius:999px;padding:6px 9px;background:white;cursor:pointer;font-size:9px">与我相关</button><button data-feed-mode="all" style="border:0;border-radius:999px;padding:6px 9px;background:transparent;cursor:pointer;font-size:9px">全站</button><select data-context-source aria-label="关联任务来源" style="border:0;background:transparent;font-size:9px;outline:none"><option value="both">Obsidian + Codex</option><option value="obsidian">仅 Obsidian</option><option value="codex">仅 Codex</option></select><button data-feed-source="github" style="border:0;border-radius:999px;padding:6px 9px;background:var(--theme-deep);color:white;cursor:pointer;font-size:9px">GitHub</button><button data-feed-source="huggingface" style="border:0;border-radius:999px;padding:6px 9px;background:transparent;cursor:pointer;font-size:9px">HF</button><select data-feed-count aria-label="热点展示数量" style="border:0;background:transparent;font-size:9px;outline:none"><option value="3">3条</option><option value="5">5条</option><option value="8">8条</option><option value="12">12条</option></select><input data-feed-input aria-label="搜索开源热点" placeholder="输入关键词" style="width:92px;border:0;border-radius:999px;padding:6px 9px;background:white;outline:none;font-size:9px"><button data-feed-search title="搜索热点" aria-label="搜索热点" style="border:0;background:transparent;cursor:pointer;font-size:13px">⌕</button>`;
    old.replaceWith(controls);
    controls.querySelector("[data-feed-count]").value = String(state.devCount);
    controls.querySelector("[data-context-source]").value = state.settings?.devContext || "both";
    controls.addEventListener("click", async (event) => {
      const source = event.target.closest("button[data-feed-source]");
      if (source) {
        state.devSource = source.dataset.feedSource;
        controls.querySelectorAll("button[data-feed-source]").forEach((button) => { button.style.background = button === source ? "white" : "transparent"; button.classList.toggle("active", button === source); });
        await renderDevFeed();
      }
      const mode = event.target.closest("button[data-feed-mode]");
      if (mode) {
        state.devMode = mode.dataset.feedMode;
        controls.querySelectorAll("button[data-feed-mode]").forEach((button) => { button.style.background = button === mode ? "white" : "transparent"; });
        await renderDevFeed();
      }
      if (event.target.closest("button[data-feed-search]")) {
        state.devQuery = controls.querySelector("[data-feed-input]").value.trim();
        await renderDevFeed();
      }
    });
    controls.querySelector("[data-feed-count]").addEventListener("change", async (event) => {
      state.devCount = Number(event.target.value);
      state.settings = await window.nebula.setSettings({ feedCount: state.devCount });
      await renderDevFeed();
    });
    controls.querySelector("[data-context-source]").addEventListener("change", async (event) => {
      state.devContext = event.target.value;
      state.settings = await window.nebula.setSettings({ devContext: state.devContext });
      await renderDevFeed();
    });
    card.addEventListener("click", (event) => {
      const open = event.target.closest("button[data-open-feed]");
      const translate = event.target.closest("button[data-translate]");
      if (open) window.nebula.openMiniWeb(open.dataset.openFeed);
      if (translate) window.nebula.openMiniWeb(translationUrl(translate.dataset.translate));
    });
    renderDevFeed();
  }

  async function installSearchAndTaskSources() {
    const taskCard = document.querySelector(".tasks-card");
    const plannerHead = taskCard?.querySelector(".cardhead");
    if (taskCard && plannerHead && !taskCard.querySelector(".nebula-task-planner")) {
      const taskKicker = plannerHead.querySelector(".kicker");
      if (taskKicker) taskKicker.textContent = "LOCAL CONTEXT · DAILY PLAN";
      let plannerStyle = document.querySelector("#nebula-task-planner-style");
      if (!plannerStyle) {
        plannerStyle = document.createElement("style");
        plannerStyle.id = "nebula-task-planner-style";
        plannerStyle.textContent = `
          .nebula-task-planner{display:grid;grid-template-columns:minmax(108px,1fr) 74px auto;gap:7px;align-items:center;margin:-6px 0 10px;padding:8px;border:1px solid var(--line);border-radius:12px;background:rgba(255,255,255,.4)}
          .nebula-task-planner select,.nebula-task-planner input{min-width:0;height:31px;border:1px solid var(--line);border-radius:9px;background:rgba(255,255,255,.76);padding:0 8px;color:var(--ink);font-size:9px;outline:none}
          .nebula-task-count{display:grid;grid-template-columns:1fr auto;align-items:center;gap:4px}.nebula-task-count input{width:45px}.nebula-task-count span{font-size:9px;color:var(--muted)}
          .nebula-task-generate{height:31px;border:0;border-radius:9px;background:var(--theme-deep);color:white;padding:0 11px;cursor:pointer;font-size:9px;white-space:nowrap}.nebula-task-generate:disabled{opacity:.55;cursor:wait}
          .nebula-task-planner-status{grid-column:1/-1;color:var(--muted);font-size:8px;line-height:1.4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
          .nebula-task-empty{padding:24px 2px;color:#6f8298;font-size:11px;line-height:1.7}
          .task-priority{border-radius:999px;padding:4px 7px;font-size:8px!important;font-weight:700}.task-priority-critical{color:#b63d38!important;background:#ffe6e2}.task-priority-urgent{color:#b96b20!important;background:#fff0d8}.task-priority-important{color:#356daf!important;background:#e5f0ff}.task-priority-routine{color:#6e7f91!important;background:#edf2f6}
          @container (max-width:390px){.nebula-task-planner{grid-template-columns:1fr 68px}.nebula-task-generate{grid-column:1/-1}.nebula-task-planner-status{white-space:normal}}
        `;
        document.head.appendChild(plannerStyle);
      }
      const planner = document.createElement("div");
      planner.className = "nebula-task-planner";
      planner.innerHTML = `<select class="nebula-task-source" aria-label="今日任务来源"><option value="obsidian">Obsidian</option><option value="codex">Codex</option><option value="both">Obsidian + Codex</option></select><label class="nebula-task-count"><input type="number" min="1" max="20" step="1" inputmode="numeric" aria-label="自动生成任务条数"><span>条</span></label><button type="button" class="nebula-task-generate">重新生成</button><small class="nebula-task-planner-status">每天首次打开时自动生成</small>`;
      plannerHead.after(planner);
      const sourceSelect = planner.querySelector(".nebula-task-source");
      const countInput = planner.querySelector(".nebula-task-count input");
      const generateButton = planner.querySelector(".nebula-task-generate");
      sourceSelect.value = state.settings?.taskSource === "all" ? "both" : state.settings?.taskSource || "obsidian";
      countInput.value = String(Math.min(20, Math.max(1, Number(state.settings?.taskAutoCount) || 6)));
      if (state.settings?.todayTaskPlan) renderTodayTaskPlan(state.settings.todayTaskPlan);

      const generate = async (force) => {
        const count = Math.min(20, Math.max(1, Math.round(Number(countInput.value) || 6)));
        countInput.value = String(count);
        generateButton.disabled = true;
        planner.querySelector(".nebula-task-planner-status").textContent = "正在读取本地任务并排序…";
        try {
          const plan = await window.nebula.generateTodayTasks({ source: sourceSelect.value, count, force });
          state.settings = { ...(state.settings || {}), taskSource: sourceSelect.value, taskAutoCount: count, todayTaskPlan: plan };
          renderTodayTaskPlan(plan);
        } catch (error) {
          planner.querySelector(".nebula-task-planner-status").textContent = error.message || String(error);
          toast(`今日任务生成失败：${error.message || error}`);
        } finally {
          generateButton.disabled = false;
        }
      };
      sourceSelect.addEventListener("change", () => generate(true));
      countInput.addEventListener("change", () => generate(true));
      generateButton.addEventListener("click", () => generate(true));
      taskCard.addEventListener("click", (event) => {
        const button = event.target.closest(".nebula-planned-task");
        if (button?.dataset.taskOrigin === "obsidian") void toggleVaultTask(button);
        else if (button?.dataset.taskOrigin === "codex") void toggleCodexTask(button);
      });
      await generate(false);
    }
    const taskHead = document.querySelector(".tasks-card .cardhead");
    if (taskHead && !document.querySelector(".tasks-card .nebula-task-planner")) {
      const select = document.createElement("select");
      select.className = "nebula-task-source";
      select.setAttribute("aria-label", "任务来源");
      select.style.cssText = "border:1px solid var(--line);border-radius:999px;background:rgba(255,255,255,.72);padding:7px 10px;color:#315d89;font-size:9px;outline:none";
      select.innerHTML = '<option value="obsidian">Obsidian</option><option value="codex">Codex</option><option value="all">All</option>';
      select.value = state.settings?.taskSource || "obsidian";
      taskHead.appendChild(select);
      select.addEventListener("change", async () => {
        state.settings = await window.nebula.setSettings({ taskSource: select.value });
        if (select.value !== "obsidian") toast("Codex 任务连接器尚未授权；当前只显示真实 Obsidian 任务");
      });
    }
    const configs = [
      [".papers-card", "搜索论文、方法或作者", query => `https://arxiv.org/search/?query=${encodeURIComponent(query)}&searchtype=all`],
      [".briefing-card", "搜索新闻关键词", query => `https://so.toutiao.com/search?keyword=${encodeURIComponent(query)}`],
      [".market-card", "股票代码或名称", query => `https://so.eastmoney.com/web/s?keyword=${encodeURIComponent(query)}`],
      [".progress-card", "搜索微信读书书籍", query => `https://weread.qq.com/web/search/books?keyword=${encodeURIComponent(query)}`],
      [".podcast-card", "搜索播客", query => `https://www.bing.com/search?q=${encodeURIComponent(`site:xiaoyuzhoufm.com ${query}`)}`],
    ];
    configs.forEach(([selector, placeholder, urlFor]) => {
      const card = document.querySelector(selector);
      const head = card?.querySelector(".cardhead");
      if (!card || !head || card.querySelector(".nebula-card-search")) return;
      const search = document.createElement("form");
      search.className = "nebula-card-search";
      search.style.cssText = "display:flex;gap:5px;margin:-7px 0 13px";
      search.innerHTML = `<input aria-label="${placeholder}" placeholder="${placeholder}" style="min-width:0;flex:1;border:1px solid var(--line);border-radius:999px;background:rgba(255,255,255,.68);padding:8px 11px;outline:none;font-size:9px"><button aria-label="搜索" style="width:31px;border:0;border-radius:50%;background:var(--theme-deep);color:white;cursor:pointer">⌕</button>`;
      head.after(search);
      search.addEventListener("submit", (event) => { event.preventDefault(); const query = search.querySelector("input").value.trim(); if (query) window.nebula.openMiniWeb(urlFor(query)); });
    });
  }

  function installQuickCapture() {
    const dashboard = document.querySelector(".dashboard");
    if (!dashboard || dashboard.querySelector(".capture-card")) return;
    const card = document.createElement("article");
    card.className = "card capture-card span-4";
    card.innerHTML = `
      <div class="cardhead"><div><span class="kicker">QUICK CAPTURE · OBSIDIAN</span><h2>灵感便签</h2><p>由你明确提交后，直接写入本地知识库</p></div><span class="live">LOCAL</span></div>
      <textarea aria-label="灵感内容" placeholder="随时随地的灵感，回车不会自动上传…" style="width:100%;height:112px;resize:none;border:1px solid rgba(43,112,222,.14);border-radius:14px;background:rgba(255,255,255,.54);padding:14px;outline:none;color:#17375e;line-height:1.65"></textarea>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:10px"><small class="capture-status" style="color:#7990aa">写入 00 Inbox/Nebula Capture</small><button class="primary-action" style="width:auto;padding:9px 16px"><span>写入 Obsidian</span><span>↵</span></button></div>`;
    dashboard.prepend(card);
    const input = card.querySelector("textarea");
    const submit = card.querySelector("button");
    const run = async () => {
      if (!state.settings?.vaultPath) { toast("请先连接 Obsidian Vault"); return; }
      const text = input.value.trim();
      if (!text) { toast("先写下一条灵感"); return; }
      submit.disabled = true;
      try {
        const result = await window.nebula.captureToVault({ vaultPath: state.settings.vaultPath, text });
        input.value = "";
        card.querySelector(".capture-status").textContent = `已写入 ${result.file} · ${result.time}`;
        toast("灵感已写入 Obsidian");
        renderVault(await window.nebula.scanVault(state.settings.vaultPath));
      } catch (error) { toast(`写入失败：${error.message || error}`); }
      finally { submit.disabled = false; }
    };
    submit.addEventListener("click", run);
    input.addEventListener("keydown", (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") { event.preventDefault(); run(); }
    });
  }

  async function installCalendarAndHabits() {
    const dashboard = document.querySelector(".dashboard");
    if (!dashboard || dashboard.querySelector(".calendar-card")) return;
    const card = document.createElement("article");
    card.className = "card calendar-card span-4";
    dashboard.prepend(card);
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();
    const days = new Date(year, month + 1, 0).getDate();
    const offset = (new Date(year, month, 1).getDay() + 6) % 7;
    const dateKey = now.toLocaleDateString("sv-SE");
    const habits = state.settings?.habits || {};
    const today = habits[dateKey] || {};
    const cells = Array.from({ length: offset + days }, (_, index) => index < offset ? "" : String(index - offset + 1));
    card.innerHTML = `
      <div class="cardhead"><div><span class="kicker">CALENDAR · HABITS</span><h2>${year} 年 ${month + 1} 月</h2></div><span class="streak">本地记录</span></div>
      <div class="nebula-calendar" style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px;text-align:center">${["一","二","三","四","五","六","日"].map(x => `<small style="color:#7890a8;padding:4px">${x}</small>`).join("")}${cells.map(day => `<span style="padding:6px 2px;border-radius:9px;font-size:10px;${Number(day) === now.getDate() ? "background:var(--blue);color:white;font-weight:700" : "background:rgba(255,255,255,.42)"}">${day}</span>`).join("")}</div>
      <div class="habit-list" style="display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin-top:12px">${[["read","阅读"],["english","英语"],["exercise","运动"]].map(([id,label]) => `<label style="display:flex;align-items:center;gap:7px;padding:9px;border:1px solid var(--line);border-radius:10px;font-size:10px;background:rgba(255,255,255,.45)"><input type="checkbox" data-habit="${id}" ${today[id] ? "checked" : ""} style="accent-color:var(--blue)">${label}</label>`).join("")}</div>`;
    card.addEventListener("change", async (event) => {
      const input = event.target.closest("input[data-habit]");
      if (!input) return;
      const next = { ...(state.settings?.habits || {}) };
      next[dateKey] = { ...(next[dateKey] || {}), [input.dataset.habit]: input.checked };
      state.settings = await window.nebula.setSettings({ habits: next });
      toast(`${input.parentElement.textContent.trim()}已${input.checked ? "完成" : "取消"}`);
    });
  }

  async function installRealMarket() {
    const card = document.querySelector(".market-card");
    if (!card || (widgetId && widgetId !== "market")) return;
    if (marketTerminalController?.card === card) return;

    let style = document.querySelector("#nebula-market-terminal-style");
    if (!style) {
      style = document.createElement("style");
      style.id = "nebula-market-terminal-style";
      style.textContent = `
        .market-card.nebula-market-terminal{container-type:inline-size;padding:0!important;overflow:hidden!important;border-color:#292c2b!important;background:#0d0e0e!important;box-shadow:0 18px 42px rgba(6,15,22,.2)!important;color:#d9dfdc!important}
        .market-card.nebula-market-terminal:before,.market-card.nebula-market-terminal:after{opacity:.16!important}
        .market-terminal-shell{position:relative;display:grid;grid-template-rows:auto auto auto minmax(230px,1fr) auto;height:100%;min-height:420px;background:#0d0e0e;color:#d9dfdc;font-family:"Cascadia Mono","SFMono-Regular",Consolas,"Microsoft YaHei",monospace;overflow:hidden}
        .market-terminal-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:15px 18px 10px;border-bottom:1px solid #242726;min-width:0}
        .market-terminal-brand{display:flex;align-items:center;gap:9px;min-width:0;color:#9ba39f;font-size:9px;letter-spacing:1.9px;white-space:nowrap}.market-terminal-brand>i{width:7px;height:7px;background:#e45038;box-shadow:0 0 12px rgba(228,80,56,.34);flex:0 0 auto}.market-terminal-brand b{font-weight:500;color:#e7ece9}
        .market-terminal-quote{display:flex;align-items:baseline;justify-content:flex-end;gap:8px;min-width:0}.market-terminal-quote strong{font-size:19px;line-height:1;font-weight:500;color:#f0f3f1;letter-spacing:-.6px}.market-terminal-quote em{font-style:normal;font-size:9px;font-weight:700}.market-terminal-quote em.up{color:#ff5b42}.market-terminal-quote em.down{color:#28c67b}.market-terminal-refresh{display:grid;place-items:center;width:27px;height:27px;margin-left:2px;border:1px solid #303432;border-radius:5px;background:#151716;color:#8e9792;cursor:pointer}.market-terminal-refresh:hover{border-color:#626a66;color:white}.market-terminal-refresh[disabled] svg{animation:market-spin .8s linear infinite}@keyframes market-spin{to{transform:rotate(360deg)}}
        .market-terminal-controls{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;align-items:center;padding:8px 18px 7px;border-bottom:1px solid #202321}.market-watchlist{display:flex;gap:4px;overflow-x:auto;scrollbar-width:none}.market-watchlist::-webkit-scrollbar{display:none}.market-watch-tab{flex:0 0 auto;border:1px solid #2b2f2d;border-radius:2px;background:transparent;color:#6f7773;padding:6px 9px;font:8px/1.1 inherit;letter-spacing:.2px;cursor:pointer}.market-watch-tab:hover{color:#d9dfdc;border-color:#4b514e}.market-watch-tab.active{background:#e6e9e7;border-color:#e6e9e7;color:#101211}.market-search{position:relative;display:flex;align-items:center}.market-search input{width:112px;border:1px solid #2b2f2d;border-radius:2px 0 0 2px;background:#121413;color:#dfe4e1;padding:6px 8px;font:8px/1.1 inherit;outline:none}.market-search input:focus{border-color:#69716d}.market-search button{display:grid;place-items:center;width:28px;height:27px;border:1px solid #2b2f2d;border-left:0;border-radius:0 2px 2px 0;background:#171918;color:#909995;cursor:pointer}.market-search-results{position:absolute;z-index:35;right:0;top:32px;width:220px;padding:4px;border:1px solid #333735;background:#101211;box-shadow:0 14px 34px rgba(0,0,0,.42)}.market-search-results[hidden]{display:none}.market-search-results button{display:flex;width:100%;height:auto;justify-content:space-between;gap:10px;border:0;border-radius:0;background:transparent;color:#d4dad6;padding:8px;font:9px/1.2 inherit;text-align:left}.market-search-results button:hover{background:#202321}.market-search-results small{color:#6f7773;font-size:8px}
        .market-terminal-subbar{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:7px 18px;border-bottom:1px solid #202321;color:#737b77;font-size:8px;min-width:0}.market-ohlc{display:flex;gap:12px;min-width:0;white-space:nowrap;overflow:hidden}.market-ohlc b{font-weight:500;color:#c8ceca}.market-periods{display:flex;gap:3px;flex:0 0 auto}.market-periods button{border:1px solid #2b2f2d;border-radius:2px;background:transparent;color:#68706c;padding:4px 7px;font:8px/1 inherit;cursor:pointer}.market-periods button.active{background:#e6e9e7;border-color:#e6e9e7;color:#101211}
        .market-chart-wrap{position:relative;min-height:230px;background-color:#0c0d0d;background-image:linear-gradient(#181a19 1px,transparent 1px),linear-gradient(90deg,#181a19 1px,transparent 1px);background-size:40px 40px;overflow:hidden;touch-action:none}.market-chart{display:block;width:100%;height:100%;min-height:230px}.market-chart-loading{position:absolute;z-index:3;inset:0;display:grid;place-items:center;color:#747c78;font-size:9px;letter-spacing:1px;background:rgba(13,14,14,.72);transition:opacity .18s}.market-chart-loading[hidden]{opacity:0;pointer-events:none}.market-crosshair-v,.market-crosshair-h{position:absolute;z-index:2;pointer-events:none;display:none;border-color:#6f7773;opacity:.7}.market-crosshair-v{top:0;bottom:0;border-left:1px dashed #6f7773}.market-crosshair-h{left:0;right:0;border-top:1px dashed #6f7773}.market-chart-tip{position:absolute;z-index:4;display:none;pointer-events:none;max-width:180px;padding:7px 8px;border:1px solid #393e3b;background:rgba(11,13,12,.94);color:#cfd5d1;font-size:8px;line-height:1.6;box-shadow:0 9px 22px rgba(0,0,0,.36)}
        .market-terminal-foot{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 18px 10px;border-top:1px solid #202321;color:#666e6a;font-size:8px;letter-spacing:.25px}.market-terminal-status{display:flex;align-items:center;gap:7px;min-width:0}.market-terminal-status i{width:6px;height:6px;border-radius:50%;background:#28c67b;box-shadow:0 0 10px rgba(40,198,123,.35)}.market-terminal-status.stale i{background:#e4a447}.market-terminal-status.error i{background:#e45038}.market-terminal-foot a{color:#868f8a;white-space:nowrap}.market-terminal-foot a:hover{color:#e1e6e3}
        .nebula-market-terminal>.nebula-card-pin,.nebula-market-terminal>.nebula-remove-card{background:#f0f2f0!important;color:#121413!important;border-color:#d9ddda!important;box-shadow:0 4px 12px rgba(0,0,0,.24)!important}.nebula-market-terminal>.nebula-pin-menu{background:rgba(18,20,19,.96)!important;border-color:#333735!important}.nebula-market-terminal>.nebula-pin-menu button{color:#d9dfdc!important}.nebula-market-terminal>.nebula-pin-menu button:hover{background:#272b29!important}
        @container (max-width:560px){.market-terminal-shell{min-height:400px}.market-terminal-head{padding:14px 14px 9px}.market-terminal-brand{font-size:8px;letter-spacing:1.25px}.market-terminal-brand span{max-width:190px;overflow:hidden;text-overflow:ellipsis}.market-terminal-quote strong{font-size:16px}.market-terminal-controls{grid-template-columns:1fr;padding:7px 14px}.market-search{display:none}.market-terminal-subbar{padding:6px 14px}.market-ohlc{gap:8px}.market-ohlc span:nth-child(4),.market-ohlc span:nth-child(6){display:none}.market-terminal-foot{padding:7px 14px 9px}.market-terminal-foot>span:last-child{display:none}.market-chart-wrap,.market-chart{min-height:245px}}
        @container (max-width:390px){.market-terminal-brand span{max-width:142px}.market-terminal-quote em{display:none}.market-periods button{padding:4px 5px}.market-ohlc span:nth-child(3),.market-ohlc span:nth-child(5){display:none}.market-chart-wrap,.market-chart{min-height:225px}}
        /* Keep the market chart visually part of the same DIY skin. */
        .market-card.nebula-market-terminal{background:linear-gradient(145deg,var(--surface),var(--surface-tint))!important;border-color:var(--line)!important;color:var(--ink)!important}
        .market-card.nebula-market-terminal .market-terminal-shell{background:transparent!important;color:var(--ink)!important}
        .market-card.nebula-market-terminal .market-terminal-head,.market-card.nebula-market-terminal .market-terminal-controls,.market-card.nebula-market-terminal .market-terminal-subbar,.market-card.nebula-market-terminal .market-terminal-foot{border-color:var(--line)!important}
        .market-card.nebula-market-terminal .market-terminal-brand,.market-card.nebula-market-terminal .market-terminal-brand b,.market-card.nebula-market-terminal .market-terminal-quote strong,.market-card.nebula-market-terminal .market-ohlc,.market-card.nebula-market-terminal .market-ohlc b{color:var(--ink)!important}
        .market-card.nebula-market-terminal .market-terminal-refresh,.market-card.nebula-market-terminal .market-search input,.market-card.nebula-market-terminal .market-search button,.market-card.nebula-market-terminal .market-search-results,.market-card.nebula-market-terminal .market-watch-tab{background:color-mix(in srgb,var(--surface) 86%,var(--blue))!important;border-color:var(--line)!important;color:var(--ink)!important}
        .market-card.nebula-market-terminal .market-watch-tab.active,.market-card.nebula-market-terminal .market-periods button.active{background:var(--blue)!important;border-color:var(--blue)!important;color:white!important}
        .market-card.nebula-market-terminal .market-chart-wrap{background-color:color-mix(in srgb,var(--surface) 84%,var(--blue))!important;background-image:linear-gradient(rgba(var(--accent-rgb),.12) 1px,transparent 1px),linear-gradient(90deg,rgba(var(--accent-rgb),.12) 1px,transparent 1px)!important}
        .market-card.nebula-market-terminal .market-chart-loading{background:color-mix(in srgb,var(--surface) 80%,transparent)!important;color:var(--muted)!important}
        .market-card.nebula-market-terminal .market-crosshair-v,.market-card.nebula-market-terminal .market-crosshair-h{border-color:var(--blue)!important}
        .market-card.nebula-market-terminal .market-chart-tip,.market-card.nebula-market-terminal .nebula-pin-menu{background:color-mix(in srgb,var(--surface) 94%,var(--blue))!important;border-color:var(--line)!important;color:var(--ink)!important}
      `;
      document.head.appendChild(style);
    }

    // Run after the terminal skin is injected so the global DIY theme wins on first paint.
    applyAppearance(state.settings);

    const savedLayout = Array.isArray(state.settings?.dashboardLayout) ? state.settings.dashboardLayout.find((item) => item.id === "market-card") : null;
    if (!savedLayout && !widgetId && !card.style.minHeight) card.style.minHeight = "430px";
    card.classList.add("nebula-market-terminal");
    card.innerHTML = `
      <div class="market-terminal-shell">
        <header class="market-terminal-head">
          <div class="market-terminal-brand"><i></i><span>N-STATION // <b>市场关注</b> · <span data-market-period-label>DAILY</span></span></div>
          <div class="market-terminal-quote"><strong data-market-price>--</strong><em data-market-change>--</em><button class="market-terminal-refresh" type="button" title="立即刷新" aria-label="立即刷新"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 1 0 2 5.3"/><path d="M20 4v7h-7"/></svg></button></div>
        </header>
        <div class="market-terminal-controls">
          <div class="market-watchlist" role="tablist" aria-label="自选行情"></div>
          <form class="market-search"><input aria-label="添加自选" placeholder="代码或名称" autocomplete="off"><button type="submit" aria-label="搜索"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg></button><div class="market-search-results" hidden></div></form>
        </div>
        <div class="market-terminal-subbar">
          <div class="market-ohlc"><span data-market-date>--</span><span>开 <b data-market-open>--</b></span><span>高 <b data-market-high>--</b></span><span>低 <b data-market-low>--</b></span><span>收 <b data-market-close>--</b></span><span>量 <b data-market-volume>--</b></span></div>
          <div class="market-periods" role="tablist"><button class="active" type="button" data-market-period="daily">日 K</button><button type="button" data-market-period="weekly">周 K</button><button type="button" data-market-period="monthly">月 K</button></div>
        </div>
        <div class="market-chart-wrap"><div class="market-chart-loading">正在连接实时行情…</div><svg class="market-chart" role="img" aria-label="实时 K 线与成交量"></svg><div class="market-crosshair-v"></div><div class="market-crosshair-h"></div><div class="market-chart-tip"></div></div>
        <footer class="market-terminal-foot"><span class="market-terminal-status"><i></i><span>正在连接</span></span><span>东方财富公开行情 · 10 秒追踪 · 仅供信息参考</span><a href="https://quote.eastmoney.com/" data-market-open-source>行情详情</a></footer>
      </div>`;

    const terminal = {
      card,
      shell: card.querySelector(".market-terminal-shell"),
      watchlist: (state.settings?.marketSymbols?.length ? [...state.settings.marketSymbols] : ["1.000001", "0.399001", "1.000300", "1.600519", "0.300750"]).slice(0, 8),
      items: [], history: [], period: "daily", selectedSecid: localStorage.getItem("nebula-market-active") || "", snapshot: null,
      chartModel: null, quoteTimer: null, historyTimer: null, retryDelay: 10000, destroyed: false,
    };
    marketTerminalController = terminal;
    const $ = (selector) => card.querySelector(selector);
    const number = (value, digits = 2) => Number.isFinite(Number(value)) ? Number(value).toFixed(digits) : "--";
    const compactNumber = (value) => {
      const numeric = Number(value);
      if (!Number.isFinite(numeric)) return "--";
      if (Math.abs(numeric) >= 1e8) return `${(numeric / 1e8).toFixed(2)}亿`;
      if (Math.abs(numeric) >= 1e4) return `${(numeric / 1e4).toFixed(1)}万`;
      return Math.round(numeric).toLocaleString("zh-CN");
    };
    const selectedQuote = () => terminal.items.find((item) => item.secid === terminal.selectedSecid) || terminal.items[0];
    const quoteColorClass = (value) => Number(value) < 0 ? "down" : "up";
    const marketClock = (secid) => {
      const zone = Number(String(secid || "0").split(".")[0]) >= 100 ? "America/New_York" : "Asia/Shanghai";
      const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: zone, weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date()).filter((part) => part.type !== "literal").map((part) => [part.type, part.value]));
      const minutes = Number(parts.hour) * 60 + Number(parts.minute);
      const weekday = !["Sat", "Sun"].includes(parts.weekday);
      const open = zone === "America/New_York" ? weekday && minutes >= 570 && minutes < 960 : weekday && ((minutes >= 570 && minutes < 690) || (minutes >= 780 && minutes < 900));
      return { open, time: new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }) };
    };

    function mergeLiveCandle(source) {
      const candles = source.map((item) => ({ ...item }));
      const quote = selectedQuote();
      if (!quote || terminal.period !== "daily") return candles;
      const date = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
      const live = { date, open: quote.open, high: quote.high, low: quote.low, close: quote.price, volume: quote.volume, amount: quote.amount };
      if (![live.open, live.high, live.low, live.close].every(Number.isFinite)) return candles;
      if (candles.at(-1)?.date === date) candles[candles.length - 1] = { ...candles.at(-1), ...live };
      else if (marketClock(quote.secid).open) candles.push(live);
      return candles;
    }

    function updateMetrics(point = mergeLiveCandle(terminal.history).at(-1)) {
      const quote = selectedQuote();
      $("[data-market-price]").textContent = number(quote?.price ?? point?.close);
      const change = $("[data-market-change]");
      const percent = Number(quote?.changePercent);
      change.textContent = Number.isFinite(percent) ? `${percent >= 0 ? "+" : ""}${percent.toFixed(2)}%` : "--";
      change.className = quoteColorClass(percent);
      $("[data-market-date]").textContent = point?.date || "--";
      $("[data-market-open]").textContent = number(point?.open);
      $("[data-market-high]").textContent = number(point?.high);
      $("[data-market-low]").textContent = number(point?.low);
      $("[data-market-close]").textContent = number(point?.close);
      $("[data-market-volume]").textContent = compactNumber(point?.volume);
    }

    function updateStatus() {
      const status = $(".market-terminal-status");
      const label = status.querySelector("span");
      const quote = selectedQuote();
      const clock = marketClock(quote?.secid || terminal.selectedSecid);
      const updatedAt = terminal.snapshot?.updatedAt ? new Date(terminal.snapshot.updatedAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }) : "--:--:--";
      status.className = `market-terminal-status${terminal.snapshot?.error ? terminal.snapshot?.items?.length ? " stale" : " error" : ""}`;
      if (terminal.snapshot?.error) label.textContent = terminal.snapshot.items?.length ? `延迟 · 上次 ${updatedAt}` : "连接中断 · 正在重试";
      else label.textContent = clock.open ? `实时追踪 · ${clock.time}` : `休市 · ${clock.time}`;
    }

    function renderWatchlist() {
      const known = new Map(terminal.items.map((item) => [item.secid, item]));
      terminal.watchlist = terminal.watchlist.filter(Boolean).slice(0, 8);
      if (!terminal.selectedSecid || !terminal.watchlist.includes(terminal.selectedSecid)) terminal.selectedSecid = terminal.items[0]?.secid || terminal.watchlist[0] || "1.000001";
      terminal.watchlist = terminal.items.length ? terminal.items.map((item) => item.secid) : terminal.watchlist;
      $(".market-watchlist").innerHTML = terminal.watchlist.map((secid) => {
        const item = known.get(secid);
        return `<button type="button" role="tab" aria-selected="${secid === terminal.selectedSecid}" class="market-watch-tab${secid === terminal.selectedSecid ? " active" : ""}" data-market-secid="${escapeHtml(secid)}">${escapeHtml(item?.name || secid.split(".").slice(1).join("."))}</button>`;
      }).join("");
    }

    function movingAverage(candles, windowSize) {
      return candles.map((_, index) => index < windowSize - 1 ? null : candles.slice(index - windowSize + 1, index + 1).reduce((sum, item) => sum + item.close, 0) / windowSize);
    }

    function renderChart() {
      const svg = $(".market-chart");
      const wrap = $(".market-chart-wrap");
      const rect = wrap.getBoundingClientRect();
      const width = Math.max(300, Math.round(rect.width || 420));
      const height = Math.max(225, Math.round(rect.height || 290));
      const raw = mergeLiveCandle(terminal.history).filter((point) => [point.open, point.close, point.high, point.low].every(Number.isFinite));
      const count = width < 460 ? 36 : width < 700 ? 64 : 120;
      const candles = raw.slice(-count);
      if (candles.length < 2) {
        svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
        svg.innerHTML = `<text x="${width / 2}" y="${height / 2}" text-anchor="middle" fill="#717975" font-size="9">等待 K 线数据</text>`;
        terminal.chartModel = null;
        return;
      }
      const left = 10, right = width < 460 ? 42 : 52, top = 14, bottom = 20;
      const plotRight = width - right;
      const priceBottom = Math.round(height * .72);
      const volumeTop = Math.round(height * .79);
      const volumeBottom = height - bottom;
      const low = Math.min(...candles.map((item) => item.low));
      const high = Math.max(...candles.map((item) => item.high));
      const padding = Math.max((high - low) * .07, Math.abs(high || 1) * .003);
      const min = low - padding, max = high + padding, range = max - min || 1;
      const y = (value) => top + ((max - value) / range) * (priceBottom - top);
      const step = (plotRight - left) / candles.length;
      const bodyWidth = Math.max(2, Math.min(7, step * .62));
      const maxVolume = Math.max(...candles.map((item) => item.volume || 0), 1);
      const grid = Array.from({ length: 6 }, (_, index) => {
        const gy = top + (priceBottom - top) * index / 5;
        const gx = left + (plotRight - left) * index / 5;
        const price = max - range * index / 5;
        return `<path d="M${left} ${gy}H${plotRight}M${gx} ${top}V${volumeBottom}" stroke="#1c1f1d" stroke-width="1"/><text x="${plotRight + 5}" y="${gy + 3}" fill="#626966" font-size="7">${number(price)}</text>`;
      }).join("");
      const bars = candles.map((point, index) => {
        const x = left + index * step + step / 2;
        const up = point.close >= point.open;
        const color = up ? "#ff5a41" : "#24c57a";
        const bodyTop = Math.min(y(point.open), y(point.close));
        const bodyHeight = Math.max(1.2, Math.abs(y(point.close) - y(point.open)));
        const volumeHeight = (point.volume || 0) / maxVolume * (volumeBottom - volumeTop);
        return `<line x1="${x}" x2="${x}" y1="${y(point.high)}" y2="${y(point.low)}" stroke="${color}" stroke-width="1"/><rect x="${x - bodyWidth / 2}" y="${bodyTop}" width="${bodyWidth}" height="${bodyHeight}" fill="${color}"/><rect x="${x - bodyWidth / 2}" y="${volumeBottom - volumeHeight}" width="${bodyWidth}" height="${volumeHeight}" fill="${color}" opacity=".72"/>`;
      }).join("");
      const averagePath = (values, color, dash = "") => {
        const points = values.map((value, index) => value == null ? null : `${left + index * step + step / 2},${y(value)}`).filter(Boolean).join(" ");
        return `<polyline points="${points}" fill="none" stroke="${color}" stroke-width="1" ${dash ? `stroke-dasharray="${dash}"` : ""} opacity=".9"/>`;
      };
      const last = candles.at(-1);
      const currentY = y(last.close);
      const labelWidth = right - 7;
      const xLabels = [0, Math.floor((candles.length - 1) / 2), candles.length - 1].map((index) => `<text x="${left + index * step + step / 2}" y="${height - 5}" text-anchor="${index === 0 ? "start" : index === candles.length - 1 ? "end" : "middle"}" fill="#5f6662" font-size="7">${escapeHtml(String(candles[index].date || "").slice(2))}</text>`).join("");
      svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
      svg.innerHTML = `${grid}<path d="M${left} ${volumeTop - 8}H${plotRight}" stroke="#282b29"/><text x="${left}" y="${volumeTop - 11}" fill="#59605c" font-size="7">MA5 · MA20 · 成交量</text>${bars}${averagePath(movingAverage(candles, 5), "#a0aaa5")}${averagePath(movingAverage(candles, 20), "#747c78", "3 3")}<path d="M${left} ${currentY}H${plotRight}" stroke="#8b938f" stroke-width="1" stroke-dasharray="3 3"/><rect x="${plotRight + 2}" y="${currentY - 7}" width="${labelWidth}" height="14" fill="#e6e9e7"/><text x="${plotRight + 5}" y="${currentY + 3}" fill="#111312" font-size="7">${number(last.close)}</text>${xLabels}`;
      terminal.chartModel = { candles, left, plotRight, top, priceBottom, step, width, height };
      updateMetrics(last);
    }

    async function loadHistory(force = false) {
      const quote = selectedQuote();
      if (!quote?.secid) return;
      const loader = $(".market-chart-loading");
      if (!terminal.history.length) loader.hidden = false;
      try {
        const history = await window.nebula.fetchMarketHistory({ secid: quote.secid, period: terminal.period, limit: 160, force });
        if (quote.secid !== terminal.selectedSecid) return;
        terminal.history = Array.isArray(history) ? history : [];
        terminal.lastHistoryAt = Date.now();
        renderChart();
      } catch (error) {
        terminal.snapshot = { ...(terminal.snapshot || {}), error: String(error?.message || error) };
        updateStatus();
      } finally {
        loader.hidden = true;
      }
    }

    function applySnapshot(snapshot, loadSelectedHistory = false) {
      if (!snapshot || terminal.destroyed) return;
      terminal.snapshot = snapshot;
      if (Array.isArray(snapshot.items) && snapshot.items.length) {
        terminal.items = snapshot.items;
        if (!terminal.selectedSecid || !terminal.items.some((item) => item.secid === terminal.selectedSecid)) terminal.selectedSecid = terminal.items[0].secid;
        renderWatchlist();
        updateMetrics();
        renderChart();
      }
      terminal.retryDelay = snapshot.error ? Math.min(120000, Math.max(15000, terminal.retryDelay * 2)) : 10000;
      updateStatus();
      if (loadSelectedHistory || !terminal.history.length || Date.now() - (terminal.lastHistoryAt || 0) > 300000) loadHistory(false);
    }

    async function refreshQuotes(force = false) {
      if (terminal.destroyed) return;
      const button = $(".market-terminal-refresh");
      if (force) button.disabled = true;
      try {
        const snapshot = window.nebula.getMarketSnapshot
          ? await window.nebula.getMarketSnapshot({ symbols: terminal.watchlist, force })
          : { items: await window.nebula.fetchMarket({ symbols: terminal.watchlist }), updatedAt: Date.now(), stale: false, error: "" };
        applySnapshot(snapshot, !terminal.history.length);
      } catch (error) {
        applySnapshot({ ...(terminal.snapshot || {}), stale: true, error: String(error?.message || error), items: terminal.items });
      } finally {
        button.disabled = false;
        clearTimeout(terminal.quoteTimer);
        terminal.quoteTimer = setTimeout(() => refreshQuotes(false), document.hidden ? 30000 : terminal.retryDelay);
      }
    }

    async function addWatchItem(item) {
      if (!item?.secid || terminal.watchlist.includes(item.secid)) {
        if (item?.secid) selectSymbol(item.secid);
        return;
      }
      if (terminal.watchlist.length >= 8) { toast("自选列表最多保留 8 个标的"); return; }
      terminal.watchlist = [...terminal.watchlist, item.secid];
      terminal.selectedSecid = item.secid;
      state.settings = { ...(state.settings || {}), marketSymbols: terminal.watchlist };
      if (window.nebula.setMarketWatchlist) await window.nebula.setMarketWatchlist(terminal.watchlist);
      else await window.nebula.setSettings({ marketSymbols: terminal.watchlist });
      localStorage.setItem("nebula-market-active", item.secid);
      terminal.items = [...terminal.items, item];
      terminal.history = [];
      renderWatchlist();
      await refreshQuotes(true);
      await loadHistory(true);
    }

    async function selectSymbol(secid) {
      if (!secid || secid === terminal.selectedSecid) return;
      terminal.selectedSecid = secid;
      terminal.history = [];
      localStorage.setItem("nebula-market-active", secid);
      renderWatchlist();
      updateMetrics();
      await loadHistory(false);
    }

    $(".market-watchlist").addEventListener("click", (event) => {
      const tab = event.target.closest("[data-market-secid]");
      if (tab) selectSymbol(tab.dataset.marketSecid);
    });
    $(".market-periods").addEventListener("click", (event) => {
      const button = event.target.closest("[data-market-period]");
      if (!button || button.dataset.marketPeriod === terminal.period) return;
      terminal.period = button.dataset.marketPeriod;
      $("[data-market-period-label]").textContent = ({ daily: "DAILY", weekly: "WEEKLY", monthly: "MONTHLY" })[terminal.period];
      card.querySelectorAll("[data-market-period]").forEach((node) => node.classList.toggle("active", node === button));
      terminal.history = [];
      loadHistory(false);
    });
    $(".market-terminal-refresh").addEventListener("click", async () => { await refreshQuotes(true); await loadHistory(true); });
    $("[data-market-open-source]").addEventListener("click", (event) => { event.preventDefault(); const quote = selectedQuote(); window.nebula.openMiniWeb(quote?.url || event.currentTarget.href); });
    $(".market-search").addEventListener("submit", async (event) => {
      event.preventDefault();
      const input = event.currentTarget.querySelector("input");
      const results = $(".market-search-results");
      const query = input.value.trim();
      if (!query) return;
      results.hidden = false;
      results.innerHTML = '<span style="display:block;padding:9px;color:#747c78;font-size:8px">正在搜索…</span>';
      try {
        const items = await window.nebula.searchMarket({ query, count: 6 });
        results.innerHTML = items.length ? items.map((item) => `<button type="button" data-market-result="${escapeHtml(item.secid)}"><span>${escapeHtml(item.name)}</span><small>${escapeHtml(item.symbol || item.secid)}</small></button>`).join("") : '<span style="display:block;padding:9px;color:#747c78;font-size:8px">未找到标的</span>';
        results.__items = items;
      } catch (error) {
        results.innerHTML = `<span style="display:block;padding:9px;color:#d87b63;font-size:8px">${escapeHtml(error.message || error)}</span>`;
      }
    });
    $(".market-search-results").addEventListener("click", (event) => {
      const row = event.target.closest("[data-market-result]");
      const item = event.currentTarget.__items?.find((entry) => entry.secid === row?.dataset.marketResult);
      if (item) { event.currentTarget.hidden = true; $(".market-search input").value = ""; addWatchItem(item); }
    });
    document.addEventListener("click", (event) => { if (!card.contains(event.target)) $(".market-search-results").hidden = true; });

    const crossV = $(".market-crosshair-v"), crossH = $(".market-crosshair-h"), tip = $(".market-chart-tip"), chartWrap = $(".market-chart-wrap");
    chartWrap.addEventListener("pointermove", (event) => {
      const model = terminal.chartModel;
      if (!model) return;
      const bounds = chartWrap.getBoundingClientRect();
      const x = event.clientX - bounds.left, y = event.clientY - bounds.top;
      if (x < model.left || x > model.plotRight || y < model.top || y > model.priceBottom) return;
      const index = Math.max(0, Math.min(model.candles.length - 1, Math.floor((x - model.left) / model.step)));
      const point = model.candles[index];
      const pointX = model.left + index * model.step + model.step / 2;
      crossV.style.display = crossH.style.display = tip.style.display = "block";
      crossV.style.left = `${pointX}px`; crossH.style.top = `${y}px`;
      tip.style.left = `${Math.min(bounds.width - 176, Math.max(8, pointX + 10))}px`; tip.style.top = `${Math.max(8, y - 58)}px`;
      tip.innerHTML = `<b>${escapeHtml(point.date || "")}</b><br>开 ${number(point.open)} · 高 ${number(point.high)}<br>低 ${number(point.low)} · 收 ${number(point.close)}<br>成交量 ${compactNumber(point.volume)}`;
      updateMetrics(point);
    });
    chartWrap.addEventListener("pointerleave", () => { crossV.style.display = crossH.style.display = tip.style.display = "none"; updateMetrics(); });
    const resizeObserver = new ResizeObserver(() => requestAnimationFrame(renderChart));
    resizeObserver.observe(chartWrap);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshQuotes(false); });
    window.nebula.onMarketChanged?.((snapshot) => applySnapshot(snapshot, false));
    window.nebula.onMarketWatchlistChanged?.(({ symbols } = {}) => {
      if (!Array.isArray(symbols) || !symbols.length) return;
      terminal.watchlist = symbols;
      renderWatchlist();
    });
    renderWatchlist();
    refreshQuotes(true);
  }


  function cardLayoutId(card) {
    return [...card.classList].find((name) => name.endsWith("-card")) || "";
  }

  async function saveDashboardLayout() {
    const cards = [...document.querySelectorAll(".dashboard > .card")].filter((card) => !card.classList.contains("nebula-layout-library"));
    const dashboardLayout = cards.map((card, order) => ({
      id: cardLayoutId(card), order,
      span: Number(card.dataset.nebulaSpan || 0) || undefined,
      height: Number.parseInt(card.style.minHeight, 10) || undefined,
    })).filter((item) => item.id);
    const dashboardHidden = cards.filter((card) => card.hidden).map(cardLayoutId).filter(Boolean);
    state.settings = await window.nebula.setSettings({ dashboardLayout, dashboardHidden });
  }


  function installFreeLayout() {
    const dashboard = document.querySelector(".dashboard");
    const nav = document.querySelector("nav");
    const connect = nav?.querySelector(".connect");
    if (!dashboard || !nav || !connect || dashboard.dataset.nebulaDiyInstalled) return;
    dashboard.dataset.nebulaDiyInstalled = "true";
    nav.querySelector(".navlinks")?.remove();
    const saved = Array.isArray(state.settings?.dashboardLayout) ? [...state.settings.dashboardLayout] : [];
    saved.sort((a, b) => a.order - b.order).forEach((item) => {
      const card = dashboard.querySelector(`.${item.id}`);
      if (!card) return;
      if (item.span) { card.dataset.nebulaSpan = String(item.span); card.style.gridColumn = `span ${Math.max(2, Math.min(12, item.span))}`; }
      if (item.height) card.style.minHeight = `${Math.max(150, Math.min(900, item.height))}px`;
      dashboard.appendChild(card);
    });
    const workspaceCards = () => [...dashboard.querySelectorAll(":scope > .card")]
      .filter((card) => !card.classList.contains("nebula-layout-library"));
    const isFixedCard = () => false;
    const activeDesign = () => dashboardDesigns[state.settings?.dashboardDesign] ? state.settings.dashboardDesign : "balanced";
    const enforceFixedSections = () => {};
    const hiddenIds = new Set(Array.isArray(state.settings?.dashboardHidden) ? state.settings.dashboardHidden : []);
    workspaceCards().forEach((card) => {
      const hidden = hiddenIds.has(cardLayoutId(card));
      card.hidden = hidden;
      card.style.setProperty("display", hidden ? "none" : "", hidden ? "important" : "");
    });
    enforceFixedSections();
    const style = document.createElement("style");
    style.textContent = `.nebula-diy-wrap{position:relative;display:inline-flex;margin-right:8px}.nebula-diy-toggle{border:1px solid rgba(43,112,222,.24);background:rgba(255,255,255,.58);border-radius:999px;padding:10px 18px;cursor:pointer;color:#315d89;font-size:10px}.nebula-diy-toggle[aria-expanded=true]{background:var(--theme-deep);color:white}.nebula-diy-menu{position:absolute;z-index:90;right:0;top:calc(100% + 8px);width:176px;padding:6px;border:1px solid rgba(43,112,222,.2);border-radius:14px;background:rgba(247,251,255,.96);backdrop-filter:blur(20px);box-shadow:0 16px 38px rgba(35,72,112,.2)}.nebula-diy-menu[hidden]{display:none}.nebula-diy-menu button{width:100%;display:block;border:0;border-radius:10px;background:transparent;padding:10px 11px;color:#244b73;text-align:left;cursor:pointer;font-size:10px}.nebula-diy-menu button:hover{background:rgba(128,194,242,.18)}.nebula-diy-menu b{display:block;font-size:10px}.nebula-diy-menu small{display:block;margin-top:3px;color:#7288a1;font-size:8px;line-height:1.4}.nebula-diy-menu button.active{background:color-mix(in srgb,var(--blue) 13%,white);color:var(--theme-deep)}.dashboard.nebula-editing>.card{outline:1px dashed rgba(var(--accent-rgb),.55);outline-offset:3px;cursor:grab;transition:none!important}.dashboard.nebula-editing>.card[data-nebula-fixed=true]{outline-style:solid}.nebula-resize-handle{display:none;position:absolute!important;z-index:20!important;right:4px!important;bottom:4px!important;width:20px;height:20px;border-radius:8px 2px 8px 2px;background:var(--blue);cursor:nwse-resize;box-shadow:0 5px 14px rgba(var(--accent-rgb),.28)}.dashboard.nebula-editing .nebula-resize-handle{display:block}.dashboard.nebula-editing:before{content:'正在编辑当前工作台 · 拖动卡片排序，拖右下角连续改变宽高';grid-column:1/-1;padding:10px 14px;border:1px dashed rgba(var(--accent-rgb),.36);border-radius:12px;color:#547596;font-size:10px;text-align:center}`;
    document.head.appendChild(style);
    style.textContent += `.nebula-remove-card{display:none;position:absolute;z-index:22;right:31px;top:7px;width:23px;height:23px;border:1px solid rgba(149,70,91,.23);border-radius:9px;background:rgba(255,255,255,.86);color:#a45168;font-size:18px;line-height:18px;cursor:pointer}.dashboard.nebula-editing .nebula-remove-card{display:grid;place-items:center}.nebula-remove-card:hover{background:#fff0f3;color:#8e304d}.nebula-remove-card.is-fixed{display:none!important}.nebula-fixed-badge{display:none;position:absolute;z-index:21;right:33px;top:9px;border:1px solid rgba(var(--accent-rgb),.34);border-radius:999px;background:color-mix(in srgb,var(--blue) 14%,white);color:var(--theme-deep);padding:4px 7px;font-size:8px;font-weight:700;letter-spacing:.5px}.dashboard.nebula-editing .card[data-nebula-fixed=true]>.nebula-fixed-badge{display:block}.nebula-layout-library{grid-column:1/-1!important;min-height:112px!important;padding:18px 20px!important;border:1px dashed rgba(var(--accent-rgb),.48)!important;background:rgba(255,255,255,.26)!important;backdrop-filter:blur(17px);box-shadow:none!important;cursor:default!important}.nebula-layout-library:after{display:none}.nebula-layout-library-head{display:flex;justify-content:space-between;gap:16px;align-items:flex-start}.nebula-layout-library h3{margin:2px 0 0;color:var(--theme-deep);font-size:16px}.nebula-layout-library p{margin:5px 0 13px;color:#66809a;font-size:10px}.nebula-layout-kicker{font-size:8px;letter-spacing:1.1px;color:var(--blue)}.nebula-layout-current{border:1px solid rgba(var(--accent-rgb),.24);border-radius:999px;background:rgba(255,255,255,.58);padding:6px 9px;color:#547596;font-size:9px;white-space:nowrap}.nebula-design-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px;margin:0 0 13px}.nebula-design-preset{display:grid;grid-template-columns:32px 1fr;gap:8px;align-items:center;border:1px solid rgba(var(--accent-rgb),.25);border-radius:12px;background:rgba(255,255,255,.5);padding:10px;text-align:left;color:#315d89;cursor:pointer;transition:transform .18s,background .18s,border-color .18s}.nebula-design-preset:hover{background:white;transform:translateY(-1px)}.nebula-design-preset.active{border-color:var(--blue);background:color-mix(in srgb,var(--blue) 13%,white);box-shadow:0 7px 16px rgba(var(--accent-rgb),.14)}.nebula-design-mark{width:30px;height:30px;border-radius:9px;background:linear-gradient(145deg,var(--theme-deep),var(--blue));color:white;display:grid;place-items:center;font:italic 14px Georgia}.nebula-design-preset b{display:block;font-size:10px}.nebula-design-preset small{display:block;margin-top:3px;color:#7288a1;font-size:8px;line-height:1.4}.nebula-fixed-sections{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:13px}.nebula-fixed-section{display:grid;grid-template-columns:26px 1fr auto;gap:8px;align-items:center;border:1px solid rgba(var(--accent-rgb),.18);border-radius:11px;background:rgba(255,255,255,.43);padding:8px 9px}.nebula-fixed-section>span{width:25px;height:25px;border-radius:8px;background:color-mix(in srgb,var(--blue) 16%,white);display:grid;place-items:center;color:var(--theme-deep);font:italic 12px Georgia}.nebula-fixed-section b{display:block;font-size:9px;color:#315d89}.nebula-fixed-section small{display:block;margin-top:2px;color:#71879e;font-size:8px}.nebula-fixed-section em{font-style:normal;font-size:8px;color:var(--blue);white-space:nowrap}.nebula-layout-items{display:flex;flex-wrap:wrap;gap:8px}.nebula-layout-add{border:1px solid rgba(var(--accent-rgb),.3);border-radius:10px;background:rgba(255,255,255,.55);padding:8px 11px;color:#315d89;font-size:10px;cursor:pointer}.nebula-layout-add:hover{background:white;transform:translateY(-1px)}@media(max-width:760px){.nebula-design-grid{grid-template-columns:1fr}.nebula-fixed-sections{grid-template-columns:1fr}.nebula-layout-library-head{display:block}.nebula-layout-current{display:inline-block;margin-top:8px}}`;
    style.textContent += `
      .finance-overview-card{padding:18px 20px!important;background:linear-gradient(125deg,color-mix(in srgb,var(--blue) 24%,#081b31),color-mix(in srgb,var(--blue) 8%,var(--surface)))!important;color:var(--ink);overflow:hidden}.finance-overview-card:after{color:rgba(255,255,255,.38)}.finance-overview-top{display:flex;align-items:flex-start;justify-content:space-between;gap:14px;margin-bottom:13px}.finance-overview-top .kicker{color:color-mix(in srgb,var(--blue) 72%,white)!important}.finance-overview-top h2{margin:5px 0 0;color:var(--ink);font-size:23px}.finance-overview-status{display:flex;align-items:center;gap:6px;border:1px solid rgba(var(--accent-rgb),.25);border-radius:999px;background:rgba(255,255,255,.48);padding:6px 9px;color:var(--muted);font-size:8px}.finance-overview-status i{width:6px;height:6px;border-radius:50%;background:#d85e5e;box-shadow:0 0 10px rgba(216,94,94,.45)}.finance-overview-grid{display:grid;grid-template-columns:1.05fr 1.45fr 1.15fr 1.45fr;gap:9px}.finance-overview-grid section{min-width:0;border:1px solid rgba(var(--accent-rgb),.18);border-radius:13px;background:rgba(255,255,255,.53);padding:11px}.finance-clock-panel{display:flex;flex-direction:column;justify-content:center;background:linear-gradient(145deg,color-mix(in srgb,var(--blue) 25%,white),rgba(255,255,255,.68))!important}.finance-clock-panel span{font-size:9px;color:var(--muted)}.finance-clock-panel strong{margin:5px 0 3px;font:400 31px/1 Georgia;color:var(--theme-deep);letter-spacing:-1.6px}.finance-clock-panel small{font-size:8px;color:var(--muted)}.finance-panel-title{display:flex;align-items:center;justify-content:space-between;gap:7px;margin-bottom:7px}.finance-panel-title b{font-size:10px;color:var(--ink)}.finance-panel-title a,.finance-panel-title span{font-size:8px;color:var(--blue);white-space:nowrap}.finance-news-panel{display:flex;flex-direction:column;gap:6px}.finance-news-panel a{border-top:1px solid rgba(var(--accent-rgb),.12);padding-top:6px;color:var(--ink);font-size:9px;line-height:1.3}.finance-news-panel a:hover{color:var(--blue)}.finance-report-panel p{display:flex;gap:6px;align-items:center;margin:7px 0 0;border-top:1px solid rgba(var(--accent-rgb),.12);padding-top:6px;color:var(--muted);font-size:8px}.finance-report-panel i{font-style:normal;color:var(--blue);font-weight:700}.finance-quotes-panel [data-finance-quotes]{display:grid;gap:3px}.finance-quote{display:grid;grid-template-columns:minmax(0,1fr) auto 43px;gap:6px;align-items:center;border-top:1px solid rgba(var(--accent-rgb),.12);padding:5px 0;color:var(--ink);font-size:8px}.finance-quote span{min-width:0;display:flex;align-items:baseline;gap:5px}.finance-quote b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.finance-quote small{color:var(--muted);font-size:7px}.finance-quote strong{font-size:8px}.finance-quote em{font-style:normal;text-align:right;font-size:8px}.finance-quote em.up{color:#d65958}.finance-quote em.down{color:#2c9c75}.finance-quote-empty{padding-top:7px;color:var(--muted);font-size:8px}.finance-overview-foot{display:block;margin-top:9px;color:color-mix(in srgb,var(--muted) 76%,white);font-size:7px}
      @media(max-width:760px){.finance-overview-grid{grid-template-columns:1fr 1fr}.finance-overview-grid section{min-height:105px}.nebula-board-template-shell{padding:10px}.nebula-board-template-panel{max-height:calc(100vh - 20px);padding:19px}.nebula-board-template-grid{grid-template-columns:1fr}.nebula-board-template-head h2{font-size:25px}}`;
    const diyWrap = document.createElement("div");
    diyWrap.className = "nebula-diy-wrap";
    diyWrap.hidden = true;
    diyWrap.style.setProperty("display", "none", "important");
    diyWrap.innerHTML = `<button type="button" class="nebula-diy-toggle" aria-expanded="false">DIY</button><div class="nebula-diy-menu" hidden><button type="button" data-diy-action="layout"><b>布局 DIY</b><small>拖动、缩放、添加或移除卡片</small></button><button type="button" data-diy-action="scene"><b>场景 DIY</b><small>切换整套工作台场景与陈列方式</small></button></div>`;
    // The controls are opened from “外观与皮肤”; keep the controller out of
    // the title bar so the board itself stays quiet.
    document.body.append(diyWrap);
    const toggle = diyWrap.querySelector(".nebula-diy-toggle");
    const diyMenu = diyWrap.querySelector(".nebula-diy-menu");
    const layoutAction = diyMenu.querySelector('[data-diy-action="layout"]');
    window.__nebulaOpenDiy = (action = "layout") => action === "scene"
      ? renderBoardTemplates()
      : toggleLayoutEditing();
    function componentName(card) {
      return card.querySelector("h2")?.textContent?.trim() || card.querySelector("h3")?.textContent?.trim() || cardLayoutId(card) || "组件";
    }

    async function applyDashboardDesign(designId) {
      const design = dashboardDesigns[designId];
      if (!design) return;
      const layout = new Map(design.layout.map(([id, span, height]) => [id, { span, height }]));
      const hidden = new Set(design.hidden);
      const cards = workspaceCards();

      // Put the cards named by the design first. Unspecified cards stay at
      // the end, so a future module never disappears just because a preset
      // predates it.
      for (const [id] of design.layout) {
        const card = cards.find((item) => cardLayoutId(item) === id);
        if (card) dashboard.appendChild(card);
      }
      cards.filter((card) => !layout.has(cardLayoutId(card))).forEach((card) => dashboard.appendChild(card));
      workspaceCards().forEach((card) => {
        const id = cardLayoutId(card);
        const size = layout.get(id);
        if (size) {
          card.dataset.nebulaSpan = String(size.span);
          card.style.gridColumn = `span ${size.span}`;
          card.style.minHeight = `${size.height}px`;
        }
        const isHidden = hidden.has(id);
        card.hidden = isHidden;
        card.style.setProperty("display", isHidden ? "none" : "", isHidden ? "important" : "");
      });
      enforceFixedSections();
      state.settings = await window.nebula.setSettings({
        dashboardDesign: designId,
        theme: design.theme,
        opacity: design.opacity,
      });
      applyAppearance(state.settings);
      await saveDashboardLayout();
      document.querySelector(".nebula-board-template-shell")?.remove();
      toast(`已切换到「${design.title}」`);
      renderLayoutLibrary();
    }

    function renderBoardTemplates() {
      document.querySelector(".nebula-board-template-shell")?.remove();
      if (dashboard.classList.contains("nebula-editing")) {
        dashboard.classList.remove("nebula-editing");
        workspaceCards().forEach((card) => { card.draggable = false; });
        layoutAction.classList.remove("active");
        layoutAction.querySelector("b").textContent = "布局 DIY";
        renderLayoutLibrary();
      }
      const designId = activeDesign();
      const previews = {
        balanced: `<span><small class="preview-label">TODAY</small><b class="preview-time">16:12</b></span><span class="preview-lines"><small class="preview-label">TASKS</small></span><span class="preview-stock"><small class="preview-label">MARKET</small><i></i><i></i><i></i></span><span><small class="preview-label">LEARN</small><b class="preview-ring">68%</b></span>`,
        finance: `<span><small class="preview-label">8月9日 · 周日</small><b class="preview-time">16:12</b></span><span class="preview-lines"><small class="preview-label">财经要闻</small></span><span class="preview-stock"><small class="preview-label">自选股票</small><i></i><i></i><i></i></span><span class="preview-lines"><small class="preview-label">财经报</small></span>`,
        learning: `<span><small class="preview-label">DEEP FOCUS</small><b class="preview-ring">25:00</b></span><span class="preview-progress"><small class="preview-label">学习进度</small></span><span class="preview-lines"><small class="preview-label">论文推荐</small></span><span class="preview-progress"><small class="preview-label">今日计划</small></span>`,
      };
      const shell = document.createElement("div");
      shell.className = "nebula-board-template-shell";
      shell.innerHTML = `<section class="nebula-board-template-panel" role="dialog" aria-modal="true" aria-label="场景 DIY"><header class="nebula-board-template-head"><div><span class="nebula-layout-kicker">DIY SCENES</span><h2>选择一个工作场景</h2><p>应用后会自动配置整套内容和陈列方式；之后仍可在“布局 DIY”中调整每张卡片的大小和位置。</p></div><button type="button" class="nebula-board-template-close" aria-label="关闭">×</button></header><div class="nebula-board-template-grid">${Object.entries(dashboardDesigns).map(([id, item]) => `<button type="button" class="nebula-board-template ${id === "finance" ? "finance" : id === "learning" ? "learning" : "balanced"} ${id === designId ? "active" : ""}" data-dashboard-design="${id}" aria-pressed="${id === designId}"><div class="nebula-board-preview">${previews[id]}</div><div class="nebula-board-copy"><h3>${item.title}</h3><p>${item.description}</p><footer><em>${item.layout.length} 个模块</em><span>应用场景 →</span></footer></div></button>`).join("")}</div></section>`;
      shell.addEventListener("click", async (event) => {
        if (event.target === shell || event.target.closest(".nebula-board-template-close")) { shell.remove(); return; }
        const item = event.target.closest("[data-dashboard-design]");
        if (item) await applyDashboardDesign(item.dataset.dashboardDesign);
      });
      document.body.appendChild(shell);
    }

    function renderLayoutLibrary() {
      dashboard.querySelector(":scope > .nebula-layout-library")?.remove();
      if (!dashboard.classList.contains("nebula-editing")) return;
      const library = document.createElement("section");
      library.className = "card nebula-layout-library";
      library.draggable = false;
      const hiddenCards = workspaceCards().filter((card) => card.hidden);
      const buttons = hiddenCards.map((card) => `<button type="button" class="nebula-layout-add" data-restore-component="${cardLayoutId(card)}">＋ 添加 ${componentName(card)}</button>`).join("");
      library.innerHTML = `
        <div class="nebula-layout-library-head"><div><span class="nebula-layout-kicker">DIY LAYOUT</span><h3>自由调整布局</h3><p>所有卡片均可拖动排序、缩放、移除和恢复。要换整套陈列方式，请从 DIY 中打开“场景 DIY”。</p></div><span style="display:flex;align-items:center;gap:8px"><button type="button" class="nebula-layout-add" data-finish-diy>完成 DIY</button><span class="nebula-layout-current">${dashboardDesigns[activeDesign()].title}</span></span></div>
        <div><span class="nebula-layout-kicker">组件回收区</span><p>已移除的组件可在这里一键添加回工作台。</p><div class="nebula-layout-items">${buttons || "<span style=\"color:#7d90a6;font-size:10px\">当前所有组件均已在工作台</span>"}</div></div>`;
      library.addEventListener("click", async (event) => {
        if (event.target.closest("[data-finish-diy]")) { await toggleLayoutEditing(); return; }
        const restore = event.target.closest("[data-restore-component]");
        if (!restore) return;
        const card = dashboard.querySelector(`.${restore.dataset.restoreComponent}`);
        if (!card) return;
        card.hidden = false;
        card.style.removeProperty("display");
        dashboard.insertBefore(card, library);
        await saveDashboardLayout();
        renderLayoutLibrary();
      });
      dashboard.appendChild(library);
    }
    [...dashboard.querySelectorAll(":scope > .card")].forEach((card) => {
      if (isFixedCard(card)) {
        card.dataset.nebulaFixed = "true";
        const badge = document.createElement("span");
        badge.className = "nebula-fixed-badge";
        badge.textContent = "固定板块";
        card.appendChild(badge);
      }
      const handle = document.createElement("i");
      handle.className = "nebula-resize-handle";
      card.appendChild(handle);
      handle.addEventListener("pointerdown", (event) => {
        if (!dashboard.classList.contains("nebula-editing")) return;
        event.preventDefault(); event.stopPropagation();
        handle.setPointerCapture(event.pointerId);
        const startX = event.clientX, startY = event.clientY;
        const rect = card.getBoundingClientRect();
        const currentSpan = Number(card.dataset.nebulaSpan) || Math.round(rect.width / dashboard.getBoundingClientRect().width * 12);
        const move = (next) => {
          const unit = dashboard.getBoundingClientRect().width / 12;
          const span = Math.max(2, Math.min(12, Math.round(currentSpan + (next.clientX - startX) / unit)));
          card.dataset.nebulaSpan = String(span); card.style.gridColumn = `span ${span}`;
          card.style.minHeight = `${Math.max(150, Math.min(900, rect.height + next.clientY - startY))}px`;
        };
        const up = async () => { handle.removeEventListener("pointermove", move); handle.removeEventListener("pointerup", up); await saveDashboardLayout(); };
        handle.addEventListener("pointermove", move); handle.addEventListener("pointerup", up);
      });
      const remove = document.createElement("button");
      remove.className = "nebula-remove-card";
      remove.type = "button";
      const fixed = false;
      remove.title = "从工作台移除";
      remove.setAttribute("aria-label", `移除 ${componentName(card)}`);
      remove.textContent = "×";
      remove.addEventListener("click", async (event) => {
        event.preventDefault(); event.stopPropagation();
        card.hidden = true;
        // Several cards define display:grid in the base stylesheet, which
        // wins over the browser's [hidden] rule.  Use an explicit priority so
        // the remove button always takes effect immediately.
        card.style.setProperty("display", "none", "important");
        await saveDashboardLayout();
        renderLayoutLibrary();
      });
      card.appendChild(remove);
    });
    const toggleLayoutEditing = async () => {
      const editing = dashboard.classList.toggle("nebula-editing");
      layoutAction.classList.toggle("active", editing);
      layoutAction.querySelector("b").textContent = editing ? "完成布局 DIY" : "布局 DIY";
      workspaceCards().forEach((card) => { card.draggable = editing; });
      if (editing) renderLayoutLibrary();
      else { await saveDashboardLayout(); renderLayoutLibrary(); }
    };
    const setDiyMenuOpen = (open) => {
      diyMenu.hidden = !open;
      toggle.setAttribute("aria-expanded", String(open));
    };
    toggle.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      setDiyMenuOpen(diyMenu.hidden);
    });
    diyMenu.addEventListener("click", async (event) => {
      event.stopPropagation();
      const action = event.target.closest("[data-diy-action]");
      if (!action) return;
      setDiyMenuOpen(false);
      if (action.dataset.diyAction === "layout") await toggleLayoutEditing();
      if (action.dataset.diyAction === "scene") renderBoardTemplates();
    });
    document.addEventListener("click", (event) => {
      if (!diyWrap.contains(event.target)) setDiyMenuOpen(false);
    });
    dashboard.addEventListener("dragstart", (event) => { const card = event.target.closest(".card"); if (!dashboard.classList.contains("nebula-editing") || !card) return event.preventDefault(); card.classList.add("nebula-dragging"); });
    dashboard.addEventListener("dragend", async (event) => { event.target.closest(".card")?.classList.remove("nebula-dragging"); await saveDashboardLayout(); });
    dashboard.addEventListener("dragover", (event) => { if (!dashboard.classList.contains("nebula-editing")) return; event.preventDefault(); const moving = dashboard.querySelector(".nebula-dragging"); const target = event.target.closest(".card"); if (moving && target && moving !== target) target.before(moving); });
  }

  function installDesktopPinMenus() {
    if (widgetId || document.querySelector("#nebula-desktop-pin-style")) return;
    const style = document.createElement("style");
    style.id = "nebula-desktop-pin-style";
    style.textContent = `.nebula-card-pin{position:absolute;z-index:32;right:10px;top:10px;width:31px;height:28px;border:1px solid rgba(43,112,222,.24);border-radius:9px;background:rgba(255,255,255,.9);backdrop-filter:blur(14px);color:#315d89;cursor:pointer;opacity:.82;transition:opacity .18s,transform .18s}.card:hover>.nebula-card-pin,.nebula-card-pin:focus,.nebula-card-pin[aria-expanded=true]{opacity:1}.nebula-card-pin:hover{transform:translateY(-1px);background:white}.nebula-pin-menu{position:absolute;z-index:31;right:10px;top:43px;width:174px;padding:6px;border:1px solid rgba(43,112,222,.17);border-radius:13px;background:rgba(245,250,255,.94);backdrop-filter:blur(20px);box-shadow:0 14px 32px rgba(39,76,116,.18)}.nebula-pin-menu[hidden]{display:none}.nebula-pin-menu button{width:100%;border:0;border-radius:9px;padding:10px 11px;background:transparent;color:#17375e;text-align:left;cursor:pointer;font-size:10px}.nebula-pin-menu button:hover{background:rgba(128,194,242,.18)}.nebula-pin-menu small{display:block;color:#7890a8;margin-top:2px;font-size:8px}`;
    document.head.appendChild(style);
    const selectors = {
      capture: ".capture-card", calendar: ".calendar-card", tasks: ".tasks-card", vault: ".vault-card", focus: ".pomodoro-card",
      research: ".papers-card", pulse: ".pulse-card", briefing: ".briefing-card", market: ".market-card", progress: ".progress-card", podcast: ".podcast-card",
    };
    for (const [id, selector] of Object.entries(selectors)) {
      const card = document.querySelector(selector);
      if (!card || card.querySelector(":scope > .nebula-card-pin")) continue;
      if (getComputedStyle(card).position === "static") card.style.position = "relative";
      const button = document.createElement("button");
      button.className = "nebula-card-pin";
      button.type = "button";
      button.title = "组件菜单";
      button.setAttribute("aria-label", `${card.querySelector("h2")?.textContent || id}组件菜单`);
      button.setAttribute("aria-expanded", "false");
      button.textContent = "···";
      const menu = document.createElement("div");
      menu.className = "nebula-pin-menu";
      menu.hidden = true;
      menu.innerHTML = `<button type="button" data-pin-mode="floating">📌 固定至桌面<small>独立悬浮小组件，可交互并记忆位置</small></button><button type="button" data-pin-mode="workerw">▣ 嵌入壁纸层<small>高级模式：位于普通窗口后方</small></button>`;
      button.addEventListener("click", (event) => {
        event.preventDefault(); event.stopPropagation();
        document.querySelectorAll(".nebula-pin-menu").forEach((other) => { if (other !== menu) other.hidden = true; });
        menu.hidden = !menu.hidden;
        button.setAttribute("aria-expanded", String(!menu.hidden));
      });
      menu.addEventListener("click", async (event) => {
        const action = event.target.closest("button[data-pin-mode]");
        if (!action) return;
        event.preventDefault(); event.stopPropagation();
        action.disabled = true;
        try {
          if (action.dataset.pinMode === "workerw") await window.nebula.pinWidgetToWorkerW(id);
          else await window.nebula.pinWidgetToDesktop(id);
          toast(`${card.querySelector("h2")?.textContent || "组件"}已${action.dataset.pinMode === "workerw" ? "嵌入壁纸层" : "固定至桌面"}`);
          menu.hidden = true; button.setAttribute("aria-expanded", "false");
        } catch (error) { toast(`固定失败：${error.message || error}`); }
        finally { action.disabled = false; }
      });
      card.append(button, menu);
    }
    document.addEventListener("click", () => { document.querySelectorAll(".nebula-pin-menu").forEach((menu) => { menu.hidden = true; }); document.querySelectorAll(".nebula-card-pin").forEach((button) => button.setAttribute("aria-expanded", "false")); });
  }

  function renderSettings() {
    closeModal();
    const shell = document.createElement("div");
    shell.id = "nebula-local-settings";
    shell.className = "settings-shell";
    const autoLaunch = state.autoLaunch || { supported: null, enabled: false };
    const cadence = (kind, fallback) => {
      const minutes = Math.max(5, Math.min(10080, Number(state.settings?.refreshSchedule?.[kind]) || fallback));
      if (minutes >= 1440 && minutes % 1440 === 0) return { value: minutes / 1440, unit: "day" };
      if (minutes >= 60 && minutes % 60 === 0) return { value: minutes / 60, unit: "hour" };
      return { value: minutes, unit: "minute" };
    };
    const refreshRows = [
      ["papers", "论文与知识点推送", "按你的研究方向更新论文与可沉淀知识点", 1440],
      ["hotspots", "热点抓取", "GitHub 与 Hugging Face 热点", 60],
      ["news", "新闻推送", "研究相关的新闻与今日简报", 180],
    ].map(([kind, title, description, fallback]) => ({ kind, title, description, ...cadence(kind, fallback) }));
    shell.innerHTML = `
      <aside class="settings-panel" role="dialog" aria-modal="true" aria-label="连接中心">
        <div class="settings-head"><div><span class="kicker">LOCAL / CONNECTIONS</span><h2>连接中心</h2><p>Obsidian 是唯一知识库核心；各网站分别授权。</p></div><button data-action="close" aria-label="关闭">×</button></div>
        <div class="system-status"><span><i style="background:${state.settings?.vaultPath ? "#76e2bb" : "#9eb0c2"}"></i>OBSIDIAN VAULT</span><b>${state.settings?.vaultPath ? "CONNECTED" : "NOT CONNECTED"}</b><small>${state.settings?.vaultPath ? escapeHtml(state.settings.vaultPath) : "未连接时不读取、不展示个人数据"}</small></div>
        <div class="route-preview"><span>Obsidian 内嵌地址 · 仅限本机</span><div style="display:flex;gap:7px;margin-top:8px"><input readonly value="${escapeHtml(state.embedUrl || "正在启动本地入口…")}" style="min-width:0;flex:1;border:1px solid var(--line);border-radius:9px;background:rgba(255,255,255,.72);padding:9px;font-size:9px;color:#476b91"><button data-action="copy-embed" style="border:0;border-radius:9px;background:var(--theme-deep);color:white;padding:8px 12px;cursor:pointer;font-size:9px">复制</button></div><small style="display:block;margin-top:7px;color:#6f8298">将该地址粘贴到 Obsidian 的网页视图；Nebula App 运行时可读取同一份本地数据。</small></div>
        <div class="source-settings">
          <button class="source-setting" data-action="auto-launch" ${autoLaunch.supported === true ? "" : "disabled"}><span class="source-icon">WIN</span><span><b>开机自启</b><small>${autoLaunch.supported === true ? "登录 Windows 后自动打开 Nebula Note" : autoLaunch.supported === false ? "当前系统不支持此设置" : "正在读取 Windows 启动项状态…"}</small></span><em>${autoLaunch.enabled ? "已开启" : autoLaunch.supported === true ? "已关闭" : autoLaunch.supported === false ? "不可用" : "检测中"}</em><i class="${autoLaunch.enabled ? "on" : ""}"><u></u></i></button>
          <button class="source-setting" data-action="vault"><span class="source-icon">OB</span><span><b>Obsidian Vault</b><small>${state.settings?.vaultPath ? "重新选择或扫描本地知识库" : "选择本地文件夹并读取 Markdown"}</small></span><em>CORE</em><i class="${state.settings?.vaultPath ? "on" : ""}"><u></u></i></button>
          <button class="source-setting" data-action="codex-local"><span class="source-icon">CX</span><span><b>Codex 本地任务</b><small>${state.settings?.codexPath ? "仅读取你授权目录中的任务标题，用于相关热点关键词" : "选择本地 Codex 任务目录；不登录、不上传"}</small></span><em>${state.settings?.codexPath ? "LOCAL" : "OPTIONAL"}</em><i class="${state.settings?.codexPath ? "on" : ""}"><u></u></i></button>
          <button class="source-setting" data-connector="github" data-url="https://github.com/"><span class="source-icon">GH</span><span><b>GitHub</b><small>独立登录会话 · 数据连接器尚未实现</small></span><em>检测中</em><i><u></u></i></button>
          <button class="source-setting" data-connector="huggingface" data-url="https://huggingface.co/"><span class="source-icon">HF</span><span><b>Hugging Face</b><small>独立登录会话 · 数据连接器尚未实现</small></span><em>检测中</em><i><u></u></i></button>
          <button class="source-setting" data-action="podcast"><span class="source-icon">小宇宙</span><span><b>小宇宙 URL</b><small>${state.settings?.podcastUrl ? escapeHtml(state.settings.podcastUrl) : "粘贴节目或单集链接后展示，不要求电脑版登录"}</small></span><em>${state.settings?.podcastUrl ? "已设置" : "未设置"}</em><i class="${state.settings?.podcastUrl ? "on" : ""}"><u></u></i></button>
        </div>
        <div class="route-preview nebula-refresh-settings"><span>内容刷新频率</span><small style="display:block;margin:5px 0 8px;color:#6f8298">可按分钟、小时或天设置；范围为 5 分钟至 7 天。保存后后台会在到期时自动抓取。</small>${refreshRows.map((row) => `<div data-refresh-row="${row.kind}" style="display:grid;grid-template-columns:1fr auto;gap:7px;align-items:center;border-top:1px solid rgba(30,75,119,.12);padding:9px 0"><span><b style="display:block;font-size:10px">${row.title}</b><small style="display:block;margin-top:3px;font-size:8px;color:#6f8298">${row.description}</small><small data-refresh-status="${row.kind}" style="display:block;margin-top:3px;font-size:8px;color:var(--blue)"></small></span><label style="display:flex;align-items:center;gap:4px"><input data-refresh-value="${row.kind}" type="number" min="1" max="10080" value="${row.value}" style="width:46px;padding:6px;border:1px solid var(--line);border-radius:7px"><select data-refresh-unit="${row.kind}" style="padding:6px;border:1px solid var(--line);border-radius:7px;background:white"><option value="minute" ${row.unit === "minute" ? "selected" : ""}>分钟</option><option value="hour" ${row.unit === "hour" ? "selected" : ""}>小时</option><option value="day" ${row.unit === "day" ? "selected" : ""}>天</option></select></label></div>`).join("")}<button class="primary-action" data-action="save-refresh" style="margin-top:8px"><span>保存刷新频率</span><span>→</span></button></div>
        <div class="route-preview"><span>写入规则</span><code>外部内容 → 审核收件箱<br/>人工勾选 → 00 Inbox/Nebula Sync<br/>未勾选内容 → 不写入 Obsidian</code></div>
        <div class="route-preview"><span>桌面组件 · 自由窗口</span><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin-top:9px">
          ${[["capture","灵感"],["calendar","日历"],["tasks","任务"],["vault","目录"],["focus","番茄钟"],["research","论文"],["pulse","开源"],["briefing","资讯"],["market","行情"],["progress","微信读书"],["podcast","播客"]].map(([id,label]) => `<button data-widget="${id}" style="border:1px solid rgba(30,75,119,.16);background:rgba(255,255,255,.7);border-radius:9px;padding:8px;cursor:pointer;font-size:9px">${label}</button>`).join("")}
        </div><button data-action="widgets-all" style="width:100%;margin-top:8px;border:0;background:#e4f2ff;color:#234b70;border-radius:9px;padding:9px;cursor:pointer;font-size:9px">全部放到桌面</button></div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:10px"><button class="primary-action" data-action="sources"><span>资讯来源</span><span>→</span></button><button class="primary-action" data-action="appearance"><span>外观与皮肤</span><span>→</span></button></div>
        <button class="primary-action" data-action="review"><span>打开审核收件箱</span><span>→</span></button>
        <p class="settings-note">打开登录窗口不代表数据连接完成；只有实现并验证连接器后才会显示“已连接”。</p>
      </aside>`;
    document.body.appendChild(shell);
    if (!state.autoLaunch && window.nebula.getAutoLaunch) {
      window.nebula.getAutoLaunch().then((status) => {
        state.autoLaunch = status;
        if (document.body.contains(shell)) renderSettings();
      }).catch(() => {
        state.autoLaunch = { supported: false, enabled: false };
        if (document.body.contains(shell)) renderSettings();
      });
    }
    const renderRefreshStatuses = () => {
      const now = Date.now();
      for (const row of refreshRows) {
        const minutes = Math.max(5, Math.min(10080, Number(state.settings?.refreshSchedule?.[row.kind]) || 0));
        const lastRun = Number(state.settings?.refreshSchedule?.lastRun?.[row.kind]) || 0;
        const label = shell.querySelector(`[data-refresh-status="${row.kind}"]`);
        if (!label) continue;
        const cadenceLabel = minutes % 1440 === 0 ? `每 ${minutes / 1440} 天` : minutes % 60 === 0 ? `每 ${minutes / 60} 小时` : `每 ${minutes} 分钟`;
        if (!lastRun) label.textContent = `${cadenceLabel} · 等待首次自动刷新`;
        else {
          const next = lastRun + minutes * 60000;
          label.textContent = next <= now ? `${cadenceLabel} · 已到刷新时间` : `${cadenceLabel} · 下次 ${new Date(next).toLocaleString("zh-CN", { hour: "2-digit", minute: "2-digit", month: "numeric", day: "numeric" })}`;
        }
      }
    };
    renderRefreshStatuses();
    refreshConnectorBadges(shell);
    window.nebula.listModules?.().then((modules) => {
      const panel = document.createElement("div");
      panel.className = "route-preview nebula-module-panel";
      panel.innerHTML = `<span>功能模块 · 按需加载</span><small style="display:block;margin:5px 0 8px;color:#6f8298">关闭模块不会删除其本地数据；核心模块始终启用。</small><div style="display:grid;gap:5px">${modules.map((module) => `<button data-module-id="${escapeHtml(module.id)}" data-module-enabled="${module.enabled ? "0" : "1"}" style="display:flex;align-items:center;justify-content:space-between;border:1px solid var(--line);border-radius:9px;background:rgba(255,255,255,.65);padding:8px 10px;cursor:${module.required ? "default" : "pointer"};text-align:left"><span><b style="display:block;font-size:10px">${escapeHtml(module.title)}</b><small style="font-size:8px;color:#6f8298">${escapeHtml(module.description)}</small></span><em style="font-style:normal;color:${module.enabled ? "#2c8b66" : "#8da0b4"}">${module.required ? "核心" : module.enabled ? "已启用" : "未启用"}</em></button>`).join("")}</div>`;
      shell.querySelector(".settings-note")?.before(panel);
    }).catch(() => {});
    shell.addEventListener("click", async (event) => {
      const target = event.target.closest("button");
      if (!target) { if (event.target === shell) closeModal(); return; }
      if (target.dataset.action === "close") closeModal();
      if (target.dataset.action === "auto-launch") {
        target.disabled = true;
        try {
          state.autoLaunch = await window.nebula.setAutoLaunch(!state.autoLaunch?.enabled);
          renderSettings();
          toast(state.autoLaunch.enabled ? "已开启开机自启" : "已关闭开机自启");
        } catch (error) {
          target.disabled = false;
          toast(error.message || "开机自启设置失败");
        }
        return;
      }
      if (target.dataset.url) await window.nebula.openMiniWeb(target.dataset.url);
      if (target.dataset.widget) await window.nebula.openWidget(target.dataset.widget);
      if (target.dataset.action === "widgets-all") await window.nebula.openAllWidgets();
      if (target.dataset.action === "sources") renderSourceSettings();
      if (target.dataset.action === "appearance") renderAppearanceSettings();
      if (target.dataset.action === "save-refresh") {
        const multipliers = { minute: 1, hour: 60, day: 1440 };
        const refreshSchedule = { ...(state.settings?.refreshSchedule || {}), lastRun: { ...(state.settings?.refreshSchedule?.lastRun || {}) } };
        for (const kind of ["papers", "hotspots", "news"]) {
          const value = Number(shell.querySelector(`[data-refresh-value="${kind}"]`)?.value);
          const unit = shell.querySelector(`[data-refresh-unit="${kind}"]`)?.value;
          refreshSchedule[kind] = Math.max(5, Math.min(10080, (Number.isFinite(value) ? value : 60) * (multipliers[unit] || 1)));
        }
        state.settings = await window.nebula.setSettings({ refreshSchedule });
        renderRefreshStatuses();
        toast("刷新频率已保存");
      }
      if (target.dataset.action === "copy-embed") {
        await window.nebula.copyText(state.embedUrl);
        toast("Obsidian 内嵌地址已复制");
      }
      if (target.dataset.action === "podcast") {
        closeModal();
        document.querySelector(".podcast-card")?.scrollIntoView({ behavior: "smooth", block: "center" });
        document.querySelector(".nebula-podcast-url input")?.focus();
      }
      if (target.dataset.action === "vault") {
        const result = await window.nebula.chooseVault();
        if (!result) return;
        state.settings = await window.nebula.getSettings();
        renderVault(result.data);
        document.querySelector(".nebula-task-generate")?.click();
        // The main process has already completed the first profile/search
        // cycle before this IPC response returns. Render its cached result now
        // instead of leaving the old “未匹配” placeholder on screen.
        await renderPersonalResearchRadar();
        renderSettings();
        toast(result.radar?.state === "synced" ? `已扫描 ${result.data.files} 篇笔记，个人推荐已更新` : `已扫描 ${result.data.files} 篇笔记；推荐同步失败，请查看卡片状态`);
      }
      if (target.dataset.action === "codex-local") {
        try {
          const result = await window.nebula.chooseCodexFolder();
          if (!result) return;
          state.settings = await window.nebula.getSettings();
          state.codex = result.data;
          document.querySelector(".nebula-task-generate")?.click();
          await renderPersonalResearchRadar();
          renderSettings();
          toast(result.radar?.state === "synced" ? `已读取 ${result.data.tasks.length} 条本地任务，个人推荐已更新` : `已读取 ${result.data.tasks.length} 条任务；推荐同步失败，请查看卡片状态`);
        } catch (error) { toast(error.message || "未能连接本地 Codex 任务目录"); }
      }
      if (target.dataset.action === "review") renderReview();
      if (target.dataset.moduleId && target.dataset.moduleEnabled != null) {
        try {
          state.settings = await window.nebula.setModuleEnabled(target.dataset.moduleId, target.dataset.moduleEnabled === "1");
          renderSettings();
        } catch (error) { toast(error.message || "模块状态未更新"); }
      }
    });
  }

  function renderSourceSettings() {
    closeModal();
    const sources = state.settings?.informationSources || [
      { name: "今日头条", url: "https://www.toutiao.com/", count: 3, fixed: true },
      { name: "微信公众号", url: "", count: 3, fixed: true },
    ];
    const shell = document.createElement("div");
    shell.id = "nebula-local-settings";
    shell.className = "settings-shell";
    shell.innerHTML = `<aside class="settings-panel" role="dialog" aria-modal="true"><div class="settings-head"><div><span class="kicker">INFORMATION SOURCES</span><h2>资讯来源</h2><p>每个来源显示可配置数量的标题，点击标题打开原文。</p></div><button data-action="close">×</button></div><div class="source-settings">${sources.map((source, index) => `<div class="source-setting" style="grid-template-columns:38px 1fr 76px"><span class="source-icon">${escapeHtml(source.name.slice(0,2))}</span><span><b>${escapeHtml(source.name)}</b><small>${source.fixed ? "固定来源" : escapeHtml(source.url)}</small></span><label style="display:flex;align-items:center;gap:4px"><input data-count="${index}" type="number" min="1" max="12" value="${source.count || 3}" style="width:42px"><small>条</small></label></div>`).join("")}</div><div class="route-preview"><span>添加自定义来源</span><input id="nebula-source-name" placeholder="来源名称" style="width:100%;margin-bottom:7px;padding:9px;border:1px solid var(--line);border-radius:9px"><input id="nebula-source-url" placeholder="https://..." style="width:100%;padding:9px;border:1px solid var(--line);border-radius:9px"></div><button class="primary-action" data-action="save-sources"><span>保存来源设置</span><span>→</span></button><p class="settings-note">微信公众号需要用户提供文章或可订阅地址；在连接器完成前不会伪造标题。</p></aside>`;
    document.body.appendChild(shell);
    addDialogNavigation(shell);
    shell.addEventListener("click", async (event) => {
      const button = event.target.closest("button");
      if (!button) { if (event.target === shell) closeModal(); return; }
      if (button.dataset.action === "close") closeModal();
      if (button.dataset.action === "save-sources") {
        const next = sources.map((source, index) => ({ ...source, count: Math.max(1, Math.min(12, Number(shell.querySelector(`[data-count="${index}"]`)?.value) || 3)) }));
        const name = shell.querySelector("#nebula-source-name")?.value.trim();
        const url = shell.querySelector("#nebula-source-url")?.value.trim();
        if (name && /^https?:\/\//i.test(url)) next.push({ name, url, count: 3, fixed: false });
        state.settings = await window.nebula.setSettings({ informationSources: next });
        closeModal(); toast("资讯来源设置已保存");
      }
    });
  }

  function renderAppearanceSettings() {
    closeModal();
    const shell = document.createElement("div");
    shell.id = "nebula-local-settings";
    shell.className = "settings-shell";
    const themes = [{id:"ice",name:"冰川呼吸",color:"#79bfe8"},{id:"sky",name:"晴空蓝",color:"#2b70de"},{id:"goth",name:"Soft Goth",color:"#7180b7"},{id:"y2k",name:"Electronic 2K",color:"#7e9cff"}];
    shell.innerHTML = `<aside class="settings-panel" role="dialog" aria-modal="true"><div class="settings-head"><div><span class="kicker">APPEARANCE / SKINS</span><h2>外观与皮肤</h2><p>主题会统一改变文字、按钮、图表、深色块、卡片与渐变。</p></div><button data-action="close">×</button></div><div class="route-preview"><span>主题商城 · 一键试用</span><div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">${themes.map(theme => `<button data-theme-preset="${theme.color}" style="border:1px solid var(--line);border-radius:12px;padding:12px;background:linear-gradient(135deg,${theme.color},color-mix(in srgb,${theme.color} 18%,white));color:white;text-align:left;cursor:pointer"><b>${theme.name}</b><small style="display:block;margin-top:5px">${theme.color}</small></button>`).join("")}</div></div><div class="route-preview"><span>自定义主题色</span><input id="nebula-theme" type="color" value="${escapeHtml(state.settings?.theme || "#2b70de")}" style="width:100%;height:46px;border:0;background:transparent"></div><div class="route-preview"><span>卡片透明度</span><input id="nebula-opacity" type="range" min="0.35" max="1" step="0.01" value="${Number(state.settings?.opacity ?? .72)}" style="width:100%"></div><div class="source-setting" style="grid-template-columns:38px 1fr auto 38px"><span class="source-icon">IMG</span><span><b>背景图片</b><small>${state.settings?.wallpaper ? escapeHtml(shortPath(state.settings.wallpaper)) : "未选择"}</small></span><button data-action="wallpaper" style="border:0;background:transparent;cursor:pointer;color:var(--blue)">选择</button><button data-action="wallpaper-clear" aria-label="清除背景" title="清除背景" style="width:34px;height:28px;border:1px solid var(--line);border-radius:999px;background:${state.settings?.wallpaper ? "var(--blue)" : "#b8cadd"};color:white;cursor:pointer">${state.settings?.wallpaper ? "✓" : "—"}</button></div><button class="primary-action" data-action="save-appearance"><span>应用到当前模板</span><span>→</span></button><p class="settings-note">后续主题皮肤包会进入这里；皮肤只改变视觉，不接触数据连接和 Obsidian。</p></aside>`;
    document.body.appendChild(shell);
    addDialogNavigation(shell);
    const diyPanel = document.createElement("div");
    diyPanel.className = "route-preview";
    diyPanel.innerHTML = `<span>DIY 工作台</span><small style="display:block;margin:5px 0 9px;color:#6f8298">在这里调整卡片布局，或一键切换整套工作场景。</small><div style="display:grid;grid-template-columns:1fr 1fr;gap:8px"><button data-action="diy-layout" style="border:1px solid var(--line);border-radius:10px;background:rgba(255,255,255,.72);padding:10px;color:#234b70;cursor:pointer;font-size:10px">布局 DIY</button><button data-action="diy-scene" style="border:1px solid var(--line);border-radius:10px;background:rgba(255,255,255,.72);padding:10px;color:#234b70;cursor:pointer;font-size:10px">场景 DIY</button></div>`;
    shell.querySelector(".settings-head")?.insertAdjacentElement("afterend", diyPanel);
    shell.addEventListener("input", () => applyAppearance({ ...state.settings, theme: shell.querySelector("#nebula-theme")?.value, opacity: shell.querySelector("#nebula-opacity")?.value }));
    shell.addEventListener("click", async (event) => {
      const button = event.target.closest("button");
      if (!button) { if (event.target === shell) closeModal(); return; }
      if (button.dataset.action === "close") { applyAppearance(state.settings); closeModal(); }
      if (button.dataset.action === "diy-layout" || button.dataset.action === "diy-scene") {
        closeModal();
        window.__nebulaOpenDiy?.(button.dataset.action === "diy-scene" ? "scene" : "layout");
      }
      if (button.dataset.action === "wallpaper") {
        const wallpaper = await window.nebula.chooseWallpaper();
        if (wallpaper) {
          state.settings = await window.nebula.setSettings({ wallpaper });
          applyAppearance(state.settings);
          renderAppearanceSettings();
        }
      }
      if (button.dataset.action === "wallpaper-clear") {
        state.settings = await window.nebula.setSettings({ wallpaper: "" });
        applyAppearance(state.settings); renderAppearanceSettings(); toast("背景图片已清除");
      }
      if (button.dataset.themePreset) {
        shell.querySelector("#nebula-theme").value = button.dataset.themePreset;
        applyAppearance({ ...state.settings, theme: button.dataset.themePreset, opacity: shell.querySelector("#nebula-opacity")?.value });
      }
      if (button.dataset.action === "save-appearance") {
        state.settings = await window.nebula.setSettings({ theme: shell.querySelector("#nebula-theme")?.value, opacity: Number(shell.querySelector("#nebula-opacity")?.value), wallpaper: state.settings?.wallpaper || "" });
        applyAppearance(state.settings); closeModal(); toast("外观设置已应用");
      }
    });
  }

  window.__nebulaDesktopQA = {
    openSettings: renderSettings,
    openAppearance: renderAppearanceSettings,
    openReview: renderReview,
    snapshot: () => ({
      vaultPath: state.settings?.vaultPath || "",
      files: state.vault?.files || 0,
      reviewCount: state.review.length,
    }),
  };

  function renderReview() {
    closeModal();
    const shell = document.createElement("div");
    shell.id = "nebula-local-settings";
    shell.className = "settings-shell";
    const rows = state.review.length ? state.review.map((item, index) => `
      <label class="source-setting" style="grid-template-columns:26px 1fr auto">
        <input type="checkbox" data-review-index="${index}" style="accent-color:#2d70c8">
        <span><b>${escapeHtml(item.title)}</b><small>${escapeHtml(item.source || "外部来源")}</small></span><em>待审核</em>
      </label>`).join("") : '<div style="padding:34px 2px;color:#6f8298;font-size:12px">审核收件箱为空。未实现的连接器不会生成虚假内容。</div>';
    shell.innerHTML = `<aside class="settings-panel" role="dialog" aria-modal="true"><div class="settings-head"><div><span class="kicker">MANUAL REVIEW</span><h2>审核收件箱</h2><p>只有你勾选的内容才会写入 Obsidian。</p></div><button data-action="close">×</button></div><div class="source-settings">${rows}</div><button class="primary-action" data-action="sync"><span>写入已勾选内容</span><span>→</span></button><p class="settings-note">写入位置：00 Inbox/Nebula Sync</p></aside>`;
    document.body.appendChild(shell);
    addDialogNavigation(shell);
    shell.addEventListener("click", async (event) => {
      const button = event.target.closest("button");
      if (!button) { if (event.target === shell) closeModal(); return; }
      if (button.dataset.action === "close") closeModal();
      if (button.dataset.action === "sync") {
        if (!state.settings?.vaultPath) { toast("请先连接 Obsidian Vault"); return; }
        const selected = [...shell.querySelectorAll("input[data-review-index]:checked")].map((input) => state.review[Number(input.dataset.reviewIndex)]);
        if (!selected.length) { toast("请先勾选要写入的内容"); return; }
        const result = await window.nebula.syncSelected({ vaultPath: state.settings.vaultPath, items: selected });
        state.review = state.review.filter((item) => !selected.includes(item));
        await window.nebula.replaceReviewItems(state.review);
        closeModal();
        toast(`已写入 ${result.count} 条内容：${result.file}`);
      }
    });
  }

  async function applyWidgetMode() {
    if (!widgetId) return;
    const selectors = {
      capture: ".capture-card", calendar: ".calendar-card",
      tasks: ".tasks-card", vault: ".vault-card", focus: ".pomodoro-card",
      research: ".papers-card", pulse: ".pulse-card", briefing: ".briefing-card",
      market: ".market-card", progress: ".progress-card", podcast: ".podcast-card",
    };
    const card = document.querySelector(selectors[widgetId]);
    if (!card) return;
    const cardSelector = selectors[widgetId];
    const widgetState = await window.nebula.getWidgetState(widgetId);
    const root = document.querySelector("#root");
    document.body.classList.add("nebula-widget-mode", `nebula-widget-${widgetId}`);
    root?.classList.add("nebula-widget-root");
    // CSS-only hiding was vulnerable to later card-specific styles (notably
    // the pet lawn), so enforce the exact chosen card before styling it.
    root?.querySelectorAll(".dashboard > .card").forEach((item) => {
      const selected = item === card;
      item.hidden = !selected;
      item.style.setProperty("display", selected ? "block" : "none", "important");
    });
    const style = document.createElement("style");
    style.textContent = `
      html,body,#root{width:100%;height:100%;overflow:hidden;background:transparent!important}
      body:before{display:none!important}#root>main{width:100%!important;height:100%!important;max-width:none!important;margin:0!important;padding:0!important;overflow:hidden!important}
      #root>main>:not(.dashboard){display:none!important}#root .dashboard{display:block!important;width:100%!important;height:100%!important;margin:0!important;position:static!important}
      #root .dashboard>.card{display:none!important}#root .dashboard>${cardSelector}{display:block!important;width:calc(100% - 12px)!important;height:calc(100% - 40px)!important;min-height:0!important;margin:34px 6px 6px!important;grid-column:auto!important;overflow:auto;box-shadow:0 16px 45px rgba(28,77,126,.16)}
      .nebula-widget-bar{position:fixed;z-index:100;left:8px;right:8px;top:5px;height:27px;display:flex;align-items:center;justify-content:space-between;padding:0 7px 0 10px;border:1px solid rgba(255,255,255,.7);border-radius:10px;background:rgba(224,241,255,.68);backdrop-filter:blur(16px);-webkit-app-region:drag;color:#476b91;font-size:9px;letter-spacing:.5px}
      .nebula-widget-actions{display:flex;gap:4px;-webkit-app-region:no-drag}.nebula-widget-actions button{width:22px;height:20px;border:0;border-radius:7px;background:rgba(255,255,255,.72);cursor:pointer;color:#284e76;font-size:10px}
      button,a,input{ -webkit-app-region:no-drag }
    `;
    document.head.appendChild(style);
    const bar = document.createElement("div");
    bar.className = "nebula-widget-bar";
    bar.innerHTML = `<span>NEBULA · ${escapeHtml(card.querySelector("h2")?.textContent || widgetId)}</span><span class="nebula-widget-actions"><button data-widget-action="pin" title="${widgetState.bounds?.floatingPinned ? "取消桌面悬浮" : "固定至桌面悬浮"}">${widgetState.bounds?.floatingPinned ? "📌" : "⌖"}</button><button data-widget-action="desktop" title="${widgetState.bounds?.desktopPinned ? "移出壁纸层" : "嵌入壁纸层（高级）"}">${widgetState.bounds?.desktopPinned ? "▣" : "▢"}</button><button data-widget-action="lock" title="锁定/解锁；解锁后可连续拖动缩放">${widgetState.locked ? "🔒" : "◇"}</button><button data-widget-action="close" title="关闭">×</button></span>`;
    document.body.append(bar);
    bar.addEventListener("click", async (event) => {
      const button = event.target.closest("button[data-widget-action]");
      if (!button) return;
      const result = await window.nebula.widgetAction({ id: widgetId, action: button.dataset.widgetAction });
      if (button.dataset.widgetAction === "lock" && result) button.textContent = result.locked ? "🔒" : "◇";
      if (button.dataset.widgetAction === "pin" && result) {
        button.textContent = result.floatingPinned ? "📌" : "⌖";
        button.title = result.floatingPinned ? "取消桌面悬浮" : "固定至桌面悬浮";
      }
      if (button.dataset.widgetAction === "desktop" && result) {
        button.textContent = result.desktopPinned ? "▣" : "▢";
        button.title = result.desktopPinned ? "移出壁纸层" : "嵌入壁纸层（高级）";
      }
    });
    document.documentElement.classList.add("nebula-widget-ready");
  }

  document.addEventListener("click", (event) => {
    const connect = event.target.closest(".connect");
    if (connect) {
      event.preventDefault(); event.stopImmediatePropagation();
      renderSettings();
      return;
    }
    const sync = event.target.closest(".sync-dock");
    if (sync) {
      event.preventDefault(); event.stopImmediatePropagation();
      renderReview();
      return;
    }
    const anchor = event.target.closest("a[href]");
    if (!anchor) return;
    const href = anchor.href;
    if (/^https?:/i.test(href)) {
      event.preventDefault();
      window.nebula.openMiniWeb(href);
    } else if (/^(obsidian|zotero):/i.test(href)) {
      event.preventDefault();
      window.nebula.openExternal(href);
    }
  }, true);

  function installWindowChrome() {
    if (location.protocol === "http:" || location.protocol === "https:" || widgetId || document.querySelector(".nebula-window-controls")) return;
    const style = document.createElement("style");
    style.textContent = `
      nav{-webkit-app-region:drag;padding-right:98px}
      nav a,nav button,.nebula-window-controls{-webkit-app-region:no-drag}
      .nebula-window-controls{position:fixed;z-index:40;right:12px;top:13px;display:flex;gap:5px}
      .nebula-window-controls button{width:27px;height:25px;border:1px solid rgba(43,112,222,.16);border-radius:8px;background:rgba(255,255,255,.66);color:#325c87;cursor:pointer;font-size:11px;backdrop-filter:blur(12px)}
      .nebula-window-controls button:hover{background:#fff}.nebula-window-controls button:last-child:hover{background:#d95757;color:#fff}
    `;
    document.head.appendChild(style);
    const controls = document.createElement("div");
    controls.className = "nebula-window-controls";
    controls.innerHTML = '<button data-window="min" title="最小化">—</button><button data-window="max" title="最大化/还原">□</button><button data-window="close" title="关闭">×</button>';
    document.body.appendChild(controls);
    controls.addEventListener("click", async (event) => {
      const button = event.target.closest("button[data-window]");
      if (!button) return;
      if (button.dataset.window === "min") window.nebula.minimize();
      if (button.dataset.window === "max") button.textContent = await window.nebula.maximize() ? "❐" : "□";
      if (button.dataset.window === "close") window.nebula.close();
    });
  }

  (async () => {
    installWindowChrome();
    state.settings = await window.nebula.getSettings();
    try { state.autoLaunch = await window.nebula.getAutoLaunch?.() || state.autoLaunch; }
    catch { state.autoLaunch = { supported: false, enabled: false }; }
    state.devContext = state.settings?.devContext || "both";
    if (state.settings?.codexPath) {
      try { state.codex = await window.nebula.scanCodexTasks(state.settings.codexPath); }
      catch { state.codex = { tasks: [] }; }
    }
    state.embedUrl = state.settings?.embedUrl || await window.nebula.getEmbedUrl?.() || "";
    const connectLabel = document.querySelector(".connect");
    if (connectLabel) connectLabel.textContent = "连接中心";
    applyAppearance(state.settings);
    // Navigation controls should be available immediately; content connectors
    // may still be loading in the background for several seconds.
    state.review = await window.nebula.listReviewItems();
    if (state.settings.vaultPath) {
      try { renderVault(await window.nebula.scanVault(state.settings.vaultPath)); }
      catch { renderDisconnected(); }
    } else renderDisconnected();
    // renderVault deliberately resets disconnected placeholders first. Imported
    // website summaries must be applied afterwards so a successful Toutiao
    // capture is never overwritten by that reset.
    renderImportedBriefing();
    installDevFeedControls();
    await renderPersonalResearchRadar();
    await installSearchAndTaskSources();
    installReadingAndEnglishCards();
    installPodcastUrl();
    installPetLawn();
    installQuickCapture();
    await installCalendarAndHabits();
    // Add the layout controls only after every optional card exists; otherwise
    // late-added cards (calendar, capture, reading and English) cannot be
    // removed or reordered.
    installFreeLayout();
    await installRealMarket();
    installDesktopPinMenus();
    await applyWidgetMode();
    const sync = document.querySelector(".sync-dock");
    if (sync) {
      const label = sync.querySelector("b");
      if (label) label.textContent = "审核并同步到 Obsidian";
      const badge = sync.querySelector("em");
      if (badge) badge.textContent = String(state.review.length);
      sync.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopImmediatePropagation();
        renderReview();
      }, true);
    }
  })();

  window.nebula.onConnectorChanged(async () => {
    await refreshConnectorBadges(document);
    const settingsShell = document.querySelector("#nebula-local-settings");
    if (settingsShell) await refreshConnectorBadges(settingsShell);
  });

  // Connector refreshes are data updates, not dashboard-configuration
  // changes.  Keep the in-memory snapshot current without reloading the
  // whole surface (which would otherwise restart automatic card fetches).
  window.nebula.onConnectorDataChanged?.(({ id, record } = {}) => {
    if (!id || !record) return;
    const connectorStore = {
      version: 1,
      ...(state.settings?.connectorStore || {}),
      records: { ...(state.settings?.connectorStore?.records || {}), [id]: record },
    };
    state.settings = { ...(state.settings || {}), connectorStore };
    if (id === "research:radar") {
      state.radar = record.data || state.radar || null;
      renderRadarPapers(state.radar?.papers || [], state.radar?.profile || null);
      renderRadarNews(state.radar?.news || []);
    renderImportedBriefing();
      if (document.querySelector(".pulse-card .nebula-dev-controls")) renderDevFeed().catch(() => {});
    }
  });

  window.nebula.onReviewChanged?.(({ items } = {}) => {
    if (!Array.isArray(items)) return;
    state.review = items;
    const dock = document.querySelector(".sync-dock");
    if (dock) {
      const badge = dock.querySelector("b, strong, em, .count");
      if (badge) badge.textContent = String(items.length);
    }
  });

  // Connector-store commits must never reload the whole page, otherwise the
  // renderer fetches again and a sync loop prevents chart capture/rendering.
  window.nebula.onSettingsChanged?.((nextSettings) => {
    const connectorOnly = JSON.stringify(nextSettings?.connectorStore || {}) !== JSON.stringify(state.settings?.connectorStore || {})
      && Object.keys(nextSettings || {}).every((key) => key === "connectorStore" || key in (state.settings || {}));
    if (nextSettings) state.settings = nextSettings;
    if (connectorOnly || document.querySelector(".dashboard.nebula-editing")) return;
    applyAppearance(state.settings);
  });

  window.nebula.onVaultChanged?.(async ({ vaultPath }) => {
    if (!vaultPath || vaultPath !== state.settings?.vaultPath) return;
    try { renderVault(await window.nebula.scanVault(vaultPath)); }
    catch { /* retain last valid scan */ }
  });

  // Keep a long-running desktop board on the current day without requiring a
  // restart at midnight. The button reuses the selected local sources/count.
  setInterval(() => {
    if (document.hidden || !state.todayPlan) return;
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    if (state.todayPlan.date !== today) document.querySelector(".nebula-task-generate")?.click();
  }, 60000);

  // Vault files are edited outside Nebula too (usually in Obsidian), so each
  // surface re-scans the local folder at a modest interval.  This never writes
  // to the Vault and simply keeps task/count widgets consistent.
  setInterval(async () => {
    if (!state.settings?.vaultPath || document.hidden) return;
    try { renderVault(await window.nebula.scanVault(state.settings.vaultPath)); }
    catch { /* retain the last known local view */ }
  }, 45000);
})();
