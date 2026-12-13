import {
  ARK_BASE,
  ARK_IMAGE_SET,
  DEFAULT_IMAGE_MODEL,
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

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export const onRequestPost = async (context: { request: Request; env: Env }) => {
  try {
    const arkKey = context.env.ARK_API_KEY?.trim() || "";
    if (!arkKey) {
      return errorResponse(
        503,
        "NO_MODEL_CONFIGURED",
        "未配置 ARK_API_KEY，本次未调用生图模型"
      );
    }

    const body = (await context.request.json()) as {
      productName?: string;
      visualStyle?: string;
      visualDirection?: string;
      transcript?: string;
      stage?: string;
      model?: string;
    };

    const requestedModel = body.model?.trim() || DEFAULT_IMAGE_MODEL;
    const model = ARK_IMAGE_SET.has(requestedModel) ? requestedModel : DEFAULT_IMAGE_MODEL;

    const trace = makeTrace({
      engine: "ark_image",
      provider: "ark",
      model,
      modelVerified: isVerifiedModel(model),
    });
    const t0 = Date.now();

    const prompt = [
      "16:9 widescreen cinematic commercial film still, ultra-clean art direction, no watermark, no messy gibberish text.",
      body.visualStyle ? `Visual aesthetic style: ${body.visualStyle}.` : "",
      body.productName ? `Featured subject/product: ${body.productName}.` : "",
      body.stage ? `Narrative beat: ${body.stage}.` : "",
      body.visualDirection ? `Shot composition & lighting: ${body.visualDirection}.` : "",
      body.transcript ? `Mood & story context: ${body.transcript}.` : "",
      "Shot on ARRI Alexa 35, anamorphic depth of field, subtle film grain, Apple / Linear / Runway commercial grade lighting.",
    ]
      .filter(Boolean)
      .join(" ");

    // Try 16:9 2K pixel dimensions first (2560x1440 = 3.68M px >= 2K requirement), fallback to "2K"
    const sizeCandidates = ["2560x1440", "2K"];
    let imageUrl = "";
    let dataUri = "";
    let lastErr = "";

    for (const size of sizeCandidates) {
      const resp = await fetch(`${ARK_BASE}/images/generations`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${arkKey}`,
        },
        signal: timeoutSignal(DEFAULT_TIMEOUT_MS),
        body: JSON.stringify({
          model,
          prompt,
          size,
          response_format: "url",
          output_format: "jpeg",
          watermark: false,
        }),
      });

      if (resp.ok) {
        const json = (await resp.json()) as {
          data?: Array<{ url?: string; b64_json?: string; size?: string }>;
        };
        const item = json.data?.[0];
        if (item?.url) {
          imageUrl = item.url;
          // Proxy-fetch into CORS-clean data URI so <canvas> export (.webm) never taints!
          try {
            const imgResp = await fetch(imageUrl);
            if (imgResp.ok) {
              const contentType = imgResp.headers.get("content-type") || "image/jpeg";
              const buf = await imgResp.arrayBuffer();
              dataUri = `data:${contentType};base64,${arrayBufferToBase64(buf)}`;
            }
          } catch {
            // keep imageUrl fallback if proxy fetch fails
          }
          break;
        }
        if (item?.b64_json) {
          dataUri = `data:image/jpeg;base64,${item.b64_json}`;
          break;
        }
      } else {
        lastErr = await resp.text().catch(() => `HTTP ${resp.status}`);
      }
    }

    if (!imageUrl && !dataUri) {
      const notOpen = lastErr.includes("ModelNotOpen");
      const done = finishTrace(trace, {
        ok: false,
        upstream_status: null,
        error_code: "UPSTREAM_ERROR",
        startedAtMs: t0,
      });
      logTrace(done);
      return errorResponse(
        502,
        "UPSTREAM_ERROR",
        notOpen
          ? `模型 ${model} 尚未在火山方舟控制台开通，请切换为已开通的 Seedream 5.5 或在方舟「开通管理」一键开通。`
          : `Seedream 生图失败：${lastErr.slice(0, 220)}`,
        { trace: done }
      );
    }

    const done = finishTrace(trace, { ok: true, upstream_status: 200, startedAtMs: t0 });
    logTrace(done);

    return jsonResponse({
      engine: "ark_image",
      model_used: model,
      image_url: imageUrl,
      data_uri: dataUri || imageUrl,
      prompt_used: prompt,
      trace: done,
    });
  } catch (err) {
    const aborted = err instanceof Error && err.name === "TimeoutError";
    return errorResponse(
      aborted ? 502 : 400,
      aborted ? "UPSTREAM_TIMEOUT" : "BAD_REQUEST",
      aborted ? "生图请求超时" : err instanceof Error ? err.message : "Bad request"
    );
  }
};
