import { buildStructuredFallback, DEFAULT_DIMENSIONS } from "./recreate-engine";
import type { CreativeDNA, CreativeProject } from "./types";

const STORAGE_KEY = "motif_projects_v2";

export function createSeedProjects(corpus: CreativeDNA[]): CreativeProject[] {
  const ref001 = corpus.find((c) => c.video_id === "motif_001") || corpus[0];
  const initialStoryboard = buildStructuredFallback({
    source: ref001,
    productName: "秋招助手",
    targetAudience: "应届求职者",
    corePain: "海投简历石沉大海、用大模型整篇改稿容易被编造虚假数字",
    coreBenefit: "对照岗位要求逐条修改，隐藏隐私信息，核对每一处事实",
    visualTone: "暖黑极简编辑风 + 柔和香槟金高亮",
    dimensions: DEFAULT_DIMENSIONS,
  });

  // Keep the starter film concise; saved projects are loaded independently.
  const scenes = [
    ["开场","投了那么多简历，为什么没回音？","用一圈柔和的光，衬托居中的提问。"],
    ["铺垫","想把经历写得更好，又怕 AI 改过头。","背景转暖，第二句跟随节奏出现。"],
    ["演示","对照岗位要求，逐条看看哪里能改。每一处改动，都由你确认。","用两段字幕依次展示修改与确认。"],
    ["结尾","让简历里的每一句，都有你的经历作证。","光晕收拢，保留产品名与结束语。"],
  ];
  initialStoryboard.segments = initialStoryboard.segments.map((seg,i)=>scenes[i] ? {
    ...seg, label_zh:scenes[i][0], new_transcript:scenes[i][1], visual_direction:scenes[i][2],
  } : seg);

  return [
    {
      id: "proj_flagship_24s",
      name: "秋招助手 · 产品发布短片",
      goal: "从投递简历的困惑切入，演示如何对照岗位要求修改简历。",
      product_name: "秋招助手",
      target_audience: "应届求职者",
      core_pain: "海投简历石沉大海、用大模型整篇改稿容易被编造虚假数字",
      core_benefit: "对照岗位要求逐条修改，隐藏隐私信息，核对每一处事实",
      visual_tone: "暖黑极简编辑风 + 柔和香槟金高亮",
      target_duration_sec: 24,
      status: "storyboard_ready",
      reference_video_id: "motif_001",
      composer: {
        narrative_source_id: "motif_001",
        visual_source_id: "motif_006",
        pacing_source_id: "motif_004",
      },
      extracted_elements: [
        {
          id: "ext_01",
          source_video_id: "motif_001",
          source_title: ref001.meta.title,
          stage: "Hook",
          timestamp: "00:00.0–00:03.5",
          skeleton: "3秒内双屏对比构图 + 反问+数字反差句式",
          transcript: ref001.narrative_segments[0].transcript,
        },
      ],
      dimensions: DEFAULT_DIMENSIONS,
      storyboard: initialStoryboard,
      updated_at: "2026-12-09 19:00",
    },
    {
      id: "proj_notes_20s",
      name: "AI 笔记软件 20 秒无真人宣传片",
      goal: "面向高校研究生与行业分析师，20 秒内展示播客/长文自动拆卡能力",
      product_name: "MemoCard 播客拆卡引擎",
      target_audience: "研究生与行业研究员",
      core_pain: "听完 2 小时深度播客转头全忘、3 万字逐字稿懒得翻",
      core_benefit: "30 秒自动抽取核心论断与原声时间戳卡片，支持自然语言召回",
      visual_tone: "暗调电影感 + 克制无衬线字幕",
      target_duration_sec: 20,
      status: "composed",
      reference_video_id: "motif_003",
      composer: {
        narrative_source_id: "motif_003",
        visual_source_id: "motif_002",
        pacing_source_id: "motif_003",
      },
      extracted_elements: [],
      dimensions: DEFAULT_DIMENSIONS,
      updated_at: "2026-12-09 18:30",
    },
  ];
}

export function loadProjects(corpus: CreativeDNA[]): CreativeProject[] {
  if (typeof window === "undefined") return createSeedProjects(corpus);
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createSeedProjects(corpus);
    const parsed = JSON.parse(raw) as CreativeProject[];
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
  } catch {
    // ignore storage errors
  }
  return createSeedProjects(corpus);
}

export function saveProjects(projects: CreativeProject[]) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
  } catch {
    // ignore
  }
}

export function createLocalUploadDNA(
  fileName: string,
  objectUrl: string,
  durationSec: number
): CreativeDNA {
  const dur = Math.max(4, Math.round(durationSec * 10) / 10);
  const s1 = Math.round(dur * 0.15 * 10) / 10;
  const s2 = Math.round(dur * 0.38 * 10) / 10;
  const s3 = Math.round(dur * 0.8 * 10) / 10;
  const estShots = Math.max(4, Math.round(dur / 2.5));
  const cuts = Array.from({ length: estShots }, (_, i) =>
    Math.round(((dur / estShots) * i) * 10) / 10
  );

  return {
    video_id: `upload_${Date.now().toString(36)}`,
    meta: {
      title: `本地导入：${fileName.replace(/\.[^.]+$/, "")}`,
      vertical: "用户自有参考视频",
      source_platform: "local_upload",
      source_url: fileName,
      // 本地导入没有平台表现数据，不冒充「精选结构」
      performance_tier: "medium",
      metrics: null,
      duration_sec: dur,
    },
    provenance: {
      asset_nature: "user_upload",
      asset_nature_label: "用户本地导入视频（浏览器端隐私处理，未上传服务器）",
      platform_format: "本地视频文件",
      author_tier_note: "用户自有参考素材",
      collected_at: new Date().toISOString().slice(0, 10),
      analysis_version: "MOTIF Local Browser Timeline Extractor v2.1",
      metrics_disclaimer: "本地视频已在浏览器内按黄金 4 段比例切分时间锚点，支持直接点选轨道定位与提取结构。",
    },
    palette: { bg: "#0B0B0D", accent: "#EAE0CC", secondary: "#34D399", surface: "#151519" },
    media: { video_url: objectUrl, poster_url: "", file_kb: 0 },
    observations: {
      description: "基于用户本地视频时长与时间轴自动切分的客观结构基线",
      shot_count: estShots,
      avg_shot_duration_sec: Math.round((dur / estShots) * 100) / 100,
      detected_cuts_sec: cuts,
      detector_engine: "Local Browser Timeline Slicer (可接入 CLI PySceneDetect 精切)",
      first_3s_visual: "本地视频首 3 秒画面（点击左侧播放器核验首帧构图与字幕信息密度）",
      visual_style: ["用户自有参考画面", "实拍/录屏素材"],
      audio_facts: {
        speech_pace: "待听审确认",
        analysis_status: "not_analyzed" as const,
        has_voiceover: null,
        bgm_tempo: "原片音轨",
        sound_effects: ["原片自带"],
      },
      caption_style: "原片内嵌字幕",
    },
    inferences: {
      description: "基于四段式短视频结构模板生成的待精修创意推断草稿",
      hook_mechanism: {
        type: "首 3 秒核心钩子窗口",
        explanation: `建议重点审视 00:00–00:${String(Math.min(3, Math.round(s1))).padStart(2, "0")} 的首帧冲突、文字承诺与画面信息差。`,
        evidence_timestamps: [`00:00-00:${String(Math.max(2, Math.min(5, Math.round(s1)))).padStart(2, "0")}`],
        confidence: null,
      },
      emotional_arc: "首帧阻断 → 痛点铺垫 → 核心演示 → 行动收口",
      target_audience: ["结合当前创意项目设定"],
      performance_hypothesis: "本地素材可直接提取叙事/节奏骨架，进入 Creative Composer 与其他参考基因混搭。",
      confidence_overall: null,
    },
    narrative_segments: [
      {
        stage: "Hook",
        label_zh: "开头抓人",
        start_sec: 0,
        end_sec: s1,
        visual_summary: "开场首帧与前 3 秒视觉冲击窗口",
        transcript: "（点击播放核对原片开场第一句钩子台词，可直接在分镜台中重构）",
        structural_role: "阻断划走，建立观看理由",
        replaceable_elements: ["原片主题", "具体场景", "口播文案"],
        core_skeleton_to_keep: ["前 3 秒信息聚焦", "首帧视觉锚点"],
      },
      {
        stage: "Context",
        label_zh: "铺垫痛点",
        start_sec: s1,
        end_sec: s2,
        visual_summary: "中前段场景痛点或背景铺陈",
        transcript: "（核对原片中前段如何用具体细节激发共鸣）",
        structural_role: "建立代入感与问题张力",
        replaceable_elements: ["痛点案例细节"],
        core_skeleton_to_keep: ["快节奏痛点切入"],
      },
      {
        stage: "Reveal",
        label_zh: "展示主角",
        start_sec: s2,
        end_sec: s3,
        visual_summary: "主展示区：核心产品演示或高光结果交付",
        transcript: "（核对原片如何分步骤展示核心解法或前后反差）",
        structural_role: "兑现首帧承诺，展示眼见为实的效果",
        replaceable_elements: ["产品界面", "功能步骤", "演示数据"],
        core_skeleton_to_keep: ["递进演示结构", "核心结果放大"],
      },
      {
        stage: "Ending",
        label_zh: "收尾引导",
        start_sec: s3,
        end_sec: dur,
        visual_summary: "结尾总结卡片与行动号召窗口",
        transcript: "（核对原片结尾收口节奏与低压力互动指令）",
        structural_role: "收束记忆点，引导收藏或试用",
        replaceable_elements: ["行动号召话术", "品牌落版"],
        core_skeleton_to_keep: ["短平快收口"],
      },
    ],
    reusability: {
      production_difficulty: "low",
      can_render_without_paid_video_model: true,
      template_ready: true,
      compliance_notes: ["请确保仅提取结构节奏，主体画面与台词全部重构为原创内容"],
    },
  };
}
