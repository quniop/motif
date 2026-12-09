import json
import math
import subprocess
import time
import wave
from pathlib import Path

import imageio_ffmpeg
import numpy as np
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont, ImageOps
from scenedetect import ContentDetector, detect

ROOT = Path(__file__).resolve().parent.parent
SEED_PATH = ROOT / "pipeline" / "corpus_seed.json"
ART_DIR = ROOT / "pipeline" / "art"
VIDEOS_DIR = ROOT / "public" / "videos"
POSTERS_DIR = ROOT / "public" / "posters"
KEYFRAMES_DIR = ROOT / "public" / "keyframes"
OUT_JSON = ROOT / "src" / "data" / "corpus.json"

FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
W, H = 432, 768
FPS = 20

FONT_BOLD = "C:/Windows/Fonts/msyhbd.ttc"
FONT_REG = "C:/Windows/Fonts/msyh.ttc"
FONT_MONO = "C:/Windows/Fonts/consolab.ttf"


def load_font(path: str, size: int):
    try:
        return ImageFont.truetype(path, size)
    except Exception:
        return ImageFont.load_default()


F_XS = load_font(FONT_BOLD, 13)
F_TC = load_font(FONT_MONO, 13)
F_SUB = load_font(FONT_REG, 17)
F_CAP = load_font(FONT_BOLD, 18)
F_TITLE = load_font(FONT_BOLD, 28)
F_BIG = load_font(FONT_BOLD, 34)


def wrap_text(draw: ImageDraw.ImageDraw, text: str, font, max_w: int):
    lines = []
    cur = ""
    for ch in text:
        test = cur + ch
        bbox = draw.textbbox((0, 0), test, font=font)
        if bbox[2] - bbox[0] > max_w and cur:
            lines.append(cur)
            cur = ch
        else:
            cur = test
    if cur:
        lines.append(cur)
    return lines


def make_audio_wav(wav_path: Path, duration: float, cut_times: list[float], tier: str):
    sr = 22050
    n = int(duration * sr)
    t = np.linspace(0, duration, n, endpoint=False)
    if tier == "high":
        freqs = [220.0, 277.18, 329.63]
        vol = 0.05
    elif tier == "medium":
        freqs = [196.0, 246.94]
        vol = 0.035
    else:
        freqs = [146.83]
        vol = 0.02

    sig = np.zeros(n, dtype=np.float32)
    for f in freqs:
        sig += np.sin(2 * np.pi * f * t).astype(np.float32) * (vol / len(freqs))

    if tier == "high":
        beat = (0.5 + 0.5 * np.sin(2 * np.pi * 2.0 * t)) ** 4
        sig *= 0.78 + 0.22 * beat

    for ct in cut_times:
        idx = int(ct * sr)
        length = int(0.08 * sr)
        if 0 <= idx < n - length:
            local_t = np.linspace(0, 0.08, length, endpoint=False)
            env = np.exp(-local_t * 38.0)
            chirp = np.sin(2 * np.pi * (820 - 380 * local_t / 0.08) * local_t) * env * 0.12
            sig[idx : idx + length] += chirp.astype(np.float32)

    fade = int(0.25 * sr)
    if fade < n // 2:
        sig[:fade] *= np.linspace(0, 1, fade, dtype=np.float32)
        sig[-fade:] *= np.linspace(1, 0, fade, dtype=np.float32)

    pcm = np.clip(sig * 32767, -32768, 32767).astype(np.int16)
    with wave.open(str(wav_path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())


# Pre-build soft top/bottom cinema gradient masks (once)
def _build_vignette_mask():
    y = np.linspace(0, 1, H, dtype=np.float32)[:, None]
    top = np.clip((0.18 - y) / 0.18, 0.0, 1.0) ** 1.6 * 0.52
    bot = np.clip((y - 0.52) / 0.48, 0.0, 1.0) ** 1.5 * 0.78
    alpha = np.clip(top + bot, 0.0, 0.85)
    return np.repeat(alpha[:, :, None], W, axis=1)


VIGNETTE_ALPHA = _build_vignette_mask()

_ART_CACHE: dict[str, Image.Image] = {}
_ALL_ART_FILES: list[Path] = []


def load_art_pool():
    global _ALL_ART_FILES
    if not _ALL_ART_FILES:
        _ALL_ART_FILES = sorted(
            [p for p in ART_DIR.glob("*") if p.suffix.lower() in (".jpg", ".jpeg", ".png")]
        )
    return _ALL_ART_FILES


def get_base_photo(key: str) -> Image.Image:
    if key in _ART_CACHE:
        return _ART_CACHE[key]
    p = ART_DIR / f"{key}.jpg"
    if not p.exists():
        p = ART_DIR / f"{key}.png"
    if not p.exists():
        pool = load_art_pool()
        p = pool[0] if pool else None
    if p is not None and p.exists():
        im = Image.open(p).convert("RGB")
        # Oversize slightly for smooth Ken Burns zoom without resampling artifacts
        im = ImageOps.fit(im, (int(W * 1.18), int(H * 1.18)), method=Image.Resampling.LANCZOS)
    else:
        im = Image.new("RGB", (int(W * 1.18), int(H * 1.18)), (22, 22, 24))
    _ART_CACHE[key] = im
    return im


def grade_photo(im: Image.Image, shot_idx: int, tier: str) -> Image.Image:
    """Apply subtle, authentic film grades so every shot cut is visually cohesive yet distinct for PySceneDetect."""
    if tier == "low":
        # Low-tier control samples: deliberately desaturated flat architectural monochrome
        grades = [
            (0.18, 0.88, 0.88),
            (0.35, 1.05, 0.72),
            (0.12, 0.92, 0.96),
            (0.28, 0.85, 0.76),
        ]
        sat, con, bri = grades[shot_idx % len(grades)]
        im = ImageEnhance.Color(im).enhance(sat)
        im = ImageEnhance.Contrast(im).enhance(con)
        im = ImageEnhance.Brightness(im).enhance(bri)
        return im

    if tier == "medium":
        grades = [
            (0.75, 0.98, 0.95),
            (0.55, 1.06, 0.82),
            (0.85, 0.96, 1.02),
            (0.45, 1.08, 0.85),
        ]
        sat, con, bri = grades[shot_idx % len(grades)]
        im = ImageEnhance.Color(im).enhance(sat)
        im = ImageEnhance.Contrast(im).enhance(con)
        im = ImageEnhance.Brightness(im).enhance(bri)
        return im

    # High-tier: crisp editorial cinema pacing (alternates warm cinema / crisp light / dramatic B&W / deep film)
    mode = shot_idx % 5
    if mode == 0:
        im = ImageEnhance.Contrast(im).enhance(1.12)
        im = ImageEnhance.Color(im).enhance(1.06)
        im = ImageEnhance.Brightness(im).enhance(0.92)
    elif mode == 1:
        # Clean bright editorial cut (high luminance shift -> super clean PySceneDetect cut!)
        im = ImageEnhance.Color(im).enhance(0.65)
        im = ImageEnhance.Brightness(im).enhance(1.18)
        im = ImageEnhance.Contrast(im).enhance(0.94)
    elif mode == 2:
        # Moody A24 monochrome cinema cut
        im = ImageEnhance.Color(im).enhance(0.08)
        im = ImageEnhance.Contrast(im).enhance(1.24)
        im = ImageEnhance.Brightness(im).enhance(0.82)
    elif mode == 3:
        # Warm golden hour studio cut
        im = ImageEnhance.Color(im).enhance(1.18)
        im = ImageEnhance.Contrast(im).enhance(1.08)
        im = ImageEnhance.Brightness(im).enhance(0.96)
    else:
        # Cool dusk editorial cut
        im = ImageEnhance.Color(im).enhance(0.82)
        im = ImageEnhance.Contrast(im).enhance(1.15)
        im = ImageEnhance.Brightness(im).enhance(0.84)
    return im


def get_shot_photo(base_key: str, shot_idx: int, tier: str) -> Image.Image:
    """Pick the primary art for shot 0, then cycle visually cohesive companion stills across cuts."""
    pool = load_art_pool()
    if shot_idx == 0 or not pool:
        key = base_key
    else:
        # Deterministic companion still selection so cuts genuinely change scene like real B-roll!
        seed_offset = sum(ord(c) for c in base_key)
        chosen = pool[(seed_offset + shot_idx * 3) % len(pool)]
        key = chosen.stem
    im = get_base_photo(key)
    return grade_photo(im, shot_idx, tier)


def render_poster_still(item) -> Image.Image:
    """Ultra-clean Cosmos/FilmGrab cinema still poster (zero boxes, zero clutter)."""
    vid_id = item.get("video_id", "motif_001")
    tier = item["meta"]["performance_tier"]
    base = get_shot_photo(vid_id, 0, tier)
    bw, bh = base.size
    left = (bw - W) // 2
    top = (bh - H) // 2
    crop = base.crop((left, top, left + W, top + H))

    # Very subtle bottom cinema gradient only
    arr = np.array(crop, dtype=np.float32)
    y = np.linspace(0, 1, H, dtype=np.float32)[:, None, None]
    grad = np.clip((y - 0.62) / 0.38, 0.0, 1.0) ** 1.6 * 0.55
    arr = arr * (1.0 - grad)
    return Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))


def draw_frame(
    item,
    shot_idx,
    shot,
    seg,
    global_t,
    total_dur,
    local_t,
    shot_dur,
    art_key_override: str | None = None,
    cached_shot_img: Image.Image | None = None,
):
    tier = item["meta"]["performance_tier"]
    base_key = art_key_override or item.get("video_id", "motif_001")
    src_im = cached_shot_img if cached_shot_img is not None else get_shot_photo(base_key, shot_idx, tier)

    # Smooth Ken Burns subtle zoom & pan
    ratio = min(1.0, max(0.0, local_t / max(shot_dur, 0.1)))
    zoom = 1.0 + (0.09 if tier == "high" else 0.04 if tier == "medium" else 0.01) * ratio
    bw, bh = src_im.size
    cw = int(W / zoom * (bw / (W * 1.18)) * 1.12)
    ch = int(H / zoom * (bh / (H * 1.18)) * 1.12)
    cw = min(bw, max(W, cw))
    ch = min(bh, max(H, ch))

    pan_dir = 1 if shot_idx % 2 == 0 else -1
    max_dx = max(0, (bw - cw) // 2)
    dx = int(max_dx * 0.5 * ratio * pan_dir)
    left = max(0, min(bw - cw, (bw - cw) // 2 + dx))
    top = max(0, min(bh - ch, (bh - ch) // 2))

    frame_im = src_im.crop((left, top, left + cw, top + ch)).resize((W, H), Image.Resampling.BILINEAR)

    # Blend soft cinema vignette for effortless subtitle legibility (no heavy solid boxes!)
    arr = np.array(frame_im, dtype=np.float32)
    arr = arr * (1.0 - VIGNETTE_ALPHA)
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))
    draw = ImageDraw.Draw(img)

    # Hairline 2px top progress rail
    progress = min(1.0, global_t / max(total_dur, 0.1))
    draw.rectangle([(24, 22), (W - 24, 24)], fill=(255, 255, 255, 60) if False else (95, 95, 98))
    draw.rectangle([(24, 22), (24 + int((W - 48) * progress), 24)], fill=(250, 250, 248))

    # Minimal Criterion-style top chrome (no pills, pure crisp text)
    stage_lbl = f"{seg['stage'].upper()} · {seg['label_zh']}"
    draw.text((24, 34), stage_lbl, font=F_XS, fill=(242, 242, 238))
    tc = f"{int(global_t//60):02d}:{global_t%60:05.2f}"
    draw.text((W - 92, 34), tc, font=F_TC, fill=(205, 205, 200))

    # Editorial lower-third headline + minimal subtitle (zero chunky boxes)
    headline = shot.get("headline", "")
    sub = shot.get("sub", "")
    badge = shot.get("badge", "")

    ease = min(1.0, local_t / 0.2)
    ease = 1 - (1 - ease) ** 3
    y_slide = int((1 - ease) * 10) if tier != "low" else 0

    # Place refined editorial title in lower-middle third
    h_lines = wrap_text(draw, headline, F_TITLE if tier == "high" else F_CAP, W - 56)
    base_y = H - 235 + y_slide

    if badge and tier != "low":
        draw.text((28, base_y - 24), badge, font=F_XS, fill=(215, 215, 210))

    cy = base_y
    for ln in h_lines[:2]:
        # Soft drop shadow for effortless legibility on any photo
        draw.text((29, cy + 2), ln, font=F_TITLE if tier == "high" else F_CAP, fill=(0, 0, 0))
        draw.text((28, cy), ln, font=F_TITLE if tier == "high" else F_CAP, fill=(255, 255, 255))
        cy += 36 if tier == "high" else 26

    if sub:
        sub_lines = wrap_text(draw, sub, F_SUB, W - 56)
        draw.text((29, cy + 6), sub_lines[0], font=F_SUB, fill=(0, 0, 0))
        draw.text((28, cy + 5), sub_lines[0], font=F_SUB, fill=(218, 218, 214))

    # Bottom clean Criterion-style voiceover caption
    transcript = seg["transcript"]
    cap_lines = wrap_text(draw, transcript, F_SUB, W - 56)
    cap_y = H - 86
    for li, cl in enumerate(cap_lines[:2]):
        bbox = draw.textbbox((0, 0), cl, font=F_SUB)
        tw = bbox[2] - bbox[0]
        tx = (W - tw) // 2
        draw.text((tx + 1, cap_y + li * 25 + 1), cl, font=F_SUB, fill=(0, 0, 0))
        draw.text((tx, cap_y + li * 25), cl, font=F_SUB, fill=(246, 246, 242))

    return np.array(img)


def render_video(item):
    vid_id = item["video_id"]
    tier = item["meta"]["performance_tier"]
    out_mp4 = VIDEOS_DIR / f"{vid_id}.mp4"
    poster_jpg = POSTERS_DIR / f"{vid_id}.jpg"
    tmp_wav = VIDEOS_DIR / f"{vid_id}.tmp.wav"

    # Save ultra-clean pure photography poster for DISCOVER gallery
    poster_im = render_poster_still(item)
    poster_im.save(poster_jpg, quality=90)

    timeline = []
    cur_t = 0.0
    cut_times = []
    for seg in item["narrative_segments"]:
        for sh in seg["shots"]:
            dur = float(sh["dur"])
            timeline.append((cur_t, cur_t + dur, seg, sh))
            if cur_t > 0:
                cut_times.append(cur_t)
            cur_t += dur
    total_dur = round(cur_t, 2)
    total_frames = int(round(total_dur * FPS))

    # Pre-cache graded shot photo per shot_idx for super fast rendering
    shot_imgs = [get_shot_photo(vid_id, i, tier) for i in range(len(timeline))]

    make_audio_wav(tmp_wav, total_dur, cut_times, tier)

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
            item,
            s_idx,
            sh,
            seg,
            gt,
            total_dur,
            gt - st,
            en - st,
            cached_shot_img=shot_imgs[s_idx],
        )
        proc.stdin.write(frame.tobytes())

    proc.stdin.close()
    proc.wait()
    if tmp_wav.exists():
        tmp_wav.unlink()

    # Run REAL PySceneDetect ContentDetector on the rendered MP4!
    det_thresh = 16.0 if tier == "high" else 11.0
    scenes = detect(str(out_mp4), ContentDetector(threshold=det_thresh, min_scene_len=12))
    detected_cuts = [round(s[0].seconds, 2) for s in scenes]
    shot_count = max(1, len(scenes))
    avg_shot = round(total_dur / shot_count, 2)

    # Extract 4 FilmGrab Contact-Sheet keyframes (16:10 crisp cinema stills!)
    stage_keyframes = []
    for seg in item["narrative_segments"]:
        mid_t = (seg["start_sec"] + seg["end_sec"]) / 2.0
        s_idx = 0
        for idx, (st, en, sg, sh) in enumerate(timeline):
            if st <= mid_t < en or idx == len(timeline) - 1:
                s_idx = idx
                break
        kf_photo = ImageOps.fit(shot_imgs[s_idx], (320, 200), method=Image.Resampling.LANCZOS)
        kf_path = KEYFRAMES_DIR / f"{vid_id}_{seg['stage'].lower()}.jpg"
        kf_photo.save(kf_path, quality=86)
        stage_keyframes.append(f"/keyframes/{vid_id}_{seg['stage'].lower()}.jpg")

    return {
        "total_dur": total_dur,
        "shot_count": shot_count,
        "avg_shot_duration_sec": avg_shot,
        "detected_cuts_sec": detected_cuts,
        "video_url": f"/videos/{vid_id}.mp4",
        "poster_url": f"/posters/{vid_id}.jpg",
        "stage_keyframes": stage_keyframes,
        "file_kb": round(out_mp4.stat().st_size / 1024, 1),
    }


def main():
    VIDEOS_DIR.mkdir(parents=True, exist_ok=True)
    POSTERS_DIR.mkdir(parents=True, exist_ok=True)
    KEYFRAMES_DIR.mkdir(parents=True, exist_ok=True)
    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)

    with open(SEED_PATH, "r", encoding="utf-8") as f:
        seed = json.load(f)

    t0 = time.time()
    corpus = []
    for item in seed:
        res = render_video(item)
        item["meta"]["duration_sec"] = res["total_dur"]
        item["media"] = {
            "video_url": res["video_url"],
            "poster_url": res["poster_url"],
            "file_kb": res["file_kb"],
        }
        item["observations"]["shot_count"] = res["shot_count"]
        item["observations"]["avg_shot_duration_sec"] = res["avg_shot_duration_sec"]
        item["observations"]["detected_cuts_sec"] = res["detected_cuts_sec"]
        item["observations"]["detector_engine"] = "PySceneDetect 0.7.4 (ContentDetector)"

        for idx, seg in enumerate(item["narrative_segments"]):
            seg["keyframe_url"] = res["stage_keyframes"][idx]
            seg.pop("shots", None)

        corpus.append(item)
        print(
            f"[OK] {item['video_id']} ({item['meta']['performance_tier']:6s}) "
            f"| dur={res['total_dur']}s | PySceneDetect shots={res['shot_count']} "
            f"(avg {res['avg_shot_duration_sec']}s) | {res['file_kb']} KB"
        )

    with open(OUT_JSON, "w", encoding="utf-8") as f:
        json.dump(corpus, f, ensure_ascii=False, indent=2)

    print(f"\nDone! Generated {len(corpus)} cinema MP4s + ran PySceneDetect in {time.time() - t0:.1f}s -> {OUT_JSON}")


if __name__ == "__main__":
    main()
