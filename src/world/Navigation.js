import { GROUND, PROP, SOLID_PROPS } from '../config/constants.js';
import { getMapWaypointCoords, SETTLEMENTS } from './WorldBlueprint.js';
import { missingSignal, signalTarget } from '../gameplay/Scanner.js';

// Only the gatehouse lets players pass through a building. Its other end
// is one edge on the continental chart, but a real walk on the local map.
export class RouteGrid {
    constructor(map) {
        this.map = map;
        const n = map.width * map.height;
        this.next = new Int32Array(n);
        this.queue = new Int32Array(n);
        this.open = new Uint8Array(n);
        this.gates = new Map();
        for (let y = 0; y < map.height; y++) {
            for (let x = 0; x < map.width; x++) {
                const p = map.props[y][x];
                this.open[y * map.width + x] = map.ground[y][x] !== GROUND.WATER &&
                    !SOLID_PROPS.has(p) && p !== PROP.DOOR;
            }
        }
        for (const p of map.portals || []) {
            if (p.toMap !== 'gatehouse') continue;
            const other = map.portals.find(q => q.toMap === 'gatehouse' && q.x === p.x && q.y !== p.y);
            const id = p.y * map.width + p.x;
            this.gates.set(id, other.y * map.width + other.x);
            this.open[id] = 1;
        }
    }

    // Build the back-pointers once per destination. Moving only follows them.
    route(from, to) {
        const { width: w, height: h } = this.map;
        const { next, queue, open, gates } = this;
        const end = Math.floor(to.y) * w + Math.floor(to.x);
        const start = Math.floor(from.y) * w + Math.floor(from.x);
        if (this.end !== end) {
            this.end = end;
            next.fill(-1);
            next[end] = end;
            let count = 1;
            queue[0] = end;
            const visit = (i, parent) => {
                if (open[i] && next[i] === -1) {
                    queue[count++] = i;
                    next[i] = parent;
                }
            };
            for (let head = 0; head < count; head++) {
                const i = queue[head];
                const x = i % w;
                if (x > 0) visit(i - 1, i);
                if (x < w - 1) visit(i + 1, i);
                if (i >= w) visit(i - w, i);
                if (i < w * (h - 1)) visit(i + w, i);
                // Diagonal steps need clearance on both sides. Never cut a
                // corner, walk diagonally into a solid pickup, or skip a door.
                if (open[i] && !gates.has(i)) {
                    if (x > 0 && open[i - 1]) {
                        if (open[i - w]) visit(i - w - 1, i);
                        if (open[i + w]) visit(i + w - 1, i);
                    }
                    if (x < w - 1 && open[i + 1]) {
                        if (open[i - w]) visit(i - w + 1, i);
                        if (open[i + w]) visit(i + w + 1, i);
                    }
                }
                if (gates.has(i)) visit(gates.get(i), i);
            }
        }
        if (next[start] == null || next[start] < 0) return [];
        const path = [];
        for (let i = start; i !== end;) {
            i = next[i];
            path.push({ x: i % w + .5, y: Math.floor(i / w) + .5 });
        }
        return path;
    }
}

export class Navigation {
    constructor(maps, state) {
        this.maps = maps;
        this.state = state;
        this.world = new RouteGrid(maps.world);
        this.path = [];
        this.chartPath = [];
        this.update();
    }

    get pin() { return this.state.getFlag('waypoint'); }

    setPin(point) {
        this.state.setFlag('waypoint', point);
        this.update();
    }

    getTarget() {
        if (this.pin) return this.pin;
        const quest = this.state.getTrackedQuest();
        const dest = getMapWaypointCoords(quest?.targetMap);
        if (!dest) return null;
        const portal = this.maps.world.portals.find(p => p.toMap === quest.targetMap);
        return {
            x: Math.floor(portal?.x ?? dest.x) + .5,
            y: Math.floor(portal?.y ?? dest.y) + .5,
            label: dest.label, building: portal?.toMap,
        };
    }

    update() {
        const { currentMap: id, player } = this.state;
        const map = this.maps[id];
        const quest = this.state.getTrackedQuest();
        const pin = this.pin;
        if (id === 'world' && pin && Math.hypot(player.x - pin.x, player.y - pin.y) < 1.4) {
            this.state.setFlag('waypoint', null);
            this.state.emit('toast', { title: 'WAYPOINT REACHED', subtitle: pin.label, color: '#63daff' });
        }
        const key = [id, Math.floor(player.x), Math.floor(player.y), quest?.id, quest?.targetMap,
            this.pin?.x, this.pin?.y, this.state.getFlag('hab_read'), this.state.collectibles.signals.length].join('/');
        if (this.key === key) return;
        this.key = key;
        this.destination = this.getTarget();
        this.color = this.pin ? '#65deff' : '#ffce70';
        this.local = this.destination;
        this.chartOrigin = player;
        if (map.isInterior) {
            let exit = map.portals[0];
            if (id === 'gatehouse' && this.destination) {
                const { x, y } = this.destination;
                const c = SETTLEMENTS.COMPOUND;
                const inside = x >= c.x && x <= c.x + c.w && y >= c.y && y < c.y + c.h - 1;
                exit = map.portals.find(p => !!p.opensCompound !== inside);
            }
            this.chartOrigin = { x: exit.toX + .5, y: exit.toY + .5 };
            this.local = this.destination && id !== this.destination.building
                ? { x: exit.x + .5, y: exit.y + .5, label: exit.label } : null;
            if (!this.pin && quest?.id === 'main') {
                if (id === 'hab' && !this.state.getFlag('hab_read')) {
                    this.local = { x: 6.5, y: 1.5, label: 'Hab terminal' };
                }
                if (id === 'astro' && map.props[2][2] === PROP.ITEM_CORE) {
                    this.local = { x: 2.5, y: 2.5, label: 'Optical Data Core' };
                }
            }
            const tape = quest?.id === 'nightShift' && missingSignal(this.state);
            if (!this.pin && tape && signalTarget(tape) === id) this.local = { ...tape, label: tape.title };
        }
        this.chartPath = this.destination ? this.world.route(this.chartOrigin, this.destination) : [];
        this.path = map.isInterior ? (this.local ? new RouteGrid(map).route(player, this.local) : []) : this.chartPath;
    }
}
