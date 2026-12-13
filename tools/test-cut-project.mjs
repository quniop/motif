import assert from "node:assert/strict";
import { test } from "node:test";
import { revise, parseLocal, lengthOf } from "../src/lib/cut-project.ts";

const base = {
  clips: [{id:1,start:0,end:4},{id:2,start:4,end:6},{id:3,start:6,end:10}],
  speed:1, tone:"original", mute:false, captions:[{start:7,end:9,text:"示例"}],
  replacement:{id:2,file:new File(["abc"],"test.mp4")},
};

test("版本隔离：删除替换镜头后丢弃替换，原版本与字幕原片时间不变",()=>{
  const {plan} = revise(base,parseLocal("删除第2段",1));
  assert.equal(plan.replacement,undefined);
  assert.equal(base.replacement.id,2);
  assert.equal(plan.captions[0].start,7);
  assert.equal(lengthOf(plan),8);
  assert.equal(lengthOf(base),10);
});

test("倍速下按成片秒数裁剪，跨越已删除的镜头",()=>{
  const {plan} = revise({...base,speed:2},parseLocal("删掉第2段",2));
  const tail = revise(plan,parseLocal("保留后3秒",2)).plan;
  assert.deepEqual(tail.clips,[{id:1,start:2,end:4},{id:3,start:6,end:10}]);
  assert.equal(lengthOf(tail),3);
  const head = revise(plan,parseLocal("去掉后1秒",2)).plan;
  assert.equal(head.clips.at(-1).end,8);
  assert.equal(lengthOf(head),3);
});

test("越界、空片与无效镜头均拒绝",()=>{
  for (const cmd of ["去掉前10秒","保留后20秒","删除第4段"])
    assert.throws(()=>revise(base,parseLocal(cmd,1)));
  assert.equal(parseLocal("整体再快一档",1),null);
});

test("多段素材随裁剪调整起点，旧版本与未裁镜头不变", async()=>{
  const { replaceMedia,mediaOf } = await import("../src/lib/cut-project.ts");
  const file = new File(["short"],"clip.mp4");
  const next = replaceMedia(base,[{id:1,file,offset:0.5},{id:3,file,offset:1}],100);
  const trimmed = revise(next,parseLocal("去掉前2秒",1)).plan;
  assert.equal(mediaOf(trimmed).find(r=>r.id===1).offset,2.5);
  assert.equal(mediaOf(next).find(r=>r.id===1).offset,0.5);
  assert.equal(mediaOf(trimmed).find(r=>r.id===3).offset,1);
  const removed = revise(trimmed,parseLocal("删除第2段",1)).plan;
  assert.deepEqual(mediaOf(removed).map(m=>m.id),[1,3]);
  assert.throws(()=>replaceMedia(next,[{id:1,file,offset:0}],300*1024*1024));
});
