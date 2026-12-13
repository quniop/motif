import { evidenceWindows, type Analysis } from "./video-analysis";
import { recordCall } from "./call-log";
import type { CreativeDNA } from "./types";

export interface BrowserSceneScanResult {
  durationSec: number;
  shotCount: number;
  avgShotSec: number;
  cutsSec: number[];
  keyframes: string[];
  windows: ReturnType<typeof evidenceWindows>;
  dominantTone: string;
}

/**
 * Pure-browser frame-difference scene detector & keyframe extractor.
 * Works 100% client-side on any uploaded .mp4/.mov/.webm with zero backend server!
 */
export async function analyzeVideoInBrowser(
  objectUrl: string,
  onProgress?: (pct: number) => void
): Promise<BrowserSceneScanResult> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    video.src = objectUrl;
    video.muted = true;
    video.playsInline = true;
    video.crossOrigin = "anonymous";

    const timeout = setTimeout(() => reject(new Error("读取超时，请换用较短的 MP4 视频")), 45000);
    video.onerror = () => {
      clearTimeout(timeout);
      reject(new Error("浏览器无法解码这个文件，请换用 H.264 MP4 视频"));
    };
    video.onloadedmetadata = () => {
      const read = async () => {
        const duration = video.duration;
        if (!Number.isFinite(duration) || duration < 0.1) throw new Error("未读取到有效视频时长");
        const sampleCount = Math.min(48, Math.max(12, Math.floor(duration / 0.5)));
        const step = duration / sampleCount;

        const cw = 96;
        const ch = 54;
        const canvas = document.createElement("canvas");
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) {
          throw new Error("浏览器不支持视频画面采样");
        }

        const kfCanvas = document.createElement("canvas");
        const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
        kfCanvas.width = Math.max(1, Math.round(video.videoWidth * scale));
        kfCanvas.height = Math.max(1, Math.round(video.videoHeight * scale));
        const kfCtx = kfCanvas.getContext("2d");

        const seekTo = (t: number) =>
          new Promise<void>((res) => {
            const handler = () => {
              video.removeEventListener("seeked", handler);
              res();
            };
            video.addEventListener("seeked", handler);
            video.currentTime = Math.min(duration - 0.001, Math.max(0, t));
          });

        let prevData: Uint8ClampedArray | null = null;
        const cuts: number[] = [0.0];
        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let lumSum = 0;
        let totalSamples = 0;

        for (let i = 0; i < sampleCount; i++) {
          const t = i * step;
          await seekTo(t);
          ctx.drawImage(video, 0, 0, cw, ch);
          const frame = ctx.getImageData(0, 0, cw, ch).data;

          if (prevData) {
            let diff = 0;
            for (let p = 0; p < frame.length; p += 4) {
              diff +=
                Math.abs(frame[p] - prevData[p]) +
                Math.abs(frame[p + 1] - prevData[p + 1]) +
                Math.abs(frame[p + 2] - prevData[p + 2]);
            }
            const avgDiff = diff / (cw * ch * 3);
            const lastCut = cuts[cuts.length - 1];
            if (avgDiff > 24 && t - lastCut >= 1.1) {
              cuts.push(Math.round(t * 10) / 10);
            }
          }
          prevData = new Uint8ClampedArray(frame);

          // Accumulate dominant color statistics
          for (let p = 0; p < frame.length; p += 16) {
            rSum += frame[p];
            gSum += frame[p + 1];
            bSum += frame[p + 2];
            lumSum += 0.299 * frame[p] + 0.587 * frame[p + 1] + 0.114 * frame[p + 2];
            totalSamples++;
          }

          onProgress?.(Math.round(((i + 1) / sampleCount) * 85));
        }

        if (!kfCtx) throw new Error("关键帧提取失败");
        const windows = evidenceWindows(duration, cuts);
        const keyframes: string[] = [];
        for (const window of windows) {
          await seekTo(window.sample);
          kfCtx.drawImage(video, 0, 0, kfCanvas.width, kfCanvas.height);
          keyframes.push(kfCanvas.toDataURL("image/jpeg", 0.84));
          onProgress?.(85 + Math.round(keyframes.length * 15 / 4));
        }

        const avgLum = lumSum / Math.max(1, totalSamples);
        const avgR = rSum / Math.max(1, totalSamples);
        const avgB = bSum / Math.max(1, totalSamples);
        const tone =
          avgLum < 85
            ? avgR > avgB + 12
              ? "暗调暖光影调"
              : "深邃暗黑冷调"
            : avgLum > 175
              ? "明亮极简高调"
              : avgR > avgB + 10
                ? "温暖自然胶片感"
                : "中性克制写实调";

        const durRounded = Math.round(duration * 10) / 10;
        const shotCount = Math.max(1, cuts.length);
        return {
          durationSec: duration,
          shotCount,
          avgShotSec: Math.round((durRounded / shotCount) * 100) / 100,
          cutsSec: cuts,
          keyframes, windows,
          dominantTone: tone,
        };
      };
      void read().then(resolve, reject).finally(() => clearTimeout(timeout));
    };
  });
}

export async function requestAnalysis(scan: BrowserSceneScanResult): Promise<Analysis> {
  const res = await fetch("/api/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...scan, fileName: "reference.mp4" }),
    signal: AbortSignal.timeout(85000),
  });
  const data = await res.json().catch(() => null);
  if (data?.trace) recordCall(data.trace);
  if (!res.ok || !data?.analysis) throw new Error(data?.error || "未接通分析服务，请使用 npm run studio 启动");
  return { ...data.analysis, _engine: data.engine, _model_used: data.model_used };
}

export function buildUploadedCreativeDNA(
  fileName: string,
  objectUrl: string,
  scan: BrowserSceneScanResult,
  llmAnalysis?: Analysis
): CreativeDNA {
  const dur = scan.durationSec;
  const [s1, s2, s3] = scan.windows.map(w => w.end);
  const isVision = llmAnalysis?._engine === "vision";
  const roles = llmAnalysis?.stage_roles || [
    "建立首帧吸引力，阻断划走",
    "铺陈具体痛点或情境张力",
    "展示核心产品解法与高光效果",
    "总结记忆点并低压力引导行动",
  ];
  const summaries = llmAnalysis?.stage_summaries || [];

  return {
    video_id: `upload_${Date.now().toString(36)}`,
    meta: {
      title: `真实导入：${fileName.replace(/\.[^.]+$/, "")}`,
      vertical: "用户上传外部视频",
      source_platform: "user_local_upload",
      source_url: fileName,
      // 上传视频没有平台表现数据，这里的档位只是按平均镜长的启发式归档，不代表真实表现
      performance_tier: scan.avgShotSec <= 3.0 ? "high" : "medium",
      // 用户上传的素材没有平台互动数据，一律为 null，不再填 0 冒充已测量
      metrics: null,
      duration_sec: dur,
    },
    provenance: {
      asset_nature: "user_upload",
      asset_nature_label: isVision
        ? "用户真实上传视频（浏览器切镜 + 多模态视觉模型真实看帧）"
        : "用户真实上传视频（浏览器本地像素帧差实测）",
      platform_format: "外部导入视频文件",
      author_tier_note: "用户自有参考案例",
      collected_at: new Date().toISOString().slice(0, 10),
      can_infer_real_performance: false,
      tier_basis: "按平均镜长启发式归档，无平台互动数据支撑，不可用于推断传播效果",
      analysis_version: isVision
        ? `Client Pixel-Delta + ${llmAnalysis?._model_used || "Doubao Seed 2.1 Pro"} Vision`
        : llmAnalysis
          ? `Client Pixel-Delta + ${llmAnalysis?._model_used || "DeepSeek"} Diagnosis`
          : "Client Pixel-Delta SceneDetect v2.2",
      metrics_disclaimer: isVision
        ? "切点由浏览器采样估算；四段解读分别基于一张关键帧，不代表完整视频或音频。"
        : "镜头数、切镜时间戳与主色调均由浏览器端间隔采样估算；点击任意轨道或切镜点可直接跳转核验原片。",
    },
    palette: { bg: "#0B0B0D", accent: "#EBE0CC", secondary: "#34D399", surface: "#151519" },
    media: {
      video_url: objectUrl,
      poster_url: scan.keyframes[0] || "",
      file_kb: 0,
    },
    observations: {
      description: isVision
        ? "浏览器实测切镜指标 + 多模态视觉模型真实读帧观测"
        : "浏览器端间隔采样估算的客观视听指标",
      shot_count: scan.shotCount,
      avg_shot_duration_sec: scan.avgShotSec,
      detected_cuts_sec: scan.cutsSec,
      detector_engine: isVision
        ? `Browser Canvas Pixel-Delta + ${llmAnalysis?._model_used || "doubao-seed-2-1-pro"}`
        : "Browser Canvas Pixel-Delta Scene Detector",
      first_3s_visual:
        llmAnalysis?.first_3s_visual ||
        `全片采样主色调倾向「${scan.dominantTone}」，共检测到 ${
          scan.cutsSec.filter((c) => c > 0 && c <= 3).length
        } 个开场镜头切点`,
      visual_style:
        Array.isArray(llmAnalysis?.visual_style) && llmAnalysis.visual_style.length > 0
          ? llmAnalysis.visual_style
          : [scan.dominantTone, "外部真实参考画面"],
      audio_facts: {
        analysis_status: "not_analyzed",
        speech_pace: "未分析",
        has_voiceover: null,
        bgm_tempo: "未分析",
        sound_effects: ["未分析"],
      },
      caption_style: "未分析（未接入字幕识别）",
    },
    inferences: {
      description: isVision
        ? `由 ${llmAnalysis?._model_used || "Doubao Seed 2.1 Pro"} 结合 4 张真实关键帧与切镜节奏生成`
        : llmAnalysis
          ? "由实时 LLM 结合浏览器实测切镜统计生成的结构诊断"
          : "基于实测切镜节奏自动生成的四段结构骨架",
      hook_mechanism: {
        type: llmAnalysis?.hook_type || (scan.avgShotSec <= 2.6 ? "高密度快切开场钩子" : "稳节奏渐进式引入"),
        explanation:
          llmAnalysis?.hook_explanation ||
          `实测该片全长 ${dur}s、共 ${scan.shotCount} 镜（平均 ${scan.avgShotSec}s/镜），主视觉为「${scan.dominantTone}」，可直接将其真实切镜节奏注入 Creative Composer 复刻新主题。`,
        evidence_timestamps: [scan.windows[0].sample.toFixed(2) + "s"],
        confidence: null,
      },
      emotional_arc: llmAnalysis?.emotional_arc || "首帧吸引 → 情境代入 → 核心展示 → 收口转化",
      target_audience: ["结合当前创作项目设定"],
      performance_hypothesis:
        llmAnalysis?.performance_hypothesis ||
        "该外部视频的真实切镜节奏已提取完成，可作为「节奏基因」或「叙事基因」直接用于生成新分镜与浏览器成片。",
      confidence_overall: null,
    },
    narrative_segments: [
      {
        stage: "Hook",
        label_zh: "开头抓人",
        start_sec: 0,
        end_sec: s1,
        visual_summary: summaries[0] || `开场 ${s1}s 区间（主影调：${scan.dominantTone}）`,
        transcript: "未分析（未接入语音转录，需 ASR 后才能给出原台词）",
        structural_role: roles[0] || "建立首帧吸引力",
        replaceable_elements: ["原片产品主体", "具体开场话术"],
        core_skeleton_to_keep: [`实测前 ${s1}s 开场节奏`, "首帧信息聚焦"],
        keyframe_url: scan.keyframes[0],
      },
      {
        stage: "Context",
        label_zh: "铺垫痛点",
        start_sec: s1,
        end_sec: s2,
        visual_summary: summaries[1] || `中前段铺垫区间（${s1}s–${s2}s）`,
        transcript: "（原片痛点或场景铺陈区间，支持直接点击左侧核验原片并一键重构）",
        structural_role: roles[1] || "铺陈具体痛点",
        replaceable_elements: ["痛点细节与场景"],
        core_skeleton_to_keep: [`实测平均 ${scan.avgShotSec}s/镜切镜节奏`],
        keyframe_url: scan.keyframes[1],
      },
      {
        stage: "Reveal",
        label_zh: "展示主角",
        start_sec: s2,
        end_sec: s3,
        visual_summary: summaries[2] || `主核心演示区间（${s2}s–${s3}s）`,
        transcript: "（原片核心功能或产品展示区间，复刻时全量替换为你的新产品界面与卖点）",
        structural_role: roles[2] || "展示核心解法",
        replaceable_elements: ["演示界面", "核心功能卖点"],
        core_skeleton_to_keep: ["主展示段时长占比", "清晰结果呈现"],
        keyframe_url: scan.keyframes[2],
      },
      {
        stage: "Ending",
        label_zh: "收尾引导",
        start_sec: s3,
        end_sec: dur,
        visual_summary: summaries[3] || `结尾落版区间（${s3}s–${dur}s）`,
        transcript: "（原片结尾引导与品牌落版区间）",
        structural_role: roles[3] || "收口引导转化",
        replaceable_elements: ["行动引导话术", "品牌落版"],
        core_skeleton_to_keep: ["短平快收口结构"],
        keyframe_url: scan.keyframes[3],
      },
    ],
    reusability: {
      production_difficulty: "low",
      can_render_without_paid_video_model: true,
      template_ready: true,
      compliance_notes: ["外部视频仅抽取客观节奏与结构骨架，复刻时主体画面与台词整体替换为原创内容"],
    },
  };
}
