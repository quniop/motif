import { mediaOf, replaceMedia, type Plan, type Revision, type Clip } from "./cut-project";

export type Span = Clip & { from: number; to: number };
export type Edge = "start" | "end";
export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const minClip = 0.041; // Leave headroom for the encoder's 40 ms floor.

export function timelineSpans(plan: Plan): Span[] {
  let position = 0;
  return plan.clips.map(c => {
    const from = position;
    position += (c.end - c.start) / plan.speed;
    return { ...c, from, to: position };
  });
}

export function splitClip(plan: Plan, time: number, originalBytes: number): Revision {
  const span = timelineSpans(plan).find(c => c.from <= time && time < c.to);
  if (!span) throw new Error("请把播放头放在要分割的镜头内");
  const cut = span.start + (time - span.from) * plan.speed;
  if (cut - span.start < minClip || span.end - cut < minClip)
    throw new Error("播放头太靠近切点，请移到片段内部");
  if (plan.clips.length >= 50) throw new Error("当前方案最多支持 50 段");
  const id = Math.max(...plan.clips.map(c => c.id)) + 1;
  const clips = plan.clips.flatMap(c => c.id !== span.id ? [c] : [
    { ...c, end:cut }, { ...c, id, start:cut },
  ]);
  const media = mediaOf(plan).find(r => r.id === span.id);
  const next = { ...plan, clips };
  return {
    label: "分割第 " + span.id + " 段",
    plan: media
      ? replaceMedia(next, [{ ...media, id, offset:media.offset + (cut - span.start) }], originalBytes)
      : next,
  };
}

// Insertion slots are boundaries in the current (pre-drag) sequence, 0..N.
export function moveClip(plan: Plan, id: number, slot: number): Revision | null {
  const index = plan.clips.findIndex(c => c.id === id);
  if (index < 0 || !Number.isInteger(slot) || slot < 0 || slot > plan.clips.length ||
      slot === index || slot === index + 1) return null;
  const clips = plan.clips.slice();
  const [clip] = clips.splice(index, 1);
  const target = slot > index ? slot - 1 : slot;
  clips.splice(target, 0, clip);
  return { label: "将第 " + id + " 段移至位置 " + (target + 1), plan:{ ...plan, clips } };
}

// Source ranges stay disjoint even after the output sequence is reordered.
// A replacement can extend left only as far as its real media offset allows.
export function trimEdge(plan: Plan, id: number, edge: Edge, deltaSeconds: number, duration: number): Revision | null {
  const clip = plan.clips.find(c => c.id === id);
  if (!clip || !Number.isFinite(deltaSeconds)) return null;
  const replacements = mediaOf(plan);
  const media = replacements.find(r => r.id === id);
  const left = Math.max(0, media ? clip.start - media.offset : 0,
    ...plan.clips.filter(c => c.end <= clip.start).map(c => c.end));
  const right = Math.min(duration, ...plan.clips.filter(c => c.start >= clip.end).map(c => c.start));
  const target = clip[edge] + deltaSeconds * plan.speed;
  const value = edge === "start"
    ? clamp(target, left, clip.end - minClip)
    : clamp(target, clip.start + minClip, right);
  if (Math.abs(value - clip[edge]) < 0.00001) return null;
  const clips = plan.clips.map(c => c.id === id ? { ...c, [edge]:value } : c);
  const next = { ...plan, clips };
  if (media && edge === "start") {
    next.replacements = replacements.map(r => r.id === id
      ? { ...r, offset: Math.max(0, r.offset + (value - clip.start)) } : r);
    delete next.replacement;
  }
  return { label:"裁剪第 " + id + " 段" + (edge === "start" ? "开头" : "结尾"), plan:next };
}

export function timelineCaptions(plan: Plan, spans: Span[]) {
  return spans.flatMap(c => plan.captions.flatMap(line => {
    const start = Math.max(line.start, c.start);
    const end = Math.min(line.end, c.end);
    return start < end ? [{
      from:c.from + (start - c.start) / plan.speed,
      to:c.from + (end - c.start) / plan.speed,
      text:line.text,
    }] : [];
  }));
}
