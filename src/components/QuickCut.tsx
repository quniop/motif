"use client";
import {useEffect,useMemo,useRef,useState} from "react";
import {ArrowLeft,Undo2,Redo2,Download,History,Film,Layers,SlidersHorizontal,Captions,ScanLine,PanelRight,Sparkles,X,ChevronDown,Check,Loader2} from "lucide-react";
import {analyzeVideoInBrowser,requestAnalysis} from "@/lib/browser-scene-detect";
import {initialClips,lengthOf,mediaOf,saveCut,readCut,type Revision,type Project,type Plan} from "@/lib/cut-project";
import type {Launch} from "./StartView";
import {CutPreview,atTime} from "./CutPreview";
import {EditChat} from "./EditChat";
import {CutTimeline} from "./CutTimeline";
import {CutTools} from "./CutTools";
import {MatchPanel} from "./MatchPanel";
import {CaptionEditor} from "./CaptionEditor";
import {HypitRemix} from "./HypitRemix";
import {MediaPlayer} from "./MediaPlayer";

const panels=[
  {id:"media",label:"素材",icon:Film},
  {id:"match",label:"匹配",icon:Layers},
  {id:"analysis",label:"拆解",icon:ScanLine},
  {id:"remix",label:"复刻",icon:Sparkles},
  {id:"captions",label:"字幕",icon:Captions},
  {id:"history",label:"版本",icon:History},
];
const last="motif.recent.cut";
let writes:Promise<unknown>=Promise.resolve();

async function encode(p:Project,plan:Plan){
  const media=mediaOf(plan);
  const json=JSON.stringify({clips:plan.clips,speed:plan.speed,tone:plan.tone,mute:plan.mute,
    captions:plan.captions,replacements:media.map(({id,offset})=>({id,offset}))});
  const form=new FormData();
  const multi=!!media.length||!!plan.captions.length;
  if(multi){
    form.append("source",p.file);
    form.append("plan",json);
    for(const item of media)form.append("replacement_"+item.id,item.file);
  }
  const res=await fetch("/api/local-cut",{method:"POST",body:multi?form:p.file,headers:{"X-Motif-Plan":multi?"multipart":json}});
  if(!res.ok||!res.headers.get("content-type")?.includes("video/mp4"))
    throw new Error([409,413,422,429,503,504].includes(res.status)?await res.text():"导出失败，请稍后再试");
  const blob=await res.blob();
  if(!blob.size)throw new Error("文件为空，请重新导出");
  return URL.createObjectURL(blob);
}

export function QuickCut({launch,story,openRemix}:{openRemix:(file:File)=>void;launch?:Launch;story:()=>void}){
  const [project,setProject]=useState<Project>();
  const [busy,setBusy]=useState("正在打开项目…");
  const [error,setError]=useState("");
  const [status,setStatus]=useState("");
  const [retry,setRetry]=useState(0);
  const [time,setTime]=useState(0);
  const [playing,setPlaying]=useState(false);
  const [original,setOriginal]=useState(false);
  const [panel,setPanel]=useState("");
  const [right,setRight]=useState("chat");
  const [output,setOutput]=useState("");
  const [dialog,setDialog]=useState(false);
  const [source,setSource]=useState("");
  const [attempt,setAttempt]=useState(0);
  const [analyzing,setAnalyzing]=useState(false);
  const didAnalyze=useRef(false);
  const index=project?.index??0;
  const plan=project?.revisions[index].plan;
  const first=project?.revisions[0].plan;
  const shown=original?first:plan;
  const duration=shown?lengthOf(shown):0;
  const active=shown?atTime(shown,time).clip.id:0;
  const analysis=project?.analysis;
  const analysisController=useRef(0);
  const unchanged=useRef<Project|undefined>(undefined);

  useEffect(()=>{
    let canceled=false;
    let url="";
    setError("");setBusy("正在打开项目…");
    async function open(){
      await writes.catch(()=>undefined);
      const id=launch?.id || (!launch?sessionStorage.getItem(last):null);
      if(id){
        const old=await readCut(id);
        if(canceled)return;
        if(old){
          url=URL.createObjectURL(old.file);setSource(url);
          unchanged.current=old;
          setProject(old);sessionStorage.setItem(last,id);setStatus("已保存");return;
        }
        if(launch?.id)throw new Error("项目不存在，可能已从本机删除。");
        sessionStorage.removeItem(last);
      }
      let file=launch?.file;
      if(!file){
        const res=await fetch(launch?.url||"/videos/flagship_24s.mp4");
        if(!res.ok)throw new Error("素材读取失败");
        file=new File([await res.blob()],(launch?.name||"产品发布 · 24 秒示例")+".mp4",{type:"video/mp4"});
      }
      if(canceled)return;
      if(!file.size||file.size>300*1024**2)throw new Error("请选择不超过 300 MB 的非空视频");
      url=URL.createObjectURL(file);
      const scan=await analyzeVideoInBrowser(url,p=>{if(!canceled)setBusy("正在识别镜头 "+p+"%")});
      if(canceled)return;
      if(scan.durationSec>300)throw new Error("请选择 5 分钟以内的视频");
      const first:Revision={label:"导入原片",plan:{clips:initialClips(scan),speed:1,mute:false,tone:"original",captions:[]}};
      setSource(url);
      setProject({id:crypto.randomUUID(),file,scan,revisions:[first],index:0,saved:0});
    }
    open().catch(e=>{if(!canceled)setError(e.message)}).finally(()=>{if(!canceled)setBusy("")});
    return ()=>{canceled=true;analysisController.current++;if(url)URL.revokeObjectURL(url)};
  },[launch,attempt]);

  useEffect(()=>{
    if(!project||project===unchanged.current)return;
    let canceled=false;
    setStatus("保存中…");
    const next={...project,saved:Date.now()};
    writes=writes.catch(()=>undefined).then(()=>saveCut(next));
    writes.then(()=>{
      if(canceled)return;
      sessionStorage.setItem(last,project.id);
      unchanged.current=project;
      setStatus("已保存");
    }).catch(()=>{if(!canceled)setStatus("保存失败，点击重试")});
    return ()=>{canceled=true};
  },[project,retry]);
  useEffect(()=>{
    if(!project||status==="已保存")return;
    const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue=true};
    window.addEventListener("beforeunload",warn);
    return ()=>window.removeEventListener("beforeunload",warn);
  },[project,status]);
  useEffect(()=>()=>{if(output)URL.revokeObjectURL(output)},[output]);
  useEffect(()=>{
    if(project && launch?.analyze && !didAnalyze.current && !analysis){
      didAnalyze.current=true;
      setPanel("analysis");
      void analyze();
    }
  },[project,launch,analysis]);

  async function analyze(){
    if(!project||analyzing)return;
    const token=++analysisController.current;
    setError("");setAnalyzing(true);
    try{
      const result=await requestAnalysis(project.scan);
      if(token===analysisController.current)setProject(p=>p?{...p,analysis:result}:p);
    }catch(e){if(token===analysisController.current)setError(e instanceof Error?e.message:"分析失败，请重试")}
    finally{if(token===analysisController.current)setAnalyzing(false)}
  }
  function reset(next:Plan){
    setTime(t=>Math.min(original?0:t,lengthOf(next)));
    setPlaying(false);setOriginal(false);setOutput("");setError("");
  }
  function commit(revision:Revision){
    if(!project)return;
    const revisions=[...project.revisions.slice(0,index+1),revision];
    reset(revision.plan);
    setProject(p=>p?{...p,revisions,index:revisions.length-1}:p);
  }
  function jump(i:number){
    if(!project?.revisions[i]||busy)return;
    reset(project.revisions[i].plan);
    setProject(p=>p?{...p,index:i}:p);
  }
  function seek(t:number){setPlaying(false);setTime(Math.max(0,Math.min(duration,t)))}
  useEffect(()=>{
    function keys(e:KeyboardEvent){
      if(!plan||busy||dialog||e.target instanceof HTMLElement&&e.target.closest("input,select,textarea,[contenteditable=true]"))return;
      if(e.key==="Escape"){setPanel("");setError("");}
      if(e.code==="Space"&&!(e.target instanceof HTMLElement&&e.target.closest("button,summary"))){
        e.preventDefault();if(time>=duration-.005)setTime(0);setPlaying(v=>!v);
      }
      if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="z"){
        e.preventDefault();jump(index+(e.shiftKey?1:-1));
      }
    }
    window.addEventListener("keydown",keys);
    return ()=>window.removeEventListener("keydown",keys);
  });
  const toolBusy=(flag:boolean)=>setBusy(flag?"正在处理素材…":"");
  if(!project||!plan||!shown)return <section className="ws-loading">
    {busy?<><Loader2 className="animate-spin"/>{busy}</>:<><p role="alert">{error}</p><button onClick={()=>setAttempt(attempt+1)}>重新打开</button></>}
    <a href="#quick">返回首页</a>
  </section>;

  const {file,scan,revisions}=project;
  return <section className="ws" aria-label="创作工作台">
    <header className="ws-top">
      <a href="#quick" title="返回首页"><ArrowLeft/><strong>MOTIF</strong></a>
      <span title={file.name} className="ws-name">{file.name.replace(/\.(mp4|mov|webm)$/i,"")}</span>
      <button className="ws-status" disabled={!status.includes("失败")} onClick={()=>setRetry(retry+1)}>{status==="已保存"&&<Check/>}{status}</button>
      <div className="ws-modes"><button disabled aria-pressed>剪辑</button><button onClick={story}>分镜</button></div>
      <div className="ws-actions">
        <button title="撤销" disabled={!!busy||!index} onClick={()=>jump(index-1)}><Undo2/></button>
        <button title="重做" disabled={!!busy||index+1>=revisions.length} onClick={()=>jump(index+1)}><Redo2/></button>
        <button title="切换右栏" aria-pressed={!!right} onClick={()=>setRight(right?"":"chat")}><PanelRight/></button>
        <button className="ws-key" disabled={!!busy} onClick={()=>{setPlaying(false);setDialog(true)}}><Download/>导出视频</button>
      </div>
    </header>
    <div className={"ws-body "+(!right?"ws-wide":"")}>
      <nav className="ws-rail" aria-label="剪辑工具">
        {panels.map(({id,label,icon:Icon})=><button key={id} aria-pressed={panel===id} onClick={()=>setPanel(panel===id?"":id)}><Icon/>{label}</button>)}
      </nav>
      <div className="ws-drawer" hidden={!panel}>
        <header><b>{panels.find(row=>row.id===panel)?.label}</b><button title="收起工具" onClick={()=>setPanel("")}><X/></button></header>
        {panel==="media"&&<div className="ws-info"><img src={scan.keyframes[0]} alt="原片"/><b>{file.name}</b>
          <p>{scan.durationSec.toFixed(1)} 秒 · {scan.shotCount} 个镜头 · {scan.dominantTone}</p>
          <button onClick={()=>setPanel("match")}>选择素材替换镜头</button>
          <a href="#discover">浏览灵感库</a><a href="#quick">导入新视频</a>
          {mediaOf(plan).map(m=><div key={m.id}>第 {m.id} 段 · {m.file.name}</div>)}
        </div>}
        <div hidden={panel!=="match"}><MatchPanel plan={plan} file={file} disabled={!!busy} commit={commit} onBusy={toolBusy}/></div>
        <div hidden={panel!=="captions"}><CaptionEditor file={file} duration={scan.durationSec} captions={plan.captions} disabled={!!busy} onBusy={toolBusy}
          onChange={captions=>commit({label:"字幕 · "+captions.length+" 条",plan:{...plan,captions}})}/></div>
        <div hidden={panel!=="remix"}><HypitRemix key={project.id} scan={scan} analysis={analysis} analyze={analyze} analyzing={analyzing} source={source} second={atTime(shown,time).source} open={openRemix}/></div>
        {panel==="analysis"&&<div className="ws-info">
          <p>{scan.shotCount} 个镜头 · 平均 {scan.avgShotSec} 秒 · {scan.dominantTone}</p>
          <button onClick={()=>setPanel("remix")}>复刻同款</button>
          <button disabled={analyzing} onClick={analyze}>{analyzing?"正在分析原片…":analysis?"重新分析":"分析开场与叙事"}</button>
          {!analysis&&<p>仅发送 4 张截图与切点给模型，不上传整片。</p>}
          {analysis&&<><small>{analysis._engine==="vision"?"视觉分析":"仅依据切点推断"} · {analysis._model_used}</small>
            <b>{analysis.hook_type}</b><p>{analysis.hook_explanation}</p><p>{analysis.emotional_arc}</p>
            {scan.windows.map((w,i)=><button key={i} onClick={()=>{setPlaying(false);setOriginal(true);setTime(w.sample)}}>
              <img src={scan.keyframes[i]} alt=""/>{w.sample.toFixed(1)} 秒 · {analysis.stage_roles[i]}
              <small>{analysis.stage_summaries?.[i]}</small>
            </button>)}<p>{analysis.performance_hypothesis}</p></>}
        </div>}
        {panel==="history"&&<div className="ws-info">{revisions.map((r,i)=><button key={i} aria-pressed={i===index} disabled={!!busy} onClick={()=>jump(i)}>
          V{i+1} · {r.label}<small>{lengthOf(r.plan).toFixed(2)} 秒 · {r.plan.clips.length} 个镜头</small></button>).reverse()}</div>}
      </div>
      <CutPreview plan={shown} url={source} time={time} setTime={setTime} playing={playing} setPlaying={setPlaying} original={original}
        toggleOriginal={()=>{setPlaying(false);setTime(0);setOriginal(!original)}} report={setError}/>
      <aside className="ws-side" hidden={!right}>
        <header><button aria-pressed={right==="chat"} onClick={()=>setRight("chat")}><Sparkles/>AI 助手</button>
          <button aria-pressed={right==="settings"} onClick={()=>setRight("settings")}><SlidersHorizontal/>属性</button></header>
        <div hidden={right!=="chat"} className="ws-chat">
          <EditChat key={project.id} plan={plan} history={revisions} index={index} analysis={analysis} scan={scan} disabled={!!busy||original}
            commit={commit} undo={()=>jump(index-1)} onBusy={setBusy} initialPrompt={launch?.prompt}/>
        </div>
        <div hidden={right!=="settings"} className="ws-info">
          <b>镜头 {active} · {lengthOf(plan).toFixed(2)} 秒成片</b>
          <CutTools plan={plan} file={file} active={active} duration={scan.durationSec} disabled={!!busy||original} report={setError} commit={commit} onBusy={toolBusy}/>
        </div>
      </aside>
      {(error||busy||original)&&!dialog&&<button className="ws-toast" role={error?"alert":"status"} onClick={()=>{setError("");if(original){setTime(0);setOriginal(false);setPlaying(false)}}}>
        {error||busy||"原片对比中 · 返回剪辑"}</button>}
    </div>
    <div className="ws-timeline">
      <CutTimeline key={project.id} plan={shown} file={file} duration={scan.durationSec} active={active} time={time}
        seek={seek} commit={commit} disabled={!!busy||original} report={setError} openCaptions={()=>setPanel("captions")}/>
    </div>
    {dialog&&<div className="ws-shade"><section className="ws-modal" role="dialog" aria-modal aria-label="导出视频">
      <header><strong>{output?"导出完成":"导出视频"}</strong><button aria-label="关闭" disabled={!!busy} onClick={()=>{setDialog(false);setError("")}}><X/></button></header>
      {!output&&<p>导出时将上传所用素材进行合成。</p>}
      {output&&<MediaPlayer playsInline controls src={output}/>}
      <p>MP4 · {lengthOf(plan).toFixed(2)} 秒 · {plan.clips.length} 个镜头 · {plan.speed}× · {plan.mute?"静音":"保留原音"}</p>
      {error&&<p role="alert">{error}</p>}
      {output?<a className="ws-key" href={output} download="MOTIF.mp4"><Download/>下载成片</a>:
        <button className="ws-key" disabled={!!busy} onClick={async()=>{
          setError("");setBusy("正在合成视频…");
          try{setOutput(await encode(project,plan))}
          catch(e){setError(e instanceof Error?e.message:"导出失败")}
          finally{setBusy("")}
        }}>{busy||"开始导出"}</button>}
    </section></div>}
  </section>;
}
