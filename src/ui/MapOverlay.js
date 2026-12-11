// ============================================================
// Event Horizon — Instant Cached World Map & Circular Minimap
// Pre-rendered base terrain canvas + real POI/Town/Vault/Dock/Quest markers!
// ============================================================
import { GROUND, PROP } from '../config/constants.js';
import { SETTLEMENTS, POIS, getMapWaypointCoords } from '../world/WorldBlueprint.js';

const GROUND_MINIMAP_COLOR = {
    [GROUND.FLOOR]:   '#334155',
    [GROUND.GRASS]:   '#36583b',
    [GROUND.DIRT]:    '#664e3a',
    [GROUND.SAND]:    '#b5925d',
    [GROUND.SWAMP]:   '#294037',
    [GROUND.WATER]:   '#164e63',
    [GROUND.ROAD]:    '#525866',
    [GROUND.CITY]:    '#2c3444',
    [GROUND.RUINS]:   '#4b5563',
    [GROUND.ANOMALY]: '#6d28d9',
    [GROUND.CABLE]:   '#4c1d95',
    [GROUND.DOCK]:    '#a16207',
};

export class MapOverlay {
    constructor(maps, state) {
        this.maps = maps;
        this.state = state;
        this.miniCanvas = document.getElementById('hud-minimap');
        this.miniCtx = this.miniCanvas?.getContext('2d');
        this.worldCanvas = document.getElementById('worldmap-canvas');
        this.worldCtx = this.worldCanvas?.getContext('2d');

        this.baseWorldCanvas = null;
        this.scale = 3; // 260x180 -> 780x540 razor-sharp world map
        this.miniTimer = 0;
        this._buildBaseWorldMap();
    }

    _buildBaseWorldMap() {
        const wmap = this.maps.world;
        if (!wmap) return;
        const c = document.createElement('canvas');
        c.width = wmap.width * this.scale;
        c.height = wmap.height * this.scale;
        const ctx = c.getContext('2d');
        const s = this.scale;

        for (let y = 0; y < wmap.height; y++) {
            const gRow = wmap.ground[y];
            const pRow = wmap.props[y];
            for (let x = 0; x < wmap.width; x++) {
                let col = GROUND_MINIMAP_COLOR[gRow[x]] || '#1e293b';
                const pr = pRow[x];
                if (pr === PROP.TREE_PINE) col = '#24422a';
                else if (pr === PROP.MONOLITH) col = '#9333ea';
                else if (pr === PROP.WALL_COMPOUND || pr === PROP.WALL_CITY || pr === PROP.WALL_RUINS || pr === PROP.WALL_BARRICADE || pr === PROP.BUILDING_BLOCKER) col = '#64748b';
                else if (pr === PROP.DOOR) col = '#f5b942';
                else if (pr === PROP.CAMPFIRE) col = '#f97316';
                ctx.fillStyle = col;
                ctx.fillRect(x * s, y * s, s, s);
            }
        }
        this.baseWorldCanvas = c;
    }

    exploreAround(wx, wy, radiusChunks = 2) {
        const cx = Math.floor(wx / 10);
        const cy = Math.floor(wy / 10);
        for (let dy = -radiusChunks; dy <= radiusChunks; dy++) {
            for (let dx = -radiusChunks; dx <= radiusChunks; dx++) {
                if (dx * dx + dy * dy <= radiusChunks * radiusChunks + 1) {
                    this.state.markChunkExplored(cx + dx, cy + dy);
                }
            }
        }
    }

    revealVaults() {
        for (const p of POIS) {
            if (p.isVault) this.exploreAround(p.x + 2, p.y + 2, 2);
        }
    }

    revealDocks() {
        const wmap = this.maps.world;
        for (const d of wmap.docks || []) {
            this.exploreAround(d.x, d.y, 1);
        }
    }

    updateMinimap(dt, map, entities) {
        this.miniTimer -= dt;
        if (this.miniTimer > 0) return;
        this.miniTimer = 0.14;
        if (!this.miniCtx || !this.miniCanvas) return;

        const ctx = this.miniCtx;
        const size = this.miniCanvas.width;
        const viewTiles = 28;
        const ts = size / viewTiles;
        const pl = this.state.player;
        const half = viewTiles * 0.5;

        ctx.fillStyle = '#070a12';
        ctx.fillRect(0, 0, size, size);

        const x0 = Math.floor(pl.x - half);
        const y0 = Math.floor(pl.y - half);

        for (let ty = y0; ty <= y0 + viewTiles + 1; ty++) {
            if (ty < 0 || ty >= map.height) continue;
            const gRow = map.ground[ty];
            const pRow = map.props[ty];
            for (let tx = x0; tx <= x0 + viewTiles + 1; tx++) {
                if (tx < 0 || tx >= map.width) continue;
                const sx = (tx - (pl.x - half)) * ts;
                const sy = (ty - (pl.y - half)) * ts;

                const pr = pRow[tx];
                let col = GROUND_MINIMAP_COLOR[gRow[tx]] || '#1e293b';
                // Secret walls intentionally look identical to normal walls on minimap!
                if (pr === PROP.WALL_COMPOUND || pr === PROP.WALL_CITY || pr === PROP.WALL_RUINS || pr === PROP.WALL_BARRICADE || pr === PROP.SECRET_WALL || pr === PROP.BUILDING_BLOCKER) {
                    col = '#64748b';
                } else if (pr === PROP.DOOR) {
                    col = '#f5b942';
                } else if (pr === PROP.TREE_PINE) {
                    col = '#223d28';
                } else if (pr === PROP.ITEM_SHARD || pr === PROP.ITEM_CORE || pr === PROP.ITEM_STAR || pr === PROP.ITEM_CACHE) {
                    col = '#fde047';
                } else if (pr === PROP.CAMPFIRE) {
                    col = '#fb923c';
                } else if (this.state.hasItem('Signal Booster') && (pr === PROP.BROKEN_DRONE || pr === PROP.DESERT_LOG || pr === PROP.CRATE)) {
                    col = '#38bdf8';
                }
                ctx.fillStyle = col;
                ctx.fillRect(sx, sy, ts + 0.6, ts + 0.6);
            }
        }

        // Entity dots
        for (const npc of entities.activeNPCs) {
            if (npc.dead || npc.hidden) continue;
            const sx = (npc.x - (pl.x - half)) * ts;
            const sy = (npc.y - (pl.y - half)) * ts;
            if (sx < 0 || sy < 0 || sx > size || sy > size) continue;
            ctx.fillStyle = npc.isHostile ? '#ef4444' : (npc.hasQuestMarker ? '#f5b942' : '#e848b8');
            ctx.beginPath();
            ctx.arc(sx, sy, npc.isHostile ? 3 : 2.5, 0, Math.PI * 2);
            ctx.fill();
        }
        if (entities.companion) {
            const sx = (entities.companion.x - (pl.x - half)) * ts;
            const sy = (entities.companion.y - (pl.y - half)) * ts;
            ctx.fillStyle = '#38bdf8';
            ctx.beginPath();
            ctx.arc(sx, sy, 3, 0, Math.PI * 2);
            ctx.fill();
        }

        // Active Quest Waypoint Edge Indicator on Minimap!
        const tracked = this.state.getTrackedQuest();
        if (tracked?.targetMap && !map.isInterior && this.state.settings.showWaypoints) {
            const wp = getMapWaypointCoords(tracked.targetMap);
            if (wp) {
                const dx = wp.x - pl.x;
                const dy = wp.y - pl.y;
                const dist = Math.hypot(dx, dy);
                if (dist > 1) {
                    const r = Math.min(size * 0.45, dist * ts);
                    const wx = size * 0.5 + (dx / dist) * r;
                    const wy = size * 0.5 + (dy / dist) * r;
                    ctx.fillStyle = '#f5b942';
                    ctx.beginPath();
                    ctx.arc(wx, wy, 4, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.strokeStyle = '#070a12';
                    ctx.lineWidth = 1.2;
                    ctx.stroke();
                }
            }
        }

        // Player center beacon
        ctx.fillStyle = '#2ef2d6';
        ctx.beginPath();
        ctx.arc(size * 0.5, size * 0.5, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.stroke();
    }

    renderWorldMap(entities) {
        if (!this.worldCtx || !this.worldCanvas || !this.baseWorldCanvas) return;
        const wmap = this.maps.world;
        const s = this.scale;
        const cw = wmap.width * s;
        const ch = wmap.height * s;
        if (this.worldCanvas.width !== cw || this.worldCanvas.height !== ch) {
            this.worldCanvas.width = cw;
            this.worldCanvas.height = ch;
        }
        const ctx = this.worldCtx;
        ctx.drawImage(this.baseWorldCanvas, 0, 0);

        // Fog of war (10x10 tile chunks)
        const chunksX = Math.ceil(wmap.width / 10);
        const chunksY = Math.ceil(wmap.height / 10);
        ctx.fillStyle = 'rgba(7, 10, 18, 0.97)';
        for (let cy = 0; cy < chunksY; cy++) {
            for (let cx = 0; cx < chunksX; cx++) {
                if (!this.state.exploredChunks[`${cx},${cy}`]) {
                    ctx.fillRect(cx * 10 * s, cy * 10 * s, 10 * s, 10 * s);
                }
            }
        }

        // Biome watermark hints in unexplored corners so players have geographic intuition
        ctx.save();
        ctx.font = '700 10px "Courier New", monospace';
        ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
        ctx.textAlign = 'center';
        ctx.fillText('WESTERN DUST', 26 * s, 74 * s);
        ctx.fillText('ANOMALY BELT', 222 * s, 32 * s);
        ctx.fillText('SOUTHERN SWAMP', 92 * s, 164 * s);
        ctx.fillText('GREAT RIVER', 132 * s, 12 * s);

        // River Barge Docks (visible when discovered OR River Map bought)
        const showAllDocks = this.state.hasItem('River Map') || this.state.getFlag('barge_unlocked');
        for (const d of wmap.docks || []) {
            const seen = showAllDocks || this.state.exploredChunks[`${Math.floor(d.x / 10)},${Math.floor(d.y / 10)}`];
            if (!seen) continue;
            ctx.fillStyle = '#38bdf8';
            ctx.fillRect(d.x * s - 3, d.y * s - 3, 6, 6);
            ctx.fillStyle = '#bae6fd';
            ctx.font = '700 9px "Courier New", monospace';
            ctx.fillText('⚓', d.x * s, d.y * s - 5);
        }

        // POIs & Vaults (real diamond/star markers!)
        const chartsBought = !!this.state.getFlag('observatory_charts_bought');
        for (const p of POIS) {
            const cx = Math.floor((p.x + 2) / 10);
            const cy = Math.floor((p.y + 2) / 10);
            const visible = this.state.exploredChunks[`${cx},${cy}`] || (p.isVault && chartsBought) || p.id === 'nodeZero';
            if (!visible) continue;
            const px = (p.x + 2) * s;
            const py = (p.y + 1.5) * s;
            ctx.fillStyle = p.isVault ? '#f5b942' : (p.id === 'nodeZero' ? '#c084fc' : '#2ef2d6');
            ctx.beginPath();
            ctx.moveTo(px, py - 5);
            ctx.lineTo(px + 5, py);
            ctx.lineTo(px, py + 5);
            ctx.lineTo(px - 5, py);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = '#070a12';
            ctx.lineWidth = 1;
            ctx.stroke();

            ctx.font = '700 9px "Courier New", monospace';
            ctx.fillStyle = '#05070e';
            ctx.fillText(p.name, px + 1, py - 8 + 1);
            ctx.fillStyle = p.isVault ? '#fde047' : (p.id === 'nodeZero' ? '#e879f9' : '#99f6e4');
            ctx.fillText(p.name, px, py - 8);
        }

        // Major Settlements (gold markers + labels)
        for (const st of Object.values(SETTLEMENTS)) {
            const discovered = this.state.discoveredLocations.includes(st.name) || this.state.discoveredLocations.includes(st.id) || this.state.exploredChunks[`${Math.floor(st.cx / 10)},${Math.floor(st.cy / 10)}`];
            if (!discovered) continue;
            const sx = st.cx * s;
            const sy = st.cy * s;
            ctx.fillStyle = '#f5b942';
            ctx.beginPath();
            ctx.arc(sx, sy, 4.5, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#070a12';
            ctx.lineWidth = 1.5;
            ctx.stroke();

            ctx.font = '700 10px "Courier New", monospace';
            ctx.fillStyle = '#05070e';
            ctx.fillText(st.name, sx + 1, sy - 8 + 1);
            ctx.fillStyle = '#fef08a';
            ctx.fillText(st.name, sx, sy - 8);
        }

        // Active Quest Waypoint Ring
        const tracked = this.state.getTrackedQuest();
        if (tracked?.targetMap) {
            const wp = getMapWaypointCoords(tracked.targetMap);
            if (wp) {
                const wx = wp.x * s;
                const wy = wp.y * s;
                ctx.strokeStyle = '#f5b942';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.arc(wx, wy, 10, 0, Math.PI * 2);
                ctx.stroke();
            }
        }

        // Player Beacon (shows building entrance if currently indoors)
        let px = this.state.player.x;
        let py = this.state.player.y;
        if (this.state.currentMap !== 'world') {
            const wp = getMapWaypointCoords(this.state.currentMap);
            if (wp) { px = wp.x; py = wp.y; }
        }
        ctx.fillStyle = '#2ef2d6';
        ctx.beginPath();
        ctx.arc(px * s, py * s, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
    }
}
