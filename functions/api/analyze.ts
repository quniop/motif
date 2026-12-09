interface Env {
  LLM_API_KEY?: string;
  LLM_BASE_URL?: string;
  LLM_MODEL?: string;
}

export const onRequestPost = async (context: { request: Request; env: Env }) => {
  try {
    const body = (await context.request.json()) as {
      fileName: string;
      durationSec: number;
      shotCount: number;
      avgShotSec: number;
      cutsSec: number[];
      dominantTone: string;
      userNotes?: string;
    };

    const apiKey = context.env.LLM_API_KEY?.trim() || "";
    const baseUrl = (context.env.LLM_BASE_URL?.trim() || "https://api.deepseek.com/v1").replace(/\/$/, "");
    const model = context.env.LLM_MODEL?.trim() || "deepseek-chat";

    if (!apiKey) {
      return new Response(JSON.stringify({ engine: "local_only" }), {
        status: 200,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      });
    }

    const resp = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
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
      JSON.stringify({ engine: "live_llm", model_used: model, analysis: parsed }),
      { status: 200, headers: { "Content-Type": "application/json; charset=utf-8" } }
    );
  } catch {
    return new Response(JSON.stringify({ engine: "local_only" }), {
      status: 200,
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  }
};
