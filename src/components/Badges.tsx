"use client";

import type { PerformanceTier } from "@/lib/types";

export function TierBadge({ tier }: { tier: PerformanceTier }) {
  const map: Record<PerformanceTier, { label: string; dot: string }> = {
    high: { label: "精选结构", dot: "bg-[#ebe0cc]" },
    medium: { label: "常规参考", dot: "bg-[#8a8a93]" },
    low: { label: "对照研究", dot: "bg-[#f87171]" },
  };
  const cfg = map[tier];
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#a1a1a8]">
      <span className={`size-1.5 rounded-full ${cfg.dot}`} aria-hidden="true" />
      {cfg.label}
    </span>
  );
}

export function tierLabel(tier: PerformanceTier): string {
  if (tier === "high") return "精选结构";
  if (tier === "medium") return "常规参考";
  return "对照研究";
}

export function formatTimecode(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return `${String(mins).padStart(2, "0")}:${rem.toFixed(1).padStart(4, "0")}`;
}

export function formatCompactNum(n: number): string {
  if (n >= 10000) return `${(n / 10000).toFixed(1)}w`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}
