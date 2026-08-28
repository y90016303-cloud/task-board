"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { supabaseAuth } from "./supabase-client";

const DEFAULT_FOCUS_MINUTES = 25;
const MIN_FOCUS_MINUTES = 1;
const MAX_FOCUS_MINUTES = 180;
const FOCUS_STORAGE_KEY = "nebula-focus-minutes";
const focusPresets = [15, 25, 45, 60];

function normalizeFocusMinutes(value: number | string) {
  return Math.min(MAX_FOCUS_MINUTES, Math.max(MIN_FOCUS_MINUTES, Math.round(Number(value) || MIN_FOCUS_MINUTES)));
}

const tasks = [
  { title: "整理 MedSAM 实验记录", tag: "Research", time: "09:30", done: true },
  { title: "补全多模态配准文献笔记", tag: "Paper", time: "11:00", done: false },
  { title: "复现实验：弱监督分割", tag: "Code", time: "14:30", done: false },
  { title: "更新知识库索引与 MOC", tag: "Obsidian", time: "20:00", done: false },
];

const papers = [
  { type: "CV × 医学", title: "Segment Anything in Medical Images", meta: "Nature Communications · 2024", href: "https://arxiv.org/search/?query=medical+segment+anything&searchtype=all" },
  { type: "方法启发", title: "Parameter-efficient adaptation for vision", meta: "与你的“小样本泛化”难点相关", href: "https://arxiv.org/search/?query=parameter+efficient+vision&searchtype=all" },
];

const hot = [
  { source: "GH", title: "open-mmlab / mmsegmentation", info: "语义分割工具箱", href: "https://github.com/open-mmlab/mmsegmentation" },
  { source: "HF", title: "Medical image segmentation", info: "Models · trending", href: "https://huggingface.co/models?pipeline_tag=image-segmentation&sort=trending" },
  { source: "GH", title: "Trending · Python", info: "今日开发者热点", href: "https://github.com/trending/python?since=daily" },
];

function Progress({ value }: { value: number }) {
  return <div className="track"><span style={{ width: `${value}%` }} /></div>;
}

function SetupFlow({ complete }: { complete: () => void }) {
  const [screen, setScreen] = useState<"splash" | "tour" | "sign-in">("splash");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  useEffect(() => { const id = window.setTimeout(() => setScreen("tour"), 900); return () => window.clearTimeout(id); }, []);
  const requestLink = async () => {
    try { await supabaseAuth.magicLink(email); setMessage("登录链接已发送，请在邮箱中继续。"); }
    catch (error) { setMessage(error instanceof Error ? error.message : "暂时无法发送登录链接。"); }
  };
  return <div className={`setup-flow setup-flow--${screen}`}>
    {screen === "splash" ? <div className="setup-splash"><span>N</span><b>Nebula Note</b></div> : null}
    {screen === "tour" ? <section className="setup-card" aria-label="开始使用 Nebula Note">
      <button className="setup-skip" onClick={complete}>稍后设置</button>
      <div className="setup-symbol">N</div>
      <h1>把今天整理成一条<br/>清晰路径。</h1>
      <p>先连接一个知识库，再从最重要的一件事开始。</p>
      <div className="setup-steps"><div><i>01</i><span><b>连接 Obsidian</b><small>在你授权后，读取本地 Vault</small></span></div><div><i>02</i><span><b>开始今天的任务</b><small>任务、专注和研究线索回到一处</small></span></div></div>
      <button className="setup-primary" onClick={() => setScreen("sign-in")}>开始使用 <span>→</span></button>
    </section> : null}
    {screen === "sign-in" ? <section className="setup-card setup-login" aria-label="登录 Nebula Note">
      <button className="setup-back" onClick={() => setScreen("tour")}>← 返回</button><div className="setup-symbol">N</div>
      <h1>保存你的工作台。</h1><p>登录后，偏好和数据会通过 Supabase 安全同步。</p>
      <label>邮箱<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" /></label>
      <button className="setup-primary" disabled={!email} onClick={requestLink}>发送 Magic Link <span>→</span></button>
      <button className="setup-github" onClick={() => supabaseAuth.githubSignIn().catch((error) => setMessage(error.message))}>使用 GitHub 继续</button>
      {message ? <small className="setup-message" role="status">{message}</small> : null}
      <button className="setup-local" onClick={complete}>暂不登录，本机使用</button>
    </section> : null}
  </div>;
}

export default function Home() {
  const [showSetup, setShowSetup] = useState(false);
  const [checked, setChecked] = useState(tasks.map((t) => t.done));
  const [now, setNow] = useState(new Date());
  const [seconds, setSeconds] = useState(DEFAULT_FOCUS_MINUTES * 60);
  const [focusMinutes, setFocusMinutes] = useState(DEFAULT_FOCUS_MINUTES);
  const [focusDraft, setFocusDraft] = useState(String(DEFAULT_FOCUS_MINUTES));
  const [focusSettingsOpen, setFocusSettingsOpen] = useState(false);
  const [running, setRunning] = useState(false);
  const [focusTab, setFocusTab] = useState<"all" | "mine">("mine");
  const [hubTab, setHubTab] = useState<"collect" | "learn" | "life">("collect");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [exportReady, setExportReady] = useState(false);
  const [inboxCount, setInboxCount] = useState(7);
  const [sources, setSources] = useState({ obsidian: true, hermes: true, github: true, mobile: false });
  const [petLine, setPetLine] = useState("先完成最小的一步，我们就已经在前进啦。");

  useEffect(() => {
    setShowSetup(window.localStorage.getItem("nebula-setup-finished") !== "true");
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const completeSetup = () => { window.localStorage.setItem("nebula-setup-finished", "true"); setShowSetup(false); };

  useEffect(() => {
    const saved = window.localStorage.getItem("nebula-sources");
    if (saved) setSources(JSON.parse(saved));
    const savedMinutes = Number(window.localStorage.getItem(FOCUS_STORAGE_KEY));
    if (Number.isFinite(savedMinutes) && savedMinutes >= MIN_FOCUS_MINUTES && savedMinutes <= MAX_FOCUS_MINUTES) {
      setFocusMinutes(savedMinutes);
      setFocusDraft(String(savedMinutes));
      setSeconds(savedMinutes * 60);
    }

    const syncFocusMinutes = (event: StorageEvent) => {
      if (event.key !== FOCUS_STORAGE_KEY || event.newValue === null) return;
      const next = Number(event.newValue);
      if (!Number.isFinite(next) || next < MIN_FOCUS_MINUTES || next > MAX_FOCUS_MINUTES) return;
      setRunning(false);
      setFocusMinutes(next);
      setFocusDraft(String(next));
      setSeconds(next * 60);
    };
    window.addEventListener("storage", syncFocusMinutes);
    return () => window.removeEventListener("storage", syncFocusMinutes);
  }, []);

  const applyFocusMinutes = (value: number | string) => {
    const next = normalizeFocusMinutes(value);
    setRunning(false);
    setFocusMinutes(next);
    setFocusDraft(String(next));
    setSeconds(next * 60);
    setFocusSettingsOpen(false);
    window.localStorage.setItem(FOCUS_STORAGE_KEY, String(next));
  };

  const toggleSource = (key: keyof typeof sources) => {
    setSources((current) => {
      const next = { ...current, [key]: !current[key] };
      window.localStorage.setItem("nebula-sources", JSON.stringify(next));
      return next;
    });
  };

  const launchDesktopPet = () => {
    const desktop = (window as Window & { nebula?: { openPet?: () => Promise<unknown> } }).nebula;
    if (!desktop?.openPet) {
      setPetLine("桌宠需要在 Nebula Windows 桌面版中启动。");
      return;
    }
    void desktop.openPet()
      .then(() => setPetLine("Lumpa 已来到桌面：可以拖动、聊天和喂食。"))
      .catch(() => setPetLine("桌宠启动失败，请稍后重试。"));
  };

  const exportToObsidian = () => {
    const completed = checked.filter(Boolean).length;
    const today = new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()).replace(/\//g, "-");
    const markdown = [
      "---", `created: ${new Date().toISOString()}`, "tags:", "  - nebula-note", "  - inbox", "---", "",
      "# Nebula 今日整理", "", `> 从 Nebula Note 网页版导出 · ${today}`, "", "## 今日任务",
      ...tasks.map((task, index) => `- [${checked[index] ? "x" : " "}] ${task.title} #${task.tag.toLowerCase()} ⏰ ${task.time}`),
      "", `完成进度：${completed}/${tasks.length}`, "", "## 研究线索",
      ...papers.map((paper) => `- [${paper.title}](${paper.href}) — ${paper.meta}`),
      "", "## 下一步", "- [ ] 优先验证小样本泛化假设", "",
    ].join("\n");
    const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `Nebula Inbox ${today}.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setInboxCount(0);
    setExportReady(true);
    setPetLine("已生成 Obsidian 笔记：把下载的 Markdown 放入 Vault 即可。✦");
  };

  const runSync = () => {
    setSyncing(true);
    window.setTimeout(() => { setSyncing(false); exportToObsidian(); }, 450);
  };

  useEffect(() => {
    if (seconds <= 0) { setRunning(false); return; }
    if (!running) return;
    const id = setInterval(() => setSeconds((s) => s - 1), 1000);
    return () => clearInterval(id);
  }, [running, seconds]);

  const dateLabel = useMemo(() => new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric", weekday: "long" }).format(now), [now]);
  const clock = now.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
  const mins = String(Math.floor(seconds / 60)).padStart(2, "0");
  const secs = String(seconds % 60).padStart(2, "0");
  const focusProgress = Math.max(0, Math.min(100, seconds / (focusMinutes * 60) * 100));
  const focusRingStyle = { "--focus-progress": `${focusProgress}%` } as CSSProperties;

  return (
    <main>
      {showSetup ? <SetupFlow complete={completeSetup} /> : null}
      <style>{`
        .pet-card>.pet{order:1}.pet-card>.pet-speech{order:2}.pet-card>.pet-desktop-actions{order:3}.pet-card>.recap{order:4}.pet-card>.recommend{order:5}
        .pet-card{grid-template-columns:110px minmax(220px,1.35fr) auto minmax(150px,1fr) minmax(150px,1fr)!important}
        .pet-desktop-actions{display:flex;min-width:112px;flex-direction:column;align-items:flex-start;gap:7px;padding-left:2px}
        .pet-desktop-actions button{border:1px solid rgba(44,111,189,.22);border-radius:999px;background:linear-gradient(135deg,#347ad1,#5c9be7);box-shadow:0 8px 18px rgba(43,112,222,.18);color:#fff;padding:9px 11px;cursor:pointer;font-size:10px;font-weight:700;white-space:nowrap;transition:transform .18s ease,box-shadow .18s ease}
        .pet-desktop-actions button:hover{box-shadow:0 12px 24px rgba(43,112,222,.28);transform:translateY(-2px)}.pet-desktop-actions button span{margin-left:5px;font-size:12px}.pet-desktop-actions small{color:#7890a8;font-size:8px;white-space:nowrap}
        @media(max-width:1050px){.pet-card{grid-template-columns:90px minmax(170px,1fr) auto minmax(140px,1fr)!important}.pet-card>.recommend{display:none}.pet-desktop-actions{min-width:auto}.pet-desktop-actions button{padding:8px 9px}}
        @media(max-width:760px){.pet-card{grid-template-columns:78px minmax(0,1fr) auto!important}.pet-card>.recap{display:none}.pet-desktop-actions{align-self:center}.pet-desktop-actions small{display:none}.pet-desktop-actions button{padding:8px;font-size:9px}}
      `}</style>
      <div className="ambient a1" /><div className="ambient a2" />
      <nav>
        <a className="brand" href="#top"><span className="brandmark">N</span><span>nebula.note</span></a>
        <div className="navlinks"><a href="#today">今日</a><a href="#research">研究</a><a href="#growth">成长</a></div>
        <button className="connect" onClick={() => setSettingsOpen(true)}>Obsidian 导出 <span>↗</span></button>
      </nav>

      <header id="top">
        <div><p className="eyebrow">YOUR SECOND BRAIN, AT A GLANCE</p><h1>早上好，<i>今天也去发现一点新东西。</i></h1><p className="sub">把知识、研究与生活，安静地放在同一片蓝色里。</p></div>
        <div className="clock"><span>{dateLabel}</span><strong>{clock}</strong><small>SHANGHAI · 晴朗 26°</small></div>
      </header>

      <section className="dashboard" id="today">
        <article className="card tasks-card span-5">
          <div className="cardhead"><div><span className="kicker">OBSIDIAN · DAILY NOTE</span><h2>今日任务</h2></div><a href="obsidian://open">打开日记 ↗</a></div>
          <div className="tasklist">{tasks.map((task, i) => <button className={`task ${checked[i] ? "is-done" : ""}`} key={task.title} onClick={() => setChecked((x) => x.map((v, n) => n === i ? !v : v))}><span className="check">{checked[i] ? "✓" : ""}</span><span className="taskcopy"><b>{task.title}</b><small>{task.tag}</small></span><time>{task.time}</time></button>)}</div>
          <div className="completion"><span>{checked.filter(Boolean).length} / {tasks.length} 已完成</span><Progress value={checked.filter(Boolean).length / tasks.length * 100} /></div>
        </article>

        <article className="card vault-card span-3">
          <div className="cardhead"><div><span className="kicker">KNOWLEDGE MAP</span><h2>知识库</h2></div><span className="count">128</span></div>
          <div className="folders">
            <a href="obsidian://open"><span>◒</span><b>01 Projects</b><em>12</em></a>
            <a href="obsidian://open"><span>◇</span><b>02 Areas</b><em>26</em></a>
            <a href="obsidian://open"><span>⌁</span><b>03 Resources</b><em>74</em></a>
            <a href="obsidian://open"><span>○</span><b>04 Archive</b><em>16</em></a>
          </div>
          <a className="softlink" href="obsidian://open">进入完整目录 <span>→</span></a>
        </article>

        <article className={`card pomodoro-card span-4 ${focusSettingsOpen ? "is-configuring" : ""}`}>
          <div className="cardhead"><div><span className="kicker">DEEP FOCUS</span><h2>专注时刻</h2></div><button type="button" className="focus-settings-trigger" aria-expanded={focusSettingsOpen} aria-controls="focus-settings" onClick={() => setFocusSettingsOpen((open) => !open)}><span>自定义时长</span><b>{focusMinutes} 分钟</b></button></div>
          {focusSettingsOpen && <form id="focus-settings" className="focus-settings" role="dialog" aria-label="设置专注时长" onSubmit={(event) => { event.preventDefault(); applyFocusMinutes(focusDraft); }}>
            <span>本轮时长</span>
            <label><input type="text" inputMode="numeric" autoFocus value={focusDraft} onChange={(event) => setFocusDraft(event.target.value.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, 3))} onBlur={() => setFocusDraft(String(normalizeFocusMinutes(focusDraft)))} /><em>分钟</em></label>
            <div className="focus-presets">{focusPresets.map((value) => <button type="button" key={value} className={focusMinutes === value ? "active" : ""} onClick={() => applyFocusMinutes(value)}>{value}</button>)}</div>
            <button type="submit" className="focus-apply">应用时长</button>
          </form>}
          <div className="timer-ring" style={focusRingStyle} aria-label={`本轮专注剩余 ${mins}:${secs}`}><div><div className="timer-value"><strong>{mins}</strong><span>:</span><strong>{secs}</strong></div><small>{running ? "保持专注" : "准备开始"}</small></div></div>
          <div className="timer-actions"><button onClick={() => setRunning(!running)}>{running ? "暂停" : "开始专注"}</button><button aria-label={`重置为 ${focusMinutes} 分钟`} onClick={() => { setRunning(false); setSeconds(focusMinutes * 60); }}>↻</button></div>
        </article>

        <article className="card papers-card span-7" id="research">
          <div className="cardhead"><div><span className="kicker">RESEARCH RADAR</span><h2>为你推荐的论文</h2><p>结合当前研究：医学图像分割 · 小样本 · 多模态</p></div><a href="https://arxiv.org/search/" target="_blank" rel="noreferrer" aria-label="打开 arXiv 论文网页">打开 arXiv 网页 ↗</a></div>
          <div className="paperlist">{papers.map((p) => <a href={p.href} target="_blank" key={p.title}><span className="paper-no">0{papers.indexOf(p)+1}</span><span><em>{p.type}</em><b>{p.title}</b><small>{p.meta}</small></span><i>↗</i></a>)}</div>
        </article>

        <article className="card pulse-card span-5">
          <div className="cardhead"><div><span className="kicker">DEV PULSE</span><h2>开源热点</h2></div><div className="seg"><button className={focusTab === "mine" ? "active" : ""} onClick={() => setFocusTab("mine")}>与我相关</button><button className={focusTab === "all" ? "active" : ""} onClick={() => setFocusTab("all")}>全站</button></div></div>
          <div className="hotlist">{hot.slice(focusTab === "mine" ? 0 : 2).map((x) => <a href={x.href} target="_blank" key={x.title}><span className={`source ${x.source}`}>{x.source}</span><span><b>{x.title}</b><small>{x.info}</small></span><i>↗</i></a>)}</div>
        </article>

        <article className="card briefing-card span-4">
          <div className="cardhead"><div><span className="kicker">DAILY BRIEFING</span><h2>今日速览</h2></div><span className="live">● LIVE</span></div>
          <a className="leadnews" href="https://www.technologyreview.com/topic/artificial-intelligence/" target="_blank"><small>AI · 前沿</small><b>多模态模型正在重新定义医学影像工作流</b><span>MIT Technology Review <i>↗</i></span></a>
          <div className="newsrow"><a href="https://www.gov.cn/zhengce/" target="_blank"><small>国家重点</small><b>科技创新政策追踪</b></a><a href="https://www.reuters.com/markets/" target="_blank"><small>金融</small><b>全球市场晨间观察</b></a></div>
        </article>

        <article className="card market-card span-4">
          <div className="cardhead"><div><span className="kicker">WATCHLIST</span><h2>市场关注</h2></div><a href="https://finance.yahoo.com/" target="_blank">行情 ↗</a></div>
          <div className="stocks"><div><span><b>NVDA</b><small>121.88</small></span><strong>+2.41%</strong></div><div><span><b>MSFT</b><small>444.06</small></span><strong>+0.78%</strong></div><div><span><b>沪深300</b><small>3,832.40</small></span><strong className="down">−0.32%</strong></div></div>
          <div className="spark" aria-label="市场趋势图"><i/><i/><i/><i/><i/><i/><i/><i/><i/><i/></div>
          <small className="disclaimer">演示数据 · 接入行情 API 后实时更新</small>
        </article>

        <article className="card progress-card span-4" id="growth">
          <div className="cardhead"><div><span className="kicker">GROWTH TRACKER</span><h2>成长进度</h2></div><span className="streak">12 DAY STREAK</span></div>
          <div className="progress-item"><div><span>📖</span><b>《深度学习》<small>第 8 / 20 章</small></b><em>40%</em></div><Progress value={40}/></div>
          <div className="progress-item"><div><span>Aa</span><b>不背单词<small>今日 42 / 60 词</small></b><em>70%</em></div><Progress value={70}/></div>
          <div className="progress-item"><div><span>▷</span><b>英语视频<small>3Blue1Brown · 18 min</small></b><em>55%</em></div><Progress value={55}/></div>
        </article>

        <article className="card podcast-card span-4">
          <div className="cover"><span>小宇宙</span><b>忽左忽右</b><i>NOW<br/>PLAYING</i></div>
          <div className="podcopy"><span className="kicker">PODCAST BREAK</span><h2>技术如何塑造<br/>我们的注意力？</h2><p>剩余 38 分钟 · EP.312</p><div className="player"><button>‹</button><a href="https://www.xiaoyuzhoufm.com/" target="_blank" aria-label="打开小宇宙">▶</a><button>›</button></div></div>
        </article>

        <article className="card nexus-card span-12">
          <div className="nexus-title"><div><span className="kicker">OBSIDIAN / MARKDOWN EXPORT</span><h2>你的 Obsidian Vault</h2><p>不登录、不连接第三方账号。浏览器本地生成标准 Markdown，再放入你的 Obsidian Vault。</p></div><div className="orbit" aria-hidden="true"><span>OB</span><i>✦</i></div></div>
          <div className="nexus-tabs"><button className={hubTab === "collect" ? "active" : ""} onClick={() => setHubTab("collect")}>研究采集</button><button className={hubTab === "learn" ? "active" : ""} onClick={() => setHubTab("learn")}>学习成长</button><button className={hubTab === "life" ? "active" : ""} onClick={() => setHubTab("life")}>生活输入</button></div>
          <div className="app-grid">{(hubTab === "collect" ? [
            ["GitHub", "代码与趋势", "WEB", "https://github.com/trending"], ["Hugging Face", "模型与论文", "WEB", "https://huggingface.co/"], ["arXiv", "研究雷达", "AUTO", "https://arxiv.org/"], ["Hermes", "定时抓取 / 摘要", "AGENT", "https://github.com/NousResearch/hermes-agent"]
          ] : hubTab === "learn" ? [
            ["不背单词", "今日词汇进度", "APP", "https://www.bbdc.cn/"], ["Zotero", "论文阅读队列", "DESKTOP", "zotero://select/library/items"], ["YouTube", "英语视频输入", "WEB", "https://www.youtube.com/"], ["Obsidian", "知识沉淀", "CORE", "obsidian://open"]
          ] : [
            ["小宇宙", "播客稍后听", "APP", "https://www.xiaoyuzhoufm.com/"], ["微信", "移动端灵感入口", "MOBILE", "https://weixin.qq.com/"], ["日历", "节奏与截止日期", "SYNC", "https://calendar.google.com/"], ["Hermes Gateway", "跨平台投递", "AGENT", "https://hermes-agent.nousresearch.com/docs/user-guide/messaging"]
          ]).map(([name, desc, mode, href]) => <a href={href} target={href.startsWith("http") ? "_blank" : undefined} key={name}><span className="app-glyph">{name.slice(0, 2).toUpperCase()}</span><span><b>{name}</b><small>{desc}</small></span><em>{mode}</em><i>↗</i></a>)}</div>
          <div className="flowline"><span>INPUT</span><b>网页 / App / 消息</b><i>→</i><span>AGENT</span><b>Hermes 抓取 · 去重 · 摘要</b><i>→</i><span>CORE</span><b>Obsidian Inbox / Daily</b></div>
        </article>

        <article className="card pet-card span-12">
          <div className="pet-desktop-actions"><button type="button" onClick={launchDesktopPet}>唤起 Lumpa 桌宠 <span>↗</span></button><small>悬浮、拖拽、互动</small></div>
          <div className="pet" onClick={() => setPetLine("叮！你的下一步：先打开实验笔记，写下一个假设。")} role="button" tabIndex={0} aria-label="和桌宠互动"><div className="ears"><i/><i/></div><div className="face"><i/><i/><span>ᴗ</span></div><div className="body">✦</div></div>
          <div className="pet-speech"><span>你的知识搭档 · LUMI</span><h2>“{petLine}”</h2><p>点击 Lumi 获取一条今日行动提示</p></div>
          <div className="recap"><span className="kicker">YESTERDAY</span><b>完成 5 项任务 · 专注 2h 15m</b><small>医学分割实验已跑完，记得补充失败样本分析。</small></div>
          <div className="recommend"><span className="kicker">TODAY’S NEXT MOVE</span><b>优先验证小样本泛化假设</b><a href="obsidian://open">开始今日笔记 →</a></div>
        </article>
      </section>
      <button className="sync-dock" onClick={runSync} disabled={syncing} aria-label="下载可导入 Obsidian 的 Markdown 笔记"><span className={syncing ? "spin" : ""}>↻</span><b>{syncing ? "正在生成笔记…" : "一键导入 Obsidian"}</b>{inboxCount > 0 && <em>{inboxCount}</em>}</button>
      {exportReady && <div className="export-toast" role="status"><b>已下载 Obsidian 笔记</b><span>把 <code>Nebula Inbox … .md</code> 放进 Vault（或拖入 Obsidian）即可导入。</span><button onClick={() => setExportReady(false)} aria-label="关闭提示">×</button></div>}
      {settingsOpen && <div className="settings-shell" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && setSettingsOpen(false)}>
        <aside className="settings-panel" role="dialog" aria-modal="true" aria-label="连接中心">
          <div className="settings-head"><div><span className="kicker">SYSTEM / CONNECTIONS</span><h2>连接中心</h2><p>选择需要进入 Obsidian 工作流的数据源。</p></div><button onClick={() => setSettingsOpen(false)} aria-label="关闭">×</button></div>
          <div className="system-status"><span><i />HERMES GATEWAY</span><b>ONLINE</b><small>上次同步 · 2 分钟前</small></div>
          <div className="source-settings">
            {([
              ["obsidian", "Obsidian Vault", "核心知识库 · 本地协议跳转", "CORE"],
              ["hermes", "Hermes Agent", "定时任务 · 摘要 · 跨平台投递", "AGENT"],
              ["github", "Research Feeds", "GitHub · Hugging Face · arXiv", "WEB"],
              ["mobile", "Mobile Inbox", "微信 / Telegram 分享入口", "MOBILE"],
            ] as const).map(([key, title, detail, tag]) => <button className="source-setting" onClick={() => toggleSource(key)} key={key}><span className="source-icon">{title.slice(0,2)}</span><span><b>{title}</b><small>{detail}</small></span><em>{tag}</em><i className={sources[key] ? "on" : ""}><u /></i></button>)}
          </div>
          <div className="route-preview"><span>自动归档规则</span><code>Hermes / capture → 00 Inbox<br/>Hermes / paper → 03 Resources/Papers<br/>Hermes / daily → Daily Notes</code></div>
          <button className="primary-action" onClick={() => { setSettingsOpen(false); runSync(); }}>保存并立即同步 <span>→</span></button>
          <p className="settings-note">这里只保存设备偏好；密钥会由 Hermes 或 Obsidian 本地环境管理。</p>
        </aside>
      </div>}
      <footer><span>NEBULA NOTE · YOUR QUIET KNOWLEDGE SPACE</span><span>数据接入：Obsidian · GitHub · Hugging Face · 小宇宙</span></footer>
    </main>
  );
}
