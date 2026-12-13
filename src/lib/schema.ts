import { z } from "zod";

export const NarrativeSegmentSchema = z.object({
  stage: z.enum(["Hook", "Context", "Reveal", "Ending"]),
  label_zh: z.string().min(2),
  start_sec: z.number().min(0),
  end_sec: z.number().positive(),
  visual_summary: z.string().min(4),
  transcript: z.string().min(4),
  structural_role: z.string().min(4),
  replaceable_elements: z.array(z.string().min(1)).min(1),
  core_skeleton_to_keep: z.array(z.string().min(1)).min(1),
  keyframe_url: z.string().optional(),
});

export const CreativeDNASchema = z.object({
  video_id: z.string().min(3),
  meta: z.object({
    title: z.string().min(3),
    vertical: z.string().min(2),
    source_platform: z.string().min(2),
    // 合成控制样本没有真实来源，允许为空；有来源时必须是真地址
    source_url: z.string(),
    performance_tier: z.enum(["high", "medium", "low"]),
    // 没有平台互动数据时为 null，不再要求填示范值
    metrics: z
      .object({
        likes: z.number().int().min(0),
        collects: z.number().int().min(0),
        comments: z.number().int().min(0),
        follower_tier: z.string().min(2),
      })
      .nullable(),
    duration_sec: z.number().positive(),
  }),
  observations: z.object({
    description: z.string().min(4),
    shot_count: z.number().int().positive(),
    avg_shot_duration_sec: z.number().positive(),
    detected_cuts_sec: z.array(z.number().min(0)).min(1),
    first_3s_visual: z.string().min(4),
    visual_style: z.array(z.string().min(1)).min(1),
    audio_facts: z.object({
      speech_pace: z.string().min(2),
      has_voiceover: z.boolean(),
      bgm_tempo: z.string().min(2),
      sound_effects: z.array(z.string()),
    }),
    caption_style: z.string().min(2),
  }),
  inferences: z.object({
    description: z.string().min(4),
    hook_mechanism: z.object({
      type: z.string().min(2),
      explanation: z.string().min(6),
      evidence_timestamps: z.array(z.string().regex(/^\d{2}:\d{2}-\d{2}:\d{2}$/)).min(1),
      confidence: z.number().min(0).max(1),
    }),
    emotional_arc: z.string().min(4),
    target_audience: z.array(z.string().min(1)).min(1),
    performance_hypothesis: z.string().min(8),
    confidence_overall: z.number().min(0).max(1),
  }),
  narrative_segments: z
    .array(NarrativeSegmentSchema)
    .length(4)
    .refine(
      (segs) =>
        segs[0].stage === "Hook" &&
        segs[1].stage === "Context" &&
        segs[2].stage === "Reveal" &&
        segs[3].stage === "Ending",
      { message: "Narrative segments must follow Hook -> Context -> Reveal -> Ending order" }
    ),
  reusability: z.object({
    production_difficulty: z.enum(["low", "medium", "high"]),
    can_render_without_paid_video_model: z.boolean(),
    template_ready: z.boolean(),
    compliance_notes: z.array(z.string()),
  }),
});

export const GeneratedSegmentSchema = z.object({
  stage: z.enum(["Hook", "Context", "Reveal", "Ending"]),
  label_zh: z.string().min(2),
  start_sec: z.number().min(0),
  end_sec: z.number().positive(),
  visual_direction: z.string().min(4),
  new_transcript: z.string().min(4),
  kept_skeleton: z.string().min(2),
  changed_elements: z.array(z.string().min(1)).min(1),
});
