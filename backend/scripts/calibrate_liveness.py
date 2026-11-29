"""Print EAR, yaw, FPS, and CPU latency distributions from sample MP4 clips."""
from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

import numpy as np

PROJECT_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PROJECT_ROOT))


def main() -> None:
    parser = argparse.ArgumentParser(description="Calibrate liveness thresholds from sample MP4 clips.")
    parser.add_argument("target", help="Path to an MP4 file or directory containing MP4 files.")
    args = parser.parse_args()

    from app.core.config import settings
    from app.services.detector import load_detector
    from app.services.landmarks import landmarks_consistent_with_boxes, load_landmark_extractor
    from app.services.liveness import compute_ear, detect_blinks, estimate_yaw_deg
    from app.services.video import VideoValidationError, decode_video

    target = Path(args.target)
    clips = [target] if target.is_file() else sorted(target.glob("*.mp4"))
    if not clips:
        print(f"No .mp4 files found in {target}")
        sys.exit(1)

    yolo_path = PROJECT_ROOT / "models" / settings.YOLO_FILENAME
    lm_path = PROJECT_ROOT / "models" / settings.LANDMARKER_FILENAME
    detector = load_detector(yolo_path, conf=settings.YOLO_CONF, imgsz=settings.YOLO_IMGSZ)
    extractor = load_landmark_extractor(lm_path)

    try:
        for clip in clips:
            t0 = time.perf_counter()
            try:
                decoded = decode_video(
                    clip,
                    max_duration_s=settings.LIVENESS_WINDOW_SECONDS + settings.WINDOW_TOLERANCE_SECONDS,
                    max_side=settings.FRAME_MAX_SIDE,
                )
            except VideoValidationError as exc:
                print(f"[{clip.name}] INVALID: {exc.detail}")
                continue

            stride = max(1, int(settings.YOLO_STRIDE))
            sampled = list(range(0, len(decoded.frames), stride))
            t_y0 = time.perf_counter()
            boxes_by_idx = {i: detector.detect(decoded.frames[i].rgb) for i in sampled}
            yolo_ms = int((time.perf_counter() - t_y0) * 1000)

            t_l0 = time.perf_counter()
            ears: list[float] = []
            yaws: list[float] = []
            ear_series: list[tuple[float, float | None]] = []
            for idx, frame in enumerate(decoded.frames):
                nearest = min(sampled, key=lambda s_idx: abs(s_idx - idx))
                boxes = boxes_by_idx.get(nearest, [])
                lm = extractor.extract(frame.rgb) if boxes else None
                box = landmarks_consistent_with_boxes(lm, boxes)
                if lm is not None and box is not None:
                    ear = compute_ear(lm.points_px)
                    yaw = estimate_yaw_deg(
                        lm.points_px, lm.width, lm.height, yaw_sign=settings.YAW_SIGN
                    )
                    if ear is not None:
                        ears.append(ear)
                    if yaw is not None:
                        yaws.append(yaw)
                    ear_series.append((frame.timestamp_s, ear))
                else:
                    ear_series.append((frame.timestamp_s, None))
            lm_ms = int((time.perf_counter() - t_l0) * 1000)
            total_ms = int((time.perf_counter() - t0) * 1000)
            blinks = detect_blinks(
                ear_series,
                threshold=settings.EAR_THRESHOLD,
                min_frames=settings.EAR_MIN_FRAMES,
                max_frames=settings.EAR_MAX_FRAMES,
            )

            print(
                f"[{clip.name}] {decoded.width}x{decoded.height} @ {decoded.fps:.1f}fps "
                f"frames={len(decoded.frames)} valid={len(ears)} "
                f"yolo={yolo_ms}ms lm={lm_ms}ms total={total_ms}ms "
                f"eff_fps={len(decoded.frames) / max(1e-6, total_ms / 1000):.1f}"
            )
            if ears:
                print(
                    f"  EAR: min={min(ears):.3f} p10={np.percentile(ears, 10):.3f} "
                    f"median={np.median(ears):.3f} max={max(ears):.3f} blinks={len(blinks)}"
                )
            if yaws:
                print(
                    f"  YAW(sign={settings.YAW_SIGN}): min={min(yaws):.1f} "
                    f"median={np.median(yaws):.1f} max={max(yaws):.1f}"
                )
    finally:
        extractor.close()


if __name__ == "__main__":
    main()

