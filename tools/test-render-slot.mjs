import test from "node:test";
import assert from "node:assert/strict";
import {EventEmitter} from "node:events";
import {createRenderSlot} from "./render-slot.mjs";

test("连续提交：前一个任务清理完毕后再启动下一个，且不会重复释放",async()=>{
  const acquire=createRenderSlot();
  const first=await acquire(new EventEmitter());
  let started=false;
  const next=acquire(new EventEmitter()).then(release=>{started=true;return release});
  await Promise.resolve();
  assert.equal(started,false);
  assert.equal(await acquire(new EventEmitter()),null);
  first();
  const second=await next;
  assert.equal(typeof second,"function");
  first();
  const last=acquire(new EventEmitter());
  assert.ok(last instanceof Promise);
  second();
  (await last)();
});

test("等待中断或超时会移除等候请求，保留当前任务",async()=>{
  const acquire=createRenderSlot(25);
  const first=await acquire(new EventEmitter());
  const response=new EventEmitter();
  const canceled=acquire(response);
  response.emit("close");
  assert.equal(await canceled,null);
  assert.equal(response.listenerCount("close"),0);
  assert.equal(await acquire(response),null);
  assert.equal(response.listenerCount("close"),0);
  const next=acquire(response);
  first();
  (await next)();
});
