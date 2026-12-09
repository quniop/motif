import corpusData from "../../src/data/corpus.json";
import {
  buildStructuredFallback,
  DEFAULT_DIMENSIONS,
  generateVariantWithLLM,
} from "../../src/lib/recreate-engine";
import type { CreativeDNA, DimensionConfig } from "../../src/lib/types";

interface Env {
  LLM_API_KEY?: string;
  LLM_BASE_URL?: string;
  LLM_MODEL?: string;
}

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

    const apiKey = body.byok?.apiKey?.trim() || context.env.LLM_API_KEY?.trim() || "";
    const baseUrl = body.byok?.baseUrl?.trim() || context.env.LLM_BASE_URL?.trim() || "https://api.deepseek.com/v1";
    const model = body.byok?.model?.trim() || context.env.LLM_MODEL?.trim() || "deepseek-chat";

    let result;
    if (apiKey) {
      try {
        result = await generateVariantWithLLM(input, { apiKey, baseUrl, model });
      } catch {
        result = buildStructuredFallback(input);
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
