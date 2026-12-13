// ============================================================
// Event Horizon — Main Engine & Game Loop
// Native Canvas 2D HD-Pixel-Art RPG Engine
// ============================================================
import { GAME_VERSION, GROUND, PROP, BIOMES, SHARD_GOAL } from './config/constants.js';
import { AssetLoader } from './core/AssetLoader.js';
import { AudioEngine } from './core/AudioEngine.js';
import { GameState } from './core/GameState.js';
import { InputManager } from './core/InputManager.js';
import { Navigation } from './world/Navigation.js';
import { generateAllMaps } from './world/WorldGenerator.js';
import { SETTLEMENTS, getWorldBiome } from './world/WorldBlueprint.js';
import { validateWorld } from './world/MapValidator.js';
import { TitleScene } from './render/TitleScene.js';
import { Renderer } from './render/Renderer.js';
import { ParticleSystem } from './render/ParticleSystem.js';
import { EntitySystem, moveWithCollision, findSafeLanding } from './gameplay/EntitySystem.js';
import { Scanner } from './gameplay/Scanner.js';
import { CombatSystem } from './gameplay/CombatSystem.js';
import { getWorldObjectDialogue, checkVaultAccess, SHARD_VISIONS } from './lore/LoreData.js';
import { MapOverlay } from './ui/MapOverlay.js';
import { PDAManager } from './ui/PDAManager.js';
import { UIManager } from './ui/UIManager.js';

class EventHorizonApp {
    constructor() {
        this.canvas = document.getElementById('game-canvas');
        this.titleScene = new TitleScene(document.getElementById('title-fx-canvas'));
        this.assets = new AssetLoader();
        this.state = new GameState();
        this.audio = new AudioEngine();
        this.audio.applySettings(this.state.settings);

        this.maps = generateAllMaps();
        this.particles = new ParticleSystem();
        this.renderer = new Renderer(this.canvas, this.assets);
        this.input = new InputManager(this.canvas, this.state);
        this.mapOverlay = new MapOverlay(this.maps, this.state, this.audio);
        this.scanner = new Scanner(this.state);
        this.combat = new CombatSystem(this.state, this.audio, this.particles, this.renderer);

        this.entities = new EntitySystem(this.maps, this.state, this.audio, this.particles, {
            showToast: (t, s, c) => this.ui?.showToast(t, s, c),
            revealVaults: () => this.mapOverlay.revealVaults(),
            revealDocks: () => this.mapOverlay.revealDocks(),
        });

        this.pda = new PDAManager(this.state, this.audio, this.assets, () => this.ui?.updateHUD(this.currentMap(), this.fps, this._getLocationLabel()));
        this.ui = new UIManager(this.state, this.audio, this.pda, this.mapOverlay, {
            onStartGame: (loadSave) => this.startGame(loadSave),
            onSettingsChanged: (settings) => {
                this.audio.applySettings(settings);
                this.renderer.resize(settings.pixelZoom);
            },
            onRenderWorldMap: () => this.mapOverlay.renderWorldMap(),
        });

        this.portalCooldown = 0;
        this.stepDistance = 0;
        this._zoneCandidate = null;
        this._zoneCandidateTime = 0;
        this._frameErrors = 0;
        this.bladeRunnerTimer = 0;
        this.lastSettlementId = null;
        this.nearestInteract = null;
        this.fps = 60;
        this._fpsAccum = 0;
        this._fpsFrames = 0;
        this._lastWallTs = performance.now();
        this._bindEvents();
        this._exposeStateContract();
        this.boot();
    }

    currentMap() {
        return this.maps[this.state.currentMap] || this.maps.hab;
    }

    async boot() {
        // Hard 10s boot veil deadline so loading can never hang
        const deadline = setTimeout(() => {
            console.warn('[Boot] Veil deadline reached — revealing title screen.');
            this.ui.hideBootVeil();
        }, 10000);

        const result = await this.assets.loadAll((p) => {
            this.ui.setBootProgress(p.ratio, p.key.replace(/_/g, ' ').toUpperCase());
        });
        clearTimeout(deadline);
        this.ui.setBootProgress(1, 'READY');

        // Validate all 42 maps & 72 NPCs at startup
        this.validation = validateWorld(this.maps, this.entities.npcsByMap);
        if (!this.validation.ok) {
            console.error('[MapValidator] World validation issues:', this.validation.errors);
        }

        // First real pointer/key gesture unlocks WebAudio cleanly
        const unlockOnce = () => {
            this.audio.unlock();
            this.audio.setZone(this.ui.inWorld ? this._getAudioZone() : 'title', this.particles.weather);
            window.removeEventListener('pointerdown', unlockOnce);
            window.removeEventListener('keydown', unlockOnce);
        };
        window.addEventListener('pointerdown', unlockOnce);
        window.addEventListener('keydown', unlockOnce);

        setTimeout(() => {
            this.ui.hideBootVeil();
            if (!result.ok) {
                this.ui.showToast('ASSET WARNING', `${result.failed.length} asset(s) failed to load.`, '#ef4444');
            }
            if (this.state.storageBlocked) {
                this.ui.showToast('STORAGE BLOCKED', 'Browser blocked localStorage — saves will not persist.', '#f5b942');
            }
        }, 180);

        this._lastWallTs = performance.now();
        requestAnimationFrame((ts) => this._loop(ts));
    }

    _bindEvents() {
        window.addEventListener('resize', () => {
            this.renderer.resize(this.state.settings.pixelZoom);
        });

        // Pause when the window loses focus or the tab is hidden, so a player who
        // alt-tabs never comes back to a fight they could not see.
        window.addEventListener('blur', () => this.ui.autoPause());
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) this.ui.autoPause();
        });

        // Subscribe to GameState events for feedback toasts & SFX
        this.state.onEvent((type, payload) => {
            if (type === 'level_up') {
                this.audio.play('level_up');
                this.particles.ring(this.state.player.x, this.state.player.y, '#2ef2d6', 2.8, 0.55);
                this.ui.showToast(`LEVEL ${payload.level} REACHED!`, '+20 Max HP, Full Heal & +1 Stat Point [I]', '#2ef2d6');
            } else if (type === 'achievement') {
                this.audio.play('achievement');
                this.ui.showToast(`ACHIEVEMENT: ${payload.title}`, payload.desc, '#f5b942');
            } else if (type === 'damage') {
                this.ui.flashDamage();
            } else if (type === 'game_over') {
                this.ui.showGameOverScreen();
            } else if (type === 'toast') {
                this.ui.showToast(payload.title, payload.subtitle, payload.color);
            }
        });

        // Unified Action Listeners
        this.input.onAction('interact', (_, info) => {
            // Controller A selects the focused menu item (dialogue choice, pause button, title menu)
            if (info?.source === 'gamepad' && this.ui.activateFocusedMenuItem()) return;
            if (this.ui.dialogue) { this.ui.advanceDialogue(); return; }
            if (this.ui.isBlockingGameplay()) return;
            this.handleInteract();
        });
        this.input.onAction('pad_b', () => {
            if (this.ui.goBack()) return;
            if (this.ui.isBlockingGameplay()) return;
            this.combat.tryDash(this.input.getMoveVector());
        });
        const nav = (step) => () => this.ui.navigateMenu(step);
        this.input.onAction('nav_up', nav(-1));
        this.input.onAction('nav_down', nav(1));
        this.input.onAction('nav_up_stick', () => { if (this.ui.isBlockingGameplay()) this.ui.navigateMenu(-1); });
        this.input.onAction('nav_down_stick', () => { if (this.ui.isBlockingGameplay()) this.ui.navigateMenu(1); });
        this.input.onAction('nav_left', () => { this.ui.adjustFocusedSetting(-1); });
        this.input.onAction('nav_right', () => { this.ui.adjustFocusedSetting(1); });
        this.input.onAction('pad_disconnect', () => this.ui.autoPause());
        this.input.onAction('confirm', () => {
            if (this.ui.dialogue) this.ui.advanceDialogue();
        });
        for (let i = 1; i <= 10; i++) {
            this.input.onAction(`choice_${i}`, () => {
                if (this.ui.dialogue) this.ui.selectDialogueChoice(i - 1);
            });
        }
        this.input.onAction('attack', (_, info) => {
            if (this.ui.isBlockingGameplay()) return;
            // Clicks aim at the cursor; F aims at the cursor only while the mouse is in use,
            // otherwise it fires the way the player is facing.
            const m = this.input.mouse;
            const mouseAim = info?.source === 'mouse' ||
                (this.input.device === 'keyboard' && m.active && performance.now() - (m.lastMoveTs || 0) < 2500);
            const aimWorld = mouseAim ? this.renderer.screenToWorld(m.x, m.y) : null;
            this.combat.tryPlayerAttack(this.entities, aimWorld);
        });
        this.input.onAction('dash', () => {
            if (this.ui.isBlockingGameplay()) return;
            this.combat.tryDash(this.input.getMoveVector());
        });
        this.input.onAction('scan', () => this.scan());
        document.getElementById('hud-btn-scan').addEventListener('click', e => {
            e.currentTarget.blur();
            this.scan();
        });
        this.input.onAction('gadget', () => {
            if (this.ui.isBlockingGameplay()) return;
            this.combat.useGadget(this.entities);
        });
        this.input.onAction('inventory', () => {
            if (!this.ui.inWorld || this.ui.paused || this.ui.dialogue || this.ui.isEndScreen()) return;
            this.ui.closeWorldMap();
            this.pda.togglePDA();
        });
        this.input.onAction('journal', () => {
            if (!this.ui.inWorld || this.ui.paused || this.ui.dialogue || this.ui.isEndScreen()) return;
            this.ui.closeWorldMap();
            this.pda.toggleJournal();
        });
        this.input.onAction('map', () => {
            if (!this.ui.inWorld || this.ui.paused || this.ui.dialogue || this.ui.isEndScreen()) return;
            this.ui.toggleWorldMap();
        });
        this.input.onAction('pause', () => {
            if (this.ui.dialogue) { this.ui.closeDialogue(); return; }
            this.ui.togglePause();
        });
        this.input.onAction('toggleHud', () => {
            if (!this.ui.inWorld || this.ui.isBlockingGameplay()) return;
            // Session-only photo mode (not saved), so one stray press never hides the HUD next visit
            this.state.settings.zeroHud = !this.state.settings.zeroHud;
            this.ui.applySettingsUI();
        });
    }

    scan() {
        if (this.ui.isBlockingGameplay() || !this.scanner.scan(this.currentMap())) return;
        this.audio.play(this.scanner.pulse.signal ? 'signal' : 'scan');
        if (!this.currentMap().isInterior) {
            const { x, y } = this.state.player;
            this.mapOverlay.exploreAround(x, y, this.scanner.range >= 14 ? 4 : 3);
        }
    }

    startGame(loadSave = false) {
        if (loadSave && !this.state.load(this.maps)) {
            this.ui.showToast('SAVE UNREADABLE', 'Could not resume. Your previous save was kept.', '#f5b942');
            return;
        }
        // Fresh world maps so looted/cleared tiles always match save cleanly
        this.maps = generateAllMaps();
        this.portalCooldown = this.stepDistance = this.bladeRunnerTimer = 0;
        this.lastSettlementId = this.nearestInteract = this._zoneCandidate = null;
        this.particles.reset();
        this.combat.reset();
        this.scanner.reset();

        if (loadSave) {
            // Sync already-collected pickups & looted crates/drones on map tiles
            this._syncMapPropsWithSave();
        } else {
            this.state.resetFresh(true);
            this.state.currentMap = 'hab';
            this.state.player.x = 5.0;
            this.state.player.y = 5.5;
        }

        // A save made somewhere unstandable (e.g. an old river landing) resumes on solid ground
        const safe = findSafeLanding(this.currentMap(), this.state.player.x, this.state.player.y);
        this.state.player.x = safe.x;
        this.state.player.y = safe.y;

        this.pda.activeTab = 'items';
        this.pda.selectedEchoIdx = null;
        this.pda.selectedItem = null;
        this.mapOverlay.maps = this.maps;
        this._refreshNavigation();
        this.renderer.scanner = this.scanner;
        this.mapOverlay._buildBaseWorldMap();
        this.entities.maps = this.maps;
        this.entities.rebuildRegistry();
        this.entities.loadMap(this.state.currentMap);

        // Explore initial compound chunks so World Map immediately looks alive
        this.mapOverlay.exploreAround(SETTLEMENTS.COMPOUND.cx, SETTLEMENTS.COMPOUND.cy, 2);

        this.renderer.invalidateMapCache();
        this.renderer.snapCamera(this.state.player.x, this.state.player.y);
        this.ui.enterWorldUI();
        this.audio.setZone(this._getAudioZone(), this.particles.weather);
        this.ui.updateHUD(this.currentMap(), this.fps, this._getLocationLabel());
    }

    _refreshNavigation() {
        this.navigation = new Navigation(this.maps, this.state);
        this.mapOverlay.nav = this.navigation;
        this.renderer.nav = this.navigation;
    }

    _syncMapPropsWithSave() {
        // Clear already-collected core, shards, desert logs & mark looted crates/drones visually open!
        if (this.state.hasItem('Optical Data Core') || this.state.getFlag('core_delivered_to')) {
            if (this.maps.astro) this.maps.astro.props[2][2] = PROP.NONE;
        }
        for (const [mid, m] of Object.entries(this.maps)) {
            if (m.shardId && this.state.collectibles.shards.includes(m.shardId)) {
                for (let y = 0; y < m.height; y++) {
                    for (let x = 0; x < m.width; x++) {
                        if (m.props[y][x] === PROP.ITEM_SHARD) m.props[y][x] = PROP.NONE;
                    }
                }
            }
            for (const key of Object.keys(this.state.lootedNodes)) {
                if (!key.startsWith(`${mid}:`)) continue;
                const [xs, ys] = key.slice(mid.length + 1).split(',');
                const tx = Number(xs), ty = Number(ys);
                const pr = m.props[ty]?.[tx];
                if (pr === PROP.CRATE) m.props[ty][tx] = PROP.CRATE_OPEN;
                else if (pr === PROP.BROKEN_DRONE) m.props[ty][tx] = PROP.DRONE_SALVAGED;
                else if (pr === PROP.DESERT_LOG || pr === PROP.ITEM_STAR || pr === PROP.ITEM_CACHE || pr === PROP.SECRET_WALL) {
                    m.props[ty][tx] = PROP.NONE;
                }
            }
        }
    }

    transitionToMap(toMapId, toX, toY, suppressToast = false) {
        const dest = this.maps[toMapId];
        if (!dest) return;
        this.state.currentMap = toMapId;
        const spot = findSafeLanding(dest, toX + 0.5, toY + 0.5);
        this.state.player.x = spot.x;
        this.state.player.y = spot.y;
        this.portalCooldown = 0.55;
        this.combat.reset();
        this.scanner.reset();
        this.particles.reset();
        this.entities.loadMap(toMapId);
        this.renderer.invalidateMapCache();
        this.renderer.snapCamera(this.state.player.x, this.state.player.y);
        this.audio.play('door');
        this.audio.setZone(this._getAudioZone(), this.particles.weather);
        this.ui.clearToasts();
        const inSettlement = toMapId === 'world' && Object.values(SETTLEMENTS).some(
            s => toX >= s.x && toX <= s.x + s.w && toY >= s.y && toY <= s.y + s.h,
        );
        if (!inSettlement && !suppressToast) {
            this.ui.showToast(dest.name, dest.subtitle, dest.biome === BIOMES.INDOOR_ANOMALY ? '#c084fc' : '#2ef2d6');
        }
        this.state.save();
    }

    _getLocationLabel() {
        const map = this.currentMap();
        if (map.isInterior) return map.name;
        const pl = this.state.player;
        for (const s of Object.values(SETTLEMENTS)) {
            if (pl.x >= s.x && pl.x <= s.x + s.w && pl.y >= s.y && pl.y <= s.y + s.h) {
                return s.name;
            }
        }
        const b = getWorldBiome(pl.x, pl.y);
        if (b === 'desert') return 'WESTERN DUST';
        if (b === 'swamp') return 'SOUTHERN SWAMP';
        if (b === 'anomaly') return 'ANOMALY BELT';
        if (b === 'forest') return 'OUTER WILDS';
        return map.name;
    }

    handleInteract() {
        const target = this.nearestInteract;
        if (!target) return;
        const map = this.currentMap();

        if (target.kind === 'npc') {
            const npc = target.entity;
            // Face each other naturally when opening a conversation!
            const dx = npc.x - this.state.player.x;
            const dy = npc.y - this.state.player.y;
            if (Math.abs(dx) > Math.abs(dy)) {
                this.state.player.dir = dx >= 0 ? 'right' : 'left';
                npc.dir = dx >= 0 ? 'left' : 'right';
            } else {
                this.state.player.dir = dy >= 0 ? 'down' : 'up';
                npc.dir = dy >= 0 ? 'up' : 'down';
            }
            const lines = typeof npc.text === 'function' ? npc.text() : npc.text;
            const choices = typeof npc.choices === 'function' ? npc.choices() : (npc.choices || null);
            this.ui.openDialogue({
                speaker: npc.name,
                portrait: npc.portrait || 'hero',
                lines,
                choices,
                onClose: () => {
                    this.entities.syncCompanion(false);
                    this.ui.updateHUD(this.currentMap(), this.fps, this._getLocationLabel());
                },
            });
            return;
        }

        if (target.kind === 'dock') {
            this._openRiverBargeMenu();
            return;
        }

        if (target.kind === 'prop') {
            const { prop, tx, ty } = target;

            // Secret Wall in Compound!
            if (prop === PROP.SECRET_WALL) {
                map.props[ty][tx] = PROP.NONE;
                this._refreshNavigation();
                this.state.markNodeLooted(map.id, tx, ty);
                this.audio.play('secret_wall');
                this.particles.burst(tx + 0.5, ty + 0.5, 14, '#94a3b8', 2.5, 2.5, 0.4, false);
                this.state.unlockAchievement('secret_wall', 'Hidden Passage', 'Discover the secret bulkhead in the Compound wall.');
                this.ui.showToast('SECRET BULKHEAD OPENED', 'An unmarked exit through the Compound wall!', '#f5b942');
                return;
            }

            // Pickups: Core, Shard, Star Fragment, Supply Cache
            if (prop === PROP.ITEM_CORE) {
                map.props[ty][tx] = PROP.NONE;
                this.state.addItem('Optical Data Core', 1);
                this.state.updateQuest('main', 'active', 'Deliver the Optical Data Core to the Tech Priest (Shrine) or Jax the Merc (Nexus-7 Cantina).', 'The Alignment', 'shrine');
                this.audio.play('shard_collect');
                this.particles.burst(tx + 0.5, ty + 0.5, 18, '#2ef2d6', 3.4, 2.6, 0.5, true);
                this.ui.openDialogue({
                    speaker: 'OPTICAL DATA CORE',
                    portrait: 'hero',
                    lines: [
                        'You extract the luminous [Optical Data Core] from the Astrometrics rack.',
                        'It hums warmly in your hand. Deliver it to the Tech Priest in the Shrine — or carry it south to Jax the Merc in Nexus-7.',
                    ],
                });
                return;
            }

            if (prop === PROP.ITEM_SHARD) {
                const gate = map.shardGate;
                if (gate && (this.state.stats[gate.stat] || 1) < gate.min) {
                    this.audio.play('vault_reject');
                    const sName = gate.stat.charAt(0).toUpperCase() + gate.stat.slice(1);
                    this.ui.openDialogue({
                        speaker: 'SINGULARITY SHARD',
                        portrait: 'nodeZero',
                        lines: [
                            'The crystalline Singularity Shard pulses violently inside its containment lock.',
                            `[Requires ${sName} ${gate.min} to safely extract this Shard]`,
                        ],
                    });
                    return;
                }
                map.props[ty][tx] = PROP.NONE;
                const sid = map.shardId || `shard_${map.id}`;
                this.state.collectShard(sid);
                const count = this.state.getShardCount();
                this.audio.play('shard_collect');
                this.particles.ring(tx + 0.5, ty + 0.5, '#c084fc', 3.0, 0.6);
                this.particles.burst(tx + 0.5, ty + 0.5, 22, '#f5b942', 3.8, 2.8, 0.6, true);
                this.ui.openDialogue({
                    speaker: `SINGULARITY SHARD (${count}/${SHARD_GOAL})`,
                    portrait: 'nodeZero',
                    lines: [
                        'Your fingers close around the faceted violet-gold crystal.',
                        SHARD_VISIONS[Math.min(count - 1, SHARD_VISIONS.length - 1)],
                        `> SINGULARITY SHARD ACQUIRED (${count}/${SHARD_GOAL}) • +100 XP`,
                    ],
                });
                return;
            }

            if (prop === PROP.ITEM_STAR) {
                map.props[ty][tx] = PROP.NONE;
                this.state.markNodeLooted(map.id, tx, ty);
                const frags = this.state.incFlag('star_fragments', 1);
                this.state.addScrap(5);
                this.audio.play('item_pickup');
                this.particles.burst(tx + 0.5, ty + 0.5, 14, '#f5b942', 3.0, 2.4, 0.45, true);
                this.ui.showToast('STAR FRAGMENT RECOVERED', `Carrying ${frags} fragment(s) (+5 Scrap). Magpie buys these at The Boneyard!`, '#f5b942');
                return;
            }

            if (prop === PROP.ITEM_CACHE) {
                map.props[ty][tx] = PROP.NONE;
                this.state.markNodeLooted(map.id, tx, ty);
                const scrapAmt = 24 + Math.floor(Math.random() * 16);
                const foods = ['Ration Pack', 'Canned Stew', 'Energy Bar'];
                const food = foods[Math.floor(Math.random() * foods.length)];
                this.state.addScrap(scrapAmt);
                this.state.addItem(food, 1);
                this.audio.play('item_pickup');
                this.particles.burst(tx + 0.5, ty + 0.5, 16, '#2ef2d6', 3.2, 2.5, 0.45, true);
                this.ui.showToast('ORBITAL SUPPLY CACHE', `+${scrapAmt} Scrap & +1 ${food}!`, '#2ef2d6');
                return;
            }

            // Public Transit Terminal inside non-Compound interiors
            if (prop === PROP.TERMINAL_PUBLIC && map.isInterior && !['hab', 'astro', 'hydro', 'shrine', 'gatehouse'].includes(map.id)) {
                this._openFastTravelMenu();
                return;
            }

            // Standard interactive world objects
            const propKeyMap = {
                [PROP.TERMINAL_HAB]: 'habTerminal',
                [PROP.TERMINAL_PUBLIC]: 'habTerminal',
                [PROP.TERRARIUM]: 'terrarium',
                [PROP.KITCHEN]: 'kitchen',
                [PROP.BED]: 'bed',
                [PROP.DESK]: 'desk',
                [PROP.WASTE]: 'waste',
                [PROP.SHOWER]: 'shower',
                [PROP.SOFA]: 'sofa',
                [PROP.JUKEBOX]: 'jukebox',
                [PROP.WAR_TABLE]: 'warTable',
                [PROP.MED_POD]: 'medPod',
                [PROP.WEAPON_RACK]: 'weaponRack',
                [PROP.LOCKERS]: 'lockers',
                [PROP.SHELF_RACK]: 'shelfRack',
                [PROP.CAFE_TABLE]: 'cafeTable',
                [PROP.BAR_COUNTER]: 'barCounter',
                [PROP.PLANTER_BOX]: 'planterBox',
                [PROP.SERVER]: 'server',
                [PROP.STARMAP]: 'starmap',
                [PROP.HYDRO_PLANT]: 'hydroPlant',
                [PROP.HYDRO_WATER]: 'hydroWater',
                [PROP.ALTAR]: 'altar',
                [PROP.GATE_CONSOLE]: 'gateConsole',
                [PROP.CAMPFIRE]: 'campfire',
                [PROP.TENT]: 'tent',
                [PROP.NEON_SIGN]: 'neonSign',
                [PROP.VENDOR_STALL]: 'vendorStall',
                [PROP.CRATE]: 'crate',
                [PROP.CRATE_OPEN]: 'crate',
                [PROP.BROKEN_DRONE]: 'brokenDrone',
                [PROP.DRONE_SALVAGED]: 'brokenDrone',
                [PROP.DESERT_LOG]: 'desertLog',
                [PROP.INTEL_PAD]: 'intelPad',
            };
            if (prop === PROP.TERMINAL_HAB && map.id === 'hab') this.state.setFlag('hab_read', true);
            const dlg = getWorldObjectDialogue(propKeyMap[prop], map.id, tx, ty, this.state, this.audio);
            if (dlg) {
                if (dlg.openedCrate) map.props[ty][tx] = PROP.CRATE_OPEN;
                if (dlg.salvagedDrone) map.props[ty][tx] = PROP.DRONE_SALVAGED;
                if (dlg.clearedPickup) map.props[ty][tx] = PROP.NONE;
                this.ui.openDialogue(dlg);
            }
        }
    }

    _openFastTravelMenu() {
        const discovered = Object.values(SETTLEMENTS).filter(s =>
            this.state.discoveredLocations.includes(s.name) || this.state.discoveredLocations.includes(s.id),
        );
        const choices = discovered.map((s) => ({
            text: `Transit to ${s.name} (+2h, -5 Food, -8 Rest)`,
            effect: () => {
                this.state.advanceTime(2);
                this.state.hunger = Math.max(0, this.state.hunger - 5);
                this.state.fatigue = Math.max(0, this.state.fatigue - 8);
                // Safe courtyard arrival outside building footprints
                this.transitionToMap('world', s.cx, s.y + s.h - 2);
                return null;
            },
        }));
        choices.push({ text: 'Disconnect.', effect: () => null });
        this.ui.openDialogue({
            speaker: 'TRANSIT RELAY TERMINAL',
            portrait: 'kepler',
            lines: ['PRE-WAR TRANSIT NETWORK ONLINE. Select a discovered settlement hub:'],
            choices,
        });
    }

    _openRiverBargeMenu() {
        if (!this.state.getFlag('barge_unlocked') && this.state.leveling.level < 3) {
            this.audio.play('vault_reject');
            this.ui.openDialogue({
                speaker: 'RIVER BARGE STATION',
                portrait: 'warden',
                lines: ['"Automated mooring clamp locked. Reach Level 3 or obtain a River Pass from Governor Sable in Central Node City Hall."'],
            });
            return;
        }
        const docks = this.maps.world.docks || [];
        const choices = docks.map((d) => ({
            text: `Board Barge -> ${d.name} (+1.5h, -4 Food, -3 Rest)`,
            effect: () => {
                this.state.advanceTime(1.5);
                this.state.hunger = Math.max(0, this.state.hunger - 4);
                this.state.fatigue = Math.max(0, this.state.fatigue - 3);
                const spot = findSafeLanding(this.maps.world, d.x - 0.5, d.y + 0.5);
                this.state.player.x = spot.x;
                this.state.player.y = spot.y;
                this.entities.syncCompanion(true);
                this.renderer.snapCamera(this.state.player.x, this.state.player.y);
                this.mapOverlay.exploreAround(d.x, d.y, 2);
                this.audio.play('door');
                this.ui.showToast(d.name, 'River barge docked cleanly.', '#38bdf8');
                return null;
            },
        }));
        choices.push({ text: 'Stay ashore.', effect: () => null });
        this.ui.openDialogue({
            speaker: 'RIVER BARGE TRANSIT',
            portrait: 'sable',
            lines: ['River Pass confirmed. Choose your destination dock along the Great River:'],
            choices,
        });
    }

    _getAudioZone() {
        const map = this.currentMap();
        if (map.isInterior) return map.biome === BIOMES.INDOOR_ANOMALY ? 'indoor_anomaly' : 'indoor';
        const b = getWorldBiome(this.state.player.x, this.state.player.y);
        if (b === 'anomaly') return 'anomaly';
        if (b === 'city') return 'city';
        // Each wild biome has its own recorded music and ambience (the synth treats them alike)
        if (b === 'desert' || b === 'swamp' || b === 'forest') return b;
        return 'wild';
    }

    _getSurfaceSound(map, wx, wy) {
        const tx = Math.floor(wx), ty = Math.floor(wy);
        const g = map.ground[ty]?.[tx];
        if (g === GROUND.GRASS) return 'grass';
        if (g === GROUND.SAND) return 'sand';
        if (g === GROUND.SWAMP) return 'swamp';
        if (g === GROUND.FLOOR || g === GROUND.CITY || g === GROUND.CABLE) return 'metal';
        if (g === GROUND.ANOMALY) return 'anomaly';
        return 'dirt';
    }

    _checkPortalsAndZones(dt) {
        const map = this.currentMap();
        const pl = this.state.player;
        const tx = Math.floor(pl.x);
        const ty = Math.floor(pl.y);

        if (this.portalCooldown > 0) {
            this.portalCooldown -= dt;
        } else if (map.props[ty]?.[tx] === PROP.DOOR) {
            const portal = map.portals?.find(p => p.x === tx && p.y === ty);
            if (portal) {
                if (portal.isVault) {
                    const check = checkVaultAccess(portal.vaultReq, this.state);
                    if (!check.allowed) {
                        this.audio.play('vault_reject');
                        this.portalCooldown = 0.7;
                        pl.y += 1.0; // Step cleanly back onto apron
                        this.ui.openDialogue({ speaker: portal.label, portrait: 'vault', lines: [check.reason] });
                        return;
                    }
                }
                if (portal.opensCompound && !this.state.getFlag('compound_doors_open')) {
                    this.state.setFlag('compound_doors_open', true);
                    this.state.updateQuest('nexus', 'active', 'Follow the cracked highway southeast from the Compound to reach Nexus-7.', 'Neon Oasis', 'NEXUS_7');
                    this.transitionToMap(portal.toMap, portal.toX, portal.toY, true);
                    this.ui.showToast('THE WASTELAND', 'Follow the highway southeast past Rook’s campfire to reach Nexus-7.', '#2ef2d6');
                    return;
                }
                this.transitionToMap(portal.toMap, portal.toX, portal.toY);
                return;
            }
        }

        // Overworld settlement discovery, biome audio, Fog of War & Blade Runner easter egg
        if (!map.isInterior) {
            this.mapOverlay.exploreAround(pl.x, pl.y, 2);
            const curBiome = getWorldBiome(pl.x, pl.y);
            map.biome = curBiome;
            // Only switch the soundscape once a new zone has held for a moment, so walking
            // along a biome border never makes the music and ambience stutter.
            const zone = this._getAudioZone();
            if (zone !== this._zoneCandidate) {
                this._zoneCandidate = zone;
                this._zoneCandidateTime = 0;
            } else {
                this._zoneCandidateTime += dt;
                if (this._zoneCandidateTime >= 1.2) this.audio.setZone(zone, this.particles.weather);
            }

            // Settlement banner & discovery
            let insideSet = null;
            for (const s of Object.values(SETTLEMENTS)) {
                if (pl.x >= s.x && pl.x <= s.x + s.w && pl.y >= s.y && pl.y <= s.y + s.h) {
                    insideSet = s;
                    break;
                }
            }
            if (insideSet && this.lastSettlementId !== insideSet.id) {
                this.lastSettlementId = insideSet.id;
                const firstTime = this.state.discoverLocation(insideSet.name);
                this.audio.play('town_enter');
                this.ui.showToast(insideSet.name, insideSet.subtitle + (firstTime ? ' • DISCOVERED' : ''), '#f5b942');
                if (insideSet.id === 'NEXUS_7' && this.state.quests.nexus?.status === 'active') {
                    this.state.updateQuest('nexus', 'completed', 'Reached the neon oasis of Nexus-7.');
                    this.state.addXP(100);
                }
            } else if (!insideSet) {
                this.lastSettlementId = null;
                // Stepping outside the Compound for the first time activates the Wasteland & Nexus-7 beat!
                if (!this.state.getFlag('compound_doors_open')) {
                    const comp = SETTLEMENTS.COMPOUND;
                    const outsideCompound = pl.x < comp.x - 0.5 || pl.x > comp.x + comp.w + 0.5 || pl.y < comp.y - 0.5 || pl.y > comp.y + comp.h + 0.2;
                    if (outsideCompound) {
                        this.state.setFlag('compound_doors_open', true);
                        this.state.updateQuest('nexus', 'active', 'Follow the cracked highway southeast from the Compound to reach Nexus-7.', 'Neon Oasis', 'NEXUS_7');
                        this.ui.showToast('BEYOND THE WALL', 'Follow the cracked highway southeast toward Rook’s campfire and Nexus-7.', '#2ef2d6');
                        this.audio.play('town_enter');
                    }
                }
            }

            // Blade Runner Neon Rain Alley Easter Egg in Nexus-7!
            const spot = map.bladeRunnerSpot;
            if (spot && !this.state.getFlag('blade_runner_played') && !pl.moving &&
                Math.hypot(pl.x - (spot.x + 0.5), pl.y - (spot.y + 0.5)) < 1.8) {
                this.bladeRunnerTimer += dt;
                if (this.bladeRunnerTimer >= 3.0) {
                    this.state.setFlag('blade_runner_played', true);
                    this.state.addXP(150);
                    this.audio.play('blade_runner');
                    this.particles.ring(pl.x, pl.y, '#e848b8', 3.5, 1.0);
                    this.ui.openDialogue({
                        speaker: 'NEON RAIN FREQUENCY',
                        portrait: 'weaver',
                        lines: [
                            '*Warm analog synth chords swell out of the buzzing neon sign as twilight rain cools your visor...*',
                            '"Every signal you ever sent is still echoing out here in the rain — unless you break the loop."',
                            '> SECRET PARADOX PROTOCOL UNLOCKED (New ending available at Node Zero! +150 XP)',
                        ],
                    });
                }
            } else {
                this.bladeRunnerTimer = 0;
            }
        }
    }

    _loop(nowTs) {
        // Schedule the next frame first: an exception in one frame must never stop the game.
        requestAnimationFrame((t) => this._loop(t));
        try {
            this._frame(nowTs);
        } catch (err) {
            if (this._frameErrors++ < 5) console.error('[Loop] Frame failed:', err);
            this.input.endFrame();
        }
    }

    _frame(nowTs) {
        const wallDt = Math.min(0.1, Math.max(0.001, (nowTs - this._lastWallTs) / 1000));
        this._lastWallTs = nowTs;
        this.input.updateGamepad();

        // Track smoothed FPS
        this._fpsAccum += wallDt;
        this._fpsFrames++;
        if (this._fpsAccum >= 0.5) {
            this.fps = this._fpsFrames / this._fpsAccum;
            this._fpsAccum = 0;
            this._fpsFrames = 0;
        }

        // Interface timers always run on WALL TIME!
        this.ui.updateDialogueWallClock(wallDt);

        if (!this.ui.inWorld) {
            this.titleScene.render(nowTs, this.state.settings);
            this.ui.updateSoundtrack();
            this.input.endFrame();
            return;
        }

        const map = this.currentMap();
        const blocking = this.ui.isBlockingGameplay();

        // Hitstop pauses simulation briefly while rendering & particles stay silky-smooth!
        let simDt = Math.min(0.05, wallDt);
        if (this.combat.hitstopTimer > 0) {
            this.combat.hitstopTimer = Math.max(0, this.combat.hitstopTimer - wallDt);
            simDt *= 0.08;
        }

        if (!blocking) {
            this.scanner.update(simDt);
            // Player movement (8-directional normalized)
            const pl = this.state.player;
            const mv = this.input.getMoveVector();
            if (this.combat.dashTimer <= 0 && (mv.x !== 0 || mv.y !== 0)) {
                // Bog ground drags at careless boots until the Swamp Hermit teaches the safe paths
                const onBog = map.ground[Math.floor(pl.y)]?.[Math.floor(pl.x)] === GROUND.SWAMP && !this.state.getFlag('swamp_guide');
                const spd = 5.3 * this.scanner.stride * this.state.getMoveSpeedModifier() * (onBog ? 0.72 : 1) * simDt;
                const oldX = pl.x, oldY = pl.y;
                moveWithCollision(map, pl, mv.x * spd, mv.y * spd, 0.25, true);
                this.entities.resolvePlayerNPCSeparation(map, pl);
                const movedDist = Math.hypot(pl.x - oldX, pl.y - oldY);
                pl.moving = movedDist > 0.001;
                if (pl.moving) {
                    pl.animTime = (pl.animTime || 0) + simDt;
                    pl.dir = Math.abs(mv.x) > Math.abs(mv.y)
                        ? (mv.x > 0 ? 'right' : 'left')
                        : (mv.y > 0 ? 'down' : 'up');
                    this.stepDistance += movedDist;
                    if (this.stepDistance >= 0.95) {
                        this.stepDistance = 0;
                        this.audio.playFootstep(this._getSurfaceSound(map, pl.x, pl.y));
                    }
                }
            } else {
                pl.moving = this.combat.dashTimer > 0;
            }

            this.state.tickSurvival(simDt, map.biome === BIOMES.ANOMALY || map.biome === BIOMES.INDOOR_ANOMALY);
            this._checkPortalsAndZones(simDt);
            this.combat.update(simDt, this.currentMap(), this.entities);
            this.entities.update(simDt, this.currentMap(), this.combat, this.renderer.lighting);
            this.nearestInteract = this.entities.findNearestInteractable(this.state.player, this.currentMap());
        } else {
            this.state.player.moving = false;
            this.nearestInteract = null;
        }

        // Camera & particles stay alive smoothly
        const activeMap = this.currentMap();
        this.navigation.update();
        this.ui.updateScanner(this.scanner, this.input.device);
        this.renderer.updateCamera(this.state.player.x, this.state.player.y, wallDt, activeMap);
        const viewTilesW = this.renderer.viewW / this.renderer.tileScreenPx;
        const viewTilesH = this.renderer.viewH / this.renderer.tileScreenPx;
        this.particles.update(
            wallDt, this.renderer.camX, this.renderer.camY, viewTilesW, viewTilesH,
            activeMap.biome, this.state.timeOfDay, this.renderer.visibleCampfires,
            this.state.settings.reducedMotion,
        );

        const promptKey = this.input.device === 'gamepad' ? 'A' : (this.input.device === 'touch' ? 'ACT' : 'E');
        const promptObj = this.nearestInteract
            ? { x: this.nearestInteract.x, y: this.nearestInteract.y, key: promptKey, label: this.nearestInteract.label }
            : null;

        this.renderer.render(activeMap, this.state, this.entities, this.combat, this.particles, promptObj, wallDt);
        this.mapOverlay.updateMinimap(wallDt, activeMap, this.entities);
        this.ui.updateHUD(activeMap, this.fps, this._getLocationLabel());

        this.input.endFrame();
    }

    _exposeStateContract() {
        window.__EH = {
            version: GAME_VERSION,
            getState: () => ({
                phase: !this.ui.inWorld ? 'title' : (this.ui.paused ? 'paused' : (this.ui.dialogue ? 'dialogue' : 'play')),
                audio: this.audio.debugState(),
                currentMap: this.state.currentMap,
                mapName: this.currentMap()?.name,
                player: { ...this.state.player },
                level: this.state.leveling.level,
                scrap: this.state.scrap,
                shards: this.state.getShardCount(),
                echoes: this.state.collectibles.echoes.length,
                signals: [...this.state.collectibles.signals],
                scan: { radius: this.scanner.range, cooldown: this.scanner.cooldown, stride: this.scanner.stride },
                quest: this.state.getTrackedQuest()?.id,
                xp: this.state.leveling.xp,
                navigation: this.navigation && {
                    pin: this.navigation.pin, local: this.navigation.local, next: this.navigation.path[0],
                    steps: this.navigation.chartPath.length,
                },
                activeNPCs: this.entities.activeNPCs.length,
                loadedAssets: this.assets.images.size,
                totalAssets: this.assets.totalCount,
                validation: this.validation,
                fps: Math.round(this.fps),
            }),
            // Staging helpers for automated testing of late-game POIs & endings
            stageFlag: (key, value) => {
                this.state.setFlag(key, value);
                return this.state.getFlag(key);
            },
            stageTeleport: (mapId, x, y) => {
                if (this.maps[mapId]) {
                    this.transitionToMap(mapId, x ?? this.maps[mapId].spawnX, y ?? this.maps[mapId].spawnY);
                    return true;
                }
                return false;
            },
        };
    }
}

window.addEventListener('DOMContentLoaded', () => {
    new EventHorizonApp();
});
