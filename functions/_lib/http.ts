/**
 * MOTIF 接口公共契约：错误语义 + 调用凭证
 *
 * 原则：
 * 1. 「未配置模型」与「调用失败」必须是两个可区分的状态码（503 / 502），
 *    禁止再用 200 + 空壳把失败伪装成成功。
 * 2. 每次调用都产出一个 trace 对象，随响应体返回，并由前端写入本地调用日志。
 *    Workers 无持久化介质，凭证由调用方落盘，服务端同时 output 到 console 供 wrangler tail 观察。
 * 3. trace 只记录元数据，不记录 prompt 原文、不记录密钥、不记录用户原始媒体。
 */

import type {
  CallEngine,
  CallProvider,
  CallTrace,
  TraceUsage,
} from "../../src/lib/types";

export type { CallEngine, CallProvider, CallTrace, TraceUsage };

export type ErrorCode =
  | "NO_MODEL_CONFIGURED"
  | "UPSTREAM_ERROR"
  | "UPSTREAM_TIMEOUT"
  | "INVALID_MODEL_OUTPUT"
  | "BAD_REQUEST"
  | "BYOK_INVALID"
  | "PROVIDER_MISMATCH";

export const DEFAULT_TIMEOUT_MS = 25_000;

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
};

export function newCallId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `call_${Date.now()}_${Math.random().toString(16).slice(2, 10)}`;
  }
}

export function timeoutSignal(ms: number = DEFAULT_TIMEOUT_MS): AbortSignal {
  return AbortSignal.timeout(ms);
}

export function pickUsage(payload: unknown): TraceUsage | undefined {
  if (!payload || typeof payload !== "object") return undefined;
  const usage = (payload as { usage?: Record<string, unknown> }).usage;
  if (!usage || typeof usage !== "object") return undefined;
  const out: TraceUsage = {};
  const p = usage.prompt_tokens;
  const c = usage.completion_tokens;
  const t = usage.total_tokens;
  if (typeof p === "number") out.prompt_tokens = p;
  if (typeof c === "number") out.completion_tokens = c;
  if (typeof t === "number") out.total_tokens = t;
  return Object.keys(out).length > 0 ? out : undefined;
}

export function makeTrace(input: {
  engine: CallEngine;
  provider: CallProvider;
  model: string;
  modelVerified: boolean;
  note?: string;
}): CallTrace {
  return {
    call_id: newCallId(),
    engine: input.engine,
    provider: input.provider,
    model: input.model,
    model_verified: input.modelVerified,
    started_at: new Date().toISOString(),
    latency_ms: 0,
    upstream_status: null,
    ok: false,
    note: input.note,
  };
}

export function finishTrace(
  trace: CallTrace,
  patch: Partial<Pick<CallTrace, "upstream_status" | "ok" | "error_code" | "usage">> & {
    startedAtMs?: number;
  }
): CallTrace {
  const { startedAtMs, ...rest } = patch;
  const next: CallTrace = { ...trace, ...rest };
  next.latency_ms = startedAtMs ? Math.max(0, Date.now() - startedAtMs) : trace.latency_ms;
  return next;
}

export function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}

export function errorResponse(
  status: number,
  code: ErrorCode,
  message: string,
  extra?: Record<string, unknown>
): Response {
  return jsonResponse(
    {
      error: message,
      error_code: code,
      ...(extra || {}),
    },
    status
  );
}

/** 供 wrangler pages deployment tail 观察；不含 prompt 与密钥。 */
export function logTrace(trace: CallTrace): void {
  try {
    console.log(JSON.stringify({ motif_call: trace }));
  } catch {
    // 日志失败不影响业务
  }
}

/**
 * BYOK（用户自带 Key）的端点白名单。
 *
 * 为什么要有白名单：接口会把请求转发到用户填的地址。只校验 https 的话，
 * 站点会变成一个「用 Cloudflare 出口 IP 转发任意请求」的开放代理，
 * 既可以被人拿去隐藏来源，也可以被指向恶意端点。
 * 只放行已知的 OpenAI 兼容模型供应商，其余一律拒绝。
 */
const BYOK_ALLOWED_HOSTS = [
  "api.deepseek.com",
  "api.openai.com",
  "openrouter.ai",
  "api.siliconflow.cn",
  "dashscope.aliyuncs.com",
  "ark.cn-beijing.volces.com",
  "api.moonshot.cn",
  "open.bigmodel.cn",
  "qianfan.baidubce.com",
  "api.minimax.chat",
  "api.hunyuan.cloud.tencent.com",
];

/** BYOK 端点必须是 https，且域名属于受支持的供应商。 */
export function isAcceptableByokBase(baseUrl: string): boolean {
  try {
    const u = new URL(baseUrl);
    if (u.protocol !== "https:") return false;
    const host = u.hostname.toLowerCase();
    return BYOK_ALLOWED_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
  } catch {
    return false;
  }
}
