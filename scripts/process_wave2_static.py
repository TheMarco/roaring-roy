#!/usr/bin/env python3
"""Process Biomes 4 & 5, 8 new gizmos, Wasp & Frog sheets, AND apply atmospheric depth separation to bg/mid layers."""
import json
from collections import deque
from pathlib import Path
import numpy as np
from PIL import Image, ImageEnhance


def quantize_rgb(img: Image.Image, colors: int = 48) -> Image.Image:
    q = img.convert("RGB").quantize(colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    return q.convert("RGB")


def veil_background(img: Image.Image, tint_rgb: tuple[int, int, int], tint_alpha: float, sat: float, contrast: float) -> Image.Image:
    """Subtly soften & atmospheric-veil parallax backgrounds so foreground sprites and ledges pop unmistakably."""
    im = ImageEnhance.Color(img.convert("RGB")).enhance(sat)
    im = ImageEnhance.Contrast(im).enhance(contrast)
    arr = np.array(im).astype(np.float32)
    tint = np.array(tint_rgb, dtype=np.float32)[None, None, :]
    blended = arr * (1.0 - tint_alpha) + tint * tint_alpha
    return Image.fromarray(np.clip(blended, 0, 255).astype(np.uint8), "RGB")


def veil_midground(img: Image.Image, tint_rgb: tuple[int, int, int], tint_alpha: float, sat: float, contrast: float) -> Image.Image:
    rgba = img.convert("RGBA")
    arr = np.array(rgba)
    mask = arr[:, :, 3] >= 110
    if not mask.any():
        return rgba
    rgb = Image.fromarray(arr[:, :, :3], "RGB")
    rgb = ImageEnhance.Color(rgb).enhance(sat)
    rgb = ImageEnhance.Contrast(rgb).enhance(contrast)
    r_arr = np.array(rgb).astype(np.float32)
    tint = np.array(tint_rgb, dtype=np.float32)[None, None, :]
    blended = np.clip(r_arr * (1.0 - tint_alpha) + tint * tint_alpha, 0, 255).astype(np.uint8)
    out = np.zeros_like(arr)
    out[:, :, :3] = blended
    out[:, :, 3] = np.where(mask, 255, 0).astype(np.uint8)
    return Image.fromarray(out, "RGBA")


def quantize_rgba_crisp(img: Image.Image, colors: int = 32, alpha_thresh: int = 115, add_outline: bool = True, boost: float = 1.12) -> Image.Image:
    rgba = img.convert("RGBA")
    arr = np.array(rgba)
    mask = arr[:, :, 3] >= alpha_thresh
    if not mask.any():
        return Image.new("RGBA", rgba.size, (0, 0, 0, 0))
    mean_col = arr[mask, :3].mean(axis=0).astype(np.uint8)
    filled = arr[:, :, :3].copy()
    filled[~mask] = mean_col
    pil_rgb = Image.fromarray(filled, "RGB")
    pil_rgb = ImageEnhance.Contrast(pil_rgb).enhance(boost)
    pil_rgb = ImageEnhance.Color(pil_rgb).enhance(boost)
    q = pil_rgb.quantize(colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert("RGB")
    q_arr = np.array(q)
    out = np.zeros((arr.shape[0], arr.shape[1], 4), dtype=np.uint8)
    out[:, :, :3] = q_arr
    out[:, :, 3] = np.where(mask, 255, 0).astype(np.uint8)
    if add_outline:
        padded = np.pad(mask, 1, mode="constant", constant_values=False)
        interior = padded[1:-1, 1:-1] & padded[:-2, 1:-1] & padded[2:, 1:-1] & padded[1:-1, :-2] & padded[1:-1, 2:]
        edge = mask & ~interior
        lum = 0.299 * out[:, :, 0] + 0.587 * out[:, :, 1] + 0.114 * out[:, :, 2]
        bright_edge = edge & (lum > 68)
        out[bright_edge, 0] = (out[bright_edge, 0] * 0.30).astype(np.uint8)
        out[bright_edge, 1] = (out[bright_edge, 1] * 0.28).astype(np.uint8)
        out[bright_edge, 2] = (out[bright_edge, 2] * 0.28).astype(np.uint8)
    return Image.fromarray(out, "RGBA")


def find_components(alpha: np.ndarray, thresh: int = 32, min_area: int = 100):
    h, w = alpha.shape
    scale = 4
    sm = np.array(Image.fromarray((alpha >= thresh).astype(np.uint8) * 255).resize((max(1, w // scale), max(1, h // scale)), Image.Resampling.BOX)) > 10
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
                if area >= min_area:
                    fx0 = max(0, x0 * scale - 4)
                    fy0 = max(0, y0 * scale - 4)
                    fx1 = min(w, (x1 + 1) * scale + 4)
                    fy1 = min(h, (y1 + 1) * scale + 4)
                    ys, xs = np.where(alpha[fy0:fy1, fx0:fx1] >= thresh)
                    if len(xs) > 0:
                        boxes.append((fx0 + int(xs.min()), fy0 + int(ys.min()), fx0 + int(xs.max()) + 1, fy0 + int(ys.max()) + 1, area))
    return boxes


def make_seamless_h(img: Image.Image, blend_px: int = 40) -> Image.Image:
    arr = np.array(img.convert("RGB")).astype(np.float32)
    h, w, _ = arr.shape
    k = min(blend_px, w // 6)
    t = np.linspace(0.0, 1.0, k, dtype=np.float32)[None, :, None]
    out = arr[:, :w - k, :].copy()
    out[:, :k, :] = arr[:, w - k:, :] * (1.0 - t) + arr[:, :k, :] * t
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), "RGB").resize((w, h), Image.Resampling.NEAREST)


def make_seamless_2d(img: Image.Image, blend_frac: float = 0.10) -> Image.Image:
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


def process_all_worlds_with_depth_separation():
    # Per-biome subtle atmospheric haze (tint_rgb, bg_alpha, bg_sat, bg_con, mid_alpha, mid_sat, mid_con)
    veils = {
        1: ((128, 178, 224), 0.24, 0.78, 0.86, 0.16, 0.80, 0.86),  # Sunny Backyard -> soft sky depth
        2: ((74, 46, 62),    0.26, 0.74, 0.84, 0.20, 0.76, 0.84),  # Maple Hollow -> warm dusty twilight
        3: ((22, 26, 58),    0.18, 0.84, 0.88, 0.18, 0.82, 0.86),  # Starlight Roofs -> midnight indigo
        4: ((16, 28, 46),    0.20, 0.82, 0.86, 0.18, 0.82, 0.86),  # Burrow Caverns -> subterranean mist
        5: ((148, 165, 206), 0.24, 0.76, 0.85, 0.18, 0.78, 0.86),  # Bakery Town -> sunlit village haze
    }

    for n in (1, 2, 3, 4, 5):
        tint, bga, bgs, bgc, mida, mids, midc = veils[n]
        bg = Image.open(f"raw_assets/env/bg{n}.png").convert("RGB").resize((640, 480), Image.Resampling.BOX)
        bg = make_seamless_h(bg, blend_px=40)
        bg = veil_background(bg, tint, bga, bgs, bgc)
        quantize_rgb(bg, colors=48).save(f"public/assets/env/bg{n}.png")

        mid = Image.open(f"raw_assets/env/mid{n}.png").convert("RGBA").resize((640, 480), Image.Resampling.BOX)
        mid = veil_midground(mid, tint, mida, mids, midc)
        quantize_rgba_crisp(mid, colors=36, alpha_thresh=110, add_outline=False, boost=1.0).save(f"public/assets/env/mid{n}.png")
        print(f"Depth-separated bg{n}.png & mid{n}.png")

    # Process new tex/ledge/props for Worlds 4 & 5
    prop_specs = {
        4: [("crystal", 62), ("minepost", 82), ("burrowarch", 84)],
        5: [("clock", 90), ("breadcart", 64), ("well", 82)],
    }
    for n in (4, 5):
        tex = Image.open(f"raw_assets/env/tex{n}.png").convert("RGB")
        tex_s = make_seamless_2d(tex, blend_frac=0.10).resize((128, 128), Image.Resampling.BOX)
        quantize_rgb(tex_s, colors=32).save(f"public/assets/env/tex{n}.png")

        ledge = Image.open(f"raw_assets/env/ledge{n}.png").convert("RGBA")
        la = np.array(ledge)[:, :, 3]
        ys, xs = np.where(la >= 40)
        crop = ledge.crop((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))
        th = 32
        tw = max(96, int(round(crop.width * (th / crop.height))))
        ledge_s = crop.resize((tw, th), Image.Resampling.BOX)
        quantize_rgba_crisp(ledge_s, colors=32, alpha_thresh=110, add_outline=True, boost=1.14).save(f"public/assets/env/ledge{n}.png")

        props = Image.open(f"raw_assets/env/props{n}.png").convert("RGBA")
        boxes = find_components(np.array(props)[:, :, 3], thresh=32, min_area=180)
        boxes = sorted(sorted(boxes, key=lambda b: b[4], reverse=True)[:3], key=lambda b: b[0])
        assert len(boxes) == 3, f"Expected 3 props in world {n}, found {len(boxes)}"
        for (x0, y0, x1, y1, _), (pname, ph) in zip(boxes, prop_specs[n]):
            sub = props.crop((x0, y0, x1, y1))
            pw = max(12, int(round(sub.width * (ph / sub.height))))
            sub_s = sub.resize((pw, ph), Image.Resampling.BOX)
            quantize_rgba_crisp(sub_s, colors=32, alpha_thresh=115, add_outline=True, boost=1.08).save(f"public/assets/env/prop_{pname}.png")
            print(f"  World {n} prop_{pname}.png -> {pw}x{ph}")


def process_gizmos():
    im = Image.open("raw_assets/env/gizmos_sheet.png").convert("RGBA")
    arr = np.array(im)
    boxes = find_components(arr[:, :, 3], thresh=32, min_area=100)
    boxes = sorted(boxes, key=lambda b: b[4], reverse=True)[:8]
    mid_y = im.height / 2
    top = sorted([b for b in boxes if (b[1] + b[3]) / 2 < mid_y], key=lambda b: b[0])
    bot = sorted([b for b in boxes if (b[1] + b[3]) / 2 >= mid_y], key=lambda b: b[0])
    assert len(top) == 4 and len(bot) == 4, f"Expected 4+4 gizmos, got {len(top)}+{len(bot)}"

    specs = [
        (top[0], "dig_mound", (40, 26)),
        (top[1], "chili", (28, 30)),
        (top[2], "spiky_ball", (36, 40)),
        (top[3], "cracked_brick", (32, 32)),
        (bot[0], "awning", (88, 32)),
        (bot[1], "barrel", (30, 30)),
        (bot[2], "bone_ring", (30, 44)),
        (bot[3], "acorn", (16, 18)),
    ]
    for (x0, y0, x1, y1, _), name, (tw, th) in specs:
        sub = im.crop((x0, y0, x1, y1))
        if name in ("cracked_brick", "barrel"):
            rw, rh = tw, th
        elif name == "awning":
            rw, rh = tw, max(20, int(round(sub.height * (tw / sub.width))))
        else:
            rh = th
            rw = max(12, int(round(sub.width * (th / sub.height))))
        sub_s = sub.resize((rw, rh), Image.Resampling.BOX)
        quantize_rgba_crisp(sub_s, colors=28, alpha_thresh=115, add_outline=True, boost=1.14).save(f"public/assets/items/{name}.png")
        print(f"  Gizmo {name}.png -> {rw}x{rh}")


def process_static_enemy(src_path: str, name: str, frame_names: list[str], target_h: int, anchor_mode: str):
    im = Image.open(src_path).convert("RGBA")
    boxes = find_components(np.array(im)[:, :, 3], thresh=32, min_area=120)
    boxes = sorted(sorted(boxes, key=lambda b: b[4], reverse=True)[:len(frame_names)], key=lambda b: b[0])
    assert len(boxes) == len(frame_names), f"Expected {len(frame_names)} frames in {src_path}, got {len(boxes)}"

    ref_h = boxes[0][3] - boxes[0][1]
    scale = target_h / ref_h
    frames = []
    max_w = max_h = 0
    for x0, y0, x1, y1, _ in boxes:
        sub = im.crop((x0, y0, x1, y1))
        nw = max(12, int(round(sub.width * scale)))
        nh = max(12, int(round(sub.height * scale)))
        fq = quantize_rgba_crisp(sub.resize((nw, nh), Image.Resampling.BOX), colors=26, alpha_thresh=115, add_outline=True, boost=1.14)
        frames.append(fq)
        max_w = max(max_w, nw)
        max_h = max(max_h, nh)

    cw, ch = max_w + 4, max_h + 4
    ax = cw // 2
    ay = ch - 2 if anchor_mode == "bottom" else ch // 2
    strip = Image.new("RGBA", (cw * len(frames), ch), (0, 0, 0, 0))
    for i, fr in enumerate(frames):
        px = i * cw + (cw - fr.width) // 2
        py = ay - fr.height if anchor_mode == "bottom" else (ch - fr.height) // 2
        strip.alpha_composite(fr, (px, py))
    strip.save(f"public/assets/sprites/{name}.png")
    Path(f"public/assets/sprites/{name}_meta.json").write_text(json.dumps({
        "name": name, "cell": [cw, ch], "anchor": [ax, ay], "frames": frame_names,
    }, indent=2))
    print(f"Processed static enemy {name}.png -> {len(frames)} frames @ {cw}x{ch}")


if __name__ == "__main__":
    process_all_worlds_with_depth_separation()
    process_gizmos()
    process_static_enemy("raw_assets/enemies/wasp_sheet.png", "wasp", ["flap0", "flap1", "flap2", "dash"], target_h=30, anchor_mode="center")
    process_static_enemy("raw_assets/enemies/frog_sheet.png", "frog", ["idle", "crouch", "jump", "fall"], target_h=28, anchor_mode="bottom")
