// Dry-run by default. --live calls the locally running studio, which can incur model costs.
// node tools/eval-edit-plan.mjs [--live]
import { isDeepStrictEqual } from "node:util";

const base = {
  multi: true, speed: 1, tone: "original", mute: false, history: [],
  clips: [[1,0,4],[2,4,6],[3,6,8],[4,8,10],[5,10,19],[6,19,24]]
    .map(([id,start,end]) => ({ id, start, end })),
  analysis: {
    windows: [[0,4],[4,10],[10,19],[19,24]].map(([start,end]) => ({start,end,sample:(start+end)/2})),
    stage_summaries: ["首屏提出灵感流失痛点", "新功能预告", "功能操作演示", "品牌落版与口号"],
  },
};
const fast = {type:"speed",value:1.5};
const mute = {type:"mute",value:true};
const keep = {type:"trim",mode:"keep",side:"head",seconds:22.5};
const cases = [
  ["先改到1.5倍速，再保留前15秒，最终时长15秒。最后静音。", [fast, keep, mute]],
  ["再快一档，然后从结尾去掉1秒", [{type:"speed",value:2},{type:"trim",mode:"remove",side:"tail",seconds:2}],
    {history:["先改到1.5倍速"],speed:1.5}],
  ["删掉品牌落版镜头，再调成黑白", [{type:"shot",mode:"remove",id:6},{type:"tone",value:"mono"}]],
  ["请先静音，再只保留第3段", [mute,{type:"shot",id:3,mode:"keep"}]],
  ["调到2倍速，再保留前15秒，最终时长15秒", null],
  ["先静音，然后给主角换背景", null],
  ["删除那个镜头", null, {analysis:undefined}],
];
const live = process.argv.includes("--live");
const origin = "http://127.0.0.1:3017";
if (!live) console.log("离线预览：不调用模型。传 --live 才会执行，可能产生模型费用。");
let passed = 0;
for (const [instruction, expected, overrides] of cases) {
  if (!live) {
    console.log(instruction, "→", expected ?? "应拒绝整单");
    continue;
  }
  const response = await fetch(origin + "/api/edit-plan", {
    method: "POST", headers: { origin, "Content-Type": "application/json" },
    body: JSON.stringify({...base, ...overrides, instruction}),
    signal: AbortSignal.timeout(35000),
  });
  const data = await response.json();
  const match = expected === null
    ? response.status === 422 && !data.actions && !data.action && data.trace?.ok === false
    : response.ok && data.trace?.ok === true && isDeepStrictEqual(data.actions, expected);
  if (match) passed++;
  console.log(match ? "PASS" : "FAIL", instruction, response.status, data.actions ?? data.error_code,
    data.trace?.model, data.trace?.latency_ms, "ms");
}
if (live) {
  console.log("通过",passed,"/",cases.length);
  if (passed !== cases.length) process.exitCode = 1;
}
