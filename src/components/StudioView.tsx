"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { runComplianceGate } from "@/lib/compliance";
import {
  buildStructuredFallback,
  buildSvmlFromSegments,
  DIMENSION_META,
  generateVariantWithLLM,
} from "@/lib/recreate-engine";
import type {
  CreativeDNA,
  CreativeProject,
  DimensionConfig,
  ExtractedHookNote,
  GeneratedSegment,
  NarrativeSegment,
  RecreateResult,
} from "@/lib/types";
import {
  ArrowRight,
  Check,
  Copy,
  Download,
  Film,
  History,
  Image as ImageIcon,
  Layers,
  Loader2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Scissors,
  Sparkles,
  Upload,
  Volume2,
  VolumeX,
} from "lucide-react";
import { formatTimecode, TierBadge } from "./Badges";
import { CanvasPreviewPlayer, VisualStyleKey } from "./CanvasPreviewPlayer";

export type StudioMode = "anatomy" | "workbench";

interface StudioViewProps {
  corpus: CreativeDNA[];
  selectedVideo: CreativeDNA;
  activeProject: CreativeProject;
  initialMode: StudioMode;
  uploadScanningPct: number | null;
  onSelectVideo: (item: CreativeDNA) => void;
  onUpdateProject: (updated: CreativeProject) => void;
  onImportLocalVideo: (file: File) => void;
}

interface ShotVersion {
  version: number;
  segment: GeneratedSegment;
  model: string;
  note: string;
}

interface ShotAiFrame {
  dataUri: string;
  imageUrl: string;
  model: string;
}

interface ShotAiVideo {
  taskId: string;
  status: "queued" | "running" | "succeeded" | "failed";
  mode: "image_to_video" | "text_to_video";
  model: string;
  videoUrl: string | null;
  error: string | null;
}

const TEXT_MODEL_OPTIONS = [
  { id: "deepseek-chat", label: "DeepSeek Chat (已就绪)" },
  { id: "deepseek-v4-1-flash-261017", label: "DeepSeek V4.1 Flash (方舟)" },
  { id: "doubao-seed-2-1-pro-260915", label: "Doubao Seed 2.1 Pro (方舟)" },
  { id: "kimi-k3-1-pro-261024", label: "Kimi K3.1 Pro (方舟)" },
  { id: "glm-5-4-261123", label: "GLM 5.4 (方舟)" },
] as const;

const IMAGE_MODEL_OPTIONS = [
  { id: "doubao-seedream-5-5-261028", label: "Seedream 5.5 旗舰 (已就绪)" },
  { id: "doubao-seedream-5-0-flash-260915", label: "Seedream 5.0 Flash (方舟)" },
] as const;

const VIDEO_MODEL_OPTIONS = [
  { id: "doubao-seedance-2-5-flash-261115", label: "Seedance 2.5 Flash (方舟)" },
  { id: "doubao-seedance-2-5-260628", label: "Seedance 2.5 Pro (方舟)" },
] as const;

export function StudioView({
  corpus,
  selectedVideo,
  activeProject,
  initialMode,
  uploadScanningPct,
  onSelectVideo,
  onUpdateProject,
  onImportLocalVideo,
}: StudioViewProps) {
  const [mode, setMode] = useState<StudioMode>(initialMode);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Mode 01 (Anatomy) player states
  const [anatomyTime, setAnatomyTime] = useState(0);
  const [anatomyPlaying, setAnatomyPlaying] = useState(false);
  const [anatomyMuted, setAnatomyMuted] = useState(true);
  const [rightTab, setRightTab] = useState<"facts" | "inferences">("facts");
  const [toastMsg, setToastMsg] = useState("");

  // Mode 02 (AI-Native Workbench L3-L5) states
  const [previewTime, setPreviewTime] = useState(0);
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [selectedShotIdx, setSelectedShotIdx] = useState(0);
  const [shotInstruction, setShotInstruction] = useState("");
  const [isGeneratingAll, setIsGeneratingAll] = useState(false);
  const [isRegeningShot, setIsRegeningShot] = useState(false);
  const [shotHistory, setShotHistory] = useState<Record<number, ShotVersion[]>>({});
  const [showSvmlDrawer, setShowSvmlDrawer] = useState(false);
  const [showDimLocks, setShowDimLocks] = useState(false);
  const [copiedSvml, setCopiedSvml] = useState(false);

  // Optional BYOK override (Cloudflare already has live DeepSeek + Volcengine Ark secrets configured!)
  const [selectedTextModel, setSelectedTextModel] = useState<string>("deepseek-chat");
  const [selectedImageModel, setSelectedImageModel] = useState<string>("doubao-seedream-5-5-261028");
  const [selectedVideoModel, setSelectedVideoModel] = useState<string>("doubao-seedance-2-5-flash-261115");
  const [shotFrames, setShotFrames] = useState<Record<number, ShotAiFrame>>({});
  const [shotVideos, setShotVideos] = useState<Record<number, ShotAiVideo>>({});
  const [generatingFrameIdx, setGeneratingFrameIdx] = useState<number | null>(null);
  const [submittingVideoIdx, setSubmittingVideoIdx] = useState<number | null>(null);
  const pollTimersRef = useRef<Record<number, ReturnType<typeof setInterval>>>({});

  const [showByok, setShowByok] = useState(false);
  const [byokKey, setByokKey] = useState("");
  const [byokBaseUrl, setByokBaseUrl] = useState("https://api.deepseek.com/v1");
  const [byokModel, setByokModel] = useState("deepseek-chat");

  useEffect(() => {
    const timers = pollTimersRef.current;
    return () => {
      Object.values(timers).forEach((t) => clearInterval(t));
    };
  }, []);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    setAnatomyTime(0);
    setAnatomyPlaying(false);
    const v = videoRef.current;
    if (v) {
      v.pause();
      v.currentTime = 0;
    }
  }, [selectedVideo.video_id]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(""), 2800);
  };

  // --- Anatomy Player Controls ---
  const seekAnatomy = (sec: number, autoPlay = true) => {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = Math.min(Math.max(0, sec), selectedVideo.meta.duration_sec);
    setAnatomyTime(v.currentTime);
    if (autoPlay) {
      v.play()
        .then(() => setAnatomyPlaying(true))
        .catch(() => {});
    }
  };

  const toggleAnatomyPlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play()
        .then(() => setAnatomyPlaying(true))
        .catch(() => {});
    } else {
      v.pause();
      setAnatomyPlaying(false);
    }
  };

  const parseStartSec = (tsRange: string): number => {
    const match = tsRange.match(/^(\d{2}):(\d{2})/);
    if (!match) return 0;
    return Number(match[1]) * 60 + Number(match[2]);
  };

  const activeAnatomyStage: NarrativeSegment =
    selectedVideo.narrative_segments.find(
      (s) => anatomyTime >= s.start_sec && anatomyTime < s.end_sec
    ) || selectedVideo.narrative_segments[0];

  const extractStageToProject = (seg: NarrativeSegment) => {
    const note: ExtractedHookNote = {
      id: `ext_${Date.now()}`,
      source_video_id: selectedVideo.video_id,
      source_title: selectedVideo.meta.title,
      stage: seg.stage,
      timestamp: `${formatTimecode(seg.start_sec)}–${formatTimecode(seg.end_sec)}`,
      skeleton: seg.core_skeleton_to_keep.join(" + "),
      transcript: seg.transcript,
    };
    const exists = activeProject.extracted_elements.some(
      (e) => e.source_video_id === note.source_video_id && e.stage === note.stage
    );
    if (exists) {
      showToast(`该结构块已在项目「${activeProject.name}」中`);
      return;
    }
    onUpdateProject({
      ...activeProject,
      status: activeProject.status === "draft" ? "anatomized" : activeProject.status,
      reference_video_id: selectedVideo.video_id,
      extracted_elements: [note, ...activeProject.extracted_elements],
      updated_at: new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" }),
    });
    showToast(`已将「${seg.label_zh}」骨架提取至当前项目`);
  };

  // --- Workbench A × B × C Reference Sources ---
  const narrativeSrc = useMemo(
    () =>
      (selectedVideo.video_id === activeProject.composer.narrative_source_id ? selectedVideo : null) ||
      corpus.find((c) => c.video_id === activeProject.composer.narrative_source_id) ||
      corpus[0],
    [corpus, selectedVideo, activeProject.composer.narrative_source_id]
  );

  const visualSrc = useMemo(
    () =>
      corpus.find((c) => c.video_id === activeProject.composer.visual_source_id) ||
      corpus[5] ||
      corpus[0],
    [corpus, activeProject.composer.visual_source_id]
  );

  const pacingSrc = useMemo(
    () =>
      (selectedVideo.video_id === activeProject.composer.pacing_source_id ? selectedVideo : null) ||
      corpus.find((c) => c.video_id === activeProject.composer.pacing_source_id) ||
      corpus[3] ||
      corpus[0],
    [corpus, selectedVideo, activeProject.composer.pacing_source_id]
  );

  const visualStyleKey: VisualStyleKey =
    (visualSrc.creative_style?.key as VisualStyleKey) || "product_reveal";
  const visualStyleLabel = visualSrc.creative_style?.label || "产品揭幕";

  // Active storyboard synced to project
  const storyboard: RecreateResult = useMemo(() => {
    if (activeProject.storyboard) return activeProject.storyboard;
    return buildStructuredFallback({
      source: narrativeSrc,
      productName: activeProject.product_name,
      targetAudience: activeProject.target_audience,
      corePain: activeProject.core_pain,
      coreBenefit: activeProject.core_benefit,
      visualTone: `${visualStyleLabel} · ${activeProject.visual_tone}`,
      dimensions: activeProject.dimensions,
    });
  }, [activeProject, narrativeSrc, visualStyleLabel]);

  const currentShot = storyboard.segments[selectedShotIdx] || storyboard.segments[0];
  const totalWorkbenchDur = storyboard.segments[storyboard.segments.length - 1]?.end_sec || 24;

  const liveCompliance = useMemo(() => {
    const origCombined = narrativeSrc.narrative_segments.map((s) => s.transcript).join(" ");
    return runComplianceGate(storyboard.segments, origCombined);
  }, [storyboard.segments, narrativeSrc]);

  const liveSvml = useMemo(() => {
    return buildSvmlFromSegments(
      narrativeSrc,
      {
        source: narrativeSrc,
        productName: activeProject.product_name,
        targetAudience: activeProject.target_audience,
        corePain: activeProject.core_pain,
        coreBenefit: activeProject.core_benefit,
        visualTone: `${visualStyleLabel} (${visualSrc.creative_style?.visual_signature || ""}) · ${pacingSrc.observations.avg_shot_duration_sec}s/镜`,
        dimensions: activeProject.dimensions,
      },
      storyboard.segments
    );
  }, [narrativeSrc, visualSrc, pacingSrc, visualStyleLabel, activeProject, storyboard.segments]);

  const updateComposer = (
    field: "narrative_source_id" | "visual_source_id" | "pacing_source_id",
    id: string
  ) => {
    const nextComposer = { ...activeProject.composer, [field]: id };
    // Immediately re-scale storyboard stage timings when Reference C (Pacing) changes so timeline visibly reacts!
    let nextStoryboard = activeProject.storyboard;
    if (field === "pacing_source_id" && nextStoryboard) {
      const targetPacing =
        (selectedVideo.video_id === id ? selectedVideo : corpus.find((c) => c.video_id === id)) ||
        pacingSrc;
      const newDur = targetPacing.meta.duration_sec;
      const oldDur = nextStoryboard.segments[nextStoryboard.segments.length - 1]?.end_sec || 24;
      const ratio = newDur / Math.max(1, oldDur);
      nextStoryboard = {
        ...nextStoryboard,
        segments: nextStoryboard.segments.map((s) => ({
          ...s,
          start_sec: Math.round(s.start_sec * ratio * 10) / 10,
          end_sec: Math.round(s.end_sec * ratio * 10) / 10,
        })),
      };
    }

    onUpdateProject({
      ...activeProject,
      status: activeProject.status === "draft" ? "composed" : activeProject.status,
      composer: nextComposer,
      storyboard: nextStoryboard,
      updated_at: new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" }),
    });
  };

  const toggleDimension = (key: keyof DimensionConfig, val: "keep" | "reconstruct") => {
    onUpdateProject({
      ...activeProject,
      dimensions: { ...activeProject.dimensions, [key]: val },
    });
  };

  // --- Full 4-Shot Generation via Live DeepSeek (/api/recreate) ---
  const generateFullStoryboard = async () => {
    setIsGeneratingAll(true);
    const composedVisualTone = `${visualStyleLabel}（${visualSrc.creative_style?.visual_signature || ""}），参考节奏 ${pacingSrc.observations.avg_shot_duration_sec}s/镜`;

    const payload = {
      source_video_id: narrativeSrc.video_id,
      productName: activeProject.product_name,
      targetAudience: activeProject.target_audience,
      corePain: activeProject.core_pain,
      coreBenefit: activeProject.core_benefit,
      visualTone: composedVisualTone,
      dimensions: activeProject.dimensions,
      model: selectedTextModel,
      byok: byokKey.trim()
        ? { apiKey: byokKey.trim(), baseUrl: byokBaseUrl.trim(), model: byokModel.trim() }
        : undefined,
    };

    let nextRes: RecreateResult | null = null;
    try {
      const resp = await fetch("/api/recreate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (resp.ok) nextRes = (await resp.json()) as RecreateResult;
    } catch {
      // ignore
    }

    if (!nextRes && byokKey.trim()) {
      try {
        nextRes = await generateVariantWithLLM(
          {
            source: narrativeSrc,
            productName: payload.productName,
            targetAudience: payload.targetAudience,
            corePain: payload.corePain,
            coreBenefit: payload.coreBenefit,
            visualTone: payload.visualTone,
            dimensions: payload.dimensions,
          },
          { apiKey: byokKey.trim(), baseUrl: byokBaseUrl.trim(), model: byokModel.trim() }
        );
      } catch {
        // fallback below
      }
    }

    if (!nextRes) {
      nextRes = buildStructuredFallback({
        source: narrativeSrc,
        productName: payload.productName,
        targetAudience: payload.targetAudience,
        corePain: payload.corePain,
        coreBenefit: payload.coreBenefit,
        visualTone: payload.visualTone,
        dimensions: payload.dimensions,
      });
    }

    // Align segment total duration to Reference C pacing source
    const targetDur = pacingSrc.meta.duration_sec;
    const rawDur = nextRes.segments[nextRes.segments.length - 1]?.end_sec || 24;
    const scale = targetDur / Math.max(1, rawDur);
    nextRes = {
      ...nextRes,
      segments: nextRes.segments.map((s) => ({
        ...s,
        start_sec: Math.round(s.start_sec * scale * 10) / 10,
        end_sec: Math.round(s.end_sec * scale * 10) / 10,
      })),
    };

    onUpdateProject({
      ...activeProject,
      status: "storyboard_ready",
      storyboard: nextRes,
      updated_at: new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" }),
    });
    setShotHistory({});
    setPreviewTime(0);
    setIsGeneratingAll(false);
    showToast(
      nextRes.engine === "live_llm"
        ? `已由实时 DeepSeek (${nextRes.model_used}) 按 A×B×C 配方生成全新 4 镜方案`
        : "已按 A×B×C 配方生成全新 4 镜方案"
    );
  };

  // --- L5 Single-Shot Regeneration with v1 / v2 Version History (Live DeepSeek!) ---
  const regenerateSingleShot = async () => {
    setIsRegeningShot(true);
    const idx = selectedShotIdx;
    const prevSeg = storyboard.segments[idx];

    // Snapshot v1 if first regeneration for this shot
    const existing = shotHistory[idx] || [
      { version: 1, segment: prevSeg, model: storyboard.model_used, note: "初始版本" },
    ];

    let nextSeg: GeneratedSegment | null = null;
    let usedModel = "deepseek-chat";

    try {
      const resp = await fetch("/api/regenerate-shot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          segment: prevSeg,
          productName: activeProject.product_name,
          targetAudience: activeProject.target_audience,
          visualStyle: `${visualStyleLabel} (${visualSrc.creative_style?.visual_signature || ""})`,
          instruction: shotInstruction.trim() || "强化第一秒画面与句式张力，精简字数、提升科技高级感",
          referenceSource: `Ref A (${narrativeSrc.video_id}) + Ref B (${visualStyleLabel}) + Ref C (${pacingSrc.observations.avg_shot_duration_sec}s/镜)`,
          model: selectedTextModel,
          byok: byokKey.trim()
            ? { apiKey: byokKey.trim(), baseUrl: byokBaseUrl.trim(), model: byokModel.trim() }
            : undefined,
        }),
      });
      if (resp.ok) {
        const data = (await resp.json()) as {
          segment?: GeneratedSegment;
          model_used?: string;
        };
        if (data.segment) {
          nextSeg = data.segment;
          usedModel = data.model_used || "deepseek-chat";
        }
      }
    } catch {
      // fallback below
    }

    if (!nextSeg) {
      nextSeg = {
        ...prevSeg,
        visual_direction: `【v${existing.length + 1} · ${visualStyleLabel}】${prevSeg.visual_direction}`,
        new_transcript: `${activeProject.product_name}：${shotInstruction.trim() || "更直接地把痛点压缩在 3 秒内讲透"}，让${activeProject.target_audience}一眼看懂价值。`,
      };
      usedModel = "MOTIF-Local-Refiner";
    }

    const newVer: ShotVersion = {
      version: existing.length + 1,
      segment: nextSeg,
      model: usedModel,
      note: shotInstruction.trim() || "强化节奏与表达",
    };

    const updatedHistory = [...existing, newVer];
    setShotHistory((prev) => ({ ...prev, [idx]: updatedHistory }));

    const nextSegments = storyboard.segments.map((s, i) => (i === idx ? nextSeg! : s));
    onUpdateProject({
      ...activeProject,
      storyboard: { ...storyboard, segments: nextSegments },
      updated_at: new Date().toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" }),
    });
    setShotInstruction("");
    setIsRegeningShot(false);
    showToast(`镜头 0${idx + 1} 已生成 v${newVer.version}（${usedModel}），可点击版本标签随时对比切换`);
  };

  const applyShotVersion = (idx: number, ver: ShotVersion) => {
    const nextSegments = storyboard.segments.map((s, i) => (i === idx ? ver.segment : s));
    onUpdateProject({
      ...activeProject,
      storyboard: { ...storyboard, segments: nextSegments },
    });
    showToast(`已切换镜头 0${idx + 1} 至 v${ver.version}`);
  };

  // --- Volcengine Ark Seedream 5.5 / 5.0 Flash: Generate Real Cinema Frame for Selected Shot ---
  const generateShotFrame = async (idx: number) => {
    const seg = storyboard.segments[idx];
    if (!seg) return;
    setGeneratingFrameIdx(idx);
    try {
      const resp = await fetch("/api/generate-frame", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productName: activeProject.product_name,
          visualStyle: `${visualStyleLabel} (${visualSrc.creative_style?.visual_signature || ""})`,
          visualDirection: seg.visual_direction,
          transcript: seg.new_transcript,
          stage: `${seg.stage} (${seg.label_zh})`,
          model: selectedImageModel,
        }),
      });
      const data = (await resp.json()) as {
        data_uri?: string;
        image_url?: string;
        model_used?: string;
        error?: string;
      };
      if (!resp.ok || (!data.data_uri && !data.image_url)) {
        showToast(`生图失败：${data.error || "请稍后重试"}`);
        return;
      }
      setShotFrames((prev) => ({
        ...prev,
        [idx]: {
          dataUri: data.data_uri || data.image_url || "",
          imageUrl: data.image_url || data.data_uri || "",
          model: data.model_used || selectedImageModel,
        },
      }));
      setPreviewTime(seg.start_sec + 0.08);
      showToast(`镜头 0${idx + 1} 已由 ${data.model_used || selectedImageModel} 生成实景画帧并载入画布`);
    } catch {
      showToast("生图请求异常，请检查网络后重试");
    } finally {
      setGeneratingFrameIdx(null);
    }
  };

  // --- Volcengine Ark Seedance 2.5 Flash / Pro: Async Real AI Video (I2V if Seedream frame exists, else T2V) ---
  const generateShotVideo = async (idx: number) => {
    const seg = storyboard.segments[idx];
    if (!seg) return;
    setSubmittingVideoIdx(idx);

    if (pollTimersRef.current[idx]) {
      clearInterval(pollTimersRef.current[idx]);
      delete pollTimersRef.current[idx];
    }

    const existingFrame = shotFrames[idx];
    const firstFrameUrl = existingFrame?.imageUrl || existingFrame?.dataUri || undefined;

    try {
      const resp = await fetch("/api/generate-video", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productName: activeProject.product_name,
          visualStyle: `${visualStyleLabel} (${visualSrc.creative_style?.visual_signature || ""})`,
          visualDirection: seg.visual_direction,
          transcript: seg.new_transcript,
          stage: `${seg.stage} (${seg.label_zh})`,
          firstFrameUrl,
          duration: 5,
          generateAudio: true,
          model: selectedVideoModel,
        }),
      });
      const data = (await resp.json()) as {
        task_id?: string;
        status?: string;
        mode?: "image_to_video" | "text_to_video";
        model_used?: string;
        error?: string;
      };
      if (!resp.ok || !data.task_id) {
        showToast(`视频任务提交失败：${data.error || "请稍后重试"}`);
        return;
      }

      const taskId = data.task_id;
      const modeLabel = data.mode === "image_to_video" ? "首帧图生视频" : "文生视频";
      setShotVideos((prev) => ({
        ...prev,
        [idx]: {
          taskId,
          status: "queued",
          mode: data.mode || "text_to_video",
          model: data.model_used || selectedVideoModel,
          videoUrl: null,
          error: null,
        },
      }));
      showToast(`已提交 ${data.model_used || selectedVideoModel} ${modeLabel}任务，正在自动轮询渲染进度...`);

      let pollCount = 0;
      pollTimersRef.current[idx] = setInterval(async () => {
        pollCount += 1;
        if (pollCount > 45) {
          clearInterval(pollTimersRef.current[idx]);
          delete pollTimersRef.current[idx];
          return;
        }
        try {
          const pollResp = await fetch(`/api/generate-video?id=${encodeURIComponent(taskId)}`);
          if (!pollResp.ok) return;
          const pData = (await pollResp.json()) as {
            status?: string;
            video_url?: string | null;
            error?: string | null;
          };
          const st = (pData.status || "running") as ShotAiVideo["status"];
          setShotVideos((prev) => {
            const cur = prev[idx];
            if (!cur || cur.taskId !== taskId) return prev;
            return {
              ...prev,
              [idx]: {
                ...cur,
                status: st,
                videoUrl: pData.video_url || cur.videoUrl,
                error: pData.error || null,
              },
            };
          });
          if (st === "succeeded" || st === "failed") {
            clearInterval(pollTimersRef.current[idx]);
            delete pollTimersRef.current[idx];
            if (st === "succeeded") {
              showToast(`镜头 0${idx + 1} 的 Seedance 2.5 真 AI 视频已渲染完成！`);
            }
          }
        } catch {
          // keep polling
        }
      }, 4000);
    } catch {
      showToast("视频任务提交失败，请重试");
    } finally {
      setSubmittingVideoIdx(null);
    }
  };

  const shotImageDataUris = useMemo(() => {
    const out: Record<number, string> = {};
    Object.entries(shotFrames).forEach(([k, v]) => {
      if (v?.dataUri) out[Number(k)] = v.dataUri;
    });
    return out;
  }, [shotFrames]);

  const updateShotField = (idx: number, field: "visual_direction" | "new_transcript", val: string) => {
    const nextSegments = storyboard.segments.map((s, i) => (i === idx ? { ...s, [field]: val } : s));
    onUpdateProject({
      ...activeProject,
      storyboard: { ...storyboard, segments: nextSegments },
    });
  };

  const selectShotAndJump = (idx: number) => {
    setSelectedShotIdx(idx);
    const target = storyboard.segments[idx];
    if (target) {
      setPreviewTime(target.start_sec + 0.05);
    }
  };

  const copySvml = async () => {
    try {
      await navigator.clipboard.writeText(liveSvml);
      setCopiedSvml(true);
      setTimeout(() => setCopiedSvml(false), 1800);
    } catch {
      // ignore
    }
  };

  const downloadSvml = () => {
    const blob = new Blob([liveSvml], { type: "application/xml" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${activeProject.id}.svml`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const anatomyPlayheadPct = Math.min(
    100,
    Math.max(0, (anatomyTime / Math.max(0.1, selectedVideo.meta.duration_sec)) * 100)
  );
  const workbenchPlayheadPct = Math.min(
    100,
    Math.max(0, (previewTime / Math.max(0.1, totalWorkbenchDur)) * 100)
  );

  const curVersions = shotHistory[selectedShotIdx] || [];

  return (
    <div className="space-y-6">
      {/* Studio Top Bar */}
      <header className="flex flex-col justify-between gap-4 border-b border-white/8 pb-4 lg:flex-row lg:items-center">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="font-mono-tech text-[11px] uppercase tracking-[0.16em] text-[#ebe0cc]">
            MOTIF / STUDIO
          </span>
          <span className="text-white/20" aria-hidden="true">/</span>
          <span className="text-[14px] font-semibold text-[#f5f4f0]">{activeProject.name}</span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-white/10 bg-[#121216] p-1">
          {(
            [
              { id: "workbench", label: "AI 创作工作台（组合 · 预览 · 重生成）", icon: Layers },
              { id: "anatomy", label: "参考视频解剖台（3栏 · 4轨）", icon: Scissors },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={active}
                onClick={() => setMode(tab.id)}
                className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3.5 text-[12px] font-medium ${
                  active ? "bg-[#ebe0cc] text-[#111113]" : "text-[#a1a1a8] hover:text-[#f5f4f0]"
                }`}
              >
                <Icon className="size-3.5" aria-hidden="true" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </header>

      {uploadScanningPct !== null && (
        <div className="rounded-xl border border-[#ebe0cc]/30 bg-[#121216] px-4 py-2.5 text-[12.5px] text-[#ebe0cc]">
          正在浏览器内逐帧计算像素帧差切镜点并调用 Doubao Seed 2.1 Pro 多模态视觉读帧（{uploadScanningPct}%）...
        </div>
      )}

      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border border-[#ebe0cc]/30 bg-[#ebe0cc]/10 px-4 py-2.5 text-[12.5px] text-[#ebe0cc]"
        >
          {toastMsg}
        </div>
      )}

      {/* =====================================================================
          MODE 02 (DEFAULT WORKBENCH): AI-NATIVE L3-L5 STUDIO
          Left References (A/B/C) | Center Live Preview & Storyboard | Right Shot Inspector (Regen + v1/v2)
         ===================================================================== */}
      {mode === "workbench" && (
        <div className="space-y-5">
          {/* Top Compliance & Project Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/8 bg-[#121216] px-4 py-3 text-[12px]">
            <div className="flex flex-wrap items-center gap-3">
              <span
                className={`inline-flex items-center gap-1.5 font-medium ${
                  liveCompliance.passed ? "text-[#34d399]" : "text-[#f87171]"
                }`}
              >
                <span
                  className={`size-2 rounded-full ${
                    liveCompliance.passed ? "bg-[#34d399]" : "bg-[#f87171]"
                  }`}
                />
                {liveCompliance.passed
                  ? "合规与版权门禁 PASS"
                  : `门禁阻断（命中 ${liveCompliance.issues.length} 项高敏风险）`}
              </span>
              <span className="font-mono-tech text-[11px] text-[#8a8a93]">
                原台词重合 {liveCompliance.transcript_overlap_pct}% (≤35%) · 配方：{visualStyleLabel} × {pacingSrc.observations.avg_shot_duration_sec}s/镜
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="选择脚本推理模型"
                value={selectedTextModel}
                onChange={(e) => setSelectedTextModel(e.target.value)}
                className="h-8 rounded-md border border-white/12 bg-[#0b0b0d] px-2 text-[11.5px] text-[#d4d4d8]"
              >
                {TEXT_MODEL_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setShowDimLocks((s) => !s)}
                className="rounded-md border border-white/12 px-2.5 py-1 text-[11.5px] text-[#a1a1a8] hover:text-[#f5f4f0]"
              >
                {showDimLocks ? "收起维度锁" : "8 维保留/重构锁"}
              </button>
              <button
                type="button"
                onClick={() => setShowSvmlDrawer((s) => !s)}
                className="rounded-md border border-white/12 px-2.5 py-1 text-[11.5px] text-[#a1a1a8] hover:text-[#f5f4f0]"
              >
                {showSvmlDrawer ? "收起 SVML" : "查看/导出 SVML"}
              </button>
              <button
                type="button"
                disabled={isGeneratingAll}
                onClick={generateFullStoryboard}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#ebe0cc] px-3.5 text-[12px] font-semibold text-[#111113] hover:bg-[#f5ecdc] disabled:opacity-50"
              >
                {isGeneratingAll ? <RefreshCw className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}
                {isGeneratingAll ? "正在按配方生成..." : "按配方重生成全片"}
              </button>
            </div>
          </div>

          {!liveCompliance.passed && (
            <div className="rounded-xl border-l-2 border-[#f87171] bg-[#121216] px-4 py-3 text-[12px] text-[#f87171]">
              {liveCompliance.issues.map((iss, i) => (
                <div key={i}>
                  [{iss.stage}] {iss.term} — 建议：{iss.suggestion}
                </div>
              ))}
            </div>
          )}

          {/* Optional Collapsible 8-Dimension Policy Bar */}
          {showDimLocks && (
            <div className="studio-surface grid gap-2 rounded-2xl p-4 sm:grid-cols-2 lg:grid-cols-4">
              {DIMENSION_META.map((dim) => {
                const val = activeProject.dimensions[dim.key];
                return (
                  <div key={dim.key} className="flex items-center justify-between rounded-lg bg-[#0b0b0d] px-3 py-2 text-[11.5px]">
                    <span className="text-[#d4d4d8]">{dim.label}</span>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => toggleDimension(dim.key, "keep")}
                        className={`rounded px-2 py-0.5 ${val === "keep" ? "bg-[#ebe0cc] font-semibold text-[#111113]" : "text-[#6e6e76]"}`}
                      >
                        保留
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleDimension(dim.key, "reconstruct")}
                        className={`rounded px-2 py-0.5 ${val === "reconstruct" ? "bg-white/15 text-[#f5f4f0]" : "text-[#6e6e76]"}`}
                      >
                        重构
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* 3-Column AI-Native Studio (Matching Review Mockup!) */}
          <div className="grid items-start gap-4 lg:grid-cols-[260px_1fr_320px] xl:grid-cols-[276px_1fr_340px]">
            {/* LEFT COLUMN: REFERENCES (A Narrative × B Visual × C Pacing) */}
            <section aria-label="多参考基因源" className="studio-surface space-y-4 rounded-2xl p-4">
              <div className="flex items-baseline justify-between">
                <h2 className="font-mono-tech text-[11px] uppercase tracking-[0.14em] text-[#8a8a93]">
                  REFERENCES · 基因源
                </h2>
                <span className="text-[10.5px] text-[#ebe0cc]">切换即变画布</span>
              </div>

              {/* Ref A: Narrative */}
              <div className="space-y-1.5 rounded-xl border border-white/8 bg-[#0b0b0d] p-2.5">
                <div className="flex items-center gap-2.5">
                  <img
                    src={narrativeSrc.media.poster_url || "/posters/motif_001.jpg"}
                    alt="参考 A"
                    className="h-12 w-10 shrink-0 rounded object-cover"
                  />
                  <div className="min-w-0">
                    <div className="font-mono-tech text-[10px] text-[#ebe0cc]">参考 A · 叙事结构</div>
                    <div className="truncate text-[11.5px] font-medium text-[#f5f4f0]">
                      {narrativeSrc.inferences.hook_mechanism.type}
                    </div>
                  </div>
                </div>
                <select
                  aria-label="选择参考 A 叙事结构"
                  value={activeProject.composer.narrative_source_id}
                  onChange={(e) => updateComposer("narrative_source_id", e.target.value)}
                  className="w-full rounded-md border border-white/10 bg-[#121216] px-2 py-1 text-[11.5px] text-[#d4d4d8]"
                >
                  {selectedVideo.provenance?.asset_nature === "user_upload" && (
                    <option value={selectedVideo.video_id}>{selectedVideo.meta.title}</option>
                  )}
                  {corpus.map((c) => (
                    <option key={c.video_id} value={c.video_id}>
                      {c.inferences.hook_mechanism.type} · {c.meta.title.slice(0, 10)}
                    </option>
                  ))}
                </select>
              </div>

              {/* Ref B: Visual Language (6 Distinct Engines!) */}
              <div className="space-y-1.5 rounded-xl border border-white/8 bg-[#0b0b0d] p-2.5">
                <div className="flex items-center gap-2.5">
                  <img
                    src={visualSrc.media.poster_url}
                    alt="参考 B"
                    className="h-12 w-10 shrink-0 rounded object-cover"
                  />
                  <div className="min-w-0">
                    <div className="font-mono-tech text-[10px] text-[#ebe0cc]">参考 B · 视觉语言</div>
                    <div className="truncate text-[11.5px] font-medium text-[#f5f4f0]">
                      {visualStyleLabel} · {visualSrc.creative_style?.visual_signature}
                    </div>
                  </div>
                </div>
                <select
                  aria-label="选择参考 B 视觉语言"
                  value={activeProject.composer.visual_source_id}
                  onChange={(e) => updateComposer("visual_source_id", e.target.value)}
                  className="w-full rounded-md border border-white/10 bg-[#121216] px-2 py-1 text-[11.5px] text-[#d4d4d8]"
                >
                  {corpus.map((c) => (
                    <option key={c.video_id} value={c.video_id}>
                      [{c.creative_style?.label}] {c.creative_style?.visual_signature}
                    </option>
                  ))}
                </select>
              </div>

              {/* Ref C: Pacing & Rhythm */}
              <div className="space-y-1.5 rounded-xl border border-white/8 bg-[#0b0b0d] p-2.5">
                <div className="flex items-center gap-2.5">
                  <img
                    src={pacingSrc.media.poster_url || "/posters/motif_004.jpg"}
                    alt="参考 C"
                    className="h-12 w-10 shrink-0 rounded object-cover"
                  />
                  <div className="min-w-0">
                    <div className="font-mono-tech text-[10px] text-[#ebe0cc]">参考 C · 剪辑节奏</div>
                    <div className="truncate text-[11.5px] font-medium text-[#f5f4f0]">
                      {pacingSrc.observations.avg_shot_duration_sec}s/镜 · {pacingSrc.meta.duration_sec}s
                    </div>
                  </div>
                </div>
                <select
                  aria-label="选择参考 C 剪辑节奏"
                  value={activeProject.composer.pacing_source_id}
                  onChange={(e) => updateComposer("pacing_source_id", e.target.value)}
                  className="w-full rounded-md border border-white/10 bg-[#121216] px-2 py-1 text-[11.5px] text-[#d4d4d8]"
                >
                  {selectedVideo.provenance?.asset_nature === "user_upload" && (
                    <option value={selectedVideo.video_id}>
                      [上传原片] {selectedVideo.observations.avg_shot_duration_sec}s/镜
                    </option>
                  )}
                  {corpus.map((c) => (
                    <option key={c.video_id} value={c.video_id}>
                      {c.observations.avg_shot_duration_sec}s/镜（{c.observations.shot_count}镜 · {c.meta.duration_sec}s）
                    </option>
                  ))}
                </select>
              </div>

              {/* Project Brief Compact Editor */}
              <div className="space-y-2 border-t border-white/8 pt-3 text-[11.5px]">
                <label className="block text-[#8a8a93]">
                  我的产品 / 主题
                  <input
                    type="text"
                    value={activeProject.product_name}
                    onChange={(e) => onUpdateProject({ ...activeProject, product_name: e.target.value })}
                    className="mt-1 w-full rounded-md border border-white/10 bg-[#0b0b0d] px-2.5 py-1.5 text-[#f5f4f0]"
                  />
                </label>
                <label className="block text-[#8a8a93]">
                  目标受众
                  <input
                    type="text"
                    value={activeProject.target_audience}
                    onChange={(e) => onUpdateProject({ ...activeProject, target_audience: e.target.value })}
                    className="mt-1 w-full rounded-md border border-white/10 bg-[#0b0b0d] px-2.5 py-1.5 text-[#f5f4f0]"
                  />
                </label>
              </div>
            </section>

            {/* CENTER COLUMN: LIVE CANVAS PREVIEW + 4 STORYBOARD SHOT CARDS */}
            <section aria-label="实时分镜画布预览" className="studio-surface space-y-4 rounded-2xl p-4">
              <div className="flex items-center justify-between">
                <h2 className="font-mono-tech text-[11px] uppercase tracking-[0.14em] text-[#8a8a93]">
                  PREVIEW · 实时合成画布（{visualStyleLabel}）
                </h2>
                <span className="font-mono-tech text-[10.5px] text-[#34d399]">
                  {storyboard.engine === "live_llm" ? `LIVE: ${storyboard.model_used}` : "READY · 实时引擎"}
                </span>
              </div>

              <CanvasPreviewPlayer
                segments={storyboard.segments}
                productName={activeProject.product_name}
                visualStyleKey={visualStyleKey}
                visualStyleLabel={visualStyleLabel}
                avgShotSec={pacingSrc.observations.avg_shot_duration_sec}
                referenceLabel={`Ref A (${narrativeSrc.video_id}) × Ref B (${visualStyleLabel}) × Ref C (${pacingSrc.observations.avg_shot_duration_sec}s/cut)`}
                currentTime={previewTime}
                isPlaying={previewPlaying}
                shotImages={shotImageDataUris}
                onTimeChange={setPreviewTime}
                onPlayingChange={setPreviewPlaying}
                onSelectSegmentIdx={setSelectedShotIdx}
              />

              {/* Storyboard 4 Shot Selector Strip */}
              <div className="space-y-2 border-t border-white/8 pt-3.5">
                <div className="font-mono-tech text-[10.5px] uppercase tracking-wider text-[#8a8a93]">
                  STORYBOARD · 点击镜头进入右侧 Inspector 精修、生图或生成 AI 视频
                </div>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {storyboard.segments.map((seg, idx) => {
                    const isSel = selectedShotIdx === idx;
                    const vCount = shotHistory[idx]?.length || 1;
                    const aiFrame = shotFrames[idx];
                    const aiVid = shotVideos[idx];
                    return (
                      <button
                        key={seg.stage}
                        type="button"
                        onClick={() => selectShotAndJump(idx)}
                        className={`overflow-hidden rounded-xl border p-2.5 text-left transition-colors ${
                          isSel
                            ? "border-[#ebe0cc] bg-[#ebe0cc]/12"
                            : "border-white/8 bg-[#0b0b0d] hover:border-white/22"
                        }`}
                      >
                        {aiFrame?.dataUri && (
                          <img
                            src={aiFrame.dataUri}
                            alt={`镜头 0${idx + 1} AI 画面`}
                            className="mb-2 aspect-video w-full rounded-md object-cover"
                          />
                        )}
                        <div className="flex items-center justify-between font-mono-tech text-[10px]">
                          <span className="text-[#ebe0cc]">0{idx + 1} {seg.stage}</span>
                          <span className="text-[#6e6e76]">
                            {aiVid?.status === "succeeded" ? "MP4" : aiFrame ? "IMG" : `v${vCount}`}
                          </span>
                        </div>
                        <div className="mt-1 truncate text-[12px] font-medium text-[#f5f4f0]">
                          {seg.label_zh}
                        </div>
                        <div className="mt-0.5 font-mono-tech text-[10px] text-[#8a8a93]">
                          {(seg.end_sec - seg.start_sec).toFixed(1)}s
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* RIGHT COLUMN: SHOT INSPECTOR (L5 Single-Shot Regeneration + v1/v2 Comparison!) */}
            <section aria-label="单镜头检视与重生成" className="studio-surface space-y-4 rounded-2xl p-4">
              <div className="flex items-baseline justify-between border-b border-white/8 pb-2.5">
                <div>
                  <div className="font-mono-tech text-[10.5px] uppercase tracking-wider text-[#8a8a93]">
                    INSPECTOR · 镜头 0{selectedShotIdx + 1}
                  </div>
                  <h2 className="mt-0.5 text-[15px] font-semibold text-[#f5f4f0]">
                    {currentShot.stage} · {currentShot.label_zh}
                  </h2>
                </div>
                <span className="font-mono-tech text-[11px] text-[#ebe0cc]">
                  {(currentShot.end_sec - currentShot.start_sec).toFixed(1)} 秒
                </span>
              </div>

              {/* Provenance Attribution per Shot (Why this shot exists & where it came from!) */}
              <dl className="grid grid-cols-2 gap-2 rounded-xl bg-[#0b0b0d] p-3 text-[11.5px]">
                <div>
                  <dt className="text-[10px] text-[#6e6e76]">视觉语言</dt>
                  <dd className="mt-0.5 font-medium text-[#f5f4f0]">{visualStyleLabel}</dd>
                </div>
                <div>
                  <dt className="text-[10px] text-[#6e6e76]">创意来源</dt>
                  <dd className="mt-0.5 font-mono-tech text-[#ebe0cc]">Ref A + B + C</dd>
                </div>
                <div className="col-span-2 border-t border-white/6 pt-2">
                  <dt className="text-[10px] text-[#6e6e76]">保留骨架</dt>
                  <dd className="mt-0.5 text-[#a1a1a8]">{currentShot.kept_skeleton}</dd>
                </div>
              </dl>

              {/* Inline Shot Copy & Direction Editors (Live Canvas Updates on Every Keystroke!) */}
              <div className="space-y-3 text-[12px]">
                <div>
                  <label htmlFor="shot-script" className="block text-[11px] text-[#8a8a93]">
                    镜头旁白 / 字幕（改字实时更新画布）
                  </label>
                  <textarea
                    id="shot-script"
                    rows={3}
                    value={currentShot.new_transcript}
                    onChange={(e) => updateShotField(selectedShotIdx, "new_transcript", e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/12 bg-[#0b0b0d] p-2.5 text-[#f5f4f0]"
                  />
                </div>
                <div>
                  <label htmlFor="shot-visual" className="block text-[11px] text-[#8a8a93]">
                    画面指令
                  </label>
                  <textarea
                    id="shot-visual"
                    rows={2}
                    value={currentShot.visual_direction}
                    onChange={(e) => updateShotField(selectedShotIdx, "visual_direction", e.target.value)}
                    className="mt-1 w-full rounded-lg border border-white/8 bg-[#16161b] p-2.5 text-[#a1a1a8]"
                  />
                </div>
              </div>

              {/* L5 Single-Shot AI Regeneration */}
              <div className="space-y-2.5 border-t border-white/8 pt-3.5">
                <label htmlFor="regen-prompt" className="block text-[11px] font-medium text-[#ebe0cc]">
                  单镜头文案精修指令（实时调用所选大模型）
                </label>
                <input
                  id="regen-prompt"
                  type="text"
                  value={shotInstruction}
                  onChange={(e) => setShotInstruction(e.target.value)}
                  placeholder="例如：开头更犀利，字数压到 14 字以内..."
                  className="h-9 w-full rounded-lg border border-white/12 bg-[#0b0b0d] px-3 text-[12px] text-[#f5f4f0]"
                />
                <button
                  type="button"
                  disabled={isRegeningShot}
                  onClick={regenerateSingleShot}
                  className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-[#ebe0cc] text-[12px] font-semibold text-[#111113] hover:bg-[#f5ecdc] disabled:opacity-50"
                >
                  {isRegeningShot ? <RefreshCw className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}
                  {isRegeningShot ? "重做当前镜头中..." : "重新生成当前镜头（保留版本对比）"}
                </button>
              </div>

              {/* Volcengine Ark Multimodal Generation: Seedream 5.5 Image + Seedance 2.5 Video */}
              <div className="space-y-3 border-t border-white/8 pt-3.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono-tech text-[10.5px] uppercase tracking-wider text-[#ebe0cc]">
                    VOLCENGINE ARK · 真画面与视频生成
                  </span>
                  {shotFrames[selectedShotIdx] && (
                    <button
                      type="button"
                      onClick={() =>
                        setShotFrames((prev) => {
                          const next = { ...prev };
                          delete next[selectedShotIdx];
                          return next;
                        })
                      }
                      className="text-[10.5px] text-[#8a8a93] hover:text-[#f5f4f0]"
                    >
                      恢复矢量画布
                    </button>
                  )}
                </div>

                {/* Seedream 5.5 Frame Gen */}
                <div className="space-y-1.5 rounded-xl border border-white/8 bg-[#0b0b0d] p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-[#d4d4d8]">AI 电影分镜图</span>
                    <select
                      aria-label="选择生图模型"
                      value={selectedImageModel}
                      onChange={(e) => setSelectedImageModel(e.target.value)}
                      className="rounded border border-white/10 bg-[#121216] px-1.5 py-0.5 text-[10.5px] text-[#a1a1a8]"
                    >
                      {IMAGE_MODEL_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    disabled={generatingFrameIdx === selectedShotIdx}
                    onClick={() => generateShotFrame(selectedShotIdx)}
                    className="flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-[#ebe0cc]/35 bg-[#ebe0cc]/12 text-[11.5px] font-medium text-[#ebe0cc] hover:bg-[#ebe0cc] hover:text-[#111113] disabled:opacity-50"
                  >
                    {generatingFrameIdx === selectedShotIdx ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <ImageIcon className="size-3.5" />
                    )}
                    {generatingFrameIdx === selectedShotIdx
                      ? "Seedream 渲染画面中..."
                      : shotFrames[selectedShotIdx]
                        ? "重新生成本镜分镜图"
                        : "生成本镜分镜图（直入画布）"}
                  </button>
                </div>

                {/* Seedance 2.5 Video Gen */}
                <div className="space-y-2 rounded-xl border border-white/8 bg-[#0b0b0d] p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-[#d4d4d8]">
                      AI 实景短视频 (5s 有声)
                    </span>
                    <select
                      aria-label="选择视频生成模型"
                      value={selectedVideoModel}
                      onChange={(e) => setSelectedVideoModel(e.target.value)}
                      className="rounded border border-white/10 bg-[#121216] px-1.5 py-0.5 text-[10.5px] text-[#a1a1a8]"
                    >
                      {VIDEO_MODEL_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    disabled={
                      submittingVideoIdx === selectedShotIdx ||
                      shotVideos[selectedShotIdx]?.status === "queued" ||
                      shotVideos[selectedShotIdx]?.status === "running"
                    }
                    onClick={() => generateShotVideo(selectedShotIdx)}
                    className="flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.06] text-[11.5px] font-medium text-[#f5f4f0] hover:border-[#ebe0cc]/50 hover:text-[#ebe0cc] disabled:opacity-50"
                  >
                    {submittingVideoIdx === selectedShotIdx ||
                    shotVideos[selectedShotIdx]?.status === "queued" ||
                    shotVideos[selectedShotIdx]?.status === "running" ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <Film className="size-3.5" />
                    )}
                    {submittingVideoIdx === selectedShotIdx
                      ? "提交 Seedance 任务..."
                      : shotVideos[selectedShotIdx]?.status === "queued"
                        ? "排队中 (queued)..."
                        : shotVideos[selectedShotIdx]?.status === "running"
                          ? "Seedance 云端渲染中..."
                          : shotFrames[selectedShotIdx]
                            ? "以当前分镜图为首帧生成 5s 视频"
                            : "文生 5s 真 AI 视频 (Seedance 2.5)"}
                  </button>

                  {shotVideos[selectedShotIdx]?.error && (
                    <p className="text-[11px] text-[#f87171]">{shotVideos[selectedShotIdx].error}</p>
                  )}

                  {shotVideos[selectedShotIdx]?.videoUrl && (
                    <div className="space-y-1.5 pt-1">
                      <video
                        src={shotVideos[selectedShotIdx].videoUrl || undefined}
                        controls
                        loop
                        playsInline
                        className="aspect-video w-full rounded-lg border border-white/10 bg-black"
                      />
                      <div className="flex items-center justify-between text-[10.5px]">
                        <span className="font-mono-tech text-[#34d399]">
                          {shotVideos[selectedShotIdx].model}
                        </span>
                        <a
                          href={shotVideos[selectedShotIdx].videoUrl || "#"}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[#ebe0cc] hover:underline"
                        >
                          <Download className="size-3" />
                          下载 MP4
                        </a>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Version Comparison Strip (v1 / v2 / v3) */}
              {curVersions.length > 1 && (
                <div className="space-y-2 border-t border-white/8 pt-3">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#a1a1a8]">
                    <History className="size-3.5 text-[#ebe0cc]" aria-hidden="true" />
                    镜头版本历史对比（点击切换预览）
                  </div>
                  <div className="space-y-1.5">
                    {curVersions.map((ver) => {
                      const isCur = ver.segment.new_transcript === currentShot.new_transcript;
                      return (
                        <button
                          key={ver.version}
                          type="button"
                          onClick={() => applyShotVersion(selectedShotIdx, ver)}
                          className={`block w-full rounded-lg border p-2 text-left text-[11px] transition-colors ${
                            isCur
                              ? "border-[#ebe0cc]/50 bg-[#ebe0cc]/10 text-[#f5f4f0]"
                              : "border-white/8 bg-[#0b0b0d] text-[#8a8a93] hover:text-[#d4d4d8]"
                          }`}
                        >
                          <div className="flex items-center justify-between font-mono-tech text-[10px]">
                            <span className="text-[#ebe0cc]">v{ver.version} · {ver.note}</span>
                            <span>{isCur ? "当前使用" : "切换"}</span>
                          </div>
                          <p className="mt-0.5 truncate">{ver.segment.new_transcript}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Collapsible Optional Custom BYOK */}
              <div className="border-t border-white/8 pt-2.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setShowByok((s) => !s)}
                  className="text-[#6e6e76] hover:text-[#a1a1a8]"
                >
                  {showByok ? "收起自定义模型 Key" : "默认已接 DeepSeek 实时引擎 · 可选自定义 Key"}
                </button>
                {showByok && (
                  <div className="mt-2 space-y-1.5">
                    <input
                      type="password"
                      value={byokKey}
                      onChange={(e) => setByokKey(e.target.value)}
                      placeholder="可选自定义 API Key"
                      autoComplete="off"
                      className="h-8 w-full rounded border border-white/12 bg-[#0b0b0d] px-2.5 text-[#f5f4f0]"
                    />
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="text"
                        value={byokBaseUrl}
                        onChange={(e) => setByokBaseUrl(e.target.value)}
                        className="h-8 rounded border border-white/12 bg-[#0b0b0d] px-2 text-[#f5f4f0]"
                      />
                      <input
                        type="text"
                        value={byokModel}
                        onChange={(e) => setByokModel(e.target.value)}
                        className="h-8 rounded border border-white/12 bg-[#0b0b0d] px-2 text-[#f5f4f0]"
                      />
                    </div>
                  </div>
                )}
              </div>
            </section>
          </div>

          {/* BOTTOM FULL-WIDTH 4-TRACK SYNCHRONIZED TIMELINE (Matching Screenshot 8!) */}
          <section aria-label="四轨联动成片时间轴" className="studio-surface rounded-2xl p-4">
            <div className="mb-3 flex items-center justify-between text-[11px]">
              <span className="font-mono-tech uppercase tracking-wider text-[#a1a1a8]">
                AI-NATIVE TIMELINE · 点击任意轨道联动跳转画布与右侧镜头检视器
              </span>
              <span className="font-mono-tech text-[#ebe0cc]">
                {formatTimecode(previewTime)} / {formatTimecode(totalWorkbenchDur)}
              </span>
            </div>

            <div className="relative space-y-2">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 z-10 w-[1.5px] bg-[#ebe0cc]"
                style={{ left: `calc(54px + (100% - 54px) * ${workbenchPlayheadPct / 100})` }}
              />

              {[
                { label: "画面", bg: "bg-[#3b4252]", activeBg: "bg-[#566178]", field: "visual" },
                { label: "旁白", bg: "bg-[#38334c]", activeBg: "bg-[#514970]", field: "script" },
                { label: "音乐", bg: "bg-[#25423c]", activeBg: "bg-[#346158]", field: "audio" },
                { label: "结构", bg: "bg-[#54462c]", activeBg: "bg-[#75613c]", field: "stage" },
              ].map((track) => (
                <div key={track.label} className="grid grid-cols-[50px_1fr] items-center gap-2">
                  <span className="text-[11px] text-[#8a8a93]">{track.label}</span>
                  <div className="flex h-7 gap-1 overflow-hidden rounded-lg bg-[#0b0b0d] p-0.5">
                    {storyboard.segments.map((seg, idx) => {
                      const widthPct =
                        ((seg.end_sec - seg.start_sec) / Math.max(1, totalWorkbenchDur)) * 100;
                      const isSel = selectedShotIdx === idx;
                      const text =
                        track.field === "visual"
                          ? `${visualStyleLabel} · ${seg.visual_direction}`
                          : track.field === "script"
                            ? seg.new_transcript
                            : track.field === "audio"
                              ? `${pacingSrc.observations.audio_facts.bgm_tempo} (${pacingSrc.observations.avg_shot_duration_sec}s/cut)`
                              : `0${idx + 1} ${seg.stage} · ${seg.label_zh}`;
                      return (
                        <button
                          key={`${track.label}-${seg.stage}`}
                          type="button"
                          onClick={() => selectShotAndJump(idx)}
                          style={{ width: `${widthPct}%` }}
                          className={`h-full truncate rounded px-2 text-left text-[10px] text-white/90 transition-colors ${
                            isSel ? track.activeBg : track.bg
                          }`}
                        >
                          {text}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Optional SVML Blueprint Drawer */}
          {showSvmlDrawer && (
            <section aria-label="SVML 导出源码" className="studio-surface rounded-2xl p-4">
              <div className="flex items-center justify-between border-b border-white/8 pb-2.5">
                <span className="font-mono-tech text-[11px] text-[#f5f4f0]">
                  {activeProject.id}.svml · Powered by Hypit Architecture
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={copySvml}
                    className="inline-flex h-7 items-center gap-1 rounded-md border border-white/12 px-2.5 text-[11px] text-[#d4d4d8]"
                  >
                    {copiedSvml ? <Check className="size-3" /> : <Copy className="size-3" />}
                    {copiedSvml ? "已复制" : "复制"}
                  </button>
                  <button
                    type="button"
                    disabled={!liveCompliance.passed}
                    onClick={downloadSvml}
                    className="inline-flex h-7 items-center gap-1 rounded-md bg-[#ebe0cc] px-2.5 text-[11px] font-semibold text-[#111113] disabled:opacity-35"
                  >
                    <Download className="size-3" />
                    导出 .svml
                  </button>
                </div>
              </div>
              <pre className="motif-scroll-pane font-mono-tech mt-3 max-h-[220px] text-[10.5px] leading-relaxed text-[#a1a1a8]">
                {liveSvml}
              </pre>
            </section>
          )}
        </div>
      )}

      {/* =====================================================================
          MODE 01: 3-COLUMN + 4-TRACK CREATIVE ANATOMY (Dissect any reference or real uploaded video)
         ===================================================================== */}
      {mode === "anatomy" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <label htmlFor="anatomy-video-select" className="text-[12px] text-[#a1a1a8]">
                当前解剖视频：
              </label>
              <select
                id="anatomy-video-select"
                value={selectedVideo.video_id}
                onChange={(e) => {
                  const found = corpus.find((c) => c.video_id === e.target.value);
                  if (found) onSelectVideo(found);
                }}
                className="max-w-[300px] rounded-lg border border-white/14 bg-[#121216] px-3 py-1.5 text-[12.5px] text-[#f5f4f0]"
              >
                {selectedVideo.provenance?.asset_nature === "user_upload" && (
                  <option value={selectedVideo.video_id}>{selectedVideo.meta.title}</option>
                )}
                {corpus.map((c) => (
                  <option key={c.video_id} value={c.video_id}>
                    [{c.creative_style?.label}] {c.meta.title}（{c.observations.shot_count}镜）
                  </option>
                ))}
              </select>
              <TierBadge tier={selectedVideo.meta.performance_tier} />
            </div>

            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="video/mp4,video/quicktime,video/webm"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    onImportLocalVideo(f);
                    e.target.value = "";
                  }
                }}
                className="sr-only"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/14 bg-[#121216] px-3 text-[12px] text-[#f5f4f0] hover:border-white/30"
              >
                <Upload className="size-3.5" aria-hidden="true" />
                上传真实视频切镜
              </button>
              <button
                type="button"
                onClick={() => {
                  updateComposer("narrative_source_id", selectedVideo.video_id);
                  updateComposer("pacing_source_id", selectedVideo.video_id);
                  setMode("workbench");
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#ebe0cc] px-3.5 text-[12px] font-semibold text-[#111113]"
              >
                带入工作台复刻
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="grid items-start gap-4 lg:grid-cols-[270px_1fr_320px]">
            {/* Left Video */}
            <section aria-label="原视频播放" className="studio-surface rounded-2xl p-3.5">
              <div className="mb-2 flex items-center justify-between font-mono-tech text-[10.5px] text-[#a1a1a8]">
                <span className="text-[#ebe0cc]">{activeAnatomyStage.stage.toUpperCase()}</span>
                <span>
                  {formatTimecode(anatomyTime)} / {formatTimecode(selectedVideo.meta.duration_sec)}
                </span>
              </div>
              <div className="mx-auto w-full max-w-[250px] overflow-hidden rounded-xl bg-black" style={{ aspectRatio: "9 / 16" }}>
                <video
                  ref={videoRef}
                  src={selectedVideo.media.video_url}
                  poster={selectedVideo.media.poster_url || undefined}
                  muted={anatomyMuted}
                  playsInline
                  onTimeUpdate={(e) => setAnatomyTime(e.currentTarget.currentTime)}
                  onPlay={() => setAnatomyPlaying(true)}
                  onPause={() => setAnatomyPlaying(false)}
                  onEnded={() => setAnatomyPlaying(false)}
                  onClick={toggleAnatomyPlay}
                  className="h-full w-full cursor-pointer object-cover"
                />
              </div>
              <div className="mt-3 flex items-center justify-between">
                <button
                  type="button"
                  onClick={toggleAnatomyPlay}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#ebe0cc] px-3 text-[11.5px] font-semibold text-[#111113]"
                >
                  {anatomyPlaying ? <Pause className="size-3" /> : <Play className="size-3 fill-current" />}
                  {anatomyPlaying ? "暂停" : "播放"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const v = videoRef.current;
                    if (v) {
                      v.muted = !v.muted;
                      setAnatomyMuted(v.muted);
                    }
                  }}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/12 px-2.5 text-[11px] text-[#a1a1a8]"
                >
                  {anatomyMuted ? <VolumeX className="size-3" /> : <Volume2 className="size-3" />}
                  {anatomyMuted ? "静音" : "有声"}
                </button>
              </div>
            </section>

            {/* Center 4-Stage Structure */}
            <section aria-label="叙事结构分析" className="studio-surface rounded-2xl p-4">
              <div className="mb-3 flex items-baseline justify-between border-b border-white/8 pb-2.5">
                <h2 className="text-[13.5px] font-semibold text-[#f5f4f0]">
                  叙事结构分析（点击任意结论定位秒数）
                </h2>
                <span className="font-mono-tech text-[10.5px] text-[#6e6e76]">4 STAGES</span>
              </div>
              <div className="space-y-2.5">
                {selectedVideo.narrative_segments.map((seg, idx) => {
                  const isAct = activeAnatomyStage.stage === seg.stage;
                  return (
                    <div
                      key={seg.stage}
                      className={`rounded-xl border p-3.5 transition-colors ${
                        isAct ? "border-[#ebe0cc]/50 bg-[#ebe0cc]/[0.06]" : "border-white/8 bg-[#16161b]"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button type="button" onClick={() => seekAnatomy(seg.start_sec, true)} className="flex items-center gap-2 text-left">
                          <span className="font-mono-tech text-[11px] font-semibold text-[#ebe0cc]">0{idx + 1} · {seg.stage}</span>
                          <span className="text-[13px] font-semibold text-[#f5f4f0]">{seg.label_zh}</span>
                          <span className="font-mono-tech rounded bg-black/50 px-1.5 py-0.5 text-[10.5px] text-[#a1a1a8]">
                            {formatTimecode(seg.start_sec)}–{formatTimecode(seg.end_sec)}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => extractStageToProject(seg)}
                          className="inline-flex h-7 items-center gap-1 rounded-md border border-white/14 px-2 text-[11px] text-[#ebe0cc] hover:bg-[#ebe0cc] hover:text-[#111113]"
                        >
                          <Plus className="size-3" />
                          提取到项目
                        </button>
                      </div>
                      <button type="button" onClick={() => seekAnatomy(seg.start_sec, true)} className="mt-2 block w-full text-left">
                        <p className="text-[12.5px] text-[#e4e4e7]">“{seg.transcript}”</p>
                        <p className="mt-1 text-[11.5px] text-[#8a8a93]">画面：{seg.visual_summary}</p>
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Right Evidence & Provenance */}
            <section aria-label="事实与推断" className="studio-surface rounded-2xl p-4">
              <div className="flex items-center gap-1 rounded-lg bg-[#0b0b0d] p-1 text-[12px]">
                <button
                  type="button"
                  onClick={() => setRightTab("facts")}
                  className={`flex-1 rounded-md py-1.5 font-medium ${rightTab === "facts" ? "bg-[#212129] text-[#f5f4f0]" : "text-[#6e6e76]"}`}
                >
                  客观事实与溯源
                </button>
                <button
                  type="button"
                  onClick={() => setRightTab("inferences")}
                  className={`flex-1 rounded-md py-1.5 font-medium ${rightTab === "inferences" ? "bg-[#212129] text-[#f5f4f0]" : "text-[#6e6e76]"}`}
                >
                  AI 推断与证据
                </button>
              </div>

              {rightTab === "facts" ? (
                <div className="mt-4 space-y-3.5 text-[12px]">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-xl bg-[#16161b] p-3">
                      <div className="text-[10.5px] text-[#6e6e76]">实测镜头数</div>
                      <div className="font-mono-tech mt-0.5 text-[20px] font-semibold text-[#f5f4f0]">{selectedVideo.observations.shot_count}</div>
                    </div>
                    <div className="rounded-xl bg-[#16161b] p-3">
                      <div className="text-[10.5px] text-[#6e6e76]">平均单镜</div>
                      <div className="font-mono-tech mt-0.5 text-[20px] font-semibold text-[#f5f4f0]">{selectedVideo.observations.avg_shot_duration_sec}s</div>
                    </div>
                  </div>
                  <div className="motif-pill-row">
                    {selectedVideo.observations.detected_cuts_sec.map((sec, i) => (
                      <button
                        key={`${sec}-${i}`}
                        type="button"
                        onClick={() => seekAnatomy(sec, true)}
                        className="font-mono-tech rounded border border-white/10 bg-[#16161b] px-2 py-0.5 text-[10.5px] text-[#d4d4d8] hover:border-[#ebe0cc]"
                      >
                        {formatTimecode(sec)}
                      </button>
                    ))}
                  </div>
                  {selectedVideo.provenance && (
                    <div className="space-y-1.5 border-t border-white/8 pt-3 text-[11px] text-[#a1a1a8]">
                      <div className="font-mono-tech text-[10px] text-[#ebe0cc]">PROVENANCE · 数据口径</div>
                      <div>性质：{selectedVideo.provenance.asset_nature_label}</div>
                      <div>引擎：{selectedVideo.provenance.analysis_version}</div>
                      <p className="rounded-lg bg-[#0b0b0d] p-2 text-[#8a8a93]">{selectedVideo.provenance.metrics_disclaimer}</p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="mt-4 space-y-3 text-[12px]">
                  <div className="rounded-xl bg-[#16161b] p-3">
                    <div className="font-semibold text-[#f5f4f0]">{selectedVideo.inferences.hook_mechanism.type}</div>
                    <p className="mt-1 text-[#a1a1a8]">{selectedVideo.inferences.hook_mechanism.explanation}</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {selectedVideo.inferences.hook_mechanism.evidence_timestamps.map((ts) => (
                        <button
                          key={ts}
                          type="button"
                          onClick={() => seekAnatomy(parseStartSec(ts), true)}
                          className="font-mono-tech rounded bg-[#ebe0cc]/15 px-2 py-0.5 text-[11px] text-[#ebe0cc]"
                        >
                          {ts} ↗
                        </button>
                      ))}
                    </div>
                  </div>
                  <p className="text-[#a1a1a8]">{selectedVideo.inferences.performance_hypothesis}</p>
                </div>
              )}
            </section>
          </div>

          {/* 4-Track Anatomy Timeline */}
          <section aria-label="解剖四轨时间轴" className="studio-surface rounded-2xl p-4">
            <div className="relative space-y-2">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 z-10 w-[1.5px] bg-[#ebe0cc]"
                style={{ left: `calc(54px + (100% - 54px) * ${anatomyPlayheadPct / 100})` }}
              />
              <div className="grid grid-cols-[50px_1fr] items-center gap-2">
                <span className="text-[11px] text-[#8a8a93]">切镜</span>
                <div className="flex h-7 gap-1 overflow-hidden rounded-lg bg-[#0b0b0d] p-0.5">
                  {selectedVideo.observations.detected_cuts_sec.map((cut, i, arr) => {
                    const nextCut = arr[i + 1] ?? selectedVideo.meta.duration_sec;
                    const widthPct = Math.max(3, ((nextCut - cut) / Math.max(1, selectedVideo.meta.duration_sec)) * 100);
                    return (
                      <button
                        key={`ac-${cut}-${i}`}
                        type="button"
                        onClick={() => seekAnatomy(cut, true)}
                        style={{ width: `${widthPct}%` }}
                        className="h-full truncate rounded bg-[#3b4252] px-1 text-left font-mono-tech text-[9.5px] text-white/80 hover:bg-[#566178]"
                      >
                        S{i + 1}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="grid grid-cols-[50px_1fr] items-center gap-2">
                <span className="text-[11px] text-[#8a8a93]">结构</span>
                <div className="flex h-7 gap-1 overflow-hidden rounded-lg bg-[#0b0b0d] p-0.5">
                  {selectedVideo.narrative_segments.map((seg) => {
                    const widthPct = ((seg.end_sec - seg.start_sec) / Math.max(1, selectedVideo.meta.duration_sec)) * 100;
                    return (
                      <button
                        key={`as-${seg.stage}`}
                        type="button"
                        onClick={() => seekAnatomy(seg.start_sec, true)}
                        style={{ width: `${widthPct}%` }}
                        className="h-full truncate rounded bg-[#164a3b]/80 px-2 text-left font-mono-tech text-[10px] text-[#a7f3d0] hover:bg-[#1f6b56]"
                      >
                        {seg.stage} · {seg.label_zh}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
