interface Env {
  ARK_API_KEY?: string;
  LLM_API_KEY?: string;
  LLM_BASE_URL?: string;
  LLM_MODEL?: string;
}

const ARK_BASE = "https://ark.cn-beijing.volces.com/api/v3";

export const onRequestPost = async (context: { request: Request; env: Env }) => {
  try {
    const body = (await context.request.json()) as {
      fileName: string;
      durationSec: number;
      shotCount: number;
      avgShotSec: number;
      cutsSec: number[];
      dominantTone: string;
      keyframes?: string[];
      userNotes?: string;
    };

    const arkKey = context.env.ARK_API_KEY?.trim() || "";
    const llmKey = context.env.LLM_API_KEY?.trim() || "";
    const baseUrl = (context.env.LLM_BASE_URL?.trim() || "https://api.deepseek.com/v1").replace(/\/$/, "");
    const fallbackModel = context.env.LLM_MODEL?.trim() || "deepseek-chat";

    const keyframes = Array.isArray(body.keyframes)
      ? body.keyframes.filter((k) => typeof k === "string" && k.startsWith("data:image/")).slice(0, 4)
      : [];

    // 1) TRUE MULTIMODAL VISION ANALYSIS via Volcengine Ark (Doubao Seed 2.1 Pro) when keyframes & ARK_API_KEY exist
    if (arkKey && keyframes.length > 0) {
      const visionModels = ["doubao-seed-2-1-pro-260915", "doubao-seed-2-1-lite-260915"];
      for (const vModel of visionModels) {
        try {
          const userContent: Array<
            | { type: "text"; text: string }
            | { type: "image_url"; image_url: { url: string } }
          > = [
            {
              type: "text",
              text: `请结合以下 4 张按时间顺序抽取的视频关键帧截图（依次对应 Hook 开场、Context 铺垫、Reveal 主体展示、Ending 结尾）与浏览器实测切镜指标，输出客观、准确的创意基因 JSON：
文件名：${body.fileName}
实测时长：${body.durationSec}s
切镜统计：共 ${body.shotCount} 镜（平均 ${body.avgShotSec}s/镜），切点：${body.cutsSec.join(", ")}
主色调倾向：${body.dominantTone}
用户备注：${body.userNotes || "无"}

请严格输出合法 JSON（不要 Markdown 代码块）：
{
  "first_3s_visual": "基于第1张关键帧真实看到的构图、主体与视觉元素描述（限45字）",
  "visual_style": ["风格标签1", "风格标签2", "风格标签3"],
  "hook_type": "开场钩子类型（4-8字）",
  "hook_explanation": "结合首帧画面与切镜节奏解释为什么能留住人（限70字）",
  "emotional_arc": "四段情绪推进路径（用→连接）",
  "performance_hypothesis": "客观的结构复刻建议（限65字）",
  "stage_summaries": ["第1帧画面实况摘要", "第2帧画面实况摘要", "第3帧画面实况摘要", "第4帧画面实况摘要"],
  "stage_roles": ["Hook结构作用", "Context结构作用", "Reveal结构作用", "Ending结构作用"]
}`,
            },
            ...keyframes.map((url) => ({
              type: "image_url" as const,
              image_url: { url },
            })),
          ];

          const resp = await fetch(`${ARK_BASE}/chat/completions`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${arkKey}`,
            },
            body: JSON.stringify({
              model: vModel,
              temperature: 0.25,
              max_tokens: 900,
              messages: [
                {
                  role: "system",
                  content:
                    "你是 MOTIF 多模态视频视觉解剖引擎。你必须严格基于传入的真实视频关键帧画面和切镜数据进行客观描述，严禁编造截图中不存在的物体或文字。只返回合法 JSON。",
                },
                { role: "user", content: userContent },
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
            const parsed = JSON.parse(raw);
            return new Response(
              JSON.stringify({
                engine: "ark_multimodal_vision",
                model_used: vModel,
                frames_analyzed: keyframes.length,
                analysis: parsed,
              }),
              { status: 200, headers: { "Content-Type": "application/json; charset=utf-8" } }
            );
          }
        } catch {
          // try next vision model or fall back to text LLM
        }
      }
    }

    // 2) Text-only structural fallback (DeepSeek) if no ARK key or no keyframes
    if (!llmKey) {
      return new Response(JSON.stringify({ engine: "local_only" }), {
        status: 200,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      });
    }

    const resp = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${llmKey}`,
      },
      body: JSON.stringify({
        model: fallbackModel,
        temperature: 0.3,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "你是 MOTIF 视频结构诊断引擎。根据客户端实测的切镜统计、时长、色调与用户备注，输出合法 JSON：{\"hook_type\":\"...\",\"hook_explanation\":\"...\",\"emotional_arc\":\"...\",\"performance_hypothesis\":\"...\",\"stage_roles\":[\"Hook作用\",\"Context作用\",\"Reveal作用\",\"Ending作用\"]}。严禁编造未观测的画面细节。",
          },
          {
            role: "user",
            content: `文件名：${body.fileName}
实测时长：${body.durationSec}s
客户端像素帧差检测镜头数：${body.shotCount}（平均 ${body.avgShotSec}s/镜）
检测切镜点：${body.cutsSec.join(", ")}
主色调倾向：${body.dominantTone}
用户补充说明：${body.userNotes || "无"}`,
          },
        ],
      }),
    });

    if (!resp.ok) {
      return new Response(JSON.stringify({ engine: "local_only" }), {
        status: 200,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      });
    }

    const data = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const raw = (data.choices?.[0]?.message?.content || "")
      .replace(/^```json\s*/i, "")
      .replace(/```\s*$/i, "")
      .trim();
    const parsed = JSON.parse(raw);

    return new Response(
      JSON.stringify({ engine: "live_llm", model_used: fallbackModel, analysis: parsed }),
      { status: 200, headers: { "Content-Type": "application/json; charset=utf-8" } }
    );
  } catch {
    return new Response(JSON.stringify({ engine: "local_only" }), {
      status: 200,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  }
};
