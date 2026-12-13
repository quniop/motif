"use client";
import { useEffect,useRef,useState } from "react";
import {MediaPlayer} from "./MediaPlayer";
import { X, ArrowUpRight, Plus, Play, FileVideo, Check, ArrowRight, Sparkles } from "lucide-react";
import { listCuts, readCut, type Summary } from "@/lib/cut-project";
import type { CreativeDNA } from "@/lib/types";

export type Launch = { id?:string; file?:File; url?:string; name?:string; prompt?:string; analyze?:boolean };
export function StartView({start,corpus,story}:{start:(l:Launch)=>void;corpus:CreativeDNA[];story:()=>void}){
  const [prompt,setPrompt]=useState("");
  const [analyze,setAnalyze]=useState(false);
  const [drag,setDrag]=useState(false);
  const [recent,setRecent]=useState<(Summary & {cover?:string})[]>([]);
  const [error,setError]=useState("");
  const demo=useRef<HTMLDialogElement>(null);
  const player=useRef<HTMLVideoElement>(null);
  function watch(){
    demo.current?.showModal();
    void player.current?.play().catch(()=>undefined);
  }
  useEffect(()=>{
    if(new URLSearchParams(location.search).get("demo")==="iphone")demo.current?.showModal();
  },[]);
  const input=useRef<HTMLInputElement>(null);
  useEffect(()=>{
    let canceled=false;
    listCuts().then(async list=>{
      const cards=[];
      for(const item of list.slice(0,4)){
        if(canceled)return;
        const p=await readCut(item.id);
        if(p) cards.push({...item,cover:p.scan.keyframes[0]});
      }
      if(!canceled)setRecent(cards);
    }).catch(()=>setError("浏览器未开放本地存储，项目可能无法保存。"));
    return ()=>{canceled=true};
  },[]);
  const open=(file?:File)=>start({file,prompt:prompt.trim(),analyze});
  return <div className="start">
    <section className={"start-hero"+(drag?" dropping":"")}
      onDragOver={e=>{e.preventDefault();setDrag(true)}} onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))setDrag(false)}}
      onDrop={e=>{e.preventDefault();setDrag(false);const f=e.dataTransfer.files[0];if(f)open(f)}}>
      <div className="start-copy">
        <h1>把参考片剪成你的版本</h1>
        <p>拆解镜头和节奏，用一句话改剪，或换上自己的素材。</p>
        <label className="start-input"><Sparkles size={17}/>
          <input aria-label="创作需求" value={prompt} maxLength={800} onChange={e=>setPrompt(e.target.value)}
            onKeyDown={e=>{if(e.key==="Enter"&&!e.nativeEvent.isComposing)input.current?.click()}}
            placeholder="比如：保留前 15 秒，再调成暖色"/>
        </label>
        <div className="start-buttons">
          <button className="ws-key" onClick={()=>input.current?.click()}><Plus/>导入参考视频</button>
          <button onClick={watch}><Play/>观看演示 · 26 秒</button>
          <input ref={input} hidden type="file" accept="video/mp4,video/quicktime,video/webm" onChange={e=>{const f=e.target.files?.[0];if(f)open(f);e.target.value=""}}/>
        </div>
        <label className="ws-check"><input type="checkbox" checked={analyze} onChange={e=>setAnalyze(e.target.checked)}/><span>{analyze&&<Check/>}</span>
          导入后自动分析叙事 · 向模型发送 4 张截图和切点
        </label>
      </div>
      <button className="iphone-cover" aria-label="播放 iPhone 案例" onClick={watch}>
        <img src="/posters/iphone-cut.jpg" alt=""/>
        <span><Play fill="currentColor"/> iPhone · 产品短片</span>
      </button>
      <dialog ref={demo} className="iphone-demo" aria-label="iPhone 创作演示" onClose={()=>{
        player.current?.pause();
        if(location.search.includes("demo=iphone"))history.replaceState(history.state,"",location.pathname+location.hash);
      }}>
        <header><b>iPhone · 从参考片到成片</b><button aria-label="关闭演示" onClick={()=>demo.current?.close()}><X size={19}/></button></header>
        <MediaPlayer ref={player} playsInline preload="none" poster="/posters/iphone-demo.jpg" src="/videos/iphone-demo.mp4"/>
        <footer><small>参考片与原声 · 抖音 Dengmin369</small>
          <button className="ws-key" onClick={()=>{demo.current?.close();start({url:"/videos/iphone-cut.mp4",name:"iPhone · 产品短片",prompt,analyze})}}>试剪 10 秒成片<ArrowRight/></button>
        </footer>
      </dialog>
      {drag&&<div className="start-drop"><FileVideo/>松开以导入视频</div>}
    </section>
    <div className="start-meta"><span>支持拖放 MP4、MOV、WebM · 最长 5 分钟 · 最大 300 MB</span>
      <button onClick={story}>从分镜开始 <ArrowUpRight/></button></div>
    {error&&<p role="alert">{error}</p>}
    {recent.length>0&&<section>
      <h2>最近编辑<a href="#projects">我的项目<ArrowRight/></a></h2>
      <div className="start-list">{recent.map(r=><button key={r.id} onClick={()=>start({id:r.id})}>
        <img src={r.cover} alt=""/><b>{r.name}</b>
        <small>{new Date(r.saved).toLocaleString("zh-CN")}</small>
      </button>)}</div>
    </section>}
    <section>
      <h2>灵感精选<a href="#discover">浏览灵感库<ArrowRight/></a></h2>
      <div className="start-list">{corpus.filter(c=>c.media.video_url&&c.media.poster_url).slice(0,4).map(c=>
        <button key={c.video_id} onClick={()=>start({url:c.media.video_url,name:c.meta.title,prompt,analyze})}>
          <img src={c.media.poster_url} alt=""/><b>{c.meta.title}</b>
          <small>{c.creative_style?.label} · {c.meta.duration_sec} 秒</small>
        </button>)}</div>
    </section>
  </div>
}
