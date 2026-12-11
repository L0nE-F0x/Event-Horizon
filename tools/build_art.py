#!/usr/bin/env python3
"""
Master build script for all Event Horizon Nano Banana 3 pixel-art assets.
Copies raw generations, processes them through pixel_pipeline.py, packs
unified atlases, builds PWA/OG icons, and generates QA contact sheets.
"""

import os
import shutil
from pathlib import Path
from PIL import Image, ImageEnhance
import numpy as np

from pixel_pipeline import (
    remove_chroma_bg,
    crisp_pixel_resize,
    trim_and_place,
    make_seamless_tile,
    slice_char_sheet,
    slice_grid_sheet,
    make_contact_sheet,
)

BRAIN = Path("/home/lonefox/.gemini/antigravity-cli/brain/91d53d6b-a76f-4669-b259-13bbc136c973")
RAW = Path("/tmp/eh_art_raw")
ART = Path("assets/art")
ICONS_DIR = Path("assets/icons")
QA_DIR = Path("/tmp/eh_art_qa")

SOURCES = {
    "title_scene": "title_scene_1796988565950.jpg",
    "style_reference": "style_reference_v2_1796988590333.jpg",
    "tiles_ground": "terrain_tileset_4x3_v2_1796988680403.jpg",
    "tiles_walls": "wall_door_tileset_sheet_1796988841352.jpg",
    "buildings_1": "buildings_sheet_3x2_1796988971008.jpg",
    "buildings_2": "buildings_sheet_6x_final_1796988888885.jpg",
    "buildings_3": "buildings_sheet_landmarks_3x2_final_1796992993469.jpg",
    "props_nature": "wasteland_nature_camp_props_sheet_1796988834660.jpg",
    "props_tech": "cyberpunk_wasteland_props_sheet_v3_1796988896061.jpg",
    "props_interior": "cyberpunk_interior_props_sheet_v2_1796988872177.jpg",
    "props_interior_2": "cyberpunk_interior_furniture_sheet_v3_1796992961772.jpg",
    "props_decals": "ground_decals_sprite_sheet_6x3_1796992909991.jpg",
    "sprite_hero": "drifter_spritesheet_4x4_v2_1796988674769.jpg",
    "sprite_rook": "rook_spritesheet_v3_1796988912084.jpg",
    "sprite_armored": "wasteland_warden_spritesheet_v2_1796988898038.jpg",
    "sprite_robed": "echo_monk_spritesheet_v2_1796988900353.jpg",
    "sprite_ragged": "wasteland_scavenger_spritesheet_v2_1796988885418.jpg",
    "sprite_corporate": "corporate_exec_spritesheet_v2_1796988902231.jpg",
    "sprite_glitch": "holographic_anomaly_spritesheet_1796988874576.jpg",
    "sprites_enemies": "enemy_creature_spritesheet_4x3_v3_1796988962147.jpg",
    "sprites_wildlife": "wasteland_wildlife_sheet_1796988914506.jpg",
    "portraits_1": "character_dialogue_portraits_4x3_1796988919430.jpg",
    "portraits_2": "character_dialogue_portraits_sheet2_1796988903101.jpg",
    "icons": "rpg_item_icons_16x_sheet_1796988902628.jpg",
}


def slice_cells(path, cols, rows, inset=0.02):
    raw = Image.open(path).convert("RGBA")
    rw, rh = raw.size
    sx, sy = rw / cols, rh / rows
    cells = []
    for r in range(rows):
        for c in range(cols):
            x0 = int(round(c * sx + sx * inset))
            y0 = int(round(r * sy + sy * inset))
            x1 = int(round((c + 1) * sx - sx * inset))
            y1 = int(round((r + 1) * sy - sy * inset))
            cells.append((r, c, raw.crop((x0, y0, x1, y1))))
    return cells


def build_portraits(raw_path, out_path, cell_size=96):
    sheet = Image.new("RGBA", (4 * cell_size, 3 * cell_size), (0, 0, 0, 255))
    for r, c, cell in slice_cells(raw_path, 4, 3, inset=0.02):
        # Center-crop square
        w, h = cell.size
        side = min(w, h)
        sq = cell.crop(((w - side) // 2, (h - side) // 2, (w + side) // 2, (h + side) // 2))
        px = sq.convert("RGB").resize((cell_size, cell_size), Image.Resampling.BOX)
        px = ImageEnhance.Sharpness(px).enhance(1.18)
        px = px.quantize(colors=64, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert("RGBA")
        sheet.paste(px, (c * cell_size, r * cell_size))
    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path)
    return sheet


def build_ground_tiles(raw_path, out_path, cell_size=64):
    """
    Builds the 4x3 ground tileset with per-tile seamless tuning:
    - Organic biomes (grass, dirt, sand, swamp, water, road, anomaly): strong
      vignette flattening + wide 12px cosine wrap -> zero plaid seams!
    - Stone/concrete (city, ruins): balanced flattening + 5px wrap.
    - Structured panels (floor, cable, dock): gentle flattening + 2px wrap so
      metal panel joints stay crisp and aligned.
    """
    sheet = Image.new("RGBA", (4 * cell_size, 3 * cell_size), (0, 0, 0, 255))
    # Per (row, col) tuning: (inset, blend_px, flatten, n_colors)
    tuning = {
        (0, 0): (0.055, 14, 0.94, 38),  # GRASS
        (0, 1): (0.045, 12, 0.90, 38),  # DIRT
        (0, 2): (0.045, 12, 0.88, 38),  # SAND
        (0, 3): (0.045, 12, 0.88, 38),  # SWAMP
        (1, 0): (0.045, 12, 0.85, 38),  # WATER
        (1, 1): (0.045, 10, 0.88, 38),  # ROAD
        (1, 2): (0.055, 11, 0.92, 40),  # CITY concrete (eliminates vertical edge grout stripe!)
        (1, 3): (0.025, 2,  0.35, 40),  # FLOOR metal panels
        (2, 0): (0.035, 6,  0.80, 40),  # RUINS paving
        (2, 1): (0.040, 10, 0.78, 42),  # ANOMALY hex cracks
        (2, 2): (0.020, 2,  0.25, 42),  # CABLE conduit floor
        (2, 3): (0.025, 2,  0.35, 38),  # DOCK planks
    }
    raw = Image.open(raw_path).convert("RGBA")
    rw, rh = raw.size
    sx, sy = rw / 4, rh / 3
    for r in range(3):
        for c in range(4):
            inset, bp, flat, ncol = tuning[(r, c)]
            x0 = int(round(c * sx + sx * inset))
            y0 = int(round(r * sy + sy * inset))
            x1 = int(round((c + 1) * sx - sx * inset))
            y1 = int(round((r + 1) * sy - sy * inset))
            cell = raw.crop((x0, y0, x1, y1))
            tile = make_seamless_tile(cell, size=cell_size, n_colors=ncol, blend_px=bp, flatten=flat)
            sheet.paste(tile, (c * cell_size, r * cell_size))
    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path)
    return sheet


def build_walls(raw_path, out_path, cell_size=32):
    sheet = Image.new("RGBA", (4 * cell_size, 2 * cell_size), (0, 0, 0, 255))
    for r, c, cell in slice_cells(raw_path, 4, 2, inset=0.025):
        w, h = cell.size
        side = min(w, h)
        sq = cell.crop(((w - side) // 2, (h - side) // 2, (w + side) // 2, (h + side) // 2))
        px = sq.convert("RGB").resize((cell_size, cell_size), Image.Resampling.BOX)
        px = ImageEnhance.Sharpness(px).enhance(1.2)
        px = px.quantize(colors=40, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).convert("RGBA")
        sheet.paste(px, (c * cell_size, r * cell_size))
    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path)
    return sheet


def build_buildings(raw_path, out_path, cw=128, ch=96):
    sheet = Image.new("RGBA", (3 * cw, 2 * ch), (0, 0, 0, 0))
    for r, c, cell in slice_cells(raw_path, 3, 2, inset=0.015):
        cleaned = remove_chroma_bg(cell, mode="green", interior_holes=True)
        placed = trim_and_place(cleaned, cw, ch, align="bottom", margin=1, n_colors=56)
        sheet.paste(placed, (c * cw, r * ch))
    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path)
    return sheet


def build_props_outdoor(nature_path, tech_path, out_path, cw=64, ch=64):
    # Pack 6 nature props (row 0) + 12 tech props (rows 1-2) into 6x3 sheet of 64x64
    sheet = Image.new("RGBA", (6 * cw, 3 * ch), (0, 0, 0, 0))

    # Auto-detect exact clean horizontal split row in nature sheet (trees extend past 50%!)
    nat_raw = Image.open(nature_path).convert("RGBA")
    nat_clean = remove_chroma_bg(nat_raw, mode="magenta", interior_holes=True)
    nat_alpha = np.array(nat_clean)[:, :, 3]
    row_counts = (nat_alpha > 0).sum(axis=1)
    h, w = nat_alpha.shape
    # Search middle band [45%..72%] for the cleanest empty separator row
    band = row_counts[int(h * 0.45):int(h * 0.72)]
    split_y = int(h * 0.45) + int(np.argmin(band))
    sx = w / 3
    nat_cells = []
    for r_bounds in ((0, split_y), (split_y, h)):
        y0, y1 = r_bounds
        for c in range(3):
            x0 = int(round(c * sx))
            x1 = int(round((c + 1) * sx))
            nat_cells.append(nat_clean.crop((x0, y0, x1, y1)))

    for idx, cleaned in enumerate(nat_cells):
        placed = trim_and_place(cleaned, cw, ch, align="bottom", margin=1, n_colors=48)
        sheet.paste(placed, (idx * cw, 0))

    tech_cells = slice_cells(tech_path, 4, 3, inset=0.01)
    for idx, (_, _, cell) in enumerate(tech_cells):
        cleaned = remove_chroma_bg(cell, mode="green", interior_holes=True)
        # Keep fine chain-link mesh wires crisp on fence (idx=11); trim white halo cleanly on neon sign (idx=6)
        if idx == 6:
            # Trim bright low-saturation white anti-alias halo pixels around outer boundary of neon sign
            arr = np.array(cleaned, dtype=np.uint8)
            a = arr[:, :, 3] > 0
            pad = np.pad(a, 1, mode="constant", constant_values=False)
            outer = a & ~(pad[:-2, 1:-1] & pad[2:, 1:-1] & pad[1:-1, :-2] & pad[1:-1, 2:])
            bright_white = (arr[:, :, 0] > 190) & (arr[:, :, 1] > 190) & (arr[:, :, 2] > 190)
            arr[outer & bright_white, 3] = 0
            cleaned = Image.fromarray(arr, "RGBA")
        ath = 68 if idx == 11 else (152 if idx == 6 else 128)
        placed = trim_and_place(cleaned, cw, ch, align="bottom", margin=1, n_colors=48, alpha_thresh=ath)
        row = 1 + (idx // 6)
        col = idx % 6
        sheet.paste(placed, (col * cw, row * ch))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path)
    return sheet


def build_props_interior(raw_path, out_path, cw=48, ch=48):
    sheet = Image.new("RGBA", (4 * cw, 3 * ch), (0, 0, 0, 0))
    for idx, (r, c, cell) in enumerate(slice_cells(raw_path, 4, 3, inset=0.01)):
        cleaned = remove_chroma_bg(cell, mode="green", interior_holes=True)
        placed = trim_and_place(cleaned, cw, ch, align="bottom", margin=1, n_colors=48)
        sheet.paste(placed, (c * cw, r * ch))
    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path)
    return sheet


def build_props_decals(raw_path, out_path, cw=48, ch=48):
    sheet = Image.new("RGBA", (6 * cw, 3 * ch), (0, 0, 0, 0))
    for r, c, cell in slice_cells(raw_path, 6, 3, inset=0.015):
        cleaned = remove_chroma_bg(cell, mode="green", tol=64.0, interior_holes=True)
        # Strip any residual bright neon-lime fringe specks on grass/pebble/fern/reed decals
        arr = np.array(cleaned, dtype=np.float32)
        if r == 0:
            g_ex = arr[:, :, 1] - np.maximum(arr[:, :, 0], arr[:, :, 2])
            lime_speck = (arr[:, :, 3] > 0) & (g_ex > 42) & (arr[:, :, 1] > 148)
            arr[lime_speck, 3] = 0.0
            # Softly warm/desaturate remaining bright chartreuse border pixels
            near_lime = (arr[:, :, 3] > 0) & (g_ex > 24) & (arr[:, :, 1] > 130)
            arr[:, :, 1] = np.where(near_lime, arr[:, :, 1] - (g_ex - 20) * 0.65, arr[:, :, 1])
            cleaned = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGBA")
        align = "bottom" if (r == 2 and c >= 4) or (r == 0 and c == 5) else "center"
        ath = 78 if (r == 0 and c in (3, 5)) else (142 if (r == 1 and c == 5) else 132)
        placed = trim_and_place(cleaned, cw, ch, align=align, margin=1, n_colors=44, alpha_thresh=ath)
        sheet.paste(placed, (c * cw, r * ch))
    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path)
    return sheet


def build_enemies(raw_path, out_path, cw=64, ch=64):
    # 4x3 grid: 6 creatures x 2 frames each, uniform scale per pair!
    raw = Image.open(raw_path).convert("RGBA")
    rw, rh = raw.size
    sx, sy = rw / 4, rh / 3
    sheet = Image.new("RGBA", (4 * cw, 3 * ch), (0, 0, 0, 0))
    for r in range(3):
        for pair in range(2):
            c0 = pair * 2
            pair_imgs = []
            for dc in (0, 1):
                c = c0 + dc
                cell = raw.crop((int(c * sx), int(r * sy), int((c + 1) * sx), int((r + 1) * sy)))
                cleaned = remove_chroma_bg(cell, mode="magenta", interior_holes=True)
                bbox = cleaned.getbbox()
                pair_imgs.append(cleaned.crop(bbox) if bbox else None)
            heights = [im.height for im in pair_imgs if im is not None]
            widths = [im.width for im in pair_imgs if im is not None]
            if not heights:
                continue
            scale = min((ch - 4) / max(heights), (cw - 4) / max(widths))
            for dc, cropped in enumerate(pair_imgs):
                if cropped is None:
                    continue
                nw = max(1, int(round(cropped.width * scale)))
                nh = max(1, int(round(cropped.height * scale)))
                res = crisp_pixel_resize(cropped, nw, nh, n_colors=48)
                ox = (cw - nw) // 2
                oy = ch - 2 - nh
                sheet.paste(res, ((c0 + dc) * cw + ox, r * ch + oy), res)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path)
    return sheet


def build_wildlife(raw_path, out_path, cw=32, ch=32):
    sheet = Image.new("RGBA", (4 * cw, 2 * ch), (0, 0, 0, 0))
    for r, c, cell in slice_cells(raw_path, 4, 2, inset=0.01):
        cleaned = remove_chroma_bg(cell, mode="magenta", interior_holes=True)
        placed = trim_and_place(cleaned, cw, ch, align="bottom", margin=1, n_colors=40)
        sheet.paste(placed, (c * cw, r * ch))
    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path)
    return sheet


def build_icons(raw_path, out_path, cw=32, ch=32):
    sheet = Image.new("RGBA", (4 * cw, 4 * ch), (0, 0, 0, 0))
    for r, c, cell in slice_cells(raw_path, 4, 4, inset=0.01):
        cleaned = remove_chroma_bg(cell, mode="green", interior_holes=True)
        placed = trim_and_place(cleaned, cw, ch, align="center", margin=1, n_colors=40)
        sheet.paste(placed, (c * cw, r * ch))
    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path)
    return sheet


def build_pwa_icons(title_path):
    ICONS_DIR.mkdir(parents=True, exist_ok=True)
    im = Image.open(title_path).convert("RGB")
    # OG image 1200x630 cleanly cropped from 1344x756 title vista
    target_ratio = 1200 / 630
    w, h = im.size
    new_h = int(w / target_ratio)
    top = max(0, (h - new_h) // 2)
    og = im.crop((0, top, w, top + new_h)).resize((1200, 630), Image.Resampling.LANCZOS)
    og.save(ICONS_DIR / "og-image.png", optimize=True)

    # Square icon focused around the Singularity Spire + Drifter on the right-center
    sq = im.crop((w - h, 0, w, h))
    for sz, fname in [
        (512, "icon-512x512.png"),
        (192, "icon-192x192.png"),
        (180, "apple-touch-icon.png"),
        (32, "favicon-32x32.png"),
        (16, "favicon-16x16.png"),
    ]:
        sq.resize((sz, sz), Image.Resampling.LANCZOS).save(ICONS_DIR / fname, optimize=True)
    sq.resize((32, 32), Image.Resampling.LANCZOS).save(ICONS_DIR / "favicon.ico", format="ICO", sizes=[(16, 16), (32, 32)])


def main():
    RAW.mkdir(parents=True, exist_ok=True)
    QA_DIR.mkdir(parents=True, exist_ok=True)

    # Copy all raw Nano Banana 3 files into rebuild/assets/raw
    for key, fname in SOURCES.items():
        src = BRAIN / fname
        if not src.exists():
            raise FileNotFoundError(f"Missing generated file for {key}: {src}")
        shutil.copy2(src, RAW / f"{key}.jpg")

    # 1. Title scene WebP + PWA icons
    title_im = Image.open(RAW / "title_scene.jpg").convert("RGB")
    title_im.save(ART / "title_scene.webp", "WEBP", quality=92, method=6)
    build_pwa_icons(RAW / "title_scene.jpg")

    # 2. Ground tiles & walls
    tiles_ground = build_ground_tiles(RAW / "tiles_ground.jpg", ART / "tiles/tiles_ground.png", 64)
    tiles_walls = build_walls(RAW / "tiles_walls.jpg", ART / "tiles/tiles_walls.png", 32)

    # 3. Buildings (18 bespoke 2.5D structures & landmarks!)
    b1 = build_buildings(RAW / "buildings_1.jpg", ART / "buildings/buildings_1.png", 128, 96)
    b2 = build_buildings(RAW / "buildings_2.jpg", ART / "buildings/buildings_2.png", 128, 96)
    b3 = build_buildings(RAW / "buildings_3.jpg", ART / "buildings/buildings_3.png", 128, 96)

    # 4. Props & Walkable Ground Decals
    p_out = build_props_outdoor(RAW / "props_nature.jpg", RAW / "props_tech.jpg",
                                ART / "props/props_outdoor.png", 64, 64)
    p_in = build_props_interior(RAW / "props_interior.jpg", ART / "props/props_interior.png", 48, 48)
    p_in2 = build_props_interior(RAW / "props_interior_2.jpg", ART / "props/props_interior_2.png", 48, 48)
    p_dec = build_props_decals(RAW / "props_decals.jpg", ART / "props/props_decals.png", 48, 48)

    # 5. Characters (all uniform height 64x48)
    char_sheets = {}
    for key in ["sprite_hero", "sprite_rook", "sprite_armored", "sprite_robed",
                "sprite_ragged", "sprite_corporate", "sprite_glitch"]:
        sh = slice_char_sheet(str(RAW / f"{key}.jpg"), 4, 4, 64, 48,
                              bg_mode="green", n_colors=48, crop_inset=0.0)
        sh.save(ART / f"sprites/{key}.png")
        char_sheets[key] = sh

    # 6. Enemies & Wildlife
    enemies = build_enemies(RAW / "sprites_enemies.jpg", ART / "sprites/sprites_enemies.png", 64, 64)
    wildlife = build_wildlife(RAW / "sprites_wildlife.jpg", ART / "sprites/sprites_wildlife.png", 32, 32)

    # 7. Portraits & Icons
    port1 = build_portraits(RAW / "portraits_1.jpg", ART / "portraits/portraits_1.png", 96)
    port2 = build_portraits(RAW / "portraits_2.jpg", ART / "portraits/portraits_2.png", 96)
    icons = build_icons(RAW / "icons.jpg", ART / "icons/icons.png", 32, 32)

    # 8. Visual QA Contact Sheets
    make_contact_sheet([("buildings_1", b1), ("buildings_2", b2), ("buildings_3", b3)], str(QA_DIR / "qa_buildings.png"), scale=2, cols=1)
    make_contact_sheet([("props_outdoor", p_out), ("props_interior", p_in), ("props_interior_2", p_in2), ("props_decals", p_dec)], str(QA_DIR / "qa_props.png"), scale=2, cols=1)
    make_contact_sheet([("tiles_walls", tiles_walls), ("sprites_enemies", enemies),
                        ("sprites_wildlife", wildlife), ("icons", icons)], str(QA_DIR / "qa_misc.png"), scale=2, cols=2)
    make_contact_sheet([(k, v) for k, v in char_sheets.items()], str(QA_DIR / "qa_chars.png"), scale=2, cols=2)
    make_contact_sheet([("portraits_1", port1), ("portraits_2", port2)], str(QA_DIR / "qa_portraits.png"), scale=2, cols=1)

    # 3x3 tiled seamless verification sheet for key biomes (grass, sand, city, anomaly)
    tile_previews = []
    for name, c, r in [("grass_3x3", 0, 0), ("dirt_3x3", 1, 0), ("city_3x3", 2, 1), ("anomaly_3x3", 1, 2)]:
        sub = tiles_ground.crop((c * 64, r * 64, (c + 1) * 64, (r + 1) * 64))
        grid = Image.new("RGBA", (192, 192))
        for gy in range(3):
            for gx in range(3):
                grid.paste(sub, (gx * 64, gy * 64))
        tile_previews.append((name, grid))
    make_contact_sheet(tile_previews, str(QA_DIR / "qa_tiles_seamless.png"), scale=2, cols=2)

    # Print total mastered size budget
    total_bytes = sum(p.stat().st_size for p in ART.rglob("*") if p.is_file())
    print(f"SUCCESS: Mastered all 19 Nano Banana 3 pixel-art assets ({total_bytes / 1024:.1f} KB total)!")
    for p in sorted(ART.rglob("*")):
        if p.is_file():
            im = Image.open(p)
            print(f"  {p.relative_to(ART)}: {im.size} ({p.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
