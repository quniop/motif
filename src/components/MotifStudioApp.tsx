"use client";

import {webOnly} from "@/lib/runtime";
import { useEffect, useMemo, useState } from "react";
import { analyzeVideoInBrowser, buildUploadedCreativeDNA, requestAnalysis } from "@/lib/browser-scene-detect";
import {
  createSeedProjects,
  loadProjects,
  saveProjects,
} from "@/lib/project-store";
import type { CreativeDNA, CreativeProject, EvalReport, ShowcasePair } from "@/lib/types";
import { DiscoverView } from "./DiscoverView";
import { ModelMetrics } from "./ModelMetrics";
import { LabView } from "./LabView";
import { ProjectsView } from "./ProjectsView";
import { StudioMode, StudioView } from "./StudioView";
import { StartView, type Launch } from "./StartView";
import { QuickCut } from "./QuickCut";
import { LocalRenderPanel } from "./LocalRenderPanel";

type PrimaryRoute = "story" | "quick" | "discover" | "studio" | "projects" | "lab";

interface MotifStudioAppProps {
  corpus: CreativeDNA[];
  showcasePairs: ShowcasePair[];
  evalReport: EvalReport;
}

const PRIMARY_NAV: Array<{ id: PrimaryRoute; label: string }> = [
  { id: "quick", label: "首页" },
  { id: "studio", label: "创作" },
  { id: "discover", label: "灵感库" },
  { id: "projects", label: "我的项目" },
];

export function MotifStudioApp({
  corpus,
  showcasePairs,
  evalReport,
}: MotifStudioAppProps) {
  const [launch,setLaunch]=useState<Launch>();
  const [route,setRoute]=useState<PrimaryRoute>("quick");
  const [studioMode, setStudioMode] = useState<StudioMode>("workbench");
  const [projects, setProjects] = useState<CreativeProject[]>(() => createSeedProjects(corpus));
  // First-time visitors are NOT silently forced into a demo project header badge until they opt in or return
  const [activeProjectId, setActiveProjectId] = useState<string>("proj_flagship_24s");
  const [hasUserEnteredProject, setHasUserEnteredProject] = useState<boolean>(false);
  const [selectedVideo, setSelectedVideo] = useState<CreativeDNA>(corpus[0]);
  const [prefillGoal, setPrefillGoal] = useState<string | undefined>(undefined);
  const [uploadScanningPct, setUploadScanningPct] = useState<number | null>(null);
  const [analysisNotice, setAnalysisNotice] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("motif_projects_v2");
      if (saved) {
        const loaded = loadProjects(corpus);
        setProjects(loaded);
        const previous=sessionStorage.getItem("motif.story");
        setActiveProjectId(loaded.find(p=>p.id===previous)?.id??loaded[0].id);
        setHasUserEnteredProject(true);
      }
    } catch {
      // ignore
    }
  }, [corpus]);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) || projects[0],
    [projects, activeProjectId]
  );

  useEffect(()=>{
    if(route==="story")sessionStorage.setItem("motif.story",activeProjectId);
  },[route,activeProjectId]);
  const start=(entry:Launch)=>{
    setLaunch(entry);
    navigate("studio");
  };
  const navigate = (next: PrimaryRoute) => {
    if(next!=="studio")setLaunch(undefined);
    setRoute(next);
    if (typeof window !== "undefined") {
      // 轻量深链：刷新与分享时保留当前位置，不改变任何业务语义
      if (window.location.hash.replace(/^#/, "") !== next) {
        window.history.replaceState(null, "", `#${next}`);
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  useEffect(() => {
    const onHashChange = () => {
      const hash = window.location.hash.replace(/^#/, "");
      if ((["quick", "story", "discover", "studio", "projects", "lab"] as PrimaryRoute[]).includes(hash as PrimaryRoute)) {
        setLaunch(undefined);
        setRoute(hash as PrimaryRoute);
        window.scrollTo(0,0);
      }
    };
    onHashChange();
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const handleUpdateProject = (updated: CreativeProject) => {
    setHasUserEnteredProject(true);
    setProjects((prev) => {
      const next = prev.map((p) => (p.id === updated.id ? updated : p));
      saveProjects(next);
      return next;
    });
  };

  const handleCreateProjectFromModal = (proj: CreativeProject) => {
    setHasUserEnteredProject(true);
    setProjects((prev) => {
      const next = [proj, ...prev];
      saveProjects(next);
      return next;
    });
    setActiveProjectId(proj.id);
    setPrefillGoal(undefined);
    setStudioMode("workbench");
    navigate("story");
  };

  const handleDeleteProject = (id: string) => {
    setProjects((prev) => {
      const next = prev.filter((p) => p.id !== id);
      if (next.length > 0) {
        saveProjects(next);
        if (activeProjectId === id) setActiveProjectId(next[0].id);
        return next;
      }
      return prev;
    });
  };

  const handleOpenFlagshipDemo = () => {
    setActiveProjectId("proj_flagship_24s");
    setHasUserEnteredProject(true);
    setStudioMode("workbench");
    navigate("story");
  };

  const handleInspectInStudio = (item: CreativeDNA) => {
    setSelectedVideo(item);
    setStudioMode("anatomy");
    navigate("story");
  };

  const handleAddToComposer = (item: CreativeDNA) => {
    setSelectedVideo(item);
    setHasUserEnteredProject(true);
    handleUpdateProject({
      ...activeProject,
      reference_video_id: item.video_id,
      composer: {
        ...activeProject.composer,
        narrative_source_id: item.video_id,
        visual_source_id: item.video_id,
      },
    });
    setStudioMode("workbench");
    navigate("story");
  };

  // Real browser-side pixel-delta cut detection + Ark Multimodal Vision (Doubao Seed 2.1 Pro) keyframe reading!
  const handleImportLocalVideo = async (file: File) => {
    const objectUrl = URL.createObjectURL(file);
    setUploadScanningPct(5);
    try {
      const scan = await analyzeVideoInBrowser(objectUrl, (pct) => setUploadScanningPct(pct));
      let llmAnalysis = undefined;
      setAnalysisNotice(null);
      try {
        llmAnalysis = await requestAnalysis(scan);
      } catch (e) {
        setAnalysisNotice(e instanceof Error ? e.message : "仅保留切镜结果");
      }

      const uploadedDNA = buildUploadedCreativeDNA(file.name, objectUrl, scan, llmAnalysis);
      setSelectedVideo(uploadedDNA);
      setHasUserEnteredProject(true);
      setStudioMode("anatomy");
      navigate("story");
    } catch (error) {
      URL.revokeObjectURL(objectUrl);
      setAnalysisNotice(error instanceof Error ? error.message : "视频分析失败");
    } finally {
      setUploadScanningPct(null);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col bg-[#0b0b0d] text-[#f5f4f0]">
      {route!=="studio" && route!=="story" && <header className="mf-global sticky top-0 z-40 border-b border-white/8 bg-[#0b0b0d]/90 backdrop-blur-md">
        <div className="mx-auto flex h-12 max-w-[1360px] items-center justify-between gap-1 px-3 sm:gap-4 sm:px-5 md:px-10">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => navigate("quick")}
              aria-label="MOTIF 首页"
              className="flex shrink-0 items-center gap-2 text-[15px] font-semibold tracking-[0.2em] text-[#f5f4f0]"
            >
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" className="shrink-0">
                <rect x="2" y="2" width="9" height="9" rx="2.2" fill="currentColor" />
                <rect x="13" y="2" width="9" height="9" rx="2.2" fill="currentColor" opacity="0.55" />
                <rect x="2" y="13" width="9" height="9" rx="2.2" fill="currentColor" opacity="0.55" />
                <rect x="14" y="14" width="7" height="7" rx="1.8" fill="none" stroke="currentColor" strokeWidth="2" />
              </svg>
              <span className="hidden min-[370px]:inline">MOTIF</span>
            </button>
            {hasUserEnteredProject && (
              <button
                type="button"
                onClick={() => navigate("projects")}
                className="hidden max-w-[230px] truncate rounded-full border border-white/10 bg-[#121216] px-3 py-1 text-[11px] text-[#a1a1a8] hover:border-white/25 hover:text-[#f5f4f0] lg:inline-block"
              >
                当前项目：{activeProject.name}
              </button>
            )}
          </div>

          <nav aria-label="主导航" className="flex items-center gap-1 sm:gap-7">
            {PRIMARY_NAV.map((item) => {
              const active = route === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  onClick={() => navigate(item.id)}
                  className={`nav-link-btn shrink-0 px-1 text-[13px] transition-colors ${
                    active
                      ? "font-semibold text-[#f5f4f0]"
                      : "font-normal text-[#8a8a93] hover:text-[#f5f4f0]"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}

            <span className="hidden h-3.5 w-px bg-white/15 sm:inline-block" aria-hidden="true" />

            <button
              type="button"
              aria-current={route === "lab" ? "page" : undefined}
              onClick={() => navigate("lab")}
              className={`nav-link-btn shrink-0 px-1 font-mono-tech text-[12px] transition-colors ${
                route === "lab"
                  ? "font-semibold text-[#ebe0cc]"
                  : "text-[#6e6e76] hover:text-[#ebe0cc]"
              }`}
            >
              <span className="hidden sm:inline">MOTIF </span>Lab
            </button>
          </nav>
        </div>
      </header>}

      {analysisNotice && (
        <div className="fixed inset-x-0 top-14 z-50 mx-auto w-full max-w-[750px] px-5">
          <div className="flex items-start gap-2 rounded-lg border-l-2 border-[#eab308] bg-[#121216] px-3.5 py-2.5 text-[12px] text-[#eab308]">
            <span className="shrink-0 font-semibold">规则分析</span>
            <span className="text-[#a1a1a8]">{analysisNotice}</span>
            <button
              type="button"
              onClick={() => setAnalysisNotice(null)}
              className="ml-auto shrink-0 text-[11px] text-[#6e6e76] hover:text-[#f5f4f0]"
            >
              知道了
            </button>
          </div>
        </div>
      )}

      <main className={route==="studio"||route==="story"?"mf-main":"mx-auto w-full max-w-[1360px] flex-1 px-5 py-8 md:px-10"}>
        {route==="quick" && <StartView start={start} corpus={corpus} story={handleOpenFlagshipDemo}/>}
        {route==="studio" && <QuickCut key={launch?.file?.lastModified} launch={launch} openRemix={file=>start({file})} story={()=>{setStudioMode("workbench");navigate("story")}}/>}
        {route === "discover" && (
          <>
            <DiscoverView
              onUseVideo={item=>start({url:item.media.video_url,name:item.meta.title})}
              corpus={corpus}
              uploadScanningPct={uploadScanningPct}
              onInspectInStudio={handleInspectInStudio}
              onAddToComposer={handleAddToComposer}
              onCreateProject={(goal) => {
                setPrefillGoal(goal);
                navigate("projects");
              }}
              onOpenFlagshipDemo={handleOpenFlagshipDemo}
              onImportLocalVideo={handleImportLocalVideo}
            />
          </>
        )}

        {route === "story" && (
          <StudioView
            onConvert={file=>start({file})}
            corpus={corpus}
            selectedVideo={selectedVideo}
            activeProject={activeProject}
            initialMode={studioMode}
            uploadScanningPct={uploadScanningPct}
            onSelectVideo={setSelectedVideo}
            onUpdateProject={handleUpdateProject}
            onImportLocalVideo={handleImportLocalVideo}
          />
        )}

        {route === "projects" && (
          <ProjectsView
            onOpenCut={id=>start({id})}
            corpus={corpus}
            projects={projects}
            activeProjectId={activeProject.id}
            prefillGoal={prefillGoal}
            onSelectProject={(id, openStudio) => {
              setActiveProjectId(id);
              setHasUserEnteredProject(true);
              const targetProj = projects.find((p) => p.id === id);
              if (targetProj) {
                const refVid = corpus.find((c) => c.video_id === targetProj.reference_video_id);
                if (refVid) setSelectedVideo(refVid);
              }
              if (openStudio) {
                setStudioMode("workbench");
                navigate("story");
              }
            }}
            onCreateProject={handleCreateProjectFromModal}
            onDeleteProject={handleDeleteProject}
          />
        )}

        {route === "lab" && (
          <><ModelMetrics />
            <details className="my-5 text-xs text-zinc-300">
              <summary className="cursor-pointer py-2">高级工具 · 本地渲染设置</summary>
              {!webOnly&&<LocalRenderPanel/>}
            </details><LabView corpus={corpus} pairs={showcasePairs} evalReport={evalReport} /></>
        )}
      </main>

      {route!=="studio" && route!=="story" && <footer className="border-t border-white/10 text-xs text-zinc-400">
        <div className="mx-auto flex max-w-[1360px] items-center justify-between px-5 py-5 md:px-10">
          <span className="font-semibold tracking-[.18em]">MOTIF</span>
          <button onClick={()=>navigate("lab")}>模型与评估</button>
        </div>
      </footer>}
    </div>
  );
}
