#!/usr/bin/env python3
"""
Event Horizon — Nano Banana 3 Pixel-Art Mastering Pipeline
Converts raw high-res Nano Banana 3 pixel-art generations into razor-sharp,
halo-free, grid-aligned, palette-harmonized spritesheets, tilesets, buildings,
portraits, and icons, plus zoomed visual QA contact sheets.
"""

import argparse
import json
import math
import os
from collections import deque
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageEnhance


def remove_chroma_bg(img: Image.Image, mode: str = "auto", tol: float = 72.0,
                     interior_holes: bool = True) -> Image.Image:
    """
    Flood-fill background removal from borders + optional interior chroma holes,
    followed by edge color-despill so sprites have zero green/magenta halos.
    mode: 'green' (#00ff00), 'magenta' (#ff00ff), 'white', 'black', or 'auto' (samples corners).
    """
    rgba = img.convert("RGBA")
    arr = np.array(rgba, dtype=np.float32)
    h, w, _ = arr.shape
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]

    if mode == "auto":
        # Sample 4 corner 8x8 patches
        patches = [
            arr[:8, :8, :3],
            arr[:8, -8:, :3],
            arr[-8:, :8, :3],
            arr[-8:, -8:, :3],
        ]
        bg = np.median(np.concatenate([p.reshape(-1, 3) for p in patches], axis=0), axis=0)
        if bg[1] > 160 and bg[0] < 120 and bg[2] < 120:
            mode = "green"
        elif bg[0] > 160 and bg[2] > 160 and bg[1] < 120:
            mode = "magenta"
        elif bg.mean() > 220:
            mode = "white"
        elif bg.mean() < 35:
            mode = "black"
        else:
            mode = "corner"
    else:
        bg = np.array([0, 255, 0], dtype=np.float32) if mode == "green" else \
             np.array([255, 0, 255], dtype=np.float32) if mode == "magenta" else \
             np.array([255, 255, 255], dtype=np.float32) if mode == "white" else \
             np.array([0, 0, 0], dtype=np.float32)

    if mode == "green":
        # Strong green screen detector: green dominates both red and blue
        g_excess = g - np.maximum(r, b)
        is_bg_cand = (g_excess > 32) & (g > 95)
        soft_fringe = (g_excess > 12) & (g > 70)
    elif mode == "magenta":
        m_excess = np.minimum(r, b) - g
        is_bg_cand = (m_excess > 32) & (r > 95) & (b > 95)
        soft_fringe = (m_excess > 12) & (r > 70) & (b > 70)
    elif mode == "white":
        dist = np.sqrt((r - 255)**2 + (g - 255)**2 + (b - 255)**2)
        sat = np.maximum(np.maximum(r, g), b) - np.minimum(np.minimum(r, g), b)
        is_bg_cand = (dist < tol) & (sat < 26)
        soft_fringe = (dist < tol * 1.4) & (sat < 35)
    elif mode == "black":
        dist = np.sqrt(r**2 + g**2 + b**2)
        is_bg_cand = dist < tol * 0.65
        soft_fringe = dist < tol
    else:
        dist = np.sqrt((r - bg[0])**2 + (g - bg[1])**2 + (b - bg[2])**2)
        is_bg_cand = dist < tol
        soft_fringe = dist < tol * 1.35

    # BFS flood fill from all border pixels matching candidate
    bg_mask = np.zeros((h, w), dtype=bool)
    q = deque()
    for x in range(w):
        if is_bg_cand[0, x]:
            bg_mask[0, x] = True
            q.append((0, x))
        if is_bg_cand[h - 1, x]:
            bg_mask[h - 1, x] = True
            q.append((h - 1, x))
    for y in range(h):
        if is_bg_cand[y, 0] and not bg_mask[y, 0]:
            bg_mask[y, 0] = True
            q.append((y, 0))
        if is_bg_cand[y, w - 1] and not bg_mask[y, w - 1]:
            bg_mask[y, w - 1] = True
            q.append((y, w - 1))

    while q:
        cy, cx = q.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h and 0 <= nx < w and not bg_mask[ny, nx] and is_bg_cand[ny, nx]:
                bg_mask[ny, nx] = True
                q.append((ny, nx))

    # Also clear obvious interior neon chroma holes (e.g., between legs, pipes, cables, rebar)
    # Threshold (g > 170 and excess > 70) strictly targets pure neon #00FF00 without touching olive moss/plants!
    if interior_holes and mode in ("green", "magenta"):
        if mode == "green":
            strict_hole = (g - np.maximum(r, b) > 65) & (g > 155)
        else:
            strict_hole = (np.minimum(r, b) - g > 65) & (r > 155) & (b > 155)
        # Seed BFS from strict interior neon pixels so soft anti-aliased edges inside pockets also clear cleanly
        hy, hx = np.where(strict_hole & (~bg_mask))
        for y0, x0 in zip(hy.tolist(), hx.tolist()):
            if not bg_mask[y0, x0]:
                bg_mask[y0, x0] = True
                q.append((y0, x0))
        while q:
            cy, cx = q.popleft()
            for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                if 0 <= ny < h and 0 <= nx < w and not bg_mask[ny, nx] and is_bg_cand[ny, nx]:
                    bg_mask[ny, nx] = True
                    q.append((ny, nx))

    # Dilate bg_mask by 1px to catch immediate soft fringe pixels
    padded = np.pad(bg_mask, 1, mode="edge")
    neighbor_bg = (
        padded[:-2, 1:-1] | padded[2:, 1:-1] |
        padded[1:-1, :-2] | padded[1:-1, 2:] |
        padded[:-2, :-2] | padded[:-2, 2:] |
        padded[2:, :-2] | padded[2:, 2:]
    )
    fringe_cut = (~bg_mask) & neighbor_bg & soft_fringe
    bg_mask |= fringe_cut

    # Despill any remaining green/magenta spill on edge pixels
    out = arr.copy()
    out[bg_mask, 3] = 0.0

    # Expand neighbor check for 2px despill zone
    padded2 = np.pad(bg_mask, 2, mode="edge")
    near_bg = np.zeros((h, w), dtype=bool)
    for dy in range(-2, 3):
        for dx in range(-2, 3):
            near_bg |= padded2[2 + dy:2 + dy + h, 2 + dx:2 + dx + w]

    despill_mask = (~bg_mask) & near_bg
    if mode == "green":
        cap = np.maximum(out[:, :, 0], out[:, :, 2])
        excess = np.maximum(0.0, out[:, :, 1] - cap)
        out[:, :, 1] = np.where(despill_mask, out[:, :, 1] - excess * 0.92, out[:, :, 1])
    elif mode == "magenta":
        cap = out[:, :, 1]
        r_ex = np.maximum(0.0, out[:, :, 0] - cap)
        b_ex = np.maximum(0.0, out[:, :, 2] - cap)
        out[:, :, 0] = np.where(despill_mask, out[:, :, 0] - r_ex * 0.75, out[:, :, 0])
        out[:, :, 2] = np.where(despill_mask, out[:, :, 2] - b_ex * 0.75, out[:, :, 2])

    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), "RGBA")


def crisp_pixel_resize(img: Image.Image, target_w: int, target_h: int,
                       n_colors: int = 48, alpha_thresh: int = 128,
                       sharpness: float = 1.25) -> Image.Image:
    """
    Downsamples high-res AI pixel art to exact logical pixel dimensions with
    premultiplied-alpha area averaging, subtle crisp sharpening, adaptive palette
    snapping (preserves crisp pixel-art shading), and hard binary alpha.
    """
    rgba = img.convert("RGBA")
    arr = np.array(rgba, dtype=np.float32)
    alpha = arr[:, :, 3:4] / 255.0

    # Premultiply RGB so transparent pixels never bleed black/green/white into edges
    premult = np.concatenate([arr[:, :, :3] * alpha, arr[:, :, 3:4]], axis=2)
    pm_img = Image.fromarray(np.clip(premult, 0, 255).astype(np.uint8), "RGBA")

    # Box filter averages logical pixel blocks cleanly without ringing halos
    down = pm_img.resize((target_w, target_h), Image.Resampling.BOX)
    d_arr = np.array(down, dtype=np.float32)
    da = d_arr[:, :, 3]
    valid = da > 8.0

    # Un-premultiply RGB cleanly
    rgb = np.zeros((target_h, target_w, 3), dtype=np.float32)
    for c in range(3):
        rgb[:, :, c] = np.where(valid, d_arr[:, :, c] * 255.0 / np.maximum(da, 1.0), 0.0)

    rgb_img = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), "RGB")
    if sharpness != 1.0:
        rgb_img = ImageEnhance.Sharpness(rgb_img).enhance(sharpness)

    # Quantize only opaque foreground pixels to keep palette super tight and clean
    if n_colors and n_colors > 0:
        # Use Pillow's fast octree/mediancut quantization on RGB
        q_img = rgb_img.quantize(colors=n_colors, method=Image.Quantize.MEDIANCUT,
                                 dither=Image.Dither.NONE).convert("RGB")
        rgb_final = np.array(q_img, dtype=np.uint8)
    else:
        rgb_final = np.array(rgb_img, dtype=np.uint8)

    final_alpha = np.where(da >= alpha_thresh, 255, 0).astype(np.uint8)
    out = np.dstack([rgb_final, final_alpha])
    # Zero out fully transparent RGB for smaller PNG compression
    out[final_alpha == 0] = [0, 0, 0, 0]
    return Image.fromarray(out, "RGBA")


def trim_and_place(sprite: Image.Image, out_w: int, out_h: int,
                   align: str = "bottom", margin: int = 1,
                   n_colors: int = 44, alpha_thresh: int = 128) -> Image.Image:
    """
    Trims transparent padding around a high-res extracted sprite, downsamples it
    preserving aspect ratio to fit inside (out_w - 2*margin, out_h - 2*margin),
    and anchors it cleanly (bottom-center for characters/props, center for icons).
    """
    rgba = sprite.convert("RGBA")
    bbox = rgba.getbbox()
    if not bbox:
        return Image.new("RGBA", (out_w, out_h), (0, 0, 0, 0))
    cropped = rgba.crop(bbox)
    cw, ch = cropped.size
    max_w = max(1, out_w - margin * 2)
    max_h = max(1, out_h - margin * 2)
    scale = min(max_w / cw, max_h / ch)
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))
    resized = crisp_pixel_resize(cropped, nw, nh, n_colors=n_colors, alpha_thresh=alpha_thresh)

    canvas = Image.new("RGBA", (out_w, out_h), (0, 0, 0, 0))
    ox = (out_w - nw) // 2
    if align == "bottom":
        oy = out_h - margin - nh
    elif align == "top":
        oy = margin
    else:
        oy = (out_h - nh) // 2
    canvas.paste(resized, (ox, oy), resized)
    return canvas


def make_seamless_tile(img: Image.Image, size: int = 32, n_colors: int = 32,
                       blend_px: int = 10, flatten: float = 0.85) -> Image.Image:
    """
    Converts a raw terrain tile image into a crisp size x size pixel-art tile
    with low-frequency illumination flattening (eliminates AI grid vignette plaid!)
    and smooth cosine toroidal edge wrapping so large fields tile seamlessly.
    """
    rgb = img.convert("RGB")
    # Crop centered square if needed
    w, h = rgb.size
    side = min(w, h)
    left = (w - side) // 2
    top = (h - side) // 2
    rgb = rgb.crop((left, top, left + side, top + side))

    # Downsample first to logical pixel grid
    tile = rgb.resize((size, size), Image.Resampling.BOX)
    arr = np.array(tile, dtype=np.float32)

    # 1. High-pass low-frequency brightness flattening (removes dark cell-border vignette!)
    if flatten > 0.0:
        # Pad toroidally before blurring so edges don't artificially bias the blur
        pad = max(8, size // 4)
        padded = np.pad(arr, ((pad, pad), (pad, pad), (0, 0)), mode="reflect")
        blur_im = Image.fromarray(np.clip(padded, 0, 255).astype(np.uint8), "RGB")
        blur_im = blur_im.filter(ImageFilter.GaussianBlur(radius=max(6.0, size * 0.16)))
        blur_arr = np.array(blur_im, dtype=np.float32)[pad:pad + size, pad:pad + size, :]
        # Flatten luminance deviation uniformly across R,G,B to preserve hue saturation
        lum = 0.299 * blur_arr[:, :, 0] + 0.587 * blur_arr[:, :, 1] + 0.114 * blur_arr[:, :, 2]
        mean_lum = float(lum.mean())
        delta = (lum - mean_lum) * flatten
        arr = arr - delta[:, :, None]
        arr = np.clip(arr, 0.0, 255.0)

    # 2. Smooth cosine toroidal edge wrap across opposing boundaries
    if blend_px > 0:
        bp = min(blend_px, size // 3)
        out = arr.copy()
        for i in range(bp):
            # Cosine ease: 0.5 right on seam (i=0), smoothly tapering to 0 at i=bp
            t = 0.25 * (1.0 + math.cos(math.pi * (i + 0.5) / bp))
            left_col = arr[:, i, :]
            right_col = arr[:, size - 1 - i, :]
            out[:, i, :] = left_col * (1.0 - t) + right_col * t
            out[:, size - 1 - i, :] = right_col * (1.0 - t) + left_col * t
        arr2 = out.copy()
        for i in range(bp):
            t = 0.25 * (1.0 + math.cos(math.pi * (i + 0.5) / bp))
            top_row = arr2[i, :, :]
            bot_row = arr2[size - 1 - i, :, :]
            out[i, :, :] = top_row * (1.0 - t) + bot_row * t
            out[size - 1 - i, :, :] = bot_row * (1.0 - t) + top_row * t
        arr = out

    tile = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB")
    tile = ImageEnhance.Sharpness(tile).enhance(1.16)

    if n_colors and n_colors > 0:
        tile = tile.quantize(colors=n_colors, method=Image.Quantize.MEDIANCUT,
                             dither=Image.Dither.NONE).convert("RGB")
    return tile.convert("RGBA")


def slice_char_sheet(raw_path: str, cols: int, rows: int,
                     cell_w: int = 64, cell_h: int = 48,
                     bg_mode: str = "green", n_colors: int = 48,
                     margin_bottom: int = 1, crop_inset: float = 0.01) -> Image.Image:
    """
    Slices a cols x rows character sprite sheet using ONE uniform scale factor
    computed from the median sprite height so wide attack/scarf poses never shrink
    the character's body height between frames.
    """
    raw = Image.open(raw_path).convert("RGBA")
    rw, rh = raw.size
    step_x = rw / cols
    step_y = rh / rows

    cleaned_cells = []
    heights = []
    for r in range(rows):
        for c in range(cols):
            x0 = int(round(c * step_x + step_x * crop_inset))
            y0 = int(round(r * step_y + step_y * crop_inset))
            x1 = int(round((c + 1) * step_x - step_x * crop_inset))
            y1 = int(round((r + 1) * step_y - step_y * crop_inset))
            cell = raw.crop((x0, y0, x1, y1))
            cleaned = remove_chroma_bg(cell, mode=bg_mode)
            bbox = cleaned.getbbox()
            if bbox:
                cropped = cleaned.crop(bbox)
                heights.append(cropped.height)
                cleaned_cells.append((r, c, cropped))
            else:
                cleaned_cells.append((r, c, None))

    if not heights:
        return Image.new("RGBA", (cols * cell_w, rows * cell_h), (0, 0, 0, 0))

    ref_h = float(np.median(heights))
    target_body_h = float(cell_h - margin_bottom - 3)
    uniform_scale = target_body_h / max(1.0, ref_h)

    sheet = Image.new("RGBA", (cols * cell_w, rows * cell_h), (0, 0, 0, 0))
    for r, c, cropped in cleaned_cells:
        if cropped is None:
            continue
        scale = min(uniform_scale, (cell_w - 2) / cropped.width, (cell_h - margin_bottom - 1) / cropped.height)
        nw = max(1, int(round(cropped.width * scale)))
        nh = max(1, int(round(cropped.height * scale)))
        resized = crisp_pixel_resize(cropped, nw, nh, n_colors=n_colors)
        ox = (cell_w - nw) // 2
        oy = cell_h - margin_bottom - nh
        sheet.paste(resized, (c * cell_w + ox, r * cell_h + oy), resized)
    return sheet


def slice_grid_sheet(raw_path: str, cols: int, rows: int,
                     cell_w: int, cell_h: int,
                     bg_mode: str = "auto", align: str = "bottom",
                     n_colors: int = 44, margin: int = 1,
                     crop_inset: float = 0.04,
                     is_tile: bool = False) -> Image.Image:
    """
    Slices a raw cols x rows Nano Banana 3 grid into a mastered crisp sheet
    of dimensions (cols * cell_w, rows * cell_h).
    """
    raw = Image.open(raw_path).convert("RGBA")
    rw, rh = raw.size
    step_x = rw / cols
    step_y = rh / rows

    sheet = Image.new("RGBA", (cols * cell_w, rows * cell_h), (0, 0, 0, 0))
    for r in range(rows):
        for c in range(cols):
            x0 = int(round(c * step_x + step_x * crop_inset))
            y0 = int(round(r * step_y + step_y * crop_inset))
            x1 = int(round((c + 1) * step_x - step_x * crop_inset))
            y1 = int(round((r + 1) * step_y - step_y * crop_inset))
            cell = raw.crop((x0, y0, x1, y1))
            if is_tile:
                processed = make_seamless_tile(cell, size=cell_w, n_colors=n_colors)
            else:
                cleaned = remove_chroma_bg(cell, mode=bg_mode)
                processed = trim_and_place(cleaned, cell_w, cell_h, align=align,
                                           margin=margin, n_colors=n_colors)
            sheet.paste(processed, (c * cell_w, r * cell_h))
    return sheet


def make_contact_sheet(items: list[tuple[str, Image.Image]], out_path: str,
                       scale: int = 3, cols: int = 4, bg_dark=(22, 27, 36)):
    """
    Renders a zoomed nearest-neighbor QA contact sheet showing every sprite/tile
    at `scale`x zoom on both subtle checkerboard and dark wasteland ground.
    """
    if not items:
        return
    max_w = max(im.width for _, im in items) * scale
    max_h = max(im.height for _, im in items) * scale
    pad = 16
    label_h = 20
    cell_w = max_w + pad * 2
    cell_h = max_h + pad * 2 + label_h
    rows = math.ceil(len(items) / cols)

    canvas = Image.new("RGB", (cols * cell_w, rows * cell_h), bg_dark)
    draw = ImageDraw.Draw(canvas)

    for idx, (label, im) in enumerate(items):
        r = idx // cols
        c = idx % cols
        ox = c * cell_w + pad
        oy = r * cell_h + pad + label_h

        # Draw subtle pixel checkerboard behind sprite bounds
        zw, zh = im.width * scale, im.height * scale
        ck = 8
        for cy in range(0, zh, ck):
            for cx in range(0, zw, ck):
                col = (34, 42, 54) if ((cx // ck + cy // ck) % 2 == 0) else (26, 32, 42)
                draw.rectangle([ox + cx, oy + cy, ox + min(cx + ck, zw) - 1, oy + min(cy + ck, zh) - 1], fill=col)

        zoomed = im.resize((zw, zh), Image.Resampling.NEAREST)
        canvas.paste(zoomed, (ox, oy), zoomed if zoomed.mode == "RGBA" else None)
        draw.rectangle([ox - 1, oy - 1, ox + zw, oy + zh], outline=(60, 80, 96))
        draw.text((c * cell_w + pad, r * cell_h + 6), f"{label} ({im.width}x{im.height})", fill=(180, 235, 225))

    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    canvas.save(out_path)


def make_tiling_qa(tile: Image.Image, out_path: str, scale: int = 2):
    """Creates a 3x3 tiled preview at `scale`x zoom to verify seamless edges."""
    tw, th = tile.size
    grid = Image.new("RGBA", (tw * 3, th * 3))
    for y in range(3):
        for x in range(3):
            grid.paste(tile, (x * tw, y * th))
    zoomed = grid.resize((tw * 3 * scale, th * 3 * scale), Image.Resampling.NEAREST)
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    zoomed.save(out_path)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description="Event Horizon Pixel Art Mastering Tool")
    sub = p.add_subparsers(dest="cmd", required=True)

    s_sheet = sub.add_parser("sheet")
    s_sheet.add_argument("input")
    s_sheet.add_argument("output")
    s_sheet.add_argument("--cols", type=int, required=True)
    s_sheet.add_argument("--rows", type=int, required=True)
    s_sheet.add_argument("--cw", type=int, required=True)
    s_sheet.add_argument("--ch", type=int, required=True)
    s_sheet.add_argument("--bg", default="auto")
    s_sheet.add_argument("--align", default="bottom")
    s_sheet.add_argument("--colors", type=int, default=44)
    s_sheet.add_argument("--inset", type=float, default=0.04)
    s_sheet.add_argument("--tile", action="store_true")
    s_sheet.add_argument("--char", action="store_true")
    s_sheet.add_argument("--qa", default=None)

    s_single = sub.add_parser("single")
    s_single.add_argument("input")
    s_single.add_argument("output")
    s_single.add_argument("--w", type=int, required=True)
    s_single.add_argument("--h", type=int, required=True)
    s_single.add_argument("--bg", default="auto")
    s_single.add_argument("--align", default="bottom")
    s_single.add_argument("--colors", type=int, default=56)
    s_single.add_argument("--opaque", action="store_true")

    args = p.parse_args()
    if args.cmd == "sheet":
        if args.char:
            res = slice_char_sheet(args.input, args.cols, args.rows, args.cw, args.ch,
                                   bg_mode=args.bg, n_colors=args.colors, crop_inset=args.inset)
        else:
            res = slice_grid_sheet(args.input, args.cols, args.rows, args.cw, args.ch,
                                   bg_mode=args.bg, align=args.align, n_colors=args.colors,
                                   crop_inset=args.inset, is_tile=args.tile)
        os.makedirs(os.path.dirname(args.output), exist_ok=True)
        res.save(args.output)
        if args.qa:
            make_contact_sheet([(Path(args.output).stem, res)], args.qa, scale=3, cols=1)
        print(f"Saved mastered sheet {args.output} ({res.size})")
    elif args.cmd == "single":
        raw = Image.open(args.input).convert("RGBA")
        if args.opaque:
            res = crisp_pixel_resize(raw, args.w, args.h, n_colors=args.colors, alpha_thresh=0)
        else:
            cleaned = remove_chroma_bg(raw, mode=args.bg)
            res = trim_and_place(cleaned, args.w, args.h, align=args.align, n_colors=args.colors)
        os.makedirs(os.path.dirname(args.output), exist_ok=True)
        res.save(args.output)
        print(f"Saved mastered sprite {args.output} ({res.size})")
