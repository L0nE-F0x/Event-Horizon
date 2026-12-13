// ============================================================
// Event Horizon — Entity, Companion Rook, Wildlife, Encounters & World Events
// ============================================================
import { GROUND, PROP, SOLID_PROPS } from '../config/constants.js';
import { getWorldBiome, isInSafeZone } from '../world/WorldBlueprint.js';
import { buildNPCsByMap } from '../lore/NPCRegistry.js';
import { getBiomeEncounterPool, createEncounterEntity } from '../lore/Encounters.js';

export function isPointSolid(map, wx, wy, radius = 0.26) {
    const minX = Math.floor(wx - radius);
    const maxX = Math.floor(wx + radius);
    const minY = Math.floor(wy - radius);
    const maxY = Math.floor(wy + radius);
    for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
            if (x < 0 || y < 0 || x >= map.width || y >= map.height) return true;
            if (map.ground[y][x] === GROUND.WATER) return true;
            if (SOLID_PROPS.has(map.props[y][x])) return true;
        }
    }
    return false;
}

/**
 * Nearest standable spot to (x, y): searches outward ring by ring for a tile the
 * player can stand on, so fast travel, barges and teleports never drop anyone
 * into a river or inside a wall. Returns tile-centre coordinates.
 */
export function findSafeLanding(map, x, y, maxRadius = 10) {
    if (!isPointSolid(map, x, y, 0.25)) return { x, y };
    const cx = Math.floor(x), cy = Math.floor(y);
    for (let r = 0; r <= maxRadius; r++) {
        let best = null;
        let bestD = Infinity;
        for (let ty = cy - r; ty <= cy + r; ty++) {
            for (let tx = cx - r; tx <= cx + r; tx++) {
                if (Math.max(Math.abs(tx - cx), Math.abs(ty - cy)) !== r) continue;
                if (tx < 1 || ty < 1 || tx >= map.width - 1 || ty >= map.height - 1) continue;
                if (map.props[ty][tx] === PROP.DOOR) continue;
                if (isPointSolid(map, tx + 0.5, ty + 0.5, 0.3)) continue;
                const d = Math.hypot(tx - cx, ty - cy);
                if (d < bestD) { bestD = d; best = { x: tx + 0.5, y: ty + 0.5 }; }
            }
        }
        if (best) return best;
    }
    return { x: cx + 0.5, y: cy + 0.5 };
}

export function moveWithCollision(map, ent, dx, dy, radius = 0.26, allowCornerSlide = false) {
    let moved = false;
    if (dx !== 0) {
        if (!isPointSolid(map, ent.x + dx, ent.y, radius)) {
            ent.x += dx;
            moved = true;
        } else if (allowCornerSlide && Math.abs(dy) < 0.001) {
            // Smooth Zelda/Eastward corner-slide into doorways & gates
            const slide = Math.abs(dx) * 0.85;
            const upFree = !isPointSolid(map, ent.x + dx, ent.y - 0.44, radius);
            const dnFree = !isPointSolid(map, ent.x + dx, ent.y + 0.44, radius);
            if (upFree && !dnFree && !isPointSolid(map, ent.x, ent.y - slide, radius)) {
                ent.y -= slide;
                moved = true;
            } else if (dnFree && !upFree && !isPointSolid(map, ent.x, ent.y + slide, radius)) {
                ent.y += slide;
                moved = true;
            }
        }
    }
    if (dy !== 0) {
        if (!isPointSolid(map, ent.x, ent.y + dy, radius)) {
            ent.y += dy;
            moved = true;
        } else if (allowCornerSlide && Math.abs(dx) < 0.001) {
            const slide = Math.abs(dy) * 0.85;
            const lFree = !isPointSolid(map, ent.x - 0.44, ent.y + dy, radius);
            const rFree = !isPointSolid(map, ent.x + 0.44, ent.y + dy, radius);
            if (lFree && !rFree && !isPointSolid(map, ent.x - slide, ent.y, radius)) {
                ent.x -= slide;
                moved = true;
            } else if (rFree && !lFree && !isPointSolid(map, ent.x + slide, ent.y, radius)) {
                ent.x += slide;
                moved = true;
            }
        }
    }
    return moved;
}

export class EntitySystem {
    constructor(maps, state, audio, particles, uiCallbacks) {
        this.maps = maps;
        this.state = state;
        this.audio = audio;
        this.particles = particles;
        this.ui = uiCallbacks;

        this.npcsByMap = {};
        this.activeNPCs = [];
        this.wildlife = [];
        this.companion = null;

        this.encounterTimer = 26;
        this.wildlifeTimer = 6;
        this.eventTimer = 38;
        this.activeEvent = null;

        this.rebuildRegistry();
    }

    rebuildRegistry() {
        const helpers = {
            defeatNPCById: (id) => this.defeatEntityById(id),
            removeEntityById: (id) => this.removeEntityById(id),
            toast: (t, s, c) => this.ui.showToast?.(t, s, c),
            revealVaults: () => this.ui.revealVaults?.(),
            revealDocks: () => this.ui.revealDocks?.(),
        };
        this.npcsByMap = buildNPCsByMap(this.maps, this.state, this.audio, helpers);
        // Hash IDs for deterministic phase offsets
        for (const list of Object.values(this.npcsByMap)) {
            for (const n of list) {
                n.x = (n.x ?? 4) + 0.5;
                n.y = (n.y ?? 4) + 0.5;
                n.dir = 'down';
                n.idHash = this._hash(n.id || n.name);
                n.animTime = 0;
                n.hitFlash = 0;
                n.stunTimer = 0;
                n.windupTimer = 0;
                n.attackCooldown = 0;
                n.attackAnim = 0;
            }
        }
    }

    _hash(str) {
        let h = 0;
        for (let i = 0; i < str.length; i++) h = ((h << 5) - h + str.charCodeAt(i)) | 0;
        return Math.abs(h % 997);
    }

    loadMap(mapId) {
        this.wildlife = [];
        this.activeEvent = null;
        const baseList = this.npcsByMap[mapId] || [];
        this.activeNPCs = baseList.filter(n => {
            if (n.id === 'drone_forest_1' && this.state.getFlag('drone_forest_1_dead')) return false;
            if (n.id === 'cn_drone_1' && this.state.getFlag('cn_drone_1_dead')) return false;
            if (n.id === 'cn_drone_2' && this.state.getFlag('cn_drone_2_dead')) return false;
            if (n.id === 'rook' && this.state.activeCompanion === 'rook') return false;
            return true;
        });

        this.syncCompanion(true);
    }

    syncCompanion(snapToPlayer = false) {
        if (this.state.activeCompanion === 'rook') {
            if (!this.companion) {
                this.companion = {
                    id: 'companion_rook',
                    name: 'ROOK',
                    isCompanion: true,
                    spriteSheet: 'sprite_rook',
                    portrait: 'rook',
                    x: this.state.player.x - 1.1,
                    y: this.state.player.y,
                    dir: 'down',
                    animTime: 0,
                    attackCooldown: 0,
                    attackAnim: 0,
                    hitFlash: 0,
                    idHash: 77,
                    text: () => ['Watching your six, boss. My plasma rifle’s ready whenever hostiles show up.'],
                    choices: () => [
                        { text: 'Head back to camp for now. (Dismiss)', effect: () => { this.state.setCompanion(null); this.syncCompanion(false); this._restoreCampRook(); return 'ROOK: "Copy that. I’ll be back at the south campfire whenever you need backup."'; } },
                        { text: 'Stay on my flank.', effect: () => null },
                    ],
                };
                snapToPlayer = true; // Fresh companion always starts on a clear tile
            }
            if (snapToPlayer) {
                const map = this.maps[this.state.currentMap];
                const offsets = [[-1, 0], [1, 0], [0, 1], [0, -1], [0, 0]];
                for (const [ox, oy] of offsets) {
                    const tx = this.state.player.x + ox;
                    const ty = this.state.player.y + oy;
                    if (!isPointSolid(map, tx, ty, 0.24)) {
                        this.companion.x = tx;
                        this.companion.y = ty;
                        break;
                    }
                }
            }
            // Hide camp Rook while active
            this.activeNPCs = this.activeNPCs.filter(n => n.id !== 'rook');
        } else {
            this.companion = null;
        }
    }

    _restoreCampRook() {
        const campRook = (this.npcsByMap[this.state.currentMap] || []).find(n => n.id === 'rook');
        if (campRook && !this.activeNPCs.includes(campRook)) this.activeNPCs.push(campRook);
    }

    *allRenderable() {
        for (const n of this.activeNPCs) yield n;
        if (this.companion) yield this.companion;
        for (const w of this.wildlife) yield w;
    }

    defeatEntityById(id) {
        const idx = this.activeNPCs.findIndex(n => n.id === id);
        if (idx === -1) return null;
        const ent = this.activeNPCs[idx];
        if (ent.dead) return null;
        ent.dead = true;
        this.state.incFlag('kills', 1);
        if (ent.id === 'cn_drone_1') this.state.setFlag('cn_drone_1_dead', true);
        if (ent.id === 'cn_drone_2') this.state.setFlag('cn_drone_2_dead', true);
        if (ent.onDefeat) ent.onDefeat();
        this.particles.burst(ent.x, ent.y, 16, ent.enemyType === 'drone' ? '#ff9e3d' : '#ef4444', 3.6, 3.0, 0.45, true);
        this.audio.play('kill');
        this.activeNPCs.splice(idx, 1);
        return ent;
    }

    removeEntityById(id) {
        const idx = this.activeNPCs.findIndex(n => n.id === id);
        if (idx >= 0) this.activeNPCs.splice(idx, 1);
    }

    resolvePlayerNPCSeparation(map, pl) {
        const minDist = 0.56;
        // Never body-block players stepping on or right next to a doorway
        const nearDoor = map.portals?.some(p => Math.hypot(pl.x - (p.x + 0.5), pl.y - (p.y + 0.5)) < 1.15);
        if (nearDoor) return;

        for (const npc of this.activeNPCs) {
            if (npc.dead || npc.hidden || npc.isHostile) continue;
            const dx = pl.x - npc.x;
            const dy = pl.y - npc.y;
            const d = Math.hypot(dx, dy);
            if (d < minDist) {
                const overlap = minDist - d;
                const nx = d > 0.001 ? dx / d : 0;
                const ny = d > 0.001 ? dy / d : 1;
                moveWithCollision(map, pl, nx * overlap * 0.7, ny * overlap * 0.7, 0.24);
            }
        }
    }

    findNearestInteractable(player, map, radius = 1.65) {
        // 1. NPCs first (the companion is handled last: he trails right behind the
        //    player, so he must never shadow the shard, crate or door in front of them)
        let best = null;
        let bestDist = radius;
        for (const npc of this.activeNPCs) {
            if (npc.dead || npc.hidden) continue;
            const d = Math.hypot(npc.x - player.x, npc.y - player.y);
            if (d < bestDist) {
                // Skip non-dialogue pure monsters in combat unless friendly
                if (npc.isHostile && !npc.choices && !npc.text) continue;
                bestDist = d;
                best = { kind: 'npc', entity: npc, x: npc.x, y: npc.y, label: npc.name };
            }
        }
        if (best) return best;
        const propHit = this._findInteractableProp(player, map);
        if (propHit) return propHit;
        // In the first room a player walking along the counter can use the
        // highlighted terminal even if their last step was sideways.
        if (map.id === 'hab' && Math.hypot(player.x - 6.5, player.y - 1.5) < 1.25) {
            return { kind: 'prop', prop: PROP.TERMINAL_HAB, tx: 6, ty: 1, x: 6.5, y: 1.5, label: 'HAB TERMINAL' };
        }
        const c = this.companion;
        if (c && Math.hypot(c.x - player.x, c.y - player.y) < radius) {
            return { kind: 'npc', entity: c, x: c.x, y: c.y, label: c.name };
        }
        return null;
    }

    _findInteractableProp(player, map) {
        // 2. Probe tile ahead and under player for pickups/props/doors
        const dirOff = {
            up: [0, -0.78], down: [0, 0.78], left: [-0.78, 0], right: [0.78, 0],
        }[player.dir] || [0, 0.78];

        const probes = [
            [Math.floor(player.x + dirOff[0]), Math.floor(player.y + dirOff[1])],
            [Math.floor(player.x), Math.floor(player.y)],
        ];

        for (const [tx, ty] of probes) {
            if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) continue;
            const prop = map.props[ty][tx];
            const gnd = map.ground[ty][tx];

            const labelMap = {
                [PROP.SECRET_WALL]: 'INSPECT SEAM',
                [PROP.TERMINAL_HAB]: 'HAB TERMINAL',
                [PROP.TERMINAL_PUBLIC]: map.id === 'world' ? 'PUBLIC TERMINAL' : 'TRANSIT TERMINAL',
                [PROP.BED]: 'REST / SLEEP',
                [PROP.KITCHEN]: 'DISPENSER',
                [PROP.DESK]: 'WORKBENCH',
                [PROP.TERRARIUM]: 'GECKO TERRARIUM',
                [PROP.SERVER]: 'QUANTUM RACK',
                [PROP.STARMAP]: 'STARMAP',
                [PROP.HYDRO_PLANT]: 'HYDROPONICS',
                [PROP.HYDRO_WATER]: 'CISTERN',
                [PROP.ALTAR]: 'TECH ALTAR',
                [PROP.GATE_CONSOLE]: 'CONSOLE',
                [PROP.WASTE]: 'RECYCLER',
                [PROP.SHOWER]: 'CLEANSER',
                [PROP.SOFA]: 'REST ON SOFA',
                [PROP.JUKEBOX]: 'PLAY JUKEBOX',
                [PROP.WAR_TABLE]: 'TACTICAL TABLE',
                [PROP.MED_POD]: 'SURGICAL POD',
                [PROP.WEAPON_RACK]: 'WEAPON LOCKER',
                [PROP.LOCKERS]: 'LOCKERS',
                [PROP.SHELF_RACK]: 'SUPPLY RACK',
                [PROP.CAFE_TABLE]: 'TABLE',
                [PROP.BAR_COUNTER]: 'BAR COUNTER',
                [PROP.PLANTER_BOX]: 'PLANTER',
                [PROP.CAMPFIRE]: 'CAMPFIRE',
                [PROP.TENT]: 'TENT',
                [PROP.VENDOR_STALL]: 'TRADE',
                [PROP.CRATE]: 'PRY CRATE',
                [PROP.CRATE_OPEN]: 'EMPTY CRATE',
                [PROP.BROKEN_DRONE]: 'SALVAGE DRONE',
                [PROP.DRONE_SALVAGED]: 'SALVAGED DRONE',
                [PROP.NEON_SIGN]: 'NEON PYLON',
                [PROP.ITEM_CORE]: 'TAKE DATA CORE',
                [PROP.ITEM_SHARD]: 'CLAIM SHARD',
                [PROP.ITEM_STAR]: 'TAKE STAR FRAGMENT',
                [PROP.ITEM_CACHE]: 'OPEN SUPPLY CACHE',
                [PROP.DESERT_LOG]: 'DOWNLOAD LOG',
                [PROP.INTEL_PAD]: 'INTEL DATAPAD',
            };
            if (prop in labelMap) {
                return { kind: 'prop', prop, tx, ty, x: tx + 0.5, y: ty + 0.5, label: labelMap[prop] };
            }
            if (gnd === GROUND.DOCK) {
                return { kind: 'dock', tx, ty, x: tx + 0.5, y: ty + 0.5, label: 'RIVER BARGE' };
            }
        }
        return null;
    }

    update(dt, map, combat, lighting) {
        const pl = this.state.player;
        const tod = this.state.timeOfDay;
        const isGhostHour = tod >= 23.0 || tod < 1.0;

        // 1. Update NPCs (quest markers, night visibility, wandering, timers)
        let activeCombatants = 0;
        for (let i = this.activeNPCs.length - 1; i >= 0; i--) {
            const npc = this.activeNPCs[i];
            if (npc.dead) continue;
            if (npc.nightOnly) npc.hidden = !isGhostHour;
            if (npc.hidden) continue;

            npc.hasQuestMarker = typeof npc.questCheck === 'function' ? !!npc.questCheck() : false;
            if (npc.hitFlash > 0) npc.hitFlash = Math.max(0, npc.hitFlash - dt);
            if (npc.attackAnim > 0) npc.attackAnim = Math.max(0, npc.attackAnim - dt);
            if (npc.attackCooldown > 0) npc.attackCooldown = Math.max(0, npc.attackCooldown - dt);
            if (npc.stunTimer > 0) {
                npc.stunTimer = Math.max(0, npc.stunTimer - dt);
                npc.moving = false;
                continue;
            }

            // Despawn far temporary encounters cleanly
            if (npc.isEncounter && Math.hypot(npc.x - pl.x, npc.y - pl.y) > 26) {
                this.activeNPCs.splice(i, 1);
                continue;
            }

            // Rival skirmish soldiers shoot at each other!
            if (npc.skirmishTeam) {
                this._updateSkirmishSoldier(npc, dt, map, combat);
                continue;
            }

            // Hostile Combat AI
            if (npc.isHostile) {
                const dist = Math.hypot(pl.x - npc.x, pl.y - npc.y);
                const playerSafe = !map.isInterior && isInSafeZone(pl.x, pl.y);
                if (npc.provokedTimer > 0) npc.provokedTimer -= dt;
                // Safe zones calm hostiles, unless the player opened fire on them from inside one
                if ((!playerSafe || npc.provokedTimer > 0) && dist < 9.5) {
                    npc.aggro = true;
                    activeCombatants++;
                    combat.updateHostileAI(npc, pl, dt, map);
                } else {
                    npc.aggro = false;
                    npc.moving = false;
                    npc.windupTimer = 0;
                }
                continue;
            }

            // Friendly wanderers stroll gently near their anchor point
            if (npc.isWanderer) {
                if (npc._homeX === undefined) { npc._homeX = npc.x; npc._homeY = npc.y; }
                npc._wTimer = (npc._wTimer || 0) - dt;
                const hx = npc._homeX - npc.x, hy = npc._homeY - npc.y;
                const homeDist = Math.hypot(hx, hy);
                if (npc._wTimer <= 0) {
                    npc._wTimer = 1.6 + Math.random() * 2.5;
                    if (homeDist > 3.5) {
                        // Drifted too far: stroll back toward home
                        npc._wx = hx / homeDist; npc._wy = hy / homeDist;
                    } else if (Math.random() < 0.45) {
                        npc._wx = 0; npc._wy = 0;
                    } else {
                        const ang = Math.random() * Math.PI * 2;
                        npc._wx = Math.cos(ang);
                        npc._wy = Math.sin(ang);
                    }
                }
                if (npc._wx || npc._wy) {
                    const spd = 1.15 * dt;
                    npc.moving = moveWithCollision(map, npc, npc._wx * spd, npc._wy * spd, 0.25);
                    // Bumped into something: pause instead of walking on the spot
                    if (!npc.moving) { npc._wx = 0; npc._wy = 0; }
                    npc.animTime += dt;
                    npc.dir = Math.abs(npc._wx) > Math.abs(npc._wy) ? (npc._wx > 0 ? 'right' : 'left') : (npc._wy > 0 ? 'down' : 'up');
                } else {
                    npc.moving = false;
                }
            }
        }

        // Smooth combat music intensity
        const targetIntensity = activeCombatants > 0 ? 1.0 : 0.0;
        this.audio.combatIntensity += (targetIntensity - this.audio.combatIntensity) * Math.min(1, dt * 2.5);

        // 2. Update Companion ROOK (follows smoothly with wall sliding + fires covering bursts!)
        if (this.companion) {
            this._updateCompanion(dt, map, combat);
        }

        // 3. Overworld Wildlife, Biome Encounters & Timed World Events
        if (!map.isInterior) {
            this._updateWildlife(dt, map, pl);
            this._updateEncounters(dt, map, pl);
            this._updateWorldEvents(dt, map, pl, lighting);
        } else {
            lighting.spikeIntensity = 0;
        }
    }

    _updateCompanion(dt, map, combat) {
        const c = this.companion;
        const pl = this.state.player;
        if (c.attackCooldown > 0) c.attackCooldown -= dt;
        if (c.attackAnim > 0) c.attackAnim -= dt;

        const dx = pl.x - c.x;
        const dy = pl.y - c.y;
        const dist = Math.hypot(dx, dy);

        if (dist > 10) {
            // Unstuck warp cleanly near player if separated across a river/wall
            this.syncCompanion(true);
        } else if (dist > 1.45) {
            const spd = (dist > 4 ? 5.6 : 4.4) * dt;
            const nx = dx / dist;
            const ny = dy / dist;
            c.moving = moveWithCollision(map, c, nx * spd, ny * spd, 0.24);
            c.animTime += dt;
            c.dir = Math.abs(nx) > Math.abs(ny) ? (nx > 0 ? 'right' : 'left') : (ny > 0 ? 'down' : 'up');
            // Pinned behind a wall while the player walks away: regroup beside them
            c._stuckTime = c.moving ? 0 : (c._stuckTime || 0) + dt;
            if (c._stuckTime > 1.2 && dist > 2.5) {
                c._stuckTime = 0;
                this.syncCompanion(true);
            }
        } else {
            c.moving = false;
            c._stuckTime = 0;
        }

        // Rook automatically fires covering plasma bursts at nearby aggro'd enemies!
        if (c.attackCooldown <= 0) {
            let target = null;
            let bestD = 7.5;
            for (const npc of this.activeNPCs) {
                if (!npc.isHostile || npc.dead || npc.hidden) continue;
                const d = Math.hypot(npc.x - c.x, npc.y - c.y);
                if (d < bestD && (npc.aggro || d < 5.5)) {
                    bestD = d;
                    target = npc;
                }
            }
            if (target) {
                const ang = Math.atan2(target.y - c.y, target.x - c.x);
                c.dir = Math.abs(Math.cos(ang)) > Math.abs(Math.sin(ang)) ? (Math.cos(ang) > 0 ? 'right' : 'left') : (Math.sin(ang) > 0 ? 'down' : 'up');
                c.attackCooldown = 1.05;
                c.attackAnim = 0.24;
                combat.spawnProjectile(c.x, c.y, Math.cos(ang) * 11.5, Math.sin(ang) * 11.5, 16, true);
                this.audio.play('shoot');
            }
        }
    }

    _updateSkirmishSoldier(npc, dt, map, combat) {
        const foe = this.activeNPCs.find(other => other.skirmishTeam && other.skirmishTeam !== npc.skirmishTeam && !other.dead);
        if (!foe) { npc.moving = false; return; }
        const dx = foe.x - npc.x;
        const dy = foe.y - npc.y;
        const dist = Math.hypot(dx, dy);
        npc.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
        if (dist > 4.2) {
            npc.moving = moveWithCollision(map, npc, (dx / dist) * 2.0 * dt, (dy / dist) * 2.0 * dt, 0.25);
            npc.animTime += dt;
        } else {
            npc.moving = false;
            if (npc.attackCooldown <= 0) {
                npc.attackCooldown = 1.4;
                npc.attackAnim = 0.2;
                const ang = Math.atan2(dy, dx);
                this.particles.burst(npc.x + Math.cos(ang) * 0.4, npc.y + Math.sin(ang) * 0.4, 4, '#ffd166', 2.0, 2, 0.2, true);
                foe.hp = (foe.hp || 50) - 10;
                foe.hitFlash = 0.14;
                if (foe.hp <= 0) this.defeatEntityById(foe.id);
            }
        }
    }

    _updateWildlife(dt, map, pl) {
        this.wildlifeTimer -= dt;
        if (this.wildlifeTimer <= 0 && this.wildlife.length < 6) {
            this.wildlifeTimer = 5 + Math.random() * 6;
            const ang = Math.random() * Math.PI * 2;
            const d = 7 + Math.random() * 6;
            const wx = pl.x + Math.cos(ang) * d;
            const wy = pl.y + Math.sin(ang) * d;
            if (!isPointSolid(map, wx, wy, 0.25)) {
                const biome = getWorldBiome(wx, wy);
                const pool = biome === 'desert' ? ['hare', 'lizard', 'crow']
                    : biome === 'swamp' ? ['moth', 'rat', 'beetle']
                    : biome === 'city' ? ['rat', 'crow', 'beetle']
                    : ['fox', 'hare', 'crow', 'moth', 'beetle'];
                const kind = pool[Math.floor(Math.random() * pool.length)];
                this.wildlife.push({
                    id: `w_${Date.now()}_${Math.random()}`,
                    wildlifeType: kind,
                    x: wx, y: wy,
                    vx: 0, vy: 0,
                    dir: 'right',
                    moving: false,
                    timer: 1,
                    idHash: Math.floor(Math.random() * 500),
                });
            }
        }

        for (let i = this.wildlife.length - 1; i >= 0; i--) {
            const w = this.wildlife[i];
            const dist = Math.hypot(w.x - pl.x, w.y - pl.y);
            if (dist > 22) {
                this.wildlife.splice(i, 1);
                continue;
            }
            if (dist < 3.0) {
                // Scurry away smoothly instead of blocking player!
                const fx = (w.x - pl.x) / Math.max(0.1, dist);
                const fy = (w.y - pl.y) / Math.max(0.1, dist);
                w.vx = fx * 2.8;
                w.vy = fy * 2.8;
                w.moving = true;
            } else {
                w.timer -= dt;
                if (w.timer <= 0) {
                    w.timer = 1.4 + Math.random() * 2.5;
                    if (Math.random() < 0.5) { w.vx = 0; w.vy = 0; w.moving = false; }
                    else {
                        const a = Math.random() * Math.PI * 2;
                        w.vx = Math.cos(a) * 1.1;
                        w.vy = Math.sin(a) * 1.1;
                        w.moving = true;
                    }
                }
            }
            if (w.moving) {
                moveWithCollision(map, w, w.vx * dt, w.vy * dt, 0.18);
                if (Math.abs(w.vx) > 0.1) w.dir = w.vx > 0 ? 'right' : 'left';
            }
        }
    }

    _updateEncounters(dt, map, pl) {
        if (isInSafeZone(pl.x, pl.y)) return;
        this.encounterTimer -= dt;
        if (this.encounterTimer > 0) return;
        this.encounterTimer = 28 + Math.random() * 16;

        const currentEncCount = this.activeNPCs.filter(n => n.isEncounter).length;
        if (currentEncCount >= 3) return;

        // Pick walkable spot 6.5-8.5 tiles from player
        for (let tries = 0; tries < 12; tries++) {
            const ang = Math.random() * Math.PI * 2;
            const dist = 6.5 + Math.random() * 2.5;
            const sx = pl.x + Math.cos(ang) * dist;
            const sy = pl.y + Math.sin(ang) * dist;
            if (isPointSolid(map, sx, sy, 0.35) || isInSafeZone(sx, sy)) continue;

            const biome = getWorldBiome(sx, sy);
            const pool = getBiomeEncounterPool(biome);
            const kind = pool[Math.floor(Math.random() * pool.length)];
            const helpers = {
                defeatNPCById: (id) => this.defeatEntityById(id),
                removeEntityById: (id) => this.removeEntityById(id),
                toast: (t, s, c) => this.ui.showToast?.(t, s, c),
            };
            const ent = createEncounterEntity(kind, sx, sy, this.state, this.audio, helpers);
            ent.dir = sx > pl.x ? 'left' : 'right';
            ent.idHash = this._hash(ent.id);
            ent.animTime = 0;
            ent.hitFlash = 0;
            ent.stunTimer = 0;
            ent.windupTimer = 0;
            ent.attackCooldown = 0.6;
            ent.attackAnim = 0;
            this.activeNPCs.push(ent);

            if (ent.isHostile) {
                this.audio.play('encounter_alert');
                const canTalk = typeof ent.choices === 'function' ? (ent.choices() || []).length > 0 : !!ent.choices?.length;
                this.ui.showToast?.('HOSTILE DETECTED', canTalk ? `${ent.name} nearby! [Click/F] Fight or [E] Negotiate` : `${ent.name} nearby! [Click/F] Fight or [Shift] Dash clear`, '#ef4444');
            } else {
                this.ui.showToast?.('SIGNAL NEARBY', `${ent.name} spotted ahead`, '#2ef2d6');
            }
            break;
        }
    }

    _updateWorldEvents(dt, map, pl, lighting) {
        if (this.activeEvent) {
            this.activeEvent.timer -= dt;
            if (this.activeEvent.type === 'anomaly_spike') {
                lighting.spikeIntensity = Math.min(1, lighting.spikeIntensity + dt * 0.8);
            } else if (this.activeEvent.type === 'meteor_shower') {
                this.activeEvent.dropTick -= dt;
                if (this.activeEvent.dropTick <= 0) {
                    this.activeEvent.dropTick = 5.5;
                    const tx = Math.floor(pl.x + (Math.random() - 0.5) * 14);
                    const ty = Math.floor(pl.y + (Math.random() - 0.5) * 10);
                    if (!isPointSolid(map, tx + 0.5, ty + 0.5, 0.3) && map.props[ty][tx] === PROP.NONE) {
                        this.particles.spawnMeteorStreak(tx + 0.5, ty + 0.5);
                        this.particles.burst(tx + 0.5, ty + 0.5, 14, '#ffd166', 3.4, 2.8, 0.55, true);
                        map.props[ty][tx] = PROP.ITEM_STAR;
                        this.audio.play('meteor');
                    }
                }
            }
            if (this.activeEvent.timer <= 0) {
                // Clean up temporary event NPCs cleanly
                if (this.activeEvent.spawnedIds) {
                    for (const sid of this.activeEvent.spawnedIds) this.removeEntityById(sid);
                }
                this.activeEvent = null;
            }
        } else {
            lighting.spikeIntensity = Math.max(0, lighting.spikeIntensity - dt * 0.5);
            if (isInSafeZone(pl.x, pl.y)) return;
            this.eventTimer -= dt;
            if (this.eventTimer <= 0) {
                this.eventTimer = 50 + Math.random() * 25;
                this._triggerRandomWorldEvent(map, pl);
            }
        }
    }

    _triggerRandomWorldEvent(map, pl) {
        const roll = Math.random();
        if (roll < 0.28) {
            this.activeEvent = { type: 'meteor_shower', timer: 24, dropTick: 1.5 };
            this.ui.showToast?.('METEOR SHOWER', 'Orbital debris streaking gold — watch for Star Fragments!', '#f5b942');
        } else if (roll < 0.48) {
            this.activeEvent = { type: 'anomaly_spike', timer: 18 };
            this.ui.showToast?.('ANOMALY SPIKE', 'Violet resonance surging across the sector!', '#c084fc');
        } else if (roll < 0.64) {
            // Supply drop cache
            for (let i = 0; i < 10; i++) {
                const tx = Math.floor(pl.x + (Math.random() - 0.5) * 12);
                const ty = Math.floor(pl.y + (Math.random() - 0.5) * 10);
                if (!isPointSolid(map, tx + 0.5, ty + 0.5, 0.3) && map.props[ty][tx] === PROP.NONE) {
                    map.props[ty][tx] = PROP.ITEM_CACHE;
                    this.particles.ring(tx + 0.5, ty + 0.5, '#2ef2d6', 2.4, 0.6);
                    this.audio.play('item_pickup');
                    this.activeEvent = { type: 'supply_drop', timer: 10 };
                    this.ui.showToast?.('ORBITAL SUPPLY DROP', 'A supply cache landed nearby!', '#2ef2d6');
                    break;
                }
            }
        } else if (roll < 0.78) {
            // Faction Skirmish — rival troopers actually exchange fire!
            const ax = pl.x - 5, ay = pl.y - 2;
            const bx = pl.x + 5, by = pl.y - 2;
            if (!isPointSolid(map, ax, ay, 0.3) && !isPointSolid(map, bx, by, 0.3)) {
                const idA = `skirmish_res_${Date.now()}`;
                const idB = `skirmish_corp_${Date.now()}`;
                this.activeNPCs.push(
                    { id: idA, name: 'RESISTANCE TROOPER', x: ax, y: ay, spriteSheet: 'sprite_armored', portrait: 'kael', skirmishTeam: 'res', hp: 50, maxHp: 50, dir: 'right', idHash: 11, animTime: 0, attackCooldown: 0.5, attackAnim: 0, hitFlash: 0, text: () => ['"Keep your head down! Corp patrol jumped our flank!"'] },
                    { id: idB, name: 'CORP ENFORCER', x: bx, y: by, spriteSheet: 'sprite_corporate', portrait: 'voss', skirmishTeam: 'corp', hp: 50, maxHp: 50, dir: 'left', idHash: 22, animTime: 0, attackCooldown: 0.7, attackAnim: 0, hitFlash: 0, text: () => ['"Stand clear of Corporate security operations!"'] },
                );
                this.activeEvent = { type: 'faction_skirmish', timer: 32, spawnedIds: [idA, idB] };
                this.ui.showToast?.('FACTION SKIRMISH', 'Resistance & Corp forces clashing nearby!', '#ef4444');
            }
        } else if (roll < 0.90) {
            // Trader Caravan
            const tx = pl.x + 4, ty = pl.y + 2;
            if (!isPointSolid(map, tx, ty, 0.3)) {
                const cid = `caravan_${Date.now()}`;
                this.activeNPCs.push({
                    id: cid, name: 'CARAVAN TRADER', x: tx, y: ty, spriteSheet: 'sprite_ragged', portrait: 'silk',
                    dir: 'left', idHash: 33, animTime: 0, hitFlash: 0,
                    text: () => ['Passing through with fresh convoy rations!', `You have ${this.state.scrap} Scrap.`],
                    choices: () => {
                        const opts = [];
                        if (this.state.scrap >= 10) opts.push({ text: '[10 Scrap] Buy Ration Pack', effect: () => { this.state.spendScrap(10); this.state.addItem('Ration Pack', 1); this.audio.play('item_pickup'); return 'TRADER: "Sealed tight for the road!"'; } });
                        if (this.state.scrap >= 12) opts.push({ text: '[12 Scrap] Buy Energy Bar', effect: () => { this.state.spendScrap(12); this.state.addItem('Energy Bar', 1); this.audio.play('item_pickup'); return 'TRADER: "Keeps your visor awake!"'; } });
                        if (this.state.scrap >= 20) opts.push({ text: '[20 Scrap] Buy EMP Grenade', effect: () => { this.state.spendScrap(20); this.state.addItem('EMP Grenade', 1); this.audio.play('item_pickup'); return 'TRADER: "Salvaged off an orbital drop!"'; } });
                        opts.push({ text: 'Safe roads.', effect: () => null });
                        return opts;
                    },
                });
                this.activeEvent = { type: 'trader_caravan', timer: 42, spawnedIds: [cid] };
                this.ui.showToast?.('TRADER CARAVAN', 'A wandering supply caravan halted nearby!', '#f5b942');
            }
        }
    }
}
