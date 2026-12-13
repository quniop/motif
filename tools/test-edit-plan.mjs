/** Run after tools/build-contract.mjs: node --test tools/test-edit-plan.mjs */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { createServer } from "node:http";
import { once } from "node:events";

const require = createRequire(import.meta.url);
const { onRequestPost } = require("./.tmp/build/functions/api/edit-plan.js");
const clips = [{ id: 2, start: 2, end: 5 }, { id: 4, start: 9, end: 16 }];
const body = {
  instruction: "再去掉最后一秒",
  history: ["删除第1段", "删除第3段", "改成2倍速"],
  clips, speed: 2,
  analysis: { hook_type: "字幕钩子", keyframes: ["私密截图"] },
};

test("edit-plan HTTP 契约 · 本地模型替身", async t => {
  let result;
  let context;
  let requests = 0;
  const server = createServer(async (req, res) => {
    requests++;
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const json = JSON.parse(Buffer.concat(chunks).toString());
    context = JSON.parse(json.messages[1].content);
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({
      choices: [{ message: { content: typeof result === "string" ? result : JSON.stringify(result) } }],
      usage: { total_tokens: 12 },
    }));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const defaults = { LLM_API_KEY: "fixture", LLM_BASE_URL: "http://127.0.0.1:" + server.address().port };
  async function call(modelOutput, overrides = {}, env = defaults) {
    result = modelOutput;
    const request = new Request("http://localhost/api/edit-plan", {
      method: "POST", body: JSON.stringify({ ...body, ...overrides }),
    });
    const response = await onRequestPost({ request, env });
    return { status: response.status, data: await response.json() };
  }

  assert.equal((await call(null, {}, {})).status, 503);
  assert.equal((await call(null, { clips: [] })).status, 400);
  assert.equal((await call(null, { clips: [clips[0], clips[0]] })).status, 400);
  assert.equal(requests, 0);

  const trim = { type: "trim", mode: "remove", side: "tail", seconds: 1 };
  const fence = String.fromCharCode(96).repeat(3);
  const { status, data } = await call(fence + "json\n" + JSON.stringify(trim) + "\n" + fence);
  assert.equal(status, 200);
  assert.deepEqual(data.action, { ...trim, seconds: 2 });
  assert.equal(data.trace.usage.total_tokens, 12);
  assert.deepEqual(context.history, body.history);
  assert.deepEqual(context.clips, clips);
  assert.deepEqual(context.analysis, { hook_type: "字幕钩子" });
  assert.equal(context.outputDurationSec, 5);

  for (const valid of [
    { type: "shot", mode: "keep", id: 4 },
    { type: "tone", value: "warm" },
    { type: "speed", value: 1.5 },
    { type: "mute", value: false },
  ]) {
    assert.deepEqual((await call(valid)).data.action, valid);
  }

  const remove = { type: "shot", mode: "remove", id: 2 };
  assert.equal((await call(remove, { clips: [clips[0]] })).status, 422);
  assert.equal((await call({ ...remove, id: 3 })).status, 422);
  assert.equal((await call({ ...trim, seconds: 5 })).status, 422);
  assert.equal((await call({ type: "unsupported" })).status, 422);
  for (const invalid of [
    "not json", { type: "speed", value: 1.25 }, { type: "tone", value: "cold" },
    { ...trim, command: "extra" }, [trim, remove],
  ]) {
    const failed = await call(invalid);
    assert.equal(failed.status, 502);
    assert.equal(failed.data.error_code, "INVALID_MODEL_OUTPUT");
    assert.equal(failed.data.trace.ok, false);
    assert.equal(failed.data.action, undefined);
  }

  // Multi-step mode: preflight every step against the previous state, never a prefix.
  const multi = {
    multi: true, tone: "warm", mute: true, speed: 1,
    instruction: "调到1.5倍速，截取前15秒，再恢复声音，最终时长15秒",
    clips: [{ id: 1, start: 0, end: 4 }, { id: 2, start: 4, end: 10 },
            { id: 4, start: 10, end: 19 }, { id: 6, start: 19, end: 24 }],
    analysis: {
      stage_summaries: ["痛点文案", "新功能预告", "演示界面", "品牌落版"],
      windows: [[0,4],[4,10],[10,19],[19,24]].map(([start,end]) => ({ start, end, sample: (start+end)/2 })),
    },
  };
  const fast = { type: "speed", value: 1.5 };
  const keep = { type: "trim", mode: "keep", side: "head", seconds: 15 };
  const sound = { type: "mute", value: false };
  const batch = await call({ actions: [fast, keep, sound] }, multi);
  assert.equal(batch.status, 200);
  assert.deepEqual(batch.data.actions, [fast, { ...keep, seconds: 22.5 }, sound]);
  assert.equal(batch.data.action, undefined);
  assert.equal(context.tone, "warm");
  assert.equal(context.mute, true);
  assert.deepEqual(context.analysis.windows, multi.analysis.windows);
  assert.equal((await call({ actions: [keep, fast, sound] }, multi)).status, 422);

  const byContent = { ...multi, instruction: "删去品牌落版，再剪掉最后一秒" };
  const windowEdit = { type: "window", number: 4, mode: "remove" };
  const semantic = await call({ actions: [windowEdit, trim] }, byContent);
  assert.deepEqual(semantic.data.actions, [{ type: "shot", id: 6, mode: "remove" }, trim]);

  const toggled = await call({ actions: [fast, trim, {type:"speed",value:0.5}, trim] },
    { ...multi, instruction: "先改1.5倍速剪尾1秒，再慢放到0.5倍剪尾1秒" });
  assert.deepEqual(toggled.data.actions.map(a => a.seconds ?? a.value), [1.5,1.5,0.5,0.5]);

  const ambiguous = [...multi.clips.slice(0,-1), { id: 5, start: 19, end: 21 }, { id: 6, start: 21, end: 24 }];
  for (const [actions, extra] of [
    [[sound, windowEdit], {analysis: null}],
    [[sound, windowEdit], {clips: ambiguous}],
    [[keep, windowEdit], {}],
    [[remove, remove], {}],
    [[fast, {...keep,seconds:17}], {}],
    [[fast, {type:"unsupported"}], {}],
  ]) {
    const failure = await call({ actions }, { ...byContent, ...extra });
    assert.equal(failure.status, 422);
    assert.equal(failure.data.actions, undefined);
    assert.equal(failure.data.trace.ok, false);
  }
  for (const invalid of [
    {actions: []}, {actions: Array(9).fill(trim)}, { actions: [fast], action: keep },
    {actions:[sound, {type:"other"}]}, fast,
  ]) {
    assert.equal((await call(invalid, multi)).status, 502);
  }
  assert.equal((await call({ actions: [trim] })).status, 502);
  assert.equal((await call({ type: "unsupported" }, multi)).status, 422);
});
