import json
import math
import os
import subprocess
import time
import urllib.request
import wave
from pathlib import Path

import imageio_ffmpeg
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT_MP4 = ROOT / "public" / "videos" / "flagship_24s.mp4"
OUT_POSTER = ROOT / "public" / "posters" / "flagship_24s.jpg"
TMP_VOICE = ROOT / "public" / "videos" / "flagship_voice.mp3"
TMP_BED = ROOT / "public" / "videos" / "flagship_bed.wav"
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()

W, H = 960, 540
FPS = 24
DURATION = 24.0

FONT_BOLD = "C:/Windows/Fonts/msyhbd.ttc"
FONT_REG = "C:/Windows/Fonts/msyh.ttc"
FONT_MONO = "C:/Windows/Fonts/consolab.ttf"


def lf(path, size):
    try:
        return ImageFont.truetype(path, size)
    except Exception:
        return ImageFont.load_default()


F_XS = lf(FONT_MONO, 13)
F_TAG = lf(FONT_BOLD, 14)
F_SUB = lf(FONT_REG, 19)
F_MD = lf(FONT_BOLD, 26)
F_LG = lf(FONT_BOLD, 42)
F_XL = lf(FONT_BOLD, 56)
F_GIANT = lf(FONT_BOLD, 74)


def try_elevenlabs_voiceover(out_mp3: Path) -> bool:
    api_key = os.environ.get("ELEVENLABS_API_KEY", "").strip()
    if not api_key:
        print("[TTS] No ELEVENLABS_API_KEY in env, skipping voiceover.")
        return False
    script = (
        "别让好想法，死在零散的文档和盲目试错里。"
        "四十页资料，三十秒拆解，零幻觉溯源。"
        "用 Orbit Note 组合你的叙事结构、视觉语言与剪辑节奏。"
        "三步生成可编辑分镜，让每一次创意表达都有迹可循。"
        "Orbit Note，由 MOTIF 创意基因引擎驱动。"
    )
    url = "https://api.elevenlabs.io/v1/text-to-speech/JBFqnCBsd6RMkjVDRZzb"
    payload = json.dumps(
        {
            "text": script,
            "model_id": "eleven_v4",
            "voice_settings": {"stability": 0.55, "similarity_boost": 0.78},
        }
    ).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=payload,
        headers={
            "xi-api-key": api_key,
            "Content-Type": "application/json",
            "Accept": "audio/mpeg",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=45) as resp:
            audio_bytes = resp.read()
        out_mp3.write_bytes(audio_bytes)
        print(f"[TTS] ElevenLabs eleven_v4 voiceover saved ({len(audio_bytes)//1024} KB)")
        return True
    except Exception as exc:
        print(f"[TTS] ElevenLabs unavailable ({exc}), falling back to synth bed.")
        return False


def make_ambient_bed(wav_path: Path):
    sr = 22050
    n = int(DURATION * sr)
    t = np.linspace(0, DURATION, n, endpoint=False)
    # Lush cinematic warm pad (D minor 9 -> Bb maj7 progression)
    sig = np.zeros(n, dtype=np.float32)
    chords = [
        (0, 6, [146.83, 220.0, 261.63, 329.63]),
        (6, 12, [116.54, 174.61, 220.0, 293.66]),
        (12, 18, [130.81, 196.0, 246.94, 329.63]),
        (18, 24, [146.83, 220.0, 293.66, 440.0]),
    ]
    for s0, s1, freqs in chords:
        i0, i1 = int(s0 * sr), int(s1 * sr)
        lt = t[i0:i1] - s0
        env = np.minimum(lt / 0.6, 1.0) * np.minimum((s1 - s0 - lt) / 0.6, 1.0)
        part = np.zeros(i1 - i0, dtype=np.float32)
        for f in freqs:
            part += np.sin(2 * np.pi * f * lt).astype(np.float32) * 0.03
        sig[i0:i1] += part * env.astype(np.float32)

    # Subtle rhythmic sub-pulse at 120 BPM
    pulse = (0.5 + 0.5 * np.sin(2 * np.pi * 2.0 * t)) ** 6
    sig *= 0.8 + 0.2 * pulse

    # Soft whoosh cues at key chapter transitions
    for ct in [4.0, 6.0, 8.0, 10.0, 19.0]:
        idx = int(ct * sr)
        ln = int(0.14 * sr)
        if idx + ln < n:
            lt = np.linspace(0, 0.14, ln, endpoint=False)
            env = np.exp(-lt * 24.0)
            sig[idx : idx + ln] += (np.sin(2 * np.pi * (680 - 380 * lt / 0.14) * lt) * env * 0.11).astype(np.float32)

    pcm = np.clip(sig * 32767, -32768, 32767).astype(np.int16)
    with wave.open(str(wav_path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())


# Precompute normalized mesh coordinates for smooth real-time volumetric radial halo
YY, XX = np.mgrid[0:H, 0:W].astype(np.float32)
NX = (XX - W / 2.0) / (W / 2.0)
NY = (YY - H / 2.0) / (H / 2.0)


def make_halo_bg(cx, cy, r_scale, c1, c2, base=(9, 9, 12)):
    dx = NX - cx
    dy = (NY - cy) * (H / W) * 1.15
    dist = np.sqrt(dx * dx + dy * dy) / max(0.15, r_scale)
    ring = np.exp(-((dist - 0.52) ** 2) / 0.065) * 0.85
    core = np.exp(-(dist * dist) / 0.35) * 0.38
    img = np.zeros((H, W, 3), dtype=np.float32)
    for k in range(3):
        img[:, :, k] = base[k] + ring * c1[k] + core * c2[k]
    return np.clip(img, 0, 255).astype(np.uint8)


def ease_out(x: float) -> float:
    x = max(0.0, min(1.0, x))
    return 1.0 - (1.0 - x) ** 3


def center_text(draw, text, y, font, fill):
    bbox = draw.textbbox((0, 0), text, font=font)
    tw = bbox[2] - bbox[0]
    draw.text(((W - tw) // 2, y), text, font=font, fill=fill)


def render_frame(t: float) -> np.ndarray:
    # Chapter 1 (0-4s): Product Reveal Halo (Reference B Visual + Reference A Hook)
    if t < 4.0:
        e = ease_out(t / 0.75)
        r_scale = 0.78 + 0.14 * math.sin(t * 0.9)
        bg = make_halo_bg(0.0, 0.02, r_scale, (215, 165, 105), (120, 88, 175))
        im = Image.fromarray(bg)
        draw = ImageDraw.Draw(im)
        center_text(draw, "REFERENCE A · NARRATIVE   ×   REFERENCE B · HALO VISUAL", 168, F_XS, (186, 178, 165))
        center_text(draw, "别让好想法，死在零散文档里。", int(218 + (1 - e) * 18), F_LG, (248, 246, 240))
        center_text(draw, "The creative engine that turns references into original launches.", int(288 + (1 - e) * 12), F_SUB, (172, 170, 178))
        # Subtle glass search pill motif
        draw.rounded_rectangle([(W // 2 - 170, 342), (W // 2 + 170, 378)], radius=18, fill=(22, 22, 27), outline=(120, 114, 104), width=1)
        center_text(draw, "OrbitNote  ·  24s Product Launch Film", 352, F_XS, (235, 224, 204))

    # Chapter 2 (4-10s): Kinetic Typography Fast Cuts (Reference C 2.0s Pacing)
    elif t < 10.0:
        sub_idx = int((t - 4.0) // 2.0)
        lt = (t - 4.0) % 2.0
        e = ease_out(lt / 0.25)
        slides = [
            ((11, 11, 13), (245, 244, 240), (235, 224, 204), "01 / PAIN CONTEXT", "40 页零散资料", "翻找两小时，依旧无从下笔"),
            ((242, 239, 232), (16, 16, 18), (160, 62, 42), "02 / SPEED CONTRAST", "30 秒结构拆解", "自动提取叙事钩子、节奏与核心论点"),
            ((13, 14, 18), (245, 244, 240), (52, 211, 153), "03 / ZERO HALLUCINATION", "100% 证据溯源", "每条结论绑定精准时间戳 · 可编辑可复核"),
        ]
        bg_c, fg_c, ac_c, k_tag, k_big, k_sub = slides[min(2, sub_idx)]
        im = Image.new("RGB", (W, H), bg_c)
        draw = ImageDraw.Draw(im)
        # Architectural grid hairlines
        g_col = (28, 28, 34) if bg_c[0] < 50 else (222, 218, 208)
        for gx in range(80, W, 160):
            draw.line([(gx, 0), (gx, H)], fill=g_col, width=1)
        center_text(draw, k_tag, 148, F_XS, ac_c)
        center_text(draw, k_big, int(196 + (1 - e) * 24), F_GIANT, fg_c)
        bar_w = int(320 * ease_out(lt / 0.6))
        draw.rectangle([(W // 2 - bar_w // 2, 304), (W // 2 + bar_w // 2, 307)], fill=ac_c)
        center_text(draw, k_sub, 332, F_MD, (165, 165, 172) if bg_c[0] < 50 else (92, 90, 84))

    # Chapter 3 (10-19s): Floating Dark-Glass Software Motion UI Demo
    elif t < 19.0:
        lt = t - 10.0
        step_idx = min(2, int(lt // 3.0))
        bg = make_halo_bg(0.18 - 0.04 * lt, -0.1, 1.05, (64, 155, 130), (190, 158, 108))
        im = Image.fromarray(bg)
        draw = ImageDraw.Draw(im)

        # Floating Glass macOS/Linear Application Window
        draw.rounded_rectangle([(84, 58), (W - 84, H - 72)], radius=18, fill=(17, 18, 23), outline=(66, 68, 78), width=1)
        draw.line([(84, 98), (W - 84, 98)], fill=(42, 44, 52), width=1)
        for i, dc in enumerate([(239, 68, 68), (245, 158, 11), (16, 185, 129)]):
            draw.ellipse([(106 + i * 18, 73), (115 + i * 18, 82)], fill=dc)
        draw.text((176, 72), "ORBIT NOTE  /  CREATIVE DNA STUDIO", font=F_XS, fill=(160, 162, 172))

        steps = [
            ("01 导入参考与素材", "自动检测 11 个切镜点 · 拆分 4 段叙事"),
            ("02 组合 A×B×C 创意基因", "痛点对比 × 暗调光晕 × 2.2s 紧凑节奏"),
            ("03 实时分镜与成片导出", "合规门禁 PASS · SVML 零误差对齐"),
        ]
        for idx, (st_t, st_d) in enumerate(steps):
            sy = 126 + idx * 96
            active = idx == step_idx
            fill_c = (28, 30, 38) if active else (21, 22, 28)
            out_c = (235, 224, 204) if active else (46, 48, 56)
            draw.rounded_rectangle([(116, sy), (528, sy + 78)], radius=12, fill=fill_c, outline=out_c, width=2 if active else 1)
            draw.text((138, sy + 14), st_t, font=F_MD if active else F_SUB, fill=(248, 246, 240) if active else (142, 144, 154))
            draw.text((138, sy + 48), st_d, font=F_XS, fill=(235, 224, 204) if active else (104, 106, 116))

        # Right Live Metric & Diff Preview Card inside Window
        draw.rounded_rectangle([(552, 126), (W - 116, 404)], radius=12, fill=(13, 14, 18), outline=(52, 54, 64), width=1)
        draw.text((574, 146), "LIVE OUTPUT TELEMETRY", font=F_XS, fill=(140, 142, 152))
        prog = min(1.0, lt / 8.5)
        draw.text((574, 186), f"{int(prog * 100)}%", font=F_XL, fill=(235, 224, 204))
        draw.text((574, 256), "构思耗时下降 78%", font=F_SUB, fill=(52, 211, 153))
        draw.text((574, 288), "结构对齐率 100%", font=F_SUB, fill=(245, 244, 240))
        draw.rounded_rectangle([(574, 344), (W - 140, 354)], radius=5, fill=(34, 36, 44))
        draw.rounded_rectangle([(574, 344), (574 + int((W - 140 - 574) * prog), 354)], radius=5, fill=(235, 224, 204))

    # Chapter 4 (19-24s): Minimal Luxury Brand Outro
    else:
        lt = t - 19.0
        e = ease_out(lt / 0.9)
        bg = make_halo_bg(0.0, 0.0, 0.72 + 0.12 * e, (235, 220, 190), (80, 120, 110))
        im = Image.fromarray(bg)
        draw = ImageDraw.Draw(im)
        center_text(draw, "ORBIT NOTE", int(192 + (1 - e) * 16), F_XL, (248, 246, 240))
        center_text(draw, "从灵感，到下一部作品。", int(272 + (1 - e) * 10), F_MD, (235, 224, 204))
        center_text(draw, "RECONSTRUCTED BY MOTIF  ·  POWERED BY HYPIT SVML", 342, F_XS, (148, 146, 154))

    # Ultra-clean top 2px progress bar + timecode
    draw = ImageDraw.Draw(im)
    draw.rectangle([(32, 20), (W - 32, 22)], fill=(70, 70, 76))
    draw.rectangle([(32, 20), (32 + int((W - 64) * (t / DURATION)), 22)], fill=(235, 224, 204))
    tc = f"{int(t//60):02d}:{t%60:05.2f} / 00:24.00"
    draw.text((W - 186, 30), tc, font=F_XS, fill=(168, 168, 174))

    return np.array(im)


def main():
    t0 = time.time()
    OUT_MP4.parent.mkdir(parents=True, exist_ok=True)
    OUT_POSTER.parent.mkdir(parents=True, exist_ok=True)

    has_voice = try_elevenlabs_voiceover(TMP_VOICE)
    make_ambient_bed(TMP_BED)

    cmd = [
        FFMPEG,
        "-y",
        "-f", "rawvideo",
        "-vcodec", "rawvideo",
        "-pix_fmt", "rgb24",
        "-s", f"{W}x{H}",
        "-r", str(FPS),
        "-i", "-",
        "-i", str(TMP_BED),
    ]
    if has_voice and TMP_VOICE.exists():
        cmd += [
            "-i", str(TMP_VOICE),
            "-filter_complex", "[1:a]volume=0.55[bed];[2:a]volume=1.15,apad[vo];[bed][vo]amix=inputs=2:duration=first:dropout_transition=2[aout]",
            "-map", "0:v",
            "-map", "[aout]",
        ]
    else:
        cmd += ["-map", "0:v", "-map", "1:a"]

    cmd += [
        "-c:v", "libx264",
        "-preset", "veryfast",
        "-crf", "22",
        "-pix_fmt", "yuv420p",
        "-c:a", "aac",
        "-b:a", "128k",
        "-movflags", "+faststart",
        "-shortest",
        str(OUT_MP4),
    ]

    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    total_frames = int(DURATION * FPS)
    for fi in range(total_frames):
        gt = fi / FPS
        frame = render_frame(gt)
        if fi == 36:
            Image.fromarray(frame).save(OUT_POSTER, quality=92)
        proc.stdin.write(frame.tobytes())

    proc.stdin.close()
    proc.wait()

    for tmp in (TMP_VOICE, TMP_BED):
        if tmp.exists():
            tmp.unlink()

    print(
        f"[OK] Flagship 24s launch film rendered in {time.time() - t0:.1f}s "
        f"| voiceover={has_voice} | size={OUT_MP4.stat().st_size // 1024} KB -> {OUT_MP4}"
    )


if __name__ == "__main__":
    main()
