"""
MOTIF 批量入库脚本（确定性测量，不调用任何模型）

做什么：
  1. 读取 data/assets/manifest.csv
  2. 对每条 status=pending 的素材跑 PySceneDetect 真实切镜
  3. 用 ffmpeg 抽 4 张关键帧
  4. 写出 data/assets/dna/<asset_id>.json（只含实测字段，推断字段留空）
  5. 把 manifest 里该条的 status 改为 needs_annotation

不做什么：
  - 不调用任何大模型 / 视频生成模型
  - 不猜测四段边界（narrative_segments 留空，等人工标注或后续分析）
  - 不修改视频文件，不上传任何东西

用法：
  py -3 pipeline/ingest_batch.py --manifest data/assets/manifest.csv
  py -3 pipeline/ingest_batch.py --manifest data/assets/manifest.csv --limit 5 --force
"""

from __future__ import annotations

import argparse
import csv
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_MANIFEST = ROOT / "data" / "assets" / "manifest.csv"
DNA_DIR = ROOT / "data" / "assets" / "dna"
KEYFRAME_DIR = ROOT / "data" / "assets" / "keyframes"

KEYFRAME_RATIOS = [0.08, 0.38, 0.72, 0.94]

REQUIRED_FIELDS = ["asset_id", "asset_nature", "source_url", "platform", "video_path"]
VALID_NATURES = {
    "real_collected",
    "licensed_asset",
    "stock_licensed",
    "synthetic_control_sample",
    "user_upload",
}


def log(msg: str) -> None:
    sys.stdout.write(msg + "\n")
    sys.stdout.flush()


def ffmpeg_exe() -> str:
    try:
        import imageio_ffmpeg

        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        return "ffmpeg"


def probe_video(path: Path):
    """用 scenedetect 打开视频，拿时长 / 帧率 / 分辨率。失败返回 None。"""
    from scenedetect import open_video

    vs = None
    try:
        vs = open_video(str(path))
        dur_obj = vs.duration
        duration = float(getattr(dur_obj, "seconds", dur_obj))
        fps = float(vs.frame_rate)
        size = getattr(vs, "frame_size", None) or (0, 0)
        width, height = int(size[0]), int(size[1])
        return {"duration_sec": round(duration, 2), "fps": round(fps, 3), "width": width, "height": height}
    except Exception as exc:  # noqa: BLE001
        log(f"    ! 无法解析视频 {path.name}: {exc}")
        return None
    finally:
        if vs is not None:
            try:
                vs.release()
            except Exception:  # noqa: BLE001
                pass


def detect_cuts(path: Path, threshold: float = 27.0):
    """真实切镜检测，返回每个镜头的起始秒（含 0.0）。"""
    from scenedetect import ContentDetector, detect

    scenes = detect(str(path), ContentDetector(threshold=threshold, min_scene_len=8))
    starts = []
    for scene in scenes:
        starts.append(round(scene[0].get_seconds(), 2))
    if not starts or starts[0] > 0.01:
        starts.insert(0, 0.0)
    return scenes, starts


def extract_keyframes(path: Path, out_dir: Path, duration: float, asset_id: str):
    out_dir.mkdir(parents=True, exist_ok=True)
    ffmpeg = ffmpeg_exe()
    files = []
    for idx, ratio in enumerate(KEYFRAME_RATIOS):
        ts = max(0.0, duration * ratio)
        out = out_dir / f"{asset_id}_kf{idx + 1}.jpg"
        cmd = [
            ffmpeg,
            "-y",
            "-ss",
            f"{ts:.2f}",
            "-i",
            str(path),
            "-frames:v",
            "1",
            "-q:v",
            "3",
            str(out),
        ]
        proc = subprocess.run(cmd, capture_output=True)
        if proc.returncode == 0 and out.exists():
            files.append(str(out.relative_to(ROOT)).replace("\\", "/"))
        else:
            log(f"    ! 抽帧失败 t={ts:.2f}s")
    return files


def validate_row(row: dict) -> list[str]:
    errors = []
    for field in REQUIRED_FIELDS:
        if not (row.get(field) or "").strip():
            errors.append(f"缺少必填字段 {field}")
    nature = (row.get("asset_nature") or "").strip()
    if nature and nature not in VALID_NATURES:
        errors.append(f"asset_nature 非法: {nature}")
    if (row.get("tier_label") or "").strip() == "user_judged" and not (row.get("tier_basis") or "").strip():
        errors.append("tier_label=user_judged 但未填写 tier_basis")
    if nature in {"licensed_asset", "stock_licensed"} and not (row.get("license_ref") or "").strip():
        errors.append("授权类素材缺少 license_ref")
    return errors


def process_row(row: dict, force: bool) -> str:
    asset_id = row["asset_id"].strip()
    out_path = DNA_DIR / f"{asset_id}.json"

    if out_path.exists() and not force:
        return "skip"

    vpath = Path(row["video_path"].strip())
    if not vpath.is_absolute():
        vpath = ROOT / vpath
    if not vpath.exists():
        log(f"    ! 视频不存在: {vpath}")
        return "missing"

    info = probe_video(vpath)
    if not info:
        return "error"

    scenes, starts = detect_cuts(vpath)
    shot_count = len(scenes) if scenes else max(1, len(starts))
    duration = info["duration_sec"]
    avg_shot = round(duration / shot_count, 2) if shot_count else None

    keyframes = extract_keyframes(vpath, KEYFRAME_DIR, duration, asset_id)

    dna = {
        "asset_id": asset_id,
        "meta": {
            "title": (row.get("notes") or asset_id).strip(),
            "platform": row.get("platform", "").strip(),
            "published_at": row.get("published_at", "").strip() or None,
            "duration_sec": duration,
            "resolution": f"{info['width']}x{info['height']}",
            "fps": info["fps"],
        },
        "provenance": {
            "asset_nature": row["asset_nature"].strip(),
            "source_url": row["source_url"].strip(),
            "collected_at": row.get("collected_at", "").strip() or None,
            "collector": row.get("collector", "").strip() or None,
            "creator_tier": row.get("creator_tier", "").strip() or "unknown",
            "license_ref": row.get("license_ref", "").strip() or None,
            "tier_label": row.get("tier_label", "").strip() or "none",
            "tier_basis": row.get("tier_basis", "").strip() or None,
            "pair_id": row.get("pair_id", "").strip() or None,
            "snapshot_path": row.get("snapshot_path", "").strip() or None,
            "can_infer_real_performance": False,
        },
        "observations": {
            "analysis_status": "measured",
            "shot_count": shot_count,
            "avg_shot_duration_sec": avg_shot,
            "detected_cuts_sec": starts,
            "cut_count": max(0, len(starts) - 1),
            "detector_engine": "PySceneDetect ContentDetector (threshold=27, min_scene_len=8)",
        },
        "keyframes": keyframes,
        "inferences": None,
        "narrative_segments": [],
        "annotation_status": "pending",
        "notes": "本文件只含确定性测量结果；推断字段与四段结构需人工标注或模型分析后写入。",
    }

    DNA_DIR.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(dna, ensure_ascii=False, indent=2), encoding="utf-8")
    log(
        f"    ok  {asset_id}: {duration}s · {shot_count} 镜 · 平均 {avg_shot}s/镜 · 关键帧 {len(keyframes)} 张"
    )
    return "ok"


def main() -> int:
    parser = argparse.ArgumentParser(description="MOTIF 真实素材批量入库")
    parser.add_argument("--manifest", type=str, default=str(DEFAULT_MANIFEST))
    parser.add_argument("--limit", type=int, default=0, help="最多处理几条，0 表示全部")
    parser.add_argument("--force", action="store_true", help="已存在 DNA 也重新计算")
    args = parser.parse_args()

    manifest = Path(args.manifest)
    if not manifest.exists():
        log(f"清单不存在: {manifest}")
        log("请先复制 data/assets/manifest.template.csv 为 manifest.csv 并填写")
        return 2

    with manifest.open("r", encoding="utf-8-sig", newline="") as fh:
        reader = csv.DictReader(fh)
        fieldnames = reader.fieldnames or []
        rows = list(reader)

    if not rows:
        log("清单为空")
        return 2

    stats = {"ok": 0, "skip": 0, "missing": 0, "error": 0, "invalid": 0}
    processed = 0

    for row in rows:
        if args.limit and processed >= args.limit:
            break
        asset_id = (row.get("asset_id") or "").strip()
        if not asset_id or asset_id.upper().startswith("EXAMPLE"):
            continue
        if (row.get("status") or "").strip() not in {"", "pending"} and not args.force:
            stats["skip"] += 1
            continue

        log(f"  - {asset_id}")
        problems = validate_row(row)
        if problems:
            for p in problems:
                log(f"    ! {p}")
            stats["invalid"] += 1
            continue

        outcome = process_row(row, args.force)
        stats[outcome] += 1
        if outcome == "ok":
            row["status"] = "needs_annotation"
            processed += 1

    with manifest.open("w", encoding="utf-8-sig", newline="") as fh:
        writer = csv.DictWriter(fh, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)

    log("")
    log(
        "完成：ok={ok} skip={skip} missing={missing} error={error} invalid={invalid}".format(**stats)
    )
    log(f"DNA 输出目录: {DNA_DIR.relative_to(ROOT)}")
    return 0 if stats["error"] == 0 and stats["missing"] == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
