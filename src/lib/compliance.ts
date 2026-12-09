import type { ComplianceIssue, GeneratedSegment } from "./types";

interface Rule {
  pattern: RegExp;
  term: string;
  severity: "block" | "warn";
  suggestion: string;
}

const COMPLIANCE_RULES: Rule[] = [
  {
    pattern: /全网第一|第一名|行业第一|史上最强/,
    term: "绝对化排名用语（全网第一/史上最强）",
    severity: "block",
    suggestion: "改为具体量化事实，如“实测耗时缩短 80%”或“个人高频复用”",
  },
  {
    pattern: /100%有效|100%准确|绝对有效|零失误|零误差|百分百/,
    term: "绝对化效果承诺（100%/零误差/绝对）",
    severity: "block",
    suggestion: "改为可验证的边界表述，如“附原文溯源页码便于复核”",
  },
  {
    pattern: /永久免费|彻底免费|无任何限制/,
    term: "绝对免费承诺（永久免费）",
    severity: "warn",
    suggestion: "改为“提供免费基础额度”或“开源自部署免费体验”",
  },
  {
    pattern: /顶级|国家级|最佳|最顶尖|必火|稳赚/,
    term: "广告法高敏极限词（顶级/最佳/必火）",
    severity: "block",
    suggestion: "替换为客观场景描述或实测指标对比",
  },
  {
    pattern: /包过|稳拿\s*offer|躺赢/i,
    term: "结果担保类高风险话术（包过/稳拿）",
    severity: "block",
    suggestion: "改为“降低筛选成本、提升岗位匹配度”",
  },
];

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
    for (const rule of COMPLIANCE_RULES) {
      if (rule.pattern.test(combined)) {
        issues.push({
          term: rule.term,
          severity: rule.severity,
          stage: `${seg.stage} (${seg.label_zh})`,
          suggestion: rule.suggestion,
        });
      }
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
