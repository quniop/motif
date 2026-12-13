export type PerformanceTier = "high" | "medium" | "low";

export type NarrativeStage = "Hook" | "Context" | "Reveal" | "Ending";

export interface NarrativeSegment {
  stage: NarrativeStage;
  label_zh: string;
  start_sec: number;
  end_sec: number;
  visual_summary: string;
  transcript: string;
  structural_role: string;
  replaceable_elements: string[];
  core_skeleton_to_keep: string[];
  keyframe_url?: string;
}

export type AssetNature =
  | "synthetic_control_sample"
  | "real_collected"
  | "licensed_asset"
  | "stock_licensed"
  | "user_upload";

export interface SampleProvenance {
  asset_nature: AssetNature;
  /** true 表示该条目可用于推断真实广告表现规律；合成控制组恒为 false */
  can_infer_real_performance?: boolean;
  license_ref?: string;
  tier_basis?: string;
  asset_nature_label: string;
  platform_format: string;
  author_tier_note: string;
  collected_at: string;
  analysis_version: string;
  metrics_disclaimer: string;
}

export interface CreativeDNA {
  video_id: string;
  meta: {
    title: string;
    vertical: string;
    source_platform: string;
    /** 真实可打开的来源地址；合成控制样本无来源，恒为空字符串 */
    source_url: string;
    /** 结构参考定位（精选结构/常规参考/对照研究），不是平台表现分层 */
    performance_tier: PerformanceTier;
    /** null = 没有平台互动数据；合成样本与本地导入一律为 null，禁止填示范值 */
    metrics: {
      likes: number;
      collects: number;
      comments: number;
      follower_tier: string;
    } | null;
    duration_sec: number;
  };
  provenance?: SampleProvenance;
  creative_style?: {
    key:
      | "product_reveal"
      | "software_motion"
      | "kinetic_type"
      | "brand_visual"
      | "scenario_story"
      | "abstract_concept";
    label: string;
    visual_signature: string;
  };
  asset_role?: "creative_template" | "real_case" | "experiment_sample";
  asset_role_label?: string;
  palette: {
    bg: string;
    accent: string;
    secondary: string;
    surface: string;
  };
  media: {
    video_url: string;
    poster_url: string;
    file_kb: number;
  };
  observations: {
    description: string;
    shot_count: number;
    avg_shot_duration_sec: number;
    detected_cuts_sec: number[];
    detector_engine?: string;
    first_3s_visual: string;
    visual_style: string[];
    /** analysis_status=not_analyzed 表示未做音频分析，UI 必须显示「未分析」而不是「无口播」 */
    audio_facts: {
      analysis_status?: "analyzed" | "not_analyzed";
      speech_pace: string;
      has_voiceover: boolean | null;
      bgm_tempo: string;
      sound_effects: string[];
    };
    caption_style: string;
  };
  inferences: {
    description: string;
    hook_mechanism: {
      type: string;
      explanation: string;
      evidence_timestamps: string[];
      /** null 表示没有可用的置信度测量，不得用占位小数冒充 */
      confidence: number | null;
    };
    emotional_arc: string;
    target_audience: string[];
    performance_hypothesis: string;
    confidence_overall: number | null;
  };
  narrative_segments: NarrativeSegment[];
  reusability: {
    production_difficulty: "low" | "medium" | "high";
    can_render_without_paid_video_model: boolean;
    template_ready: boolean;
    compliance_notes: string[];
  };
}

export interface IntentFilter {
  id: string;
  label: string;
  category: "domain" | "duration" | "visual" | "pacing" | "format";
  active: boolean;
}

export interface SearchMatch {
  item: CreativeDNA;
  score: number;
  reasons: string[];
  matched_conditions: string[];
  adjust_notes: string[];
}

export interface SearchResponse {
  query: string;
  refused: boolean;
  refusal_reason?: string;
  suggested_queries?: string[];
  parsed_intents: IntentFilter[];
  partial_match_notice?: string;
  results: SearchMatch[];
}

export type DimensionMode = "keep" | "reconstruct";

export interface DimensionConfig {
  narrative_structure: DimensionMode;
  editing_pace: DimensionMode;
  camera_framing: DimensionMode;
  visual_palette: DimensionMode;
  character_persona: DimensionMode;
  voiceover_script: DimensionMode;
  hero_product: DimensionMode;
  bgm_style: DimensionMode;
}

export interface ComplianceIssue {
  term: string;
  severity: "block" | "warn";
  stage: string;
  suggestion: string;
}

export interface GeneratedSegment {
  stage: NarrativeStage;
  label_zh: string;
  start_sec: number;
  end_sec: number;
  visual_direction: string;
  new_transcript: string;
  kept_skeleton: string;
  changed_elements: string[];
}

export interface RecreateResult {
  engine: "live_llm" | "template";
  model_used: string;
  source_video_id: string;
  product_name: string;
  target_audience: string;
  dimensions: DimensionConfig;
  segments: GeneratedSegment[];
  compliance: {
    passed: boolean;
    issues: ComplianceIssue[];
    transcript_overlap_pct: number;
  };
  svml_preview: string;
  render_estimate: {
    code_motion_usd: number;
    /** null = 未询价/未产生；禁止填估算常数 */
    paid_media_usd: number | null;
    /** null = 未测量；禁止用时长的固定比例推算 */
    est_render_sec: number | null;
  };
  generated_at: string;
  trace?: CallTrace;
}

export interface ShowcasePair {
  pair_id: string;
  title: string;
  source_video_id: string;
  source_title: string;
  source_video_url: string;
  source_poster_url: string;
  source_duration_sec: number;
  source_shot_count: number;
  variant_title: string;
  target_audience: string;
  variant_video_url: string;
  variant_poster_url: string;
  variant_duration_sec: number;
  variant_shot_count: number;
  kept_dimensions: string[];
  reconstructed_dimensions: string[];
  render_telemetry: {
    /** 渲染方式描述，用于区分「代码渲染」与「视频生成模型」 */
    mode: string;
    /** SVML 代码渲染不调用任何生成模型，恒为 0；非实测值不得写入 */
    model_cost_usd: number;
    /** 实测渲染耗时 */
    render_elapsed_sec: number;
    /** 实测成片帧数 */
    frames: number;
    /** 实测成片体积 */
    file_kb: number;
  };
  svml_source: string;
  copyright_boundary: string;
}

export type MetricStatus = "measured" | "not_measured";

export interface EvalMetric {
  id: string;
  label: string;
  status: MetricStatus;
  /** status=measured 时为实测值；not_measured 时必须为 null */
  value: number | null;
  unit?: "%" | "分" | "条" | "ms" | "s";
  n: number | null;
  method: string;
  /** not_measured 时说明缺什么才能测 */
  reason?: string;
}

export interface EvalReport {
  run_id: string;
  generated_at: string;
  git_sha: string;
  corpus: {
    total: number;
    real_collected: number;
    licensed: number;
    synthetic_control: number;
  };
  metrics: EvalMetric[];
  /** 尚未具备测量条件的实验，逐条写明依赖 */
  pending: Array<{ id: string; label: string; blocked_by: string }>;
  notes: string[];
}

export interface ExtractedHookNote {
  id: string;
  source_video_id: string;
  source_title: string;
  stage: NarrativeStage;
  timestamp: string;
  skeleton: string;
  transcript: string;
}

export interface ComposerRecipe {
  narrative_source_id: string;
  visual_source_id: string;
  pacing_source_id: string;
}

export interface CreativeProject {
  id: string;
  name: string;
  goal: string;
  product_name: string;
  target_audience: string;
  core_pain: string;
  core_benefit: string;
  visual_tone: string;
  target_duration_sec: number;
  status: "draft" | "anatomized" | "composed" | "storyboard_ready";
  reference_video_id: string;
  composer: ComposerRecipe;
  extracted_elements: ExtractedHookNote[];
  dimensions: DimensionConfig;
  storyboard?: RecreateResult;
  updated_at: string;
}

/* ---------- 调用凭证（前端与边缘函数共用） ---------- */

export type CallEngine =
  | "vision"
  | "text_llm"
  | "template"
  | "ark_image"
  | "ark_video"
  | "rules_only";

export type CallProvider = "ark" | "deepseek" | "byok" | "none";

export interface TraceUsage {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
}

export interface CallTrace {
  call_id: string;
  engine: CallEngine;
  provider: CallProvider;
  model: string;
  model_verified: boolean;
  started_at: string;
  latency_ms: number;
  upstream_status: number | null;
  ok: boolean;
  error_code?: string;
  usage?: TraceUsage;
  note?: string;
}
