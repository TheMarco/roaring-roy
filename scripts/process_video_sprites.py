#!/usr/bin/env python3
"""Extract crisp magenta-keyed pixel-art sprite strips from Wan 3.0 Prime 1:1 clips."""
import json
import subprocess
from pathlib import Path
import numpy as np
from PIL import Image, ImageEnhance


def read_video_frames(mp4_path: Path, canvas: int = 640) -> tuple[list[np.ndarray], float]:
    # Probe fps
    probe = subprocess.run(
        [
            "ffprobe", "-v", "error", "-select_streams", "v:0",
            "-show_entries", "stream=r_frame_rate", "-of", "default=noprint_wrappers=1:nokey=1",
            str(mp4_path),
        ],
        capture_output=True, text=True, check=True,
    )
    rate_str = probe.stdout.strip()
    if "/" in rate_str:
        num, den = rate_str.split("/")
        fps = float(num) / float(den)
    else:
        fps = float(rate_str) if rate_str else 24.0

    cmd = [
        "ffmpeg", "-v", "error", "-i", str(mp4_path),
        "-vf", f"scale={canvas}:{canvas}:flags=area",
        "-f", "rawvideo", "-pix_fmt", "rgb24", "-",
    ]
    raw = subprocess.run(cmd, capture_output=True, check=True).stdout
    frame_bytes = canvas * canvas * 3
    n_frames = len(raw) // frame_bytes
    arr = np.frombuffer(raw[: n_frames * frame_bytes], dtype=np.uint8).reshape((n_frames, canvas, canvas, 3))
    return [arr[i] for i in range(n_frames)], fps


def key_magenta(rgb: np.ndarray) -> np.ndarray:
    """Key strongly magenta pixels to alpha 0 and despill edges."""
    r = rgb[:, :, 0].astype(np.float32)
    g = rgb[:, :, 1].astype(np.float32)
    b = rgb[:, :, 2].astype(np.float32)

    # Strongly magenta background or pink/purple fringe from video compression
    rb_min = np.minimum(r, b)
    mag_excess = rb_min - g
    sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)
    is_bg = (mag_excess > 34.0) & (sat > 42.0) & (rb_min > 85.0)

    # Slightly softer alpha ramp for clean area downscale, then hard threshold at final size
    alpha = np.where(is_bg, 0.0, 255.0)
    # Despill pixels near magenta boundary: clamp R and B to avoid purple halo when both > G
    near_mag = (~is_bg) & (mag_excess > 12.0) & (sat > 30.0)
    out_r = r.copy()
    out_g = g.copy()
    out_b = b.copy()
    if near_mag.any():
        # Suppress purple cast toward neutral/green luminance
        cap = np.minimum(r, b) - mag_excess * 0.85
        out_r = np.where(near_mag, np.minimum(out_r, np.maximum(out_g + 12.0, cap)), out_r)
        out_b = np.where(near_mag, np.minimum(out_b, np.maximum(out_g + 12.0, cap)), out_b)

    rgba = np.stack([
        np.clip(out_r, 0, 255),
        np.clip(out_g, 0, 255),
        np.clip(out_b, 0, 255),
        alpha,
    ], axis=-1).astype(np.uint8)
    return rgba


def find_loop_window(rgba_frames: list[np.ndarray], n_out: int, clip_fps: float, p_min: int = 12, p_max: int = 38):
    # Downsample to 96x96 premultiplied for fast seam comparison
    small = []
    for fr in rgba_frames:
        im = Image.fromarray(fr, "RGBA").resize((96, 96), Image.Resampling.BOX)
        a = np.array(im).astype(np.float32)
        pm = a[:, :, :3] * (a[:, :, 3:4] / 255.0)
        small.append(pm)
    n = len(small)
    diffs = np.zeros((n, n), dtype=np.float32)
    for i in range(n):
        for j in range(i + 1, n):
            d = float(np.mean(np.abs(small[i] - small[j])))
            diffs[i, j] = diffs[j, i] = d

    best_score = 1e9
    best_s, best_p = 4, min(20, n - 5)
    p_hi = min(p_max, n - 5)
    for s in range(3, max(4, n - p_min - 1)):
        for p in range(p_min, min(p_hi, n - s)):
            step_diffs = [diffs[s + k, s + k + 1] for k in range(p)]
            baseline = float(np.mean(step_diffs)) + 1e-4
            seam = diffs[s, s + p]
            score = seam / baseline
            if score < best_score:
                best_score = score
                best_s, best_p = s, p

    indices = [int(round(best_s + k * best_p / n_out)) for k in range(n_out)]
    indices = [min(n - 1, max(0, i)) for i in indices]
    fps = float(np.clip(n_out * clip_fps / max(1, best_p), 6.0, 12.0))
    return indices, round(float(fps), 1), round(float(best_score), 3)


def find_attack_window(rgba_frames: list[np.ndarray], n_out: int):
    small = []
    for fr in rgba_frames:
        im = Image.fromarray(fr, "RGBA").resize((96, 96), Image.Resampling.BOX)
        a = np.array(im).astype(np.float32)
        small.append(a[:, :, :3] * (a[:, :, 3:4] / 255.0))
    f0 = small[0]
    diffs = [float(np.mean(np.abs(s - f0))) for s in small]
    peak = max(diffs) if diffs else 0.0
    thresh = max(1.0, peak * 0.12)
    active = [i for i, d in enumerate(diffs) if d >= thresh]
    if not active:
        start, end = 0, len(small) - 1
    else:
        start = max(0, active[0] - 2)
        end = min(len(small) - 1, active[-1] + 2)
    if end - start < n_out - 1:
        start, end = 0, len(small) - 1
    indices = [int(round(start + k * (end - start) / max(1, n_out - 1))) for k in range(n_out)]
    return indices, 10.0


def build_character(name: str, target_h: int, cycles_spec: list[tuple[str, str, int]], palette_colors: int = 28):
    clips_dir = Path("raw_assets/clips")
    canvas = 640
    baseline_y = int(round(canvas * 0.82))
    figure_h_px = canvas * 0.58
    scale = target_h / figure_h_px

    sampled_cycles: dict[str, tuple[list[np.ndarray], float, dict]] = {}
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
        sampled_cycles[cname] = (kept, play_fps, info)
        for fr in kept:
            ys, xs = np.where(fr[:, :, 3] > 128)
            if len(xs) > 0:
                all_boxes.append((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))

    # Union crop symmetric around horizontal center, extended down to feet baseline
    cx = canvas // 2
    max_half_w = max(max(abs(b[0] - cx), abs(b[2] - cx)) for b in all_boxes) + 16
    min_y = min(b[1] for b in all_boxes) - 16
    max_y = max(baseline_y + 12, max(b[3] for b in all_boxes) + 12)

    crop_x0 = cx - max_half_w
    crop_x1 = cx + max_half_w
    crop_y0 = min_y
    crop_y1 = max_y
    crop_w = crop_x1 - crop_x0
    crop_h = crop_y1 - crop_y0

    cell_w = max(16, int(round(crop_w * scale)))
    cell_h = max(16, int(round(crop_h * scale)))
    anchor_x = int(round((cx - crop_x0) * scale))
    anchor_y = int(round((baseline_y - crop_y0) * scale))

    # Downscale every frame onto shared cell using premultiplied area averaging
    downscaled: dict[str, list[np.ndarray]] = {}
    opaque_samples = []

    for cname, (kept, _, _) in sampled_cycles.items():
        ds_list = []
        for fr in kept:
            # Paste into padded buffer so out-of-bounds crop stays transparent
            pad_buf = np.zeros((crop_h, crop_w, 4), dtype=np.uint8)
            sx0 = max(0, crop_x0)
            sy0 = max(0, crop_y0)
            sx1 = min(canvas, crop_x1)
            sy1 = min(canvas, crop_y1)
            dx0 = sx0 - crop_x0
            dy0 = sy0 - crop_y0
            pad_buf[dy0:dy0 + (sy1 - sy0), dx0:dx0 + (sx1 - sx0)] = fr[sy0:sy1, sx0:sx1]

            # Premultiplied area downscale
            pf = pad_buf.astype(np.float32)
            a = pf[:, :, 3:4] / 255.0
            pm = np.concatenate([pf[:, :, :3] * a, pf[:, :, 3:4]], axis=-1)
            pm_img = Image.fromarray(np.clip(pm, 0, 255).astype(np.uint8), "RGBA")
            sm = np.array(pm_img.resize((cell_w, cell_h), Image.Resampling.BOX)).astype(np.float32)
            sa = sm[:, :, 3]
            mask = sa >= 115.0
            out = np.zeros((cell_h, cell_w, 4), dtype=np.uint8)
            if mask.any():
                unpre = np.clip(sm[:, :, :3] / np.maximum(sa[:, :, None] / 255.0, 1e-4), 0, 255)
                out[mask, :3] = unpre[mask].astype(np.uint8)
                out[mask, 3] = 255
                opaque_samples.append(out[mask, :3])
            ds_list.append(out)
        downscaled[cname] = ds_list

    # Build one shared palette across ALL cycles of this character
    all_px = np.concatenate(opaque_samples, axis=0)
    # Build palette image (width 256)
    side = int(np.ceil(np.sqrt(len(all_px))))
    pal_buf = np.zeros((side * side, 3), dtype=np.uint8)
    pal_buf[:len(all_px)] = all_px
    pal_buf[len(all_px):] = all_px[0]
    pal_img = Image.fromarray(pal_buf.reshape((side, side, 3)), "RGB")
    pal_img = ImageEnhance.Contrast(pal_img).enhance(1.10)
    pal_img = ImageEnhance.Color(pal_img).enhance(1.10)
    pal_q = pal_img.quantize(colors=palette_colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)

    meta_cycles = {}
    out_dir = Path("public/assets/sprites")
    for cname, ds_list in downscaled.items():
        strip = Image.new("RGBA", (cell_w * len(ds_list), cell_h), (0, 0, 0, 0))
        for i, fr in enumerate(ds_list):
            mask = fr[:, :, 3] > 0
            # Remove tiny stray isolated pixel specks (< 12 connected pixels)
            visited = np.zeros_like(mask, dtype=bool)
            h_m, w_m = mask.shape
            for sy in range(h_m):
                for sx in range(w_m):
                    if mask[sy, sx] and not visited[sy, sx]:
                        stack = [(sx, sy)]
                        comp = []
                        visited[sy, sx] = True
                        while stack:
                            px_c, py_c = stack.pop()
                            comp.append((px_c, py_c))
                            for dy in (-1, 0, 1):
                                for dx in (-1, 0, 1):
                                    nx, ny = px_c + dx, py_c + dy
                                    if 0 <= nx < w_m and 0 <= ny < h_m and mask[ny, nx] and not visited[ny, nx]:
                                        visited[ny, nx] = True
                                        stack.append((nx, ny))
                        if len(comp) < 12:
                            for px_c, py_c in comp:
                                mask[py_c, px_c] = False

            rgb_im = Image.fromarray(fr[:, :, :3], "RGB")
            rgb_im = ImageEnhance.Contrast(rgb_im).enhance(1.10)
            rgb_im = ImageEnhance.Color(rgb_im).enhance(1.10)
            q_rgb = np.array(rgb_im.quantize(palette=pal_q, dither=Image.Dither.NONE).convert("RGB"))
            out = np.zeros_like(fr)
            out[:, :, :3] = q_rgb
            out[:, :, 3] = np.where(mask, 255, 0).astype(np.uint8)

            # 1px crisp dark inner outline
            padded = np.pad(mask, 1, mode="constant", constant_values=False)
            interior = padded[1:-1, 1:-1] & padded[:-2, 1:-1] & padded[2:, 1:-1] & padded[1:-1, :-2] & padded[1:-1, 2:]
            edge = mask & ~interior
            lum = 0.299 * out[:, :, 0] + 0.587 * out[:, :, 1] + 0.114 * out[:, :, 2]
            bright_edge = edge & (lum > 65)
            out[bright_edge, 0] = (out[bright_edge, 0] * 0.35).astype(np.uint8)
            out[bright_edge, 1] = (out[bright_edge, 1] * 0.32).astype(np.uint8)
            out[bright_edge, 2] = (out[bright_edge, 2] * 0.32).astype(np.uint8)

            strip.alpha_composite(Image.fromarray(out, "RGBA"), (i * cell_w, 0))

        strip.save(out_dir / f"{name}_{cname}.png")
        _, play_fps, info = sampled_cycles[cname]
        meta_cycles[cname] = info
        print(f"Saved {name}_{cname}.png: {len(ds_list)} frames @ {cell_w}x{cell_h}, info={info}")

    meta = {
        "name": name,
        "cell": [cell_w, cell_h],
        "anchor": [anchor_x, anchor_y],
        "height": target_h,
        "cycles": meta_cycles,
    }
    (out_dir / f"{name}_meta.json").write_text(json.dumps(meta, indent=2))
    print(f"Saved {name}_meta.json (cell={cell_w}x{cell_h}, anchor={anchor_x},{anchor_y})")


def main():
    build_character("cat", target_h=38, cycles_spec=[("walk", "loop", 8), ("attack", "attack", 6)], palette_colors=24)
    build_character("boss", target_h=68, cycles_spec=[("walk", "loop", 8), ("attack", "attack", 8), ("hurt", "attack", 6)], palette_colors=28)


if __name__ == "__main__":
    main()
