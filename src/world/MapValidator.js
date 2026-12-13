// ============================================================
// Event Horizon — Automated Multi-Map & Architectural Validator
// Fail-closed startup verification:
//   - Zero blocked doors, zero NPCs on solid tiles/doors/shards
//   - Full 2-tile front apron clearance on every outdoor building
//     (and BOTH north+south aprons on pass-through Gatehouse!)
//   - Multi-map portal-graph BFS starting directly in Habitation Pod ->
//     Compound -> Pass-Through Gatehouse -> Wasteland -> all 8 towns,
//     all 19 POIs/Vaults, all 5 River Docks & all 3 Desert Logs
//   - At least 12 Singularity Shards exist for the Symbiosis ending.
// ============================================================
import { GROUND, PROP, SOLID_PROPS } from '../config/constants.js';
import { SETTLEMENTS, POIS, CAMPS, DESERT_LOGS } from './WorldBlueprint.js';

export function validateWorld(maps, npcsByMap) {
    const errors = [];
    const warnings = [];
    let checkedPortals = 0;
    let checkedNPCs = 0;
    let shardCount = 0;

    const isWalkable = (map, x, y) => {
        const ix = Math.floor(x);
        const iy = Math.floor(y);
        if (!map || ix < 0 || iy < 0 || ix >= map.width || iy >= map.height) return false;
        if (map.ground[iy][ix] === GROUND.WATER) return false;
        return !SOLID_PROPS.has(map.props[iy][ix]);
    };

    // Multi-map BFS across walkable tiles + portals (proves Hab -> Compound -> Gatehouse -> Wasteland!)
    const runMultiMapBFS = (startMapId, sx, sy) => {
        const visByMap = {};
        for (const [mid, m] of Object.entries(maps)) {
            visByMap[mid] = new Uint8Array(m.width * m.height);
        }
        const startMap = maps[startMapId];
        if (!startMap || !isWalkable(startMap, sx, sy)) return visByMap;

        const ix0 = Math.floor(sx), iy0 = Math.floor(sy);
        const q = [[startMapId, ix0, iy0]];
        visByMap[startMapId][iy0 * startMap.width + ix0] = 1;

        // Index portals by mapId -> "x,y"
        const portalIndex = {};
        for (const [mid, m] of Object.entries(maps)) {
            const mp = new Map();
            for (const p of m.portals || []) mp.set(`${p.x},${p.y}`, p);
            portalIndex[mid] = mp;
        }

        let head = 0;
        while (head < q.length) {
            const [mid, cx, cy] = q[head++];
            const m = maps[mid];
            const vis = visByMap[mid];
            const mp = portalIndex[mid];

            // Step through portal if standing on a DOOR
            const portal = mp.get(`${cx},${cy}`);
            if (portal && maps[portal.toMap]) {
                const dm = maps[portal.toMap];
                const tx = Math.floor(portal.toX), ty = Math.floor(portal.toY);
                if (isWalkable(dm, tx, ty) && !visByMap[portal.toMap][ty * dm.width + tx]) {
                    visByMap[portal.toMap][ty * dm.width + tx] = 1;
                    q.push([portal.toMap, tx, ty]);
                }
            }

            // 4-neighbor walk
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                const nx = cx + dx, ny = cy + dy;
                if (nx < 0 || ny < 0 || nx >= m.width || ny >= m.height) continue;
                const nIdx = ny * m.width + nx;
                if (!vis[nIdx] && isWalkable(m, nx, ny)) {
                    vis[nIdx] = 1;
                    q.push([mid, nx, ny]);
                }
            }
        }
        return visByMap;
    };

    for (const [mapId, map] of Object.entries(maps)) {
        for (let y = 0; y < map.height; y++) {
            for (let x = 0; x < map.width; x++) {
                if (map.props[y][x] === PROP.ITEM_SHARD) shardCount++;
            }
        }

        for (const p of map.portals || []) {
            checkedPortals++;
            if (!maps[p.toMap]) {
                errors.push(`Portal in ${mapId} (${p.x},${p.y}) targets missing map "${p.toMap}"`);
                continue;
            }
            const dest = maps[p.toMap];
            if (!isWalkable(dest, p.toX, p.toY)) {
                errors.push(`Portal ${mapId} (${p.x},${p.y}) -> ${p.toMap} (${p.toX},${p.toY}) lands on blocked tile`);
            }
            const adjWalk = [[0, 1], [0, -1], [1, 0], [-1, 0]].some(([dx, dy]) => isWalkable(map, p.x + dx, p.y + dy));
            if (!adjWalk) {
                errors.push(`Portal source ${mapId} (${p.x},${p.y}) has zero walkable adjacent tiles`);
            }
        }

        const npcs = npcsByMap[mapId] || [];
        for (const npc of npcs) {
            checkedNPCs++;
            const x = Math.floor(npc.x);
            const y = Math.floor(npc.y);
            if (!isWalkable(map, x, y)) {
                errors.push(`NPC "${npc.name}" in ${mapId} (${x},${y}) spawns on non-walkable tile`);
            }
            const prop = map.props[y]?.[x];
            if (prop === PROP.DOOR) {
                errors.push(`NPC "${npc.name}" in ${mapId} (${x},${y}) blocks doorway!`);
            }
            if (prop === PROP.ITEM_SHARD || prop === PROP.ITEM_CORE) {
                errors.push(`NPC "${npc.name}" in ${mapId} (${x},${y}) blocks collectible item!`);
            }
            if (npc.id === 'node_zero' && npc.hidden) {
                errors.push(`CRITICAL: NODE ZERO NPC is hidden — endings unreachable!`);
            }
        }
    }

    const world = maps.world;
    if (world) {
        // 1. Check building door aprons & ensure only pass-through Gatehouse has a north portal
        for (const b of world.buildings || []) {
            for (let dy = 1; dy <= 2; dy++) {
                for (let dx = 1; dx <= 2; dx++) {
                    if (!isWalkable(world, b.x + dx, b.y + b.h - 1 + dy)) {
                        errors.push(`Building "${b.name}" south apron blocked at (${b.x + dx},${b.y + b.h - 1 + dy})`);
                    }
                }
            }
            if (b.isPassThrough) {
                for (let dx = 1; dx <= 2; dx++) {
                    if (!isWalkable(world, b.x + dx, b.y - 1)) {
                        errors.push(`Pass-through "${b.name}" north courtyard apron blocked at (${b.x + dx},${b.y - 1})`);
                    }
                }
            } else {
                const backPortal = world.portals.find(p => p.y === b.y && p.x >= b.x && p.x < b.x + b.w);
                if (backPortal) {
                    errors.push(`Non-pass-through "${b.name}" has north-roof portal at (${backPortal.x},${backPortal.y})`);
                }
            }
        }

        // 2. True End-to-End Multi-Map BFS starting right at New Game spawn inside Habitation Pod!
        const visByMap = runMultiMapBFS('hab', 5, 5);
        const reachW = visByMap.world;
        const idx = (x, y) => Math.floor(y) * world.width + Math.floor(x);

        if (!reachW[idx(CAMPS[0].x + 1, CAMPS[0].y)]) {
            errors.push(`End-to-end BFS failed: cannot travel from Hab -> Compound -> Gatehouse -> Wasteland!`);
        }
        for (const s of Object.values(SETTLEMENTS)) {
            for (const b of s.buildings) {
                if (!visByMap[b.id]?.some(v => v === 1)) {
                    errors.push(`Interior "${b.id}" in ${s.id} unreachable from New Game start!`);
                }
            }
        }
        for (const p of POIS) {
            if (!visByMap[p.id]?.some(v => v === 1)) {
                errors.push(`POI interior "${p.id}" unreachable from New Game start!`);
            }
        }
        for (const d of world.docks || []) {
            if (world.ground[d.y]?.[d.x] !== GROUND.DOCK) {
                errors.push(`River dock ${d.id} at (${d.x},${d.y}) missing DOCK tile!`);
            }
            if (!reachW[idx(d.x, d.y)]) {
                errors.push(`River dock ${d.id} at (${d.x},${d.y}) unreachable from New Game start!`);
            }
        }
        for (const l of DESERT_LOGS) {
            const adj = [[1, 0], [-1, 0], [0, 1], [0, -1], [0, 0]].some(([dx, dy]) => reachW[idx(l.x + dx, l.y + dy)]);
            if (!adj) errors.push(`Desert log "${l.title}" (${l.x},${l.y}) unreachable!`);
        }
    }

    if (shardCount < 12) {
        errors.push(`Only ${shardCount} Singularity Shards placed across maps (need >= 12 for Symbiosis ending)`);
    }

    return {
        ok: errors.length === 0,
        mapCount: Object.keys(maps).length,
        checkedPortals,
        checkedNPCs,
        shardCount,
        errors,
        warnings,
    };
}
