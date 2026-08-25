# Nebula Note

> 一个安静、当地优先的个人知识工作台，把 Obsidian、今日任务、专注节奏与研究线索放回同一张桌面。

Nebula Note 是面向网页与 Windows 的个人工作台。它不试图制造另一条信息流，而是帮助你把分散的笔记、待办和输入整理成一条清晰路径：先连接自己的 Obsidian Vault，再从今天最重要的一件事开始。你可以在本机使用，也可以按需接入 Supabase，以邮箱、Magic Link 或 GitHub 登录安全同步个人偏好与数据；通过 Row Level Security，每个用户只能访问属于自己的内容。

## 双端结构

- **网页端**：基于 Vinext、React 与 TypeScript，负责可部署的浏览器体验。
- **Windows 桌面端**：基于 Electron，提供本地窗口、桌面组件和与 Obsidian 工作流的集成。
- **共用界面与配置**：两端复用核心样式与产品逻辑；敏感的运行时数据保留在设备本地。

## 功能概览

- 可组合的个人仪表盘与桌面小组件
- Obsidian 笔记工作流与 Markdown 导出
- 待办、日历、阅读和信息流视图
- 市场行情与研究资料快捷入口
- 可在连接中心开启或关闭 Windows 开机自启
- 适合个人使用的本地优先体验

## 本地开发

需要 Node.js 22.13 或更高版本。

```bash
npm install
npm run dev
```

常用命令：

```bash
npm run build            # 构建网页端
npm run desktop           # 启动桌面端
npm run desktop:pack      # 打包 Windows 安装包
npm run lint              # 代码检查
```

## 隐私说明

本仓库只保存可复现的源代码。安装包、构建产物、运行日志、截图、缓存、浏览记录样本、个人配置和环境变量均不纳入版本控制。请勿将账号凭据、访问令牌或个人数据提交到仓库。

## 仓库简介

> Obsidian-first personal dashboard for the web and Windows — notes, tasks, calendar, reading, and widgets in one local-first workspace.
