"""
MOTIF Real Video Ingest CLI
Usage:
  python pipeline/ingest_real_video.py path/to/video.mp4 --title "标题" --tier high
Runs PySceneDetect + FFmpeg keyframe extraction and outputs a Creative DNA JSON skeleton.
"""
import argparse
import json
from pathlib import Path
from scenedetect import ContentDetector, detect


def main():
    parser = argparse.ArgumentParser(description="Analyze a local MP4 with PySceneDetect for MOTIF.")
    parser.add_argument("video", type=str, help="Path to local MP4 file")
    parser.add_argument("--title", type=str, default="未命名参考视频")
    parser.add_argument("--tier", choices=["high", "medium", "low"], default="high")
    parser.add_argument("--threshold", type=float, default=22.0)
    args = parser.parse_args()

    vp = Path(args.video)
    if not vp.exists():
        raise SystemExit(f"Video not found: {vp}")

    scenes = detect(str(vp), ContentDetector(threshold=args.threshold))
    cuts = [round(s[0].seconds, 2) for s in scenes]
    total_dur = round(scenes[-1][1].seconds, 2) if scenes else 0.0
    shot_count = max(1, len(scenes))
    avg_dur = round(total_dur / shot_count, 2) if total_dur else 0.0

    skeleton = {
        "video_id": f"custom_{vp.stem}",
        "meta": {
            "title": args.title,
            "vertical": "AI与效率软件",
            "source_platform": "local_import",
            "source_url": str(vp.name),
            "performance_tier": args.tier,
            "duration_sec": total_dur,
        },
        "observations": {
            "shot_count": shot_count,
            "avg_shot_duration_sec": avg_dur,
            "detected_cuts_sec": cuts,
            "detector_engine": "PySceneDetect 0.7.4 (ContentDetector)",
        },
    }
    print(json.dumps(skeleton, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
