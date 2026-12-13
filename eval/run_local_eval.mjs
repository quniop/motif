#!/usr/bin/env node
/**
 * MOTIF 本地评测脚本（真实测量版）
 *
 * 原则：
 * 1. 只登记「这台机器现在就能算出来」的指标；算不出的写 not_measured 并注明缺什么。
 * 2. 不出现任何字面量成绩，不乘系数，不预置对照结果。
 * 3. 报告带 run_id / git_sha / 生成时间，可被 verify_report.mjs 复算校验。
 *
 * 用法：npm run eval:local
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { execSync } from "node:child_process";
import { z } from "zod";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const CORPUS_PATH = path.join(ROOT, "src", "data", "corpus.json");
const OUT_PATH = path.join(ROOT, "src", "data", "eval_report.json");

const corpus = JSON.parse(fs.readFileSync(CORPUS_PATH, "utf-8"));

/* ------------------------------------------------------------------ *
 * 1. 内置样本结构校验（这是数据契约自洽性检查，不是模型输出通过率）
 * ------------------------------------------------------------------ */

const SegmentSchema = z.object({
  stage: z.enum(["Hook", "Context", "Reveal", "Ending"]),
  label_zh: z.string().min(2),
  start_sec: z.number().min(0),
  end_sec: z.number().positive(),
  visual_summary: z.string().min(4),
  transcript: z.string().min(2),
  structural_role: z.string().min(4),
  replaceable_elements: z.array(z.string()).min(1),
  core_skeleton_to_keep: z.array(z.string()).min(1),
});

const ItemSchema = z
  .object({
    video_id: z.string().min(3),
    meta: z.object({
      title: z.string().min(3),
      vertical: z.string().min(2),
      duration_sec: z.number().positive(),
      performance_tier: z.enum(["high", "medium", "low"]),
    }),
    observations: z.object({
      shot_count: z.number().int().positive(),
      avg_shot_duration_sec: z.number().positive(),
      detected_cuts_sec: z.array(z.number().min(0)).min(1),
      first_3s_visual: z.string().min(4),
    }),
    inferences: z.object({
      hook_mechanism: z.object({
        type: z.string().min(2),
        explanation: z.string().min(6),
        evidence_timestamps: z.array(z.string()).min(1),
      }),
    }),
    narrative_segments: z.array(SegmentSchema).length(4),
    reusability: z.object({
      production_difficulty: z.enum(["low", "medium", "high"]),
      compliance_notes: z.array(z.string()).min(1),
    }),
  })
  .passthrough();

const schemaResults = corpus.map((item) => ItemSchema.safeParse(item).success);
const schemaPassed = schemaResults.filter(Boolean).length;

/* ------------------------------------------------------------------ *
 * 2. 来源标注覆盖率（真实计数）
 * ------------------------------------------------------------------ */

const provenanceOk = corpus.filter(
  (it) => it.provenance && typeof it.provenance.asset_nature === "string"
).length;

const byNature = corpus.reduce((acc, it) => {
  const k = it.provenance?.asset_nature || "unlabeled";
  acc[k] = (acc[k] || 0) + 1;
  return acc;
}, {});

/* ------------------------------------------------------------------ *
 * 3. 组装报告
 * ------------------------------------------------------------------ */

let gitSha = "unknown";
try {
  gitSha = execSync("git rev-parse --short HEAD", { cwd: ROOT, encoding: "utf-8" }).trim();
} catch {
  // 非 git 环境仍可生成报告
}

const now = new Date();
const stamp = now.toISOString().replace(/[-:T]/g, "").slice(0, 14);
const runId = `local-${stamp}`;

// 内容指纹：用于拦住「改了语料/脚本却没重跑」，比 commit sha 更可靠
// （提交动作本身会改变 sha，但不会改变语料内容）
const corpusSha256 = crypto
  .createHash("sha256")
  .update(fs.readFileSync(CORPUS_PATH))
  .digest("hex");

const pct = (a, b) => (b === 0 ? null : Math.round((a / b) * 1000) / 10);

const report = {
  run_id: runId,
  generated_at: now.toISOString(),
  git_sha: gitSha,
  corpus_sha256: corpusSha256,
  corpus: {
    total: corpus.length,
    real_collected: byNature.real_collected || 0,
    licensed: (byNature.licensed_asset || 0) + (byNature.stock_licensed || 0),
    synthetic_control: byNature.synthetic_control_sample || 0,
  },
  metrics: [
    {
      id: "schema_internal",
      label: "内置样本结构校验通过率",
      status: "measured",
      value: pct(schemaPassed, corpus.length),
      unit: "%",
      n: corpus.length,
      method:
        "对 src/data/corpus.json 逐条跑 Zod 子集校验（4 段结构、切点数组、证据时间戳等）。这是数据契约自洽性检查，不是模型输出的 Schema 通过率。",
    },
    {
      id: "provenance_coverage",
      label: "来源字段标注覆盖率",
      status: "measured",
      value: pct(provenanceOk, corpus.length),
      unit: "%",
      n: corpus.length,
      method: "统计 provenance.asset_nature 字段存在且为合法枚举的条目占比。",
    },
    {
      id: "tag_macro_f1",
      label: "创意标签 Macro-F1",
      status: "not_measured",
      value: null,
      n: null,
      method: "需要人工标注的标签真值（逐标签 TP/FP/FN）。",
      reason: "仓库内无人工标注集；历史版本中的乘系数结果已删除，不作为基线。",
    },
    {
      id: "retrieval_recall5",
      label: "素材检索 Recall@5",
      status: "not_measured",
      value: null,
      n: null,
      method: "需要独立的 query→相关素材标注对。",
      reason: "现有检索用例的期望结果取自被检索的语料本身，属循环验证，不构成召回率。",
    },
    {
      id: "ood_refusal",
      label: "库外拒答率",
      status: "not_measured",
      value: null,
      n: null,
      method: "需要≥30 条冻结的域外查询并双人复核。",
      reason: "当前仅 5 条手写用例，且未冻结版本；可在 04 节沙盒中实时验证逻辑是否生效。",
    },
    {
      id: "compliance_gate",
      label: "广告法门禁通过率",
      status: "not_measured",
      value: null,
      n: null,
      method: "需要覆盖绝对化用语、诱导、封建迷信等类别的冻结用例集。",
      reason: "当前仅 5 条手写用例，样本量不足以支撑通过率。",
    },
    {
      id: "cut_boundary_error",
      label: "切镜边界误差",
      status: "not_measured",
      value: null,
      n: null,
      method: "需要人工核对的真实切点真值（绝对误差均值或 IoU）。",
      reason: "现有切点由脚本自渲染素材测回，缺少人工真值，无法评估准确度。",
    },
    {
      id: "ab_comparison",
      label: "A/B/C 三组对照",
      status: "not_measured",
      value: null,
      n: null,
      method: "固定 20 个任务 × 三组条件 × 同模型，人工盲评 4 维评分。",
      reason: "本轮未执行；旧版本中的 60/84/100 等数值为手写常量，已删除。",
    },
    {
      id: "video_gen_success",
      label: "视频生成任务成功率",
      status: "not_measured",
      value: null,
      n: null,
      method: "按 create→poll 全流程统计成功/失败，记录失败原因。",
      reason: "本轮未调用付费视频模型，无任务记录。",
    },
    {
      id: "cost_per_clip",
      label: "单条可用成片成本",
      status: "not_measured",
      value: null,
      n: null,
      method: "按官方计费口径 + 实际 token 用量计算。",
      reason: "本轮未产生付费调用；旧版本中的 0.96 美元为常数，已删除。",
    },
    {
      id: "call_latency",
      label: "模型调用中位耗时",
      status: "not_measured",
      value: null,
      n: null,
      method: "从本机调用凭证（localStorage）读取真实 latency_ms 取中位数。",
      reason: "本机尚无调用记录；产生真实调用后可在 Lab 03 节查看。",
    },
  ],
  pending: [
    {
      id: "annotation_set_v1",
      label: "人工标注集 v1（30 真实 + 15 合成对照）",
      blocked_by: "真实素材采集完成 + 标注规范冻结",
    },
    {
      id: "analysis_strategy_ab",
      label: "分析策略对照（固定四帧 / 自适应关键帧 / 自适应+语音转录）",
      blocked_by: "标注集 + 模型调用预算",
    },
    {
      id: "abc_text",
      label: "文本分镜三组对照（自然语言 / 参考视频 / 结构约束）",
      blocked_by: "冻结任务集 + 预算批准",
    },
    {
      id: "abc_video",
      label: "视频生成对照（独立设计，不与文本结果混用）",
      blocked_by: "视频生成预算 + 模型开通状态确认",
    },
  ],
  notes: [
    "本报告为确定性本地计算，不消耗模型额度。",
    "not_measured 表示尚未具备测量条件，不代表能力缺失或失败。",
    "历史版本中的乘系数结果、虚构三组对照与手写字面量均已移除，不再保留任何历史数值。",
  ],
};

fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
fs.writeFileSync(OUT_PATH, JSON.stringify(report, null, 2), "utf-8");

const measured = report.metrics.filter((m) => m.status === "measured");
console.log("=== MOTIF LOCAL EVAL (deterministic, no model calls) ===");
console.log(`run_id:        ${report.run_id}`);
console.log(`git_sha:       ${report.git_sha}`);
console.log(`corpus:        total=${report.corpus.total} real=${report.corpus.real_collected} licensed=${report.corpus.licensed} synthetic=${report.corpus.synthetic_control}`);
for (const m of measured) {
  console.log(`${m.label}: ${m.value}${m.unit} (n=${m.n})`);
}
console.log(`not_measured:  ${report.metrics.length - measured.length} 项（原因见报告）`);
console.log(`written:       src/data/eval_report.json`);
