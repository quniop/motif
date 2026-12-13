import {
  ARK_BASE,
  ARK_VIDEO_SET,
  DEFAULT_VIDEO_MODEL,
  isVerifiedModel,
} from "../_lib/models";
import {
  DEFAULT_TIMEOUT_MS,
  errorResponse,
  finishTrace,
  jsonResponse,
  logTrace,
  makeTrace,
  timeoutSignal,
} from "../_lib/http";

interface Env {
  ARK_API_KEY?: string;
}

/**
 * POST /api/generate-video
 * 创建火山方舟 Seedance 异步视频任务（文生视频 / 图生视频）。
 * 未配置密钥时返回 503，不产生任何占位产物，也不产生费用。
 */
export const onRequestPost = async (context: { request: Request; env: Env }) => {
  const arkKey = context.env.ARK_API_KEY?.trim() || "";
  if (!arkKey) {
    return errorResponse(
      503,
      "NO_MODEL_CONFIGURED",
      "未配置 ARK_API_KEY，本次未调用视频模型，未产生费用"
    );
  }

  let body: {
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

  try {
    body = (await context.request.json()) as typeof body;
  } catch {
    return errorResponse(400, "BAD_REQUEST", "请求体不是合法 JSON");
  }

  const requestedModel = body.model?.trim() || DEFAULT_VIDEO_MODEL;
  const model = ARK_VIDEO_SET.has(requestedModel) ? requestedModel : DEFAULT_VIDEO_MODEL;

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

  // 方舟规范：图生视频（首帧）必须 ratio="adaptive"；文生视频用 "16:9"
  const payload = {
    model,
    content,
    ratio: hasFirstFrame ? "adaptive" : "16:9",
    duration,
    generate_audio: body.generateAudio !== false,
    watermark: false,
  };

  const trace = makeTrace({
    engine: "ark_video",
    provider: "ark",
    model,
    modelVerified: isVerifiedModel(model),
  });
  const t0 = Date.now();

  try {
    const resp = await fetch(`${ARK_BASE}/contents/generations/tasks`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${arkKey}`,
      },
      signal: timeoutSignal(DEFAULT_TIMEOUT_MS),
      body: JSON.stringify(payload),
    });

    if (!resp.ok) {
      const errText = (await resp.text().catch(() => "")).slice(0, 240);
      const notOpen = errText.includes("ModelNotOpen");
      const done = finishTrace(trace, {
        ok: false,
        upstream_status: resp.status,
        error_code: "UPSTREAM_ERROR",
        startedAtMs: t0,
      });
      logTrace(done);
      return errorResponse(
        502,
        "UPSTREAM_ERROR",
        notOpen
          ? `模型 ${model} 尚未在火山方舟控制台开通：请在「方舟控制台 → 开通管理」开通后再试。`
          : `Seedance 任务创建失败：${errText}`,
        { trace: done }
      );
    }

    const data = (await resp.json()) as { id?: string; status?: string };
    const done = finishTrace(trace, { ok: true, upstream_status: resp.status, startedAtMs: t0 });
    logTrace(done);

    return jsonResponse({
      engine: "ark_video",
      mode: hasFirstFrame ? "image_to_video" : "text_to_video",
      model_used: model,
      task_id: data.id ?? null,
      status: data.status || "queued",
      duration,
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
      aborted ? 502 : 400,
      aborted ? "UPSTREAM_TIMEOUT" : "BAD_REQUEST",
      aborted ? "创建视频任务超时" : err instanceof Error ? err.message : "创建任务失败",
      { trace: done }
    );
  }
};

/**
 * GET /api/generate-video?id=<task_id>
 * 查询 Seedance 任务状态。任务 ID 由调用方持久化，服务端不保存。
 */
export const onRequestGet = async (context: { request: Request; env: Env }) => {
  const arkKey = context.env.ARK_API_KEY?.trim() || "";
  if (!arkKey) {
    return errorResponse(503, "NO_MODEL_CONFIGURED", "未配置 ARK_API_KEY，无法查询视频任务");
  }

  const url = new URL(context.request.url);
  const id = url.searchParams.get("id")?.trim();
  if (!id || !/^[a-zA-Z0-9_-]{6,120}$/.test(id)) {
    return errorResponse(400, "BAD_REQUEST", "缺少合法的 task id");
  }

  const trace = makeTrace({
    engine: "ark_video",
    provider: "ark",
    model: "unknown",
    modelVerified: false,
    note: "状态查询，不产生模型调用",
  });
  const t0 = Date.now();

  try {
    const resp = await fetch(
      `${ARK_BASE}/contents/generations/tasks/${encodeURIComponent(id)}`,
      {
        method: "GET",
        headers: { Authorization: `Bearer ${arkKey}` },
        signal: timeoutSignal(DEFAULT_TIMEOUT_MS),
      }
    );

    if (!resp.ok) {
      const errText = (await resp.text().catch(() => "")).slice(0, 260);
      const done = finishTrace(trace, {
        ok: false,
        upstream_status: resp.status,
        error_code: "UPSTREAM_ERROR",
        startedAtMs: t0,
      });
      logTrace(done);
      return errorResponse(502, "UPSTREAM_ERROR", `任务状态查询失败：${errText}`, { trace: done });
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

    const done = finishTrace(trace, { ok: true, upstream_status: resp.status, startedAtMs: t0 });
    logTrace(done);

    return jsonResponse({
      task_id: data.id || id,
      status: data.status || "running",
      model_used: data.model,
      video_url: data.content?.video_url || null,
      duration: data.duration,
      ratio: data.ratio,
      error: data.error?.message || null,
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
      aborted ? 502 : 400,
      aborted ? "UPSTREAM_TIMEOUT" : "BAD_REQUEST",
      aborted ? "查询视频任务超时" : err instanceof Error ? err.message : "查询失败",
      { trace: done }
    );
  }
};
