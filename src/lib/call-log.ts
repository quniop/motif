"use client";

import type { CallTrace } from "./types";

/**
 * 本地调用凭证。
 *
 * 为什么不放服务端：Cloudflare Pages Functions 没有持久化介质（无 KV/D1 绑定），
 * 服务端只能把 trace 打到 console 供 wrangler tail 观察。
 * 为了让「这次到底调没调模型」可回溯，调用方（浏览器）把 trace 落 localStorage。
 *
 * 只记录元数据：模型名、耗时、状态码、token 用量。
 * 不记录 prompt 原文、不记录密钥、不记录用户上传的视频内容。
 */

const STORAGE_KEY = "motif_call_log_v1";
const MAX_ENTRIES = 300;

export interface LoggedCall extends CallTrace {
  recorded_at: string;
}

export function recordCall(trace: CallTrace | null | undefined): void {
  if (!trace || typeof window === "undefined") return;
  try {
    const prev = loadCalls();
    const next: LoggedCall[] = [{ ...trace, recorded_at: new Date().toISOString() }, ...prev].slice(
      0,
      MAX_ENTRIES
    );
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // 隐私模式下 localStorage 可能不可写，不影响主流程
  }
}

export function loadCalls(): LoggedCall[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LoggedCall[]) : [];
  } catch {
    return [];
  }
}

export function clearCalls(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

export interface CallSummary {
  total: number;
  ok: number;
  failed: number;
  template: number;
  byEngine: Record<string, number>;
  totalTokens: number;
  medianLatencyMs: number | null;
}

export function summarizeCalls(calls: LoggedCall[]): CallSummary {
  const byEngine: Record<string, number> = {};
  let ok = 0;
  let template = 0;
  let totalTokens = 0;
  const latencies: number[] = [];

  for (const c of calls) {
    byEngine[c.engine] = (byEngine[c.engine] || 0) + 1;
    if (c.ok) ok += 1;
    if (c.engine === "template") template += 1;
    if (c.usage?.total_tokens) totalTokens += c.usage.total_tokens;
    if (typeof c.latency_ms === "number" && c.latency_ms > 0) latencies.push(c.latency_ms);
  }

  latencies.sort((a, b) => a - b);
  const median =
    latencies.length === 0
      ? null
      : latencies.length % 2 === 1
        ? latencies[(latencies.length - 1) / 2]
        : Math.round((latencies[latencies.length / 2 - 1] + latencies[latencies.length / 2]) / 2);

  return {
    total: calls.length,
    ok,
    failed: calls.length - ok,
    template,
    byEngine,
    totalTokens,
    medianLatencyMs: median,
  };
}
