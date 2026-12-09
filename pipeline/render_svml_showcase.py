import json
import subprocess
import time
from pathlib import Path

import imageio_ffmpeg
import numpy as np
from PIL import Image, ImageDraw
from scenedetect import ContentDetector, detect

from render_and_detect import (
    FPS,
    H,
    W,
    draw_frame,
    get_shot_photo,
    make_audio_wav,
    render_poster_still,
)

ROOT = Path(__file__).resolve().parent.parent
SEED_PATH = ROOT / "pipeline" / "corpus_seed.json"
SHOWCASE_DIR = ROOT / "public" / "videos" / "showcase"
SVML_DIR = ROOT / "pipeline" / "svml"
OUT_JSON = ROOT / "src" / "data" / "showcase.json"
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()

VARIANT_SPECS = [
    {
        "pair_id": "pair_01",
        "source_video_id": "motif_001",
        "title": "效率工具双屏对比结构 → AI 简历逐条 Diff 诊断",
        "kept_dimensions": ["叙事结构 (4-Stage)", "剪辑节奏 (2.2s/镜)", "双屏反差构图"],
        "reconstructed_dimensions": ["产品主角 (秋招助手)", "口播台词", "视觉色调 (暖白/朱砂)", "目标受众 (校招求职生)"],
        "new_product": "秋招助手 · AI 简历按 JD 逐条 Diff 优化",
        "target_audience": "2027/2028 届校招求职生",
        "palette": {"bg": "#FAF8F4", "accent": "#C84B31", "secondary": "#1F5E4B", "surface": "#EFECE4"},
        "narrative_segments": [
            {
                "stage": "Hook",
                "label_zh": "开头抓人",
                "start_sec": 0.0,
                "end_sec": 3.5,
                "transcript": "投了 60 份简历全石沉大海？10 秒按目标 JD 跑完逐条 Diff 诊断。",
                "shots": [
                    {"dur": 1.8, "type": "split", "badge": "BEFORE / AFTER", "headline": "海投 60 份已读不回 vs 按 JD 精准对齐", "sub": "缺关键词 · 量化弱 → 红删绿增逐条精修"},
                    {"dur": 1.7, "type": "impact", "badge": "10 SEC DIFF", "headline": "只润色表达，绝不瞎编经历", "sub": "事实锚点门禁 · 0 幻觉改简历"},
                ],
            },
            {
                "stage": "Context",
                "label_zh": "铺垫痛点",
                "start_sec": 3.5,
                "end_sec": 9.0,
                "transcript": "直接把简历扔给通用大模型，要么整篇覆盖没法对比，要么悄悄给你编造不存在的指标。",
                "shots": [
                    {"dur": 1.8, "type": "pain", "badge": "PAIN 01", "headline": "整篇覆盖，根本不知道改了哪句", "sub": "来回复制粘贴越改越乱"},
                    {"dur": 1.8, "type": "pain", "badge": "PAIN 02", "headline": "AI 偷偷编造“转化率提升 50%”", "sub": "面试官一追问直接露馅"},
                    {"dur": 1.9, "type": "pain", "badge": "PAIN 03", "headline": "手机和姓名明文发给第三方", "sub": "多轮修改隐私泄露风险"},
                ],
            },
            {
                "stage": "Reveal",
                "label_zh": "展示主角",
                "start_sec": 9.0,
                "end_sec": 19.0,
                "transcript": "用秋招助手的逐条 Diff 模式：先隐私脱敏，再按岗位 JD 标出红删绿增，命中虚构数字自动阻断，自己点采纳。",
                "shots": [
                    {"dur": 2.5, "type": "step", "badge": "STEP 01", "headline": "全链路隐私自动脱敏", "sub": "姓名/手机本地占位替换 · 0 泄露"},
                    {"dur": 2.5, "type": "step", "badge": "STEP 02", "headline": "段落级红删绿增 Diff 对比", "sub": "每句话支持单独采纳或保留原句"},
                    {"dur": 2.5, "type": "step", "badge": "STEP 03", "headline": "确定性事实锚点门禁校验", "sub": "拦截虚构数字与时间篡改"},
                    {"dur": 2.5, "type": "result", "badge": "VERIFIED", "headline": "3 分钟产出高匹配定制简历", "sub": "通过率可追溯 · 面试不怕深挖"},
                ],
            },
            {
                "stage": "Ending",
                "label_zh": "收尾引导",
                "start_sec": 19.0,
                "end_sec": 24.0,
                "transcript": "正在投秋招和实习的同学可以先收藏，投下一家公司前直接试一遍。",
                "shots": [
                    {"dur": 2.5, "type": "metric", "badge": "FACT GATE", "headline": "脱敏泄露 0% · 逐条可控", "sub": "已有 100+ 校招同学在线实测"},
                    {"dur": 2.5, "type": "cta", "badge": "SAVE & TRY", "headline": "先收藏，投递前 3 分钟跑完定制", "sub": "qiuzhaozhushou.cn · 免费体验"},
                ],
            },
        ],
    },
    {
        "pair_id": "pair_02",
        "source_video_id": "motif_003",
        "title": "痛点三连击结构 → 播客/论文 30 秒结构化卡片",
        "kept_dimensions": ["叙事结构 (4-Stage)", "三连快切 (1.5s/镜)", "输入→处理→检索演示"],
        "reconstructed_dimensions": ["产品主角 (MemoCard)", "应用场景 (播客/长文研究)", "视觉色调 (靛蓝/琥珀)", "台词内容"],
        "new_product": "MemoCard · 播客与长文 30 秒结构化卡片",
        "target_audience": "AI PM / 行业分析师 / 重度播客听众",
        "palette": {"bg": "#111622", "accent": "#4F46E5", "secondary": "#F59E0B", "surface": "#1B2336"},
        "narrative_segments": [
            {
                "stage": "Hook",
                "label_zh": "开头抓人",
                "start_sec": 0.0,
                "end_sec": 3.5,
                "transcript": "听了 2 小时播客转头全忘？丢进这个卡片引擎，30 秒拆出可检索洞察。",
                "shots": [
                    {"dur": 1.8, "type": "impact", "badge": "2 HRS → 30 SEC", "headline": "2 小时深度播客听完就忘？", "sub": "没有结构化沉淀等于白听"},
                    {"dur": 1.7, "type": "split", "badge": "ENGINE", "headline": "粘贴音频链接 → 自动生成论点卡", "sub": "带原声时间戳 · 随时语义搜"},
                ],
            },
            {
                "stage": "Context",
                "label_zh": "铺垫痛点",
                "start_sec": 3.5,
                "end_sec": 8.0,
                "transcript": "通勤听到金句没法记、全文转写太长懒得翻、写 PRD 时怎么也想不起那段原话。",
                "shots": [
                    {"dur": 1.5, "type": "pain", "badge": "01 没法记", "headline": "地铁听到神洞察，手忙脚乱", "sub": "截屏时间点回头全忘"},
                    {"dur": 1.5, "type": "pain", "badge": "02 太长了", "headline": "3 万字语音逐字稿根本不想看", "sub": "信息密度太低"},
                    {"dur": 1.5, "type": "pain", "badge": "03 搜不到", "headline": "写方案要引用，死活找不到原段", "sub": "灵感白白流失"},
                ],
            },
            {
                "stage": "Reveal",
                "label_zh": "展示主角",
                "start_sec": 8.0,
                "end_sec": 17.0,
                "transcript": "现在把链接扔进来，自动按「核心论断 / 反直觉案例 / 原声秒数」拆卡片，大白话直接召回原话。",
                "shots": [
                    {"dur": 3.0, "type": "step", "badge": "STEP 01", "headline": "丢入播客或长视频链接", "sub": "自动切片识别说话人"},
                    {"dur": 3.0, "type": "step", "badge": "STEP 02", "headline": "按论断 + 案例 + 金句拆卡片", "sub": "每张卡片绑定精准秒数锚点"},
                    {"dur": 3.0, "type": "result", "badge": "RECALL", "headline": "输入“商业化留存拆解”秒出原声", "sub": "点击卡片直接跳回第 42 分 18 秒"},
                ],
            },
            {
                "stage": "Ending",
                "label_zh": "收尾引导",
                "start_sec": 17.0,
                "end_sec": 21.0,
                "transcript": "爱听深度播客做行业研究的，这套拆卡结构先收藏起来。",
                "shots": [
                    {"dur": 2.0, "type": "metric", "badge": "RETENTION", "headline": "每期播客沉淀 5 张高价值卡", "sub": "越积越厚的个人研究库"},
                    {"dur": 2.0, "type": "cta", "badge": "SAVE FLOW", "headline": "收藏这套播客结构化流程", "sub": "通勤听完直接变资产"},
                ],
            },
        ],
    },
    {
        "pair_id": "pair_03",
        "source_video_id": "motif_004",
        "title": "18秒压缩倒计时结构 → GitHub PR 自动体检官",
        "kept_dimensions": ["18秒极速节奏", "视觉压缩开场", "三栏结构化交付"],
        "reconstructed_dimensions": ["产品主角 (PR-Check Agent)", "技术受众 (独立开发者)", "终端极客风视觉", "台词内容"],
        "new_product": "PR-Check Agent · 10 秒自动拆解代码变更风险",
        "target_audience": "独立开发者 / 前端与全栈工程师",
        "palette": {"bg": "#0C1116", "accent": "#22C55E", "secondary": "#38BDF8", "surface": "#161E27"},
        "narrative_segments": [
            {
                "stage": "Hook",
                "label_zh": "开头抓人",
                "start_sec": 0.0,
                "end_sec": 3.0,
                "transcript": "合并 40 个文件的大 PR 心惊胆战？10 秒自动跑完三栏风险体检。",
                "shots": [
                    {"dur": 1.5, "type": "impact", "badge": "40 FILES → 10 SEC", "headline": "40 个文件 PR → 10 秒出风险报告", "sub": "破坏性变更 · 性能隐患 · 回滚检查"},
                    {"dur": 1.5, "type": "split", "badge": "DIFF REVIEW", "headline": "人工盲审 LGTM vs 结构化安全门禁", "sub": "上线前先拦截 90% 低级事故"},
                ],
            },
            {
                "stage": "Context",
                "label_zh": "铺垫痛点",
                "start_sec": 3.0,
                "end_sec": 6.8,
                "transcript": "每次赶发布窗口，2000 行 Diff 根本看不过来，随手点合并，半夜报警响不停。",
                "shots": [
                    {"dur": 1.9, "type": "pain", "badge": "FATIGUE", "headline": "2,000 行 Diff 越看越麻木", "sub": "顺手敲个 LGTM 埋下大雷"},
                    {"dur": 1.9, "type": "pain", "badge": "OUTAGE", "headline": "漏掉一个环境变量直接线上白屏", "sub": "半夜爬起来紧急回滚"},
                ],
            },
            {
                "stage": "Reveal",
                "label_zh": "展示主角",
                "start_sec": 6.8,
                "end_sec": 14.5,
                "transcript": "挂上 PR 体检 Agent，强制输出三栏：高危阻断项、类型/边界告警、以及附行号的一键修复建议。",
                "shots": [
                    {"dur": 2.6, "type": "step", "badge": "BLOCK 01", "headline": "P0 阻断：鉴权与密钥泄露扫描", "sub": "直接定位到具体文件与行号"},
                    {"dur": 2.6, "type": "step", "badge": "BLOCK 02", "headline": "P1 预警：空值边界与并发竞态", "sub": "提前暴露隐藏异常分支"},
                    {"dur": 2.5, "type": "result", "badge": "PATCH READY", "headline": "附可执行 Suggestion 一键采纳", "sub": "GitHub Actions 自动评论闭环"},
                ],
            },
            {
                "stage": "Ending",
                "label_zh": "收尾引导",
                "start_sec": 14.5,
                "end_sec": 18.0,
                "transcript": "独立开发和小团队直接收走这套三栏 Review 规范，安心点 Merge。",
                "shots": [
                    {"dur": 3.5, "type": "cta", "badge": "SHIP SAFELY", "headline": "存下这套 PR 三栏体检流，拒绝半夜回滚", "sub": "P0 阻断 · P1 预警 · 行号级修复"},
                ],
            },
        ],
    },
]


def build_svml_xml(spec, source_item):
    lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        f'<svml version="1.0" engine="hypit-compatible" source_dna="{spec["source_video_id"]}" render_mode="code_motion_zero_cost">',
        "  <meta>",
        f'    <title>{spec["new_product"]}</title>',
        f'    <audience>{spec["target_audience"]}</audience>',
        f'    <aspect>9:16</aspect>',
        f'    <attribution>Powered by Hypit SVML Architecture</attribution>',
        "  </meta>",
        "  <locks>",
        f'    <keep>{" | ".join(spec["kept_dimensions"])}</keep>',
        f'    <reconstruct>{" | ".join(spec["reconstructed_dimensions"])}</reconstruct>',
        "  </locks>",
        "  <timeline>",
    ]
    for seg in spec["narrative_segments"]:
        lines.append(
            f'    <stage id="{seg["stage"]}" start="{seg["start_sec"]:.1f}s" end="{seg["end_sec"]:.1f}s">'
        )
        lines.append(f'      <voiceover>{seg["transcript"]}</voiceover>')
        for i, sh in enumerate(seg["shots"], 1):
            lines.append(
                f'      <beat index="{i}" duration="{sh["dur"]:.1f}s" layout="{sh["type"]}" badge="{sh["badge"]}">'
            )
            lines.append(f'        <headline>{sh["headline"]}</headline>')
            lines.append(f'        <caption anchor="word_sync">{sh["sub"]}</caption>')
            lines.append("      </beat>")
        lines.append("    </stage>")
    lines.append("  </timeline>")
    lines.append("</svml>")
    return "\n".join(lines)


def render_variant_mp4(spec):
    pair_id = spec["pair_id"]
    out_mp4 = SHOWCASE_DIR / f"{pair_id}_variant.mp4"
    poster_jpg = SHOWCASE_DIR / f"{pair_id}_variant_poster.jpg"
    tmp_wav = SHOWCASE_DIR / f"{pair_id}.tmp.wav"

    fake_item = {
        "video_id": pair_id,
        "meta": {"performance_tier": "high"},
        "palette": spec["palette"],
    }

    render_poster_still(fake_item).save(poster_jpg, quality=90)

    t_start = time.time()
    timeline = []
    cur_t = 0.0
    cut_times = []
    for seg in spec["narrative_segments"]:
        for sh in seg["shots"]:
            dur = float(sh["dur"])
            timeline.append((cur_t, cur_t + dur, seg, sh))
            if cur_t > 0:
                cut_times.append(cur_t)
            cur_t += dur
    total_dur = round(cur_t, 2)
    total_frames = int(round(total_dur * FPS))
    shot_imgs = [get_shot_photo(pair_id, i, "high") for i in range(len(timeline))]

    make_audio_wav(tmp_wav, total_dur, cut_times, "high")

    cmd = [
        FFMPEG,
        "-y",
        "-f", "rawvideo",
        "-vcodec", "rawvideo",
        "-pix_fmt", "rgb24",
        "-s", f"{W}x{H}",
        "-r", str(FPS),
        "-i", "-",
        "-i", str(tmp_wav),
        "-c:v", "libx264",
        "-preset", "veryfast",
        "-crf", "24",
        "-pix_fmt", "yuv420p",
        "-c:a", "aac",
        "-b:a", "64k",
        "-movflags", "+faststart",
        "-shortest",
        str(out_mp4),
    ]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    for fi in range(total_frames):
        gt = fi / FPS
        s_idx = 0
        for idx, (st, en, seg, sh) in enumerate(timeline):
            if st <= gt < en or idx == len(timeline) - 1:
                s_idx = idx
                break
        st, en, seg, sh = timeline[s_idx]
        frame = draw_frame(
            fake_item,
            s_idx,
            sh,
            seg,
            gt,
            total_dur,
            gt - st,
            en - st,
            art_key_override=pair_id,
            cached_shot_img=shot_imgs[s_idx],
        )
        proc.stdin.write(frame.tobytes())

    proc.stdin.close()
    proc.wait()
    if tmp_wav.exists():
        tmp_wav.unlink()

    elapsed_sec = round(time.time() - t_start, 2)
    scenes = detect(str(out_mp4), ContentDetector(threshold=16.0, min_scene_len=12))
    variant_cuts = [round(s[0].seconds, 2) for s in scenes]

    return {
        "video_url": f"/videos/showcase/{pair_id}_variant.mp4",
        "poster_url": f"/videos/showcase/{pair_id}_variant_poster.jpg",
        "duration_sec": total_dur,
        "frames": total_frames,
        "render_elapsed_sec": elapsed_sec,
        "file_kb": round(out_mp4.stat().st_size / 1024, 1),
        "detected_shots": max(1, len(scenes)),
        "detected_cuts_sec": variant_cuts,
    }


def main():
    SHOWCASE_DIR.mkdir(parents=True, exist_ok=True)
    SVML_DIR.mkdir(parents=True, exist_ok=True)
    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)

    with open(ROOT / "src" / "data" / "corpus.json", "r", encoding="utf-8") as f:
        corpus = {c["video_id"]: c for c in json.load(f)}

    pairs = []
    for spec in VARIANT_SPECS:
        src = corpus[spec["source_video_id"]]
        svml_text = build_svml_xml(spec, src)
        svml_path = SVML_DIR / f'{spec["pair_id"]}.svml'
        svml_path.write_text(svml_text, encoding="utf-8")

        v_res = render_variant_mp4(spec)

        # Compute structural timing alignment accuracy against source PySceneDetect shots
        src_shots = src["observations"]["shot_count"]
        var_shots = v_res["detected_shots"]
        shot_match_pct = round(100.0 * min(src_shots, var_shots) / max(src_shots, var_shots), 1)

        pairs.append(
            {
                "pair_id": spec["pair_id"],
                "title": spec["title"],
                "source_video_id": spec["source_video_id"],
                "source_title": src["meta"]["title"],
                "source_video_url": src["media"]["video_url"],
                "source_poster_url": src["media"]["poster_url"],
                "source_duration_sec": src["meta"]["duration_sec"],
                "source_shot_count": src_shots,
                "variant_title": spec["new_product"],
                "target_audience": spec["target_audience"],
                "variant_video_url": v_res["video_url"],
                "variant_poster_url": v_res["poster_url"],
                "variant_duration_sec": v_res["duration_sec"],
                "variant_shot_count": var_shots,
                "kept_dimensions": spec["kept_dimensions"],
                "reconstructed_dimensions": spec["reconstructed_dimensions"],
                "render_telemetry": {
                    "mode": "SVML Code-Rendered Motion & Captions (Hypit Architecture)",
                    "model_cost_usd": 0.0,
                    "paid_broll_est_usd": 0.96,
                    "render_elapsed_sec": v_res["render_elapsed_sec"],
                    "frames": v_res["frames"],
                    "file_kb": v_res["file_kb"],
                    "structural_shot_alignment_pct": shot_match_pct,
                    "timing_drift_sec": round(abs(src["meta"]["duration_sec"] - v_res["duration_sec"]), 2),
                },
                "svml_source": svml_text,
                "copyright_boundary": "仅复用 SVML 节奏骨架与分段时序；产品主体、台词、视觉配色与画面元素 100% 替换为新主题",
            }
        )
        print(
            f"[OK] {spec['pair_id']} | src={src_shots} shots vs var={var_shots} shots "
            f"| elapsed={v_res['render_elapsed_sec']}s | cost=$0.00 | {v_res['file_kb']} KB"
        )

    with open(OUT_JSON, "w", encoding="utf-8") as f:
        json.dump(pairs, f, ensure_ascii=False, indent=2)
    print(f"\nSaved {len(pairs)} SVML showcase pairs -> {OUT_JSON}")


if __name__ == "__main__":
    main()
