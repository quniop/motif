"use client";

import { useEffect, useMemo, useState } from "react";
import { analyzeVideoInBrowser, buildUploadedCreativeDNA } from "@/lib/browser-scene-detect";
import {
  createSeedProjects,
  loadProjects,
  saveProjects,
} from "@/lib/project-store";
import type { CreativeDNA, CreativeProject, EvalReport, ShowcasePair } from "@/lib/types";
import { DiscoverView } from "./DiscoverView";
import { LabView } from "./LabView";
import { ProjectsView } from "./ProjectsView";
import { StudioMode, StudioView } from "./StudioView";

type PrimaryRoute = "discover" | "studio" | "projects" | "lab";

interface MotifStudioAppProps {
  corpus: CreativeDNA[];
  showcasePairs: ShowcasePair[];
  evalReport: EvalReport;
}

const PRIMARY_NAV: Array<{ id: PrimaryRoute; label: string }> = [
  { id: "discover", label: "发现" },
  { id: "studio", label: "创作工作室" },
  { id: "projects", label: "我的项目" },
];

export function MotifStudioApp({
  corpus,
  showcasePairs,
  evalReport,
}: MotifStudioAppProps) {
  const [route, setRoute] = useState<PrimaryRoute>("discover");
  const [studioMode, setStudioMode] = useState<StudioMode>("workbench");
  const [projects, setProjects] = useState<CreativeProject[]>(() => createSeedProjects(corpus));
  // First-time visitors are NOT silently forced into a demo project header badge until they opt in or return
  const [activeProjectId, setActiveProjectId] = useState<string>("proj_flagship_24s");
  const [hasUserEnteredProject, setHasUserEnteredProject] = useState<boolean>(false);
  const [selectedVideo, setSelectedVideo] = useState<CreativeDNA>(corpus[0]);
  const [prefillGoal, setPrefillGoal] = useState<string | undefined>(undefined);
  const [uploadScanningPct, setUploadScanningPct] = useState<number | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("motif_projects_v2");
      if (saved) {
        const loaded = loadProjects(corpus);
        setProjects(loaded);
        setActiveProjectId(loaded[0].id);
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

  const navigate = (next: PrimaryRoute) => {
    setRoute(next);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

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
    navigate("studio");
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
    navigate("studio");
  };

  const handleInspectInStudio = (item: CreativeDNA) => {
    setSelectedVideo(item);
    setStudioMode("anatomy");
    navigate("studio");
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
    navigate("studio");
  };

  // Real browser-side pixel-delta cut detection + Ark Multimodal Vision (Doubao Seed 2.1 Pro) keyframe reading!
  const handleImportLocalVideo = async (file: File) => {
    const objectUrl = URL.createObjectURL(file);
    setUploadScanningPct(5);
    try {
      const scan = await analyzeVideoInBrowser(objectUrl, (pct) => setUploadScanningPct(pct));
      let llmAnalysis = undefined;
      try {
        const resp = await fetch("/api/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fileName: file.name,
            durationSec: scan.durationSec,
            shotCount: scan.shotCount,
            avgShotSec: scan.avgShotSec,
            cutsSec: scan.cutsSec,
            dominantTone: scan.dominantTone,
            keyframes: scan.keyframes,
          }),
        });
        if (resp.ok) {
          const data = (await resp.json()) as {
            engine?: string;
            model_used?: string;
            analysis?: Record<string, unknown>;
          };
          if (data.analysis) {
            llmAnalysis = {
              ...data.analysis,
              _engine: data.engine,
              _model_used: data.model_used,
            };
          }
        }
      } catch {
        // client-side real cut scan still succeeds cleanly
      }

      const uploadedDNA = buildUploadedCreativeDNA(file.name, objectUrl, scan, llmAnalysis);
      setSelectedVideo(uploadedDNA);
      setHasUserEnteredProject(true);
      setStudioMode("anatomy");
      navigate("studio");
    } finally {
      setUploadScanningPct(null);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col bg-[#0b0b0d] text-[#f5f4f0]">
      <header className="sticky top-0 z-40 border-b border-white/8 bg-[#0b0b0d]/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-[1360px] items-center justify-between gap-4 px-5 md:px-10">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => navigate("discover")}
              className="shrink-0 text-[15px] font-semibold tracking-[0.2em] text-[#f5f4f0]"
            >
              MOTIF
            </button>
            {hasUserEnteredProject ? (
              <button
                type="button"
                onClick={() => navigate("projects")}
                className="hidden max-w-[230px] truncate rounded-full border border-white/10 bg-[#121216] px-3 py-1 text-[11px] text-[#a1a1a8] hover:border-white/25 hover:text-[#f5f4f0] lg:inline-block"
              >
                当前项目：{activeProject.name}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleOpenFlagshipDemo}
                className="hidden rounded-full border border-[#ebe0cc]/25 bg-[#ebe0cc]/10 px-3 py-1 text-[11px] text-[#ebe0cc] hover:bg-[#ebe0cc]/20 lg:inline-block"
              >
                体验 24s 示范项目 →
              </button>
            )}
          </div>

          <nav aria-label="主导航" className="flex items-center gap-4 sm:gap-7">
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
              MOTIF Lab
            </button>
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1360px] flex-1 px-5 py-8 md:px-10 md:py-10">
        {route === "discover" && (
          <DiscoverView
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
        )}

        {route === "studio" && (
          <StudioView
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
                navigate("studio");
              }
            }}
            onCreateProject={handleCreateProjectFromModal}
            onDeleteProject={handleDeleteProject}
          />
        )}

        {route === "lab" && (
          <LabView corpus={corpus} pairs={showcasePairs} evalReport={evalReport} />
        )}
      </main>

      <footer className="border-t border-white/8 py-7 text-[12px] text-[#6e6e76]">
        <div className="mx-auto flex max-w-[1360px] flex-col justify-between gap-2 px-5 md:flex-row md:items-center md:px-10">
          <div className="flex items-center gap-3">
            <span className="font-semibold tracking-[0.18em] text-[#f5f4f0]">MOTIF</span>
            <span>Creative Intelligence Studio</span>
          </div>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => navigate("lab")}
              className="text-[#8a8a93] transition-colors hover:text-[#ebe0cc]"
            >
              MOTIF Lab · 数据口径与公开评测
            </button>
            <span className="text-white/15" aria-hidden="true">/</span>
            <span>Powered by Hypit</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
