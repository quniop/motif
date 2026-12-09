import { runComplianceGate } from "./compliance";
import { GeneratedSegmentSchema } from "./schema";
import type {
  CreativeDNA,
  DimensionConfig,
  GeneratedSegment,
  RecreateResult,
} from "./types";
import { z } from "zod";

export const DEFAULT_DIMENSIONS: DimensionConfig = {
  narrative_structure: "keep",
  editing_pace: "keep",
  camera_framing: "keep",
  visual_palette: "reconstruct",
  character_persona: "reconstruct",
  voiceover_script: "reconstruct",
  hero_product: "reconstruct",
  bgm_style: "reconstruct",
};

export const DIMENSION_META: Array<{
  key: keyof DimensionConfig;
  label: string;
  desc: string;
  defaultMode: "keep" | "reconstruct";
}> = [
  {
    key: "narrative_structure",
    label: "叙事结构骨架",
    desc: "Hook → Context → Reveal → Ending 四段时序比例",
    defaultMode: "keep",
  },
  {
    key: "editing_pace",
    label: "剪辑切镜节奏",
    desc: "保持原片平均单镜时长与快切转场密度",
    defaultMode: "keep",
  },
  {
    key: "camera_framing",
    label: "镜头拍法与构图",
    desc: "如双屏前后对比、局部界面放大聚焦",
    defaultMode: "keep",
  },
  {
    key: "visual_palette",
    label: "视觉色调与字体",
    desc: "替换为新产品品牌色盘与字幕视觉风格",
    defaultMode: "reconstruct",
  },
  {
    key: "character_persona",
    label: "人物身份与视角",
    desc: "切换出镜/口播人设，规避原博主风格抄袭",
    defaultMode: "reconstruct",
  },
  {
    key: "voiceover_script",
    label: "口播台词内容",
    desc: "基于新产品痛点与卖点全量重写台词",
    defaultMode: "reconstruct",
  },
  {
    key: "hero_product",
    label: "产品主角与界面",
    desc: "全量替换为你的新产品演示与结果卡片",
    defaultMode: "reconstruct",
  },
  {
    key: "bgm_style",
    label: "背景音乐与音效",
    desc: "匹配新主题情绪的节拍与转场 SFX",
    defaultMode: "reconstruct",
  },
];

export interface RecreateInput {
  source: CreativeDNA;
  productName: string;
  targetAudience: string;
  corePain: string;
  coreBenefit: string;
  visualTone: string;
  dimensions: DimensionConfig;
}

export function buildSvmlFromSegments(
  source: CreativeDNA,
  input: RecreateInput,
  segments: GeneratedSegment[]
): string {
  const kept = DIMENSION_META.filter((d) => input.dimensions[d.key] === "keep").map((d) => d.label);
  const rebuilt = DIMENSION_META.filter((d) => input.dimensions[d.key] === "reconstruct").map((d) => d.label);

  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svml version="1.0" engine="hypit-compatible" source_dna="${source.video_id}" render_mode="code_motion_zero_cost">`,
    "  <meta>",
    `    <title>${input.productName}</title>`,
    `    <audience>${input.targetAudience}</audience>`,
    `    <tone>${input.visualTone}</tone>`,
    "    <attribution>Powered by Hypit SVML Architecture</attribution>",
    "  </meta>",
    "  <policy>",
    `    <keep>${kept.join(" | ") || "无"}</keep>`,
    `    <reconstruct>${rebuilt.join(" | ") || "无"}</reconstruct>`,
    "  </policy>",
    "  <timeline>",
  ];

  for (const seg of segments) {
    lines.push(`    <stage id="${seg.stage}" start="${seg.start_sec.toFixed(1)}s" end="${seg.end_sec.toFixed(1)}s">`);
    lines.push(`      <visual>${seg.visual_direction}</visual>`);
    lines.push(`      <voiceover anchor="word_sync">${seg.new_transcript}</voiceover>`);
    lines.push("    </stage>");
  }

  lines.push("  </timeline>");
  lines.push("</svml>");
  return lines.join("\n");
}

export function buildStructuredFallback(input: RecreateInput): RecreateResult {
  const { source, productName, targetAudience, corePain, coreBenefit, visualTone, dimensions } = input;
  const keepPace = dimensions.editing_pace === "keep";
  const keepFraming = dimensions.camera_framing === "keep";
  const keepStructure = dimensions.narrative_structure === "keep";
  const rebuildPalette = dimensions.visual_palette === "reconstruct";

  const pacingNote = keepPace
    ? `严格对齐原片 ${source.observations.avg_shot_duration_sec}s/镜切镜节奏`
    : "重排为更舒缓的 3.5s/镜节奏，增加核心功能停留";
  const paletteNote = rebuildPalette
    ? `切换为「${visualTone}」定制色盘与动态高亮字幕`
    : `沿用原片高对比暗色视觉基调`;

  const origSegs = source.narrative_segments;

  const segments: GeneratedSegment[] = [
    {
      stage: "Hook",
      label_zh: "开头抓人",
      start_sec: origSegs[0].start_sec,
      end_sec: origSegs[0].end_sec,
      visual_direction: `${keepFraming ? "沿用原片首 3 秒强反差构图" : "改为结果卡片前置切入"}：左侧展示「${corePain}」混乱现场，右侧弹出「${productName}」一键处理结果；${paletteNote}。`,
      new_transcript: `${targetAudience}还在被「${corePain}」消耗时间？试试用 ${productName}，直接实现${coreBenefit}。`,
      kept_skeleton: keepStructure
        ? origSegs[0].core_skeleton_to_keep.join(" + ")
        : "重构为悬念提问开场",
      changed_elements: [
        `产品主角：${productName}`,
        `痛点场景：${corePain}`,
        rebuildPalette ? `视觉风格：${visualTone}` : "保留原视觉基调",
      ],
    },
    {
      stage: "Context",
      label_zh: "铺垫痛点",
      start_sec: origSegs[1].start_sec,
      end_sec: origSegs[1].end_sec,
      visual_direction: `${pacingNote}，快速闪切 3 张「${targetAudience}」高频翻车细节卡片，标红「${corePain}」带来的隐性时间损耗。`,
      new_transcript: `以前每次遇到${corePain}，手工反复核对既费劲又容易漏掉关键细节，一拖就是大半天。`,
      kept_skeleton: keepStructure
        ? origSegs[1].core_skeleton_to_keep.join(" + ")
        : "压缩为单镜头背景交代",
      changed_elements: [`人群共鸣视角：${targetAudience}`, "全量重构口播台词", "更换痛点示意画面"],
    },
    {
      stage: "Reveal",
      label_zh: "展示主角",
      start_sec: origSegs[2].start_sec,
      end_sec: origSegs[2].end_sec,
      visual_direction: `聚焦「${productName}」核心界面局部放大：分三步演示输入原始需求 → 自动规则校验与处理 → 弹出「${coreBenefit}」可视化成果卡片。`,
      new_transcript: `现在换成 ${productName} 三步搞定：第一步导入原始内容，第二步按模板锁定规则，第三步直接产出结果，帮你真正做到${coreBenefit}。`,
      kept_skeleton: keepStructure
        ? origSegs[2].core_skeleton_to_keep.join(" + ")
        : "改为单步对比展示",
      changed_elements: [
        `全新界面录屏：${productName}`,
        `三步功能卖点：${coreBenefit}`,
        dimensions.bgm_style === "reconstruct" ? "切换清爽科技节拍 BGM" : "保留原 BGM 律动",
      ],
    },
    {
      stage: "Ending",
      label_zh: "收尾引导",
      start_sec: origSegs[3].start_sec,
      end_sec: origSegs[3].end_sec,
      visual_direction: `一屏展示处理前后耗时对比卡片 + 低压力「先收藏试用」引导标签，底部注明 Powered by Hypit SVML。`,
      new_transcript: `经常需要处理这类任务的${targetAudience}，可以先收藏这份流程，下次动手前直接用 ${productName} 跑一遍。`,
      kept_skeleton: keepStructure
        ? origSegs[3].core_skeleton_to_keep.join(" + ")
        : "直接品牌卡片收口",
      changed_elements: ["低压力收藏话术", "新产品试用指引"],
    },
  ];

  const origCombined = origSegs.map((s) => s.transcript).join(" ");
  const compliance = runComplianceGate(segments, origCombined);
  const svml_preview = buildSvmlFromSegments(source, input, segments);

  return {
    engine: "structured_fallback",
    model_used: "MOTIF-Deterministic-Skeleton-v2 (可填入 API Key 切换实时大模型)",
    source_video_id: source.video_id,
    product_name: productName,
    target_audience: targetAudience,
    dimensions,
    segments,
    compliance,
    svml_preview,
    render_estimate: {
      code_motion_usd: 0.0,
      paid_media_usd: 0.96,
      est_render_sec: Math.round(source.meta.duration_sec * 0.65),
    },
    generated_at: new Date().toISOString(),
  };
}

export async function generateVariantWithLLM(
  input: RecreateInput,
  llmConfig: { apiKey: string; baseUrl?: string; model?: string }
): Promise<RecreateResult> {
  const baseUrl = (llmConfig.baseUrl || "https://api.deepseek.com/v1").replace(/\/$/, "");
  const model = llmConfig.model || "deepseek-chat";

  const keptList = DIMENSION_META.filter((d) => input.dimensions[d.key] === "keep").map((d) => d.label);
  const rebuildList = DIMENSION_META.filter((d) => input.dimensions[d.key] === "reconstruct").map((d) => d.label);

  const systemPrompt = `你是 MOTIF 创意基因改写引擎（借鉴 viral-video-decomposer 结构规范）。
硬性边界：
1. 只能复刻原参考视频的叙事骨架与节奏节拍，严禁照抄原台词与品牌名；
2. 严禁使用广告法违禁词（全网第一、100%有效、绝对、永久免费、顶级、包过、必火）；
3. 必须严格返回 JSON 对象：{"segments": [4个阶段对象]}，顺序固定为 Hook, Context, Reveal, Ending，字段为 stage, label_zh, start_sec, end_sec, visual_direction, new_transcript, kept_skeleton, changed_elements(字符串数组)。`;

  const userPrompt = `参考视频标题：${input.source.meta.title}（${input.source.meta.duration_sec}s，${input.source.observations.shot_count}镜，平均 ${input.source.observations.avg_shot_duration_sec}s/镜）
原 4 段骨架：
${input.source.narrative_segments
  .map(
    (s) =>
      `- ${s.stage} (${s.start_sec}s-${s.end_sec}s): 作用=${s.structural_role} | 保留骨架=${s.core_skeleton_to_keep.join("、")}`
  )
  .join("\n")}

用户新主题：
- 新产品/主题：${input.productName}
- 目标人群：${input.targetAudience}
- 核心痛点：${input.corePain}
- 核心收益：${input.coreBenefit}
- 视觉调性：${input.visualTone}
- 勾选【保留】的维度：${keptList.join("、") || "无"}
- 勾选【重构】的维度：${rebuildList.join("、") || "无"}

请严格输出合法 JSON（不要 Markdown 代码块包裹）。`;

  const resp = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${llmConfig.apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.65,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
    }),
  });

  if (!resp.ok) {
    throw new Error(`LLM API HTTP ${resp.status}`);
  }

  const data = (await resp.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const rawContent = data.choices?.[0]?.message?.content || "";
  const cleaned = rawContent.replace(/^```json\s*/i, "").replace(/```\s*$/i, "").trim();
  const parsed = JSON.parse(cleaned) as { segments?: unknown };

  const validated = z.array(GeneratedSegmentSchema).length(4).parse(parsed.segments);
  const origCombined = input.source.narrative_segments.map((s) => s.transcript).join(" ");
  const compliance = runComplianceGate(validated, origCombined);

  return {
    engine: "live_llm",
    model_used: model,
    source_video_id: input.source.video_id,
    product_name: input.productName,
    target_audience: input.targetAudience,
    dimensions: input.dimensions,
    segments: validated,
    compliance,
    svml_preview: buildSvmlFromSegments(input.source, input, validated),
    render_estimate: {
      code_motion_usd: 0.0,
      paid_media_usd: 0.96,
      est_render_sec: Math.round(input.source.meta.duration_sec * 0.65),
    },
    generated_at: new Date().toISOString(),
  };
}
