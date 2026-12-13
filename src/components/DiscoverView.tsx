"use client";
import { MediaPlayer } from "./MediaPlayer";

import { useMemo, useRef, useState } from "react";
import { searchCorpus } from "@/lib/search";
import type { CreativeDNA } from "@/lib/types";
import { ArrowDown, ArrowUpRight, Play, Plus, Search, Upload, Scissors, X } from "lucide-react";

interface DiscoverViewProps {
  corpus: CreativeDNA[];
  uploadScanningPct: number | null;
  onUseVideo: (item:CreativeDNA) => void;
  onInspectInStudio: (item: CreativeDNA) => void;
  onAddToComposer: (item: CreativeDNA) => void;
  onCreateProject: (prefillGoal?: string) => void;
  onOpenFlagshipDemo: () => void;
  onImportLocalVideo: (file: File) => void;
}

const STYLE_FILTERS = [
  { key: "all", label: "全部风格" },
  { key: "product_reveal", label: "产品揭幕" },
  { key: "software_motion", label: "软件动效" },
  { key: "kinetic_type", label: "动态排版" },
  { key: "scenario_story", label: "情境叙事" },
  { key: "brand_visual", label: "品牌视觉" },
  { key: "abstract_concept", label: "抽象创意" },
] as const;

const CREATOR_PROMPTS = [
  "我想给一个 AI 笔记软件做一条 20 秒宣传片，不要真人出镜",
  "前3秒痛点对比的效率工具宣传结构",
  "适合研究生的英文论文或文档速读演示",
];

function GalleryCard({
  item,
  matchedConditions,
  adjustNotes,
  showMatchMeta,
  onUse,
  onInspect,
  onAddToProject,
}: {
  item: CreativeDNA;
  matchedConditions: string[];
  adjustNotes: string[];
  showMatchMeta: boolean;
  onUse: () => void;
  onInspect: () => void;
  onAddToProject: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [hovered, setHovered] = useState(false);

  const handleEnter = () => {
    setHovered(true);
    const v = videoRef.current;
    if (v) {
      v.currentTime = 0;
      v.play().catch(() => {});
    }
  };

  const handleLeave = () => {
    setHovered(false);
    const v = videoRef.current;
    if (v) {
      v.pause();
      v.currentTime = 0;
    }
  };

  return (
    <article
      className="group mb-7 inline-flex w-full break-inside-avoid flex-col align-top"
      onMouseEnter={handleEnter}
      onMouseLeave={handleLeave}
    >
      <div
        className="relative w-full cursor-pointer overflow-hidden rounded-[14px] bg-[#141418]"
        style={{aspectRatio:item.creative_style?.key==="software_motion" ? "9 / 14" :
          item.creative_style?.key==="abstract_concept" || item.creative_style?.key==="brand_visual" ? "4 / 5" : "9 / 16"}}
      >
        <video
          ref={videoRef}
          src={item.media.video_url}
          poster={item.media.poster_url}
          muted
          loop
          playsInline
          preload="none"
          className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
        />

        <button aria-label={"拆解视频 "+item.meta.title} onClick={onInspect} type="button"
          className="absolute inset-0 rounded-[14px] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#ebe0cc]"/>
        <div className="pointer-events-none absolute left-2.5 top-2.5 rounded-full bg-black/60 px-2 py-0.5 text-[10px] text-[#ebe0cc] backdrop-blur-md">
          {item.creative_style?.label || "软件动效"}
        </div>

        <div className="pointer-events-none absolute right-2.5 top-2.5 rounded-full bg-black/60 px-2 py-0.5 font-mono-tech text-[10px] text-[#f5f4f0]/90 backdrop-blur-md">
          {item.meta.duration_sec.toFixed(0)} 秒
        </div>

        <div
          className={`pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/95 via-black/70 to-transparent p-3.5 transition-opacity duration-200 ${
            hovered ? "opacity-100" : "opacity-100 [@media(hover:hover)]:opacity-0 group-focus-within:opacity-100"
          }`}
        >
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#f5f4f0]">
            <Play className="size-3 fill-current" aria-hidden="true" />
            拆解视频
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onAddToProject();
            }}
            className="pointer-events-auto inline-flex items-center gap-0.5 rounded-full bg-[#ebe0cc] px-2.5 py-1 text-[11px] font-semibold text-[#111113] hover:bg-[#f5ecdc]"
          >
            加入方案
            <ArrowUpRight className="size-3" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="mt-2.5 space-y-1 px-0.5">
        <button
          type="button"
          onClick={onInspect}
          className="clamp-2 text-left text-[13.5px] font-medium leading-snug text-[#f5f4f0] transition-colors hover:text-[#ebe0cc]"
        >
          {item.meta.title}
        </button>

        <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] text-zinc-400">
          <span>{item.creative_style?.visual_signature || item.inferences.hook_mechanism.type}</span>
          <span aria-hidden="true">·</span>
          <span>
            {item.provenance?.asset_nature === "synthetic_control_sample"
              ? "合成示例"
              : item.asset_role === "creative_template"
                ? "创意模板"
                : "对比案例"}
          </span>
        </div>

        <button type="button" onClick={onUse} aria-label={"用于剪辑 "+item.meta.title}
          className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-[#ebe0cc] transition-colors hover:border-[#ebe0cc]/50 hover:bg-[#ebe0cc]/10">
          <Scissors size={13}/>用于剪辑
        </button>
        {showMatchMeta && (matchedConditions.length > 0 || adjustNotes.length > 0) && (
          <div className="mt-1.5 space-y-0.5 border-l border-white/15 pl-2.5 text-[11px] leading-relaxed">
            {matchedConditions.length > 0 && (
              <p className="text-[#d6d6dc]">匹配：{matchedConditions.slice(0, 3).join(" · ")}</p>
            )}
            {adjustNotes[0] && <p className="text-[#7e7e86]">{adjustNotes[0]}</p>}
          </div>
        )}
      </div>
    </article>
  );
}

export function DiscoverView({
  corpus,
  uploadScanningPct,
  onUseVideo,
  onInspectInStudio,
  onAddToComposer,
  onCreateProject,
  onOpenFlagshipDemo,
  onImportLocalVideo,
}: DiscoverViewProps) {
  const [queryInput, setQueryInput] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [disabledIntents, setDisabledIntents] = useState<string[]>([]);
  const [styleFilter, setStyleFilter] = useState<string>("all");
  const [roleFilter, setRoleFilter] = useState<"all" | "creative_template" | "experiment_sample">("all");
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const flagshipVideoRef = useRef<HTMLVideoElement | null>(null);

  const searchRes = useMemo(
    () =>
      searchCorpus(corpus, {
        query: activeQuery,
        disabledIntentIds: disabledIntents,
      }),
    [corpus, activeQuery, disabledIntents]
  );

  const visibleMatches = useMemo(() => {
    return searchRes.results.filter(({ item }) => {
      if (styleFilter !== "all" && item.creative_style?.key !== styleFilter) return false;
      if (roleFilter !== "all" && item.asset_role !== roleFilter) return false;
      return true;
    });
  }, [searchRes.results, styleFilter, roleFilter]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setDisabledIntents([]);
    setActiveQuery(queryInput.trim());
  };

  const applyPrompt = (q: string) => {
    setQueryInput(q);
    setDisabledIntents([]);
    setActiveQuery(q);
  };

  const toggleIntent = (id: string) => {
    setDisabledIntents((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onImportLocalVideo(file);
      e.target.value = "";
    }
  };

  return (
    <div className="mf-library space-y-6">
       <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="text-[28px] font-semibold tracking-tight md:text-[34px]">灵感库</h1>
              <p className="mt-2 text-[13px] text-zinc-400">悬停预览，点击封面拆解镜头。喜欢的片子也可以直接剪。</p>
            </div>
            <span className="text-xs text-zinc-400">{visibleMatches.length} 条参考</span>
          </div>
        {/* Intent-Parsing Search */}
        <search className="space-y-4">
          <form
            onSubmit={handleSubmit}
            className="flex items-center rounded-xl border border-white/12 bg-[#121216] px-4 py-1.5 transition-colors focus-within:border-[#ebe0cc]/60"
          >
            <Search className="size-4 shrink-0 text-[#6e6e76]" aria-hidden="true" />
            <label htmlFor="motif-creator-search" className="sr-only">
              描述你想创作的视频需求
            </label>
            <input
              id="motif-creator-search"
              name="q"
              type="search"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && e.nativeEvent.isComposing) e.preventDefault();
              }}
              placeholder="搜索风格或描述你想做的视频"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="search"
              className="min-h-[44px] min-w-0 w-full bg-transparent px-3 text-[14px] text-[#f5f4f0] placeholder:text-[#6e6e76] focus:outline-none"
            />
            {queryInput && (
              <button
                type="button"
                onClick={() => {
                  setQueryInput("");
                  setActiveQuery("");
                  setDisabledIntents([]);
                }}
                aria-label="清空输入"
                className="mr-1.5 flex size-7 shrink-0 items-center justify-center rounded-full text-[#a1a1a8] hover:bg-white/10"
              >
                <X className="size-3.5" />
              </button>
            )}
            <button
              type="submit"
              aria-label="搜索参考"
              className="flex size-8 shrink-0 items-center justify-center rounded-lg text-[#ebe0cc] hover:bg-white/10"
            >
              <ArrowUpRight className="size-4" aria-hidden="true" />
            </button>
          </form>

          {/* Primary Actions: Clearly separates New Project vs Explore Demo vs Local Real Video Upload */}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onCreateProject(queryInput.trim() || undefined)}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#ebe0cc] px-4 text-[13px] font-semibold text-[#111113] transition-colors hover:bg-[#f5ecdc]"
            >
              <Plus className="size-4" aria-hidden="true" />
              新建项目
            </button>

            <button
              type="button"
              onClick={onOpenFlagshipDemo}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#ebe0cc]/30 bg-[#ebe0cc]/10 px-4 text-[13px] font-medium text-[#ebe0cc] transition-colors hover:bg-[#ebe0cc]/18"
            >
              体验 24 秒示例
              <ArrowUpRight className="size-3.5" aria-hidden="true" />
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="video/mp4,video/quicktime,video/webm"
              onChange={handleFileChange}
              className="sr-only"
              aria-label="上传本地参考视频"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-white/14 bg-[#121216] px-4 text-[13px] font-medium text-[#f5f4f0] transition-colors hover:border-white/30"
            >
              <Upload className="size-3.5" aria-hidden="true" />
              导入视频
            </button>
          </div>

          {uploadScanningPct !== null && (
            <div className="max-w-[520px] rounded-xl border border-[#ebe0cc]/30 bg-[#121216] p-3 text-[12px] text-[#ebe0cc]">
              {uploadScanningPct===100?"正在分析关键帧…":"正在读取视频 "+uploadScanningPct+"%"}
            </div>
          )}
        </search>
      </section>
      {!activeQuery && <div className="flex flex-wrap gap-2 text-xs text-zinc-400">
        {CREATOR_PROMPTS.map(prompt=><button type="button" key={prompt} onClick={()=>applyPrompt(prompt)}
          className="rounded-lg bg-white/5 px-3 py-2 text-left transition-colors hover:text-[#ebe0cc]">{prompt}</button>)}
      </div>}
      {!activeQuery && <details className="text-xs text-zinc-300" onToggle={e=>{if(!e.currentTarget.open) flagshipVideoRef.current?.pause();}}>
        <summary className="cursor-pointer">示例拆解 · 24 秒产品短片</summary>
      {!activeQuery && (
        <section
          aria-label="MOTIF 核心能力动态示范"
          className="studio-surface overflow-hidden rounded-2xl p-5 md:p-7"
        >
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="font-mono-tech text-[10.5px] uppercase tracking-[0.18em] text-[#ebe0cc]">
                创作示例
              </p>
              <h2 className="mt-1 text-[18px] font-semibold text-[#f5f4f0] md:text-[20px]">
                参考 A（叙事）× 参考 B（视觉）× 参考 C（节奏）→ 原创 24 秒产品宣传片
              </h2>
            </div>
            <button
              type="button"
              onClick={onOpenFlagshipDemo}
              className="text-[12.5px] text-[#ebe0cc] underline underline-offset-4 hover:text-[#f5ecdc]"
            >
              进入工作台亲手微调这个案例 →
            </button>
          </div>

          {/* 3 Source Reference Mini Cards */}
          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            {[
              {
                tag: "参考 A · 叙事结构",
                title: "痛点反差 → 三步演示 → 收口",
                img: "/posters/motif_001.jpg",
              },
              {
                tag: "参考 B · 视觉语言",
                title: "暗调光晕揭幕 + 浮窗界面动效",
                img: "/posters/motif_006.jpg",
              },
              {
                tag: "参考 C · 剪辑节奏",
                title: "2.0s–2.4s 紧凑快切 + 动态排版",
                img: "/posters/motif_004.jpg",
              },
            ].map((refCard) => (
              <div
                key={refCard.tag}
                className="flex items-center gap-3 rounded-xl border border-white/8 bg-[#0b0b0d] p-2.5"
              >
                <img
                  src={refCard.img}
                  alt={refCard.tag}
                  className="h-14 w-12 shrink-0 rounded-lg object-cover"
                />
                <div className="min-w-0">
                  <div className="font-mono-tech text-[10.5px] text-[#ebe0cc]">{refCard.tag}</div>
                  <div className="mt-0.5 truncate text-[12.5px] font-medium text-[#f5f4f0]">
                    {refCard.title}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="my-3 flex items-center justify-center gap-2 font-mono-tech text-[11px] text-[#8a8a93]">
            <ArrowDown className="size-3.5 text-[#ebe0cc]" aria-hidden="true" />
            <span>组合预览</span>
            <ArrowDown className="size-3.5 text-[#ebe0cc]" aria-hidden="true" />
          </div>

          {/* Real Playable 16:9 Flagship 24s Product Launch Film with ElevenLabs Voiceover */}
          <div className="relative overflow-hidden rounded-xl border border-white/12 bg-black">
            <div className="w-full" style={{ aspectRatio: "16 / 9" }}>
              <MediaPlayer
                ref={flagshipVideoRef}
                src="/videos/flagship_24s.mp4"
                poster="/posters/flagship_24s.jpg"

                muted
                playsInline
                preload="metadata"
                className="h-full w-full object-cover"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/8 bg-[#0b0b0d] px-4 py-2.5 text-[12px]">
              <span className="text-[#d4d4d8]">
                <strong className="text-[#f5f4f0]">24 秒示例</strong> · 光晕揭幕 + 动态排版快切 + 浮窗 UI 演示
              </span>

            </div>
          </div>
        </section>
      )}
      </details>}
      {/* Intent Decomposition Panel (when searching) */}
      {activeQuery && searchRes.parsed_intents.length > 0 && (
        <section aria-label="创作意图拆解" className="studio-surface rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-mono-tech text-[10.5px] uppercase tracking-[0.16em] text-[#ebe0cc]">
                筛选条件
              </p>
              <h2 className="mt-1 text-[15px] font-medium text-[#f5f4f0]">“{activeQuery}”</h2>
            </div>
            <button
              type="button"
              onClick={() => {
                setQueryInput("");
                setActiveQuery("");
                setDisabledIntents([]);
              }}
              className="text-[12px] text-[#a1a1a8] hover:text-[#f5f4f0]"
            >
              清除搜索
            </button>
          </div>
          <div className="motif-pill-row mt-3">
            {searchRes.parsed_intents.map((intent) => (
              <button
                key={intent.id}
                type="button"
                aria-pressed={intent.active}
                onClick={() => toggleIntent(intent.id)}
                className={`rounded-full border px-3 py-1 text-[12px] transition-colors ${
                  intent.active
                    ? "border-[#ebe0cc]/45 bg-[#ebe0cc]/12 text-[#ebe0cc]"
                    : "border-white/10 text-[#6e6e76] line-through"
                }`}
              >
                {intent.label}
              </button>
            ))}
          </div>
          {searchRes.partial_match_notice && !searchRes.refused && (
            <p className="mt-3 border-t border-white/8 pt-3 text-[12px] text-[#a1a1a8]">
              {searchRes.partial_match_notice}
            </p>
          )}
        </section>
      )}

      {/* 6 Diverse Tech Creative Styles + 3-Class Asset Taxonomy Rail */}
      <section aria-label="灵感结构库" className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/8 pb-3.5">
          <div className="motif-pill-row items-center text-[12.5px]">
            {STYLE_FILTERS.map((sf) => {
              const active = styleFilter === sf.key;
              return (
                <button
                  key={sf.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setStyleFilter(sf.key)}
                  className={`rounded-full border px-3 py-1 transition-colors ${
                    active
                      ? "border-[#ebe0cc] bg-[#ebe0cc] font-semibold text-[#111113]"
                      : "border-white/10 text-[#a1a1a8] hover:border-white/25 hover:text-[#f5f4f0]"
                  }`}
                >
                  {sf.label}
                </button>
              );
            })}
          </div>

          <select aria-label="素材类型" className="rounded-md border border-white/15 bg-[#19191f] px-3 py-2 text-xs"
            value={roleFilter} onChange={e=>setRoleFilter(e.target.value as typeof roleFilter)}>
            <option value="all">全部素材</option><option value="creative_template">创意模板</option>
            <option value="experiment_sample">对比案例</option>
          </select>
        </div>

        {searchRes.refused ? (
          <div className="max-w-[660px] rounded-2xl border border-white/10 bg-[#121216] p-6">
            <p className="font-mono-tech text-[11px] uppercase tracking-wider text-[#ebe0cc]">
              暂无匹配结果
            </p>
            <h3 className="mt-1.5 text-[17px] font-semibold text-[#f5f4f0]">
              当前参考库暂未覆盖「{searchRes.query}」
            </h3>
            <p className="mt-2 text-[13px] leading-relaxed text-[#a1a1a8]">
              {searchRes.refusal_reason}
            </p>
            <div className="mt-4 flex flex-wrap gap-2.5">
              {searchRes.suggested_queries?.map((sq) => (
                <button
                  key={sq}
                  type="button"
                  onClick={() => applyPrompt(sq)}
                  className="rounded-lg border border-white/12 px-3 py-1.5 text-[12px] text-[#f5f4f0] hover:border-white/30"
                >
                  {sq}
                </button>
              ))}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="rounded-lg bg-[#ebe0cc] px-3.5 py-1.5 text-[12px] font-semibold text-[#111113]"
              >
                导入视频
              </button>
            </div>
          </div>
        ) : (
          visibleMatches.length===0 ?
            <div className="rounded-2xl border border-white/10 py-16 text-center text-sm text-zinc-400">
              当前条件下没有视频
              <button type="button" className="ml-3 text-[#ebe0cc]" onClick={()=>{setStyleFilter("all"); setRoleFilter("all"); applyPrompt("");}}>清空筛选</button>
            </div>
            : <div className="gap-5 columns-1 min-[460px]:columns-2 md:columns-3 xl:columns-4 2xl:columns-5">
            {visibleMatches.map(({ item, matched_conditions, adjust_notes }) => (
              <GalleryCard
                key={item.video_id}
                item={item}
                matchedConditions={matched_conditions}
                adjustNotes={adjust_notes}
                showMatchMeta={Boolean(activeQuery)}
                onUse={()=>onUseVideo(item)}
                onInspect={() => onInspectInStudio(item)}
                onAddToProject={() => onAddToComposer(item)}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
