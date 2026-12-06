#!/usr/bin/env python3
"""Reframe Roy's crouch_hold pose + Squirrel + Badger stills into 960x960 magenta first frames."""
from collections import deque
from pathlib import Path
import numpy as np
from PIL import Image


def is_magenta_bg(arr: np.ndarray) -> np.ndarray:
    r = arr[:, :, 0].astype(np.int16)
    g = arr[:, :, 1].astype(np.int16)
    b = arr[:, :, 2].astype(np.int16)
    return (r - g > 55) & (b - g > 55) & (r > 130) & (b > 130)


def reframe_crop(crop_rgba: Image.Image, out_path: Path, size: int = 960, target_w_or_h: tuple[str, float] = ("h", 0.58), baseline_frac: float = 0.82):
    cw, ch = crop_rgba.size
    mode, frac = target_w_or_h
    if mode == "h":
        scale = (size * frac) / ch
        if cw * scale > size * 0.78:
            scale = (size * 0.78) / cw
    else:
        scale = (size * frac) / cw
        if ch * scale > size * 0.75:
            scale = (size * 0.75) / ch

    nw = max(16, int(round(cw * scale)))
    nh = max(16, int(round(ch * scale)))
    resized = crop_rgba.resize((nw, nh), Image.Resampling.NEAREST)
    canvas = Image.new("RGBA", (size, size), (255, 0, 255, 255))
    px = (size - nw) // 2
    py = int(round(size * baseline_frac)) - nh
    canvas.alpha_composite(resized, (px, py))
    canvas.convert("RGB").save(out_path)
    print(f"Saved {out_path}: pasted={nw}x{nh} at ({px},{py}) size={out_path.stat().st_size} bytes")


def reframe_two_pose(src: Path, name: str):
    im = Image.open(src).convert("RGB")
    w, h = im.size
    left = im.crop((0, 0, w // 2, h))
    arr = np.array(left)
    fg = ~is_magenta_bg(arr)
    ys, xs = np.where(fg)
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    y0, y1 = int(ys.min()), int(ys.max()) + 1
    sub = left.crop((x0, y0, x1, y1)).convert("RGBA")
    sa = np.array(sub)
    sa[is_magenta_bg(sa[:, :, :3]), 3] = 0
    reframe_crop(Image.fromarray(sa), Path(f"raw_assets/enemies/{name}_rest.png"), target_w_or_h=("h", 0.56))


def reframe_roy_crouch():
    """Extract pose #4 (crouch_hold, index 3 left-to-right) from roy_poses_hd.png at exact Roy scale."""
    im = Image.open("raw_assets/enemies/roy_poses_hd.png").convert("RGB")
    arr = np.array(im)
    fg = ~is_magenta_bg(arr)

    # 4x downscaled connected components to find the 6 poses left-to-right
    scale = 4
    h, w = fg.shape
    sm = np.array(Image.fromarray(fg.astype(np.uint8) * 255).resize((w // scale, h // scale), Image.Resampling.BOX)) > 10
    sh, sw = sm.shape
    visited = np.zeros_like(sm, dtype=bool)
    boxes = []
    for y in range(sh):
        for x in range(sw):
            if sm[y, x] and not visited[y, x]:
                q = deque([(x, y)])
                visited[y, x] = True
                x0 = x1 = x
                y0 = y1 = y
                area = 0
                while q:
                    cx, cy = q.popleft()
                    area += 1
                    x0 = min(x0, cx); x1 = max(x1, cx)
                    y0 = min(y0, cy); y1 = max(y1, cy)
                    for dy in (-1, 0, 1):
                        for dx in (-1, 0, 1):
                            nx, ny = cx + dx, cy + dy
                            if 0 <= nx < sw and 0 <= ny < sh and sm[ny, nx] and not visited[ny, nx]:
                                visited[ny, nx] = True
                                q.append((nx, ny))
                if area >= 150:
                    fx0 = max(0, x0 * scale - 4)
                    fy0 = max(0, y0 * scale - 4)
                    fx1 = min(w, (x1 + 1) * scale + 4)
                    fy1 = min(h, (y1 + 1) * scale + 4)
                    sub_fg = fg[fy0:fy1, fx0:fx1]
                    ys, xs = np.where(sub_fg)
                    if len(xs) > 0:
                        boxes.append((fx0 + int(xs.min()), fy0 + int(ys.min()), fx0 + int(xs.max()) + 1, fy0 + int(ys.max()) + 1, area))

    boxes = sorted(boxes, key=lambda b: b[4], reverse=True)[:6]
    boxes = sorted(boxes, key=lambda b: b[0])
    assert len(boxes) == 6, f"Expected 6 Roy poses, found {len(boxes)}"
    # Pose index 3 (4th from left) is crouch_hold!
    x0, y0, x1, y1, _ = boxes[3]
    sub = im.crop((x0, y0, x1, y1)).convert("RGBA")
    sa = np.array(sub)
    sa[is_magenta_bg(sa[:, :, :3]), 3] = 0
    # Use width ~0.58 of 960 square so crouched Roy has generous horizontal crawl room & exact proportion!
    reframe_crop(Image.fromarray(sa), Path("raw_assets/enemies/roy_crouch_start.png"), target_w_or_h=("w", 0.56))


if __name__ == "__main__":
    reframe_roy_crouch()
    reframe_two_pose(Path("raw_assets/enemies/squirrel_two_pose.png"), "squirrel")
    reframe_two_pose(Path("raw_assets/enemies/badger_two_pose.png"), "badger")
