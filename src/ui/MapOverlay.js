// ============================================================
// Event Horizon — Instant Cached World Map & Circular Minimap
// Pre-rendered base terrain canvas + real POI/Town/Vault/Dock/Quest markers!
// ============================================================
import { GROUND, PROP } from '../config/constants.js';
import { SETTLEMENTS, POIS, CAMPS } from '../world/WorldBlueprint.js';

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
    constructor(maps, state, audio) {
        this.audio = audio;
        this.maps = maps;
        this.state = state;
        this.miniCanvas = document.getElementById('hud-minimap');
        this.miniCtx = this.miniCanvas?.getContext('2d');
        this.worldCanvas = document.getElementById('worldmap-canvas');
        this.worldCtx = this.worldCanvas?.getContext('2d');

        this.baseWorldCanvas = null;
        this.scale = 4;
        this.worldCanvas.addEventListener('click', e => {
            const r = this.worldCanvas.getBoundingClientRect();
            this._pinAt((e.clientX - r.left) / r.width * this.maps.world.width,
                (e.clientY - r.top) / r.height * this.maps.world.height);
        });
        document.getElementById('clear-pin').onclick = () => {
            this._setPin(null);
            document.getElementById('worldmap-close').focus();
        };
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
        const viewTiles = map.isInterior ? 16 : 28;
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

        this._drawRoute(ctx, this.nav.path, pl, ts, (half - pl.x) * ts, (half - pl.y) * ts, 24);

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

        if (this.nav.local && this.state.settings.showWaypoints) {
            const dx = this.nav.local.x - pl.x, dy = this.nav.local.y - pl.y;
            const dist = Math.hypot(dx, dy);
            if (dist > .8) {
                const r = Math.min(size * .43, dist * ts);
                ctx.save();
                ctx.translate(size / 2 + dx / dist * r, size / 2 + dy / dist * r);
                ctx.rotate(Math.PI / 4);
                ctx.fillStyle = this.nav.color;
                ctx.fillRect(-4, -4, 8, 8);
                ctx.strokeStyle = '#091528';
                ctx.strokeRect(-4, -4, 8, 8);
                ctx.restore();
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

    _drawRoute(ctx, path, start, scale, offX, offY, limit = path.length) {
        if (!path.length || !this.state.settings.showWaypoints) return;
        ctx.save();
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(start.x * scale + offX, start.y * scale + offY);
        for (let i = 0; i < Math.min(path.length, limit); i++) {
            const p = path[i];
            ctx.lineTo(p.x * scale + offX, p.y * scale + offY);
        }
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#050b19af';
        ctx.stroke();
        ctx.lineWidth = 2;
        ctx.strokeStyle = this.nav.color;
        ctx.stroke();
        ctx.restore();
    }

    _places() {
        const seen = (x, y) => this.state.exploredChunks[Math.floor(x / 10) + ',' + Math.floor(y / 10)];
        const known = [];
        for (const s of Object.values(SETTLEMENTS)) {
            const discovered = this.state.discoveredLocations;
            if (seen(s.cx, s.cy) || discovered.includes(s.name) || discovered.includes(s.id)) {
                known.push({ label: s.name, x: s.cx, y: s.cy, color: '#ffca6c' });
            }
        }
        for (const p of POIS) {
            if (seen(p.x+2, p.y+2) || (p.isVault && this.state.getFlag('observatory_charts_bought')) || p.id === 'nodeZero') {
                known.push({ label: p.name, x: p.x + 2, y: p.y + 3, color: p.isVault ? '#ffca6c' : p.id === 'nodeZero' ? '#e597ff' : '#7ee8de' });
            }
        }
        for (const p of CAMPS) {
            if (seen(p.x, p.y)) known.push({ label: p.name, x: p.x, y: p.y, color: '#ffa778' });
        }
        for (const p of this.maps.world.docks) {
            if (seen(p.x, p.y) || this.state.hasItem('River Map') || this.state.getFlag('barge_unlocked')) {
                known.push({ label: p.name, x: p.x, y: p.y, color: '#72cfff' });
            }
        }
        return known;
    }

    _pinAt(x, y) {
        const place = this.places.find(p => Math.hypot(x - p.x, y - p.y) < 3.5);
        // Snap to a reachable bank, apron or street when the tap lands on scenery.
        const origin = this.nav.chartOrigin;
        const grid = this.nav.world;
        grid.route(origin, origin);
        const { width, height } = grid.map;
        let best = null, distance = Infinity;
        for (let j = 0; j < height; j++) {
            for (let i = 0; i < width; i++) {
                const index = j * width + i;
                if (grid.next[index] < 0 || !grid.open[index] || grid.gates.has(index)) continue;
                const d = (i - Math.floor(place?.x ?? x)) ** 2 + (j - Math.floor(place?.y ?? y)) ** 2;
                if (d >= distance) continue;
                distance = d;
                best = { x: i + .5, y: j + .5, label: place?.label || 'Waypoint ' + i + ', ' + j };
            }
        }
        if (best) this._setPin(best);
    }

    _setPin(point) {
        this.nav.setPin(point);
        this.audio.play('ui_click');
        this.renderWorldMap();
    }

    _renderDestinations() {
        const list = document.getElementById('destinations');
        const places = this._places();
        if (JSON.stringify(this.places) !== JSON.stringify(places)) {
            this.places = places;
            list.replaceChildren();
            for (const p of places) {
                const b = document.createElement('button');
                b.className = 'destination';
                b.style.setProperty('--marker', p.color);
                b.textContent = p.label;
                b.onclick = () => this._pinAt(p.x, p.y);
                list.appendChild(b);
            }
        }
        const { pin, destination, chartPath, color } = this.nav;
        const route = document.getElementById('route-info');
        route.style.color = color;
        route.replaceChildren();
        const label = document.createElement('strong');
        label.textContent = destination?.label || 'FREE ROAM';
        const detail = document.createElement('small');
        detail.textContent = destination ? (pin ? 'Waypoint' : 'Quest') + '  /  ' + chartPath.length + ' map steps' : 'Choose a destination';
        route.append(label, detail);
        document.getElementById('clear-pin').disabled = !pin;
        for (const btn of list.children) {
            btn.classList.toggle('selected', btn.textContent === pin?.label);
        }
    }

    renderWorldMap() {
        this.nav.update();
        this._renderDestinations();
        const map = this.maps.world;
        const s = this.scale;
        const cw = map.width * s, ch = map.height * s;
        this.worldCanvas.width = cw;
        this.worldCanvas.height = ch;
        const ctx = this.worldCtx;
        ctx.drawImage(this.baseWorldCanvas, 0, 0);
        const chunksX = Math.ceil(map.width / 10), chunksY = Math.ceil(map.height / 10);
        let explored = 0;
        for (let cy = 0; cy < chunksY; cy++) for (let cx = 0; cx < chunksX; cx++) {
            if (this.state.exploredChunks[cx + ',' + cy]) explored++;
            else {
                ctx.fillStyle = '#051126ba';
                ctx.fillRect(cx * 10 * s, cy * 10 * s, 10 * s, 10 * s);
            }
        }
        const pct = Math.round(explored * 100 / (chunksX * chunksY));
        document.getElementById('survey-progress').textContent = pct + '% SURVEYED';
        ctx.fillStyle = '#a4eaff1a';
        for (let x = 0; x < cw; x += s * 10) ctx.fillRect(x, 0, 1, ch);
        for (let y = 0; y < ch; y += s * 10) ctx.fillRect(0, y, cw, 1);
        ctx.font = '700 18px Chakra, monospace';
        ctx.fillStyle = '#baecff75';
        ctx.textAlign = 'center';
        ctx.fillText('WESTERN DUST', 26 * s, 85 * s);
        ctx.fillText('ANOMALY BELT', 224 * s, 49 * s);
        ctx.fillText('SOUTHERN SWAMP', 112 * s, 172 * s);
        ctx.fillText('GREAT RIVER', 132 * s, 10 * s);

        const { chartOrigin: player, chartPath, destination, color } = this.nav;
        this._drawRoute(ctx, chartPath, player, s, 0, 0);
        const occupied = [];
        ctx.font = '700 16px Chakra, monospace';
        for (const p of this.places) {
            const x = p.x * s, y = p.y * s;
            ctx.fillStyle = '#050c19';
            ctx.fillRect(x - 6, y - 6, 12, 12);
            ctx.fillStyle = p.color;
            ctx.fillRect(x - 4, y - 4, 8, 8);
            const w = ctx.measureText(p.label).width + 12;
            const tx = Math.max(w / 2, Math.min(cw - w / 2, x));
            const ty = [y - 23, y + 23].find(b => !occupied.some(r => Math.abs(tx - r.x) < (w + r.w) / 2 && Math.abs(b - r.y) < 25));
            if (ty === undefined) continue;
            occupied.push({ x: tx, y: ty, w });
            ctx.fillStyle = '#030b18e6';
            ctx.fillRect(tx - w / 2, ty - 11, w, 22);
            ctx.fillStyle = p.color;
            ctx.fillText(p.label, tx, ty + 6);
        }
        if (destination && this.state.settings.showWaypoints) {
            ctx.save();
            ctx.translate(destination.x * s, destination.y * s);
            ctx.rotate(Math.PI / 4);
            ctx.lineWidth = 3;
            ctx.strokeStyle = color;
            ctx.strokeRect(-10, -10, 20, 20);
            ctx.restore();
        }
        ctx.beginPath();
        ctx.arc(player.x * s, player.y * s, 7, 0, 2 * Math.PI);
        ctx.fillStyle = '#02d7b8';
        ctx.fill();
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        ctx.stroke();
    }
}
