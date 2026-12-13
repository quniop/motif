"use client";

import { useEffect, useRef, useState } from "react";
import { DEFAULT_DIMENSIONS } from "@/lib/recreate-engine";
import type { CreativeDNA, CreativeProject } from "@/lib/types";
import { listCuts, readCut, deleteCut, lengthOf } from "@/lib/cut-project";
import { ArrowRight, FolderOpen, Plus, Trash2, MoreHorizontal, Search, Film, Layers } from "lucide-react";

interface ProjectsViewProps {
  corpus: CreativeDNA[];
  projects: CreativeProject[];
  activeProjectId: string;
  prefillGoal?: string;
  onOpenCut: (id:string) => void;
  onSelectProject: (id: string, openStudio?: boolean) => void;
  onCreateProject: (proj: CreativeProject) => void;
  onDeleteProject: (id: string) => void;
}

const STATUS_LABEL: Record<CreativeProject["status"], string> = {
  draft: "草稿",
  anatomized: "结构已拆解",
  composed: "参考已选好",
  storyboard_ready: "分镜已就绪",
};

type Entry = {
  kind: "cut" | "idea"; id: string; name: string; cover?: string;
  date: string; timestamp: number; duration?: number; status: string;
  brief: string; details: string; broken?: boolean;
};

async function loadEdits(): Promise<Entry[]> {
  const summaries = await listCuts();
  const entries: Entry[] = [];
  // Read one file-backed snapshot at a time; don't retain media or revision history.
  for (const {id, saved, name} of summaries) {
    const meta = {kind: "cut" as const, id, name, timestamp:saved,
      date:new Date(saved).toLocaleString("zh-CN", {month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"})};
    try {
      const project = await readCut(id);
      if (!project) continue;
      const {plan,label} = project.revisions[project.index];
      entries.push({...meta, cover:project.scan.keyframes[0], duration:lengthOf(plan),
        status:"视频剪辑", brief:label, details:plan.clips.length+" 个片段 · "+plan.captions.length+" 条字幕 · "+project.revisions.length+" 个版本"});
    } catch {
      entries.push({...meta, status:"读取失败", brief:"请刷新后重试", details:"本机保存的数据未能读取。", broken:true});
    }
  }
  return entries;
}

export function ProjectsView({
  corpus,
  projects,
  activeProjectId,
  prefillGoal,
  onOpenCut,
  onSelectProject,
  onCreateProject,
  onDeleteProject,
}: ProjectsViewProps) {
  const [showCreate, setShowCreate] = useState(Boolean(prefillGoal));
  const [name, setName] = useState(prefillGoal ? `${prefillGoal.slice(0, 16)}` : "");
  const [goal, setGoal] = useState(prefillGoal || "");
  const [productName, setProductName] = useState("");
  const [audience, setAudience] = useState("互联网职场人与高校学生");
  const [pain, setPain] = useState("");
  const [benefit, setBenefit] = useState("");
  const [duration, setDuration] = useState(20);

  const [cuts,setCuts] = useState<Entry[]>([]);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState("");
  const [query,setQuery] = useState("");
  const [kind,setKind] = useState("all");
  const [sort,setSort] = useState("recent");
  const [menu,setMenu] = useState("");
  const [removing,setRemoving] = useState<Entry|null>(null);
  const [pending,setPending] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    let live = true;
    loadEdits().then(rows=>{ if(live) setCuts(rows); })
      .catch(()=>{if(live) setError("本机视频项目读取失败，请检查浏览器存储权限。");})
      .finally(()=>{if(live) setLoading(false);});
    return ()=>{live=false;};
  },[]);
  useEffect(()=>{
    if (!menu) return;
    const close = (e:Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !(e.target as Element)?.closest("[data-project-menu]")) setMenu("");
    };
    document.addEventListener("pointerdown",close);
    document.addEventListener("keydown",close);
    return ()=>{document.removeEventListener("pointerdown",close);document.removeEventListener("keydown",close);};
  },[menu]);

  const ideas: Entry[] = projects.map(project=>{
    const byId = (id:string) => corpus.find(item=>item.video_id===id);
    const nar=byId(project.composer.narrative_source_id);
    const vis=byId(project.composer.visual_source_id);
    const pac=byId(project.composer.pacing_source_id);
    const date = project.updated_at;
    // Legacy records sometimes have only HH:mm. Never guess their calendar date.
    const time = /^\d{4}[-/]/.test(date) ? Date.parse(date.replace(" ","T")) : NaN;
    return {kind:"idea",id:project.id,name:project.name,cover:(vis??nar)?.media.poster_url,
      status:STATUS_LABEL[project.status],duration:project.target_duration_sec,brief:project.goal,
      timestamp:Number.isFinite(time)?time:0,date:Number.isFinite(time)?new Date(time).toLocaleString("zh-CN",{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"}):date,
      details:"叙事："+(nar?.inferences.hook_mechanism.type??"待选")+" · 视觉："+(vis?.observations.visual_style[0]??"待选")+
        " · 节奏："+(pac?pac.observations.avg_shot_duration_sec+" 秒/镜":"待选")+" · "+project.extracted_elements.length+" 条参考 · "+project.target_audience};
  });
  const results = [...cuts,...ideas].filter(row=>
    (kind==="all" || kind===row.kind) &&
    [row.name,row.status,row.brief,row.details].join(" ").toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a,b)=>sort==="name"?a.name.localeCompare(b.name,"zh-CN"):sort==="duration"?(b.duration??0)-(a.duration??0):b.timestamp-a.timestamp);
  async function remove() {
    if (!removing || pending) return;
    setPending(true);
    try {
      if (removing.kind==="cut") {
        await deleteCut(removing.id);
        setCuts(prev=>prev.filter(row=>row.id!==removing.id));
        window.dispatchEvent(new CustomEvent("motif:cut-deleted",{detail:removing.id}));
      } else onDeleteProject(removing.id);
      dialog.current?.close();
    } catch { setError("删除失败，请检查浏览器存储权限后重试。"); }
    finally { setPending(false); }
  }
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const created: CreativeProject = {
      id: `proj_${Date.now().toString(36)}`,
      name: name.trim() || `${productName.trim() || "新创意"} ${duration}s 短片`,
      goal: goal.trim() || "（未填写目标）基于参考结构产出一条可执行分镜",
      product_name: productName.trim() || name.trim() || "新产品",
      target_audience: audience.trim() || "目标用户",
      core_pain: pain.trim() || "现有方案耗时繁琐、缺乏清晰结果反馈",
      core_benefit: benefit.trim() || "10 秒结构化产出并可直接复用",
      visual_tone: "克制暗调编辑风 + 清晰动态字幕",
      target_duration_sec: duration,
      status: "draft",
      reference_video_id: corpus[0].video_id,
      composer: {
        narrative_source_id: corpus[0].video_id,
        visual_source_id: corpus[5]?.video_id || corpus[0].video_id,
        pacing_source_id: corpus[3]?.video_id || corpus[0].video_id,
      },
      extracted_elements: [],
      dimensions: DEFAULT_DIMENSIONS,
      updated_at: new Date().toISOString(),
    };
    onCreateProject(created);
    setShowCreate(false);
    setName("");
    setGoal("");
    setProductName("");
    setPain("");
    setBenefit("");
  };

  return (
    <div className="space-y-8">
      <header className="flex flex-col justify-between gap-4 border-b border-white/8 pb-6 md:flex-row md:items-end">
        <div>
          <p className="font-mono-tech text-[11px] uppercase tracking-[0.18em] text-[#ebe0cc]">
            MOTIF
          </p>
          <h1 className="mt-2 text-[26px] font-semibold tracking-[-0.025em] text-[#f5f4f0] md:text-[34px]">
            我的项目
          </h1>
          <p className="mt-1.5 text-[13.5px] text-[#a1a1a8]">
            视频剪辑与创意方案保存在当前浏览器，清除站点数据会移除这些项目。
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreate((s) => !s)}
          className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-[#ebe0cc] px-4 text-[13px] font-semibold text-[#111113] hover:bg-[#f5ecdc]"
        >
          <Plus className="size-4" aria-hidden="true" />
          {showCreate ? "收起新建表单" : "新建创意方案"}
        </button>
      </header>

      {showCreate && (
        <form
          onSubmit={handleSubmit}
          aria-label="新建项目表单"
          className="studio-surface max-w-[760px] space-y-4 rounded-2xl p-6"
        >
          <h2 className="text-[15px] font-semibold text-[#f5f4f0]">新建创意方案</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="np-name" className="block text-[11.5px] text-[#a1a1a8]">
                项目名称 <span aria-hidden="true">*</span>
              </label>
              <input
                id="np-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="例如：AI 笔记 App 上线 20s 宣传片"
                className="mt-1 h-10 w-full rounded-lg border border-white/14 bg-[#0b0b0d] px-3 text-[13px] text-[#f5f4f0]"
              />
            </div>
            <div>
              <label htmlFor="np-prod" className="block text-[11.5px] text-[#a1a1a8]">
                宣传产品 / 主题 <span aria-hidden="true">*</span>
              </label>
              <input
                id="np-prod"
                type="text"
                required
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                placeholder="例如：MemoCard AI 笔记"
                className="mt-1 h-10 w-full rounded-lg border border-white/14 bg-[#0b0b0d] px-3 text-[13px] text-[#f5f4f0]"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="np-aud" className="block text-[11.5px] text-[#a1a1a8]">
                目标受众
              </label>
              <input
                id="np-aud"
                type="text"
                value={audience}
                onChange={(e) => setAudience(e.target.value)}
                className="mt-1 h-10 w-full rounded-lg border border-white/14 bg-[#0b0b0d] px-3 text-[13px] text-[#f5f4f0]"
              />
            </div>
            <div>
              <label htmlFor="np-dur" className="block text-[11.5px] text-[#a1a1a8]">
                目标时长（秒）
              </label>
              <input
                id="np-dur"
                type="number"
                min={10}
                max={60}
                value={duration}
                onChange={(e) => setDuration(Number(e.target.value) || 20)}
                className="mt-1 h-10 w-full rounded-lg border border-white/14 bg-[#0b0b0d] px-3 text-[13px] text-[#f5f4f0]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="np-goal" className="block text-[11.5px] text-[#a1a1a8]">
              创作目标与场景说明
            </label>
            <input
              id="np-goal"
              type="text"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              placeholder="例如：无需真人出镜，突出前 3 秒效率反差与 3 步操作演示"
              className="mt-1 h-10 w-full rounded-lg border border-white/14 bg-[#0b0b0d] px-3 text-[13px] text-[#f5f4f0]"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="np-pain" className="block text-[11.5px] text-[#a1a1a8]">
                核心痛点
              </label>
              <input
                id="np-pain"
                type="text"
                value={pain}
                onChange={(e) => setPain(e.target.value)}
                placeholder="例如：收藏 800 篇干货从不回看"
                className="mt-1 h-10 w-full rounded-lg border border-white/14 bg-[#0b0b0d] px-3 text-[13px] text-[#f5f4f0]"
              />
            </div>
            <div>
              <label htmlFor="np-ben" className="block text-[11.5px] text-[#a1a1a8]">
                核心收益
              </label>
              <input
                id="np-ben"
                type="text"
                value={benefit}
                onChange={(e) => setBenefit(e.target.value)}
                placeholder="例如：丢入链接 10 秒自动拆卡归档"
                className="mt-1 h-10 w-full rounded-lg border border-white/14 bg-[#0b0b0d] px-3 text-[13px] text-[#f5f4f0]"
              />
            </div>
          </div>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              className="h-10 rounded-lg bg-[#ebe0cc] px-5 text-[13px] font-semibold text-[#111113] hover:bg-[#f5ecdc]"
            >
              创建并开始创作
            </button>
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="h-10 rounded-lg border border-white/12 px-4 text-[13px] text-[#a1a1a8] hover:text-[#f5f4f0]"
            >
              取消
            </button>
          </div>
        </form>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap gap-1 rounded-xl bg-white/[.04] p-1">
          {[["all","全部",ideas.length+cuts.length],["cut","视频剪辑",cuts.length],["idea","创意方案",ideas.length]].map(([key,title,count])=>(
            <button type="button" key={key} aria-pressed={kind===key} onClick={()=>setKind(String(key))}
              className="rounded-lg px-3 py-2 text-xs text-zinc-400 aria-pressed:bg-[#ebe0cc] aria-pressed:text-black">
              {title} <span className="ml-1 tabular-nums opacity-65">{count}</span>
            </button>
          ))}
        </div>
        <label className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-white/10 px-3 md:ml-auto md:max-w-64">
          <Search size={15} className="shrink-0 text-zinc-400"/>
          <input type="search" value={query} onChange={e=>setQuery(e.target.value)} aria-label="搜索项目"
            className="h-10 min-w-0 w-full bg-transparent text-xs" placeholder="搜索项目、目标或风格"/>
        </label>
        <select aria-label="项目排序" value={sort} onChange={e=>setSort(e.target.value)}
          className="h-10 rounded-lg border border-white/10 bg-[#141418] px-2 text-xs">
          <option value="recent">最近更新</option><option value="name">按名称</option><option value="duration">时长从长到短</option>
        </select>
      </div>
      {loading && <p role="status" className="text-xs text-zinc-400">正在读取本机视频…</p>}
      {!removing && error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      {!loading && !results.length && <div className="studio-surface rounded-2xl px-6 py-14 text-center text-sm">
        <FolderOpen className="mx-auto mb-4 text-[#ebe0cc]" size={30}/>
        {query.trim() ? "没有符合条件的项目" : kind==="cut"?"还没有保存的视频剪辑，在剪辑页保存后会出现在这里。":"这里还没有项目"}
        <button className="mx-auto mt-4 block rounded-lg border border-white/15 px-4 py-2 text-xs" type="button"
          onClick={()=>{setQuery("");setKind("all");if(!ideas.length&&!cuts.length)setShowCreate(true);}}>
          {ideas.length+cuts.length ? "显示全部项目" : "新建创意方案"}
        </button>
      </div>}
      <div className="grid items-start gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
        {results.map(row=>{
          const isCut=row.kind==="cut", id=row.kind+row.id;
          const open=()=>isCut?onOpenCut(row.id):onSelectProject(row.id,true);
          return <article key={id} className="studio-surface group relative min-w-0 rounded-2xl transition-colors hover:border-white/25">
            <button type="button" disabled={row.broken} aria-label={"打开项目 "+row.name} onClick={open}
              className="relative flex aspect-[16/9] w-full items-center justify-center overflow-hidden rounded-t-2xl bg-[#0b0b0d]">
              {row.cover ? <img src={row.cover} alt="" loading="lazy" className="h-full w-full object-contain"/>:<Film className="text-zinc-600"/>}
              <span className="absolute bottom-0 left-0 right-0 flex items-center justify-between bg-gradient-to-t from-black/90 to-transparent px-4 pb-3 pt-10 text-xs">
                <span className="inline-flex items-center gap-1.5">{isCut?<Film size={14}/>:<Layers size={14}/>}{isCut?"视频剪辑":"创意方案"}</span>
                {row.duration!==undefined && <span className="tabular-nums">{!isCut&&"目标 "}{Number(row.duration.toFixed(2))} 秒</span>}
              </span>
            </button>
            <div className="space-y-3 p-4">
              <div className="flex items-center gap-2">
                <h2 title={row.name} className="min-w-0 flex-1 truncate text-[15px] font-semibold">{row.name}</h2>
                <div data-project-menu className="relative">
                  <button type="button" aria-expanded={menu===id} aria-label={"项目操作 "+row.name} onClick={()=>setMenu(menu===id?"":id)}
                    className="rounded-lg p-1.5 text-zinc-300 hover:bg-white/10"><MoreHorizontal size={18}/></button>
                  {menu===id && <div className="absolute right-0 z-20 min-w-36 rounded-xl border border-white/15 bg-zinc-900 p-1 text-xs shadow-xl">
                    <button type="button" className="flex w-full items-center gap-2 rounded-lg p-3 hover:bg-white/10" disabled={row.broken} onClick={open}>
                      <FolderOpen size={14}/>打开项目
                    </button>
                    <button type="button" disabled={!isCut&&projects.length<=1} className="flex w-full items-center gap-2 rounded-lg p-3 text-red-300 hover:bg-white/10 disabled:opacity-40"
                      onClick={()=>{setError("");setMenu("");setRemoving(row);dialog.current?.showModal();}}>
                      <Trash2 size={14}/>删除项目
                    </button>
                    {!isCut&&projects.length<=1&&<p className="max-w-40 p-2 text-zinc-400">需保留一份创意方案</p>}
                  </div>}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                <span className="text-[#ebe0cc]">{row.status}</span>
                {!isCut&&activeProjectId===row.id&&<span>当前方案</span>}
                <span className="ml-auto">{row.date}</span>
              </div>
              <p className="truncate text-xs text-zinc-300" title={row.brief}>{row.brief}</p>
              <p className="line-clamp-2 min-h-9 text-xs leading-[18px] text-zinc-400" title={row.details}>{row.details}</p>
              <button type="button" disabled={row.broken} onClick={open} className="flex w-full items-center justify-between border-t border-white/10 pt-3 text-xs text-[#ebe0cc] disabled:opacity-40">
                {isCut?"继续剪辑":"继续创作"}<ArrowRight size={15}/>
              </button>
            </div>
          </article>;
        })}
      </div>
      <dialog ref={dialog} aria-labelledby="delete-heading" onClose={()=>setRemoving(null)}
        onCancel={e=>{if(pending)e.preventDefault();}}
        className="m-auto w-[min(90vw,410px)] rounded-2xl border border-white/15 bg-[#19191c] p-6 text-white shadow-2xl backdrop:bg-black/70">
        <h2 id="delete-heading" className="text-lg font-semibold">删除项目？</h2>
        <p className="my-4 break-words text-sm leading-6 text-zinc-300">「{removing?.name}」及其本机保存的内容将被移除，删除后无法恢复。原始文件不会受影响。</p>
        {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
        <div className="mt-6 flex justify-end gap-2 text-sm">
          <button type="button" disabled={pending} className="rounded-lg border border-white/15 px-4 py-2" onClick={()=>dialog.current?.close()}>取消</button>
          <button type="button" disabled={pending} className="rounded-lg bg-red-300 px-4 py-2 text-zinc-950" onClick={remove}>{pending?"删除中…":"确认删除"}</button>
        </div>
      </dialog>
    </div>
  );
}
