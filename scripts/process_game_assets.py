#!/usr/bin/env python3
"""Process all generated world layers, items, props, and static enemy sheets into crisp 640x480 hard-pixel game assets."""
import json
from collections import deque
from pathlib import Path
import numpy as np
from PIL import Image, ImageEnhance


def quantize_rgb(img: Image.Image, colors: int = 48) -> Image.Image:
    rgb = img.convert("RGB")
    q = rgb.quantize(colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    return q.convert("RGB")


def quantize_rgba_crisp(img: Image.Image, colors: int = 32, alpha_thresh: int = 120, add_outline: bool = False) -> Image.Image:
    """Hard-alpha crisp pixel quantization (no blurry semi-transparent fringes)."""
    rgba = img.convert("RGBA")
    arr = np.array(rgba)
    mask = arr[:, :, 3] >= alpha_thresh
    if not mask.any():
        return Image.new("RGBA", rgba.size, (0, 0, 0, 0))

    # Fill transparent pixels with average opaque color so median cut isn't polluted by black
    opaque_rgb = arr[mask, :3]
    mean_col = opaque_rgb.mean(axis=0).astype(np.uint8)
    filled = arr[:, :, :3].copy()
    filled[~mask] = mean_col

    pil_rgb = Image.fromarray(filled, "RGB")
    pil_rgb = ImageEnhance.Contrast(pil_rgb).enhance(1.08)
    pil_rgb = ImageEnhance.Color(pil_rgb).enhance(1.08)
    q = pil_rgb.quantize(colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert("RGB")
    q_arr = np.array(q)

    out = np.zeros((arr.shape[0], arr.shape[1], 4), dtype=np.uint8)
    out[:, :, :3] = q_arr
    out[:, :, 3] = np.where(mask, 255, 0).astype(np.uint8)

    if add_outline:
        # Crisp 1px dark outline on boundary opaque pixels that aren't already dark
        padded = np.pad(mask, 1, mode="constant", constant_values=False)
        interior = padded[1:-1, 1:-1] & padded[:-2, 1:-1] & padded[2:, 1:-1] & padded[1:-1, :-2] & padded[1:-1, 2:]
        edge = mask & ~interior
        lum = 0.299 * out[:, :, 0] + 0.587 * out[:, :, 1] + 0.114 * out[:, :, 2]
        bright_edge = edge & (lum > 75)
        out[bright_edge, 0] = (out[bright_edge, 0] * 0.35).astype(np.uint8)
        out[bright_edge, 1] = (out[bright_edge, 1] * 0.32).astype(np.uint8)
        out[bright_edge, 2] = (out[bright_edge, 2] * 0.32).astype(np.uint8)

    return Image.fromarray(out, "RGBA")


def find_components(alpha: np.ndarray, thresh: int = 32, min_area: int = 120):
    """Find 8-connected components on a downscaled (4x) mask for speed, return full-res bboxes."""
    h, w = alpha.shape
    scale = 4
    small = Image.fromarray((alpha >= thresh).astype(np.uint8) * 255).resize(
        (max(1, w // scale), max(1, h // scale)), Image.Resampling.MAX if hasattr(Image.Resampling, "MAX") else Image.Resampling.BOX
    )
    sm = np.array(small) > 10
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
                    if cx < x0: x0 = cx
                    if cx > x1: x1 = cx
                    if cy < y0: y0 = cy
                    if cy > y1: y1 = cy
                    for dy in (-1, 0, 1):
                        for dx in (-1, 0, 1):
                            nx, ny = cx + dx, cy + dy
                            if 0 <= nx < sw and 0 <= ny < sh and sm[ny, nx] and not visited[ny, nx]:
                                visited[ny, nx] = True
                                q.append((nx, ny))
                if area >= min_area:
                    # Map back to full-res and refine exact alpha bbox
                    fx0 = max(0, x0 * scale - 4)
                    fy0 = max(0, y0 * scale - 4)
                    fx1 = min(w, (x1 + 1) * scale + 4)
                    fy1 = min(h, (y1 + 1) * scale + 4)
                    sub = alpha[fy0:fy1, fx0:fx1] >= thresh
                    ys, xs = np.where(sub)
                    if len(xs) > 0:
                        boxes.append((
                            fx0 + int(xs.min()),
                            fy0 + int(ys.min()),
                            fx0 + int(xs.max()) + 1,
                            fy0 + int(ys.max()) + 1,
                            area,
                        ))
    return boxes


def make_seamless_h(img: Image.Image, blend_px: int = 44) -> Image.Image:
    """Crossfade left & right edges so horizontal parallax scrolling has zero seam."""
    arr = np.array(img.convert("RGB")).astype(np.float32)
    h, w, _ = arr.shape
    k = min(blend_px, w // 6)
    head = arr[:, :k, :]
    tail = arr[:, w - k:, :]
    t = np.linspace(0.0, 1.0, k, dtype=np.float32)[None, :, None]
    out = arr[:, :w - k, :].copy()
    out[:, :k, :] = tail * (1.0 - t) + head * t
    res = Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), "RGB")
    return res.resize((w, h), Image.Resampling.NEAREST)


def make_seamless_2d(img: Image.Image, blend_frac: float = 0.12) -> Image.Image:
    """Crossfade opposite edges on both X and Y axes for seamless tiling."""
    arr = np.array(img.convert("RGB")).astype(np.float32)
    h, w, _ = arr.shape
    kx = int(w * blend_frac)
    tx = np.linspace(0.0, 1.0, kx, dtype=np.float32)[None, :, None]
    out_x = arr[:, :w - kx, :].copy()
    out_x[:, :kx, :] = arr[:, w - kx:, :] * (1.0 - tx) + arr[:, :kx, :] * tx

    ky = int(h * blend_frac)
    ty = np.linspace(0.0, 1.0, ky, dtype=np.float32)[:, None, None]
    out_xy = out_x[:h - ky, :, :].copy()
    out_xy[:ky, :, :] = out_x[h - ky:, :, :] * (1.0 - ty) + out_x[:ky, :, :] * ty
    return Image.fromarray(np.clip(out_xy, 0, 255).astype(np.uint8), "RGB")


def process_title():
    im = Image.open("raw_assets/env/title_bg.png").convert("RGB")
    small = im.resize((640, 480), Image.Resampling.BOX)
    small = ImageEnhance.Contrast(small).enhance(1.06)
    small = ImageEnhance.Color(small).enhance(1.06)
    out = quantize_rgb(small, colors=64)
    out.save("public/assets/env/title_bg.png")
    print("Processed title_bg.png (640x480)")


def process_worlds():
    prop_specs = {
        1: [("doghouse", 84), ("hydrant", 46), ("birdhouse", 76)],
        2: [("lantern", 92), ("stump", 62), ("mushroom", 50)],
        3: [("chimney", 60), ("weathervane", 92), ("throne", 84)],
    }

    for n in (1, 2, 3):
        # 1. Far Background -> 640x480 seamless horizontal crisp pixel art
        bg = Image.open(f"raw_assets/env/bg{n}.png").convert("RGB")
        bg_s = bg.resize((640, 480), Image.Resampling.BOX)
        bg_s = make_seamless_h(bg_s, blend_px=40)
        bg_s = quantize_rgb(bg_s, colors=48)
        bg_s.save(f"public/assets/env/bg{n}.png")

        # 2. Parallax Midground -> 640x480 crisp alpha
        mid = Image.open(f"raw_assets/env/mid{n}.png").convert("RGBA")
        mid_s = mid.resize((640, 480), Image.Resampling.BOX)
        mid_q = quantize_rgba_crisp(mid_s, colors=40, alpha_thresh=110)
        mid_q.save(f"public/assets/env/mid{n}.png")

        # 3. Seamless solid tile texture -> 128x128 crisp pixel art (4x4 of 32x32 tiles)
        tex = Image.open(f"raw_assets/env/tex{n}.png").convert("RGB")
        tex_s = make_seamless_2d(tex, blend_frac=0.10)
        tex_s = tex_s.resize((128, 128), Image.Resampling.BOX)
        tex_q = quantize_rgb(tex_s, colors=32)
        tex_q.save(f"public/assets/env/tex{n}.png")

        # 4. Floating Ledge strip -> trimmed & scaled to height 32px, crisp 3-slice ready
        ledge = Image.open(f"raw_assets/env/ledge{n}.png").convert("RGBA")
        la = np.array(ledge)[:, :, 3]
        ys, xs = np.where(la >= 40)
        crop = ledge.crop((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))
        target_h = 32
        target_w = max(96, int(round(crop.width * (target_h / crop.height))))
        ledge_s = crop.resize((target_w, target_h), Image.Resampling.BOX)
        ledge_q = quantize_rgba_crisp(ledge_s, colors=32, alpha_thresh=110, add_outline=True)
        ledge_q.save(f"public/assets/env/ledge{n}.png")

        # 5. Props (3 per world)
        props = Image.open(f"raw_assets/env/props{n}.png").convert("RGBA")
        pa = np.array(props)[:, :, 3]
        boxes = find_components(pa, thresh=32, min_area=180)
        boxes = sorted(boxes, key=lambda b: b[4], reverse=True)[:3]
        boxes = sorted(boxes, key=lambda b: b[0])
        assert len(boxes) == 3, f"Expected 3 props in world {n}, found {len(boxes)}"
        for (x0, y0, x1, y1, _), (pname, ph) in zip(boxes, prop_specs[n]):
            sub = props.crop((x0, y0, x1, y1))
            pw = max(12, int(round(sub.width * (ph / sub.height))))
            sub_s = sub.resize((pw, ph), Image.Resampling.BOX)
            sub_q = quantize_rgba_crisp(sub_s, colors=32, alpha_thresh=115, add_outline=True)
            sub_q.save(f"public/assets/env/prop_{pname}.png")
            print(f"  World {n} prop_{pname}.png -> {pw}x{ph}")

        print(f"Processed World {n} (bg, mid, tex, ledge {target_w}x{target_h}, 3 props)")


def process_items():
    im = Image.open("raw_assets/env/items_sheet.png").convert("RGBA")
    arr = np.array(im)
    boxes = find_components(arr[:, :, 3], thresh=32, min_area=120)
    boxes = sorted(boxes, key=lambda b: b[4], reverse=True)[:8]
    # Split into top 4 and bottom 4 by vertical midpoint
    mid_y = im.height / 2
    top = sorted([b for b in boxes if (b[1] + b[3]) / 2 < mid_y], key=lambda b: b[0])
    bot = sorted([b for b in boxes if (b[1] + b[3]) / 2 >= mid_y], key=lambda b: b[0])
    assert len(top) == 4 and len(bot) == 4, f"Expected 4+4 items, got {len(top)}+{len(bot)}"

    specs = [
        # (box, name, target_h)
        (top[0], "bone", 18),
        (top[1], "star_bone", 30),
        (top[2], "heart_steak", 24),
        (top[3], "bell_switch", 36),
        (bot[0], "crate", 32),
        (bot[1], "spring_pad", 32),
        (bot[2], "briar_spikes", 24),
        (bot[3], "mega_bone", 36),
    ]
    for (x0, y0, x1, y1, _), name, th in specs:
        sub = im.crop((x0, y0, x1, y1))
        if name == "crate":
            tw, th_use = 32, 32
        elif name == "briar_spikes":
            tw, th_use = 32, 24
        else:
            tw = max(12, int(round(sub.width * (th / sub.height))))
            th_use = th
        sub_s = sub.resize((tw, th_use), Image.Resampling.BOX)
        sub_q = quantize_rgba_crisp(sub_s, colors=28, alpha_thresh=115, add_outline=True)
        sub_q.save(f"public/assets/items/{name}.png")
        print(f"  Item {name}.png -> {tw}x{th_use}")


def process_static_enemy(src_path: str, name: str, rows: int, cols: int, frame_names: list[str], target_h: int, anchor_mode: str = "bottom"):
    im = Image.open(src_path).convert("RGBA")
    arr = np.array(im)
    total = rows * cols
    boxes = find_components(arr[:, :, 3], thresh=32, min_area=150)
    boxes = sorted(boxes, key=lambda b: b[4], reverse=True)[:total]
    assert len(boxes) == total, f"Expected {total} poses in {src_path}, got {len(boxes)}"

    if rows == 2:
        mid_y = im.height / 2
        r0 = sorted([b for b in boxes if (b[1] + b[3]) / 2 < mid_y], key=lambda b: b[0])
        r1 = sorted([b for b in boxes if (b[1] + b[3]) / 2 >= mid_y], key=lambda b: b[0])
        ordered = r0 + r1
    else:
        ordered = sorted(boxes, key=lambda b: b[0])

    # Determine unified scale from the first pose height so all frames keep identical proportions
    ref_h = ordered[0][3] - ordered[0][1]
    scale = target_h / ref_h

    scaled_frames = []
    max_w = 0
    max_h = 0
    for (x0, y0, x1, y1, _) in ordered:
        sub = im.crop((x0, y0, x1, y1))
        nw = max(12, int(round(sub.width * scale)))
        nh = max(12, int(round(sub.height * scale)))
        sub_s = sub.resize((nw, nh), Image.Resampling.BOX)
        sub_q = quantize_rgba_crisp(sub_s, colors=26, alpha_thresh=115, add_outline=True)
        scaled_frames.append(sub_q)
        max_w = max(max_w, nw)
        max_h = max(max_h, nh)

    cell_w = max_w + 4
    cell_h = max_h + 4
    strip = Image.new("RGBA", (cell_w * len(scaled_frames), cell_h), (0, 0, 0, 0))
    anchor_x = cell_w // 2
    anchor_y = cell_h - 2 if anchor_mode == "bottom" else cell_h // 2

    for i, fr in enumerate(scaled_frames):
        px = i * cell_w + (cell_w - fr.width) // 2
        if anchor_mode == "bottom":
            py = anchor_y - fr.height
        else:
            py = (cell_h - fr.height) // 2
        strip.alpha_composite(fr, (px, py))

    out_png = Path(f"public/assets/sprites/{name}.png")
    strip.save(out_png)
    meta = {
        "name": name,
        "cell": [cell_w, cell_h],
        "anchor": [anchor_x, anchor_y],
        "frames": frame_names,
    }
    Path(f"public/assets/sprites/{name}_meta.json").write_text(json.dumps(meta, indent=2))
    print(f"Processed enemy {name}.png -> {len(scaled_frames)} frames @ {cell_w}x{cell_h}, anchor=({anchor_x},{anchor_y})")


def main():
    process_title()
    process_worlds()
    process_items()
    process_static_enemy(
        "raw_assets/enemies/hedgehog_sheet.png",
        "hedgehog",
        rows=2,
        cols=3,
        frame_names=["walk0", "walk1", "walk2", "curl", "stunned", "hurt"],
        target_h=30,
        anchor_mode="bottom",
    )
    process_static_enemy(
        "raw_assets/enemies/crow_sheet.png",
        "crow",
        rows=1,
        cols=4,
        frame_names=["flap0", "flap1", "flap2", "dive"],
        target_h=34,
        anchor_mode="center",
    )


if __name__ == "__main__":
    main()
