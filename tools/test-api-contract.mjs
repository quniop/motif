#!/usr/bin/env node
/**
 * 接口契约测试（真实运行，不产生任何付费调用）
 *
 * 验证目标：
 * 1. 未配置密钥 → 503 + NO_MODEL_CONFIGURED，且不产出任何"看起来成功"的方案
 * 2. 上游失败 → 502 + UPSTREAM_ERROR，不再静默回落模板
 * 3. 上游成功 → 200，且 trace 里能看到真实模型名、耗时、token
 * 4. 模板路径必须显式声明 engine=template
 * 5. 未知 source_video_id 必须 400，不能静默换成第一条语料
 * 6. BYOK 非 https 必须 400
 *
 * 用法：
 *   npx tsc functions/api/*.ts --outDir tools/.tmp/build ...（见 tools/README）
 *   node tools/test-api-contract.mjs
 */

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BUILD = path.join(__dirname, ".tmp", "build");

const recreate = require(path.join(BUILD, "functions/api/recreate.js"));
const analyze = require(path.join(BUILD, "functions/api/analyze.js"));
const regenerate = require(path.join(BUILD, "functions/api/regenerate-shot.js"));
const genFrame = require(path.join(BUILD, "functions/api/generate-frame.js"));
const genVideo = require(path.join(BUILD, "functions/api/generate-video.js"));

/* ---------------- mock 上游 ---------------- */

let upstreamMode = "ok";
let lastAuthHeader = null;

const SEGMENTS = [
  { stage: "Hook", label_zh: "开头抓人", start_sec: 0, end_sec: 3, visual_direction: "画面一：开场特写", new_transcript: "测试台词一", kept_skeleton: "骨架", changed_elements: ["x"] },
  { stage: "Context", label_zh: "铺垫痛点", start_sec: 3, end_sec: 8, visual_direction: "画面二：痛点铺陈", new_transcript: "测试台词二", kept_skeleton: "骨架", changed_elements: ["x"] },
  { stage: "Reveal", label_zh: "展示主体", start_sec: 8, end_sec: 18, visual_direction: "画面三：主体展示", new_transcript: "测试台词三", kept_skeleton: "骨架", changed_elements: ["x"] },
  { stage: "Ending", label_zh: "收尾引导", start_sec: 18, end_sec: 24, visual_direction: "画面四：收尾引导", new_transcript: "测试台词四", kept_skeleton: "骨架", changed_elements: ["x"] },
];

const server = http.createServer((req, res) => {
  lastAuthHeader = req.headers["authorization"] || null;
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    if (upstreamMode === "500") {
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: { message: "mock upstream internal error" } }));
      return;
    }
    const content = JSON.stringify({
      segments: SEGMENTS,
      hook_type: "测试钩子",
      hook_explanation: "测试解释",
      emotional_arc: "a→b",
      performance_hypothesis: "测试建议",
      stage_roles: upstreamMode === "incomplete" ? ["r1"] : ["r1", "r2", "r3", "r4"],
    });
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        choices: [{ message: { content } }],
        usage: { prompt_tokens: 11, completion_tokens: 22, total_tokens: 33 },
      })
    );
  });
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;
const mockBase = `http://127.0.0.1:${port}/v1`;

/* ---------------- 断言 ---------------- */

const results = [];
let failed = 0;

async function callHandler(handler, body, env, url = "http://localhost/api/test") {
  const request = new Request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const resp = await handler({ request, env });
  const json = await resp.json().catch(() => null);
  return { status: resp.status, json: json || {} };
}

async function caseRun(name, fn, expect) {
  let out;
  let err = null;
  try {
    out = await fn();
  } catch (e) {
    err = e;
  }
  const checks = [];
  if (err) {
    checks.push({ ok: false, note: `抛异常：${err.message}` });
  } else {
    for (const [k, v] of Object.entries(expect)) {
      const actual = k.split(".").reduce((o, key) => (o == null ? o : o[key]), out);
      checks.push({
        ok: actual === v,
        note: `期望 ${k}=${JSON.stringify(v)}，实得 ${JSON.stringify(actual)}`,
      });
    }
  }
  const pass = !err && checks.every((c) => c.ok);
  if (!pass) failed += 1;
  results.push({ name, pass, status: out?.status, checks, json: out?.json });
}

/* ---------------- 用例 ---------------- */

await caseRun(
  "recreate｜无任何密钥",
  () => callHandler(recreate.onRequestPost, { productName: "测试" }, {}),
  { status: 503, "json.error_code": "NO_MODEL_CONFIGURED" }
);

await caseRun(
  "recreate｜显式模板路径",
  () => callHandler(recreate.onRequestPost, { productName: "测试", engine: "template" }, {}),
  { status: 200, "json.engine": "template", "json.trace.engine": "template" }
);

upstreamMode = "500";
await caseRun(
  "recreate｜上游 500",
  () => callHandler(recreate.onRequestPost, { productName: "测试" }, {
    LLM_API_KEY: "test-key",
    LLM_BASE_URL: mockBase,
  }),
  { status: 502, "json.error_code": "UPSTREAM_ERROR" }
);

upstreamMode = "ok";
await caseRun(
  "recreate｜上游正常",
  () => callHandler(recreate.onRequestPost, { productName: "测试" }, {
    LLM_API_KEY: "test-key",
    LLM_BASE_URL: mockBase,
  }),
  { status: 200, "json.engine": "live_llm", "json.trace.ok": true, "json.trace.model": "deepseek-flash" }
);

await caseRun(
  "recreate｜未知 source_video_id",
  () => callHandler(recreate.onRequestPost, { source_video_id: "motif_999" }, {}),
  { status: 400, "json.error_code": "BAD_REQUEST" }
);

await caseRun(
  "recreate｜BYOK 非 https",
  () =>
    callHandler(
      recreate.onRequestPost,
      { productName: "测试", byok: { apiKey: "k", baseUrl: "http://evil.example.com/v1" } },
      {}
    ),
  { status: 400, "json.error_code": "BYOK_INVALID" }
);

await caseRun(
  "analyze｜无任何密钥",
  () => callHandler(analyze.onRequestPost, { fileName: "a.mp4", durationSec: 10 }, {}),
  { status: 503, "json.error_code": "NO_MODEL_CONFIGURED", "json.engine": "rules_only" }
);

upstreamMode = "500";
await caseRun(
  "analyze｜上游 500",
  () => callHandler(analyze.onRequestPost, { fileName: "a.mp4", durationSec: 10 }, {
    LLM_API_KEY: "test-key",
    LLM_BASE_URL: mockBase,
  }),
  { status: 502, "json.error_code": "UPSTREAM_ERROR" }
);

upstreamMode = "ok";
await caseRun(
  "analyze｜上游正常",
  () => callHandler(analyze.onRequestPost, { fileName: "a.mp4", durationSec: 10 }, {
    LLM_API_KEY: "test-key",
    LLM_BASE_URL: mockBase,
  }),
  { status: 200, "json.engine": "text_llm", "json.trace.ok": true }
);

await caseRun(
  "analyze｜拒绝倒序切点",
  () => callHandler(analyze.onRequestPost, { fileName: "a.mp4", durationSec: 10, cutsSec: [0, 5, 4] }, {}),
  { status: 400, "json.error_code": "BAD_REQUEST" }
);

upstreamMode = "incomplete";
await caseRun(
  "analyze｜拒绝缺段的模型结果",
  () => callHandler(analyze.onRequestPost, { fileName: "a.mp4", durationSec: 10 },
    { LLM_API_KEY: "test-key", LLM_BASE_URL: mockBase }),
  { status: 502, "json.trace.ok": false }
);
upstreamMode = "ok";

await caseRun(
  "analyze｜缺少 fileName",
  () => callHandler(analyze.onRequestPost, { durationSec: 10 }, {}),
  { status: 400, "json.error_code": "BAD_REQUEST" }
);

await caseRun(
  "regenerate-shot｜无密钥（不得伪造精修）",
  () =>
    callHandler(
      regenerate.onRequestPost,
      { segment: SEGMENTS[0], productName: "测试", targetAudience: "受众", visualStyle: "风格" },
      {}
    ),
  { status: 503, "json.error_code": "NO_MODEL_CONFIGURED" }
);

await caseRun(
  "generate-frame｜无密钥",
  () => callHandler(genFrame.onRequestPost, { productName: "测试" }, {}),
  { status: 503, "json.error_code": "NO_MODEL_CONFIGURED" }
);

await caseRun(
  "generate-video｜无密钥",
  () => callHandler(genVideo.onRequestPost, { productName: "测试" }, {}),
  { status: 503, "json.error_code": "NO_MODEL_CONFIGURED" }
);

await caseRun(
  "generate-video｜轮询非法 id",
  () => callHandler(genVideo.onRequestGet, {}, {
    ARK_API_KEY: "test-key",
  }, "http://localhost/api/generate-video?id=ab"),
  { status: 400, "json.error_code": "BAD_REQUEST" }
);

/* 全局断言：不得出现旧版伪装字段 */
upstreamMode = "ok";
const okRun = await callHandler(recreate.onRequestPost, { productName: "测试" }, {
  LLM_API_KEY: "test-key",
  LLM_BASE_URL: mockBase,
});
const forbidden = ["structured_fallback", "MOTIF-Local-Refiner", "MOTIF-Deterministic-Skeleton-v2"];
const leaked = forbidden.filter((f) => JSON.stringify(okRun.json).includes(f));
results.push({
  name: "全局｜不得出现旧版伪装字段",
  pass: leaked.length === 0,
  status: okRun.status,
  checks: [{ ok: leaked.length === 0, note: leaked.length ? `发现：${leaked.join(", ")}` : "通过" }],
});
if (leaked.length) failed += 1;

/* 凭证完整性 */
const trace = okRun.json.trace || {};
const traceOk = trace.call_id && trace.model && typeof trace.latency_ms === "number" && trace.ok === true;
results.push({
  name: "凭证｜trace 字段完整",
  pass: Boolean(traceOk),
  status: okRun.status,
  checks: [
    {
      ok: Boolean(traceOk),
      note: traceOk ? "call_id/model/latency_ms/ok 均存在" : `缺字段：${JSON.stringify(trace)}`,
    },
  ],
});
if (!traceOk) failed += 1;

server.close();

/* ---------------- 输出 ---------------- */

console.log("=== MOTIF API CONTRACT TEST ===");
for (const r of results) {
  console.log(`${r.pass ? "PASS" : "FAIL"}  ${r.name}  [HTTP ${r.status ?? "-"}]`);
  if (!r.pass) for (const c of r.checks.filter((x) => !x.ok)) console.log(`      ${c.note}`);
}
console.log(`\n合计 ${results.length} 项，失败 ${failed} 项`);

const outDir = path.join(__dirname, "..", "eval", "runs");
fs.mkdirSync(outDir, { recursive: true });
const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
fs.writeFileSync(
  path.join(outDir, `contract-${stamp}.json`),
  JSON.stringify(
    {
      run_at: new Date().toISOString(),
      total: results.length,
      failed,
      cases: results.map((r) => ({ name: r.name, pass: r.pass, http: r.status })),
    },
    null,
    2
  ),
  "utf-8"
);

process.exit(failed === 0 ? 0 : 1);
