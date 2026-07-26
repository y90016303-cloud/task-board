"use client";

import { useEffect, useMemo, useState } from "react";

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

export default function Home() {
  const [checked, setChecked] = useState(tasks.map((t) => t.done));
  const [now, setNow] = useState(new Date());
  const [seconds, setSeconds] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [focusTab, setFocusTab] = useState<"all" | "mine">("mine");
  const [hubTab, setHubTab] = useState<"collect" | "learn" | "life">("collect");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [inboxCount, setInboxCount] = useState(7);
  const [sources, setSources] = useState({ obsidian: true, hermes: true, github: true, mobile: false });
  const [petLine, setPetLine] = useState("先完成最小的一步，我们就已经在前进啦。");

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const saved = window.localStorage.getItem("nebula-sources");
    if (saved) setSources(JSON.parse(saved));
  }, []);

  const toggleSource = (key: keyof typeof sources) => {
    setSources((current) => {
      const next = { ...current, [key]: !current[key] };
      window.localStorage.setItem("nebula-sources", JSON.stringify(next));
      return next;
    });
  };

  const runSync = () => {
    setSyncing(true);
    window.setTimeout(() => { setSyncing(false); setInboxCount(0); setPetLine("同步完成：7 条新输入已经整理到 Obsidian Inbox。✦"); }, 1100);
  };

  useEffect(() => {
    if (!running || seconds <= 0) return;
    const id = setInterval(() => setSeconds((s) => s - 1), 1000);
    return () => clearInterval(id);
  }, [running, seconds]);

  const dateLabel = useMemo(() => new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric", weekday: "long" }).format(now), [now]);
  const clock = now.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
  const mins = String(Math.floor(seconds / 60)).padStart(2, "0");
  const secs = String(seconds % 60).padStart(2, "0");

  return (
    <main>
      <div className="ambient a1" /><div className="ambient a2" />
      <nav>
        <a className="brand" href="#top"><span className="brandmark">N</span><span>nebula.note</span></a>
        <div className="navlinks"><a href="#today">今日</a><a href="#research">研究</a><a href="#growth">成长</a></div>
        <button className="connect" onClick={() => setSettingsOpen(true)}>连接中心 <span>↗</span></button>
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

        <article className="card pomodoro-card span-4">
          <div className="cardhead"><div><span className="kicker">DEEP FOCUS</span><h2>专注时刻</h2></div><button className="dots" aria-label="更多">•••</button></div>
          <div className="timer-ring"><div><strong>{mins}</strong><span>:</span><strong>{secs}</strong><small>{running ? "保持专注" : "准备开始"}</small></div></div>
          <div className="timer-actions"><button onClick={() => setRunning(!running)}>{running ? "暂停" : "开始专注"}</button><button aria-label="重置计时器" onClick={() => { setRunning(false); setSeconds(25 * 60); }}>↻</button></div>
        </article>

        <article className="card papers-card span-7" id="research">
          <div className="cardhead"><div><span className="kicker">RESEARCH RADAR</span><h2>为你推荐的论文</h2><p>结合当前研究：医学图像分割 · 小样本 · 多模态</p></div><a href="https://arxiv.org" target="_blank">查看全部 ↗</a></div>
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
          <div className="nexus-title"><div><span className="kicker">OBSIDIAN + N / PERSONAL OS</span><h2>连接中枢</h2><p>网页、桌面软件与手机 App，通过 Hermes 自动抓取并沉淀回 Obsidian。</p></div><div className="orbit" aria-hidden="true"><span>OB</span><i>✦</i></div></div>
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
          <div className="pet" onClick={() => setPetLine("叮！你的下一步：先打开实验笔记，写下一个假设。")} role="button" tabIndex={0} aria-label="和桌宠互动"><div className="ears"><i/><i/></div><div className="face"><i/><i/><span>ᴗ</span></div><div className="body">✦</div></div>
          <div className="pet-speech"><span>你的知识搭档 · LUMI</span><h2>“{petLine}”</h2><p>点击 Lumi 获取一条今日行动提示</p></div>
          <div className="recap"><span className="kicker">YESTERDAY</span><b>完成 5 项任务 · 专注 2h 15m</b><small>医学分割实验已跑完，记得补充失败样本分析。</small></div>
          <div className="recommend"><span className="kicker">TODAY’S NEXT MOVE</span><b>优先验证小样本泛化假设</b><a href="obsidian://open">开始今日笔记 →</a></div>
        </article>
      </section>
      <button className="sync-dock" onClick={runSync} disabled={syncing}><span className={syncing ? "spin" : ""}>↻</span><b>{syncing ? "正在整理输入…" : "同步到 Obsidian"}</b>{inboxCount > 0 && <em>{inboxCount}</em>}</button>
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
