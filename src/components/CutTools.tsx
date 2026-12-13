"use client";



import { mediaOf, replaceMedia, revise, toneNames, type Plan, type Revision } from "@/lib/cut-project";

const btn = "rounded-full border border-white/15 px-3 py-1.5 hover:border-[#ebe0cc] disabled:opacity-40 aria-pressed:border-[#ebe0cc] aria-pressed:text-[#ebe0cc] aria-pressed:bg-[#ebe0cc]/10";
const speeds = [0.5,1,1.5,2] as const;
const tones = ["original","warm","mono"] as const;

export function CutTools({plan, file, duration, active, disabled, commit, report, onBusy}: {
  plan: Plan; file: File; duration:number; active:number; disabled:boolean;
  onBusy:(flag:boolean)=>void; commit:(rev:Revision)=>void; report:(message:string)=>void;
}) {
  return <>
    <fieldset disabled={disabled} className="mt-4 flex flex-wrap items-center gap-2 text-xs">
      {speeds.map(value=><button key={value} className={btn} aria-pressed={plan.speed===value}
        onClick={()=>commit(revise(plan,{type:"speed",value}))}>{value}×</button>)}
      <span className="mx-1 h-4 border-l border-white/20"/>
      {tones.map(value=><button key={value} className={btn} aria-pressed={plan.tone===value}
        onClick={()=>commit(revise(plan,{type:"tone",value}))}>{toneNames[value]}</button>)}
      <button className={btn} aria-pressed={plan.mute}
        onClick={()=>commit(revise(plan,{type:"mute",value:!plan.mute}))}>{plan.mute?"恢复原声":"静音"}</button>
      <label className={btn+" cursor-pointer"}>
        替换第 {active} 段画面
        <input type="file" className="hidden" aria-label="替换片段素材" accept="video/mp4,video/quicktime,video/webm"
          onChange={e=>{
            const media = e.target.files?.[0];
            e.target.value="";
            if(!media) return;
            if(!plan.clips.some(c=>c.id===active)) return report("请先在剪辑时间轴选择保留的镜头");
            if(!media.size || media.size+file.size>300*1024**2) return report("请选择有效素材，两个文件合计不超过 300 MB");
            try {
              commit({label:"替换第 "+active+" 段画面",plan:replaceMedia(plan,[{id:active,file:media,offset:0}],file.size)});
            } catch(e) { report(e instanceof Error ? e.message : "替换失败"); }
          }}/>
      </label>
      {mediaOf(plan).map(item=><button key={item.id} className={btn+" max-w-full truncate"} title={item.reason}
        onClick={()=>commit({label:"还原第 "+item.id+" 段",plan:{...plan,replacement:undefined,replacements:mediaOf(plan).filter(m=>m.id!==item.id)}})}>
        取消替换第 {item.id} 段 · {item.file.name}
      </button>)}
    </fieldset>
    <p className="my-3 text-xs text-zinc-400">最多替换 8 个镜头，保留原音。预览调色与导出可能略有差异。</p>
  </>;
}
