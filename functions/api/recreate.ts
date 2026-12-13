import corpusData from "../../src/data/corpus.json";
import {
  buildStructuredFallback,
  DEFAULT_DIMENSIONS,
  generateVariantWithLLM,
} from "../../src/lib/recreate-engine";
import type { CreativeDNA, DimensionConfig } from "../../src/lib/types";
import { resolveProvider, type ProviderEnv } from "../_lib/provider";
import {
  DEFAULT_TIMEOUT_MS,
  errorResponse,
  finishTrace,
  jsonResponse,
  logTrace,
  makeTrace,
  timeoutSignal,
} from "../_lib/http";

interface Env extends ProviderEnv {}

export const onRequestPost = async (context: { request: Request; env: Env }) => {
  let body: {
    source_video_id?: string;
    productName?: string;
    targetAudience?: string;
    corePain?: string;
    coreBenefit?: string;
    visualTone?: string;
    dimensions?: DimensionConfig;
    model?: string;
    byok?: { apiKey?: string; baseUrl?: string; model?: string };
    /** 显式请求模板大纲：明确不调用模型，用于离线/无密钥演示 */
    engine?: "template";
  };

  try {
    body = (await context.request.json()) as typeof body;
  } catch {
    return errorResponse(400, "BAD_REQUEST", "请求体不是合法 JSON");
  }

  const corpus = corpusData as unknown as CreativeDNA[];
  const matched = body.source_video_id
    ? corpus.find((c) => c.video_id === body.source_video_id)
    : undefined;

  // 旧实现会静默回退到 corpus[0]，批量评测时打错一个 ID 就会污染结果。
  if (body.source_video_id && !matched) {
    return errorResponse(
      400,
      "BAD_REQUEST",
      `未知的 source_video_id: ${body.source_video_id}`,
      { available_ids: corpus.map((c) => c.video_id) }
    );
  }

  const source = matched || corpus[0];
  if (!source) {
    return errorResponse(500, "UPSTREAM_ERROR", "内置语料为空，无法生成变体");
  }

  const input = {
    source,
    productName: (body.productName || "未命名的广告主产品").trim(),
    targetAudience: (body.targetAudience || "未指定受众").trim(),
    corePain: (body.corePain || "未填写核心痛点").trim(),
    coreBenefit: (body.coreBenefit || "未填写核心收益").trim(),
    visualTone: (body.visualTone || "未指定视觉调性").trim(),
    dimensions: body.dimensions || DEFAULT_DIMENSIONS,
  };

  // 路径 A：用户显式选择「模板大纲」——不调用任何模型，产物性质必须标注
  if (body.engine === "template") {
    const trace = finishTrace(
      makeTrace({
        engine: "template",
        provider: "none",
        model: "deterministic-template",
        modelVerified: false,
        note: "显式模板生成：未调用任何模型",
      }),
      { ok: true }
    );
    logTrace(trace);
    const result = buildStructuredFallback(input);
    return jsonResponse({ ...result, trace });
  }

  // 路径 B：真实模型调用
  const resolved = resolveProvider(context.env, {
    requestedModel: body.model,
    byok: body.byok,
  });

  if (!resolved.ok) {
    return errorResponse(
      resolved.code === "BYOK_INVALID" ? 400 : 503,
      resolved.code,
      resolved.message,
      { engine: "unavailable" }
    );
  }

  const cfg = resolved.value;
  const trace = makeTrace({
    engine: "text_llm",
    provider: cfg.provider,
    model: cfg.model,
    modelVerified: cfg.modelVerified,
  });
  const t0 = Date.now();

  try {
    const result = await generateVariantWithLLM(input, {
      apiKey: cfg.apiKey,
      baseUrl: cfg.baseUrl,
      model: cfg.model,
      signal: timeoutSignal(DEFAULT_TIMEOUT_MS),
    });
    const done = finishTrace(trace, { ok: true, upstream_status: 200, startedAtMs: t0 });
    logTrace(done);
    return jsonResponse({ ...result, trace: done });
  } catch (err) {
    const aborted = err instanceof Error && err.name === "TimeoutError";
    const invalidOutput = err instanceof Error && err.name === "ZodError";
    const code = aborted
      ? "UPSTREAM_TIMEOUT"
      : invalidOutput
        ? "INVALID_MODEL_OUTPUT"
        : "UPSTREAM_ERROR";
    const done = finishTrace(trace, {
      ok: false,
      upstream_status: null,
      error_code: code,
      startedAtMs: t0,
    });
    logTrace(done);
    return errorResponse(
      502,
      code,
      aborted
        ? `模型调用超时（${Math.round(DEFAULT_TIMEOUT_MS / 1000)}s），本次未生成方案`
        : invalidOutput
          ? "模型输出未通过结构校验（不是 4 段合法分镜），本次未生成方案"
          : "模型调用失败，本次未生成方案。可改用「模板大纲」或检查密钥与模型名",
      {
        detail: err instanceof Error ? err.message : String(err),
        provider: cfg.provider,
        model: cfg.model,
        trace: done,
      }
    );
  }
};
