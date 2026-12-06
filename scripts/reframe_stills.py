#!/usr/bin/env python3
"""Reframe two-pose magenta sprite stills into 960x960 square first frames."""
import sys
from pathlib import Path
import numpy as np
from PIL import Image


def is_magenta_bg(arr: np.ndarray) -> np.ndarray:
    r = arr[:, :, 0].astype(np.int16)
    g = arr[:, :, 1].astype(np.int16)
    b = arr[:, :, 2].astype(np.int16)
    # Strongly magenta background: both R and B clearly exceed G
    return (r - g > 55) & (b - g > 55) & (r > 130) & (b > 130)


def reframe_half(half_img: Image.Image, out_path: Path, size: int = 960, figure_frac: float = 0.58, baseline_frac: float = 0.82):
    arr = np.array(half_img.convert("RGB"))
    bg = is_magenta_bg(arr)
    fg = ~bg
    ys, xs = np.where(fg)
    if len(xs) == 0:
        raise RuntimeError(f"No foreground found for {out_path}")
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    crop = half_img.crop((x0, y0, x1, y1)).convert("RGBA")
    crop_arr = np.array(crop)
    c_bg = is_magenta_bg(crop_arr[:, :, :3])
    crop_arr[c_bg, 3] = 0
    crop = Image.fromarray(crop_arr)

    cw, ch = crop.size
    target_h = int(round(size * figure_frac))
    scale = target_h / ch
    nw = int(round(cw * scale))
    nh = int(round(ch * scale))
    if nw > int(size * 0.78):
        scale = (size * 0.78) / cw
        nw = int(round(cw * scale))
        nh = int(round(ch * scale))

    resized = crop.resize((nw, nh), Image.Resampling.NEAREST)
    canvas = Image.new("RGBA", (size, size), (255, 0, 255, 255))
    px = (size - nw) // 2
    py = int(round(size * baseline_frac)) - nh
    canvas.alpha_composite(resized, (px, py))
    out_rgb = canvas.convert("RGB")
    out_rgb.save(out_path)
    print(f"Saved {out_path}: src_box=({x0},{y0},{x1},{y1}) -> pasted=({nw}x{nh}) at ({px},{py}) size={out_path.stat().st_size} bytes")


def main():
    pairs = [
        (Path("raw_assets/enemies/cat_two_pose.png"), "cat"),
        (Path("raw_assets/enemies/boss_two_pose.png"), "boss"),
    ]
    out_dir = Path("raw_assets/enemies")
    for src, name in pairs:
        im = Image.open(src).convert("RGB")
        w, h = im.size
        left = im.crop((0, 0, w // 2, h))
        right = im.crop((w // 2, 0, w, h))
        reframe_half(left, out_dir / f"{name}_rest.png")
        reframe_half(right, out_dir / f"{name}_action.png")


if __name__ == "__main__":
    main()
