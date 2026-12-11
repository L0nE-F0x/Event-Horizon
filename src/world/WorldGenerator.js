// ============================================================
// Event Horizon — Deterministic 42-Map World & Interior Generator
// Features:
//  - Coherent fBm woodland groves, clearings & biome ground decals
//  - Naturally curving continuous wasteland roads (zero 90° cutoffs)
//  - Fortified Compound sealed by inline Pass-Through South Gatehouse
//  - Handcrafted lived-in interiors with rugs, grates, zones & clutter
// ============================================================
import { GROUND, PROP, DECAL, BIOMES } from '../config/constants.js';
import {
    WORLD_W, WORLD_H, SETTLEMENTS, POIS, CAMPS, RIVER_DOCKS, DESERT_LOGS,
    getRiverCenterX,
} from './WorldBlueprint.js';

function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// Fast deterministic 2D coherent value noise for organic woodland groves & terrain clumps
function hash2(ix, iy) {
    let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263);
    h = (h ^ (h >>> 13)) >>> 0;
    h = Math.imul(h, 1274126177) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smoothNoise2(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);
    const a = hash2(ix, iy);
    const b = hash2(ix + 1, iy);
    const c = hash2(ix, iy + 1);
    const d = hash2(ix + 1, iy + 1);
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

function fbm2(x, y) {
    return smoothNoise2(x, y) * 0.62 + smoothNoise2(x * 2.13 + 17.3, y * 2.13 + 9.1) * 0.38;
}

function makeGrid(w, h, fill) {
    return Array.from({ length: h }, () => new Uint8Array(w).fill(fill));
}

function createInterior(id, name, subtitle, w, h, floorG, wallP, biome, returnX, returnY) {
    const ground = makeGrid(w, h, floorG);
    const props = makeGrid(w, h, PROP.NONE);
    const decals = makeGrid(w, h, DECAL.NONE);
    for (let x = 0; x < w; x++) {
        props[0][x] = wallP;
        props[h - 1][x] = wallP;
    }
    for (let y = 0; y < h; y++) {
        props[y][0] = wallP;
        props[y][w - 1] = wallP;
    }
    const doorX = Math.floor(w / 2);
    const doorY = h - 1;
    props[doorY][doorX] = PROP.DOOR;
    decals[doorY - 1][doorX] = DECAL.HALL_MAT;
    return {
        id, name, subtitle,
        width: w, height: h,
        isInterior: true,
        biome,
        ground, props, decals,
        buildings: [],
        portals: [
            { x: doorX, y: doorY, toMap: 'world', toX: returnX, toY: returnY, label: 'EXIT TO WASTELAND' },
        ],
        spawnX: doorX,
        spawnY: doorY - 1,
    };
}

export function generateAllMaps() {
    const rng = mulberry32(20261211);
    const maps = {};

    // --------------------------------------------------------
    // 1. OVERWORLD (260 x 180)
    // --------------------------------------------------------
    const ground = makeGrid(WORLD_W, WORLD_H, GROUND.GRASS);
    const props = makeGrid(WORLD_W, WORLD_H, PROP.NONE);
    const decals = makeGrid(WORLD_W, WORLD_H, DECAL.NONE);
    const protectedMask = makeGrid(WORLD_W, WORLD_H, 0);
    const buildings = [];
    const portals = [];

    const markProtected = (x0, y0, w, h, pad = 2) => {
        for (let y = Math.max(0, y0 - pad); y < Math.min(WORLD_H, y0 + h + pad); y++) {
            for (let x = Math.max(0, x0 - pad); x < Math.min(WORLD_W, x0 + w + pad); x++) {
                protectedMask[y][x] = 1;
            }
        }
    };
    for (const s of Object.values(SETTLEMENTS)) markProtected(s.x, s.y, s.w, s.h, 2);
    for (const p of POIS) markProtected(p.x - 1, p.y - 1, 6, 7, 2);
    for (const c of CAMPS) markProtected(c.x - 3, c.y - 3, 7, 7, 1);
    for (const l of DESERT_LOGS) markProtected(l.x - 2, l.y - 2, 5, 5, 1);
    for (const d of RIVER_DOCKS) {
        const rx = getRiverCenterX(d.y);
        markProtected(rx - 4, d.y - 2, 3, 3, 0);
    }

    // 1a. Fill Base Biomes with Coherent Woodland Groves, Clearings & Natural Ground Decals
    for (let y = 0; y < WORLD_H; y++) {
        for (let x = 0; x < WORLD_W; x++) {
            const border = x < 3 || x >= WORLD_W - 3 || y < 3 || y >= WORLD_H - 3;
            const biomeNoise = (fbm2(x * 0.055, y * 0.055) - 0.5) * 10;
            const grove = fbm2(x * 0.085 + 31.2, y * 0.085 + 14.7);   // 0..1 coherent forest density
            const rocky = fbm2(x * 0.14 + 73.1, y * 0.14 + 52.8);     // 0..1 clustered rock outcrops
            const r = rng();

            const anomalyDist = Math.hypot((x - 224) * 0.85, (y - 24) * 1.15);
            const mirrorDist = Math.hypot(x - 232, y - 154);
            const desertEdge = 48 + biomeNoise;
            const swampEdge = 136 + biomeNoise * 0.9;

            if (anomalyDist < 42 + biomeNoise * 0.6 || mirrorDist < 16 + biomeNoise * 0.4) {
                ground[y][x] = GROUND.ANOMALY;
                if (!protectedMask[y][x]) {
                    if (grove > 0.68 && r < 0.16) props[y][x] = PROP.MONOLITH;
                    else if (grove > 0.60 && r < 0.08) props[y][x] = PROP.DEAD_TREE;
                    else if (r < 0.075) decals[y][x] = DECAL.ANOMALY_CRYSTALS;
                    else if (r < 0.105) decals[y][x] = DECAL.SCORCH_MARK;
                }
            } else if (y > swampEdge) {
                if (grove < 0.30 && !protectedMask[y][x]) {
                    ground[y][x] = GROUND.WATER;
                } else {
                    ground[y][x] = grove < 0.56 ? GROUND.SWAMP : GROUND.DIRT;
                }
                if (!protectedMask[y][x] && ground[y][x] !== GROUND.WATER) {
                    if (grove > 0.66 && r < 0.14) props[y][x] = PROP.DEAD_TREE;
                    else if (grove > 0.72 && r < 0.16) props[y][x] = PROP.TREE_PINE;
                    else if (r < 0.12) decals[y][x] = DECAL.SWAMP_REEDS;
                    else if (r < 0.16) decals[y][x] = DECAL.PUDDLE;
                    else if (r < 0.19) decals[y][x] = DECAL.FERN;
                }
            } else if (x < desertEdge) {
                ground[y][x] = (x > desertEdge - 6 && grove > 0.48) ? GROUND.DIRT : GROUND.SAND;
                if (!protectedMask[y][x]) {
                    if (rocky > 0.73 && r < 0.24) props[y][x] = PROP.ROCK_SAND;
                    else if (grove > 0.70 && r < 0.06) props[y][x] = PROP.DEAD_TREE;
                    else if (r < 0.075) decals[y][x] = DECAL.DESERT_SCRUB;
                    else if (r < 0.105) decals[y][x] = DECAL.PEBBLES;
                }
            } else {
                // Grasslands & Coherent Woodland Groves (distinct forest groves + clean sunlit meadows!)
                const distFromHome = Math.hypot(x - 68, y - 85);
                const groveThresh = distFromHome > 38 ? 0.54 : 0.62;
                ground[y][x] = (grove < 0.24 && rocky > 0.62) ? GROUND.DIRT : GROUND.GRASS;
                if (!protectedMask[y][x]) {
                    if (grove > groveThresh && r < (grove > 0.70 ? 0.32 : 0.18)) {
                        props[y][x] = PROP.TREE_PINE;
                    } else if (rocky > 0.75 && r < 0.20) {
                        props[y][x] = PROP.ROCK_MOSS;
                    } else if (grove > groveThresh - 0.08 && r < 0.12) {
                        decals[y][x] = r < 0.06 ? DECAL.FERN : (r < 0.095 ? DECAL.GRASS_TUFT : DECAL.MOSS_LOG);
                    } else if (r < 0.032) {
                        decals[y][x] = r < 0.022 ? DECAL.GRASS_TUFT : DECAL.PEBBLES;
                    }
                }
            }

            // World perimeter boundary
            if (border && !protectedMask[y][x]) {
                props[y][x] = x < 48 ? PROP.ROCK_SAND : (x > 186 && y < 56 ? PROP.MONOLITH : PROP.TREE_PINE);
            }
        }
    }

    // Tuck natural undergrowth/pebbles directly around wild trees & rocks so they look rooted in the soil!
    for (let y = 4; y < WORLD_H - 4; y++) {
        for (let x = 4; x < WORLD_W - 4; x++) {
            const p = props[y][x];
            if (p === PROP.TREE_PINE || p === PROP.DEAD_TREE) {
                if (decals[y][x] === DECAL.NONE) {
                    decals[y][x] = ground[y][x] === GROUND.SAND ? DECAL.DESERT_SCRUB : (rng() < 0.5 ? DECAL.FERN : DECAL.GRASS_TUFT);
                }
            } else if (p === PROP.ROCK_MOSS || p === PROP.ROCK_SAND) {
                if (decals[y][x] === DECAL.NONE) decals[y][x] = DECAL.PEBBLES;
            }
        }
    }

    // 1b. Carve Great North-South River + Wide Steel/Road Bridges
    for (let y = 0; y < WORLD_H; y++) {
        const rx = getRiverCenterX(y);
        for (let dx = -2; dx <= 2; dx++) {
            const tx = rx + dx;
            if (tx >= 0 && tx < WORLD_W) {
                ground[y][tx] = GROUND.WATER;
                props[y][tx] = PROP.NONE;
                decals[y][tx] = DECAL.NONE;
            }
        }
        // Subtle riverside reeds/pebbles along natural banks
        for (const side of [-3, 3]) {
            const bx = rx + side;
            if (bx > 3 && bx < WORLD_W - 4 && !protectedMask[y][bx] && props[y][bx] === PROP.NONE && rng() < 0.22) {
                decals[y][bx] = rng() < 0.55 ? DECAL.SWAMP_REEDS : DECAL.PEBBLES;
            }
        }
    }

    const bridgeYs = [22, 61, 62, 98, 100, 126, 132, 162];
    for (const by of bridgeYs) {
        const rx = getRiverCenterX(by);
        for (let dx = -4; dx <= 4; dx++) {
            const tx = rx + dx;
            if (tx >= 0 && tx < WORLD_W) {
                ground[by][tx] = GROUND.ROAD;
                props[by][tx] = PROP.NONE;
                decals[by][tx] = DECAL.NONE;
                if (by + 1 < WORLD_H && (by === 61 || by === 98)) {
                    ground[by + 1][tx] = GROUND.ROAD;
                    props[by + 1][tx] = PROP.NONE;
                    decals[by + 1][tx] = DECAL.NONE;
                }
            }
        }
    }

    // 1c. Carve Naturally Winding, Continuous Wasteland Highways (NO rigid 90° L-shaped cuts!)
    const carveRoad = (x1, y1, x2, y2, sway = 4.0) => {
        const dist = Math.hypot(x2 - x1, y2 - y1);
        const steps = Math.max(1, Math.ceil(dist * 1.8));
        const perpX = -(y2 - y1) / Math.max(1, dist);
        const perpY = (x2 - x1) / Math.max(1, dist);
        const phase = ((x1 * 13 + y1 * 7) % 7) - 3;

        for (let i = 0; i <= steps; i++) {
            const t = i / steps;
            // Smooth S-curve fade to 0 at endpoints so roads join town gates & bridges dead-on!
            const curve = Math.sin(t * Math.PI) * Math.sin(t * Math.PI * 1.5 + phase * 0.4) * sway;
            const fx = x1 + (x2 - x1) * t + perpX * curve;
            const fy = y1 + (y2 - y1) * t + perpY * curve;
            const cx = Math.round(fx);
            const cy = Math.round(fy);

            // 2-tile-wide weathered continuous road core
            for (let dy = 0; dy <= 1; dy++) {
                for (let dx = 0; dx <= 1; dx++) {
                    const tx = cx + dx, ty = cy + dy;
                    if (tx < 3 || tx >= WORLD_W - 3 || ty < 3 || ty >= WORLD_H - 3) continue;
                    if (protectedMask[ty][tx]) continue;
                    ground[ty][tx] = GROUND.ROAD;
                    props[ty][tx] = PROP.NONE;
                    decals[ty][tx] = (rng() < 0.035) ? DECAL.ASPHALT_CRACK : DECAL.NONE;
                }
            }
            // Organic frayed dirt shoulder around the road (clean, understated pebbles/grass!)
            for (let dy = -1; dy <= 2; dy++) {
                for (let dx = -1; dx <= 2; dx++) {
                    if (dx >= 0 && dx <= 1 && dy >= 0 && dy <= 1) continue;
                    const nx = cx + dx, ny = cy + dy;
                    if (nx < 3 || nx >= WORLD_W - 3 || ny < 3 || ny >= WORLD_H - 3) continue;
                    if (protectedMask[ny][nx]) continue;
                    if (ground[ny][nx] === GROUND.WATER || ground[ny][nx] === GROUND.ROAD) continue;
                    if (rng() < 0.62) ground[ny][nx] = GROUND.DIRT;
                    if (props[ny][nx] !== PROP.NONE) props[ny][nx] = PROP.NONE;
                    if (decals[ny][nx] === DECAL.NONE && rng() < 0.028) {
                        decals[ny][nx] = rng() < 0.65 ? DECAL.PEBBLES : DECAL.GRASS_TUFT;
                    }
                }
            }
        }
    };

    // Continuous highway network connecting Compound South Gatehouse -> every town, bridge & POI
    carveRoad(67, 96, 74, 102, 1.5);    // Gatehouse Front -> Rook's Campfire
    carveRoad(74, 102, 95, 101, 3.0);   // Rook's Campfire -> Nexus-7 West Gate
    carveRoad(114, 101, 121, 98, 1.0);  // Nexus-7 East Gate -> Midland Bridge & Dock
    carveRoad(121, 98, 181, 126, 6.0);  // Midland Bridge -> Rust Haven West Gate
    carveRoad(68, 74, 86, 36, 5.0);     // Compound North Ridge -> Ashfall South Gate
    carveRoad(94, 30, 145, 22, 3.0);    // Ashfall East Gate -> North Bridge
    carveRoad(145, 22, 224, 26, 4.5);   // North Bridge -> Heavenfall / Purple Heart / Node Zero
    carveRoad(105, 93, 116, 60, 3.5);   // Nexus-7 North Gate -> Central Node West Gate (the river owns the south gap)
    carveRoad(146, 61, 173, 72, 3.0);   // Central Node East Gate -> Iron Veil West Gate
    carveRoad(190, 72, 225, 90, 3.5);   // Iron Veil East Gate -> Spire Command West Gate
    carveRoad(190, 119, 182, 78, 4.0);  // Rust Haven North Gate -> Iron Veil South Gate
    carveRoad(105, 108, 108, 141, 3.5); // Nexus-7 South Gate -> Eternal Road -> Echo Drift North Gate
    carveRoad(67, 98, 44, 115, 3.5);    // Compound Highway -> Bunker 13
    carveRoad(44, 115, 26, 69, 4.5);    // Bunker 13 -> Dustveil -> Observatory
    carveRoad(181, 126, 164, 112, 2.0); // Rust Haven -> Boneyard
    carveRoad(99, 148, 78, 159, 3.0);   // Echo Drift West Gate -> Sunken Chapel -> Aqua Deep
    carveRoad(198, 126, 232, 155, 4.0); // Rust Haven East Gate -> Mirror Chamber

    // Stamp 5 River Barge Dock tiles AFTER roads so roads NEVER overwrite docks!
    const docks = [];
    for (const d of RIVER_DOCKS) {
        const rx = getRiverCenterX(d.y);
        const dx = rx - 3;
        const dy = d.y - 1;
        ground[dy][dx] = GROUND.DOCK;
        props[dy][dx] = PROP.NONE;
        decals[dy][dx] = DECAL.NONE;
        if (ground[dy][dx - 1] === GROUND.WATER) ground[dy][dx - 1] = GROUND.DIRT;
        props[dy][dx - 1] = PROP.NONE;
        if (ground[dy + 1][dx - 1] === GROUND.WATER) ground[dy + 1][dx - 1] = GROUND.ROAD;
        props[dy + 1][dx - 1] = PROP.NONE;
        docks.push({ ...d, x: dx, y: dy });
    }

    // 1d. Scatter Grounded Wasteland Ruin Vignettes, Crates & Broken Drones
    for (let i = 0; i < 28; i++) {
        const rx = 14 + Math.floor(rng() * (WORLD_W - 28));
        const ry = 14 + Math.floor(rng() * (WORLD_H - 28));
        if (protectedMask[ry][rx] || ground[ry][rx] === GROUND.WATER || ground[ry][rx] === GROUND.ROAD) continue;
        ground[ry][rx] = GROUND.RUINS;
        props[ry][rx] = (rx > 148 && rx < 178 && ry > 96 && ry < 124) ? PROP.WRECKAGE : PROP.SMALL_RUIN;
        decals[ry][rx] = DECAL.SCRAP_DEBRIS;
        if (rng() < 0.5 && !protectedMask[ry][rx + 1] && ground[ry][rx + 1] !== GROUND.WATER) {
            props[ry][rx + 1] = rng() < 0.55 ? PROP.CRATE : PROP.BROKEN_DRONE;
            decals[ry][rx + 1] = DECAL.SCORCH_MARK;
        }
        if (!protectedMask[ry + 1][rx] && ground[ry + 1][rx] !== GROUND.WATER && decals[ry + 1][rx] === DECAL.NONE) {
            decals[ry + 1][rx] = DECAL.SCRAP_DEBRIS;
        }
    }

    // Extra aircraft wreckage around The Boneyard grounded with scorch & debris decals
    for (const [wx, wy] of [[156, 106], [169, 107], [158, 115], [167, 114]]) {
        if (!protectedMask[wy][wx]) {
            ground[wy][wx] = GROUND.DIRT;
            props[wy][wx] = PROP.WRECKAGE;
            decals[wy][wx] = DECAL.SCORCH_MARK;
            if (decals[wy + 1][wx] === DECAL.NONE) decals[wy + 1][wx] = DECAL.SCRAP_DEBRIS;
        }
    }

    // Guaranteed early-game lootable crates & crashed drones near roads (grounded with debris/scorch!)
    const guaranteedLoot = [
        { x: 78, y: 100, prop: PROP.CRATE },
        { x: 85, y: 105, prop: PROP.BROKEN_DRONE },
        { x: 92, y: 98,  prop: PROP.BROKEN_DRONE },
        { x: 146, y: 92, prop: PROP.CRATE },
        { x: 64, y: 58,  prop: PROP.CRATE },
        { x: 170, y: 96, prop: PROP.BROKEN_DRONE },
        { x: 204, y: 66, prop: PROP.CRATE },
        { x: 46, y: 78,  prop: PROP.CRATE },
    ];
    for (const gl of guaranteedLoot) {
        ground[gl.y][gl.x] = GROUND.DIRT;
        props[gl.y][gl.x] = gl.prop;
        decals[gl.y][gl.x] = gl.prop === PROP.BROKEN_DRONE ? DECAL.SCORCH_MARK : DECAL.SCRAP_DEBRIS;
    }

    // Desert Anomaly Logs
    for (const log of DESERT_LOGS) {
        ground[log.y][log.x] = GROUND.SAND;
        props[log.y][log.x] = PROP.DESERT_LOG;
        decals[log.y][log.x] = DECAL.CABLES;
    }

    // 1e. Stamp 3 Lived-In Roadside Scavenger Camps (rounded dirt clearing + pebbles/rug/crates!)
    for (const c of CAMPS) {
        for (let dy = -2; dy <= 2; dy++) {
            for (let dx = -2; dx <= 2; dx++) {
                if (Math.abs(dx) === 2 && Math.abs(dy) === 2) continue; // Rounded natural clearing!
                ground[c.y + dy][c.x + dx] = GROUND.DIRT;
                props[c.y + dy][c.x + dx] = PROP.NONE;
                decals[c.y + dy][c.x + dx] = DECAL.NONE;
            }
        }
        props[c.y][c.x] = PROP.CAMPFIRE;
        decals[c.y][c.x] = DECAL.SCORCH_MARK;
        props[c.y - 2][c.x - 1] = PROP.TENT;
        decals[c.y - 1][c.x - 1] = DECAL.WOVEN_RUG;
        props[c.y - 1][c.x + 2] = PROP.CRATE;
        decals[c.y + 1][c.x - 1] = DECAL.MOSS_LOG;
    }

    // 1f. Stamp ALL 8 Settlements with Protected Walls, Pass-Through Compound Gatehouse & Grounded Dressing
    const floorMap = { city: GROUND.CITY, ruins: GROUND.RUINS, dirt: GROUND.DIRT, cable: GROUND.CABLE };
    const wallMap = {
        compound: PROP.WALL_COMPOUND,
        city: PROP.WALL_CITY,
        ruins: PROP.WALL_RUINS,
        barricade: PROP.WALL_BARRICADE,
        fence: PROP.FENCE,
    };

    for (const s of Object.values(SETTLEMENTS)) {
        const fg = floorMap[s.floor] ?? GROUND.CITY;
        const wp = wallMap[s.wall] ?? PROP.WALL_CITY;

        for (let y = s.y; y < s.y + s.h; y++) {
            for (let x = s.x; x < s.x + s.w; x++) {
                if (s.id === 'CENTRAL_NODE' && Math.abs(x - 132) <= 2) {
                    if (y === s.y + 6 || y === s.y + 7 || y === s.y + 11 || y === s.y + 12) {
                        ground[y][x] = GROUND.CITY;
                    } else {
                        ground[y][x] = GROUND.WATER;
                    }
                    props[y][x] = PROP.NONE;
                    decals[y][x] = DECAL.NONE;
                    continue;
                }
                ground[y][x] = fg;
                props[y][x] = PROP.NONE;
                decals[y][x] = DECAL.NONE;
            }
        }

        // Perimeter walls: Compound is 100% SEALED (South Gatehouse plugs the south wall cleanly!)
        const midX = s.x + Math.floor(s.w / 2);
        const midY = s.y + Math.floor(s.h / 2);
        for (let x = s.x; x < s.x + s.w; x++) {
            if (s.id === 'CENTRAL_NODE' && Math.abs(x - 132) <= 2) continue;
            const northGate = s.id === 'COMPOUND' ? false : Math.abs(x - midX) <= 1;
            const southGate = s.id === 'COMPOUND' ? false : Math.abs(x - midX) <= 1;
            if (!northGate) props[s.y][x] = wp;
            if (!southGate) props[s.y + s.h - 1][x] = wp;
        }
        for (let y = s.y; y < s.y + s.h; y++) {
            const isGateGap = s.id === 'COMPOUND' ? false : Math.abs(y - midY) <= 1;
            if (!isGateGap) {
                props[y][s.x] = wp;
                props[y][s.x + s.w - 1] = wp;
            }
        }

        // Compound's Secret Wall (slides open on interaction!)
        if (s.id === 'COMPOUND') {
            props[s.y + 5][s.x + s.w - 1] = PROP.SECRET_WALL;
        }

        // Place Bespoke 2.5D Buildings + Collision Footprint + Centered 2-Tile Doorways
        for (const b of s.buildings) {
            const bx = s.x + b.rx;
            const by = s.y + b.ry;
            const doorX1 = bx + 1;
            const doorX2 = bx + 2;
            const doorY = by + b.h - 1;

            for (let yy = by; yy < by + b.h; yy++) {
                for (let xx = bx; xx < bx + b.w; xx++) {
                    props[yy][xx] = PROP.BUILDING_BLOCKER;
                }
            }
            props[doorY][doorX1] = PROP.DOOR;
            props[doorY][doorX2] = PROP.DOOR;
            // Clear 2-row landing apron directly south of front doors
            for (let dy = 1; dy <= 2; dy++) {
                const ay = doorY + dy;
                if (ay < WORLD_H) {
                    for (const dx of [doorX1, doorX2]) {
                        if (ground[ay][dx] === GROUND.WATER) ground[ay][dx] = GROUND.CITY;
                        props[ay][dx] = PROP.NONE;
                    }
                }
            }

            buildings.push({
                id: b.id, name: b.name, style: b.style,
                x: bx, y: by, w: b.w, h: b.h,
                doorX: doorX2, doorX1, doorX2, doorY,
                isPassThrough: !!b.isPassThrough,
            });

            if (b.isPassThrough) {
                // Inline Pass-Through Gatehouse:
                //  - North side (by) has 2-tile glowing courtyard airlock entry -> gatehouse north spawn (4, 1)!
                //  - South side (doorY) has 2-tile armored front blast doors -> gatehouse south spawn (4, 5)!
                //  - Compound south wall butts FLUSH into left & right sides (bx-1 and bx+w) with ZERO gap!
                props[by][doorX1] = PROP.DOOR;
                props[by][doorX2] = PROP.DOOR;
                props[by - 1][doorX1] = PROP.NONE;
                props[by - 1][doorX2] = PROP.NONE;
                decals[by - 1][doorX1] = DECAL.HAZARD_STRIPE;
                decals[by - 1][doorX2] = DECAL.HAZARD_STRIPE;
                // Smooth road approach right outside south blast doors!
                for (let ay = doorY + 1; ay <= doorY + 3; ay++) {
                    ground[ay][doorX1] = GROUND.ROAD;
                    ground[ay][doorX2] = GROUND.ROAD;
                    props[ay][doorX1] = PROP.NONE;
                    props[ay][doorX2] = PROP.NONE;
                    if (ground[ay][doorX1 - 1] !== GROUND.WATER) ground[ay][doorX1 - 1] = GROUND.DIRT;
                    if (ground[ay][doorX2 + 1] !== GROUND.WATER) ground[ay][doorX2 + 1] = GROUND.DIRT;
                }
                decals[doorY + 1][doorX1] = DECAL.HAZARD_STRIPE;
                decals[doorY + 1][doorX2] = DECAL.HAZARD_STRIPE;

                portals.push({ x: doorX1, y: by, toMap: b.id, toX: 4, toY: 1, label: 'ENTER GATEHOUSE' });
                portals.push({ x: doorX2, y: by, toMap: b.id, toX: 4, toY: 1, label: 'ENTER GATEHOUSE' });
                portals.push({ x: doorX1, y: doorY, toMap: b.id, toX: 4, toY: 5, label: 'ENTER GATEHOUSE' });
                portals.push({ x: doorX2, y: doorY, toMap: b.id, toX: 4, toY: 5, label: 'ENTER GATEHOUSE' });
            } else {
                portals.push({ x: doorX1, y: doorY, toMap: b.id, toX: null, toY: null, label: `ENTER ${b.name}` });
                portals.push({ x: doorX2, y: doorY, toMap: b.id, toX: null, toY: null, label: `ENTER ${b.name}` });
            }
        }

        // Grounded Architectural Settlement Dressing (clusters, mats, cables, grates, bollards, puddles!)
        if (s.id === 'COMPOUND') {
            // Cohesive steel-deck courtyard promenade leading smoothly down to the Pass-Through Gatehouse!
            for (let gy = s.y + 6; gy <= s.y + 16; gy++) {
                ground[gy][s.x + 11] = GROUND.FLOOR;
                ground[gy][s.x + 12] = GROUND.FLOOR;
            }
            // Cross-walkways linking Hab/Astro & Hydro/Shrine into the central promenade
            for (let gx = s.x + 4; gx <= s.x + 18; gx++) {
                ground[s.y + 6][gx] = GROUND.FLOOR;
                ground[s.y + 12][gx] = GROUND.FLOOR;
            }
            // Central courtyard hearth & grounded security relay
            props[s.y + 8][s.x + 11] = PROP.CAMPFIRE;
            decals[s.y + 8][s.x + 11] = DECAL.SCORCH_MARK;
            props[s.y + 8][s.x + 13] = PROP.TERMINAL_PUBLIC;
            decals[s.y + 8][s.x + 13] = DECAL.FLOOR_GRATE;
            decals[s.y + 8][s.x + 14] = DECAL.CABLES;
            decals[s.y + 8][s.x + 15] = DECAL.CABLES;

            // Grounded SW Security Supply Nook (tucked neatly beside west wall on floor plates + crates + barrel!)
            decals[s.y + 14][s.x + 2] = DECAL.ACCESS_HATCH;
            decals[s.y + 14][s.x + 3] = DECAL.FLOOR_GRATE;
            decals[s.y + 15][s.x + 2] = DECAL.FLOOR_GRATE;
            decals[s.y + 15][s.x + 3] = DECAL.CABLES;
            props[s.y + 14][s.x + 1] = PROP.BARREL_CRATE;
            props[s.y + 15][s.x + 1] = PROP.CRATE;
            props[s.y + 14][s.x + 2] = PROP.GATE_CONSOLE;

            // Twin glowing bollard pathway lamps framing the Gatehouse north entry!
            props[s.y + 15][s.x + 9] = PROP.BOLLARD_LAMP;
            props[s.y + 15][s.x + 14] = PROP.BOLLARD_LAMP;
            decals[s.y + 14][s.x + 11] = DECAL.FLOOR_GRATE;
            decals[s.y + 14][s.x + 12] = DECAL.FLOOR_GRATE;

            // Atmospheric weathered concrete puddles, grates & cables around buildings
            decals[s.y + 5][s.x + 14] = DECAL.PUDDLE;
            decals[s.y + 7][s.x + 1] = DECAL.FLOOR_GRATE;
            decals[s.y + 13][s.x + 18] = DECAL.PUDDLE;
            decals[s.y + 15][s.x + 20] = DECAL.SCRAP_DEBRIS;
            decals[s.y + 11][s.x + 18] = DECAL.CABLES;
            props[s.y + 14][s.x + 21] = PROP.BARREL_CRATE;
        } else if (s.id === 'NEXUS_7') {
            for (let gx = s.x + 3; gx <= s.x + 14; gx++) ground[s.y + 5][gx] = GROUND.CABLE;
            for (let gy = s.y + 5; gy <= s.y + 11; gy++) {
                ground[gy][s.x + 8] = GROUND.CABLE;
                ground[gy][s.x + 9] = GROUND.CABLE;
            }
            props[s.y + 6][s.x + 2] = PROP.NEON_SIGN;
            props[s.y + 6][s.x + 15] = PROP.NEON_SIGN;
            props[s.y + 8][s.x + 6] = PROP.VENDOR_STALL;
            decals[s.y + 8][s.x + 5] = DECAL.WOVEN_RUG;
            props[s.y + 8][s.x + 11] = PROP.TERMINAL_PUBLIC;
            decals[s.y + 8][s.x + 11] = DECAL.FLOOR_GRATE;
            props[s.y + 9][s.x + 3] = PROP.CRATE;
            props[s.y + 9][s.x + 2] = PROP.BARREL_CRATE;
            decals[s.y + 9][s.x + 3] = DECAL.ACCESS_HATCH;
            decals[s.y + 6][s.x + 7] = DECAL.PUDDLE;
            decals[s.y + 11][s.x + 6] = DECAL.ASPHALT_CRACK;
            decals[s.y + 10][s.x + 11] = DECAL.PUDDLE;
            // Iconic Blade Runner Neon Alley Dead-End corner at (s.x + 14, s.y + 11)!
            props[s.y + 10][s.x + 15] = PROP.NEON_SIGN;
            decals[s.y + 11][s.x + 14] = DECAL.PUDDLE;
            props[s.y + 11][s.x + 13] = PROP.WALL_CITY;
            props[s.y + 12][s.x + 13] = PROP.WALL_CITY;
        } else if (s.id === 'CENTRAL_NODE') {
            props[s.y + 8][s.x + 5] = PROP.CAMPFIRE;
            decals[s.y + 8][s.x + 5] = DECAL.SCORCH_MARK;
            props[s.y + 8][s.x + 8] = PROP.VENDOR_STALL;
            decals[s.y + 8][s.x + 7] = DECAL.WOVEN_RUG;
            props[s.y + 6][s.x + 18] = PROP.NEON_SIGN;
            props[s.y + 12][s.x + 18] = PROP.NEON_SIGN;
            props[s.y + 6][s.x + 10] = PROP.BOLLARD_LAMP;
            props[s.y + 12][s.x + 10] = PROP.BOLLARD_LAMP;
            decals[s.y + 7][s.x + 13] = DECAL.FLOOR_GRATE;
            decals[s.y + 11][s.x + 14] = DECAL.FLOOR_GRATE;
            decals[s.y + 17][s.x + 9] = DECAL.PUDDLE;
            decals[s.y + 17][s.x + 19] = DECAL.PUDDLE;
            ground[s.y + 11][129] = GROUND.DOCK;
            props[s.y + 11][129] = PROP.NONE;
        } else if (s.id === 'RUST_HAVEN') {
            props[s.y + 7][s.x + 7] = PROP.CAMPFIRE;
            decals[s.y + 7][s.x + 7] = DECAL.SCORCH_MARK;
            props[s.y + 7][s.x + 12] = PROP.VENDOR_STALL;
            decals[s.y + 7][s.x + 11] = DECAL.WOVEN_RUG;
            props[s.y + 9][s.x + 3] = PROP.NEON_SIGN;
            props[s.y + 9][s.x + 13] = PROP.BARREL_CRATE;
            decals[s.y + 6][s.x + 4] = DECAL.SCRAP_DEBRIS;
            decals[s.y + 9][s.x + 8] = DECAL.PEBBLES;
        } else if (s.id === 'ASHFALL') {
            props[s.y + 7][s.x + 7] = PROP.CAMPFIRE;
            decals[s.y + 7][s.x + 7] = DECAL.SCORCH_MARK;
            props[s.y + 8][s.x + 12] = PROP.CRATE;
            props[s.y + 8][s.x + 13] = PROP.BARREL_CRATE;
            decals[s.y + 8][s.x + 12] = DECAL.ACCESS_HATCH;
            decals[s.y + 6][s.x + 3] = DECAL.SCRAP_DEBRIS;
        } else if (s.id === 'IRON_VEIL') {
            props[s.y + 7][s.x + 7] = PROP.CAMPFIRE;
            decals[s.y + 7][s.x + 7] = DECAL.SCORCH_MARK;
            props[s.y + 8][s.x + 13] = PROP.CRATE;
            props[s.y + 8][s.x + 12] = PROP.BARREL_CRATE;
            decals[s.y + 8][s.x + 13] = DECAL.FLOOR_GRATE;
            decals[s.y + 6][s.x + 10] = DECAL.CABLES;
        } else if (s.id === 'SPIRE_COMMAND') {
            props[s.y + 7][s.x + 3] = PROP.NEON_SIGN;
            props[s.y + 7][s.x + 12] = PROP.NEON_SIGN;
            props[s.y + 9][s.x + 4] = PROP.BOLLARD_LAMP;
            props[s.y + 9][s.x + 11] = PROP.BOLLARD_LAMP;
            decals[s.y + 6][s.x + 7] = DECAL.ACCESS_HATCH;
            decals[s.y + 6][s.x + 8] = DECAL.FLOOR_GRATE;
        } else if (s.id === 'ECHO_DRIFT') {
            props[s.y + 7][s.x + 7] = PROP.CAMPFIRE;
            decals[s.y + 7][s.x + 7] = DECAL.SCORCH_MARK;
            props[s.y + 8][s.x + 12] = PROP.MONOLITH;
            decals[s.y + 8][s.x + 11] = DECAL.ANOMALY_CRYSTALS;
            decals[s.y + 6][s.x + 4] = DECAL.SWAMP_REEDS;
        }
    }

    // 1g. Stamp ALL 15 Standalone POIs + 4 Impossible Vaults with Grounded Aprons & Landmarks
    for (const p of POIS) {
        const apronG = p.style === 'nodeZero' ? GROUND.ANOMALY
            : p.isVault ? GROUND.CITY
            : (p.id === 'sunkenChapel' || p.id === 'aquaDeep') ? GROUND.SWAMP
            : GROUND.DIRT;

        for (let dy = -1; dy <= 5; dy++) {
            for (let dx = -1; dx <= 5; dx++) {
                // Round corners of apron so POIs never sit on rigid squares!
                if ((dx === -1 || dx === 5) && (dy === -1 || dy === 5)) continue;
                const tx = p.x + dx, ty = p.y + dy;
                if (tx >= 0 && tx < WORLD_W && ty >= 0 && ty < WORLD_H) {
                    ground[ty][tx] = apronG;
                    props[ty][tx] = PROP.NONE;
                    decals[ty][tx] = DECAL.NONE;
                }
            }
        }

        const bw = 4, bh = 3;
        const doorX1 = p.x + 1;
        const doorX2 = p.x + 2;
        const doorY = p.y + bh - 1;
        for (let yy = p.y; yy < p.y + bh; yy++) {
            for (let xx = p.x; xx < p.x + bw; xx++) {
                props[yy][xx] = PROP.BUILDING_BLOCKER;
            }
        }
        props[doorY][doorX1] = PROP.DOOR;
        props[doorY][doorX2] = PROP.DOOR;
        buildings.push({ id: p.id, name: p.name, style: p.style, x: p.x, y: p.y, w: bw, h: bh, doorX: doorX2, doorX1, doorX2, doorY });
        for (const dx of [doorX1, doorX2]) {
            portals.push({
                x: dx, y: doorY,
                toMap: p.id, toX: null, toY: null,
                label: `ENTER ${p.name}`,
                isVault: !!p.isVault,
                vaultReq: p.vaultReq || null,
            });
        }

        // Grounded thematic landmark dressing beside entrance
        if (p.isVault) {
            props[p.y + 3][p.x] = PROP.MONOLITH;
            props[p.y + 3][p.x + 4] = PROP.MONOLITH;
            decals[p.y + 3][p.x + 1] = DECAL.HAZARD_STRIPE;
            decals[p.y + 3][p.x + 2] = DECAL.HAZARD_STRIPE;
        } else if (p.id === 'nodeZero' || p.id === 'purpleHeart' || p.id === 'mirrorChamber') {
            props[p.y + 3][p.x - 1] = PROP.MONOLITH;
            props[p.y + 3][p.x + 4] = PROP.MONOLITH;
            decals[p.y + 3][p.x] = DECAL.ANOMALY_CRYSTALS;
            decals[p.y + 3][p.x + 3] = DECAL.ANOMALY_CRYSTALS;
        } else if (p.id === 'dustveil' || p.id === 'boneyard' || p.id === 'eternalRoad') {
            props[p.y + 4][p.x] = PROP.CAMPFIRE;
            decals[p.y + 4][p.x] = DECAL.SCORCH_MARK;
            props[p.y + 4][p.x + 4] = PROP.TENT;
            decals[p.y + 3][p.x + 3] = DECAL.SCRAP_DEBRIS;
        } else if (p.id === 'sunkenChapel' || p.id === 'aquaDeep') {
            decals[p.y + 3][p.x] = DECAL.SWAMP_REEDS;
            decals[p.y + 3][p.x + 3] = DECAL.PUDDLE;
        } else {
            decals[p.y + 3][p.x] = DECAL.SCRAP_DEBRIS;
            decals[p.y + 3][p.x + 3] = DECAL.CABLES;
        }
    }

    maps.world = {
        id: 'world',
        name: 'THE WASTELAND',
        subtitle: 'Continental Sector',
        width: WORLD_W,
        height: WORLD_H,
        isInterior: false,
        biome: BIOMES.GRASSLAND,
        ground, props, decals,
        buildings,
        portals,
        docks,
        bladeRunnerSpot: { x: SETTLEMENTS.NEXUS_7.x + 14, y: SETTLEMENTS.NEXUS_7.y + 11 },
    };

    // --------------------------------------------------------
    // 2. ALL 41 HANDCRAFTED LIVED-IN INTERIORS
    // --------------------------------------------------------
    const getWorldReturn = (mapId) => {
        const b = buildings.find(item => item.id === mapId);
        return b ? { x: b.x + 1.5, y: b.doorY + 1 } : { x: 68, y: 86 };
    };

    const buildInt = (id, name, sub, w, h, floorG, wallP, biome, setupFn) => {
        const ret = getWorldReturn(id);
        const m = createInterior(id, name, sub, w, h, floorG, wallP, biome, ret.x, ret.y);
        setupFn(m);
        for (const p of maps.world.portals) {
            if (p.toMap === id && p.toX === null) {
                p.toX = m.spawnX;
                p.toY = m.spawnY;
            }
        }
        maps[id] = m;
    };

    // --- COMPOUND INTERIORS (5) ---
    // HABITATION POD 04: Cozy lived-in cyberpunk quarters with distinct living/work/sleep/utility zones!
    buildInt('hab', 'HABITATION POD 04', 'Personal Quarters', 10, 9, GROUND.FLOOR, PROP.WALL_COMPOUND, BIOMES.INDOOR, (m) => {
        // NW Sleeping Nook (Bunk Bed + Lockers + warm Woven Rug)
        m.props[1][1] = PROP.BED;
        m.props[1][2] = PROP.LOCKERS;
        m.decals[2][1] = DECAL.WOVEN_RUG;
        m.decals[2][2] = DECAL.WOVEN_RUG;

        // NE L-Shaped Workstation (Terminal + Desk + Terrarium + Cables & Grate)
        m.props[1][6] = PROP.TERMINAL_HAB;
        m.props[1][7] = PROP.DESK;
        m.props[1][8] = PROP.SHELF_RACK;
        m.props[2][8] = PROP.TERRARIUM;
        m.decals[2][6] = DECAL.CABLES;
        m.decals[2][7] = DECAL.FLOOR_GRATE;

        // East Cozy Galley & Lounge (Kitchen + Sofa + Coffee Table + Planter on rug)
        m.props[4][8] = PROP.KITCHEN;
        m.props[5][8] = PROP.PLANTER_BOX;
        m.props[6][7] = PROP.SOFA;
        m.props[5][6] = PROP.CAFE_TABLE;
        m.decals[6][6] = DECAL.WOVEN_RUG;

        // SW Utility & Decon Alcove (partitioned cleanly by steel Bulkhead Pillar + floor drainage grates!)
        m.props[4][1] = PROP.BULKHEAD_PILLAR;
        m.props[4][2] = PROP.BULKHEAD_PILLAR;
        m.props[5][1] = PROP.SHOWER;
        m.props[6][1] = PROP.WASTE;
        m.decals[5][2] = DECAL.FLOOR_GRATE;
        m.decals[6][2] = DECAL.FLOOR_GRATE;
        m.props[7][2] = PROP.BARREL_CRATE;
    });

    buildInt('astro', 'ASTROMETRICS LAB', 'Singularity Observation', 10, 9, GROUND.FLOOR, PROP.WALL_COMPOUND, BIOMES.INDOOR, (m) => {
        // Centerpiece holographic starmap grounded on recessed access hatch & cable runs
        m.props[4][5] = PROP.STARMAP;
        m.decals[4][4] = DECAL.CABLES;
        m.decals[4][6] = DECAL.CABLES;
        m.decals[5][5] = DECAL.ACCESS_HATCH;
        // North server bank + Optical Data Core!
        m.props[1][1] = PROP.SERVER;
        m.props[1][2] = PROP.SERVER;
        m.props[2][2] = PROP.ITEM_CORE;
        m.decals[2][1] = DECAL.FLOOR_GRATE;
        m.props[1][7] = PROP.SERVER;
        m.props[1][8] = PROP.SHELF_RACK;
        // East researcher workstation
        m.props[5][8] = PROP.DESK;
        m.props[6][8] = PROP.LOCKERS;
        m.decals[6][7] = DECAL.WOVEN_RUG;
    });

    buildInt('hydro', 'HYDROPONICS BAY', 'Bio-Rationing Greenhouse', 10, 9, GROUND.FLOOR, PROP.WALL_COMPOUND, BIOMES.INDOOR, (m) => {
        // Twin greenhouse grow rows with drainage grates & wet floor puddles!
        m.props[1][1] = PROP.HYDRO_PLANT;
        m.props[1][2] = PROP.HYDRO_PLANT;
        m.props[2][1] = PROP.PLANTER_BOX;
        m.props[1][7] = PROP.HYDRO_PLANT;
        m.props[1][8] = PROP.HYDRO_PLANT;
        m.props[2][8] = PROP.PLANTER_BOX;
        m.decals[2][2] = DECAL.FLOOR_GRATE;
        m.decals[2][7] = DECAL.FLOOR_GRATE;
        m.decals[3][5] = DECAL.PUDDLE;
        m.props[5][1] = PROP.HYDRO_WATER;
        m.props[6][1] = PROP.HYDRO_WATER;
        m.decals[5][2] = DECAL.FLOOR_GRATE;
        m.props[5][8] = PROP.SHELF_RACK;
        m.props[6][8] = PROP.BARREL_CRATE;
    });

    buildInt('shrine', 'MACHINE CULT SHRINE', 'Altar of the Network', 10, 9, GROUND.CABLE, PROP.WALL_COMPOUND, BIOMES.INDOOR, (m) => {
        m.props[2][5] = PROP.ALTAR;
        m.decals[3][5] = DECAL.ACCESS_HATCH;
        m.props[1][1] = PROP.SERVER;
        m.props[1][2] = PROP.SERVER;
        m.props[1][7] = PROP.SERVER;
        m.props[1][8] = PROP.SERVER;
        m.props[4][1] = PROP.BULKHEAD_PILLAR;
        m.props[4][8] = PROP.BULKHEAD_PILLAR;
        m.props[6][1] = PROP.BOLLARD_LAMP;
        m.props[6][8] = PROP.BOLLARD_LAMP;
        m.decals[5][2] = DECAL.CABLES;
        m.decals[5][7] = DECAL.CABLES;
    });

    // PASS-THROUGH SOUTH GATEHOUSE: North door -> Compound Courtyard, South door -> Open Wasteland!
    {
        const comp = SETTLEMENTS.COMPOUND;
        const gb = comp.buildings.find(b => b.id === 'gatehouse');
        const gx = comp.x + gb.rx;
        const gy = comp.y + gb.ry;
        const m = createInterior('gatehouse', 'SOUTH GATEHOUSE', 'Compound Security Airlock', 9, 7, GROUND.FLOOR, PROP.WALL_COMPOUND, BIOMES.INDOOR, gx + 1.5, gy + gb.h);
        m.props[0][4] = PROP.DOOR; // North Airlock -> Back to Compound Courtyard
        m.props[6][4] = PROP.DOOR; // South Blast Door -> Out into The Wasteland!
        // Security lane grates & hazard stripes at BOTH airlocks
        for (let y = 1; y <= 5; y++) m.decals[y][4] = DECAL.FLOOR_GRATE;
        m.decals[1][4] = DECAL.HAZARD_STRIPE;
        m.decals[5][4] = DECAL.HAZARD_STRIPE;
        // West Security Station
        m.props[1][1] = PROP.WEAPON_RACK;
        m.props[1][2] = PROP.SHELF_RACK;
        m.props[2][2] = PROP.GATE_CONSOLE;
        m.decals[3][2] = DECAL.CABLES;
        m.props[4][1] = PROP.BARREL_CRATE;
        m.props[5][1] = PROP.CRATE;
        m.decals[5][2] = DECAL.ACCESS_HATCH;
        // East Guard Quarters & Comms
        m.props[1][6] = PROP.LOCKERS;
        m.props[1][7] = PROP.SERVER;
        m.props[4][7] = PROP.DESK;
        m.props[5][6] = PROP.BOLLARD_LAMP;
        m.decals[3][6] = DECAL.WOVEN_RUG;

        m.portals = [
            { x: 4, y: 0, toMap: 'world', toX: gx + 1.5, toY: gy - 1, label: 'RETURN TO COMPOUND' },
            { x: 4, y: 6, toMap: 'world', toX: gx + 1.5, toY: gy + gb.h, label: 'EXIT TO WASTELAND', opensCompound: true },
        ];
        m.spawnX = 4;
        m.spawnY = 1;
        maps.gatehouse = m;
    }

    // --- NEXUS-7 INTERIORS (2) ---
    buildInt('cantina', 'NEON CANTINA', 'Nexus-7 Oasis', 10, 8, GROUND.CITY, PROP.WALL_CITY, BIOMES.INDOOR, (m) => {
        // Real bar back + counter + jukebox + clustered tables & woven rugs!
        m.props[1][3] = PROP.SHELF_RACK;
        m.props[1][4] = PROP.KITCHEN;
        m.props[1][5] = PROP.SHELF_RACK;
        m.props[2][4] = PROP.BAR_COUNTER;
        m.props[2][5] = PROP.BAR_COUNTER;
        m.props[1][1] = PROP.JUKEBOX;
        m.props[1][7] = PROP.NEON_SIGN;
        m.props[1][8] = PROP.TERMINAL_PUBLIC;
        m.props[5][2] = PROP.CAFE_TABLE;
        m.props[5][7] = PROP.CAFE_TABLE;
        m.props[6][8] = PROP.SOFA;
        m.props[4][1] = PROP.BARREL_CRATE;
        m.decals[4][4] = DECAL.WOVEN_RUG;
        m.decals[4][5] = DECAL.WOVEN_RUG;
    });

    buildInt('clinic', 'CYBER-CLINIC', 'Doc Rust Trauma Bay', 10, 8, GROUND.FLOOR, PROP.WALL_CITY, BIOMES.INDOOR, (m) => {
        m.props[1][1] = PROP.MED_POD;
        m.props[1][2] = PROP.SHELF_RACK;
        m.decals[2][1] = DECAL.FLOOR_GRATE;
        m.props[1][6] = PROP.MED_POD;
        m.props[1][8] = PROP.TERMINAL_PUBLIC;
        m.props[3][8] = PROP.HYDRO_WATER;
        m.props[5][1] = PROP.DESK;
        m.props[5][2] = PROP.LOCKERS;
        m.props[5][7] = PROP.SOFA;
        m.decals[4][4] = DECAL.ACCESS_HATCH;
        m.decals[5][6] = DECAL.WOVEN_RUG;
    });

    // --- RUST HAVEN INTERIORS (2) ---
    buildInt('rustHavenBar', 'THE RUSTY NAIL', 'Rust Haven Saloon', 10, 8, GROUND.DIRT, PROP.WALL_RUINS, BIOMES.INDOOR, (m) => {
        m.props[1][3] = PROP.KITCHEN;
        m.props[1][4] = PROP.SHELF_RACK;
        m.props[2][4] = PROP.BAR_COUNTER;
        m.props[1][1] = PROP.JUKEBOX;
        m.props[1][8] = PROP.TERMINAL_PUBLIC;
        m.props[4][1] = PROP.CAMPFIRE;
        m.decals[4][1] = DECAL.SCORCH_MARK;
        m.props[5][2] = PROP.CAFE_TABLE;
        m.props[5][7] = PROP.CAFE_TABLE;
        m.props[4][8] = PROP.BARREL_CRATE;
        m.decals[4][5] = DECAL.WOVEN_RUG;
    });

    buildInt('rustHavenWorkshop', 'TINKER WORKS', 'Implant & Drone Rigging', 10, 8, GROUND.FLOOR, PROP.WALL_RUINS, BIOMES.INDOOR, (m) => {
        m.props[1][1] = PROP.SHELF_RACK;
        m.props[1][2] = PROP.SERVER;
        m.props[1][8] = PROP.TERMINAL_PUBLIC;
        m.props[2][7] = PROP.DESK;
        m.props[4][1] = PROP.BROKEN_DRONE;
        m.decals[4][2] = DECAL.CABLES;
        m.decals[5][2] = DECAL.PUDDLE;
        m.props[5][7] = PROP.BARREL_CRATE;
        m.props[5][8] = PROP.CRATE;
        m.decals[3][4] = DECAL.ACCESS_HATCH;
    });

    // --- ASHFALL INTERIORS (2) ---
    buildInt('ashfallBarracks', 'FRONTIER BARRACKS', 'Ashfall Defense Relay', 10, 8, GROUND.RUINS, PROP.WALL_RUINS, BIOMES.INDOOR, (m) => {
        m.props[1][1] = PROP.BED;
        m.props[1][2] = PROP.LOCKERS;
        m.props[1][6] = PROP.WEAPON_RACK;
        m.props[1][8] = PROP.TERMINAL_PUBLIC;
        m.props[4][1] = PROP.GATE_CONSOLE;
        m.props[5][1] = PROP.BARREL_CRATE;
        m.props[5][7] = PROP.CAFE_TABLE;
        m.props[5][8] = PROP.CRATE;
        m.decals[3][5] = DECAL.FLOOR_GRATE;
        m.decals[4][6] = DECAL.WOVEN_RUG;
    });

    buildInt('ashfallMedBay', 'TRAUMA MED BAY', 'Ashfall Field Hospital', 10, 8, GROUND.FLOOR, PROP.WALL_RUINS, BIOMES.INDOOR, (m) => {
        m.props[1][1] = PROP.MED_POD;
        m.props[1][2] = PROP.SHELF_RACK;
        m.props[1][6] = PROP.BED;
        m.props[1][8] = PROP.TERMINAL_PUBLIC;
        m.props[5][1] = PROP.DESK;
        m.props[5][7] = PROP.HYDRO_WATER;
        m.props[5][8] = PROP.BARREL_CRATE;
        m.decals[3][4] = DECAL.FLOOR_GRATE;
        m.decals[3][5] = DECAL.FLOOR_GRATE;
    });

    // --- IRON VEIL INTERIORS (2) ---
    buildInt('ironVeilWarRoom', 'IRON VEIL WAR ROOM', 'Resistance High Command', 10, 8, GROUND.FLOOR, PROP.WALL_COMPOUND, BIOMES.INDOOR, (m) => {
        m.props[3][5] = PROP.WAR_TABLE;
        m.decals[4][5] = DECAL.ACCESS_HATCH;
        m.decals[3][4] = DECAL.CABLES;
        m.props[1][1] = PROP.WEAPON_RACK;
        m.props[1][2] = PROP.GATE_CONSOLE;
        m.props[1][8] = PROP.TERMINAL_PUBLIC;
        m.props[4][8] = PROP.INTEL_PAD; // Resistance Operational Intel!
        m.props[5][1] = PROP.DESK;
        m.props[5][2] = PROP.LOCKERS;
        m.props[5][8] = PROP.BARREL_CRATE;
    });

    buildInt('ironVeilArmory', 'RESISTANCE ARMORY', 'Forge Ordnance', 10, 8, GROUND.FLOOR, PROP.WALL_COMPOUND, BIOMES.INDOOR, (m) => {
        m.props[1][1] = PROP.WEAPON_RACK;
        m.props[1][2] = PROP.WEAPON_RACK;
        m.props[1][7] = PROP.SHELF_RACK;
        m.props[1][8] = PROP.TERMINAL_PUBLIC;
        m.props[4][1] = PROP.CRATE;
        m.props[5][1] = PROP.BARREL_CRATE;
        m.props[5][7] = PROP.DESK;
        m.props[5][8] = PROP.LOCKERS;
        m.decals[3][4] = DECAL.FLOOR_GRATE;
        m.decals[3][5] = DECAL.HAZARD_STRIPE;
    });

    // --- SPIRE COMMAND INTERIORS (2) ---
    buildInt('spireComBriefing', 'SPIRE BRIEFING ROOM', 'Corporate Directorate', 10, 8, GROUND.CITY, PROP.WALL_CITY, BIOMES.INDOOR, (m) => {
        m.props[3][5] = PROP.WAR_TABLE;
        m.decals[4][5] = DECAL.WOVEN_RUG;
        m.props[1][1] = PROP.SERVER;
        m.props[1][2] = PROP.SERVER;
        m.props[1][8] = PROP.TERMINAL_PUBLIC;
        m.props[4][1] = PROP.GATE_CONSOLE;
        m.props[5][7] = PROP.SOFA;
        m.props[5][8] = PROP.PLANTER_BOX;
        m.decals[2][5] = DECAL.CABLES;
    });

    buildInt('spireComLab', 'ANOMALY CORP LAB', 'Dr. Chen Research Wing', 10, 8, GROUND.FLOOR, PROP.WALL_CITY, BIOMES.INDOOR, (m) => {
        m.props[1][1] = PROP.SERVER;
        m.props[1][2] = PROP.MED_POD;
        m.props[1][8] = PROP.TERMINAL_PUBLIC;
        m.props[5][1] = PROP.HYDRO_PLANT;
        m.props[5][2] = PROP.PLANTER_BOX;
        m.props[5][8] = PROP.STARMAP;
        m.decals[4][7] = DECAL.CABLES;
        m.decals[3][4] = DECAL.ACCESS_HATCH;
    });

    // --- ECHO DRIFT INTERIORS (2) ---
    buildInt('echoDriftSanctum', 'ECHO SANCTUM', 'Frequency Chamber', 10, 8, GROUND.CABLE, PROP.WALL_RUINS, BIOMES.INDOOR_ANOMALY, (m) => {
        m.props[1][5] = PROP.ALTAR;
        m.props[1][1] = PROP.MONOLITH;
        m.props[1][8] = PROP.MONOLITH;
        m.decals[2][2] = DECAL.ANOMALY_CRYSTALS;
        m.decals[2][7] = DECAL.ANOMALY_CRYSTALS;
        m.props[5][1] = PROP.PLANTER_BOX;
        m.props[5][8] = PROP.TERMINAL_PUBLIC;
        m.decals[4][5] = DECAL.WOVEN_RUG;
    });

    buildInt('echoDriftArchive', 'ECHO DATA ARCHIVE', 'Pre-War Memory Vault', 10, 8, GROUND.CABLE, PROP.WALL_RUINS, BIOMES.INDOOR, (m) => {
        m.props[1][1] = PROP.SERVER;
        m.props[1][2] = PROP.SERVER;
        m.props[1][6] = PROP.SHELF_RACK;
        m.props[1][7] = PROP.SERVER;
        m.props[1][8] = PROP.TERMINAL_PUBLIC;
        m.props[5][1] = PROP.DESK;
        m.props[5][2] = PROP.SOFA;
        m.decals[4][2] = DECAL.WOVEN_RUG;
        m.decals[3][6] = DECAL.CABLES;
    });

    // --- CENTRAL NODE INTERIORS (5) ---
    buildInt('cnCityHall', 'CENTRAL CITY HALL', 'Governor’s Chamber', 11, 9, GROUND.CITY, PROP.WALL_CITY, BIOMES.INDOOR, (m) => {
        m.props[1][1] = PROP.SERVER;
        m.props[1][2] = PROP.PLANTER_BOX;
        m.props[1][8] = PROP.PLANTER_BOX;
        m.props[1][9] = PROP.TERMINAL_PUBLIC;
        m.props[4][1] = PROP.DESK;
        m.props[4][9] = PROP.DESK;
        m.props[6][2] = PROP.SOFA;
        m.props[6][8] = PROP.SOFA;
        m.decals[4][5] = DECAL.WOVEN_RUG;
        m.decals[5][5] = DECAL.WOVEN_RUG;
    });

    buildInt('cnDockmaster', 'DOCKMASTER OFFICE', 'River Transit Authority', 10, 8, GROUND.FLOOR, PROP.WALL_CITY, BIOMES.INDOOR, (m) => {
        m.props[1][1] = PROP.DESK;
        m.props[1][2] = PROP.SHELF_RACK;
        m.props[1][8] = PROP.TERMINAL_PUBLIC;
        m.props[5][1] = PROP.CRATE;
        m.props[5][2] = PROP.BARREL_CRATE;
        m.props[5][8] = PROP.LOCKERS;
        m.decals[3][5] = DECAL.ACCESS_HATCH;
        m.decals[4][2] = DECAL.FLOOR_GRATE;
    });

    buildInt('cnTechLab', 'CENTRAL TECH LAB', 'Dr. Volt Cybernetics', 10, 8, GROUND.FLOOR, PROP.WALL_CITY, BIOMES.INDOOR, (m) => {
        m.props[1][1] = PROP.SERVER;
        m.props[1][2] = PROP.MED_POD;
        m.props[1][8] = PROP.TERMINAL_PUBLIC;
        m.props[4][1] = PROP.STARMAP;
        m.props[5][8] = PROP.HYDRO_WATER;
        m.props[4][8] = PROP.SHELF_RACK;
        m.decals[4][4] = DECAL.CABLES;
        m.decals[4][5] = DECAL.FLOOR_GRATE;
    });

    buildInt('cnTavern', 'THE RUSTY ANCHOR', 'Riverside Tavern', 10, 8, GROUND.DIRT, PROP.WALL_CITY, BIOMES.INDOOR, (m) => {
        m.props[1][3] = PROP.KITCHEN;
        m.props[1][4] = PROP.SHELF_RACK;
        m.props[2][4] = PROP.BAR_COUNTER;
        m.props[1][1] = PROP.JUKEBOX;
        m.props[1][8] = PROP.TERMINAL_PUBLIC;
        m.props[4][1] = PROP.CAMPFIRE;
        m.decals[4][1] = DECAL.SCORCH_MARK;
        m.props[5][2] = PROP.CAFE_TABLE;
        m.props[5][7] = PROP.CAFE_TABLE;
        m.props[4][8] = PROP.NEON_SIGN;
        m.decals[4][5] = DECAL.WOVEN_RUG;
    });

    buildInt('cnBarracks', 'NODE BARRACKS', 'Central Security Garrison', 10, 8, GROUND.FLOOR, PROP.WALL_CITY, BIOMES.INDOOR, (m) => {
        m.props[1][1] = PROP.BED;
        m.props[1][2] = PROP.LOCKERS;
        m.props[1][6] = PROP.WEAPON_RACK;
        m.props[1][8] = PROP.TERMINAL_PUBLIC;
        m.props[4][1] = PROP.GATE_CONSOLE;
        m.props[5][7] = PROP.CAFE_TABLE;
        m.props[5][8] = PROP.BARREL_CRATE;
        m.decals[3][4] = DECAL.FLOOR_GRATE;
    });

    // --- 15 STANDALONE POI INTERIORS + 4 IMPOSSIBLE VAULTS (19) ---
    for (const p of POIS) {
        const w = (p.id === 'nodeZero' || p.id === 'heavenfall' || p.id === 'purpleHeart' || p.id === 'mirrorChamber') ? 11 : 10;
        const h = 8;
        const isAnom = ['nodeZero', 'purpleHeart', 'mirrorChamber', 'ghostline'].includes(p.id);
        const floorG = isAnom ? GROUND.ANOMALY
            : p.isVault ? GROUND.CABLE
            : (p.id === 'sunkenChapel' || p.id === 'aquaDeep') ? GROUND.SWAMP
            : (p.id === 'dustveil' || p.id === 'boneyard' || p.id === 'eternalRoad') ? GROUND.DIRT
            : GROUND.RUINS;
        const wallP = p.isVault ? PROP.WALL_COMPOUND : PROP.WALL_RUINS;
        const biome = isAnom ? BIOMES.INDOOR_ANOMALY : BIOMES.INDOOR;

        buildInt(p.id, p.name, p.subtitle, w, h, floorG, wallP, biome, (m) => {
            m.props[1][w - 2] = PROP.TERMINAL_PUBLIC;

            if (p.shard) {
                m.props[4][2] = PROP.ITEM_SHARD;
                m.decals[4][2] = DECAL.ANOMALY_CRYSTALS;
                m.shardId = `shard_${p.id}`;
                m.shardGate = p.shardGate || null;
            }

            if (p.id === 'nodeZero') {
                m.props[1][5] = PROP.ALTAR;
                m.props[2][2] = PROP.MONOLITH;
                m.props[2][8] = PROP.MONOLITH;
                m.props[5][8] = PROP.SERVER;
                m.props[5][9] = PROP.SERVER;
                m.decals[2][3] = DECAL.ANOMALY_CRYSTALS;
                m.decals[2][7] = DECAL.ANOMALY_CRYSTALS;
                m.decals[4][5] = DECAL.CABLES;
            } else if (p.id === 'ironworks') {
                m.props[1][1] = PROP.SERVER;
                m.props[1][2] = PROP.MED_POD;
                m.props[5][7] = PROP.BARREL_CRATE;
                m.props[5][8] = PROP.CRATE;
                m.decals[3][5] = DECAL.FLOOR_GRATE;
            } else if (p.id === 'bunker13') {
                m.props[1][1] = PROP.BED;
                m.props[1][2] = PROP.LOCKERS;
                m.props[5][1] = PROP.BROKEN_DRONE;
                m.props[5][7] = PROP.SHELF_RACK;
                m.props[5][8] = PROP.CRATE;
                m.decals[2][2] = DECAL.WOVEN_RUG;
            } else if (p.id === 'dustveil') {
                m.props[1][1] = PROP.TENT;
                m.props[5][7] = PROP.CAMPFIRE;
                m.decals[5][7] = DECAL.SCORCH_MARK;
                m.props[5][8] = PROP.BARREL_CRATE;
                m.decals[3][3] = DECAL.WOVEN_RUG;
            } else if (p.id === 'observatory') {
                m.props[2][4] = PROP.STARMAP;
                m.props[1][1] = PROP.DESK;
                m.props[1][2] = PROP.SHELF_RACK;
                m.props[5][7] = PROP.SOFA;
                m.decals[4][5] = DECAL.WOVEN_RUG;
            } else if (p.id === 'lazarus') {
                m.props[1][1] = PROP.MED_POD;
                m.props[1][2] = PROP.HYDRO_WATER;
                m.props[5][7] = PROP.SERVER;
                m.props[5][8] = PROP.SHELF_RACK;
                m.decals[3][4] = DECAL.FLOOR_GRATE;
            } else if (p.id === 'heavenfall') {
                m.props[1][1] = PROP.WRECKAGE;
                m.decals[2][1] = DECAL.SCORCH_MARK;
                m.props[5][8] = PROP.CRATE;
                m.props[5][9] = PROP.BARREL_CRATE;
                m.decals[3][6] = DECAL.SCRAP_DEBRIS;
            } else if (p.id === 'aquaDeep') {
                m.props[1][1] = PROP.HYDRO_WATER;
                m.props[1][2] = PROP.HYDRO_WATER;
                m.props[5][7] = PROP.HYDRO_PLANT;
                m.props[5][8] = PROP.PLANTER_BOX;
                m.decals[3][5] = DECAL.PUDDLE;
            } else if (p.id === 'sunkenChapel') {
                m.props[1][4] = PROP.ALTAR;
                m.props[5][1] = PROP.CAMPFIRE;
                m.decals[5][1] = DECAL.SCORCH_MARK;
                m.props[5][7] = PROP.HYDRO_WATER;
                m.decals[3][3] = DECAL.SWAMP_REEDS;
                m.decals[4][6] = DECAL.PUDDLE;
            } else if (p.id === 'boneyard') {
                m.props[1][1] = PROP.WRECKAGE;
                m.props[5][7] = PROP.CAMPFIRE;
                m.decals[5][7] = DECAL.SCORCH_MARK;
                m.props[5][8] = PROP.BARREL_CRATE;
                m.decals[2][3] = DECAL.SCRAP_DEBRIS;
            } else if (p.id === 'mirrorChamber') {
                m.props[1][5] = PROP.ALTAR;
                m.props[2][2] = PROP.MONOLITH;
                m.props[2][8] = PROP.MONOLITH;
                m.decals[3][5] = DECAL.ANOMALY_CRYSTALS;
            } else if (p.isVault) {
                m.props[1][1] = PROP.SERVER;
                m.props[1][2] = PROP.WEAPON_RACK;
                m.props[1][4] = PROP.ALTAR;
                m.props[5][7] = PROP.WAR_TABLE;
                m.props[5][8] = PROP.CRATE;
                m.decals[3][5] = DECAL.ACCESS_HATCH;
            } else {
                m.props[1][1] = PROP.SERVER;
                m.props[1][2] = PROP.SHELF_RACK;
                m.props[5][7] = PROP.DESK;
                m.props[5][8] = PROP.BARREL_CRATE;
                m.decals[3][5] = DECAL.CABLES;
            }
        });
    }

    return maps;
}
