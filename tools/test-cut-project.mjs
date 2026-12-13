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

test("口语：中文数字、后置动词和半秒，按成片时间计算",()=>{
  for(const [text,seconds] of [
    ["请帮我把开头两秒剪掉。",8],["只留前五秒半",5.5],
    ["去掉最后半秒",9.5],["删掉开头一点五秒",8.5],
    ["把前 ３ 秒留下！",3],["请把第二个镜头删掉",8]
  ])assert.equal(lengthOf(revise(base,parseLocal(text,1)).plan),seconds,text);
  assert.equal(parseLocal("保留前二十三秒",1).seconds,23);
  for(const text of ["不要删除第二段","去掉中间两秒","去掉前两秒再保留后三秒","只留前三个镜头","删除最后两个镜头"])
    assert.equal(parseLocal(text,1),null,text);
});

test("尾镜按重排后的位置定位，居中裁剪跨镜头并更新替换素材偏移",async()=>{
  const {mediaOf}=await import("../src/lib/cut-project.ts");
  const p={...base,clips:[base.clips[2],base.clips[1],base.clips[0]],speed:2};
  const trim=t=>revise(p,parseLocal(t,p.speed)).plan;
  assert.deepEqual(trim("去掉最后一个镜头").clips.map(c=>c.id),[3,2]);
  assert.deepEqual(trim("保留倒数第一段").clips.map(c=>c.id),[1]);
  assert.deepEqual(trim("保留中间两秒").clips.map(c=>[c.start,c.end]),[[9,10],[4,6],[0,1]]);
  assert.equal(mediaOf(trim("保留中间半秒"))[0].offset,.5);
  assert.throws(()=>trim("保留中间六秒"));
});
