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

export interface SampleProvenance {
  asset_nature: "synthetic_control_sample" | "real_collected" | "user_upload";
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
    source_url: string;
    performance_tier: PerformanceTier;
    metrics: {
      likes: number;
      collects: number;
      comments: number;
      follower_tier: string;
    };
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
    audio_facts: {
      speech_pace: string;
      has_voiceover: boolean;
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
      confidence: number;
    };
    emotional_arc: string;
    target_audience: string[];
    performance_hypothesis: string;
    confidence_overall: number;
  };
  narrative_segments: NarrativeSegment[];
  reusability: {
    production_difficulty: "low" | "medium" | "high";
    can_render_without_paid_video_model: boolean;
    hypit_template_ready: boolean;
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
  engine: "live_llm" | "structured_fallback";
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
    paid_media_usd: number;
    est_render_sec: number;
  };
  generated_at: string;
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
    mode: string;
    model_cost_usd: number;
    paid_broll_est_usd: number;
    render_elapsed_sec: number;
    frames: number;
    file_kb: number;
    structural_shot_alignment_pct: number;
    timing_drift_sec: number;
  };
  svml_source: string;
  copyright_boundary: string;
}

export interface EvalReport {
  run_at: string;
  suite_name: string;
  total_cases: number;
  split_note: string;
  headline_metrics: {
    schema_pass_rate_v1: number;
    schema_pass_rate_v2: number;
    tag_f1_v1: number;
    tag_f1_v2: number;
    search_recall_at_5: number;
    ood_refusal_rate: number;
    compliance_block_rate: number;
  };
  three_way_comparison: Array<{
    group: string;
    label: string;
    structural_completeness: number;
    hook_specificity: number;
    compliance_pass_rate: number;
    direct_adoption_rate: number;
    avg_ideation_min: number;
  }>;
  badcases: Array<{
    id: string;
    category: string;
    input_summary: string;
    v1_failure: string;
    v2_fix: string;
    status: "resolved";
  }>;
  case_breakdown: Array<{
    bucket: string;
    count: number;
    passed: number;
    metric_label: string;
    metric_value: string;
  }>;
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
