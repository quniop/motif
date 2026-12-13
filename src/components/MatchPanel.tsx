"use client";

import { useState } from "react";
import { recordCall } from "@/lib/call-log";
import { replaceMedia, type Plan, type Revision } from "@/lib/cut-project";

type Frame = { frame:string; duration:number };
type Pair = { slot:number; asset:number; reason:string };
type Proposal = { plan:Plan; slots:Frame[]; assets:Frame[]; matches:Pair[]; model?:string };
const pill="rounded-full border border-white/15 px-3 py-1.5 hover:border-[#ebe0cc] disabled:opacity-40";
const time=(s:number)=>Number(s.toFixed(2))+"s";

function wait(video:HTMLVideoElement,event:string) {
  return new Promise<void>((resolve,reject)=>{
    const done=(err?:string)=>{
      clearTimeout(timer);
      video.removeEventListener(event,ok);
      video.removeEventListener("error",fail);
      if (err) reject(new Error(err)); else resolve();
    };
    const ok=()=>done();
    const fail=()=>done("浏览器无法解码素材，请选择 MP4、MOV 或 WebM");
    const timer=setTimeout(()=>done("视频读取超时"),12000);
    video.addEventListener(event,ok);
    video.addEventListener("error",fail);
  });
}

// Sample each target at its midpoint. Candidate footage is centre-trimmed
// so its sample remains inside the portion that will actually be shown.
async function sample(file:File, ranges?:Plan["clips"]) {
  const video=document.createElement("video");
  video.muted=true;
  video.playsInline=true;
  const url=URL.createObjectURL(file);
  try {
    const meta=wait(video,"loadedmetadata");
    video.src=url;
    await meta;
    if (!video.videoWidth || !Number.isFinite(video.duration) || video.duration<=0 || video.duration>301)
      throw new Error("请选择 5 分钟内的有效视频");
    const canvas=document.createElement("canvas");
    const scale=Math.min(1,480/Math.max(video.videoWidth,video.videoHeight));
    canvas.width=Math.max(1,Math.round(video.videoWidth*scale));
    canvas.height=Math.max(1,Math.round(video.videoHeight*scale));
    const ctx=canvas.getContext("2d");
    if(!ctx) throw new Error("当前环境不支持画面取样");
    const frames:Frame[]=[];
    for(const {start,end} of ranges ?? [{start:0,end:video.duration}]) {
      const ready=wait(video,"seeked");
      video.currentTime=(start+end)/2;
      await ready;
      ctx.drawImage(video,0,0,canvas.width,canvas.height);
      frames.push({duration:end-start,frame:canvas.toDataURL("image/jpeg",0.8)});
    }
    return frames;
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}

export function MatchPanel({file,plan,disabled,onBusy,commit}:{
  file:File;plan:Plan;disabled:boolean;onBusy:(flag:boolean)=>void;commit:(rev:Revision)=>void;
}) {
  const [files,setFiles]=useState<File[]>([]);
  const [proposal,setProposal]=useState<Proposal>();
  const [error,setError]=useState("");
  const [start,setStart]=useState(0);
  const from=Math.min(start,plan.clips.length-1);
  const targets=plan.clips.slice(from,from+8);
  const active=proposal?.plan===plan ? proposal : undefined;
  async function prepare(ai:boolean) {
    setError("");
    setProposal(undefined);
    onBusy(true);
    try {
      const slots=await sample(file,targets);
      const assets:Frame[]=[];
      for(const f of files) assets.push(...await sample(f));
      if (!ai) {
        const matches=slots.slice(0,files.length).map((_,i)=>({slot:i+1,asset:i+1,reason:"按文件选择顺序"}));
        setProposal({plan,slots,assets,matches});
        return;
      }
      const res=await fetch("/api/match-clips",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({slots,assets}),signal:AbortSignal.timeout(40000)});
      const data=await res.json().catch(()=>null);
      if(data?.trace) recordCall(data.trace);
      if(!res.ok || !Array.isArray(data?.matches)) throw new Error(data?.error || "未接通视觉匹配服务");
      if(!data.matches.length) throw new Error("未找到合适画面，请换素材或按顺序匹配");
      setProposal({plan,slots,assets,matches:data.matches,model:data.model_used});
    } catch(e) {setError(e instanceof Error ? e.message : "读取素材失败");}
    finally {onBusy(false);}
  }
  function apply() {
    if (!active) return;
    try {
      const changes=active.matches.map(({slot,asset,reason})=>({
        id:targets[slot-1].id,file:files[asset-1],reason,
        offset:Math.max(0,(active.assets[asset-1].duration-active.slots[slot-1].duration)/2),
      }));
      const next=replaceMedia(plan,changes,file.size);
      commit({plan:next,label:(active.model?"视觉匹配":"按序套用")+" · "+changes.length+" 段",model:active.model});
      setProposal(undefined);
      setError("");
    } catch(e) {setError(e instanceof Error ? e.message : "套用失败");}
  }
  return <details open className="border-t border-white/10 p-5">
    <summary className="cursor-pointer text-[#ebe0cc]">复用参考片节奏 · 多素材匹配</summary>
    <fieldset disabled={disabled} className="mt-3 space-y-3 text-xs">
      <p className="leading-5 text-zinc-400">以当前剪辑为时间轴，选 1–8 个视频。长素材居中裁剪，短素材停在尾帧，保留原片声音和未匹配镜头。替换结果在导出后查看。</p>
      <div className="flex flex-wrap items-center gap-3">
        <label>起始镜头
          <select className="ml-2 rounded-lg bg-zinc-800 p-2" value={from} onChange={e=>{setStart(Number(e.target.value));setProposal(undefined);}}>
            {plan.clips.map((c,i)=><option key={c.id} value={i}>第 {c.id} 段</option>)}
          </select>
        </label>
        <label className={pill+" cursor-pointer"}>选择多段素材
          <input hidden multiple aria-label="多素材视频" type="file" accept="video/mp4,video/quicktime,video/webm" onChange={e=>{
            const list=Array.from(e.target.files??[]);
            e.target.value="";
            setError("");setProposal(undefined);setFiles([]);
            if(list.length>8 || list.reduce((sum,f)=>sum+f.size,file.size)>300*1024**2) return setError("最多 8 个素材，含原片合计不超过 300 MB");
            setFiles(list);
          }}/>
        </label>
        <button disabled={!files.length} className={pill} onClick={()=>prepare(false)}>按顺序匹配</button>
        <button disabled={!files.length} className={pill} onClick={()=>prepare(true)}>AI 画面匹配</button>
      </div>
      <p className="break-words text-zinc-400">{files.map(f=>f.name).join(" / ")} · AI 匹配会发送 {targets.length} 张参考帧、{files.length} 张素材中间帧和时长；按顺序匹配仅在本机处理。</p>
      {active && <>
        <p>{active.model??"本机顺序匹配"} · 匹配 {active.matches.length} 段，未匹配部分保持不变</p>
        {active.matches.map(({slot,asset,reason})=>{
          const src=active.slots[slot-1],dest=active.assets[asset-1];
          return <div key={slot} className="flex flex-wrap items-center gap-3 border-t border-white/10 pt-3">
            <img className="h-16 w-24 bg-black object-contain" alt="参考镜头" src={src.frame}/> →
            <img className="h-16 w-24 bg-black object-contain" alt="候选素材" src={dest.frame}/>
            <div className="min-w-48 flex-1 break-words">
              <p>第 {targets[slot-1].id} 段 ← {files[asset-1].name} · {time(dest.duration)} → {time(src.duration)}
              {dest.duration<src.duration?"（尾帧补齐）":""}</p>
              <p className="mt-1 text-zinc-400">{reason}</p>
            </div>
          </div>;
        })}
        <button className={pill} onClick={apply}>应用匹配</button>
        <button className={pill+" ml-2"} onClick={()=>setProposal(undefined)}>放弃匹配</button>
      </>}
      {error && <p role="alert" className="text-red-300">{error}</p>}
    </fieldset>
  </details>;
}
