import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import render_and_detect as rd


def main():
    seed = json.loads(rd.SEED_PATH.read_text(encoding="utf-8"))
    corpus = json.loads(rd.OUT_JSON.read_text(encoding="utf-8"))
    by_id = {c["video_id"]: idx for idx, c in enumerate(corpus)}

    for item in seed:
        if item["meta"]["performance_tier"] in ("medium", "low"):
            res = rd.render_video(item)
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
            corpus[by_id[item["video_id"]]] = item
            print(
                f"[RECALIB] {item['video_id']} ({item['meta']['performance_tier']:6s}) "
                f"shots={res['shot_count']} avg={res['avg_shot_duration_sec']}s"
            )

    rd.OUT_JSON.write_text(json.dumps(corpus, ensure_ascii=False, indent=2), encoding="utf-8")
    print("Updated corpus.json!")


if __name__ == "__main__":
    main()
