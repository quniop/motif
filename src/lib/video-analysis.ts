import { z } from "zod";

const line = z.string().trim().min(1).max(500);
const structure = z.object({
  motions: z.array(z.enum(["push","pull","left","right"])).length(4).optional().catch(undefined),
  hook_type: line,
  hook_explanation: line,
  emotional_arc: line,
  performance_hypothesis: line,
  stage_roles: z.array(line).length(4),
});

export const visual = structure.extend({
  first_3s_visual: line,
  visual_style: z.array(line).min(1).max(8),
  stage_summaries: z.array(line).length(4),
});
export const diagnosis = structure;
export type Analysis = z.infer<typeof structure> & Partial<z.infer<typeof visual>> & {
  _engine: "vision" | "text_llm";
  _model_used: string;
};

// The four buckets are sampling windows, not assertions about narrative content.
// Prefer distinct cuts when possible; never create an empty window on short clips.
export function evidenceWindows(duration: number, cuts: number[]) {
  const candidates = cuts.filter(t => t > 0 && t < duration);
  const edges = [0];
  for (const [i, ratio] of [0.16, 0.4, 0.82].entries()) {
    const target = ratio * duration;
    const available = candidates.filter(t => t > edges[i]);
    const options = candidates.length >= 3
      ? available.slice(0, available.length - (2 - i))
      : available.filter(t => Math.abs(t - target) <= duration * 0.09);
    edges.push(options.length
      ? options.reduce((a,b) => Math.abs(a-target) <= Math.abs(b-target) ? a : b)
      : target);
  }
  edges.push(duration);
  return edges.slice(0,4).map((start,i) => {
    const end = edges[i+1];
    return { start, end, sample: Math.min((start + end) / 2, i === 0 ? 1.5 : Infinity) };
  });
}
