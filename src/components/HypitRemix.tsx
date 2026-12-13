"use client";
import {useEffect,useRef,useState} from "react";
import {type BrowserSceneScanResult} from "@/lib/browser-scene-detect";
import type {Analysis} from "@/lib/video-analysis";
import {MediaPlayer} from "./MediaPlayer";
import css from "./HypitRemix.module.css";

const labels={push:"推近",pull:"拉远",left:"左移",right:"右移"};
type Motion=keyof typeof labels;
const defaults:Motion[]=["push","left","pull","right"];

function still(src:CanvasImageSource,w:number,h:number,vertical:boolean,fit=false){
  const c=document.createElement("canvas");
  c.width=vertical?720:1280;c.height=vertical?1280:720;
  const ctx=c.getContext("2d")!;
  ctx.fillStyle="#08090b";ctx.fillRect(0,0,c.width,c.height);
  const k=fit?Math.min(c.width/w,c.height/h)*.84:Math.max(c.width/w,c.height/h);
  ctx.drawImage(src,(c.width-w*k)/2,(c.height-h*k)/2,w*k,h*k);
  return c.toDataURL("image/jpeg",.93);
}

export function HypitRemix({scan,analysis,analyze,analyzing,source,second,open}:{
  scan:BrowserSceneScanResult;analysis?:Analysis;analyze:()=>Promise<void>;analyzing:boolean;source:string;second:number;open:(file:File)=>void
}){
  const body=useRef<HTMLDivElement>(null);
  const [samples,setSamples]=useState(()=>scan.windows.map(w=>w.sample));
  const [photos,setPhotos]=useState<string[]>([]);

  const [moves,setMoves]=useState<Motion[]>(analysis?.motions||defaults);
  const [seconds,setSeconds]=useState(10);
  const [busy,setBusy]=useState("");
  const [err,setErr]=useState("");
  const [output,setOutput]=useState<{url:string;file:File;id:string}>();
  useEffect(()=>{if(analysis?.motions)setMoves(analysis.motions)},[analysis]);
  useEffect(()=>{if(output)body.current?.closest(".ws-drawer")?.scrollTo({top:0})},[output]);
  useEffect(()=>()=>{if(output)URL.revokeObjectURL(output.url)},[output]);
  const weights=scan.windows.map(w=>Math.max(.12,Math.min(.42,(w.end-w.start)/scan.durationSec)));
  const total=weights.reduce((a,b)=>a+b,0);
  const frames=weights.map(w=>Math.round(w/total*seconds*20));
  frames[3]+=seconds*20-frames.reduce((a,b)=>a+b,0);

  async function capture(i:number,t:number){
    const v=document.createElement("video");
    v.muted=true;v.preload="auto";
    try{
      await new Promise<void>((resolve,reject)=>{
        const timer=setTimeout(()=>reject(Error("读取画面超时")),12000);
        v.onloadedmetadata=()=>{v.currentTime=Math.min(t,Math.max(0,v.duration-.05))};
        v.onseeked=()=>{clearTimeout(timer);resolve()};
        v.onerror=()=>{clearTimeout(timer);reject(Error("无法读取参考片"))};
        v.src=source;
      });
      const image=still(v,v.videoWidth,v.videoHeight,v.videoHeight>v.videoWidth);

      setPhotos(old=>{const next=old.slice();next[i]=image;return next});
      setSamples(old=>old.map((s,n)=>i===n?t:s));
      return image;
    }finally{v.removeAttribute("src");v.load()}
  }
  async function replace(i:number,file?:File){
    setBusy("读取素材…");setErr("");
    try{
      if(!file){await capture(i,second);return}
      if(file.size>16*1024**2)throw Error("单张图片请控制在 16 MB 以内");
      const img=await createImageBitmap(file);
      const image=still(img,img.width,img.height,portrait,true);img.close();
      setPhotos(old=>{const next=old.slice();next[i]=image;return next});
      setSamples(old=>old.map((s,n)=>i===n?-1:s));
    }catch{setErr("画面读取失败，请重试或换一张图片")}finally{setBusy("")}
  }
  const [portrait,setPortrait]=useState(false);
  useEffect(()=>{
    const im=new Image();im.onload=()=>setPortrait(im.height>im.width);im.src=scan.keyframes[0];
    return ()=>{im.onload=null};
  },[scan]);
  async function render(){
    setBusy("提取画面…");setErr("");
    try{
      const shots=[];
      for(let i=0;i<4;i++)shots.push({image:photos[i]||await capture(i,samples[i]),motion:moves[i],frames:frames[i]});
      setBusy("正在渲染四个镜头，请勿离开工作台…");
      const res=await fetch("/api/hypit-remix",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({shots,vertical:portrait}),signal:AbortSignal.timeout(390000)});
      const id=res.headers.get("X-Hypit-Build");
      if(!res.ok||!id||!res.headers.get("content-type")?.includes("video/mp4"))
        throw Error([409,413,422,429,503,504].includes(res.status)?await res.text():"生成失败，请稍后再试");
      const file=new File([await res.blob()],"复刻同款 · "+seconds+" 秒.mp4",{type:"video/mp4"});
      setOutput({file,url:URL.createObjectURL(file),id});
    }catch(e){setErr(e instanceof Error?e.message:"生成失败，请重试")}finally{setBusy("")}
  }
  return <div ref={body} className={"ws-info "+css.body}>
    <b>复刻同款</b>
    <p>沿用原片节奏，将四张静帧或产品图制成无声动效短片。</p>
    {output&&<div className={css.result}>
      <MediaPlayer key={output.url} controls playsInline src={output.url}/>
      <small title={output.id}>上次生成 · Hypit</small>
      <a href={output.url} download={output.file.name}>下载 MP4</a>
      <button onClick={()=>open(output.file)}>作为新项目剪辑</button>
    </div>}
    <fieldset disabled={!!busy||analyzing}>
      <button onClick={analyze}>{analyzing?"分析中…":analysis?.motions?"重新编排运镜":"AI 编排运镜"}</button>
      <small>仅此操作会向模型发送原片的 4 张参考帧和切点。生成时会上传所选四张图片进行渲染。</small>
      {analysis&&<small>{analysis.motions?(analysis._engine==="vision"?"已根据原片画面编排运镜":"已根据切点编排运镜 · 未分析画面"):"未返回运镜建议，沿用当前设置"}</small>}
      {samples.map((t,i)=><div key={i} className={css.row}>
        <img src={photos[i]||scan.keyframes[i]} alt={"镜头 "+(i+1)}/>
        <div>
          <small>0{i+1} · {t<0?"产品图":t.toFixed(1)+" 秒"} → {frames[i]/20} 秒</small>
          <select aria-label={"镜头 "+(i+1)+" 运镜"} value={moves[i]} onChange={e=>setMoves(moves.map((v,n)=>i===n?e.target.value as Motion:v))}>
            {Object.entries(labels).map(([m,v])=><option value={m} key={m}>{v}</option>)}
          </select>
          <label>换图<input hidden type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const f=e.target.files?.[0];if(f)void replace(i,f);e.target.value=""}}/></label>
          <button onClick={()=>replace(i)}>取原片帧</button>
        </div>
      </div>)}
      <div className={css.duration}>成片时长{[6,10,15].map(n=><button key={n} aria-pressed={n===seconds} onClick={()=>setSeconds(n)}>{n} 秒</button>)}</div>
      <button className={css.submit} onClick={render}>{busy||"生成同款视频"}</button>
    </fieldset>
    {err&&<p role="alert">{err}</p>}
  </div>
}
