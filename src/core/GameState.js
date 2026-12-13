// ============================================================
// Event Horizon — Unified GameState, Save/Load & Settings Store
// ============================================================
import {
    SAVE_KEY, NGPLUS_KEY, SETTINGS_KEY,
    FOOD_ITEMS, SETTINGS_SCHEMA, DEFAULT_BINDINGS, SHARD_GOAL,
} from '../config/constants.js';

import { ENDINGS } from '../lore/Endings.js';
import { SIGNALS } from '../gameplay/Scanner.js';

const ENDINGS_KEY = 'eventHorizonEndings';

function sanitizeSettings(raw) {
    const out = {};
    for (const [k, def] of Object.entries(SETTINGS_SCHEMA)) {
        const v = raw?.[k];
        if (def.type === 'bool') {
            out[k] = typeof v === 'boolean' ? v : def.default;
        } else if (def.type === 'range') {
            const n = Number(v);
            out[k] = Number.isFinite(n) ? Math.max(def.min, Math.min(def.max, n)) : def.default;
        } else if (def.type === 'enum') {
            out[k] = def.options.includes(v) ? v : def.default;
        }
    }
    out.bindings = { ...DEFAULT_BINDINGS };
    if (raw?.bindings && typeof raw.bindings === 'object') {
        for (const k of Object.keys(DEFAULT_BINDINGS)) {
            if (typeof raw.bindings[k] === 'string' && raw.bindings[k].length > 0) {
                out.bindings[k] = raw.bindings[k];
            }
        }
    }
    return out;
}

export class GameState {
    constructor() {
        this.storageBlocked = false;
        this.settings = this.loadSettings();
        this.endings = new Set();
        try {
            const saved = JSON.parse(localStorage.getItem(ENDINGS_KEY) || '[]');
            if (Array.isArray(saved)) for (const id of saved) {
                if (Object.hasOwn(ENDINGS, id)) this.endings.add(id);
            }
        } catch { /* Leave an unreadable archive empty. */ }
        this.listeners = new Set();
        this.resetFresh(false);
    }

    onEvent(fn) {
        this.listeners.add(fn);
        return () => this.listeners.delete(fn);
    }

    emit(type, payload = {}) {
        for (const fn of this.listeners) {
            try { fn(type, payload); } catch (e) { console.error('[GameState listener]', e); }
        }
    }

    loadSettings() {
        let raw = null;
        try {
            raw = localStorage.getItem(SETTINGS_KEY);
        } catch (_) {
            this.storageBlocked = true;
            return sanitizeSettings({});
        }
        let parsed = {};
        try {
            parsed = raw ? JSON.parse(raw) : {};
        } catch (_) {
            parsed = {}; // Unreadable settings: fall back to defaults (storage itself still works)
        }
        // Honor OS reduced-motion preference on first visit
        if (!raw && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
            parsed.reducedMotion = true;
            parsed.screenShake = false;
        }
        const settings = sanitizeSettings(parsed);
        // Zero-HUD photo mode is a moment, not a preference: every session starts with the HUD on
        settings.zeroHud = false;
        return settings;
    }

    saveSettings() {
        this.settings = sanitizeSettings(this.settings);
        try {
            localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings));
        } catch (_) {
            this.storageBlocked = true;
        }
        this.emit('settings', this.settings);
    }

    rebindKey(action, newCode) {
        if (!(action in DEFAULT_BINDINGS)) return;
        const bindings = this.settings.bindings;
        const oldCode = bindings[action];
        // Swap with any action currently holding newCode so two actions never share a key
        for (const [k, v] of Object.entries(bindings)) {
            if (k !== action && v === newCode) {
                bindings[k] = oldCode;
            }
        }
        bindings[action] = newCode;
        this.saveSettings();
    }

    resetFresh(applyNGPlus = true) {
        this.version = 2;
        this.currentMap = 'hab';
        this.player = {
            x: 4,
            y: 5,
            dir: 'down',
            hp: 100,
            maxHp: 100,
            stamina: 100,
            maxStamina: 100,
            weapon: 'Pulse Sidearm',
        };
        this.alignment = 0; // -50 (Resistance/Human) to +50 (Cult/Machine)
        this.scrap = 15;    // Small starting purse so first survival buy is reachable
        this.timeOfDay = 8.0; // 08:00 morning
        this.day = 1;
        this.hunger = 100;
        this.fatigue = 100;
        this.items = { 'Ration Pack': 1 }; // Stackable inventory map
        this.implants = []; // [{ name, bonuses: { stat: val } }]
        this.activeCompanion = null; // 'rook' or null
        this.leveling = { level: 1, xp: 0, nextXp: 100, points: 0 };
        this.stats = { strength: 1, hacking: 1, charisma: 1, survival: 1 };
        this.factionRep = { cult: 0, resistance: 0, nomads: 0, corp: 0, echo: 0 };
        this.achievements = {}; // { id: { title, desc, unlockedAt } }
        this.worldFlags = {
            broadcast_fragments: 0,
            star_fragments: 0,
            desert_logs_found: 0,
            kills: 0,
            blade_runner_played: false,
            game_won: false,
            game_over: false,
        };
        this.lootedNodes = {}; // { "mapId:x,y": true }
        this.collectibles = {
            signals: [],
            shards: [], // ['shard_ironworks', ...]
            echoes: [], // [0, 1, ...] indices into ECHO_ARCHIVE
        };
        this.quests = {
            main: {
                id: 'main',
                title: 'The Alignment',
                status: 'active',
                desc: 'Speak to Tech Priest (Shrine) or visit Astrometrics.',
                targetMap: 'shrine',
            },
        };
        this.pinnedQuestId = 'main';
        this.discoveredLocations = ['COMPOUND'];
        this.exploredChunks = {}; // { "cx,cy": true }
        this.ngPlusCount = 0;
        this.playTimeSec = 0;

        if (applyNGPlus) {
            try {
                const ng = Number(localStorage.getItem(NGPLUS_KEY) || '0');
                if (ng > 0) {
                    this.ngPlusCount = ng;
                    this.alignment = 5;
                    this.scrap += 40;
                    this.collectShard('shard_ngplus_bonus', true);
                    this.unlockAchievement('ng_plus', 'The Loop Closes', 'Begin a New Game+ cycle.');
                }
            } catch (_) {}
        }
    }

    saveSummary() {
        try {
            const d = JSON.parse(localStorage.getItem(SAVE_KEY));
            if (d?.player?.hp > 0 && !d.worldFlags?.game_over) {
                return 'LV ' + (Number(d.leveling?.level) || 1) + ' · DAY ' + (Number(d.day) || 1);
            }
        } catch { /* storage may be unavailable */ }
        return 'UNREADABLE';
    }

    hasSave() {
        try {
            return !!localStorage.getItem(SAVE_KEY);
        } catch (_) {
            return false;
        }
    }

    save() {
        // Never persist a finished run: a 0-HP or post-ending snapshot would load as a broken game
        if (this.worldFlags.game_over || this.worldFlags.game_won) return false;
        try {
            const data = {
                version: this.version,
                currentMap: this.currentMap,
                player: this.player,
                alignment: this.alignment,
                scrap: this.scrap,
                timeOfDay: this.timeOfDay,
                day: this.day,
                hunger: this.hunger,
                fatigue: this.fatigue,
                items: this.items,
                implants: this.implants,
                activeCompanion: this.activeCompanion,
                leveling: this.leveling,
                stats: this.stats,
                factionRep: this.factionRep,
                achievements: this.achievements,
                worldFlags: this.worldFlags,
                lootedNodes: this.lootedNodes,
                collectibles: this.collectibles,
                quests: this.quests,
                pinnedQuestId: this.pinnedQuestId,
                discoveredLocations: this.discoveredLocations,
                exploredChunks: this.exploredChunks,
                ngPlusCount: this.ngPlusCount,
                playTimeSec: this.playTimeSec,
            };
            localStorage.setItem(SAVE_KEY, JSON.stringify(data));
            this.lastSaveFailed = false;
            this.emit('saved');
            return true;
        } catch (err) {
            this.storageBlocked = true;
            this.lastSaveFailed = true;
            console.warn('[GameState] Save failed:', err);
            return false;
        }
    }

    load(maps) {
        try {
            const raw = localStorage.getItem(SAVE_KEY);
            if (!raw) return false;
            const d = JSON.parse(raw);
            if (!d || typeof d !== 'object' || d.worldFlags?.game_over || !(d.player?.hp > 0)) return false;
            // Validate before touching the live run. A missing map or invalid
            // position must never replace a good session or its checkpoint.
            const id = d.currentMap || 'hab';
            if (!Number.isFinite(d.player.x) || !Number.isFinite(d.player.y)) return false;
            if (maps && (!Object.hasOwn(maps, id) || d.player.x < 0 || d.player.y < 0 ||
                d.player.x >= maps[id].width || d.player.y >= maps[id].height)) return false;
            const pin = d.worldFlags?.waypoint;
            if (pin && (!Number.isFinite(pin.x) || !Number.isFinite(pin.y) || typeof pin.label !== 'string' ||
                pin.x < 0 || pin.y < 0 || pin.x >= maps?.world.width || pin.y >= maps?.world.height)) {
                d.worldFlags.waypoint = null;
            }
            if (d.leveling?.nextXp !== undefined && !(d.leveling.nextXp > 0)) return false;
            this.resetFresh(false);
            Object.assign(this, {
                currentMap: d.currentMap || 'hab',
                player: { ...this.player, ...(d.player || {}) },
                alignment: Number.isFinite(d.alignment) ? d.alignment : 0,
                scrap: Number.isFinite(d.scrap) ? d.scrap : 15,
                timeOfDay: Number.isFinite(d.timeOfDay) ? d.timeOfDay : 8.0,
                day: Number.isFinite(d.day) ? d.day : 1,
                hunger: Number.isFinite(d.hunger) ? d.hunger : 100,
                fatigue: Number.isFinite(d.fatigue) ? d.fatigue : 100,
                items: d.items && typeof d.items === 'object' ? d.items : { 'Ration Pack': 1 },
                implants: Array.isArray(d.implants) ? d.implants : [],
                activeCompanion: d.activeCompanion || null,
                leveling: { ...this.leveling, ...(d.leveling || {}) },
                stats: { ...this.stats, ...(d.stats || {}) },
                factionRep: { ...this.factionRep, ...(d.factionRep || {}) },
                achievements: d.achievements || {},
                // A loaded run is always live play: 1.0 let you save on the ending screen, and a
                // stale game_won would silently block every later save and all damage
                worldFlags: { ...this.worldFlags, ...(d.worldFlags || {}), game_won: false, game_over: false },
                lootedNodes: d.lootedNodes || {},
                collectibles: {
                    signals: Array.isArray(d.collectibles?.signals) ? SIGNALS.map(t => t.id).filter(id => d.collectibles.signals.includes(id)) : [],
                    shards: Array.isArray(d.collectibles?.shards) ? d.collectibles.shards : [],
                    echoes: Array.isArray(d.collectibles?.echoes) ? d.collectibles.echoes : [],
                },
                quests: d.quests || this.quests,
                pinnedQuestId: d.pinnedQuestId || 'main',
                discoveredLocations: Array.isArray(d.discoveredLocations) ? d.discoveredLocations : ['COMPOUND'],
                exploredChunks: d.exploredChunks || {},
                ngPlusCount: d.ngPlusCount || 0,
                playTimeSec: d.playTimeSec || 0,
            });
            return true;
        } catch (err) {
            console.warn('[GameState] Load failed:', err);
            return false;
        }
    }

    deleteSave() {
        try {
            localStorage.removeItem(SAVE_KEY);
            localStorage.removeItem(NGPLUS_KEY);
            localStorage.removeItem(ENDINGS_KEY);
        } catch {
            this.storageBlocked = true;
            return false;
        }
        this.endings.clear();
        this.resetFresh(false);
        return true;
    }

    prepNGPlus() {
        try {
            // Replaying an earlier decision must not roll back cycle progress.
            const next = Math.max(Number(localStorage.getItem(NGPLUS_KEY)) || 0, this.ngPlusCount + 1);
            localStorage.setItem(NGPLUS_KEY, String(next));
            localStorage.setItem(ENDINGS_KEY, JSON.stringify([...this.endings]));
        } catch { this.storageBlocked = true; }
    }

    // --- Flag & Loot Node Helpers ---
    getFlag(k) { return this.worldFlags[k]; }
    setFlag(k, v) { this.worldFlags[k] = v; }
    incFlag(k, delta = 1) {
        this.worldFlags[k] = (Number(this.worldFlags[k]) || 0) + delta;
        return this.worldFlags[k];
    }

    isNodeLooted(mapId, x, y) { return !!this.lootedNodes[`${mapId}:${x},${y}`]; }
    markNodeLooted(mapId, x, y) { this.lootedNodes[`${mapId}:${x},${y}`] = true; }

    // --- Stackable Inventory Helpers ---
    addItem(name, qty = 1) {
        this.items[name] = (this.items[name] || 0) + qty;
        this.emit('item_added', { name, qty, total: this.items[name] });
    }

    removeItem(name, qty = 1) {
        const cur = this.items[name] || 0;
        if (cur <= 0) return false;
        const next = cur - qty;
        if (next <= 0) delete this.items[name];
        else this.items[name] = next;
        this.emit('item_removed', { name, qty });
        return true;
    }

    hasItem(name) { return (this.items[name] || 0) > 0; }
    getItemCount(name) { return this.items[name] || 0; }

    eatFood(name) {
        const food = FOOD_ITEMS[name];
        if (!food || !this.hasItem(name)) return null;
        this.removeItem(name, 1);
        this.hunger = Math.min(100, this.hunger + food.hunger);
        if (food.fatigue) this.fatigue = Math.min(100, this.fatigue + food.fatigue);
        if (food.hp) this.heal(food.hp);
        this.emit('ate', { name, food });
        return food;
    }

    // --- Economy & Stats ---
    addScrap(amount) {
        this.scrap = Math.max(0, this.scrap + Math.round(amount));
        if (this.scrap >= 100) {
            this.unlockAchievement('scrap_100', 'Scrap Baron', 'Accumulate 100 Scrap.');
        }
        this.emit('scrap', { amount, total: this.scrap });
    }

    spendScrap(amount) {
        if (this.scrap < amount) return false;
        this.scrap -= amount;
        this.emit('scrap', { amount: -amount, total: this.scrap });
        return true;
    }

    getPrice(basePrice, faction = null) {
        let mod = 1.0;
        if (faction && this.factionRep[faction] >= 40) mod -= 0.15;
        if (faction && this.factionRep[faction] <= -30) mod += 0.2;
        if (faction === 'cult' && this.alignment >= 15) mod -= 0.1;
        if (faction === 'resistance' && this.alignment <= -15) mod -= 0.1;
        return Math.max(1, Math.round(basePrice * mod));
    }

    getEffectiveStat(stat) {
        let base = this.stats[stat] || 1;
        // Companion passive synergy: Rook grants +1 effective combat grit reflected in damage, stats stay pure
        return base;
    }

    upgradeStat(stat) {
        if (this.leveling.points <= 0 || !(stat in this.stats)) return false;
        this.stats[stat] += 1;
        this.leveling.points -= 1;
        this.emit('stat_up', { stat, value: this.stats[stat] });
        return true;
    }

    hasImplant(name) {
        return this.implants.some(i => i.name === name);
    }

    installImplant(name, bonuses) {
        if (this.hasImplant(name)) return false;
        // Support both installImplant('X', { hacking: 1, survival: 1 })
        this.implants.push({ name, bonuses });
        for (const [stat, val] of Object.entries(bonuses)) {
            if (stat in this.stats) this.stats[stat] += val;
        }
        if (this.implants.length >= 4) {
            this.unlockAchievement('fully_upgraded', 'Chrome Over Bone', 'Install 4 cyberware implants.');
        }
        this.emit('implant', { name, bonuses });
        return true;
    }

    // --- Health, Survival & Time ---
    takeDamage(amount, sourceDir = null) {
        if (this.worldFlags.game_over || this.worldFlags.game_won) return 0;
        const diffScale = this.settings.difficulty === 'story' ? 0.55
            : this.settings.difficulty === 'wasteland' ? 1.35 : 1.0;
        // Survival stat grants gentle damage resilience (6% per level above 1, max 35%)
        const armorScale = Math.max(0.65, 1 - (this.stats.survival - 1) * 0.06);
        const dmg = Math.max(1, Math.round(amount * diffScale * armorScale));
        this.player.hp = Math.max(0, this.player.hp - dmg);
        this.emit('damage', { dmg, sourceDir, hp: this.player.hp });
        if (this.player.hp <= 0) {
            this.worldFlags.game_over = true;
            this.emit('game_over');
        }
        return dmg;
    }

    heal(amount) {
        const before = this.player.hp;
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + Math.round(amount));
        const gained = this.player.hp - before;
        if (gained > 0) this.emit('heal', { gained });
        return gained;
    }

    advanceTime(hours) {
        this.timeOfDay += hours;
        while (this.timeOfDay >= 24) {
            this.timeOfDay -= 24;
            this.day += 1;
        }
    }

    tickSurvival(dt, inAnomaly = false) {
        this.playTimeSec += dt;
        this.advanceTime(dt * 0.045); // ~1 in-game hour per 22s

        // Gentle, readable survival drain
        this.hunger = Math.max(0, this.hunger - dt * 0.014);
        this.fatigue = Math.max(0, this.fatigue - dt * 0.011);

        // Starvation drains smoothly by dt (never per-frame instant death!)
        if (this.hunger <= 0 && !this.worldFlags.game_over) {
            this._starveAccum = (this._starveAccum || 0) + dt;
            if (this._starveAccum >= 2.0) {
                this._starveAccum -= 2.0;
                this.takeDamage(3);
                this.emit('toast', { title: 'STARVING', subtitle: 'Eat food from your PDA [I]!', color: '#ef4444' });
            }
        } else {
            this._starveAccum = 0;
        }

        // Subtle anomaly radiation outside safe gear (halved/negated by Anomaly Filter or high Survival)
        if (inAnomaly && !this.hasItem('Anomaly Filter') && this.stats.survival < 4) {
            this._radAccum = (this._radAccum || 0) + dt;
            if (this._radAccum >= 8.0) {
                this._radAccum -= 8.0;
                this.takeDamage(3);
            }
        } else {
            this._radAccum = 0;
        }
    }

    getMoveSpeedModifier() {
        if (this.fatigue <= 15) return 0.72;
        if (this.fatigue <= 35) return 0.88;
        return 1.0;
    }

    sleep(hours) {
        this.advanceTime(hours);
        this.fatigue = Math.min(100, this.fatigue + hours * 15);
        this.hunger = Math.max(0, this.hunger - hours * 2.5);
        if (this.hunger > 25) {
            this.heal(Math.floor(hours * 7));
        }
        this.setFlag('kitchen_used', false);
        this.save();
    }

    // --- Progression, Alignment, Factions, Collectibles ---
    addXP(amount) {
        this.leveling.xp += Math.round(amount);
        let leveled = false;
        while (this.leveling.xp >= this.leveling.nextXp) {
            this.leveling.xp -= this.leveling.nextXp;
            this.leveling.level += 1;
            this.leveling.nextXp = Math.floor(this.leveling.nextXp * 1.45);
            this.leveling.points += 1;
            this.player.maxHp += 20;
            this.player.hp = this.player.maxHp;
            leveled = true;
            if (this.leveling.level >= 2) {
                this.unlockAchievement('lvl_2', 'Awakened', 'Reach Level 2.');
            }
            this.emit('level_up', { level: this.leveling.level, points: this.leveling.points });
        }
        return leveled;
    }

    adjustAlignment(delta) {
        this.alignment = Math.max(-50, Math.min(50, this.alignment + delta));
    }

    getAlignmentTitle() {
        if (this.alignment >= 25) return 'Machine Ascendant';
        if (this.alignment >= 10) return 'Silicon Sympathizer';
        if (this.alignment <= -25) return 'Human Vanguard';
        if (this.alignment <= -10) return 'Flesh Loyalist';
        return 'Balanced Drifter';
    }

    adjustRep(faction, delta) {
        if (!(faction in this.factionRep)) return;
        this.factionRep[faction] = Math.max(-100, Math.min(100, this.factionRep[faction] + delta));
        this.emit('rep', { faction, delta, total: this.factionRep[faction] });
    }

    setCompanion(id) {
        this.activeCompanion = id;
        if (id) this.unlockAchievement('companion_1', 'Not So Lonely', 'Recruit a wasteland companion.');
        this.emit('companion', { id });
    }

    updateQuest(id, status, desc, title = null, targetMap = null) {
        const existing = this.quests[id];
        this.quests[id] = {
            id,
            title: title || existing?.title || id,
            status,
            desc: desc || existing?.desc || '',
            targetMap: targetMap !== null ? targetMap : (existing?.targetMap || null),
        };
        if (status === 'active' && (!this.pinnedQuestId || this.quests[this.pinnedQuestId]?.status !== 'active')) {
            this.pinnedQuestId = id;
        } else if (status === 'completed' && this.pinnedQuestId === id) {
            // Auto-pin next active quest
            const next = Object.values(this.quests).find(q => q.status === 'active');
            this.pinnedQuestId = next ? next.id : null;
        }
        this.emit('quest', this.quests[id]);
    }

    getTrackedQuest() {
        if (this.pinnedQuestId && this.quests[this.pinnedQuestId]?.status === 'active') {
            return this.quests[this.pinnedQuestId];
        }
        return Object.values(this.quests).find(q => q.status === 'active') || null;
    }

    /** Shards counted toward the goal (13 exist in the world, so one is optional). */
    getShardCount() {
        return Math.min(SHARD_GOAL, this.collectibles.shards.length);
    }

    collectShard(shardId, silent = false) {
        if (this.collectibles.shards.includes(shardId)) return false;
        this.collectibles.shards.push(shardId);
        const count = this.getShardCount();
        if (!silent) this.addXP(100);
        if (count >= 1) this.unlockAchievement('shard_1', 'First Glimpse', 'Recover a Singularity Shard.');
        if (count >= SHARD_GOAL) this.unlockAchievement('shard_12', 'Singularity Awakened', `Recover all ${SHARD_GOAL} Singularity Shards.`);
        this.emit('shard', { shardId, count });
        return true;
    }

    collectNextEcho() {
        for (let i = 0; i < 20; i++) {
            if (!this.collectibles.echoes.includes(i)) {
                this.collectibles.echoes.push(i);
                this.addXP(35);
                const count = this.collectibles.echoes.length;
                if (count >= 1) this.unlockAchievement('echo_1', 'Ghost in the Machine', 'Recover an Echo Archive log.');
                if (count >= 20) this.unlockAchievement('echo_20', 'Archivist of the End', 'Recover all 20 Echo Archive logs.');
                this.emit('echo', { index: i, count });
                return i;
            }
        }
        return -1;
    }

    discoverLocation(name) {
        if (!this.discoveredLocations.includes(name)) {
            this.discoveredLocations.push(name);
            if (this.discoveredLocations.length >= 5) {
                this.unlockAchievement('explorer_5', 'Wasteland Cartographer', 'Discover 5 major locations.');
            }
            this.emit('discover', { name });
            return true;
        }
        return false;
    }

    markChunkExplored(cx, cy) {
        const key = `${cx},${cy}`;
        if (!this.exploredChunks[key]) {
            this.exploredChunks[key] = true;
            return true;
        }
        return false;
    }

    unlockAchievement(id, title, desc) {
        if (this.achievements[id]) return false;
        this.achievements[id] = { title, desc, unlockedAt: Date.now() };
        this.addXP(50);
        this.emit('achievement', { id, title, desc });
        return true;
    }

    triggerEnding(id) {
        const { title, text } = ENDINGS[id];
        this.endings.add(id);
        this.setFlag('epilogue_title', title);
        this.setFlag('epilogue_text', text);
        this.setFlag('game_won', true);
        this.prepNGPlus();
        this.emit('ending', { title, text });
    }
}
