#!/usr/bin/env node
/**
 * 评测报告防伪校验。
 *
 * 作用：拦住「改了数字但没重跑」「手写成绩冒充实测」这类问题。
 * 用法：npm run eval:verify（本地或 CI 均可）
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const CORPUS_PATH = path.join(ROOT, "src", "data", "corpus.json");
const REPORT_PATH = path.join(ROOT, "src", "data", "eval_report.json");

const errors = [];
const warns = [];

if (!fs.existsSync(REPORT_PATH)) {
  console.error("FAIL: src/data/eval_report.json 不存在，请先运行 npm run eval:local");
  process.exit(1);
}

const corpus = JSON.parse(fs.readFileSync(CORPUS_PATH, "utf-8"));
const report = JSON.parse(fs.readFileSync(REPORT_PATH, "utf-8"));

// 1. 语料计数必须与报告一致
const byNature = corpus.reduce((acc, it) => {
  const k = it.provenance?.asset_nature || "unlabeled";
  acc[k] = (acc[k] || 0) + 1;
  return acc;
}, {});

const expected = {
  total: corpus.length,
  real_collected: byNature.real_collected || 0,
  licensed: (byNature.licensed_asset || 0) + (byNature.stock_licensed || 0),
  synthetic_control: byNature.synthetic_control_sample || 0,
};

for (const [k, v] of Object.entries(expected)) {
  if (report.corpus?.[k] !== v) {
    errors.push(`corpus.${k} 报告为 ${report.corpus?.[k]}，实际为 ${v}（改了语料却没重跑评测？）`);
  }
}

// 2. 指标自洽
for (const m of report.metrics || []) {
  if (!m.id || !m.label) errors.push(`指标缺少 id/label：${JSON.stringify(m)}`);
  if (m.status === "measured") {
    if (m.value === null || m.value === undefined) {
      errors.push(`指标 ${m.id} 标为已测量但 value 为 null`);
    }
    if (m.n === null || m.n === undefined) {
      errors.push(`指标 ${m.id} 标为已测量但缺少样本量 n`);
    }
    if (!m.method) errors.push(`指标 ${m.id} 标为已测量但缺少计算方式`);
  } else if (m.status === "not_measured") {
    if (m.value !== null) {
      errors.push(`指标 ${m.id} 标为未评测却带有数值 ${m.value}（禁止展示无来源数字）`);
    }
    if (!m.reason) errors.push(`指标 ${m.id} 标为未评测但没有说明缺失原因`);
  } else {
    errors.push(`指标 ${m.id} 的 status 非法：${m.status}`);
  }
}

// 3. 历史伪指标不得作为「测量值」出现（说明性文字里可以提及，用于披露历史）
const legacyValues = [93.4, 74.6, 80, 60, 84];
for (const m of report.metrics || []) {
  if (m.status === "measured" && legacyValues.includes(Number(m.value))) {
    errors.push(`指标 ${m.id} 的测量值 ${m.value} 与历史伪指标重合，请确认是否为真实测量`);
  }
}
if (Object.prototype.hasOwnProperty.call(report, "three_way_comparison")) {
  errors.push("报告中仍存在 three_way_comparison，该结构的历史数值为手写常量，必须移除");
}

// 4. 溯源字段
if (!report.run_id) errors.push("缺少 run_id");
if (!report.git_sha) errors.push("缺少 git_sha");
if (!report.generated_at || Number.isNaN(Date.parse(report.generated_at))) {
  errors.push("generated_at 缺失或不是合法时间");
}

// 4.1 内容指纹：报告必须对应「当前这份语料」，否则说明改了数据没重跑
if (!report.corpus_sha256) {
  errors.push("报告缺少 corpus_sha256（旧版报告），请重新运行 npm run eval:local");
} else {
  const currentSha = crypto
    .createHash("sha256")
    .update(fs.readFileSync(CORPUS_PATH))
    .digest("hex");
  if (report.corpus_sha256 !== currentSha) {
    errors.push(
      `语料内容已变更（报告指纹 ${report.corpus_sha256.slice(0, 12)}… ≠ 当前 ${currentSha.slice(
        0,
        12
      )}…），请重新运行 npm run eval:local`
    );
  }
}

// 4.2 commit sha 仅作展示，不参与判定：
// 提交动作本身会改变 HEAD，用 sha 当证据锚点必然脱钩。
// 真正能证明「报告对应这份数据」的是上面的 corpus_sha256 内容指纹。
let headSha = "";
try {
  headSha = execSync("git rev-parse --short HEAD", { cwd: ROOT, encoding: "utf-8" }).trim();
} catch {
  headSha = "unknown";
}

// 5. 采集缺口提示（不阻塞，但必须在报告中可见）
if ((report.corpus?.real_collected || 0) === 0) {
  warns.push("真实采集素材为 0 条：任何涉及真实广告表现的结论都必须标注为未验证");
}

for (const w of warns) console.warn(`WARN: ${w}`);

if (errors.length > 0) {
  console.error("=== EVAL REPORT VERIFY FAILED ===");
  for (const e of errors) console.error(`- ${e}`);
  process.exit(1);
}

console.log("=== EVAL REPORT VERIFY PASSED ===");
console.log(`run_id: ${report.run_id} · 生成时 HEAD: ${report.git_sha} · 当前 HEAD: ${headSha}`);
console.log(`语料指纹: ${report.corpus_sha256.slice(0, 16)}…（与当前语料一致）`);
console.log(
  `metrics: ${report.metrics.length} 项 · 已测量 ${
    report.metrics.filter((m) => m.status === "measured").length
  } · 未评测 ${report.metrics.filter((m) => m.status === "not_measured").length}`
);
