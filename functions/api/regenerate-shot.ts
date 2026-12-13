import { runComplianceGate } from "../../src/lib/compliance";
import type { GeneratedSegment } from "../../src/lib/types";
import { resolveProvider, type ProviderEnv } from "../_lib/provider";
import {
  DEFAULT_TIMEOUT_MS,
  errorResponse,
  finishTrace,
  jsonResponse,
  logTrace,
  makeTrace,
  pickUsage,
  timeoutSignal,
} from "../_lib/http";

interface Env extends ProviderEnv {}

const SYSTEM_PROMPT =
  "你是 MOTIF 单镜头精修引擎。仅重做指定的 1 个镜头，必须严格保留 start_sec、end_sec、stage、label_zh，严禁广告法绝对化词（全网第一/100%/绝对/永久免费/顶级/包过）。返回合法 JSON 对象：{\"visual_direction\":\"...\",\"new_transcript\":\"...\",\"kept_skeleton\":\"...\"}。";

export const onRequestPost = async (context: { request: Request; env: Env }) => {
  let body: {
    segment?: GeneratedSegment;
    productName?: string;
    targetAudience?: string;
    visualStyle?: string;
    instruction?: string;
    referenceSource?: string;
    model?: string;
    byok?: { apiKey?: string; baseUrl?: string; model?: string };
  };

  try {
    body = (await context.request.json()) as typeof body;
  } catch {
    return errorResponse(400, "BAD_REQUEST", "请求体不是合法 JSON");
  }

  const seg = body.segment;
  if (!seg || typeof seg.stage !== "string" || typeof seg.new_transcript !== "string") {
    return errorResponse(400, "BAD_REQUEST", "缺少合法的 segment");
  }

  const instruction = (
    body.instruction || "强化节奏张力，让表达更具体、更像产品发布片"
  ).trim();

  const resolved = resolveProvider(context.env, {
    requestedModel: body.model,
    byok: body.byok,
  });

  if (!resolved.ok) {
    return errorResponse(
      resolved.code === "BYOK_INVALID" ? 400 : 503,
      resolved.code,
      `${resolved.message}。单镜头精修没有本地替代产物，请先配置模型密钥`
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

  const userPrompt = [
    `产品：${body.productName || "未命名产品"}（受众：${body.targetAudience || "未指定"}）`,
    `视觉基因：${body.visualStyle || "未指定"}（来源：${body.referenceSource || "A+B"})`,
    `当前镜头：${seg.stage} (${seg.label_zh}, ${seg.start_sec}s-${seg.end_sec}s)`,
    `原镜头口播：${seg.new_transcript}`,
    `原镜头画面：${seg.visual_direction}`,
    `用户精修指令：${instruction}`,
    "请输出新的镜头 JSON。",
  ].join("\n");

  try {
    const resp = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      signal: timeoutSignal(DEFAULT_TIMEOUT_MS),
      body: JSON.stringify({
        model: cfg.model,
        temperature: 0.78,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: userPrompt },
        ],
      }),
    });

    if (!resp.ok) {
      const detail = (await resp.text().catch(() => "")).slice(0, 240);
      const done = finishTrace(trace, {
        ok: false,
        upstream_status: resp.status,
        error_code: "UPSTREAM_ERROR",
        startedAtMs: t0,
      });
      logTrace(done);
      return errorResponse(502, "UPSTREAM_ERROR", `模型返回 ${resp.status}，本次未生成新镜头`, {
        detail,
        provider: cfg.provider,
        model: cfg.model,
        trace: done,
      });
    }

    const data = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const raw = (data.choices?.[0]?.message?.content || "")
      .replace(/^```json\s*/i, "")
      .replace(/```\s*$/i, "")
      .trim();
    const parsed = JSON.parse(raw) as {
      visual_direction?: string;
      new_transcript?: string;
      kept_skeleton?: string;
    };

    if (!parsed.new_transcript || !parsed.visual_direction) {
      const done = finishTrace(trace, {
        ok: false,
        upstream_status: resp.status,
        error_code: "UPSTREAM_ERROR",
        startedAtMs: t0,
      });
      logTrace(done);
      return errorResponse(502, "UPSTREAM_ERROR", "模型返回内容缺少必要字段，本次未生成新镜头", {
        trace: done,
      });
    }

    const updated: GeneratedSegment = {
      ...seg,
      visual_direction: parsed.visual_direction,
      new_transcript: parsed.new_transcript,
      kept_skeleton: parsed.kept_skeleton || seg.kept_skeleton,
    };

    const done = finishTrace(trace, {
      ok: true,
      upstream_status: resp.status,
      usage: pickUsage(data),
      startedAtMs: t0,
    });
    logTrace(done);

    return jsonResponse({
      engine: "live_llm",
      model_used: cfg.model,
      segment: updated,
      compliance: runComplianceGate([updated], ""),
      trace: done,
    });
  } catch (err) {
    const aborted = err instanceof Error && err.name === "TimeoutError";
    const done = finishTrace(trace, {
      ok: false,
      upstream_status: null,
      error_code: aborted ? "UPSTREAM_TIMEOUT" : "UPSTREAM_ERROR",
      startedAtMs: t0,
    });
    logTrace(done);
    return errorResponse(
      502,
      aborted ? "UPSTREAM_TIMEOUT" : "UPSTREAM_ERROR",
      aborted ? "模型调用超时，本次未生成新镜头" : "模型调用失败，本次未生成新镜头",
      { detail: err instanceof Error ? err.message : String(err), trace: done }
    );
  }
};
