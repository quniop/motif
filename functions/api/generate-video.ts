interface Env {
  ARK_API_KEY?: string;
}

const ARK_BASE = "https://ark.cn-beijing.volces.com/api/v3";

const ALLOWED_VIDEO_MODELS = new Set([
  "doubao-seedance-2-5-flash-261115",
  "doubao-seedance-2-5-260628",
  "doubao-seedance-2-0-mini-260615",
  "doubao-seedance-2-0-fast-260128",
]);

/**
 * POST /api/generate-video
 * Creates an async Volcengine Ark Seedance 2.5 video generation task (Text-to-Video or Image-to-Video).
 */
export const onRequestPost = async (context: { request: Request; env: Env }) => {
  try {
    const arkKey = context.env.ARK_API_KEY?.trim() || "";
    if (!arkKey) {
      return new Response(
        JSON.stringify({ error: "ARK_API_KEY is not configured on Cloudflare Pages." }),
        { status: 503, headers: { "Content-Type": "application/json; charset=utf-8" } }
      );
    }

    const body = (await context.request.json()) as {
      productName?: string;
      visualStyle?: string;
      visualDirection?: string;
      transcript?: string;
      stage?: string;
      firstFrameUrl?: string;
      duration?: number;
      generateAudio?: boolean;
      model?: string;
    };

    const requestedModel = body.model?.trim() || "doubao-seedance-2-5-flash-261115";
    const model = ALLOWED_VIDEO_MODELS.has(requestedModel)
      ? requestedModel
      : "doubao-seedance-2-5-flash-261115";

    const duration = Math.min(10, Math.max(4, Math.round(body.duration || 5)));
    const hasFirstFrame =
      typeof body.firstFrameUrl === "string" &&
      (body.firstFrameUrl.startsWith("https://") || body.firstFrameUrl.startsWith("data:image/"));

    const promptText = [
      `商业科技宣传片电影级镜头（${body.stage || "Reveal"}）。`,
      body.visualStyle ? `视觉风格：${body.visualStyle}。` : "",
      body.productName ? `核心主体：${body.productName}。` : "",
      body.visualDirection ? `运镜与画面：${body.visualDirection}。` : "",
      body.transcript ? `情绪与叙事语境：${body.transcript}。` : "",
      "平滑推镜，光影细腻克制，无水印，画面干净高级。",
    ]
      .filter(Boolean)
      .join(" ");

    const content: Array<
      | { type: "text"; text: string }
      | { type: "image_url"; image_url: { url: string }; role: "first_frame" }
    > = [{ type: "text", text: promptText }];

    if (hasFirstFrame && body.firstFrameUrl) {
      content.push({
        type: "image_url",
        image_url: { url: body.firstFrameUrl },
        role: "first_frame",
      });
    }

    // Per Volcengine Ark Seedance 2.5 spec:
    // Image-to-Video (first_frame) MUST use ratio: "adaptive"; Text-to-Video uses "16:9".
    const payload = {
      model,
      content,
      ratio: hasFirstFrame ? "adaptive" : "16:9",
      duration,
      generate_audio: body.generateAudio !== false,
      watermark: false,
    };

    const resp = await fetch(`${ARK_BASE}/contents/generations/tasks`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${arkKey}`,
      },
      body: JSON.stringify(payload),
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => `HTTP ${resp.status}`);
      const notOpen = errText.includes("ModelNotOpen");
      return new Response(
        JSON.stringify({
          error: notOpen
            ? `模型 ${model} 尚未在火山方舟控制台开通：请前往「火山方舟控制台 → 开通管理」点击开通后即可直出 5s 有声视频（无需改代码或重新部署）。`
            : `Seedance 任务创建失败：${errText.slice(0, 240)}`,
        }),
        { status: 502, headers: { "Content-Type": "application/json; charset=utf-8" } }
      );
    }

    const data = (await resp.json()) as { id?: string; status?: string };
    return new Response(
      JSON.stringify({
        engine: "ark_seedance",
        mode: hasFirstFrame ? "image_to_video" : "text_to_video",
        model_used: model,
        task_id: data.id,
        status: data.status || "queued",
        duration,
      }),
      {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Bad request" }),
      { status: 400, headers: { "Content-Type": "application/json; charset=utf-8" } }
    );
  }
};

/**
 * GET /api/generate-video?id=<task_id>
 * Polls the status of a Volcengine Ark Seedance video generation task.
 */
export const onRequestGet = async (context: { request: Request; env: Env }) => {
  try {
    const arkKey = context.env.ARK_API_KEY?.trim() || "";
    if (!arkKey) {
      return new Response(
        JSON.stringify({ error: "ARK_API_KEY is not configured." }),
        { status: 503, headers: { "Content-Type": "application/json; charset=utf-8" } }
      );
    }

    const url = new URL(context.request.url);
    const id = url.searchParams.get("id")?.trim();
    if (!id || !/^[a-zA-Z0-9_-]{6,120}$/.test(id)) {
      return new Response(JSON.stringify({ error: "Missing or invalid task id" }), {
        status: 400,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      });
    }

    const resp = await fetch(`${ARK_BASE}/contents/generations/tasks/${encodeURIComponent(id)}`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${arkKey}`,
      },
    });

    if (!resp.ok) {
      const errText = await resp.text().catch(() => `HTTP ${resp.status}`);
      return new Response(
        JSON.stringify({ error: `Failed to poll task: ${errText.slice(0, 260)}` }),
        { status: 502, headers: { "Content-Type": "application/json; charset=utf-8" } }
      );
    }

    const data = (await resp.json()) as {
      id?: string;
      status?: string;
      model?: string;
      content?: { video_url?: string; last_frame_url?: string };
      error?: { message?: string; code?: string };
      duration?: number;
      ratio?: string;
    };

    return new Response(
      JSON.stringify({
        task_id: data.id || id,
        status: data.status || "running",
        model_used: data.model,
        video_url: data.content?.video_url || null,
        duration: data.duration,
        ratio: data.ratio,
        error: data.error?.message || null,
      }),
      {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Poll error" }),
      { status: 400, headers: { "Content-Type": "application/json; charset=utf-8" } }
    );
  }
};
