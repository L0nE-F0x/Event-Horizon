// ============================================================
// Event Horizon — HD-Pixel-Art 2.5D Canvas Renderer
// Offscreen chunk-cached seamless ground + Y-sorted 2.5D buildings/props/actors
// Dynamic colored lighting + crisp nearest-neighbor pixel scaling
// ============================================================
import { TILE_PX, GROUND, PROP, DECAL } from '../config/constants.js';
import { drawHull, drawTrail, drawSurvey } from './FieldEffects.js';
import { LightingSystem } from './LightingSystem.js';

// Exact atlas coordinates matching tools/build_art.py
// tiles_ground.png: 4 cols x 3 rows, each 64x64 (2x2 seamless macro-tile of 32x32)
const GROUND_ATLAS = {
    [GROUND.GRASS]:   [0, 0],
    [GROUND.DIRT]:    [1, 0],
    [GROUND.SAND]:    [2, 0],
    [GROUND.SWAMP]:   [3, 0],
    [GROUND.WATER]:   [0, 1],
    [GROUND.ROAD]:    [1, 1],
    [GROUND.CITY]:    [2, 1],
    [GROUND.FLOOR]:   [3, 1],
    [GROUND.RUINS]:   [0, 2],
    [GROUND.ANOMALY]: [1, 2],
    [GROUND.CABLE]:   [2, 2],
    [GROUND.DOCK]:    [3, 2],
};

// tiles_walls.png: 4 cols x 2 rows, each 32x32
const WALL_ATLAS = {
    [PROP.WALL_COMPOUND]:  [0, 0],
    [PROP.WALL_RUINS]:     [1, 0],
    [PROP.WALL_CITY]:      [2, 0],
    [PROP.DOOR]:           [3, 0],
    [PROP.SECRET_WALL]:    [0, 1],
    [PROP.WALL_BARRICADE]: [3, 1],
};

function isSolidWallProp(pid) {
    return pid === PROP.WALL_COMPOUND || pid === PROP.WALL_RUINS ||
        pid === PROP.WALL_CITY || pid === PROP.WALL_BARRICADE || pid === PROP.SECRET_WALL;
}

// buildings_1.png, buildings_2.png & buildings_3.png: 3 cols x 2 rows, each 128x96
export const BUILDING_ATLAS = {
    hab:            { sheet: 'buildings_1', col: 0, row: 0, glow: [255, 195, 110] },
    astro:          { sheet: 'buildings_1', col: 1, row: 0, glow: [70, 225, 245] },
    hydro:          { sheet: 'buildings_1', col: 2, row: 0, glow: [185, 105, 255] },
    shrine:         { sheet: 'buildings_1', col: 0, row: 1, glow: [232, 72, 184] },
    gatehouse:      { sheet: 'buildings_1', col: 1, row: 1, glow: [255, 150, 70] },
    cantina:        { sheet: 'buildings_1', col: 2, row: 1, glow: [255, 175, 85] },
    clinic:         { sheet: 'buildings_2', col: 0, row: 0, glow: [245, 95, 110] },
    workshop:       { sheet: 'buildings_2', col: 1, row: 0, glow: [255, 145, 65] },
    corp:           { sheet: 'buildings_2', col: 2, row: 0, glow: [95, 195, 255] },
    ruin:           { sheet: 'buildings_2', col: 0, row: 1, glow: [130, 180, 155] },
    vault:          { sheet: 'buildings_2', col: 1, row: 1, glow: [90, 235, 220] },
    nodeZero:       { sheet: 'buildings_2', col: 2, row: 1, glow: [185, 90, 255] },
    gatehouse_pass: { sheet: 'buildings_3', col: 0, row: 0, glow: [255, 175, 75], northGlow: [46, 242, 214] },
    watertower:     { sheet: 'buildings_3', col: 1, row: 0, glow: [75, 220, 245] },
    bazaar:         { sheet: 'buildings_3', col: 2, row: 0, glow: [240, 130, 200] },
    watchtower:     { sheet: 'buildings_3', col: 0, row: 1, glow: [255, 175, 80] },
    dropship:       { sheet: 'buildings_3', col: 1, row: 1, glow: [60, 235, 245] },
    chapel:         { sheet: 'buildings_3', col: 2, row: 1, glow: [255, 195, 95] },
};

// props_decals.png: 6 cols x 3 rows, each 48x48 (walkable ground & floor dressings!)
const DECAL_ATLAS = {
    [DECAL.GRASS_TUFT]:       [0, 0],
    [DECAL.FERN]:             [1, 0],
    [DECAL.PEBBLES]:          [2, 0],
    [DECAL.DESERT_SCRUB]:     [3, 0],
    [DECAL.MOSS_LOG]:         [4, 0],
    [DECAL.SWAMP_REEDS]:      [5, 0],
    [DECAL.ASPHALT_CRACK]:    [0, 1],
    [DECAL.PUDDLE]:           [1, 1],
    [DECAL.HAZARD_STRIPE]:    [2, 1],
    [DECAL.CABLES]:           [3, 1],
    [DECAL.SCRAP_DEBRIS]:     [4, 1],
    [DECAL.SCORCH_MARK]:      [5, 1],
    [DECAL.FLOOR_GRATE]:      [0, 2],
    [DECAL.WOVEN_RUG]:        [1, 2],
    [DECAL.HALL_MAT]:         [2, 2],
    [DECAL.ACCESS_HATCH]:     [3, 2],
    [DECAL.ANOMALY_CRYSTALS]: [4, 2],
};

// props_outdoor.png: 6 cols x 3 rows, each 64x64
const OUTDOOR_PROP_ATLAS = {
    [PROP.TREE_PINE]:     { col: 0, row: 0, w: 64, h: 64, scale: 1.15, shadow: 0.9 },
    [PROP.DEAD_TREE]:     { col: 2, row: 0, w: 64, h: 64, scale: 1.05, shadow: 0.75 },
    [PROP.ROCK_MOSS]:     { col: 3, row: 0, w: 64, h: 64, scale: 0.78, shadow: 0.8 },
    [PROP.ROCK_SAND]:     { col: 4, row: 0, w: 64, h: 64, scale: 0.78, shadow: 0.8 },
    [PROP.TENT]:          { col: 5, row: 0, w: 64, h: 64, scale: 1.05, shadow: 1.0 },
    [PROP.CAMPFIRE]:      { col: 0, row: 1, w: 64, h: 64, scale: 0.72, animCols: 3, light: [255, 155, 60, 4.6, 1.05] },
    [PROP.MONOLITH]:      { col: 3, row: 1, w: 64, h: 64, scale: 1.12, shadow: 0.85, light: [85, 235, 225, 3.4, 0.72] },
    [PROP.SMALL_RUIN]:    { col: 4, row: 1, w: 64, h: 64, scale: 0.98, shadow: 0.9 },
    [PROP.WRECKAGE]:      { col: 5, row: 1, w: 64, h: 64, scale: 1.22, shadow: 1.1 },
    [PROP.NEON_SIGN]:     { col: 0, row: 2, w: 64, h: 64, scale: 0.95, shadow: 0.45, light: [235, 75, 195, 3.6, 0.88] },
    [PROP.VENDOR_STALL]:  { col: 1, row: 2, w: 64, h: 64, scale: 1.08, shadow: 1.0, light: [255, 185, 100, 2.8, 0.55] },
    [PROP.CRATE]:         { col: 2, row: 2, w: 64, h: 64, scale: 0.76, shadow: 0.7 },
    [PROP.CRATE_OPEN]:    { col: 3, row: 2, w: 64, h: 64, scale: 0.76, shadow: 0.7 },
    [PROP.BROKEN_DRONE]:  { col: 4, row: 2, w: 64, h: 64, scale: 0.78, shadow: 0.7, light: [255, 75, 75, 2.0, 0.45] },
    [PROP.DRONE_SALVAGED]:{ col: 4, row: 2, w: 64, h: 64, scale: 0.72, shadow: 0.6, dim: true },
    [PROP.FENCE]:         { col: 5, row: 2, w: 64, h: 64, scale: 0.65, shadow: 0.5 },
};

// props_interior.png & props_interior_2.png: 4 cols x 3 rows, each 48x48
const INTERIOR_PROP_ATLAS = {
    [PROP.TERMINAL_HAB]:    { sheet: 'props_interior',   col: 0, row: 0, scale: 0.96, light: [55, 235, 215, 2.8, 0.72] },
    [PROP.TERMINAL_PUBLIC]: { sheet: 'props_interior',   col: 2, row: 2, scale: 0.96, light: [55, 235, 215, 2.8, 0.72] },
    [PROP.BED]:             { sheet: 'props_interior',   col: 1, row: 0, scale: 1.00 },
    [PROP.KITCHEN]:         { sheet: 'props_interior',   col: 2, row: 0, scale: 0.98, light: [255, 150, 75, 2.1, 0.45] },
    [PROP.DESK]:            { sheet: 'props_interior',   col: 3, row: 0, scale: 0.98, light: [255, 210, 125, 2.2, 0.48] },
    [PROP.TERRARIUM]:       { sheet: 'props_interior',   col: 0, row: 1, scale: 0.96, light: [255, 195, 100, 2.2, 0.52] },
    [PROP.SERVER]:          { sheet: 'props_interior',   col: 1, row: 1, scale: 1.04, light: [70, 210, 230, 2.0, 0.42] },
    [PROP.STARMAP]:         { sheet: 'props_interior',   col: 2, row: 1, scale: 1.22, light: [85, 215, 255, 4.2, 0.95] },
    [PROP.HYDRO_PLANT]:     { sheet: 'props_interior',   col: 3, row: 1, scale: 0.98, light: [185, 95, 255, 2.8, 0.65] },
    [PROP.HYDRO_WATER]:     { sheet: 'props_interior',   col: 0, row: 2, scale: 1.02, light: [70, 195, 235, 2.0, 0.4] },
    [PROP.ALTAR]:           { sheet: 'props_interior',   col: 1, row: 2, scale: 1.15, light: [232, 72, 184, 3.8, 0.88] },
    [PROP.GATE_CONSOLE]:    { sheet: 'props_interior',   col: 2, row: 2, scale: 1.00, light: [240, 85, 85, 2.5, 0.55] },
    [PROP.WASTE]:           { sheet: 'props_interior',   col: 3, row: 2, scale: 0.96, light: [85, 240, 210, 2.0, 0.45] },
    [PROP.SHOWER]:          { sheet: 'props_interior',   col: 0, row: 2, scale: 0.96, light: [85, 215, 240, 1.8, 0.35] },
    // Lived-in Furniture Pack 2
    [PROP.BAR_COUNTER]:     { sheet: 'props_interior_2', col: 0, row: 0, scale: 1.02, light: [255, 185, 95, 2.2, 0.42] },
    [PROP.CAFE_TABLE]:      { sheet: 'props_interior_2', col: 1, row: 0, scale: 1.02, light: [255, 200, 100, 2.4, 0.55] },
    [PROP.SHELF_RACK]:      { sheet: 'props_interior_2', col: 2, row: 0, scale: 1.04 },
    [PROP.MED_POD]:         { sheet: 'props_interior_2', col: 3, row: 0, scale: 1.06, light: [70, 235, 225, 2.8, 0.62] },
    [PROP.WEAPON_RACK]:     { sheet: 'props_interior_2', col: 0, row: 1, scale: 1.04, light: [70, 210, 245, 2.0, 0.38] },
    [PROP.SOFA]:            { sheet: 'props_interior_2', col: 1, row: 1, scale: 1.00 },
    [PROP.LOCKERS]:         { sheet: 'props_interior_2', col: 2, row: 1, scale: 1.04 },
    [PROP.WAR_TABLE]:       { sheet: 'props_interior_2', col: 3, row: 1, scale: 1.18, light: [60, 225, 255, 3.8, 0.85] },
    [PROP.BARREL_CRATE]:    { sheet: 'props_interior_2', col: 0, row: 2, scale: 0.96 },
    [PROP.JUKEBOX]:         { sheet: 'props_interior_2', col: 1, row: 2, scale: 1.04, light: [240, 115, 205, 3.2, 0.72] },
    [PROP.PLANTER_BOX]:     { sheet: 'props_interior_2', col: 2, row: 2, scale: 0.96, light: [255, 215, 115, 2.2, 0.45] },
    [PROP.BULKHEAD_PILLAR]: { sheet: 'props_interior_2', col: 3, row: 2, scale: 0.96 },
    [PROP.BOLLARD_LAMP]:    { sheet: 'props_decals',     col: 5, row: 2, scale: 0.82, light: [60, 235, 245, 3.0, 0.76] },
};

// icons.png: 4 cols x 4 rows, each 32x32
export const ICON_ATLAS = {
    data_core:     [0, 0],
    shard:         [1, 0],
    star_fragment: [2, 0],
    supply_cache:  [3, 0],
    scrap:         [0, 1],
    medkit:        [1, 1],
    emp:           [2, 1],
    frag:          [3, 1],
    ration:        [0, 2],
    stew:          [1, 2],
    jerky:         [2, 2],
    paste:         [3, 2],
    fruit:         [0, 3],
    bar:           [1, 3],
    implant:       [2, 3],
    pass:          [3, 3],
    // Items without a cell of their own borrow the closest-looking one
    filter:        [3, 0], // gear case — never the EMP grenade, which it sat beside in the pack
    booster:       [2, 3], // circuit chip
    echo_log:      [3, 3], // datapad
};

// sprites_enemies.png: 4 cols x 3 rows (64x64 each) -> 2 frames per creature
const ENEMY_ATLAS = {
    drone:  { col: 0, row: 0, scale: 0.92, light: [255, 70, 70, 2.2, 0.55] },
    mutant: { col: 2, row: 0, scale: 1.08 },
    raider: { col: 0, row: 1, scale: 1.02 },
    leech:  { col: 2, row: 1, scale: 0.98, light: [90, 245, 165, 2.2, 0.5] },
    wisp:   { col: 0, row: 2, scale: 0.95, light: [70, 225, 255, 3.2, 0.85] },
    stag:   { col: 2, row: 2, scale: 1.18, light: [95, 245, 195, 3.4, 0.78] },
};

// sprites_wildlife.png: 4 cols x 2 rows (32x32 each)
const WILDLIFE_ATLAS = {
    rat:      [0, 0],
    hare:     [1, 0],
    beetle:   [2, 0],
    crow:     [3, 0],
    fox:      [0, 1],
    moth:     [1, 1],
    lizard:   [2, 1],
    sinkhole: [3, 1],
};

const DIR_ROW = { down: 0, up: 1, left: 2, right: 3 };
const CHUNK_TILES = 16;

export class Renderer {
    constructor(canvas, assets) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d', { alpha: false });
        this.assets = assets;
        this.lighting = new LightingSystem();

        this.viewW = window.innerWidth;
        this.viewH = window.innerHeight;
        this.dpr = Math.min(window.devicePixelRatio || 1, 2);
        this.zoom = 2;
        this.tileScreenPx = TILE_PX * this.zoom;

        this.camX = 0;
        this.camY = 0;
        this.trauma = 0;
        this.time = 0;

        // Ground chunk cache keyed by `${mapId}:${cx},${cy}`
        this.chunkCache = new Map();
        this.lastMapId = null;

        this.visibleCampfires = [];
        this._drawQueue = [];
        this.resize('auto');
    }

    resize(zoomMode = 'auto') {
        this.viewW = window.innerWidth;
        this.viewH = window.innerHeight;
        this.dpr = Math.min(window.devicePixelRatio || 1, 2);
        const cw = Math.max(1, Math.round(this.viewW * this.dpr));
        const ch = Math.max(1, Math.round(this.viewH * this.dpr));
        // Reallocating the backing store is expensive: only do it when the size really changed
        // (settings changes call resize too, e.g. on every tick of a volume slider)
        if (this.canvas.width !== cw || this.canvas.height !== ch) {
            this.canvas.width = cw;
            this.canvas.height = ch;
        }
        this.canvas.style.width = `${this.viewW}px`;
        this.canvas.style.height = `${this.viewH}px`;

        // Pixel scale is chosen in whole DEVICE pixels per art pixel, so every art pixel is
        // drawn the same size and nothing crawls while the camera moves.
        const devW = this.viewW * this.dpr;
        const devH = this.viewH * this.dpr;
        let scale;
        if (zoomMode === '2x') scale = Math.max(1, Math.round(2 * this.dpr));
        else if (zoomMode === '3x') scale = Math.max(1, Math.round(3 * this.dpr));
        else {
            // Frame about 640 art pixels across and at least 320 down (20 x 10 tiles): 2x at 720p,
            // 3x at 1080p, 4x at 1440p. The height target sits under 16:9 because browser chrome
            // makes real windows shorter. Between sizes, round to the nearest whole scale,
            // leaning towards showing more world.
            const ideal = Math.min(devW / 640, devH / 320);
            scale = Math.max(1, Math.round(ideal - 0.05));
            // Never below the 1.5x (CSS) floor small windows always had, or portrait phones (where
            // width is the short side) would shrink the world to a third. Phones are dpr >= 2, so
            // the floor stays whole device pixels there; only small dpr-1 windows go fractional.
            const floor = 1.5 * this.dpr;
            if (scale < floor) scale = this.dpr >= 2 ? Math.ceil(floor - 0.01) : floor;
        }
        this.pixelScale = scale;
        this.zoom = scale / this.dpr;
        this.tileScreenPx = TILE_PX * this.zoom;
    }

    invalidateMapCache() {
        this.chunkCache.clear();
    }

    snapCamera(x, y) {
        this.camX = x;
        this.camY = y;
    }

    addTrauma(amount, screenShakeEnabled = true) {
        if (!screenShakeEnabled) return;
        this.trauma = Math.min(1.0, this.trauma + amount);
    }

    updateCamera(targetX, targetY, dt, map) {
        // Frame-rate independent exponential damping — zero jitter, always recenters
        const k = 1 - Math.exp(-10.5 * dt);
        this.camX += (targetX - this.camX) * k;
        this.camY += (targetY - this.camY) * k;

        // Clamp camera nicely inside small interiors so room stays centered
        const halfTilesW = (this.viewW / this.tileScreenPx) * 0.5;
        const halfTilesH = (this.viewH / this.tileScreenPx) * 0.5;
        if (map.width <= halfTilesW * 2) {
            this.camX = map.width * 0.5;
        } else {
            this.camX = Math.max(halfTilesW - 1, Math.min(map.width - halfTilesW + 1, this.camX));
        }
        if (map.height <= halfTilesH * 2) {
            this.camY = map.height * 0.5;
        } else {
            this.camY = Math.max(halfTilesH - 1, Math.min(map.height - halfTilesH + 1, this.camY));
        }

        if (this.trauma > 0) {
            this.trauma = Math.max(0, this.trauma - dt * 2.1);
        }
    }

    screenToWorld(screenX, screenY) {
        return {
            x: (screenX - this.viewW * 0.5) / this.tileScreenPx + this.camX,
            y: (screenY - this.viewH * 0.5) / this.tileScreenPx + this.camY,
        };
    }

    _getOrBuildChunk(map, cx, cy) {
        const key = `${map.id}:${cx},${cy}`;
        const cached = this.chunkCache.get(key);
        if (cached) return cached;

        // Cap cache size to keep GPU/tab memory small (a view needs at most ~12 chunks)
        if (this.chunkCache.size > 28) {
            const firstKey = this.chunkCache.keys().next().value;
            this.chunkCache.delete(firstKey);
        }

        const c = document.createElement('canvas');
        c.width = CHUNK_TILES * TILE_PX;
        c.height = CHUNK_TILES * TILE_PX;
        const gctx = c.getContext('2d');
        gctx.imageSmoothingEnabled = false;

        const groundImg = this.assets.get('tiles_ground');
        const decalImg = this.assets.get('props_decals');
        const x0 = cx * CHUNK_TILES;
        const y0 = cy * CHUNK_TILES;

        const naturalTone = {
            [GROUND.GRASS]: '#54642f',
            [GROUND.DIRT]: '#6c503a',
            [GROUND.SAND]: '#c7a46c',
            [GROUND.SWAMP]: '#2c4438',
            [GROUND.ANOMALY]: '#4e2778',
        };

        for (let ly = 0; ly < CHUNK_TILES; ly++) {
            const ty = y0 + ly;
            if (ty < 0 || ty >= map.height) continue;
            const row = map.ground[ty];
            const dRow = map.decals?.[ty];
            for (let lx = 0; lx < CHUNK_TILES; lx++) {
                const tx = x0 + lx;
                if (tx < 0 || tx >= map.width) continue;
                const gid = row[tx];
                const atlas = GROUND_ATLAS[gid] || [0, 0];
                const sx = atlas[0] * 64 + (tx & 1) * 32;
                const sy = atlas[1] * 64 + (ty & 1) * 32;
                const px = lx * TILE_PX;
                const py = ly * TILE_PX;
                if (groundImg) {
                    gctx.drawImage(groundImg, sx, sy, 32, 32, px, py, TILE_PX, TILE_PX);
                }

                const nN = ty > 0 ? map.ground[ty - 1][tx] : gid;
                const nS = ty < map.height - 1 ? map.ground[ty + 1][tx] : gid;
                const nW = tx > 0 ? map.ground[ty][tx - 1] : gid;
                const nE = tx < map.width - 1 ? map.ground[ty][tx + 1] : gid;

                // All-4-side organic water shoreline banks + pale foam glint!
                if (gid === GROUND.WATER) {
                    const isLand = (t) => t !== GROUND.WATER && t !== GROUND.DOCK;
                    if (isLand(nN)) {
                        gctx.fillStyle = 'rgba(10, 22, 34, 0.50)';
                        gctx.fillRect(px, py, TILE_PX, 4);
                        gctx.fillStyle = 'rgba(130, 220, 240, 0.28)';
                        gctx.fillRect(px, py + 4, TILE_PX, 2);
                    }
                    if (isLand(nS)) {
                        gctx.fillStyle = 'rgba(10, 22, 34, 0.42)';
                        gctx.fillRect(px, py + TILE_PX - 3, TILE_PX, 3);
                        gctx.fillStyle = 'rgba(130, 220, 240, 0.22)';
                        gctx.fillRect(px, py + TILE_PX - 5, TILE_PX, 2);
                    }
                    if (isLand(nW)) {
                        gctx.fillStyle = 'rgba(10, 22, 34, 0.44)';
                        gctx.fillRect(px, py, 3, TILE_PX);
                        gctx.fillStyle = 'rgba(130, 220, 240, 0.22)';
                        gctx.fillRect(px + 3, py, 2, TILE_PX);
                    }
                    if (isLand(nE)) {
                        gctx.fillStyle = 'rgba(10, 22, 34, 0.44)';
                        gctx.fillRect(px + TILE_PX - 3, py, 3, TILE_PX);
                        gctx.fillStyle = 'rgba(130, 220, 240, 0.22)';
                        gctx.fillRect(px + TILE_PX - 5, py, 2, TILE_PX);
                    }
                } else if (gid === GROUND.ROAD) {
                    // Organic frayed dirt/grass edges where asphalt meets natural ground (NO rectangular cutoffs!)
                    const drawHFringe = (nCol, atBottom) => {
                        gctx.fillStyle = nCol;
                        for (let i = 0; i < 8; i++) {
                            const h = 2 + (((tx * 7 + i * 13) & 3) === 0 ? 4 : ((tx + i) & 1) + 1);
                            gctx.fillRect(px + i * 4, atBottom ? py + TILE_PX - h : py, 4, h);
                        }
                    };
                    const drawVFringe = (nCol, atRight) => {
                        gctx.fillStyle = nCol;
                        for (let i = 0; i < 8; i++) {
                            const w = 2 + (((ty * 11 + i * 17) & 3) === 0 ? 4 : ((ty + i) & 1) + 1);
                            gctx.fillRect(atRight ? px + TILE_PX - w : px, py + i * 4, w, 4);
                        }
                    };
                    if (nN in naturalTone) drawHFringe(naturalTone[nN], false);
                    if (nS in naturalTone) drawHFringe(naturalTone[nS], true);
                    if (nW in naturalTone) drawVFringe(naturalTone[nW], false);
                    if (nE in naturalTone) drawVFringe(naturalTone[nE], true);
                } else if (gid === GROUND.FLOOR && !map.isInterior) {
                    // Subtle machined metallic walkway seam where courtyard floor plates meet city concrete
                    gctx.fillStyle = 'rgba(20, 28, 42, 0.32)';
                    if (nN === GROUND.CITY) gctx.fillRect(px, py, TILE_PX, 1);
                    if (nS === GROUND.CITY) gctx.fillRect(px, py + TILE_PX - 1, TILE_PX, 1);
                    if (nW === GROUND.CITY) gctx.fillRect(px, py, 1, TILE_PX);
                    if (nE === GROUND.CITY) gctx.fillRect(px + TILE_PX - 1, py, 1, TILE_PX);
                }

                // Organic biome-to-biome pixel fringes (eliminates square tile edges!)
                if (gid in naturalTone) {
                    const drawHFringe = (nCol, atBottom) => {
                        gctx.fillStyle = nCol;
                        for (let i = 0; i < 8; i++) {
                            const h = 2 + (((tx * 7 + i * 13) & 3) === 0 ? 3 : ((tx + i) & 1));
                            gctx.fillRect(px + i * 4, atBottom ? py + TILE_PX - h : py, 4, h);
                        }
                    };
                    const drawVFringe = (nCol, atRight) => {
                        gctx.fillStyle = nCol;
                        for (let i = 0; i < 8; i++) {
                            const w = 2 + (((ty * 11 + i * 17) & 3) === 0 ? 3 : ((ty + i) & 1));
                            gctx.fillRect(atRight ? px + TILE_PX - w : px, py + i * 4, w, 4);
                        }
                    };
                    if (nN !== gid && (nN in naturalTone) && nN > gid) drawHFringe(naturalTone[nN], false);
                    if (nS !== gid && (nS in naturalTone) && nS > gid) drawHFringe(naturalTone[nS], true);
                    if (nW !== gid && (nW in naturalTone) && nW > gid) drawVFringe(naturalTone[nW], false);
                    if (nE !== gid && (nE in naturalTone) && nE > gid) drawVFringe(naturalTone[nE], true);
                }

                // Bake walkable ground & interior floor decals cleanly into chunk cache (0 extra draw calls!)
                const did = dRow ? dRow[tx] : DECAL.NONE;
                if (did && did in DECAL_ATLAS && decalImg) {
                    const [dc, dr] = DECAL_ATLAS[did];
                    const inset = (did === DECAL.FLOOR_GRATE || did === DECAL.ACCESS_HATCH || did === DECAL.WOVEN_RUG || did === DECAL.HALL_MAT || did === DECAL.HAZARD_STRIPE) ? 0 : 1;
                    gctx.drawImage(decalImg, dc * 48, dr * 48, 48, 48, px - inset, py - inset, TILE_PX + inset * 2, TILE_PX + inset * 2);
                }
            }
        }

        this.chunkCache.set(key, c);
        return c;
    }

    render(map, state, entities, combat, particles, interactPrompt, dt) {
        this.time += dt;
        if (this.lastMapId !== map.id) {
            this.lastMapId = map.id;
            this.chunkCache.clear();
        }

        const ctx = this.ctx;
        ctx.save();
        ctx.scale(this.dpr, this.dpr);
        ctx.imageSmoothingEnabled = false;

        // Background void color (interiors vs outdoor horizon)
        const isIndoor = map.isInterior;
        ctx.fillStyle = map.biome === 'indoor_anomaly' ? '#120820' : '#080b12';
        ctx.fillRect(0, 0, this.viewW, this.viewH);

        if (isIndoor) {
            if (!this.hull || this.hull.width !== this.viewW || this.hull.height !== this.viewH) {
                this.hull = drawHull(this.viewW, this.viewH);
            }
            ctx.drawImage(this.hull, 0, 0);
        }

        // Trauma-squared screen shake (decays smoothly, zero drift!)
        let shakeX = 0, shakeY = 0;
        if (this.trauma > 0 && state.settings.screenShake && !state.settings.reducedMotion) {
            const s2 = this.trauma * this.trauma * 8;
            shakeX = Math.sin(this.time * 47.3) * s2;
            shakeY = Math.cos(this.time * 53.7) * s2;
        }

        const tsp = this.tileScreenPx;
        // Snap the camera to the pixel grid once, so ground, props and actors all round
        // the same way and never shimmer against each other while the camera eases
        const camX = Math.round((this.camX + shakeX / tsp) * tsp) / tsp;
        const camY = Math.round((this.camY + shakeY / tsp) * tsp) / tsp;
        const halfW = this.viewW * 0.5;
        const halfH = this.viewH * 0.5;

        const minTx = Math.max(0, Math.floor(camX - halfW / tsp) - 2);
        const maxTx = Math.min(map.width - 1, Math.ceil(camX + halfW / tsp) + 2);
        const minTy = Math.max(0, Math.floor(camY - halfH / tsp) - 2);
        const maxTy = Math.min(map.height - 1, Math.ceil(camY + halfH / tsp) + 3);

        // 1. PASS 1 — Cached Seamless Ground Chunks
        const minCx = Math.floor(minTx / CHUNK_TILES);
        const maxCx = Math.floor(maxTx / CHUNK_TILES);
        const minCy = Math.floor(minTy / CHUNK_TILES);
        const maxCy = Math.floor(maxTy / CHUNK_TILES);

        for (let cy = minCy; cy <= maxCy; cy++) {
            for (let cx = minCx; cx <= maxCx; cx++) {
                const chunk = this._getOrBuildChunk(map, cx, cy);
                const sx = Math.round((cx * CHUNK_TILES - camX) * tsp + halfW);
                const sy = Math.round((cy * CHUNK_TILES - camY) * tsp + halfH);
                ctx.drawImage(chunk, sx, sy, CHUNK_TILES * tsp, CHUNK_TILES * tsp);
            }
        }

        // 1b. Animated subtle shimmer on visible WATER, ANOMALY, CABLE tiles
        const waveTick = this.time * 2.4;
        for (let ty = minTy; ty <= maxTy; ty++) {
            const row = map.ground[ty];
            for (let tx = minTx; tx <= maxTx; tx++) {
                const gid = row[tx];
                if (gid === GROUND.WATER) {
                    const sx = Math.round((tx - camX) * tsp + halfW);
                    const sy = Math.round((ty - camY) * tsp + halfH);
                    const phase = Math.sin(waveTick + tx * 0.7 + ty * 0.5);
                    if (phase > 0.35) {
                        ctx.fillStyle = `rgba(120, 225, 245, ${((phase - 0.35) * 0.25).toFixed(2)})`;
                        const wx = sx + Math.round(((tx * 7 + Math.floor(waveTick * 3)) % 20) * this.zoom);
                        const wy = sy + Math.round(((ty * 11 + tx * 3) % 24) * this.zoom);
                        ctx.fillRect(wx, wy, Math.round(7 * this.zoom), Math.round(1.5 * this.zoom));
                    }
                } else if (gid === GROUND.ANOMALY) {
                    const pulse = 0.08 + 0.08 * Math.sin(this.time * 2.8 + tx * 0.4 + ty * 0.6);
                    const sx = Math.round((tx - camX) * tsp + halfW);
                    const sy = Math.round((ty - camY) * tsp + halfH);
                    ctx.fillStyle = `rgba(192, 100, 255, ${pulse.toFixed(3)})`;
                    ctx.fillRect(sx, sy, tsp, tsp);
                } else if (gid === GROUND.CABLE) {
                    const pulse = 0.08 + 0.07 * Math.sin(this.time * 3.8 + tx + ty);
                    const sx = Math.round((tx - camX) * tsp + halfW);
                    const sy = Math.round((ty - camY) * tsp + halfH);
                    ctx.fillStyle = `rgba(46, 242, 214, ${pulse.toFixed(3)})`;
                    ctx.fillRect(sx, sy, tsp, tsp);
                }
            }
        }

        const ox = halfW - camX * tsp, oy = halfH - camY * tsp;
        if (state.settings.showWaypoints && !state.settings.zeroHud) {
            drawTrail(ctx, this.nav, this.scanner.pulse, ox, oy, tsp, this.time, state.settings.reducedMotion);
        }

        // 2. PASS 2 — Collect Lighting & Y-Sorted 2.5D Render Queue
        this.lighting.clearLights();
        this.visibleCampfires.length = 0;
        const queue = this._drawQueue;
        queue.length = 0;

        // 2a. Bespoke 2.5D Buildings (tight grounded contact AO + threshold glow + pass-through north cue!)
        let nearbyBuildingLabel = null;
        if (map.buildings) {
            const pl = state.player;
            for (const b of map.buildings) {
                if (b.x + b.w < minTx - 2 || b.x > maxTx + 2 || b.y + b.h < minTy - 2 || b.y > maxTy + 2) continue;
                const def = BUILDING_ATLAS[b.style] || BUILDING_ATLAS.hab;
                const footY = b.y + b.h;
                const centerX = b.x + b.w * 0.5;
                const glow = def.glow || [255, 195, 110];
                const txScreen = Math.round((centerX - camX) * tsp + halfW);
                const tyScreen = Math.round((footY - camY) * tsp + halfH);
                const pulse = 0.22 + 0.08 * Math.sin(this.time * 2.6 + b.x);
                ctx.fillStyle = `rgba(${glow[0]}, ${glow[1]}, ${glow[2]}, ${pulse.toFixed(3)})`;
                ctx.fillRect(txScreen - Math.round(tsp * 0.48), tyScreen - Math.round(1 * this.zoom), Math.round(tsp * 0.96), Math.round(5 * this.zoom));

                // Pass-Through Gatehouse: draw unmistakable glowing cyan courtyard airlock entry chevron on NORTH side!
                if (b.isPassThrough) {
                    const nyScreen = Math.round((b.y - camY) * tsp + halfH);
                    const nGlow = def.northGlow || [46, 242, 214];
                    // Queued just after the building itself: drawn first, the roof covered it completely
                    queue.push({
                        sortY: footY - 0.04,
                        draw: () => {
                            ctx.fillStyle = `rgba(${nGlow[0]}, ${nGlow[1]}, ${nGlow[2]}, ${(0.24 + 0.08 * Math.sin(this.time * 3.2)).toFixed(3)})`;
                            ctx.fillRect(txScreen - Math.round(tsp * 0.65), nyScreen - Math.round(6 * this.zoom), Math.round(tsp * 1.3), Math.round(9 * this.zoom));
                            // Animated cyan down-chevron pointing straight into the north airlock
                            const bob = Math.sin(this.time * 4.0) * 2.5 * this.zoom;
                            ctx.fillStyle = 'rgba(46, 242, 214, 0.88)';
                            ctx.beginPath();
                            ctx.moveTo(txScreen - 6 * this.zoom, nyScreen - 12 * this.zoom + bob);
                            ctx.lineTo(txScreen + 6 * this.zoom, nyScreen - 12 * this.zoom + bob);
                            ctx.lineTo(txScreen, nyScreen - 5 * this.zoom + bob);
                            ctx.closePath();
                            ctx.fill();
                        },
                    });
                    this.lighting.addLight(txScreen, nyScreen - tsp * 0.15, tsp * 3.4, nGlow[0], nGlow[1], nGlow[2], 0.82);
                }

                queue.push({
                    sortY: footY - 0.05,
                    draw: () => {
                        const img = this.assets.get(def.sheet);
                        if (!img) return;
                        const dx = Math.round((b.x - camX) * tsp + halfW);
                        const drawW = Math.round(b.w * tsp);
                        const drawH = Math.round((b.h + 0.55) * tsp);
                        const footScreen = Math.round((footY - camY) * tsp + halfH);
                        // Anchor building base firmly down onto ground with subtle 2-layer tight contact AO shadow
                        const dy = footScreen - drawH + Math.round(3 * this.zoom);
                        ctx.fillStyle = 'rgba(4, 7, 14, 0.20)';
                        ctx.fillRect(dx + Math.round(drawW * 0.08), footScreen - Math.round(2 * this.zoom), Math.round(drawW * 0.84), Math.round(6 * this.zoom));
                        ctx.fillStyle = 'rgba(4, 7, 14, 0.30)';
                        ctx.fillRect(dx + Math.round(drawW * 0.12), footScreen - Math.round(1 * this.zoom), Math.round(drawW * 0.76), Math.round(3 * this.zoom));
                        ctx.drawImage(img, def.col * 128, def.row * 96, 128, 96, dx, dy, drawW, drawH);
                    },
                });
                if (def.glow) {
                    const lx = (centerX - camX) * tsp + halfW;
                    const ly = (footY - 0.15 - camY) * tsp + halfH;
                    this.lighting.addLight(lx, ly, tsp * 3.6, def.glow[0], def.glow[1], def.glow[2], 0.74);
                }
                // Show clean architectural nameplate directly over the doorway when approaching (either side on Gatehouse!)
                const distSouth = Math.hypot(pl.x - centerX, pl.y - (footY + 0.65));
                const distNorth = b.isPassThrough ? Math.hypot(pl.x - centerX, pl.y - (b.y - 0.55)) : 999;
                if (distNorth < 2.6 && (!nearbyBuildingLabel || distNorth < nearbyBuildingLabel.dist)) {
                    nearbyBuildingLabel = {
                        dist: distNorth,
                        x: centerX,
                        y: b.y - 0.85,
                        name: `${b.name} — AIRLOCK`,
                    };
                } else if (distSouth < 2.25 && (!nearbyBuildingLabel || distSouth < nearbyBuildingLabel.dist)) {
                    nearbyBuildingLabel = {
                        dist: distSouth,
                        x: centerX,
                        y: footY - 1.05,
                        name: b.name,
                    };
                }
            }
        }

        // 2b. Walls, Doors, Outdoor/Interior Props & Floor Pickups
        const wallImg = this.assets.get('tiles_walls');
        const outPropImg = this.assets.get('props_outdoor');
        const inPropImg = this.assets.get('props_interior');
        const iconsImg = this.assets.get('icons');

        for (let ty = minTy; ty <= maxTy; ty++) {
            const pRow = map.props[ty];
            for (let tx = minTx; tx <= maxTx; tx++) {
                const pid = pRow[tx];
                if (pid === PROP.NONE || pid === PROP.BUILDING_BLOCKER) continue;

                // Walls & Doors
                if (pid in WALL_ATLAS) {
                    const [wc, wr] = WALL_ATLAS[pid];
                    const isDoor = pid === PROP.DOOR;
                    const sx = Math.round((tx - camX) * tsp + halfW);
                    const sy = Math.round((ty - camY) * tsp + halfH);
                    if (isDoor) {
                        if (isIndoor) {
                            // Indoor exit airlock threshold + directional animated exit chevron on floor!
                            if (wallImg) {
                                ctx.drawImage(wallImg, 2 * 32, 1 * 32, 32, 32, sx, sy, tsp, tsp);
                            }
                            const bob = Math.sin(this.time * 4.2) * 2.5 * this.zoom;
                            const cx = sx + tsp * 0.5;
                            ctx.save();
                            if (ty === 0) {
                                // North airlock exit (Gatehouse -> Compound): upward cyan chevron!
                                const cy = sy + tsp + Math.round(8 * this.zoom) - bob;
                                ctx.fillStyle = 'rgba(46, 242, 214, 0.85)';
                                ctx.beginPath();
                                ctx.moveTo(cx - 5 * this.zoom, cy + 3 * this.zoom);
                                ctx.lineTo(cx + 5 * this.zoom, cy + 3 * this.zoom);
                                ctx.lineTo(cx, cy - 3 * this.zoom);
                                ctx.closePath();
                                ctx.fill();
                            } else {
                                // South exit airlock: downward chevron!
                                const cy = sy - Math.round(7 * this.zoom) + bob;
                                ctx.fillStyle = map.id === 'gatehouse' ? 'rgba(255, 195, 95, 0.88)' : 'rgba(46, 242, 214, 0.78)';
                                ctx.beginPath();
                                ctx.moveTo(cx - 5 * this.zoom, cy - 3 * this.zoom);
                                ctx.lineTo(cx + 5 * this.zoom, cy - 3 * this.zoom);
                                ctx.lineTo(cx, cy + 3 * this.zoom);
                                ctx.closePath();
                                ctx.fill();
                            }
                            ctx.restore();
                            this.lighting.addLight(sx + tsp * 0.5, sy + tsp * 0.5, tsp * 2.6, 255, 195, 105, 0.58);
                        }
                        // Outdoor building doors are painted directly on the bespoke 2.5D building sprites!
                    } else {
                        const southIsWall = (ty + 1 < map.height) && isSolidWallProp(map.props[ty + 1][tx]);
                        const westIsWall = (tx > 0) && isSolidWallProp(map.props[ty][tx - 1]);
                        const eastIsWall = (tx + 1 < map.width) && isSolidWallProp(map.props[ty][tx + 1]);
                        const isAnomObsidian = pid === PROP.WALL_RUINS && map.biome === 'indoor_anomaly';
                        queue.push({
                            sortY: ty + 0.96,
                            draw: () => {
                                if (!wallImg) return;
                                let c = wc, r = wr;
                                if (isAnomObsidian) { c = 1; r = 1; }
                                if (southIsWall && !isAnomObsidian && pid !== PROP.WALL_BARRICADE) {
                                    // Continuous architectural roof parapet for vertical side walls (eliminates stacked-shelf seams!)
                                    ctx.drawImage(wallImg, c * 32, r * 32, 32, 6, sx, sy, tsp, tsp);
                                    // Crisp bevel trim along exposed left/right edges
                                    const trim = Math.max(2, Math.round(2 * this.zoom));
                                    if (!westIsWall) {
                                        ctx.fillStyle = 'rgba(12, 18, 28, 0.55)';
                                        ctx.fillRect(sx, sy, trim, tsp);
                                        ctx.fillStyle = 'rgba(205, 225, 240, 0.16)';
                                        ctx.fillRect(sx + trim, sy, Math.max(1, Math.round(this.zoom)), tsp);
                                    }
                                    if (!eastIsWall) {
                                        ctx.fillStyle = 'rgba(12, 18, 28, 0.65)';
                                        ctx.fillRect(sx + tsp - trim, sy, trim, tsp);
                                    }
                                    // Subtle horizontal seam notch between parapet plates
                                    ctx.fillStyle = 'rgba(8, 12, 20, 0.28)';
                                    ctx.fillRect(sx + trim, sy, tsp - trim * 2, Math.max(1, Math.round(this.zoom)));
                                    return;
                                }
                                // Subtle shadow cast below exposed front-facing wall
                                if (!southIsWall) {
                                    ctx.fillStyle = 'rgba(5, 8, 16, 0.28)';
                                    ctx.fillRect(sx, sy + tsp - Math.round(2 * this.zoom), tsp, Math.round(5 * this.zoom));
                                }
                                ctx.drawImage(wallImg, c * 32, r * 32, 32, 32, sx, sy, tsp, tsp);
                            },
                        });
                    }
                    continue;
                }

                // Collectible Pickups (bobbing pixel icons with radiant glow!)
                if (pid === PROP.ITEM_CORE || pid === PROP.ITEM_SHARD || pid === PROP.ITEM_STAR ||
                    pid === PROP.ITEM_CACHE || pid === PROP.DESERT_LOG || pid === PROP.INTEL_PAD) {
                    const iconKey = pid === PROP.ITEM_CORE ? 'data_core'
                        : pid === PROP.ITEM_SHARD ? 'shard'
                        : pid === PROP.ITEM_STAR ? 'star_fragment'
                        : pid === PROP.ITEM_CACHE ? 'supply_cache'
                        : 'echo_log';
                    const [ic, ir] = ICON_ATLAS[iconKey];
                    const glowColor = pid === PROP.ITEM_SHARD ? [190, 110, 255]
                        : pid === PROP.ITEM_CORE ? [46, 242, 214]
                        : pid === PROP.ITEM_STAR ? [255, 195, 75]
                        : [120, 225, 255];
                    const lx = (tx + 0.5 - camX) * tsp + halfW;
                    const ly = (ty + 0.5 - camY) * tsp + halfH;
                    this.lighting.addLight(lx, ly, tsp * 2.5, glowColor[0], glowColor[1], glowColor[2], 0.85);
                    queue.push({
                        sortY: ty + 0.72,
                        draw: () => {
                            const bob = Math.sin(this.time * 3.8 + tx + ty) * 3.5 * this.zoom;
                            const drawSz = Math.round(28 * this.zoom);
                            // Soft shadow
                            ctx.fillStyle = 'rgba(0,0,0,0.38)';
                            ctx.beginPath();
                            ctx.ellipse(lx, ly + 8 * this.zoom, 9 * this.zoom, 4 * this.zoom, 0, 0, Math.PI * 2);
                            ctx.fill();
                            if (iconsImg) {
                                ctx.drawImage(iconsImg, ic * 32, ir * 32, 32, 32,
                                    Math.round(lx - drawSz * 0.5), Math.round(ly - drawSz * 0.65 + bob), drawSz, drawSz);
                            }
                        },
                    });
                    continue;
                }

                // Outdoor props
                if (pid in OUTDOOR_PROP_ATLAS) {
                    const pdef = OUTDOOR_PROP_ATLAS[pid];
                    let col = pdef.col;
                    let row = pdef.row;
                    // Vary pine vs oak tree deterministically by tile coordinate!
                    if (pid === PROP.TREE_PINE && ((tx * 17 + ty * 31) & 3) === 0) {
                        col = 1; row = 0;
                    }
                    if (pdef.animCols) {
                        col = pdef.col + (Math.floor(this.time * 7 + tx + ty) % pdef.animCols);
                    }
                    const cxPos = (tx + 0.5 - camX) * tsp + halfW;
                    const basePos = (ty + 0.94 - camY) * tsp + halfH;

                    if (pid === PROP.CAMPFIRE) {
                        this.visibleCampfires.push({ x: tx + 0.5, y: ty + 0.5 });
                    }
                    if (pdef.light) {
                        const [lr, lg, lb, lrad, lint] = pdef.light;
                        let flicker = 1.0;
                        if (pid === PROP.CAMPFIRE) flicker = 0.88 + Math.sin(this.time * 13 + tx) * 0.1 + Math.sin(this.time * 29 + ty) * 0.05;
                        else if (pid === PROP.NEON_SIGN) flicker = (Math.sin(this.time * 19 + tx * 7) > -0.92) ? 1.0 : 0.25;
                        this.lighting.addLight(cxPos, basePos - tsp * 0.4, tsp * lrad, lr, lg, lb, lint * flicker);
                    }

                    queue.push({
                        sortY: ty + 0.94,
                        draw: () => {
                            if (!outPropImg) return;
                            const dw = Math.round(pdef.w * pdef.scale * this.zoom);
                            const dh = Math.round(pdef.h * pdef.scale * this.zoom);
                            if (pdef.shadow) {
                                // Grounded two-tier contact shadow directly hugging roots/base (zero floating gap!)
                                ctx.fillStyle = 'rgba(5, 8, 15, 0.24)';
                                ctx.beginPath();
                                ctx.ellipse(cxPos, basePos - 1 * this.zoom, 17 * pdef.shadow * this.zoom, 6.5 * pdef.shadow * this.zoom, 0, 0, Math.PI * 2);
                                ctx.fill();
                                ctx.fillStyle = 'rgba(5, 8, 15, 0.36)';
                                ctx.beginPath();
                                ctx.ellipse(cxPos, basePos - 1.5 * this.zoom, 11 * pdef.shadow * this.zoom, 4 * pdef.shadow * this.zoom, 0, 0, Math.PI * 2);
                                ctx.fill();
                            }
                            if (pdef.dim) ctx.globalAlpha = 0.65;
                            ctx.drawImage(outPropImg, col * 64, row * 64, 64, 64,
                                Math.round(cxPos - dw * 0.5), Math.round(basePos - dh + 3 * this.zoom), dw, dh);
                            if (pdef.dim) ctx.globalAlpha = 1.0;
                        },
                    });
                    continue;
                }

                // Interior furniture, machinery & bollard path lamps (supports props_interior, props_interior_2 & props_decals!)
                if (pid in INTERIOR_PROP_ATLAS) {
                    const pdef = INTERIOR_PROP_ATLAS[pid];
                    const wallL = tx > 0 && isSolidWallProp(map.props[ty][tx - 1]);
                    const wallR = tx + 1 < map.width && isSolidWallProp(map.props[ty][tx + 1]);
                    const wallN = ty > 0 && isSolidWallProp(map.props[ty - 1][tx]);
                    const nudgeX = (wallL && !wallR ? 3.5 : (wallR && !wallL ? -3.5 : 0)) * this.zoom;
                    const nudgeY = (wallN ? 2.5 : 0) * this.zoom;
                    const cxPos = (tx + 0.5 - camX) * tsp + halfW + nudgeX;
                    const basePos = (ty + 0.94 - camY) * tsp + halfH + nudgeY;
                    const isAnomTerm = pid === PROP.TERMINAL_PUBLIC && map.biome === 'indoor_anomaly';
                    const sheetKey = isAnomTerm ? 'props_interior' : (pdef.sheet || 'props_interior');
                    const drawCol = isAnomTerm ? 1 : pdef.col;
                    const drawRow = isAnomTerm ? 1 : pdef.row;
                    if (pdef.light) {
                        const [lr, lg, lb, lrad, lint] = pdef.light;
                        this.lighting.addLight(cxPos, basePos - tsp * 0.45, tsp * lrad, lr, lg, lb, lint);
                    }
                    queue.push({
                        sortY: ty + 0.94,
                        draw: () => {
                            const sheetImg = this.assets.get(sheetKey);
                            if (!sheetImg) return;
                            const dw = Math.round(40 * pdef.scale * this.zoom);
                            const dh = Math.round(40 * pdef.scale * this.zoom);
                            // Tight grounded contact AO shadow directly hugging furniture base
                            ctx.fillStyle = 'rgba(4, 6, 12, 0.34)';
                            ctx.beginPath();
                            ctx.ellipse(cxPos, basePos - 1 * this.zoom, 13 * pdef.scale * this.zoom, 4.5 * this.zoom, 0, 0, Math.PI * 2);
                            ctx.fill();
                            ctx.drawImage(sheetImg, drawCol * 48, drawRow * 48, 48, 48,
                                Math.round(cxPos - dw * 0.5), Math.round(basePos - dh + 3 * this.zoom), dw, dh);
                        },
                    });
                }
            }
        }

        // 2c. Dash Afterimages
        for (const ai of particles.afterimages) {
            const img = this.assets.get('sprite_hero');
            if (!img) continue;
            const px = (ai.x - camX) * tsp + halfW;
            const py = (ai.y - camY) * tsp + halfH;
            const row = DIR_ROW[ai.dir] || 0;
            const dw = Math.round(64 * this.zoom);
            const dh = Math.round(48 * this.zoom);
            queue.push({
                sortY: ai.y - 0.05,
                draw: () => {
                    ctx.save();
                    ctx.globalAlpha = (ai.life / ai.maxLife) * 0.45;
                    ctx.globalCompositeOperation = 'lighter';
                    ctx.drawImage(img, ai.frame * 64, row * 48, 64, 48,
                        Math.round(px - dw * 0.5), Math.round(py - dh + 4 * this.zoom), dw, dh);
                    ctx.restore();
                },
            });
        }

        // 2d. Player Sprite + Visor Glow Light
        const pl = state.player;
        const pScreenX = (pl.x - camX) * tsp + halfW;
        const pScreenY = (pl.y - camY) * tsp + halfH;
        this.lighting.addLight(pScreenX, pScreenY - tsp * 0.4, tsp * 4.2, 105, 230, 220, 0.62);
        queue.push({
            sortY: pl.y,
            draw: () => {
                const img = this.assets.get('sprite_hero');
                if (!img) return;
                const row = DIR_ROW[pl.dir] || 0;
                const col = pl.attackTimer > 0 ? 3 : (pl.moving ? (1 + (Math.floor(pl.animTime * 7.5) % 2)) : 0);
                const dw = Math.round(64 * this.zoom);
                const dh = Math.round(48 * this.zoom);
                // Grounded shadow
                ctx.fillStyle = 'rgba(4, 7, 14, 0.46)';
                ctx.beginPath();
                ctx.ellipse(pScreenX, pScreenY + 1 * this.zoom, 11 * this.zoom, 4.5 * this.zoom, 0, 0, Math.PI * 2);
                ctx.fill();
                // Brief white flash on damage
                if (pl.hitFlash > 0) ctx.globalAlpha = 0.65;
                ctx.drawImage(img, col * 64, row * 48, 64, 48,
                    Math.round(pScreenX - dw * 0.5), Math.round(pScreenY - dh + 4 * this.zoom), dw, dh);
                ctx.globalAlpha = 1.0;
            },
        });

        // 2e. Companion Rook, NPCs, Enemies & Wildlife
        for (const ent of entities.allRenderable()) {
            if (ent.hidden || ent.dead) continue;
            if (ent.x < minTx - 2 || ent.x > maxTx + 2 || ent.y < minTy - 2 || ent.y > maxTy + 2) continue;
            const ex = (ent.x - camX) * tsp + halfW;
            const ey = (ent.y - camY) * tsp + halfH;

            if (ent.spriteSheet === 'sprite_glitch') {
                this.lighting.addLight(ex, ey - tsp * 0.45, tsp * 3.2, 160, 120, 255, 0.78);
            } else if (ent.enemyType && ENEMY_ATLAS[ent.enemyType]?.light) {
                const [lr, lg, lb, lrad, lint] = ENEMY_ATLAS[ent.enemyType].light;
                this.lighting.addLight(ex, ey - tsp * 0.4, tsp * lrad, lr, lg, lb, lint);
            } else if (ent.isCompanion) {
                this.lighting.addLight(ex, ey - tsp * 0.4, tsp * 2.4, 75, 225, 245, 0.42);
            }

            queue.push({
                sortY: ent.y,
                draw: () => this._drawEntity(ctx, ent, ex, ey),
            });
        }

        // 2f. Active Projectiles & Melee Slash Arcs
        for (const proj of combat.projectiles) {
            const px = (proj.x - camX) * tsp + halfW;
            const py = (proj.y - camY) * tsp + halfH;
            const rgb = proj.friendly ? [46, 242, 214] : [255, 90, 90];
            this.lighting.addLight(px, py, tsp * 2.0, rgb[0], rgb[1], rgb[2], 0.8);
            queue.push({
                sortY: proj.y + 0.1,
                draw: () => {
                    ctx.save();
                    ctx.globalCompositeOperation = 'lighter';
                    const ang = Math.atan2(proj.vy, proj.vx);
                    ctx.translate(px, py - 10 * this.zoom);
                    ctx.rotate(ang);
                    ctx.fillStyle = proj.friendly ? '#2ef2d6' : '#ff4d6d';
                    ctx.fillRect(-7 * this.zoom, -2 * this.zoom, 14 * this.zoom, 4 * this.zoom);
                    ctx.fillStyle = '#ffffff';
                    ctx.fillRect(-3 * this.zoom, -1 * this.zoom, 8 * this.zoom, 2 * this.zoom);
                    ctx.restore();
                },
            });
        }

        for (const sl of combat.slashes) {
            const sx = (sl.x - camX) * tsp + halfW;
            const sy = (sl.y - camY) * tsp + halfH - 12 * this.zoom;
            queue.push({
                sortY: sl.y + 0.25,
                draw: () => {
                    const t = sl.life / sl.maxLife;
                    ctx.save();
                    ctx.globalCompositeOperation = 'lighter';
                    ctx.strokeStyle = `rgba(46, 242, 214, ${(t * 0.95).toFixed(2)})`;
                    ctx.lineWidth = Math.max(3, 7 * t * this.zoom * 0.5);
                    ctx.beginPath();
                    ctx.arc(sx, sy, sl.radius * tsp * (1.05 - t * 0.25), sl.angle - 0.85, sl.angle + 0.85);
                    ctx.stroke();
                    ctx.restore();
                },
            });
        }

        // Execute Y-sorted 2.5D queue
        queue.sort((a, b) => a.sortY - b.sortY);
        for (let i = 0; i < queue.length; i++) {
            queue[i].draw();
        }

        // 3. PASS 3 — Dynamic Atmospheric Lighting & Day/Night Grading
        this.lighting.render(ctx, this.viewW, this.viewH, state.timeOfDay, map.biome, particles.weather);

        // 4. PASS 4 — Weather, Localized Campfire Embers, Combat Sparks & Floating Damage
        particles.render(ctx, camX, camY, this.viewW, this.viewH, tsp);

        // 5. PASS 5 — Contextual In-World Prompts & Building Nameplates (Hidden in Zero-HUD mode)
        if (!state.settings.zeroHud) {
            drawSurvey(ctx, map, state, this.scanner, this.nav, ox, oy, tsp, this.time, interactPrompt);
            if (nearbyBuildingLabel) {
                const bx = Math.round((nearbyBuildingLabel.x - camX) * tsp + halfW);
                const by = Math.round((nearbyBuildingLabel.y - camY) * tsp + halfH);
                this._drawBuildingTag(ctx, bx, by, nearbyBuildingLabel.name);
            }
            if (interactPrompt) {
                const ix = Math.round((interactPrompt.x - camX) * tsp + halfW);
                const top = Math.round((interactPrompt.y - camY) * tsp + halfH - 42 * this.zoom);
                // At a north wall the status strip can cover an overhead label.
                const iy = top < 100 ? Math.round(oy + (interactPrompt.y + .6) * tsp) : top;
                this._drawWorldPrompt(ctx, ix, iy, interactPrompt.key, interactPrompt.label);
            }
        }

        ctx.restore();
    }

    _drawEntity(ctx, ent, ex, ey) {
        // Wildlife critters & Toxic Sinkhole
        if (ent.wildlifeType) {
            const img = this.assets.get('sprites_wildlife');
            if (!img) return;
            const [wc, wr] = WILDLIFE_ATLAS[ent.wildlifeType] || [0, 0];
            const dw = Math.round(28 * this.zoom);
            const dh = Math.round(28 * this.zoom);
            const hop = ent.wildlifeType !== 'sinkhole' && ent.moving ? Math.abs(Math.sin(this.time * 12 + ent.idHash)) * 3 * this.zoom : 0;
            if (ent.wildlifeType !== 'sinkhole') {
                ctx.fillStyle = 'rgba(4,7,14,0.34)';
                ctx.beginPath();
                ctx.ellipse(ex, ey, 8 * this.zoom, 3 * this.zoom, 0, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.save();
            ctx.translate(Math.round(ex), Math.round(ey - hop));
            if (ent.dir === 'left') ctx.scale(-1, 1);
            ctx.drawImage(img, wc * 32, wr * 32, 32, 32, -Math.round(dw * 0.5), -dh + Math.round(3 * this.zoom), dw, dh);
            ctx.restore();
            return;
        }

        // Dedicated enemy & creature sprites
        if (ent.enemyType) {
            const img = this.assets.get('sprites_enemies');
            if (!img) return;
            const def = ENEMY_ATLAS[ent.enemyType] || ENEMY_ATLAS.drone;
            const frame = ent.attackAnim > 0 || (Math.floor(this.time * 3.5 + (ent.idHash || 0)) % 2 === 1 && ent.moving) ? 1 : 0;
            const dw = Math.round(52 * def.scale * this.zoom);
            const dh = Math.round(52 * def.scale * this.zoom);
            const hover = (ent.enemyType === 'drone' || ent.enemyType === 'wisp') ? Math.sin(this.time * 4.5 + (ent.idHash || 0)) * 3.5 * this.zoom : 0;

            // Shadow
            ctx.fillStyle = 'rgba(4,7,14,0.44)';
            ctx.beginPath();
            ctx.ellipse(ex, ey + 1 * this.zoom, 13 * this.zoom, 5 * this.zoom, 0, 0, Math.PI * 2);
            ctx.fill();

            // Attack telegraph warning ring (readable even when muted!)
            if (ent.windupTimer > 0) {
                const pulse = 0.45 + 0.45 * Math.sin(this.time * 28);
                ctx.strokeStyle = `rgba(255, 72, 92, ${pulse.toFixed(2)})`;
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.ellipse(ex, ey, 18 * this.zoom, 9 * this.zoom, 0, 0, Math.PI * 2);
                ctx.stroke();
            }

            ctx.save();
            ctx.translate(Math.round(ex), Math.round(ey - hover));
            if (ent.dir === 'left') ctx.scale(-1, 1);
            if (ent.hitFlash > 0) ctx.filter = 'brightness(2.2)';
            else if (ent.stunTimer > 0) ctx.filter = 'hue-rotate(170deg) brightness(1.4)';
            ctx.drawImage(img, (def.col + frame) * 64, def.row * 64, 64, 64,
                -Math.round(dw * 0.5), -dh + Math.round(4 * this.zoom), dw, dh);
            ctx.restore();

            this._drawEntityOverhead(ctx, ent, ex, ey - dh - 4);
            return;
        }

        // Standard 4x4 humanoid NPC / Companion sheets
        const img = this.assets.get(ent.spriteSheet || 'sprite_ragged');
        if (!img) return;
        const row = DIR_ROW[ent.dir] || 0;
        const col = ent.attackAnim > 0 ? 3 : (ent.moving ? (1 + (Math.floor((ent.animTime || this.time) * 6.5) % 2)) : 0);
        const dw = Math.round(64 * this.zoom);
        const dh = Math.round(48 * this.zoom);

        const isGhost = ent.spriteSheet === 'sprite_glitch';
        const bob = isGhost ? Math.sin(this.time * 3.2 + (ent.idHash || 0)) * 3 * this.zoom : 0;

        if (!isGhost) {
            ctx.fillStyle = 'rgba(4,7,14,0.44)';
            ctx.beginPath();
            ctx.ellipse(ex, ey + 1 * this.zoom, 11 * this.zoom, 4.5 * this.zoom, 0, 0, Math.PI * 2);
            ctx.fill();
        }

        ctx.save();
        if (isGhost) ctx.globalAlpha = 0.86 + Math.sin(this.time * 6) * 0.08;
        if (ent.hitFlash > 0) ctx.filter = 'brightness(2.2)';
        ctx.drawImage(img, col * 64, row * 48, 64, 48,
            Math.round(ex - dw * 0.5), Math.round(ey - dh + 4 * this.zoom - bob), dw, dh);
        ctx.restore();

        this._drawEntityOverhead(ctx, ent, ex, ey - dh - 2);
    }

    _drawEntityOverhead(ctx, ent, x, y) {
        // Enemy health bar (shown whenever hostile & damaged or in active fight)
        if (ent.isHostile && ent.maxHp && (ent.hp < ent.maxHp || ent.aggro)) {
            const bw = Math.round(30 * this.zoom * 0.65);
            const bh = 4;
            const bx = Math.round(x - bw * 0.5);
            const by = Math.round(y);
            ctx.fillStyle = 'rgba(6, 10, 18, 0.85)';
            ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
            const pct = Math.max(0, ent.hp / ent.maxHp);
            ctx.fillStyle = ent.stunTimer > 0 ? '#38bdf8' : '#ef4444';
            ctx.fillRect(bx, by, Math.round(bw * pct), bh);
            return;
        }

        // High-contrast quest beacon badge above quest-giving NPCs
        if (ent.hasQuestMarker) {
            const bounce = Math.sin(this.time * 5) * 3;
            const bx = Math.round(x);
            const by = Math.round(y - 11 + bounce);
            ctx.save();
            ctx.fillStyle = 'rgba(7, 11, 20, 0.92)';
            ctx.beginPath();
            ctx.arc(bx, by, 9, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#f5b942';
            ctx.lineWidth = 1.6;
            ctx.stroke();
            ctx.font = '900 13px "Courier New", monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = '#fde047';
            ctx.fillText('!', bx, by + 1);
            ctx.restore();
        }
    }

    _drawBuildingTag(ctx, x, y, label) {
        ctx.save();
        ctx.font = '700 11px "Courier New", monospace';
        const tw = ctx.measureText(label).width;
        const padX = 8;
        const bw = tw + padX * 2;
        const bh = 19;
        const rx = Math.round(x - bw * 0.5);
        const ry = Math.round(y - bh * 0.5);
        ctx.fillStyle = 'rgba(8, 12, 22, 0.86)';
        ctx.fillRect(rx, ry, bw, bh);
        ctx.strokeStyle = 'rgba(245, 185, 66, 0.72)';
        ctx.lineWidth = 1;
        ctx.strokeRect(rx + 0.5, ry + 0.5, bw - 1, bh - 1);
        ctx.fillStyle = '#fde68a';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, Math.round(x), Math.round(y));
        ctx.restore();
    }

    _drawWorldPrompt(ctx, x, y, keyLabel, textLabel) {
        const text = `[${keyLabel}] ${textLabel}`;
        ctx.save();
        ctx.font = '700 13px Chakra, monospace';
        const tw = ctx.measureText(text).width;
        x = Math.min(this.viewW - tw / 2 - 12, Math.max(tw / 2 + 12, x));
        y = Math.max(20, y);
        const padX = 9;
        const bw = tw + padX * 2;
        const bh = 22;
        const rx = Math.round(x - bw * 0.5);
        const ry = Math.round(y - bh * 0.5);

        ctx.fillStyle = 'rgba(9, 13, 22, 0.88)';
        ctx.fillRect(rx, ry, bw, bh);
        ctx.strokeStyle = '#2ef2d6';
        ctx.lineWidth = 1;
        ctx.strokeRect(rx + 0.5, ry + 0.5, bw - 1, bh - 1);

        ctx.fillStyle = '#e2f8f4';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, Math.round(x), Math.round(y));
        ctx.restore();
    }
}
