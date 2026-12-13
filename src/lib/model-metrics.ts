import type { CallTrace } from "./types";

export interface TokenRate { input: string; output: string }
export type PriceList = Record<string, TokenRate>;
export const engineNames = {
  vision: "视觉分析",
  text_llm: "文本模型",
  ark_image: "图像生成",
  ark_video: "视频生成",
} as const;

type ModelCall = CallTrace & { engine: keyof typeof engineNames };
export function modelKey(call: Pick<CallTrace, "provider" | "model">) {
  return JSON.stringify([call.provider, call.model]);
}

function isModelCall(call: CallTrace): call is ModelCall {
  return !!call && Object.hasOwn(engineNames, call.engine) &&
    ["ark", "deepseek", "byok"].includes(call.provider) &&
    typeof call.model === "string" && call.model.trim().length > 0 && typeof call.ok === "boolean";
}

export function parseRate(raw: unknown): number | null {
  if (typeof raw !== "string" || !/^(?:\d+\.?\d*|\.\d+)$/.test(raw.trim())) return null;
  const amount = Number(raw);
  return Number.isFinite(amount) && amount <= Number.MAX_SAFE_INTEGER ? amount : null;
}

function tokens(n: unknown): n is number {
  return typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
}

function summarize(rows: ModelCall[], prices: PriceList) {
  let succeeded = 0, totalTokens = 0, knownTotals = 0, priced = 0, missingUsage = 0, cost = 0;
  const latency: number[] = [];
  for (const call of rows) {
    if (call.ok) succeeded++;
    if (Number.isFinite(call.latency_ms) && call.latency_ms >= 0) latency.push(call.latency_ms);
    const {prompt_tokens: input, completion_tokens: output, total_tokens: total} = call.usage ?? {};
    if (tokens(total)) {
      totalTokens += total;
      knownTotals++;
    } else if (tokens(input) && tokens(output)) {
      totalTokens += input + output;
      knownTotals++;
    }
    // No apportioning of total-only usage. Never treat a missing price as zero.
    if (!tokens(input) || !tokens(output)) {
      missingUsage++;
      continue;
    }
    const rate = prices[modelKey(call)];
    const inRate = parseRate(rate?.input), outRate = parseRate(rate?.output);
    if (inRate === null || outRate === null) continue;
    cost += (input * inRate + output * outRate) / 1_000_000;
    priced++;
  }

  latency.sort((a, b) => a - b);
  const n = latency.length;
  return {
    calls: rows.length, succeeded, failed: rows.length - succeeded,
    successRate: rows.length ? succeeded / rows.length : null,
    latencySamples: n,
    medianMs: n ? (latency[Math.floor((n-1)/2)] + latency[Math.floor(n/2)]) / 2 : null,
    p95Ms: n ? latency[Math.ceil(n * 0.95) - 1] : null,
    knownTotals, totalTokens: knownTotals ? totalTokens : null,
    priced, estimatedCny: priced ? cost : null,
    missingUsage, missingPrices: rows.length - priced - missingUsage,
  };
}

export function modelMetrics(calls: CallTrace[], prices: PriceList = {}) {
  const valid = calls.filter(isModelCall);
  const byModel = new Map<string, ModelCall[]>(), byEngine = new Map<string, ModelCall[]>();
  for (const call of valid) {
    const key = modelKey(call);
    if (!byModel.has(key)) byModel.set(key, []);
    if (!byEngine.has(call.engine)) byEngine.set(call.engine, []);
    byModel.get(key)!.push(call);
    byEngine.get(call.engine)!.push(call);
  }
  return {
    excluded: calls.length - valid.length,
    overall: summarize(valid, prices),
    models: Array.from(byModel, ([key, rows]) => ({
      key, label: rows[0].provider + " / " + rows[0].model, stats: summarize(rows, prices),
    })),
    engines: Array.from(byEngine, ([key, rows]) => ({
      key, label: engineNames[rows[0].engine], stats: summarize(rows, prices),
    })),
  };
}

// Export aggregates only: no custom model IDs, rates, timestamps, traces or freeform notes.
export function anonymousMetrics(report: ReturnType<typeof modelMetrics>) {
  return {
    scope: "browser_log_model_calls",
    successDefinition: "trace.ok (request success, not prediction accuracy)",
    costDefinition: "CNY estimate for calls with input/output counts and both user prices",
    excluded: report.excluded, overall: report.overall,
    models: report.models.map(({stats}, i) => ({model: "model_" + (i + 1), ...stats})),
    engines: report.engines.map(({key, stats}) => ({engine: key, ...stats})),
  };
}
