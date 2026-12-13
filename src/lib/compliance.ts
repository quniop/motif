import type { ComplianceIssue, GeneratedSegment } from "./types";
import { LEXICON_VERSION, scan, type WordCategory } from "./sensitive-dfa";

const CATEGORY_LABEL: Record<WordCategory, string> = {
  absolute: "绝对化用语",
  guarantee: "效果担保",
  inducement: "诱导承诺",
  superstition: "封建迷信",
  investment: "投资回报承诺",
  medical: "医疗宣称",
  slogan: "结果担保话术",
};

export { LEXICON_VERSION };

function bigrams(text: string): Set<string> {
  const clean = text.replace(/[\s，。？！、；：“”‘’（）()\[\]\-—·.,!?:;]/g, "").toLowerCase();
  const set = new Set<string>();
  for (let i = 0; i < clean.length - 1; i++) {
    set.add(clean.slice(i, i + 2));
  }
  return set;
}

export function computeTranscriptOverlapPct(originalText: string, newText: string): number {
  const a = bigrams(originalText);
  const b = bigrams(newText);
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const bg of b) {
    if (a.has(bg)) shared++;
  }
  return Math.round((shared / b.size) * 1000) / 10;
}

export function runComplianceGate(
  segments: GeneratedSegment[],
  originalCombinedTranscript: string
): { passed: boolean; issues: ComplianceIssue[]; transcript_overlap_pct: number } {
  const issues: ComplianceIssue[] = [];

  for (const seg of segments) {
    const combined = `${seg.visual_direction} ${seg.new_transcript}`;
    const seen = new Set<string>();
    for (const hit of scan(combined)) {
      if (seen.has(hit.word)) continue;
      seen.add(hit.word);
      issues.push({
        term: `${hit.word}（${CATEGORY_LABEL[hit.category]}）`,
        severity: hit.severity,
        stage: `${seg.stage} (${seg.label_zh})`,
        suggestion: hit.suggestion,
      });
    }
  }

  const newCombined = segments.map((s) => s.new_transcript).join(" ");
  const overlapPct = computeTranscriptOverlapPct(originalCombinedTranscript, newCombined);

  if (overlapPct > 35) {
    issues.push({
      term: `原台词文字重合度偏高 (${overlapPct}%)`,
      severity: "block",
      stage: "版权边界门禁",
      suggestion: "请保持仅复用结构骨架，全量重构口播文案以降低重合度至 35% 以下",
    });
  }

  const hasBlock = issues.some((i) => i.severity === "block");
  return {
    passed: !hasBlock,
    issues,
    transcript_overlap_pct: overlapPct,
  };
}
