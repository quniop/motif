import { runComplianceGate } from "../../src/lib/compliance";
import type { GeneratedSegment } from "../../src/lib/types";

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
      segment: GeneratedSegment;
      productName: string;
      targetAudience: string;
      visualStyle: string;
      instruction?: string;
      referenceSource?: string;
      model?: string;
      byok?: { apiKey?: string; baseUrl?: string; model?: string };
    };

    const seg = body.segment;
    const instruction = (body.instruction || "强化节奏张力，让表达更具体、更像苹果/Linear 产品发布片").trim();

    const requestedModel = body.byok?.model?.trim() || body.model?.trim() || "";
    const useArk = !body.byok?.apiKey?.trim() && ARK_TEXT_MODELS.has(requestedModel) && !!context.env.ARK_API_KEY?.trim();

    const apiKey = body.byok?.apiKey?.trim()
      ? body.byok.apiKey.trim()
      : useArk
        ? context.env.ARK_API_KEY!.trim()
        : context.env.LLM_API_KEY?.trim() || context.env.ARK_API_KEY?.trim() || "";

    const baseUrl = (
      body.byok?.baseUrl?.trim()
        ? body.byok.baseUrl.trim()
        : useArk || (!context.env.LLM_API_KEY?.trim() && !!context.env.ARK_API_KEY?.trim())
          ? ARK_BASE
          : context.env.LLM_BASE_URL?.trim() || "https://api.deepseek.com/v1"
    ).replace(/\/$/, "");

    const model = body.byok?.model?.trim()
      ? body.byok.model.trim()
      : useArk
        ? requestedModel
        : context.env.LLM_MODEL?.trim() || "deepseek-chat";

    let updated: GeneratedSegment | null = null;
    let engine: "live_llm" | "structured_fallback" = "structured_fallback";

    const attemptCalls: Array<{ key: string; url: string; mdl: string }> = [];
    if (apiKey) attemptCalls.push({ key: apiKey, url: baseUrl, mdl: model });
    if (useArk && context.env.LLM_API_KEY?.trim()) {
      attemptCalls.push({
        key: context.env.LLM_API_KEY.trim(),
        url: (context.env.LLM_BASE_URL?.trim() || "https://api.deepseek.com/v1").replace(/\/$/, ""),
        mdl: context.env.LLM_MODEL?.trim() || "deepseek-chat",
      });
    }

    let usedModel = model;
    for (const attempt of attemptCalls) {
      try {
        const resp = await fetch(`${attempt.url}/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${attempt.key}`,
          },
          body: JSON.stringify({
            model: attempt.mdl,
            temperature: 0.78,
            response_format: { type: "json_object" },
            messages: [
              {
                role: "system",
                content:
                  "你是 MOTIF 单镜头精修引擎。仅重做指定的 1 个镜头，必须严格保留 start_sec、end_sec、stage、label_zh，严禁广告法绝对化词（全网第一/100%/绝对/永久免费/顶级/包过）。返回合法 JSON 对象：{\"visual_direction\":\"...\",\"new_transcript\":\"...\",\"kept_skeleton\":\"...\"}。",
              },
              {
                role: "user",
                content: `产品：${body.productName}（受众：${body.targetAudience}）
视觉基因：${body.visualStyle}（来源：${body.referenceSource || "A+B"}）
当前镜头：${seg.stage} (${seg.label_zh}, ${seg.start_sec}s-${seg.end_sec}s)
原镜头口播：${seg.new_transcript}
原镜头画面：${seg.visual_direction}
用户精修指令：${instruction}
请输出显著优于原版的新镜头 JSON。`,
              },
            ],
          }),
        });

        if (resp.ok) {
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
          if (parsed.new_transcript && parsed.visual_direction) {
            updated = {
              ...seg,
              visual_direction: parsed.visual_direction,
              new_transcript: parsed.new_transcript,
              kept_skeleton: parsed.kept_skeleton || seg.kept_skeleton,
            };
            engine = "live_llm";
            usedModel = attempt.mdl;
            break;
          }
        }
      } catch {
        // try next fallback provider
      }
    }

    if (!updated) {
      updated = {
        ...seg,
        visual_direction: `【精修版 · ${body.visualStyle}】${seg.visual_direction}（强化重点聚焦：${instruction}）`,
        new_transcript: `${body.productName}专为${body.targetAudience}打造：用更短路径解决核心痛点，${instruction.slice(0, 18)}。`,
      };
    }

    const compliance = runComplianceGate([updated], "");
    return new Response(
      JSON.stringify({
        engine,
        model_used: engine === "live_llm" ? usedModel : "MOTIF-Shot-Refiner-Fallback",
        segment: updated,
        compliance,
      }),
      { status: 200, headers: { "Content-Type": "application/json; charset=utf-8" } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Bad request" }),
      { status: 400, headers: { "Content-Type": "application/json; charset=utf-8" } }
    );
  }
};
