#!/usr/bin/env python3
"""Process new Roy animations (locked to Roy's exact 127x76 cell, [63,73] anchor, & palette) + Squirrel + Badger."""
import json
import subprocess
from pathlib import Path
import numpy as np
from PIL import Image, ImageEnhance

from process_video_sprites import read_video_frames, key_magenta, find_loop_window, find_attack_window


def despeckle_mask(mask: np.ndarray, min_area: int = 12) -> np.ndarray:
    visited = np.zeros_like(mask, dtype=bool)
    h, w = mask.shape
    out = mask.copy()
    for y in range(h):
        for x in range(w):
            if out[y, x] and not visited[y, x]:
                stack = [(x, y)]
                comp = []
                visited[y, x] = True
                while stack:
                    cx, cy = stack.pop()
                    comp.append((cx, cy))
                    for dy in (-1, 0, 1):
                        for dx in (-1, 0, 1):
                            nx, ny = cx + dx, cy + dy
                            if 0 <= nx < w and 0 <= ny < h and out[ny, nx] and not visited[ny, nx]:
                                visited[ny, nx] = True
                                stack.append((nx, ny))
                if len(comp) < min_area:
                    for cx, cy in comp:
                        out[cy, cx] = False
    return out


def add_dark_outline(out: np.ndarray, mask: np.ndarray, lum_thresh: float = 65.0):
    padded = np.pad(mask, 1, mode="constant", constant_values=False)
    interior = padded[1:-1, 1:-1] & padded[:-2, 1:-1] & padded[2:, 1:-1] & padded[1:-1, :-2] & padded[1:-1, 2:]
    edge = mask & ~interior
    lum = 0.299 * out[:, :, 0] + 0.587 * out[:, :, 1] + 0.114 * out[:, :, 2]
    bright_edge = edge & (lum > lum_thresh)
    out[bright_edge, 0] = (out[bright_edge, 0] * 0.34).astype(np.uint8)
    out[bright_edge, 1] = (out[bright_edge, 1] * 0.31).astype(np.uint8)
    out[bright_edge, 2] = (out[bright_edge, 2] * 0.31).astype(np.uint8)


def extract_roy_palette() -> Image.Image:
    """Build Roy's exact existing palette image from roy-sprites/dog_idle.png + dog_run.png."""
    samples = []
    for name in ("dog_idle.png", "dog_run.png", "dog_bark.png"):
        arr = np.array(Image.open(f"roy-sprites/{name}").convert("RGBA"))
        mask = arr[:, :, 3] > 128
        samples.append(arr[mask, :3])
    all_px = np.concatenate(samples, axis=0)
    side = int(np.ceil(np.sqrt(len(all_px))))
    buf = np.zeros((side * side, 3), dtype=np.uint8)
    buf[:len(all_px)] = all_px
    buf[len(all_px):] = all_px[0]
    pal_img = Image.fromarray(buf.reshape((side, side, 3)), "RGB")
    return pal_img.quantize(colors=32, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)


def process_roy_extra_cycle(
    mp4_path: Path,
    out_name: str,
    mode: str,
    n_out: int,
    scale_640: float,
    roy_pal: Image.Image,
    p_min: int = 12,
    p_max: int = 38,
):
    """Map a 640x640 Wan clip directly into Roy's exact 127x76 cell with feet anchor [63, 73]."""
    canvas = 640
    cell_w, cell_h = 127, 76
    ax, ay = 63, 73
    baseline_y_640 = int(round(canvas * 0.82))
    cx_640 = canvas // 2

    frames_rgb, clip_fps = read_video_frames(mp4_path, canvas=canvas)
    frames_rgba = [key_magenta(f) for f in frames_rgb]

    if mode == "loop":
        idxs, play_fps, seam = find_loop_window(frames_rgba, n_out, clip_fps, p_min=p_min, p_max=p_max)
        info = {"frames": n_out, "fps": play_fps, "mode": "loop", "seam": seam}
    else:
        idxs, play_fps = find_attack_window(frames_rgba, n_out)
        info = {"frames": n_out, "fps": play_fps, "mode": "attack"}

    kept = [frames_rgba[i] for i in idxs]
    strip = Image.new("RGBA", (cell_w * n_out, cell_h), (0, 0, 0, 0))

    # Measure first frame's bottom pixel to guarantee feet sit EXACTLY on anchor y=73!
    ys0, _ = np.where(kept[0][:, :, 3] > 128)
    actual_bottom_640 = int(ys0.max()) + 1 if len(ys0) > 0 else baseline_y_640

    # Source crop box in 640 space that maps exactly to (cell_w, cell_h) centered at (cx_640, actual_bottom_640) -> (ax, ay)
    src_w = cell_w / scale_640
    src_h = cell_h / scale_640
    crop_x0 = int(round(cx_640 - ax / scale_640))
    crop_y0 = int(round(actual_bottom_640 - ay / scale_640))
    crop_w = int(round(src_w))
    crop_h = int(round(src_h))

    for i, fr in enumerate(kept):
        pad_buf = np.zeros((crop_h, crop_w, 4), dtype=np.uint8)
        sx0 = max(0, crop_x0)
        sy0 = max(0, crop_y0)
        sx1 = min(canvas, crop_x0 + crop_w)
        sy1 = min(canvas, crop_y0 + crop_h)
        dx0 = sx0 - crop_x0
        dy0 = sy0 - crop_y0
        if sx1 > sx0 and sy1 > sy0:
            pad_buf[dy0:dy0 + (sy1 - sy0), dx0:dx0 + (sx1 - sx0)] = fr[sy0:sy1, sx0:sx1]

        pf = pad_buf.astype(np.float32)
        a = pf[:, :, 3:4] / 255.0
        pm = np.concatenate([pf[:, :, :3] * a, pf[:, :, 3:4]], axis=-1)
        sm = np.array(Image.fromarray(np.clip(pm, 0, 255).astype(np.uint8), "RGBA").resize((cell_w, cell_h), Image.Resampling.BOX)).astype(np.float32)
        sa = sm[:, :, 3]
        mask = despeckle_mask(sa >= 112.0, min_area=12)
        out = np.zeros((cell_h, cell_w, 4), dtype=np.uint8)
        if mask.any():
            unpre = np.clip(sm[:, :, :3] / np.maximum(sa[:, :, None] / 255.0, 1e-4), 0, 255).astype(np.uint8)
            rgb_im = ImageEnhance.Color(ImageEnhance.Contrast(Image.fromarray(unpre, "RGB")).enhance(1.10)).enhance(1.10)
            q_rgb = np.array(rgb_im.quantize(palette=roy_pal, dither=Image.Dither.NONE).convert("RGB"))
            out[:, :, :3] = q_rgb
            out[:, :, 3] = np.where(mask, 255, 0).astype(np.uint8)
            add_dark_outline(out, mask)
        strip.alpha_composite(Image.fromarray(out, "RGBA"), (i * cell_w, 0))

    out_path = Path(f"public/assets/sprites/dog_{out_name}.png")
    strip.save(out_path)
    print(f"Saved Roy extra cycle {out_path}: {info}")
    return info


def build_enemy_from_clips(name: str, target_h: int, cycles_spec: list[tuple[str, str, int]], palette_colors: int = 26):
    clips_dir = Path("raw_assets/clips")
    canvas = 640
    baseline_y = int(round(canvas * 0.82))
    figure_h_px = canvas * 0.56
    scale = target_h / figure_h_px

    sampled_cycles = {}
    all_boxes = []
    for cname, mode, n_out in cycles_spec:
        mp4 = clips_dir / f"{name}_{cname}.mp4"
        frames_rgb, clip_fps = read_video_frames(mp4, canvas=canvas)
        frames_rgba = [key_magenta(f) for f in frames_rgb]
        if mode == "loop":
            idxs, play_fps, seam = find_loop_window(frames_rgba, n_out, clip_fps)
            info = {"mode": "loop", "fps": play_fps, "frames": n_out, "seam": seam}
        else:
            idxs, play_fps = find_attack_window(frames_rgba, n_out)
            info = {"mode": "attack", "fps": play_fps, "frames": n_out}
        kept = [frames_rgba[i] for i in idxs]
        sampled_cycles[cname] = (kept, info)
        for fr in kept:
            ys, xs = np.where(fr[:, :, 3] > 128)
            if len(xs) > 0:
                all_boxes.append((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))

    cx = canvas // 2
    max_half_w = max(max(abs(b[0] - cx), abs(b[2] - cx)) for b in all_boxes) + 16
    min_y = min(b[1] for b in all_boxes) - 16
    max_y = max(baseline_y + 12, max(b[3] for b in all_boxes) + 12)
    crop_x0, crop_x1 = cx - max_half_w, cx + max_half_w
    crop_y0, crop_y1 = min_y, max_y
    crop_w, crop_h = crop_x1 - crop_x0, crop_y1 - crop_y0
    cell_w = max(16, int(round(crop_w * scale)))
    cell_h = max(16, int(round(crop_h * scale)))
    anchor_x = int(round((cx - crop_x0) * scale))
    anchor_y = int(round((baseline_y - crop_y0) * scale))

    downscaled = {}
    opaque_samples = []
    for cname, (kept, _) in sampled_cycles.items():
        ds = []
        for fr in kept:
            pad_buf = np.zeros((crop_h, crop_w, 4), dtype=np.uint8)
            sx0, sy0 = max(0, crop_x0), max(0, crop_y0)
            sx1, sy1 = min(canvas, crop_x1), min(canvas, crop_y1)
            pad_buf[sy0 - crop_y0:sy1 - crop_y0, sx0 - crop_x0:sx1 - crop_x0] = fr[sy0:sy1, sx0:sx1]
            pf = pad_buf.astype(np.float32)
            a = pf[:, :, 3:4] / 255.0
            pm = np.concatenate([pf[:, :, :3] * a, pf[:, :, 3:4]], axis=-1)
            sm = np.array(Image.fromarray(np.clip(pm, 0, 255).astype(np.uint8), "RGBA").resize((cell_w, cell_h), Image.Resampling.BOX)).astype(np.float32)
            sa = sm[:, :, 3]
            mask = despeckle_mask(sa >= 115.0, min_area=12)
            out = np.zeros((cell_h, cell_w, 4), dtype=np.uint8)
            if mask.any():
                unpre = np.clip(sm[:, :, :3] / np.maximum(sa[:, :, None] / 255.0, 1e-4), 0, 255).astype(np.uint8)
                out[mask, :3] = unpre[mask]
                out[mask, 3] = 255
                opaque_samples.append(out[mask, :3])
            ds.append(out)
        downscaled[cname] = ds

    all_px = np.concatenate(opaque_samples, axis=0)
    side = int(np.ceil(np.sqrt(len(all_px))))
    buf = np.zeros((side * side, 3), dtype=np.uint8)
    buf[:len(all_px)] = all_px
    buf[len(all_px):] = all_px[0]
    pal_q = ImageEnhance.Color(ImageEnhance.Contrast(Image.fromarray(buf.reshape((side, side, 3)), "RGB")).enhance(1.12)).enhance(1.12).quantize(
        colors=palette_colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE
    )

    meta_cycles = {}
    out_dir = Path("public/assets/sprites")
    for cname, ds in downscaled.items():
        strip = Image.new("RGBA", (cell_w * len(ds), cell_h), (0, 0, 0, 0))
        for i, fr in enumerate(ds):
            mask = fr[:, :, 3] > 0
            rgb_im = ImageEnhance.Color(ImageEnhance.Contrast(Image.fromarray(fr[:, :, :3], "RGB")).enhance(1.12)).enhance(1.12)
            q_rgb = np.array(rgb_im.quantize(palette=pal_q, dither=Image.Dither.NONE).convert("RGB"))
            out = np.zeros_like(fr)
            out[:, :, :3] = q_rgb
            out[:, :, 3] = np.where(mask, 255, 0).astype(np.uint8)
            add_dark_outline(out, mask)
            strip.alpha_composite(Image.fromarray(out, "RGBA"), (i * cell_w, 0))
        strip.save(out_dir / f"{name}_{cname}.png")
        meta_cycles[cname] = sampled_cycles[cname][1]
        print(f"Saved {name}_{cname}.png: {len(ds)}f @ {cell_w}x{cell_h} {meta_cycles[cname]}")

    (out_dir / f"{name}_meta.json").write_text(json.dumps({
        "name": name, "cell": [cell_w, cell_h], "anchor": [anchor_x, anchor_y], "height": target_h, "cycles": meta_cycles,
    }, indent=2))


def main():
    roy_pal = extract_roy_palette()
    # Update public/assets/sprites/dog_meta.json with our 4 brand-new Roy cycles!
    meta_path = Path("public/assets/sprites/dog_meta.json")
    dog_meta = json.loads(meta_path.read_text())

    # Original dog_rest 960 -> 640 exact scale = 0.1302 * 960/640 = 0.1953
    # Roy crouch_start width in 960 was 538px -> in 640 is 358.7px; target crouch_hold width = 52px -> scale = 52 / 358.7 = 0.145
    dog_meta["cycles"]["crawl"] = process_roy_extra_cycle(Path("raw_assets/clips/dog_crawl.mp4"), "crawl", "loop", 8, 0.145, roy_pal)
    dog_meta["cycles"]["crouch_bark"] = process_roy_extra_cycle(Path("raw_assets/clips/dog_crouch_bark.mp4"), "crouch_bark", "attack", 6, 0.145, roy_pal)
    dog_meta["cycles"]["dig"] = process_roy_extra_cycle(Path("raw_assets/clips/dog_dig.mp4"), "dig", "attack", 8, 0.1953, roy_pal)
    dog_meta["cycles"]["victory"] = process_roy_extra_cycle(Path("raw_assets/clips/dog_victory.mp4"), "victory", "loop", 8, 0.1953, roy_pal)
    meta_path.write_text(json.dumps(dog_meta, indent=2))
    print("Updated public/assets/sprites/dog_meta.json with crawl, crouch_bark, dig, victory!")

    build_enemy_from_clips("squirrel", target_h=36, cycles_spec=[("throw", "attack", 8)], palette_colors=24)
    build_enemy_from_clips("badger", target_h=40, cycles_spec=[("walk", "loop", 8), ("charge", "loop", 8)], palette_colors=24)


if __name__ == "__main__":
    main()
