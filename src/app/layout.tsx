import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

/**
 * 字体自托管（不再走 next/font/google）
 *
 * 原实现从 Google Fonts 构建期拉取，网络一抖构建就失败（loader 解析出错），
 * 而且 Google 返回的 CSS 会随 User-Agent 变化（ttf / woff2 / l.f?kit= 三种形态），
 * 属于不可控的外部依赖。现改为仓库内置的可变字体子集：
 *   - Inter（latin 子集，weight 轴 100–900）
 *   - JetBrains Mono（latin 子集，weight 轴 100–800）
 * 文件来自 Google Fonts 的公开分发，SIL Open Font License 1.1。
 */
const inter = localFont({
  src: [{ path: "./fonts/inter-var.woff2", weight: "100 900", style: "normal" }],
  variable: "--font-sans",
  display: "swap",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "PingFang SC", "Microsoft YaHei", "sans-serif"],
});

const jetbrainsMono = localFont({
  src: [{ path: "./fonts/jbmono-var.woff2", weight: "100 800", style: "normal" }],
  variable: "--font-mono",
  display: "swap",
  fallback: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "monospace"],
});

export const metadata: Metadata = {
  title: "MOTIF — 视觉化 AI 视频复刻 Agent",
  description:
    "上传一条参考广告，拆成可编辑的创意结构，换成自己的商品与诉求，编译出真实成片。面向广告营销人员的复刻工作台。",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" className={`${inter.variable} ${jetbrainsMono.variable}`}>
      <body className="antialiased selection:bg-[#ebe0cc] selection:text-[#111113]">
        {children}
      </body>
    </html>
  );
}
