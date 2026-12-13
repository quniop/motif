import {createRenderSlot} from "./render-slot.mjs";
import { remix } from "./hypit-remix.mjs";
import next from "next";
import { onRequestPost } from "./.tmp/build/functions/api/analyze.js";
import { createServer } from "node:http";
import { onRequestPost as matchClips } from "./.tmp/build/functions/api/match-clips.js";
import { onRequestPost as editPlan } from "./.tmp/build/functions/api/edit-plan.js";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createReadStream } from "node:fs";
import { pipeline } from "node:stream/promises";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { exportCut } from "./cut-engine.mjs";
import { transcribe } from "./transcribe.mjs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const hostname = "127.0.0.1", port = 3017;
const origin = "http://" + hostname + ":" + port;
const app = next({ dev: true, hostname, port });
const handle = app.getRequestHandler();
const acquireRender = createRenderSlot();

await app.prepare();
createServer(async(req,res)=>{
  if(req.headers.host !== hostname+":"+port) return res.writeHead(403).end();
  if (["/api/analyze","/api/edit-plan","/api/match-clips"].includes(req.url)) {
    if (req.method !== "POST" || req.headers.origin !== origin) return res.writeHead(403).end();
    const size = Number(req.headers["content-length"]);
    if (!(size > 0 && size <= 7_000_000)) return res.writeHead(413).end();
    try {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const request = new Request(origin + req.url, { method: "POST", body: Buffer.concat(chunks) });
      const handler = req.url === "/api/analyze" ? onRequestPost : req.url === "/api/match-clips" ? matchClips : editPlan;
      const result = await handler({ request, env: process.env });
      res.writeHead(result.status, Object.fromEntries(result.headers)).end(await result.text());
    } catch (err) {
      console.error(err.name);
      res.writeHead(500).end();
    }
    return;
  }
  const hypit = req.url === "/api/hypit-remix";
  const story = req.url === "/api/story-render";
  const speech = req.url === "/api/transcribe";
  if(!hypit && !speech && !story && req.url !== "/api/local-cut") return handle(req,res);
  if(req.method !== "POST" || req.headers.origin !== origin || (!hypit && !speech && !story && !req.headers["x-motif-plan"]))
    return res.writeHead(403).end();
  const release = await acquireRender(res);
  if (!release) {
    if(res.destroyed)return;
    const error = "本地正在处理其他视频，请稍后再试";
    return res.writeHead(409).end(speech ? JSON.stringify({error}) : error);
  }
  let dir;
  try {
    dir = await mkdtemp(join(tmpdir(),"motif-cut-"));
    if(hypit)await remix(req,res,dir);
    else if(story){
      const seconds=Number(req.headers["x-motif-seconds"]);
      const size=Number(req.headers["content-length"]);
      if(!(seconds>0 && seconds<=300 && size>0 && size<=300*1024**2))return res.writeHead(400).end();
      await writeFile(join(dir,"take.webm"),req);
      await promisify(execFile)("ffmpeg",["-v","error","-nostdin","-protocol_whitelist","file","-f","matroska",
        "-i","take.webm","-map","0:v:0","-vf","fps=24,tpad=stop_mode=clone:stop_duration=1",
        "-t",String(seconds),"-c:v","libx264","-pix_fmt","yuv420p","-preset","veryfast","-movflags","+faststart","out.mp4"],
        {cwd:dir,timeout:120000,windowsHide:true});
      res.writeHead(200,{"Content-Type":"video/mp4","Cache-Control":"no-store"});
      await pipeline(createReadStream(join(dir,"out.mp4")),res);
    } else await (speech ? transcribe : exportCut)(req,res,dir);
  } catch(e) {
    console.error(e.name, e.code);
    if(hypit){
      console.error(e.message.slice(0,500));
      if(!res.headersSent)res.writeHead(422,{"Content-Type":"text/plain;charset=utf-8"}).end(e.cause==="input"?e.message:"动效渲染失败，请检查本地引擎后重试");
      return;
    }
    if (speech && !res.headersSent) return res.writeHead(422).end(JSON.stringify({error:"本地识别失败，请检查音轨与识别组件"}));
    if(!res.headersSent) res.writeHead(422,{"Content-Type":"text/plain;charset=utf-8"}).end(
      e.cause === "input" ? e.message : e.code === "ENOENT" ? "请检查 FFmpeg 和 ffprobe 安装" : "导出失败，请检查视频格式或本地服务日志");
  } finally {
    if(dir) await rm(dir,{recursive:true,force:true,maxRetries:3}).catch(console.error);
    release();
  }
}).listen(port,hostname,()=>console.log("MOTIF Studio: "+origin));
