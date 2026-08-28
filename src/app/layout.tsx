import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Nebula Note · Obsidian 知识工作台",
  description: "连接 Obsidian、研究热点、成长进度与专注节奏的个人知识工作台。",
  icons: { icon: "/favicon.svg", shortcut: "/favicon.svg" },
  openGraph: {
    title: "Nebula Note · 一键导入 Obsidian",
    description: "将任务与研究线索一键导出为 Obsidian Markdown 笔记。",
    images: ["/og.png"],
  },
  twitter: { card: "summary_large_image", images: ["/og.png"] },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="zh-CN"><body>{children}</body></html>;
}
