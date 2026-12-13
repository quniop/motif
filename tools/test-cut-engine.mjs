import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { exportCut } from "./cut-engine.mjs";

const run = promisify(execFile);
test("real HTTP + FFmpeg: legacy, edits, multipart, burn-in, validation", async t => {
  const root = await mkdtemp(join(tmpdir(), "motif-test-cut-"));
  const invoke = async (...args) => (await run("ffmpeg", ["-v","error","-nostdin", ...args],
    { cwd: root, encoding: "buffer", windowsHide: true })).stdout;
  const app = createServer(async (req,res) => {
    const dir = await mkdtemp(join(root, "request-"));
    try { await exportCut(req,res,dir); }
    catch (e) { res.writeHead(e.cause === "input" ? 422 : 500).end(e.message); }
  });
  t.after(async () => {
    await new Promise(resolve => app.close(resolve));
    await rm(root, { recursive: true, force: true, maxRetries: 4 });
  });
  await new Promise(resolve => app.listen(0,"127.0.0.1",resolve));
  const url = "http://127.0.0.1:" + app.address().port;
  await invoke("-f","lavfi","-i","color=red:s=320x180:r=24:d=4","-f","lavfi","-i",
    "sine=frequency=440:duration=4","-c:v","libx264","-c:a","aac","source.mp4");
  await invoke("-f","lavfi","-i","color=blue:s=180x320:r=30:d=0.25","-c:v","libx264","blue.mp4");
  const source = await readFile(join(root,"source.mp4"));
  const replacement = await readFile(join(root,"blue.mp4"));
  const clips = [{id:1,start:0,end:1},{id:3,start:2,end:4}];
  async function send(plan, body=source, status=200) {
    const res = await fetch(url, { method:"POST", headers:{"X-Motif-Plan": JSON.stringify(plan)}, body });
    if (res.status !== status) assert.fail(res.status + " " + await res.text());
    if (status !== 200) return res.text();
    await writeFile(join(root, "out.mp4"), Buffer.from(await res.arrayBuffer()));
    return JSON.parse((await run("ffprobe", ["-v","error","-show_entries","stream=codec_type,duration","-of","json","out.mp4"],
      { cwd:root,windowsHide:true })).stdout).streams;
  }
  const frame = sec => invoke("-ss",String(sec),"-i","out.mp4","-frames:v","1","-pix_fmt","rgb24","-f","rawvideo","-");
  const center = pixels => [...pixels.subarray((90*320+160)*3,(90*320+160)*3+3)];
  const whites = pixels => {
    let count = 0;
    for(let i=0;i<pixels.length;i+=3)
      if(Math.min(pixels[i],pixels[i+1],pixels[i+2]) > 180) count++;
    return count;
  };
  function durations(streams, length, count) {
    assert.equal(streams.length, count);
    for (const stream of streams)
      assert.ok(Math.abs(Number(stream.duration)-length) < .05, JSON.stringify(stream));
  }
  durations(await send(clips), 3, 2);
  durations(await send({clips, speed:0.5, mute:true, tone:"mono"}), 6, 1);
  const gray = center(await frame(1));
  assert.ok(Math.max(...gray)-Math.min(...gray) <= 2);
  durations(await send({clips, speed:1.5, tone:"warm"}), 2, 2);
  durations(await send({clips, speed:2}), 1.5, 2);
  durations(await send([{start:0,end:0.2}], replacement), 0.2, 1);
  const captionPlan = { clips, captions:[{start:0,end:1,text:"第一条，含{符号}"}] };
  const withCaptions = await fetch(url, {method:"POST", body:source,
    headers:{"X-Motif-Plan":encodeURIComponent(JSON.stringify(captionPlan))}});
  assert.equal(withCaptions.status, 200);
  await writeFile(join(root, "out.mp4"), Buffer.from(await withCaptions.arrayBuffer()));
  assert.ok(whites(await frame(.3)) > 10);
  assert.equal(whites(await frame(2)),0);
  const form = new FormData();
  form.set("source",new Blob([source]),"source.mp4");
  form.set("replacement",new Blob([replacement]),"replacement.mp4");
  form.set("plan", JSON.stringify({clips,replaceId:3,speed:2,captions:[
    {start:1,end:2,text:"删掉的部分不可见"},
    {start:2.5,end:3.5,text:"中文测试"}
  ]}));
  durations(await send("multipart",form), 1.5, 2);
  const before = await frame(.25), during = await frame(1), after = await frame(1.35);
  assert.ok(center(before)[0] >= 240 && center(after)[2] >= 240);
  assert.equal(whites(before),0);
  assert.ok(whites(during) > 10);
  assert.equal(whites(after),0);
  // Deliberately submit mappings out of order. The offset must select
  // the yellow second half, never the green lead-in. The middle stays red.
  await invoke("-f","lavfi","-i","color=green:s=320x180:r=30:d=1","-f","lavfi","-i",
    "color=yellow:s=320x180:r=30:d=1","-filter_complex","[0:v][1:v]concat=n=2:v=1:a=0",
    "-c:v","libx264","two-colors.mp4");
  const mixed = await readFile(join(root,"two-colors.mp4"));
  const multi = new FormData();
  multi.set("source",new Blob([source]),"source.mp4");
  multi.set("replacement_1",new Blob([mixed]),"two-colors.mp4");
  multi.set("replacement_3",new Blob([replacement]),"blue.mp4");
  const multiPlan = {
    clips:[clips[0],{id:2,start:1,end:2},clips[1]],
    replacements:[{id:3,offset:3},{id:1,offset:1.25}],
    speed:2,tone:"warm",captions:[{start:2.25,end:3,text:"多素材字幕"}],
  };
  multi.set("plan",JSON.stringify(multiPlan));
  durations(await send("multipart",multi),2,2);
  const yellow = center(await frame(.1)), red = center(await frame(.7)), blue = center(await frame(1.8));
  assert.ok(yellow[0] > 215 && yellow[1] > 215 && yellow[2] < 50, yellow.join(","));
  assert.ok(red[0] > 215 && red[1] < 50 && red[2] < 50, red.join(","));
  assert.ok(blue[2] > 200 && blue[0] < 60, blue.join(","));
  assert.ok(whites(await frame(1.3)) > 10);
  const mono = await invoke("-i","out.mp4","-map","0:a:0","-f","s16le","-");
  assert.ok(mono.some(byte => byte !== 0), "original sound must survive");
  // Exactly-at-EOF on a 30fps input exercises sub-frame rounding in -ss.
  multi.set("plan",JSON.stringify({...multiPlan,replacements:[{id:1,offset:2},{id:3,offset:0}]}));
  durations(await send("multipart",multi),2,2);
  const tail = center(await frame(.4));
  assert.ok(tail[0] > 215 && tail[1] > 215 && tail[2] < 50, tail.join(","));
  for (const [replacements, message] of [
    [[{id:1,offset:-1}], /起点/],
    [[{id:1,offset:0},{id:1,offset:1}], /不重复/],
    [[{id:2,offset:0}], /缺少替换视频/],
    [[{id:5,offset:0}], /保留的镜头/],
    [Array(9).fill({id:1,offset:0}), /最多替换/],
  ]) {
    multi.set("plan",JSON.stringify({...multiPlan,replacements}));
    assert.match(await send("multipart",multi,422),message);
  }
  const eight = Array.from({length:8},(_,i)=>({id:i+1,start:i/2,end:(i+1)/2}));
  for (const {id} of eight) multi.set("replacement_" + id,new Blob([replacement]),"blue.mp4");
  multi.set("plan",JSON.stringify({clips:eight,replacements:eight.map(c=>({id:c.id,offset:1})),mute:true}));
  durations(await send("multipart",multi),4,1);
  assert.ok(center(await frame(3.9))[2] > 240);
  multi.append("replacement_9",new Blob([replacement]),"blue.mp4");
  assert.match(await send("multipart",multi,422), /最多替换/);
  assert.match(await send({clips,replaceId:3}, source, 422), /缺少替换视频/);
  assert.match(await send({clips,speed:5}, source, 422), /变速/);
  assert.match(await send({clips:[{start:-1,end:2}]},source,422), /片段时间/);
});
