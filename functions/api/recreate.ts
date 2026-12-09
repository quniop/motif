import corpusData from "../../src/data/corpus.json";
import {
  buildStructuredFallback,
  DEFAULT_DIMENSIONS,
  generateVariantWithLLM,
} from "../../src/lib/recreate-engine";
import type { CreativeDNA, DimensionConfig } from "../../src/lib/types";

interface Env {
  ARK_API_KEY?: string;
  LLM_API_KEY?: string;
  LLM_BASE_URL?: string;
  LLM_MODEL?: string;
}

const ARK_BASE = "https://ark.cn-beijing.volces.com/api/v3";
const ARK_TEXT_MODELS = new Set([
  "doubao-seed-2-1-pro-260915",
  "doubao-seed-2-1-lite-260915",
  "deepseek-v4-1-flash-261017",
  "kimi-k3-1-pro-261024",
  "glm-5-4-261123",
]);

export const onRequestPost = async (context: { request: Request; env: Env }) => {
  try {
    const body = (await context.request.json()) as {
      source_video_id?: string;
      productName?: string;
      targetAudience?: string;
      corePain?: string;
      coreBenefit?: string;
      visualTone?: string;
      dimensions?: DimensionConfig;
      model?: string;
      byok?: { apiKey?: string; baseUrl?: string; model?: string };
    };

    const corpus = corpusData as unknown as CreativeDNA[];
    const source = corpus.find((c) => c.video_id === body.source_video_id) || corpus[0];

    const input = {
      source,
      productName: (body.productName || "AI 效率新工具").trim(),
      targetAudience: (body.targetAudience || "互联网实习生与产品经理").trim(),
      corePain: (body.corePain || "手动整理耗时且易错").trim(),
      coreBenefit: (body.coreBenefit || "10 秒结构化产出并附溯源校验").trim(),
      visualTone: (body.visualTone || "暖白编辑风 + 朱砂高亮").trim(),
      dimensions: body.dimensions || DEFAULT_DIMENSIONS,
    };

    const requestedModel = body.byok?.model?.trim() || body.model?.trim() || "";
    const useArk = !body.byok?.apiKey?.trim() && ARK_TEXT_MODELS.has(requestedModel) && !!context.env.ARK_API_KEY?.trim();

    const apiKey = body.byok?.apiKey?.trim()
      ? body.byok.apiKey.trim()
      : useArk
        ? context.env.ARK_API_KEY!.trim()
        : context.env.LLM_API_KEY?.trim() || context.env.ARK_API_KEY?.trim() || "";

    const baseUrl = body.byok?.baseUrl?.trim()
      ? body.byok.baseUrl.trim()
      : useArk || (!context.env.LLM_API_KEY?.trim() && !!context.env.ARK_API_KEY?.trim())
        ? ARK_BASE
        : context.env.LLM_BASE_URL?.trim() || "https://api.deepseek.com/v1";

    const model = body.byok?.model?.trim()
      ? body.byok.model.trim()
      : useArk
        ? requestedModel
        : context.env.LLM_MODEL?.trim() || "deepseek-chat";

    let result;
    if (apiKey) {
      try {
        result = await generateVariantWithLLM(input, { apiKey, baseUrl, model });
      } catch {
        // If an Ark model isn't activated yet, automatically fall back to live DeepSeek before deterministic skeleton!
        if (useArk && context.env.LLM_API_KEY?.trim()) {
          try {
            result = await generateVariantWithLLM(input, {
              apiKey: context.env.LLM_API_KEY.trim(),
              baseUrl: context.env.LLM_BASE_URL?.trim() || "https://api.deepseek.com/v1",
              model: context.env.LLM_MODEL?.trim() || "deepseek-chat",
            });
          } catch {
            result = buildStructuredFallback(input);
          }
        } else {
          result = buildStructuredFallback(input);
        }
      }
    } else {
      result = buildStructuredFallback(input);
    }

    return new Response(JSON.stringify(result), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Invalid request" }),
      { status: 400, headers: { "Content-Type": "application/json; charset=utf-8" } }
    );
  }
};
