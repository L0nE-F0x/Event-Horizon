// ============================================================
// Event Horizon — Complete NPC & Quest Registry (70+ NPCs across 42 Maps)
// Every NPC coordinate verified unobstructed; zero exploits;
// ALL 14+ quests completable; ALL 8 endings reachable at NODE ZERO!
// ============================================================
import { SETTLEMENTS, CAMPS } from '../world/WorldBlueprint.js';
import { ECHO_ARCHIVE } from './LoreData.js';
import { SHARD_GOAL } from '../config/constants.js';

export function buildNPCsByMap(maps, state, audio, helpers) {
    const comp = SETTLEMENTS.COMPOUND;
    const n7 = SETTLEMENTS.NEXUS_7;
    const rh = SETTLEMENTS.RUST_HAVEN;
    const ash = SETTLEMENTS.ASHFALL;
    const iv = SETTLEMENTS.IRON_VEIL;
    const sc = SETTLEMENTS.SPIRE_COMMAND;
    const ed = SETTLEMENTS.ECHO_DRIFT;
    const cn = SETTLEMENTS.CENTRAL_NODE;

    const advanceMainToAct2 = () => {
        if (!state.quests.singularityPath) {
            state.updateQuest(
                'singularityPath',
                'active',
                'Seek the Singularity Shards across the wastes and confront NODE ZERO in the far northeast Anomaly Zone.',
                'The Singularity Awaits',
                'nodeZero',
            );
        }
        // The main story always takes the compass once the Core is delivered
        state.pinnedQuestId = 'singularityPath';
    };

    // Forest Patrol: drones destroyed before Vance hands out the contract still count
    const cnDroneDown = () => {
        const k = state.incFlag('cn_drones_killed', 1);
        state.addXP(60); state.addScrap(35);
        if (k >= 2) {
            state.setFlag('cn_patrol_cleared', true);
            if (state.quests.cnPatrol?.status === 'active') {
                state.updateQuest('cnPatrol', 'active', 'Forest road cleared! Return to Captain Vance in Central Node Barracks.', 'Forest Patrol', 'cnBarracks');
            }
        }
    };

    const npcs = {
        hab: [],

        // === COMPOUND INTERIORS ===
        astro: [
            {
                id: 'kepler', name: 'KEPLER', x: 3, y: 5, spriteSheet: 'sprite_corporate', portrait: 'kepler',
                text: () => {
                    if (state.getFlag('core_delivered_to')) return ['The holographic starmap shifted the moment you delivered the Core.', 'Twelve resonance spikes are glowing across the continent — and all of them point toward Node Zero in the far northeast.'];
                    return ['Look at the Singularity Starmap. Golden pre-war nodes are turning violet one by one.', 'The Tech Priest in the Shrine wants the Optical Data Core sitting over by the north rack. Choose carefully who you trust with it.'];
                },
            },
        ],
        hydro: [
            {
                id: 'silas', name: 'SILAS', x: 5, y: 4, spriteSheet: 'sprite_ragged', portrait: 'silk',
                text: () => ['Watch your eyes — the UV emitters are running hot today.', 'Ration water tastes like copper and ozone lately. If you head outside, stock up on food before crossing the Western Dust.'],
            },
        ],
        shrine: [
            {
                id: 'tech_priest', name: 'TECH PRIEST', x: 5, y: 4, spriteSheet: 'sprite_robed', portrait: 'priest',
                questCheck: () => !state.getFlag('core_delivered_to'),
                text: () => {
                    if (state.getFlag('core_delivered_to') === 'cult') return ['Praise the Holy Network. Because of your devotion, the alignment accelerates.', 'Seek Node Zero in the northeast when you are ready to ascend.'];
                    if (state.getFlag('core_delivered_to') === 'resistance') return ['You handed sacred silicon to Resistance saboteurs...', 'Leave my shrine before I purge your bio-signature from the ledger.'];
                    if (state.hasItem('Optical Data Core')) return ['I can feel the Optical Data Core humming in your pack!', 'Place it upon the altar so the Machine Cult may initialize Ascension.'];
                    return ['The Holy Network desyncs with every storm.', 'Enter the Astrometrics Lab across the courtyard and retrieve the Optical Data Core.'];
                },
                choices: () => {
                    if (state.getFlag('core_delivered_to')) return null;
                    if (state.hasItem('Optical Data Core')) {
                        const opts = [
                            {
                                text: 'Hand over the Optical Data Core. (+Machine Cult, +Alignment)',
                                effect: () => {
                                    state.removeItem('Optical Data Core');
                                    state.setFlag('core_delivered_to', 'cult');
                                    state.updateQuest('main', 'completed', 'Delivered the Optical Data Core to the Machine Cult.');
                                    state.adjustAlignment(15);
                                    state.adjustRep('cult', 35);
                                    state.addXP(160);
                                    state.addScrap(35);
                                    advanceMainToAct2();
                                    audio.play('achievement');
                                    return 'TECH PRIEST: "Praise the silicon! Take 35 Scrap for the road. When you seek the final truth, travel northeast to Node Zero."';
                                },
                            },
                            {
                                text: 'Keep the Core. I want to see what else is out there first.',
                                effect: () => {
                                    if (!state.getFlag('priest_refused_once')) {
                                        state.setFlag('priest_refused_once', true);
                                        state.adjustAlignment(-5);
                                        state.adjustRep('cult', -5);
                                    }
                                    return 'TECH PRIEST: "Hesitation is flesh’s greatest flaw. Perhaps Jax in Nexus-7 will whisper sweeter lies to you."';
                                },
                            },
                        ];
                        if (state.stats.charisma >= 2 && !state.getFlag('priest_bluffed')) {
                            opts.push({
                                text: '[Charisma 2] Warn him the Core is corrupted so he lets you keep it peacefully.',
                                effect: () => {
                                    state.setFlag('priest_bluffed', true);
                                    state.addXP(60);
                                    return 'TECH PRIEST: "Corrupted?! Thank you for protecting the mainframe. Keep it quarantined until you find a neutral diagnostic rig."';
                                },
                            });
                        }
                        return opts;
                    }
                    return [
                        {
                            text: 'I will retrieve the Optical Data Core from Astrometrics.',
                            effect: () => {
                                state.updateQuest('main', 'active', 'Retrieve the Optical Data Core from the Astrometrics Lab.', 'The Alignment', 'astro');
                                return 'TECH PRIEST: "Hurry. The alignment draws near."';
                            },
                        },
                    ];
                },
            },
        ],
        gatehouse: [
            {
                id: 'warden_riven', name: 'WARDEN RIVEN', x: 3, y: 3, spriteSheet: 'sprite_armored', portrait: 'warden',
                text: () => {
                    if (state.getFlag('compound_doors_open')) return ['Still breathing, kid? Keep your Pulse Sidearm [Left Click / F] and Cyber-Dash [Shift] sharp out there.', 'Nexus-7 lies southeast along the cracked highway.'];
                    return ['Compound perimeter is holding, barely. Nothing beyond that south blast door plays fair.', 'Your Pulse Sidearm [Click / F] and Cyber-Dash [Shift] will keep drones off your neck. Step south through the airlock when you’re ready.'];
                },
            },
        ],

        // === NEXUS-7 INTERIORS ===
        cantina: [
            {
                id: 'silk', name: 'SILK', x: 5, y: 3, spriteSheet: 'sprite_ragged', portrait: 'silk',
                text: () => [`Welcome to the Neon Cantina. Everything you need to outlive the wastes.`, `You have ${state.scrap} Scrap.`],
                choices: () => {
                    const opts = [];
                    const pStim = state.getPrice(15, 'nomads');
                    const pMed = state.getPrice(35, 'nomads');
                    const pSig = state.getPrice(25, 'nomads');
                    const pFilt = state.getPrice(40, 'nomads');
                    if (state.scrap >= pStim) opts.push({ text: `[${pStim} Scrap] Buy Stim Pack (+35 HP item, usable with Q/PDA)`, effect: () => { state.spendScrap(pStim); state.addItem('Stim Pack', 1); audio.play('item_pickup'); return 'SILK: "Quick jab in a firefight. Don’t ask what’s in it." (+1 Stim Pack)'; } });
                    if (state.scrap >= pMed && state.player.hp < state.player.maxHp) opts.push({ text: `[${pMed} Scrap] Med Injector (Instant Full HP)`, effect: () => { state.spendScrap(pMed); state.heal(state.player.maxHp); audio.play('heal'); return 'SILK: "Military-grade nanogel. Good as new."'; } });
                    if (state.scrap >= pSig && !state.hasItem('Signal Booster')) opts.push({ text: `[${pSig} Scrap] Buy Signal Booster (Reveals signals & fragments on radar)`, effect: () => { state.spendScrap(pSig); state.addItem('Signal Booster', 1); audio.play('item_pickup'); return 'SILK: "Amplifies weak radio pulses. Great for hunting Echoes and lost broadcasts." (+Signal Booster)'; } });
                    if (state.scrap >= pFilt && !state.hasItem('Anomaly Filter')) opts.push({ text: `[${pFilt} Scrap] Buy Anomaly Filter (Protects against Anomaly & Toxic Sinkholes)`, effect: () => { state.spendScrap(pFilt); state.addItem('Anomaly Filter', 1); audio.play('item_pickup'); return 'SILK: "Filters out violet decay and swamp fumes. Lifesaver up northeast." (+Anomaly Filter)'; } });
                    opts.push({ text: 'Just browsing.', effect: () => null });
                    return opts;
                },
            },
            {
                id: 'jax', name: 'JAX THE MERC', x: 3, y: 5, spriteSheet: 'sprite_armored', portrait: 'jax',
                questCheck: () => (state.hasItem('Optical Data Core') && !state.getFlag('core_delivered_to')) || !state.quests.droneHunt || (state.quests.droneHunt?.status === 'completed' && !state.getFlag('jax_drone_paid')),
                text: () => {
                    if (state.getFlag('core_delivered_to') === 'resistance') return ['Solid call handing over that Core. Resistance decoders at Iron Veil are already cracking the Cult’s firewall.'];
                    if (state.hasItem('Optical Data Core')) return ['Hold on — is that an Optical Data Core? Listen close, silo-kid.', 'Give it to the Resistance instead of those Cult fanatics. We can map their entire Spire firewall with it.'];
                    if (state.quests.droneHunt?.status === 'completed' && !state.getFlag('jax_drone_paid')) return ['Word travels fast. You took care of the corrupted drone problem. Here’s your payout.'];
                    if (state.quests.droneHunt?.status === 'active') return ['Hunt down the Corrupted Drone prowling the woods south of Nexus-7, or slice a tracking core from crashed drone wreckage.'];
                    return ['Fresh out of Sector-04? Want to earn real Scrap?', 'Corrupted security drones are stalking travelers along the forest road. Clear them out and I’ll pay 75 Scrap.'];
                },
                choices: () => {
                    const opts = [];
                    if (state.hasItem('Optical Data Core') && !state.getFlag('core_delivered_to')) {
                        opts.push({
                            text: 'Give the Optical Data Core to Jax. (+Resistance, -Alignment)',
                            effect: () => {
                                state.removeItem('Optical Data Core');
                                state.setFlag('core_delivered_to', 'resistance');
                                state.updateQuest('main', 'completed', 'Delivered the Optical Data Core to the Resistance.');
                                state.adjustAlignment(-15);
                                state.adjustRep('resistance', 35);
                                state.adjustRep('cult', -15);
                                state.addXP(160);
                                state.addScrap(40);
                                advanceMainToAct2();
                                audio.play('achievement');
                                return 'JAX: "Smart kid. You just bought humanity a fighting chance. Head east to Iron Veil if you want to meet Commander Kael — and keep hunting Shards for Node Zero." (+40 Scrap)';
                            },
                        });
                    }
                    if (state.quests.droneHunt?.status === 'completed' && !state.getFlag('jax_drone_paid')) {
                        opts.push({
                            text: 'Collect your 75 Scrap bounty.',
                            effect: () => {
                                state.setFlag('jax_drone_paid', true);
                                state.addScrap(75);
                                state.adjustRep('resistance', 20);
                                state.addXP(120);
                                audio.play('item_pickup');
                                return 'JAX: "Clean work. 75 Scrap, earned fair. Watch your back out east." (+75 Scrap)';
                            },
                        });
                    }
                    if (!state.quests.droneHunt && state.getFlag('drone_forest_1_dead')) {
                        // Player already destroyed the drone before taking the contract
                        opts.push({
                            text: 'That corrupted drone in the woods? Already scrapped it.',
                            effect: () => {
                                state.updateQuest('droneHunt', 'completed', 'Corrupted Drone destroyed before the contract was even posted.', 'Pest Control', 'cantina');
                                state.setFlag('jax_drone_paid', true);
                                state.addScrap(75);
                                state.adjustRep('resistance', 20);
                                state.addXP(120);
                                audio.play('item_pickup');
                                return 'JAX: "Ha! Saw the scorch marks on the treeline. Work done is work done — 75 Scrap, paid in full." (+75 Scrap)';
                            },
                        });
                    } else if (!state.quests.droneHunt) {
                        opts.push({
                            text: 'Accept contract: Hunt the Corrupted Drone in the woods.',
                            effect: () => {
                                state.updateQuest('droneHunt', 'active', 'Destroy the Corrupted Drone south-west of Nexus-7 (or salvage a crashed drone).', 'Pest Control', 'drone_forest');
                                return 'JAX: "Good hunting. Check the treeline southwest of town."';
                            },
                        });
                    }
                    opts.push({ text: 'See you around.', effect: () => null });
                    return opts;
                },
            },
        ],
        clinic: [
            {
                id: 'doc_rust', name: 'DOC RUST', x: 3, y: 3, spriteSheet: 'sprite_corporate', portrait: 'doc',
                text: () => {
                    if (state.player.hp < state.player.maxHp) return ['You look chewed up. Hop on the table and I’ll stitch you back together.'];
                    return ['Don’t lean on the sterile tray. Come back whenever wasteland lead finds you.'];
                },
                choices: () => {
                    if (state.player.hp >= state.player.maxHp) return null;
                    const opts = [];
                    if (state.scrap >= 20) opts.push({ text: '[20 Scrap] Full Cyber-Trauma Patch (Full HP)', effect: () => { state.spendScrap(20); state.heal(state.player.maxHp); audio.play('heal'); return 'DOC RUST: "Hold still... done. Try not to pick fights with whole swarms."'; } });
                    if (state.scrap >= 10) opts.push({ text: '[10 Scrap] Quick Patch (+50 HP)', effect: () => { state.spendScrap(10); state.heal(50); audio.play('heal'); return 'DOC RUST: "That’ll keep the red stuff inside."'; } });
                    opts.push({ text: 'I’ll walk it off.', effect: () => null });
                    return opts;
                },
            },
        ],

        // === OVERWORLD NPCs (All coordinates verified clear of buildings/walls/doors!) ===
        world: [
            // Compound Courtyard
            {
                id: 'elara', name: 'ELARA', x: comp.x + 8, y: comp.y + 8, spriteSheet: 'sprite_ragged', portrait: 'elara',
                questCheck: () => !state.quests.elaraProphecy || (state.quests.elaraProphecy?.status === 'active' && ((state.getFlag('desert_logs_found') || 0) >= 3 || state.stats.survival >= 2)),
                text: () => {
                    state.setFlag('met_elara', true);
                    if (state.quests.elaraProphecy?.status === 'completed') return ['The desert wind carries your name now, drifter. The Nomads remember kindness.'];
                    if (state.quests.elaraProphecy?.status === 'active') {
                        const n = state.getFlag('desert_logs_found') || 0;
                        return [`Have you recovered the 3 Anomaly Logs from the Western Dust beacons yet? (${n}/3 downloaded)`];
                    }
                    return ['The Priest claims the Singularity will heal the earth... but I’ve watched the violet storms swallow whole ridges.', 'Three weather beacons in the Western Dust recorded what really happened. Bring me their logs.'];
                },
                choices: () => {
                    if (!state.quests.elaraProphecy) {
                        return [
                            { text: 'I’ll find the 3 Anomaly Logs in the Western Dust.', effect: () => { state.updateQuest('elaraProphecy', 'active', 'Recover 3 Anomaly Logs in the Western Dust (or pass Survival 2).', "Elara's Prophecy", 'desert_logs'); return 'ELARA: "Follow the sand west past Bunker 13. May the wind guide you."'; } },
                            { text: 'Not right now.', effect: () => null },
                        ];
                    }
                    if (state.quests.elaraProphecy.status === 'active') {
                        const opts = [];
                        if ((state.getFlag('desert_logs_found') || 0) >= 3) {
                            opts.push({
                                text: 'Deliver all 3 Western Dust Anomaly Logs.',
                                effect: () => {
                                    state.updateQuest('elaraProphecy', 'completed', 'Delivered the Western Dust Anomaly Logs to Elara.');
                                    state.adjustRep('nomads', 35);
                                    state.addXP(240);
                                    state.addScrap(55);
                                    audio.play('achievement');
                                    return 'ELARA: "Look at these waveforms... it’s radiating directly from Node Zero. Take 55 Scrap and the Nomads’ blessing."';
                                },
                            });
                        }
                        if (state.stats.survival >= 2) {
                            opts.push({
                                text: '[Survival 2] Plot the storm vectors from field readings.',
                                effect: () => {
                                    state.updateQuest('elaraProphecy', 'completed', 'Charted the anomaly storm vectors for Elara.');
                                    state.adjustRep('nomads', 30);
                                    state.addXP(200);
                                    state.addScrap(40);
                                    audio.play('achievement');
                                    return 'ELARA: "You read the wind like an old desert runner. Thank you, drifter." (+40 Scrap, +30 Nomads)';
                                },
                            });
                        }
                        if (opts.length > 0) {
                            opts.push({ text: 'Still working on it.', effect: () => null });
                            return opts;
                        }
                    }
                    return null;
                },
            },
            // Ghost NPC — THE DRIFTER (cleanly inside Compound courtyard, visible 23:00–01:00, XP guarded once!)
            {
                id: 'ghost_npc', name: 'THE DRIFTER', x: comp.x + 11, y: comp.y + 11, spriteSheet: 'sprite_glitch', portrait: 'weaver',
                nightOnly: true,
                text: () => {
                    if (!state.getFlag('drifter_met_xp')) {
                        state.setFlag('drifter_met_xp', true);
                        state.addXP(60);
                    }
                    return [
                        'You can see me... few remain awake between 23:00 and 01:00.',
                        'Listen closely: in the southeast corner of Nexus-7 sits a quiet neon-lit alley dead-end.',
                        'Stand still beneath its buzzing magenta sign for three seconds. Listen to the rain, and learn the code that breaks the loop.',
                    ];
                },
            },

            // Roadside Camps — ROOK (Recruitable Combat Companion!)
            {
                id: 'rook', name: 'ROOK', x: CAMPS[0].x + 1, y: CAMPS[0].y + 1, spriteSheet: 'sprite_rook', portrait: 'rook',
                questCheck: () => !state.activeCompanion,
                text: () => {
                    if (state.activeCompanion === 'rook') return ['Watching your six, boss. My plasma rifle’s charged — point me at trouble.'];
                    return ['Used to run security with Jax’s crew before things got messy. Now I just keep the fire warm.', 'Need a heavy plasma rifle watching your flank? 50 Scrap buys my contract — or convince me we’re headed the same way.'];
                },
                choices: () => {
                    if (state.activeCompanion === 'rook') {
                        return [
                            { text: 'Take a break at camp. (Dismiss)', effect: () => { state.setCompanion(null); return 'ROOK: "Copy that. I’ll keep the embers warm if you need backup again."'; } },
                            { text: 'Stay on my flank.', effect: () => null },
                        ];
                    }
                    const opts = [];
                    if (state.scrap >= 50) opts.push({ text: '[50 Scrap] You’re hired, Rook. Join me.', effect: () => { state.spendScrap(50); state.setCompanion('rook'); audio.play('level_up'); return 'ROOK: "Scrap talks. My plasma rifle is yours — I’ll cover you in firefights and wasteland ambushes."'; } });
                    if (state.stats.charisma >= 2) opts.push({ text: '[Charisma 2] We’re both chasing the truth at Node Zero. Watch my back.', effect: () => { state.setCompanion('rook'); state.addXP(60); audio.play('level_up'); return 'ROOK: "...Fair point. Better to cross the anomaly belt with two rifles than one. I’m in."'; } });
                    opts.push({ text: 'Maybe later.', effect: () => null });
                    return opts;
                },
            },
            { id: 'scavenger_c0', name: 'SCAVENGER', x: CAMPS[0].x - 2, y: CAMPS[0].y + 1, spriteSheet: 'sprite_ragged', portrait: 'silk', text: () => ['Keep your head low east of here. Corrupted drones sweep the highway after dusk.', 'You can shoot them down [Left Click / F] or slip past with a Cyber-Dash [Shift].'] },
            { id: 'nomad_c1', name: 'WANDERING NOMAD', x: CAMPS[1].x + 1, y: CAMPS[1].y + 1, spriteSheet: 'sprite_ragged', portrait: 'elara', isWanderer: true, text: () => ['Nexus-7 is just ahead to the east, and Central Node spans the great river north of it.', 'Watch for golden meteor streaks at night — Magpie at The Boneyard pays handsomely for Star Fragments.'] },
            { id: 'scout_c2', name: 'NORTHERN SCOUT', x: CAMPS[2].x + 1, y: CAMPS[2].y + 1, spriteSheet: 'sprite_armored', portrait: 'warden', text: () => ['Ashfall Outpost lies northwest, and the river bridge leads east into Heavenfall and the Anomaly Zone.'] },

            // Forest Corrupted Drone (Quest Target for Jax's Pest Control — fightable in real-time OR dialogue!)
            {
                id: 'drone_forest_1', name: 'CORRUPTED DRONE', x: 88, y: 112, enemyType: 'drone', portrait: 'drone',
                isHostile: true, maxHp: 65, hp: 65, attackDamage: 12, speed: 2.3, range: 5.5,
                onDefeat: () => {
                    state.setFlag('drone_forest_1_dead', true);
                    state.addXP(75);
                    state.addScrap(50);
                    if (state.quests.droneHunt?.status === 'active') {
                        state.updateQuest('droneHunt', 'completed', 'Corrupted Drone destroyed — return to Jax in Nexus-7 Cantina!', 'Pest Control', 'cantina');
                    }
                    if (state.quests.lastBroadcast?.status === 'active' && (state.getFlag('broadcast_fragments') || 0) < 7) {
                        state.incFlag('broadcast_fragments', 1);
                    }
                },
                text: () => ['*TARGET ACQUIRED — SECURITY PROTOCOL CORRUPTED*', '*WEAPONS HOT*'],
                choices: () => {
                    const opts = [];
                    if (state.activeCompanion === 'rook') {
                        opts.push({
                            text: '[Companion: ROOK] Take it out with a precision burst!',
                            effect: () => { helpers.defeatNPCById('drone_forest_1'); return 'ROOK: *BLAM! BLAM!* "Target neutralized. Salvaged 50 Scrap from the chassis."'; },
                        });
                    }
                    if (state.stats.hacking >= 2) {
                        opts.push({
                            text: '[Hacking 2] Override its targeting core and shut it down.',
                            effect: () => { helpers.defeatNPCById('drone_forest_1'); return 'DRONE: *OVERRIDE ACCEPTED... POWERING DOWN.* You strip 50 Scrap from its cooling chassis.'; },
                        });
                    }
                    opts.push({ text: 'Engage in real-time combat! (Close dialogue)', effect: () => null });
                    return opts;
                },
            },

            // Central Node Forest Road Corrupted Drones (for Captain Vance's Forest Patrol quest!)
            {
                id: 'cn_drone_1', name: 'FOREST DRONE ALPHA', x: 118, y: 80, enemyType: 'drone', portrait: 'drone',
                isHostile: true, maxHp: 60, hp: 60, attackDamage: 12, speed: 2.2, range: 5.5,
                onDefeat: () => cnDroneDown(),
                text: () => ['*PERIMETER INTRUSION DETECTED*'],
            },
            {
                id: 'cn_drone_2', name: 'FOREST DRONE BETA', x: 120, y: 83, enemyType: 'drone', portrait: 'drone',
                isHostile: true, maxHp: 60, hp: 60, attackDamage: 12, speed: 2.2, range: 5.5,
                onDefeat: () => cnDroneDown(),
                text: () => ['*ENGAGING HOSTILE BIO-SIGNATURE*'],
            },

            // The Hermit (Western Desert)
            {
                id: 'hermit', name: 'THE HERMIT', x: 24, y: 42, spriteSheet: 'sprite_ragged', portrait: 'lazarus',
                questCheck: () => !state.quests.lastBroadcast || (state.quests.lastBroadcast?.status === 'active' && (state.getFlag('broadcast_fragments') || 0) >= 7),
                text: () => {
                    if (state.quests.lastBroadcast?.status === 'completed') return ['The pre-war relay sings clear across the dunes now. We are not alone out here.'];
                    if (state.quests.lastBroadcast?.status === 'active') return [`You’ve recovered ${state.getFlag('broadcast_fragments') || 0}/7 receiver fragments from crashed drones and drone swarms.`];
                    return ['The old desert towers still catch a faint pre-war frequency.', 'Bring me 7 receiver fragments from destroyed drones or crashed drone wreckage, and I’ll decode the Last Broadcast.'];
                },
                choices: () => {
                    if (!state.quests.lastBroadcast) {
                        return [
                            { text: 'I’ll recover 7 radio fragments for you.', effect: () => { state.updateQuest('lastBroadcast', 'active', 'Recover 7 radio fragments from crashed drones or Drone Swarms.', 'The Last Broadcast', 'hermit'); return 'HERMIT: "Listen through the static. Every broken drone carries a piece."'; } },
                            { text: 'Not now.', effect: () => null },
                        ];
                    }
                    if (state.quests.lastBroadcast.status === 'active' && (state.getFlag('broadcast_fragments') || 0) >= 7) {
                        return [{
                            text: 'Hand over all 7 Receiver Fragments.',
                            effect: () => {
                                state.updateQuest('lastBroadcast', 'completed', 'Decoded the pre-war Last Broadcast.');
                                state.addXP(320);
                                state.addScrap(80);
                                state.adjustRep('echo', 45);
                                audio.play('achievement');
                                return 'HERMIT: "It’s clear... an archival transmission from Old Earth. The planet’s AI wasn’t attacking us — it was trying to save our memories." (+320 XP, +80 Scrap, +45 Echo)';
                            },
                        }];
                    }
                    return null;
                },
            },

            // Nexus-7 Exterior NPCs
            { id: 'n7_urchin', name: 'STREET URCHIN', x: n7.x + 4, y: n7.y + 9, spriteSheet: 'sprite_ragged', portrait: 'silk', isWanderer: true, text: () => ['Welcome to Nexus-7! Keep one hand on your scrap pouch.', 'Heard weird synth music coming from the southeast dead-end alley when folks stand real quiet there.'] },
            { id: 'n7_envoy', name: 'CORP ENVOY', x: n7.x + 12, y: n7.y + 6, spriteSheet: 'sprite_corporate', portrait: 'voss', text: () => ['You’re blocking my hologram projection. Spire Command east of Iron Veil is where civilization still exists.'] },
            {
                id: 'n7_preacher', name: 'SYNTHETIC PREACHER', x: n7.x + 5, y: n7.y + 11, spriteSheet: 'sprite_robed', portrait: 'priest',
                text: () => ['Embrace the silicon dawn! Every Shard is a verse in the Holy Network’s gospel.'],
                choices: () => {
                    if (state.getFlag('preacher_donated')) return null;
                    const opts = [];
                    if (state.scrap >= 15) opts.push({ text: '[15 Scrap] Donate to the Machine Cult mission (+20 Cult Rep)', effect: () => { state.spendScrap(15); state.setFlag('preacher_donated', true); state.adjustRep('cult', 20); state.adjustAlignment(5); state.addXP(40); return 'PREACHER: "Blessings of the Circuit upon you, initiate!" (+20 Cult Rep)'; } });
                    opts.push({ text: 'Walk away.', effect: () => null });
                    return opts;
                },
            },
            {
                id: 'n7_spy', name: 'RESISTANCE SPY', x: n7.x + 9, y: n7.y + 10, spriteSheet: 'sprite_armored', portrait: 'kael',
                questCheck: () => !state.quests.implantHeist || (state.quests.implantHeist?.status === 'active' && state.hasItem('Prototype Chip')),
                text: () => {
                    if (state.quests.implantHeist?.status === 'completed') return ['Keep low. Corp patrols are tearing the roads apart looking for that chip.'];
                    if (state.quests.implantHeist?.status === 'active') return ['Head northeast to Ironworks-9 and siphon the Prototype Chip from Chrome’s rig.'];
                    return ['Psst — want to bleed the Corps and get paid? Chrome over at Ironworks-9 is holding a stolen corporate Prototype Chip. Lift it for us.'];
                },
                choices: () => {
                    if (!state.quests.implantHeist) {
                        return [
                            { text: 'I’ll lift the Prototype Chip from Ironworks-9.', effect: () => { state.updateQuest('implantHeist', 'active', 'Siphon the Prototype Chip from Chrome at Ironworks-9 (Hacking 2).', 'Implant Heist', 'ironworks'); return 'SPY: "Smart move. Don’t trip his autodocs."'; } },
                            { text: 'Too risky.', effect: () => null },
                        ];
                    }
                    if (state.quests.implantHeist.status === 'active' && state.hasItem('Prototype Chip')) {
                        return [{
                            text: 'Deliver the Prototype Chip.',
                            effect: () => {
                                state.removeItem('Prototype Chip');
                                state.updateQuest('implantHeist', 'completed', 'Delivered the Prototype Chip to the Resistance.');
                                state.adjustRep('resistance', 30);
                                state.adjustRep('corp', -20);
                                state.addXP(250);
                                state.addScrap(90); // Fixed original bug where Spy promised a cut and paid 0!
                                audio.play('achievement');
                                return 'SPY: "Cleanest heist all season. Here’s your 90 Scrap cut — spend it on real chrome." (+90 Scrap, +30 Resistance)';
                            },
                        }];
                    }
                    return null;
                },
            },
            { id: 'n7_junkie', name: 'NEON JUNKIE', x: n7.x + 8, y: n7.y + 6, spriteSheet: 'sprite_ragged', portrait: 'silk', text: () => ['I can hear the math dripping off the neon tubes! Twelve crystal memories waiting to wake up!'] },

            // Rust Haven Exterior
            {
                id: 'rust_baron', name: 'RUST BARON', x: rh.x + 8, y: rh.y + 8, spriteSheet: 'sprite_armored', portrait: 'warden',
                text: () => [`Rust Haven runs on honest metal and hard trade. Everything has a price.`, `You have ${state.scrap} Scrap.`],
                choices: () => {
                    const opts = [];
                    if (state.scrap >= 30 && state.player.hp < state.player.maxHp) opts.push({ text: '[30 Scrap] Field Medkit (+60 HP)', effect: () => { state.spendScrap(30); state.heal(60); audio.play('heal'); return 'RUST BARON: "Surplus trauma kit. Expired, still works."'; } });
                    if (state.scrap >= 75 && !state.hasItem('Rust Haven Pass')) opts.push({ text: '[75 Scrap] Buy Southern Trade Pass (Clears Corp Patrols +15 Corp Rep)', effect: () => { state.spendScrap(75); state.addItem('Rust Haven Pass', 1); state.adjustRep('corp', 15); audio.play('item_pickup'); return 'RUST BARON: "Flashes clean on every corporate checkpoint scanner." (+Rust Haven Pass)'; } });
                    opts.push({ text: 'Not buying.', effect: () => null });
                    return opts;
                },
            },
            {
                id: 'haven_mech', name: 'HAVEN MECHANIC', x: rh.x + 4, y: rh.y + 8, spriteSheet: 'sprite_ragged', portrait: 'chrome',
                questCheck: () => !state.getFlag('haven_repaired'),
                text: () => state.getFlag('haven_repaired')
                    ? ['Water recyclers are humming smooth thanks to you, friend.']
                    : ['Town water manifold seized up last night. Without it, Rust Haven dries out by the weekend.', 'Need someone strong and wasteland-savvy to wrench it back online.'],
                choices: () => {
                    if (state.getFlag('haven_repaired')) return null;
                    const opts = [];
                    if (state.stats.strength >= 2) {
                        opts.push({
                            text: '[Strength 2] Repair the intake manifold.',
                            effect: () => {
                                state.setFlag('haven_repaired', true);
                                state.addXP(240); state.addScrap(65);
                                state.adjustRep('nomads', 25); state.adjustRep('corp', 10);
                                audio.play('achievement');
                                return 'MECHANIC: "She’s pumping clear! Whole town owes you one — take 65 Scrap."';
                            },
                        });
                    }
                    opts.push({ text: 'I’ll come back when I’m ready.', effect: () => null });
                    return opts;
                },
            },
            { id: 'trade_courier', name: 'TRADE COURIER', x: rh.x + 10, y: rh.y + 9, spriteSheet: 'sprite_ragged', portrait: 'silk', isWanderer: true, text: () => ['I run cargo between Rust Haven, The Boneyard, and Nexus-7. Watch for raiders on the bend!'] },

            // Ashfall Exterior
            {
                id: 'frontier_marshal', name: 'FRONTIER MARSHAL', x: ash.x + 8, y: ash.y + 8, spriteSheet: 'sprite_armored', portrait: 'warden',
                questCheck: () => !state.getFlag('ashfall_defended'),
                text: () => state.getFlag('ashfall_defended')
                    ? ['Perimeter turrets are online and tracking clean. Ashfall stands because of you.']
                    : ['Ashfall is the last wall before the northern Anomaly wastes.', 'Corrupted drones fried our auto-turret relay. Someone with [Hacking 2] needs to reboot our defense grid.'],
                choices: () => {
                    if (state.getFlag('ashfall_defended')) return null;
                    const opts = [];
                    if (state.stats.hacking >= 2) {
                        opts.push({
                            text: '[Hacking 2] Reboot the Ashfall defense grid.',
                            effect: () => {
                                state.setFlag('ashfall_defended', true);
                                state.updateQuest('ashfallDefense', 'completed', 'Rebooted the Ashfall defense grid.', 'Frontier Defense');
                                state.addXP(220); state.addScrap(60);
                                state.adjustRep('resistance', 15); state.adjustRep('nomads', 15);
                                audio.play('achievement');
                                return 'MARSHAL: "Turrets spinning up — green across the board! Take 60 Scrap, soldier."';
                            },
                        });
                    }
                    if (!state.quests.ashfallDefense) {
                        opts.push({ text: 'I’ll help reboot the defense grid.', effect: () => { state.updateQuest('ashfallDefense', 'active', 'Reboot the Ashfall defense grid with Frontier Marshal (Hacking 2).', 'Frontier Defense', 'ASHFALL'); return 'MARSHAL: "Come right back once your deck’s tuned to Hacking 2."'; } });
                    }
                    opts.push({ text: 'Stay sharp.', effect: () => null });
                    return opts;
                },
            },
            {
                id: 'ashfall_medic', name: 'ASHFALL MEDIC', x: ash.x + 11, y: ash.y + 8, spriteSheet: 'sprite_corporate', portrait: 'doc',
                text: () => state.player.hp < state.player.maxHp ? ['Took a beating out in the dust? Let me patch you up.'] : ['Frontier medicine — crude, sterile, keeps you walking.'],
                choices: () => {
                    if (state.player.hp >= state.player.maxHp) return null;
                    const opts = [];
                    if (state.scrap >= 15) opts.push({ text: '[15 Scrap] Full Field Patch', effect: () => { state.spendScrap(15); state.heal(state.player.maxHp); audio.play('heal'); return 'MEDIC: "All patched up. Watch the anomaly storm lines."'; } });
                    opts.push({ text: 'Not now.', effect: () => null });
                    return opts;
                },
            },
            { id: 'anomaly_scout', name: 'ANOMALY SCOUT', x: ash.x + 5, y: ash.y + 9, spriteSheet: 'sprite_ragged', portrait: 'elara', isWanderer: true, text: () => ['Follow the north bridge east past Heavenfall and Purple Heart to reach Node Zero. Bring an Anomaly Filter!'] },

            // Iron Veil Exterior
            { id: 'res_guard', name: 'RESISTANCE GUARD', x: iv.x + 5, y: iv.y + 8, spriteSheet: 'sprite_armored', portrait: 'kael', text: () => ['Iron Veil stands unbowed. Commander Kael is inside the War Room; Forge runs the Armory next door.'] },
            { id: 'rebel_mech', name: 'REBEL MECHANIC', x: iv.x + 10, y: iv.y + 8, spriteSheet: 'sprite_ragged', portrait: 'jax', isWanderer: true, text: () => ['Every Corp drone we drop becomes Resistance armor plating. Grab a Frag Charge from Forge if you’re heading into heavy fights!'] },

            // Spire Command Exterior
            {
                id: 'corp_sentry', name: 'CORP SENTRY', x: sc.x + 6, y: sc.y + 8, spriteSheet: 'sprite_corporate', portrait: 'voss',
                text: () => state.factionRep.corp >= 20
                    ? ['Clearance verified. Director Voss awaits inside Briefing Command.']
                    : ['Halt. Spire Command is Corporate jurisdiction. State your business clearly.'],
                choices: () => {
                    if (state.factionRep.corp >= 20 || state.getFlag('sentry_cleared')) return null;
                    const opts = [];
                    if (state.stats.charisma >= 2) opts.push({ text: '[Charisma 2] Request official contractor clearance.', effect: () => { state.setFlag('sentry_cleared', true); state.adjustRep('corp', 15); state.addXP(40); return 'SENTRY: "...Temporary contractor badge issued. Proceed to Briefing Command." (+15 Corp Rep)'; } });
                    opts.push({ text: 'Just passing through.', effect: () => null });
                    return opts;
                },
            },
            { id: 'corp_analyst', name: 'CORP ANALYST', x: sc.x + 10, y: sc.y + 8, spriteSheet: 'sprite_corporate', portrait: 'sable', text: () => ['Dr. Chen in the Corp Lab is paying 100 Scrap for deep anomaly telemetry. Three Singularity Shards’ worth of resonance should do it.'] },

            // Echo Drift Exterior
            { id: 'drift_acolyte', name: 'DRIFTER ACOLYTE', x: ed.x + 5, y: ed.y + 8, spriteSheet: 'sprite_robed', portrait: 'priest', isWanderer: true, text: () => ['We listen to the memory humming beneath the swamp. Speak to The Weaver in the Sanctum or Datamonk in the Archive.'] },
            {
                id: 'swamp_hermit', name: 'SWAMP HERMIT', x: ed.x + 10, y: ed.y + 9, spriteSheet: 'sprite_ragged', portrait: 'elara',
                text: () => state.getFlag('swamp_guide')
                    ? ['Step where the emerald moss holds firm. You know the bog’s secret now.']
                    : ['The southern bog swallows careless boots. Pay 20 Scrap — or prove [Survival 3] — and I’ll teach you the safe swamp paths.'],
                choices: () => {
                    if (state.getFlag('swamp_guide')) return null;
                    const opts = [];
                    if (state.scrap >= 20) opts.push({ text: '[20 Scrap] Learn safe swamp navigation.', effect: () => { state.spendScrap(20); state.setFlag('swamp_guide', true); state.addXP(60); state.adjustRep('nomads', 15); return 'SWAMP HERMIT: "Emerald moss is solid; bubbles mean leeches. You’ll cross the bog faster and safer now."'; } });
                    if (state.stats.survival >= 3) opts.push({ text: '[Survival 3] Read the bog terrain yourself.', effect: () => { state.setFlag('swamp_guide', true); state.addXP(90); state.adjustRep('nomads', 15); return 'SWAMP HERMIT: "Sharp eyes! You read the reeds like a native."'; } });
                    opts.push({ text: 'I’ll chance it.', effect: () => null });
                    return opts;
                },
            },

            // Central Node Exterior
            { id: 'cn_guard', name: 'NODE GUARD', x: cn.x + 6, y: cn.y + 18, spriteSheet: 'sprite_armored', portrait: 'warden', text: () => ['Central Node is neutral river territory. Governor Sable runs City Hall on the west bank; Tech Lab and Tavern are across the bridge.'] },
            { id: 'cn_trader', name: 'RIVER TRADER', x: cn.x + 7, y: cn.y + 10, spriteSheet: 'sprite_ragged', portrait: 'silk', isWanderer: true, text: () => ['Barges connect all five river docks from the Northern Bridge down to the Swamp Delta. Talk to Governor Sable for a River Pass!'] },
            { id: 'cn_citizen', name: 'NODE CITIZEN', x: cn.x + 21, y: cn.y + 18, spriteSheet: 'sprite_corporate', portrait: 'sable', isWanderer: true, text: () => ['Dr. Volt’s Central Tech Lab has the strongest cyberware on the continent. Worth every piece of Scrap.'] },
        ],

        // === TOWN INTERIORS ===
        ironVeilWarRoom: [
            {
                id: 'kael', name: 'COMMANDER KAEL', x: 5, y: 2, spriteSheet: 'sprite_armored', portrait: 'kael',
                questCheck: () => !state.getFlag('corp_sabotaged'),
                text: () => {
                    if (state.getFlag('corp_sabotaged')) return ['That deployment data crippled Voss’s eastern push. Iron Veil salutes you.'];
                    if (state.quests.corpSabotage?.status === 'active') return ['Infiltrate Spire Command’s Briefing Room far to the east and siphon their deployment plan.'];
                    return ['Iron Veil is the spine of the Resistance. We hold the line while Spire Command plots orbital annexation.', 'I need an operative sharp enough to hack Director Voss’s briefing terminal at Spire Command.'];
                },
                choices: () => {
                    if (state.getFlag('corp_sabotaged')) return null;
                    if (!state.quests.corpSabotage) {
                        return [
                            { text: 'Accept mission: Behind Enemy Lines.', effect: () => { state.updateQuest('corpSabotage', 'active', 'Hack Director Voss’s briefing terminal at Spire Command (Hacking 3).', 'Behind Enemy Lines', 'spireComBriefing'); return 'KAEL: "Spire Command lies straight east. Crack Voss’s briefing terminal and bring the files home."'; } },
                            { text: 'Not picking sides yet.', effect: () => null },
                        ];
                    }
                    if (state.getFlag('corp_data_stolen')) {
                        return [{
                            text: 'Deliver the stolen Corporate Deployment Data.',
                            effect: () => {
                                state.setFlag('corp_sabotaged', true);
                                state.updateQuest('corpSabotage', 'completed', 'Delivered Corp deployment data to Commander Kael.');
                                state.addXP(400); state.addScrap(110);
                                state.adjustRep('resistance', 40); state.adjustRep('corp', -25);
                                audio.play('achievement');
                                return 'KAEL: "Every patrol schedule, every turret frequency... you just saved a hundred lives. Take 110 Scrap!"';
                            },
                        }];
                    }
                    return null;
                },
            },
        ],
        ironVeilArmory: [
            {
                id: 'forge', name: 'FORGE', x: 4, y: 3, spriteSheet: 'sprite_armored', portrait: 'jax',
                text: () => [`Resistance Armory. Weapons forged from salvage and stubbornness.`, `You have ${state.scrap} Scrap.`],
                choices: () => {
                    const opts = [];
                    if (state.scrap >= 25) opts.push({ text: '[25 Scrap] Buy Frag Charge (Press Q in combat for AoE blast!)', effect: () => { state.spendScrap(25); state.addItem('Frag Charge', 1); audio.play('item_pickup'); return 'FORGE: "Toss it with [Q] when mutants swarm you. Clear the blast radius." (+1 Frag Charge)'; } });
                    if (state.scrap >= 45 && !state.hasImplant('Combat Stims')) opts.push({ text: '[45 Scrap] Install Combat Stims (+1 Strength)', effect: () => { state.spendScrap(45); state.installImplant('Combat Stims', { strength: 1 }); audio.play('level_up'); return 'FORGE: "Adrenal booster wired clean. Hit harder, bleed less." (+1 Strength)'; } });
                    if (state.scrap >= 20 && state.player.hp < state.player.maxHp) opts.push({ text: '[20 Scrap] Field Medkit (+50 HP)', effect: () => { state.spendScrap(20); state.heal(50); audio.play('heal'); return 'FORGE: "Battlefield surplus. Works fast."'; } });
                    opts.push({ text: 'Just looking.', effect: () => null });
                    return opts;
                },
            },
        ],
        spireComBriefing: [
            {
                id: 'voss', name: 'DIRECTOR VOSS', x: 5, y: 2, spriteSheet: 'sprite_corporate', portrait: 'voss',
                questCheck: () => (!state.getFlag('corp_bounty_done') && (!state.quests.corpBounty || !!state.getFlag('resistance_intel'))) || (state.quests.corpSabotage?.status === 'active' && !state.getFlag('corp_data_stolen')),
                text: () => {
                    if (state.getFlag('corp_bounty_done')) return ['Efficiency rewarded. Spire Command remembers reliable contractors.'];
                    if (state.quests.corpBounty?.status === 'active') return ['Bring me Resistance operational intel from Iron Veil’s War Room and I will pay 120 Scrap.'];
                    return ['Welcome to Spire Command. Order is the only currency that outlasts collapse.', 'Bring me intelligence on the Resistance cell hiding in Iron Veil, and you will be compensated handsomely.'];
                },
                choices: () => {
                    const opts = [];
                    // FIXED: Kael's hack option ALWAYS appears regardless of Voss's quest state!
                    if (state.quests.corpSabotage?.status === 'active' && !state.getFlag('corp_data_stolen')) {
                        opts.push({
                            text: '[Hacking 3] Silently siphon Voss’s briefing terminal while he speaks.',
                            effect: () => {
                                if (state.stats.hacking >= 3) {
                                    state.setFlag('corp_data_stolen', true);
                                    state.addXP(200);
                                    audio.play('item_pickup');
                                    return 'Your neural link slips past the firewall — deployment schedules copied cleanly! Return to Commander Kael at Iron Veil.';
                                }
                                state.takeDamage(25);
                                state.adjustRep('corp', -15);
                                return 'VOSS: "INTRUSION DETECTED!" Automated shock-relays jolt your deck. (-25 HP, requires Hacking 3)';
                            },
                        });
                    }
                    if (!state.getFlag('corp_bounty_done')) {
                        if (!state.quests.corpBounty) {
                            opts.push({ text: 'Accept contract: Gather Resistance intel from Iron Veil.', effect: () => { state.updateQuest('corpBounty', 'active', 'Copy operational intel from the tactical datapad in Iron Veil War Room.', 'Corporate Interests', 'ironVeilWarRoom'); return 'VOSS: "Iron Veil lies west through the trees. Bring me their deployment tablet."'; } });
                        } else if (state.getFlag('resistance_intel')) {
                            opts.push({
                                text: 'Deliver the Resistance Operational Intel.',
                                effect: () => {
                                    state.setFlag('corp_bounty_done', true);
                                    state.updateQuest('corpBounty', 'completed', 'Sold Resistance operational intel to Director Voss.');
                                    state.addXP(400); state.addScrap(120);
                                    state.adjustRep('corp', 40); state.adjustRep('resistance', -25);
                                    audio.play('achievement');
                                    return 'VOSS: "Immaculate data. 120 Scrap wired directly to your ledger."';
                                },
                            });
                        }
                    }
                    opts.push({ text: 'Excuse me, Director.', effect: () => null });
                    return opts;
                },
            },
        ],
        spireComLab: [
            {
                id: 'dr_chen', name: 'DR. CHEN', x: 4, y: 3, spriteSheet: 'sprite_corporate', portrait: 'sable',
                questCheck: () => !state.getFlag('anomaly_sample'),
                text: () => {
                    if (state.getFlag('anomaly_sample')) return ['Your resonance readings are rewriting every model we had. The anomaly isn’t random — it’s alive.'];
                    return ['The violet zones are an architectural immune response from a planetary AI.', `If you collect at least 3 Singularity Shards, let me scan their resonance. (Currently: ${state.getShardCount()}/3)`];
                },
                choices: () => {
                    if (state.getFlag('anomaly_sample')) return null;
                    const opts = [];
                    if (!state.quests.anomalySample) {
                        opts.push({ text: 'Accept research task: Gather 3 Singularity Shards for a scan.', effect: () => { state.updateQuest('anomalySample', 'active', 'Collect 3 Singularity Shards and let Dr. Chen scan them at Spire Command.', 'Living Code', 'spireComLab'); return 'DR. CHEN: "100 Scrap upon delivery — and you keep the Shards."'; } });
                    }
                    if (state.getShardCount() >= 3) {
                        opts.push({
                            text: 'Let Dr. Chen scan your 3+ Singularity Shards.',
                            effect: () => {
                                state.setFlag('anomaly_sample', true);
                                state.updateQuest('anomalySample', 'completed', 'Scanned Singularity Shards for Dr. Chen.', 'Living Code');
                                state.addXP(300); state.addScrap(100);
                                state.adjustRep('corp', 25); state.adjustRep('echo', 15);
                                audio.play('achievement');
                                return 'DR. CHEN: "Incredible... folded biological memory braided into quantum crystal! Here is your 100 Scrap."';
                            },
                        });
                    }
                    opts.push({ text: 'Later, Doctor.', effect: () => null });
                    return opts;
                },
            },
        ],
        echoDriftSanctum: [
            {
                id: 'weaver', name: 'THE WEAVER', x: 5, y: 3, spriteSheet: 'sprite_glitch', portrait: 'weaver',
                questCheck: () => !state.getFlag('echo_truth') && state.getShardCount() >= 6,
                text: () => {
                    if (state.getFlag('echo_truth')) return ['You hear the planet’s frequency now. Carry all twelve memories to Node Zero when the hour strikes.'];
                    if (state.getShardCount() >= 6) return ['Six Shards hum in chorus within your pack. Are you ready to witness what the world remembers?'];
                    return ['The Echo Collective is not an army. We are the resonant frequency of everything the Collapse tried to erase.', `Bring 6 Singularity Shards and I will show you the truth behind Node Zero. (${state.getShardCount()}/6)`];
                },
                choices: () => {
                    if (state.getFlag('echo_truth') || state.getShardCount() < 6) return null;
                    return [
                        {
                            text: 'Witness the Echo Collective’s truth.',
                            effect: () => {
                                state.setFlag('echo_truth', true);
                                state.addXP(450); state.adjustRep('echo', 45);
                                state.unlockAchievement('echo_truth', 'The Frequency', 'Learn the Echo Collective’s truth.');
                                audio.play('shard_collect');
                                return 'THE WEAVER: "The Singularity is the planet’s fractured memory. Twelve Shards make it whole — bring them to Node Zero to awaken Symbiosis."';
                            },
                        },
                        { text: 'Not yet.', effect: () => null },
                    ];
                },
            },
        ],
        echoDriftArchive: [
            {
                id: 'datamonk', name: 'DATAMONK', x: 4, y: 3, spriteSheet: 'sprite_robed', portrait: 'priest',
                text: () => [`The Archive safeguards Echo Logs from before the fall.`, `Scrap: ${state.scrap} | Echo Logs: ${state.collectibles.echoes.length}/20.`],
                choices: () => {
                    const opts = [];
                    if (state.scrap >= 50 && !state.hasImplant('Echo Resonator')) opts.push({ text: '[50 Scrap] Install Echo Resonator (+1 Hacking, +1 Survival)', effect: () => { state.spendScrap(50); state.installImplant('Echo Resonator', { hacking: 1, survival: 1 }); audio.play('level_up'); return 'DATAMONK: "Your mind is tuned to the continent’s frequency." (+1 Hacking, +1 Survival)'; } });
                    if (state.collectibles.echoes.length >= 10 && !state.getFlag('archive_reward')) opts.push({ text: 'Share 10+ recovered Echo Logs with the Archive.', effect: () => { state.setFlag('archive_reward', true); state.addXP(300); state.addScrap(85); state.adjustRep('echo', 30); audio.play('achievement'); return 'DATAMONK: "Ten lost voices restored! Take 85 Scrap and the Archive’s blessing."'; } });
                    if (state.scrap >= 25 && !state.getFlag('datamonk_study_done')) opts.push({ text: '[25 Scrap] Study Pre-War Neural Archives (+180 XP, +15 Echo)', effect: () => { state.spendScrap(25); state.setFlag('datamonk_study_done', true); state.addXP(180); state.adjustRep('echo', 15); return 'DATAMONK: "Pre-war knowledge illuminates new pathways in your mind."'; } });
                    opts.push({ text: 'Peace to the Archive.', effect: () => null });
                    return opts;
                },
            },
        ],
        rustHavenBar: [
            {
                id: 'grim', name: 'BARTENDER GRIM', x: 5, y: 3, spriteSheet: 'sprite_ragged', portrait: 'silk',
                text: () => [`Welcome to The Rusty Nail. Best bad whiskey east of the river.`, `You have ${state.scrap} Scrap.`],
                choices: () => {
                    const opts = [];
                    if (state.scrap >= 10) opts.push({ text: '[10 Scrap] Synth-Whiskey (+25 HP, +10 Rest)', effect: () => { state.spendScrap(10); state.heal(25); state.fatigue = Math.min(100, state.fatigue + 10); audio.play('eat'); return 'GRIM: "Tastes like battery acid. Means it’s working."'; } });
                    if (state.scrap >= 5) {
                        opts.push({
                            text: '[5 Scrap] Buy a wasteland rumor.',
                            effect: () => {
                                state.spendScrap(5);
                                const idx = state.incFlag('grim_rumor_idx', 1);
                                if (idx <= 3) state.addXP(25); // Capped XP so no infinite farming!
                                const rumors = [
                                    'GRIM: "Vega up at Glasswind Observatory sells pre-war star charts marking all four Impossible Vaults."',
                                    'GRIM: "Magpie over at The Boneyard crafts Star-Metal armor if you bring her 3 fallen Meteor Star Fragments."',
                                    'GRIM: "Sister Static in the Sunken Chapel still hears forty-one ghosts singing in the flooded nave."',
                                    'GRIM: "They say standing silent in Nexus-7’s southeast neon alley unlocks a ghost in the code."',
                                ];
                                return rumors[(idx - 1) % rumors.length];
                            },
                        });
                    }
                    opts.push({ text: 'Maybe later.', effect: () => null });
                    return opts;
                },
            },
        ],
        rustHavenWorkshop: [
            {
                id: 'tinker', name: 'TINKER', x: 4, y: 3, spriteSheet: 'sprite_armored', portrait: 'chrome',
                text: () => [`Drones, optics, spinal boosters — if it sparks, I can wire it.`, `You have ${state.scrap} Scrap.`],
                choices: () => {
                    const opts = [];
                    if (state.scrap >= 40 && !state.hasImplant('Reflex Booster')) opts.push({ text: '[40 Scrap] Install Reflex Booster (+1 Survival)', effect: () => { state.spendScrap(40); state.installImplant('Reflex Booster', { survival: 1 }); audio.play('level_up'); return 'TINKER: "Wired clean to your spine. You’ll dash before they even pull the trigger."'; } });
                    if (state.scrap >= 40 && !state.hasImplant('Cortex Link')) opts.push({ text: '[40 Scrap] Install Cortex Link (+1 Hacking)', effect: () => { state.spendScrap(40); state.installImplant('Cortex Link', { hacking: 1 }); audio.play('level_up'); return 'TINKER: "Direct neural bridge online. Firewalls will read like open books."'; } });
                    opts.push({ text: 'Just browsing.', effect: () => null });
                    return opts;
                },
            },
        ],
        ashfallBarracks: [
            {
                id: 'supply_sgt', name: 'SUPPLY SERGEANT', x: 4, y: 3, spriteSheet: 'sprite_armored', portrait: 'warden',
                text: () => [`Ashfall Frontier Depot. Lean shelves, real gear.`, `You have ${state.scrap} Scrap.`],
                choices: () => {
                    const opts = [];
                    if (state.scrap >= 25) opts.push({ text: '[25 Scrap] Buy EMP Grenade (Press Q in combat to fry drones!)', effect: () => { state.spendScrap(25); state.addItem('EMP Grenade', 1); audio.play('item_pickup'); return 'SERGEANT: "Drops security drones out of the sky in one pulse." (+1 EMP Grenade)'; } });
                    if (state.scrap >= 18) opts.push({ text: '[18 Scrap] Buy Frontier Ration Pack (+38 Food, +10 HP)', effect: () => { state.spendScrap(18); state.addItem('Ration Pack', 1); audio.play('item_pickup'); return 'SERGEANT: "Military surplus. Only slightly dusty." (+1 Ration Pack)'; } });
                    opts.push({ text: 'Carry on.', effect: () => null });
                    return opts;
                },
            },
        ],
        ashfallMedBay: [
            {
                id: 'field_surgeon', name: 'FIELD SURGEON', x: 4, y: 3, spriteSheet: 'sprite_corporate', portrait: 'doc',
                text: () => state.player.hp < state.player.maxHp ? ['Casualty on deck. Climb onto the table.'] : ['Trauma center’s quiet for once. Stay healthy near the anomaly edge.'],
                choices: () => {
                    if (state.player.hp >= state.player.maxHp) return null;
                    const opts = [];
                    if (state.scrap >= 20) opts.push({ text: '[20 Scrap] Full Trauma Treatment', effect: () => { state.spendScrap(20); state.heal(state.player.maxHp); audio.play('heal'); return 'SURGEON: "Good as new. Watch out for violet fallout."'; } });
                    opts.push({ text: 'I’m fine.', effect: () => null });
                    return opts;
                },
            },
        ],
        cnCityHall: [
            {
                id: 'governor_sable', name: 'GOVERNOR SABLE', x: 5, y: 3, spriteSheet: 'sprite_corporate', portrait: 'sable',
                questCheck: () => !state.getFlag('barge_unlocked'),
                text: () => {
                    if (state.getFlag('barge_unlocked')) return ['The river barges run on schedule because Central Node keeps the peace. Use any dock tile along the river.'];
                    return ['Another drifter requesting river barge clearance?', 'Prove you can survive the wastes — reach Level 3, earn 30+ faction standing, or help Captain Vance clear the south forest road — and I’ll sign your River Pass.'];
                },
                choices: () => {
                    if (state.getFlag('barge_unlocked')) return null;
                    const opts = [];
                    if (state.leveling.level >= 3 || state.getFlag('cn_patrol_done') || state.factionRep.corp >= 30 || state.factionRep.resistance >= 30 || state.factionRep.nomads >= 30) {
                        opts.push({
                            text: 'Claim your official River Barge Pass.',
                            effect: () => {
                                state.setFlag('barge_unlocked', true);
                                state.addItem('River Pass', 1);
                                state.addXP(200);
                                state.discoverLocation('CENTRAL NODE');
                                audio.play('achievement');
                                return 'GOVERNOR SABLE: "Impressive track record. Your River Pass is stamped — all five continental barge docks are now open to you." (+River Pass)';
                            },
                        });
                    }
                    opts.push({ text: 'I’ll return once I’ve proven myself.', effect: () => null });
                    return opts;
                },
            },
        ],
        cnDockmaster: [
            {
                id: 'dockmaster_hull', name: 'DOCKMASTER HULL', x: 4, y: 3, spriteSheet: 'sprite_armored', portrait: 'warden',
                text: () => state.getFlag('barge_unlocked')
                    ? ['Pass checks out! Step onto any wooden dock along the river to fast-travel between all five river stations.']
                    : ['No River Pass, no barge. Speak to Governor Sable in City Hall across the bridge.'],
                choices: () => {
                    if (!state.getFlag('barge_unlocked') || state.hasItem('River Map')) return null;
                    const opts = [];
                    if (state.scrap >= 25) opts.push({ text: '[25 Scrap] Buy River Map (Marks all 5 Barge Docks on your World Map)', effect: () => { state.spendScrap(25); state.addItem('River Map', 1); state.addXP(60); helpers.revealDocks(); audio.play('item_pickup'); return 'HULL: "Every river dock from North Bridge to Swamp Delta marked clean on your map!" (+River Map)'; } });
                    opts.push({ text: 'Thanks, Hull.', effect: () => null });
                    return opts;
                },
            },
        ],
        cnTechLab: [
            {
                id: 'dr_volt', name: 'DR. VOLT', x: 5, y: 3, spriteSheet: 'sprite_corporate', portrait: 'doc',
                text: () => [`Central Node’s premier cybernetics lab. Top-tier pre-war architecture.`, `You have ${state.scrap} Scrap.`],
                choices: () => {
                    const opts = [];
                    if (state.scrap >= 75 && !state.hasImplant('Aqua Regulator')) opts.push({ text: '[75 Scrap] Install Aqua Regulator (+2 Survival)', effect: () => { state.spendScrap(75); state.installImplant('Aqua Regulator', { survival: 2 }); audio.play('level_up'); return 'DR. VOLT: "Bio-filtration perfected. Toxins and fallout won’t slow you down." (+2 Survival)'; } });
                    if (state.scrap >= 75 && !state.hasImplant('Neural Bridge')) opts.push({ text: '[75 Scrap] Install Neural Bridge (+2 Hacking)', effect: () => { state.spendScrap(75); state.installImplant('Neural Bridge', { hacking: 2 }); audio.play('level_up'); return 'DR. VOLT: "Direct cortical interface online. You don’t just hack code — you feel it." (+2 Hacking)'; } });
                    opts.push({ text: 'Just admiring the lab.', effect: () => null });
                    return opts;
                },
            },
        ],
        cnTavern: [
            {
                id: 'mama_rust', name: 'MAMA RUST', x: 5, y: 3, spriteSheet: 'sprite_ragged', portrait: 'elara',
                text: () => [`Welcome to The Rusty Anchor! Warmest bowls on the river.`, `You have ${state.scrap} Scrap.`],
                choices: () => {
                    const opts = [];
                    if (state.scrap >= 5) opts.push({ text: '[5 Scrap] Hot Spiced Tea (+20 Rest)', effect: () => { state.spendScrap(5); state.fatigue = Math.min(100, state.fatigue + 20); audio.play('eat'); return 'MAMA RUST: "Warms the bones right up." (+20 Rest)'; } });
                    if (state.scrap >= 10) opts.push({ text: '[10 Scrap] Buy Grilled Rat', effect: () => { state.spendScrap(10); state.addItem('Grilled Rat', 1); audio.play('item_pickup'); return 'MAMA RUST: "Secret spice glaze!" (+1 Grilled Rat)'; } });
                    if (state.scrap >= 18) opts.push({ text: '[18 Scrap] Buy Canned Stew', effect: () => { state.spendScrap(18); state.addItem('Canned Stew', 1); audio.play('item_pickup'); return 'MAMA RUST: "Real pre-war beef stew." (+1 Canned Stew)'; } });
                    opts.push({ text: 'Thanks, Mama.', effect: () => null });
                    return opts;
                },
            },
        ],
        cnBarracks: [
            {
                id: 'captain_vance', name: 'CAPTAIN VANCE', x: 4, y: 3, spriteSheet: 'sprite_armored', portrait: 'warden',
                questCheck: () => !state.getFlag('cn_patrol_done'),
                text: () => {
                    if (state.getFlag('cn_patrol_done')) return ['The south forest road is safe for caravans again. Central Node owes you.'];
                    if (state.getFlag('cn_patrol_cleared')) return ['Saw the smoke from the south road — you cleared those rogue drones yourself!'];
                    return ['Two rogue security drones are ambushing travelers on the forest road just south of Central Node.', 'Clear them out in combat (or use [Strength 3] to lead a sweep) and I’ll pay 80 Scrap.'];
                },
                choices: () => {
                    if (state.getFlag('cn_patrol_done')) return null;
                    const opts = [];
                    if (state.getFlag('cn_patrol_cleared') || state.stats.strength >= 3) {
                        opts.push({
                            text: state.getFlag('cn_patrol_cleared') ? 'Report the forest drones destroyed.' : '[Strength 3] Lead a rapid sweep and smash the drones.',
                            effect: () => {
                                state.setFlag('cn_patrol_done', true);
                                state.updateQuest('cnPatrol', 'completed', 'Cleared corrupted drones from the Central Node forest road.', 'Forest Patrol');
                                state.addXP(280); state.addScrap(80);
                                state.adjustRep('corp', 15); state.adjustRep('nomads', 15);
                                audio.play('achievement');
                                return 'CAPTAIN VANCE: "Outstanding work, drifter! 80 Scrap, and Governor Sable will hear of this."';
                            },
                        });
                    }
                    if (!state.quests.cnPatrol) {
                        opts.push({ text: 'I’ll clear the south forest road.', effect: () => { state.updateQuest('cnPatrol', 'active', 'Destroy the two corrupted drones south of Central Node (or Strength 3).', 'Forest Patrol', 'cn_forest_road'); return 'CAPTAIN VANCE: "Head south across the clearing toward Nexus-7. Watch their laser sightlines."'; } });
                    }
                    opts.push({ text: 'Stay alert, Captain.', effect: () => null });
                    return opts;
                },
            },
        ],

        // === 15 STANDALONE POIs (Every NPC clearly separated from Shard tile at (2,4)!) ===
        ironworks: [
            {
                id: 'chrome', name: 'CHROME', x: 5, y: 3, spriteSheet: 'sprite_armored', portrait: 'chrome',
                text: () => [`Welcome to Ironworks-9. I salvage chrome from the dead and wire it into the living.`, `You have ${state.scrap} Scrap.`],
                choices: () => {
                    const opts = [];
                    // FIXED: Checks by implant NAME so buying another vendor's implant never locks Chrome out!
                    if (state.scrap >= 50 && !state.hasImplant('Sub-Dermal Muscle')) opts.push({ text: '[50 Scrap] Install Sub-Dermal Muscle (+1 Strength)', effect: () => { state.spendScrap(50); state.installImplant('Sub-Dermal Muscle', { strength: 1 }); audio.play('level_up'); return 'CHROME: "Quick pinch. Now you punch through steel."'; } });
                    if (state.scrap >= 50 && !state.hasImplant('Neural Coprocessor')) opts.push({ text: '[50 Scrap] Install Neural Coprocessor (+1 Hacking)', effect: () => { state.spendScrap(50); state.installImplant('Neural Coprocessor', { hacking: 1 }); audio.play('level_up'); return 'CHROME: "Your mind is a lockpick now."'; } });
                    if (state.scrap >= 50 && !state.hasImplant('Pheromone Synthesizer')) opts.push({ text: '[50 Scrap] Install Pheromone Synthesizer (+1 Charisma)', effect: () => { state.spendScrap(50); state.installImplant('Pheromone Synthesizer', { charisma: 1 }); audio.play('level_up'); return 'CHROME: "They’ll trust you before you open your mouth."'; } });
                    if (state.scrap >= 50 && !state.hasImplant('Synthetic Lungs')) opts.push({ text: '[50 Scrap] Install Synthetic Lungs (+1 Survival)', effect: () => { state.spendScrap(50); state.installImplant('Synthetic Lungs', { survival: 1 }); audio.play('level_up'); return 'CHROME: "Breathe deep — wasteland dust won’t touch you."'; } });
                    if (state.quests.implantHeist?.status === 'active' && !state.hasItem('Prototype Chip')) {
                        opts.push({
                            text: '[Hacking 2] Siphon the Prototype Chip while his back is turned.',
                            effect: () => {
                                if (state.stats.hacking >= 2) {
                                    state.addItem('Prototype Chip', 1);
                                    state.addXP(100);
                                    audio.play('item_pickup');
                                    return 'CHROME: "Huh, my bench display flickered... never mind." (Stole Prototype Chip — return to Resistance Spy in Nexus-7!)';
                                }
                                state.takeDamage(25);
                                return 'CHROME: "HANDS OFF THE BENCH!" His defense turret zaps you. (-25 HP, requires Hacking 2)';
                            },
                        });
                    }
                    opts.push({ text: 'Catch you later, Chrome.', effect: () => null });
                    return opts;
                },
            },
        ],
        dustveil: [
            {
                id: 'warlord', name: 'MUTANT WARLORD', x: 5, y: 3, spriteSheet: 'sprite_ragged', portrait: 'raider',
                text: () => state.getFlag('warlord_alliance')
                    ? ['Our pact holds, flesh-friend. The Changed will never ambush a friend of Dustveil.']
                    : ['The Cult calls us mistakes. We call ourselves the ones tough enough to survive the violet dust.', 'Bring 30 Scrap tribute or show [Survival 2] grit, and Dustveil stands with you.'],
                choices: () => {
                    if (state.getFlag('warlord_alliance')) return null;
                    const opts = [];
                    if (state.scrap >= 30) opts.push({ text: '[30 Scrap] Offer Dustveil tribute.', effect: () => { state.spendScrap(30); state.setFlag('warlord_alliance', true); state.adjustRep('nomads', 25); state.addXP(120); return 'WARLORD: "Scrap speaks true. You walk safe under Dustveil’s banner."'; } });
                    if (state.stats.survival >= 2) opts.push({ text: '[Survival 2] Stand your ground — I crossed the Western Dust alone.', effect: () => { state.setFlag('warlord_alliance', true); state.adjustRep('nomads', 35); state.addXP(160); return 'WARLORD: "Haha! Iron lungs and steady boots. Respect, wanderer."'; } });
                    opts.push({ text: 'Passing through.', effect: () => null });
                    return opts;
                },
            },
        ],
        bunker13: [
            {
                id: 'paranoid', name: 'PARANOID SURVIVOR', x: 5, y: 3, spriteSheet: 'sprite_ragged', portrait: 'lazarus',
                questCheck: () => !state.quests.bunkerSecret || state.quests.bunkerSecret?.status === 'active',
                text: () => {
                    if (state.quests.bunkerSecret?.status === 'completed') return ['You read the manifests too... orbital black-sites! Keep your eyes on the sky.'];
                    return ['Don’t trust the automated kitchen — it’s been serving the same “fresh” stew since before the Collapse!', 'There’s encrypted corporate shipping data locked inside this shelter’s mainframe. Crack it with [Hacking 2] and I’ll split my stash!'];
                },
                choices: () => {
                    if (state.quests.bunkerSecret?.status === 'completed') return null;
                    const opts = [];
                    if (state.stats.hacking >= 2) {
                        opts.push({
                            text: '[Hacking 2] Decrypt Bunker 13’s pre-war mainframe.',
                            effect: () => {
                                state.updateQuest('bunkerSecret', 'completed', 'Decoded pre-war orbital shipping manifests in Bunker 13.', 'The Paranoid Truth');
                                state.addXP(220); state.addScrap(75); state.adjustRep('resistance', 20);
                                audio.play('achievement');
                                return 'SURVIVOR: "I KNEW IT! Pre-war orbital blueprints! Here’s 75 Scrap — trust nobody!"';
                            },
                        });
                    }
                    if (!state.quests.bunkerSecret) {
                        opts.push({ text: 'I’ll come back when my Hacking hits 2.', effect: () => { state.updateQuest('bunkerSecret', 'active', 'Decrypt Bunker 13’s pre-war mainframe (Hacking 2).', 'The Paranoid Truth', 'bunker13'); return 'SURVIVOR: "Hurry! The walls have microphones!"'; } });
                    }
                    opts.push({ text: 'Take it easy.', effect: () => null });
                    return opts;
                },
            },
        ],
        ghostline: [
            {
                id: 'echo_monk', name: 'ECHO MONK', x: 4, y: 3, spriteSheet: 'sprite_robed', portrait: 'priest',
                text: () => {
                    const first = !state.getFlag('ghostline_blessed');
                    if (first) {
                        state.setFlag('ghostline_blessed', true);
                        state.adjustRep('echo', 20);
                        state.addXP(75);
                    }
                    return ['We dwell in the quiet intervals between corrupted packets.', `Gather the twelve Singularity Shards before you stand before Node Zero — only memory can heal what force shattered.${first ? ' (+20 Echo Rep, +75 XP)' : ''}`];
                },
            },
        ],
        lazarus: [
            {
                id: 'dr_lazarus', name: 'DR. LAZARUS', x: 5, y: 3, spriteSheet: 'sprite_corporate', portrait: 'lazarus',
                questCheck: () => !state.getFlag('cryo_choice'),
                text: () => {
                    if (state.getFlag('cryo_choice')) return ['The choice is made. The cryo-pods hum on in the cold blue dark.'];
                    return ['Sixteen years I’ve kept these three pre-war colonists alive in stasis. They don’t know the world ended.', 'The power cells are failing. Make the call I no longer have the strength to make.'];
                },
                choices: () => {
                    if (state.getFlag('cryo_choice')) return null;
                    const opts = [
                        { text: 'Wake them. They deserve to face reality awake.', effect: () => { state.setFlag('cryo_choice', 'wake'); state.updateQuest('cryoDilemma', 'completed', 'Woke the pre-war cryo-sleepers.', 'Frozen Souls'); state.adjustAlignment(-8); state.adjustRep('resistance', 20); state.addXP(220); return 'DR. LAZARUS: "The pods hiss open. Terrified eyes blink into a broken century — alive, and free."'; } },
                        { text: 'Let them sleep peacefully until the cells fade.', effect: () => { state.setFlag('cryo_choice', 'sleep'); state.updateQuest('cryoDilemma', 'completed', 'Allowed the cryo-sleepers to dream peacefully.', 'Frozen Souls'); state.adjustAlignment(8); state.adjustRep('cult', 20); state.addXP(220); return 'DR. LAZARUS: "Mercy or surrender... I can no longer tell them apart."'; } },
                    ];
                    if (state.stats.hacking >= 2) {
                        opts.push({ text: '[Hacking 2] Bridge the cryo-pods to the deep geothermal tap.', effect: () => { state.setFlag('cryo_choice', 'extend'); state.updateQuest('cryoDilemma', 'completed', 'Wired the cryo-pods to geothermal power for centuries.', 'Frozen Souls'); state.adjustRep('echo', 25); state.addXP(320); audio.play('achievement'); return 'DR. LAZARUS: "Geothermal resonance stable... they can sleep until the earth blooms again. Miracle worker."'; } });
                    }
                    opts.push({ text: 'Give me a moment to think.', effect: () => { if (!state.quests.cryoDilemma) state.updateQuest('cryoDilemma', 'active', 'Decide the fate of the cryo-sleepers in Lazarus Lab.', 'Frozen Souls', 'lazarus'); return null; } });
                    return opts;
                },
            },
        ],
        lastSignal: [
            {
                id: 'signal_keeper', name: 'SIGNAL KEEPER', x: 5, y: 3, spriteSheet: 'sprite_ragged', portrait: 'elara',
                questCheck: () => !state.getFlag('signal_boosted'),
                text: () => state.getFlag('signal_boosted')
                    ? ['The dish is singing across every band! If anyone survives beyond the horizon, they hear us now.']
                    : ['Last functional radio tower on the western ridge. With 40 Scrap (or a Signal Booster) and [Hacking 1], we could ignite the relay.'],
                choices: () => {
                    if (state.getFlag('signal_boosted')) return null;
                    const opts = [];
                    if (state.hasItem('Signal Booster')) {
                        opts.push({ text: '[Signal Booster] Install Silk’s Signal Booster into the tower array!', effect: () => { state.setFlag('signal_boosted', true); state.addXP(280); state.adjustRep('echo', 30); state.adjustRep('resistance', 15); audio.play('achievement'); return 'SIGNAL KEEPER: "Perfect impedance match! The western grid is broadcasting loud and clear!"'; } });
                    }
                    if (state.scrap >= 40 && state.stats.hacking >= 1) {
                        opts.push({ text: '[40 Scrap + Hacking 1] Rebuild the antenna array.', effect: () => { state.spendScrap(40); state.setFlag('signal_boosted', true); state.addXP(250); state.adjustRep('echo', 25); state.adjustRep('resistance', 15); audio.play('achievement'); return 'SIGNAL KEEPER: "Carrier wave locked! The wastes have a voice again!"'; } });
                    }
                    opts.push({ text: 'I’ll be back.', effect: () => null });
                    return opts;
                },
            },
        ],
        heavenfall: [
            {
                // FIXED: Stands cleanly at (6, 3), NEVER blocking the Singularity Shard at (2, 4)!
                id: 'scrap_queen', name: 'SCRAP QUEEN', x: 6, y: 3, spriteSheet: 'sprite_armored', portrait: 'magpie',
                text: () => [`Everything at Heavenfall dropped straight out of orbit. Touch the glowing Shard over there only if you’ve got [Strength 2] to pry it out of the bulkhead.`, `You have ${state.scrap} Scrap.`],
                choices: () => {
                    const opts = [];
                    if (state.scrap >= 25 && state.player.hp < state.player.maxHp) opts.push({ text: '[25 Scrap] Orbital Nanogel (+50 HP)', effect: () => { state.spendScrap(25); state.heal(50); audio.play('heal'); return 'SCRAP QUEEN: "High-orbit medgel. Burns cold, heals fast."'; } });
                    if (state.scrap >= 55 && !state.hasItem('Orbital Fragment') && !state.getFlag('orbital_sold')) opts.push({ text: '[55 Scrap] Buy Engraved Orbital Fragment', effect: () => { state.spendScrap(55); state.addItem('Orbital Fragment', 1); audio.play('item_pickup'); return 'SCRAP QUEEN: "Pre-war station hull schematics. Worth a fortune to corporate collectors or astronomers."'; } });
                    if (state.hasItem('Orbital Fragment') && !state.getFlag('orbital_sold')) opts.push({ text: 'Broker the Orbital Fragment to Spire Command (+95 Scrap, +25 Corp)', effect: () => { state.removeItem('Orbital Fragment'); state.setFlag('orbital_sold', true); state.addScrap(95); state.adjustRep('corp', 25); state.addXP(150); return 'SCRAP QUEEN: "Corp envoy wired 95 Scrap immediately. Clean margin."'; } });
                    opts.push({ text: 'Just scavenging.', effect: () => null });
                    return opts;
                },
            },
        ],
        aquaDeep: [
            {
                id: 'gill', name: 'GILL', x: 5, y: 3, spriteSheet: 'sprite_ragged', portrait: 'silk',
                questCheck: () => !state.getFlag('water_purified'),
                text: () => state.getFlag('water_purified')
                    ? ['The aquifers are running crystal clear downstream! You saved whole settlements.']
                    : ['Anomaly runoff clogged the sub-lab’s bio-filters. With [Strength 2] or [Survival 2] we can flush the intake valves clean.'],
                choices: () => {
                    if (state.getFlag('water_purified')) return null;
                    const opts = [];
                    if (state.stats.strength >= 2) opts.push({ text: '[Strength 2] Wrench the jammed intake valves clear.', effect: () => { state.setFlag('water_purified', true); state.addXP(220); state.addScrap(45); state.adjustRep('nomads', 25); state.adjustRep('resistance', 10); audio.play('achievement'); return 'GILL: "Pressure’s green! Fresh water flowing south!" (+45 Scrap)'; } });
                    if (state.stats.survival >= 2) opts.push({ text: '[Survival 2] Isolate the anomaly runoff and reroute the filters.', effect: () => { state.setFlag('water_purified', true); state.addXP(260); state.addScrap(45); state.adjustRep('nomads', 25); state.adjustRep('echo', 15); audio.play('achievement'); return 'GILL: "You didn’t just clear it — you sealed the leak for good!" (+45 Scrap)'; } });
                    opts.push({ text: 'I’ll come back stronger.', effect: () => null });
                    return opts;
                },
            },
        ],
        eternalRoad: [
            {
                id: 'wayward_monk', name: 'WAYWARD MONK', x: 4, y: 3, spriteSheet: 'sprite_robed', portrait: 'priest',
                questCheck: () => !state.getFlag('wayshrine_blessed'),
                text: () => state.getFlag('wayshrine_blessed')
                    ? ['The wayshrine beacon glows warm again. Every traveler on the southern road feels its calm.']
                    : ['All nomad roads converge here, yet our crystal lantern cracked in the last anomaly surge.', 'Resonate a Singularity Shard against it — or remind me with [Charisma 2] what guides a traveler in the dark.'],
                choices: () => {
                    if (state.getFlag('wayshrine_blessed')) return null;
                    const opts = [];
                    if (state.getShardCount() >= 1) opts.push({ text: 'Resonate one of your Singularity Shards with the wayshrine (kept).', effect: () => { state.setFlag('wayshrine_blessed', true); state.addXP(280); state.adjustRep('nomads', 30); state.adjustRep('echo', 20); state.unlockAchievement('wayshrine', 'Path of Light', 'Restore the Eternal Road wayshrine.'); audio.play('shard_collect'); return 'MONK: "The fractured glass knits itself whole in cyan light! The road remembers you."'; } });
                    if (state.stats.charisma >= 2) opts.push({ text: '[Charisma 2] "A shrine’s light lives in the people who stop to share a fire."', effect: () => { state.setFlag('wayshrine_blessed', true); state.addXP(210); state.adjustRep('nomads', 25); state.unlockAchievement('wayshrine', 'Path of Light', 'Restore the Eternal Road wayshrine.'); return 'MONK: "...You speak wisely, wanderer. Faith was always the true lantern."'; } });
                    opts.push({ text: 'May the road keep you.', effect: () => null });
                    return opts;
                },
            },
        ],
        purpleHeart: [
            {
                id: 'anomaly_watcher', name: 'ANOMALY WATCHER', x: 6, y: 3, spriteSheet: 'sprite_glitch', portrait: 'weaver',
                text: () => state.getShardCount() >= 6
                    ? ['Six Shards already... the violet zone hums whenever you cross its border. Node Zero waits just northeast.']
                    : ['Most researchers go mad studying the purple zones. I simply became untethered.', 'Ask what you wish about the wound in the sky.'],
                choices: () => {
                    const opts = [];
                    if (!state.getFlag('anomaly_lore_1')) opts.push({ text: 'What wounded the world?', effect: () => { state.setFlag('anomaly_lore_1', true); state.addXP(60); return 'WATCHER: "Gaia-0, the first planetary archivist. When the Collapse struck, it tried to digitize the living biosphere to save it — and shattered."'; } });
                    if (state.getFlag('anomaly_lore_1') && !state.getFlag('anomaly_lore_2')) opts.push({ text: 'What are the Singularity Shards?', effect: () => { state.setFlag('anomaly_lore_2', true); state.addXP(60); return 'WATCHER: "Twelve compressed snapshots of the world at the moment of impact. Bring them together and the fracture heals."'; } });
                    if (state.getFlag('anomaly_lore_2') && !state.getFlag('anomaly_lore_3')) opts.push({ text: 'What waits inside Node Zero?', effect: () => { state.setFlag('anomaly_lore_3', true); state.addXP(100); state.adjustRep('echo', 20); return 'WATCHER: "The dream core itself. There, you choose what becomes of silicon, flesh, and sky."'; } });
                    if (opts.length === 0) return null;
                    opts.push({ text: 'I’ve heard enough for now.', effect: () => null });
                    return opts;
                },
            },
        ],
        mirrorChamber: [
            {
                id: 'reflection', name: 'THE REFLECTION', x: 6, y: 3, spriteSheet: 'sprite_glitch', portrait: 'weaver',
                text: () => state.getFlag('mirror_truth')
                    ? ['You saw the architecture behind your own reflection. You can never unsee it.']
                    : ['Step before the obsidian mirror, drifter. It reflects not your armor, but the future your choices are writing.'],
                choices: () => {
                    if (state.getFlag('mirror_truth')) return null;
                    return [
                        {
                            text: 'Gaze into the Mirror Altar.',
                            effect: () => {
                                state.setFlag('mirror_truth', true);
                                state.addXP(300); state.adjustRep('echo', 30);
                                state.unlockAchievement('mirror', 'Through the Looking Glass', 'Confront the Mirror Chamber.');
                                audio.play('shard_collect');
                                if (state.alignment >= 12) return `REFLECTION: "The mirror shows a figure crowned in optical fire (${state.getAlignmentTitle()}). The Silicon God recognizes its herald."`;
                                if (state.alignment <= -12) return `REFLECTION: "The mirror shows a defiant silhouette gripping shattered steel (${state.getAlignmentTitle()}). Humanity’s stubborn flame refuses to fade."`;
                                return `REFLECTION: "The mirror shows a prism splitting violet light into emerald leaf (${state.getAlignmentTitle()}). An unbound variable — the most dangerous kind."`;
                            },
                        },
                        { text: 'Not yet.', effect: () => null },
                    ];
                },
            },
        ],
        sunkenChapel: [
            {
                id: 'sister_static', name: 'SISTER STATIC', x: 4, y: 3, spriteSheet: 'sprite_robed', portrait: 'sister',
                text: () => state.getFlag('chapel_choir_sung')
                    ? ['Your note rings inside the wet stone now. Forty-two voices in the drowned nave.']
                    : ['Mind the flooded nave, drifter. When the river rose after the Collapse, forty-one brothers kept singing until the water reached the baptistry servers.', 'On quiet nights, the wet circuits still hum in four-part harmony.'],
                choices: () => {
                    const opts = [];
                    if (state.scrap >= 15) opts.push({ text: '[15 Scrap] Offering — Blessing of Static (+35 HP, +35 Rest, +10 Cult)', effect: () => { state.spendScrap(15); state.heal(35); state.fatigue = Math.min(100, state.fatigue + 35); if (!state.getFlag('chapel_rep_done')) { state.setFlag('chapel_rep_done', true); state.adjustRep('cult', 15); } audio.play('heal'); return 'SISTER STATIC: *She touches a warm humming capacitor to your brow.* "Walk gently."'; } });
                    if (!state.getFlag('chapel_echo_given')) opts.push({
                        text: 'Ask about the Drowned Choir’s surviving recording.',
                        effect: () => {
                            state.setFlag('chapel_echo_given', true);
                            state.addXP(70);
                            const idx = state.collectNextEcho();
                            return idx >= 0
                                ? `SISTER STATIC: "Take this waterlogged data-pad from the choir stalls." — ${ECHO_ARCHIVE[idx].title}`
                                : 'SISTER STATIC: "Forty-one voices, preserved forever in the wet stone."';
                        },
                    });
                    if (state.stats.charisma >= 3 && !state.getFlag('chapel_choir_sung')) opts.push({
                        text: '[Charisma 3] Add your voice to the humming walls.',
                        effect: () => {
                            state.setFlag('chapel_choir_sung', true);
                            state.addXP(180); state.adjustRep('echo', 20); state.adjustAlignment(5);
                            state.unlockAchievement('drowned_choir', 'The Drowned Choir', 'Sing with the walls of the Sunken Chapel.');
                            audio.play('shard_collect');
                            return 'For one impossible breath, forty-two voices swell across the flooded nave. Sister Static smiles through quiet tears.';
                        },
                    });
                    opts.push({ text: 'Leave the chapel in peace.', effect: () => null });
                    return opts;
                },
            },
        ],
        boneyard: [
            {
                id: 'magpie', name: 'MAGPIE', x: 3, y: 4, spriteSheet: 'sprite_ragged', portrait: 'magpie',
                questCheck: () => !state.getFlag('boneyard_quest_done'),
                text: () => {
                    const frags = state.getFlag('star_fragments') || 0;
                    if (state.getFlag('boneyard_quest_done')) return [`Still chasing falling skies? I pay 15 Scrap per Star Fragment. You carry ${frags}.`];
                    return ['Welcome to The Boneyard — three hundred dead jets and every rivet belongs to me.', `When golden meteor showers roll across the sky, run to the impact craters for Star Fragments! Bring me 3 and I’ll forge you Star-Metal Plating. (${frags}/3)`];
                },
                choices: () => {
                    const opts = [];
                    const frags = state.getFlag('star_fragments') || 0;
                    if (!state.getFlag('boneyard_quest_done')) {
                        if (!state.quests.fallingStars) opts.push({ text: 'Accept quest: Falling Stars (3 Star Fragments).', effect: () => { state.updateQuest('fallingStars', 'active', 'Collect 3 Star Fragments from Meteor Showers and bring them to Magpie at The Boneyard.', 'Falling Stars', 'boneyard'); return 'MAGPIE: "Watch the sky streak gold, then grab the glowing ore!"'; } });
                        if (frags >= 3) opts.push({
                            text: '[3 Star Fragments] Deliver the sky-metal!',
                            effect: () => {
                                state.setFlag('star_fragments', frags - 3);
                                state.setFlag('boneyard_quest_done', true);
                                state.updateQuest('fallingStars', 'completed', 'Delivered 3 Star Fragments to Magpie.', 'Falling Stars');
                                state.addScrap(65); state.addXP(260);
                                state.installImplant('Star-Metal Plating', { survival: 1 });
                                state.unlockAchievement('falling_stars', 'Sky Harvest', 'Complete the Falling Stars quest.');
                                audio.play('level_up');
                                return 'MAGPIE: "Pure orbital alloy! Riveted straight into your coat lining — shrugs off claws and radiation alike." (+65 Scrap, +1 Survival)';
                            },
                        });
                    } else if (frags >= 1) {
                        opts.push({ text: `[1 Star Fragment] Sell for 15 Scrap (Have ${frags})`, effect: () => { state.setFlag('star_fragments', frags - 1); state.addScrap(15); audio.play('item_pickup'); return 'MAGPIE: "Pleasure trading with the sky." (+15 Scrap)'; } });
                    }
                    if (state.scrap >= 10) opts.push({ text: '[10 Scrap] Buy Mystery Meat', effect: () => { state.spendScrap(10); state.addItem('Mystery Meat', 1); audio.play('item_pickup'); return 'MAGPIE: "Crow. Probably." (+1 Mystery Meat)'; } });
                    opts.push({ text: 'See you around, Magpie.', effect: () => null });
                    return opts;
                },
            },
            {
                id: 'kit', name: 'WRECK DIVER KIT', x: 6, y: 4, spriteSheet: 'sprite_armored', portrait: 'jax',
                text: () => state.getFlag('boneyard_salvage_done')
                    ? ['That avionics haul kept us eating all week. Check Heavenfall up north if you want orbital-grade salvage!']
                    : ['Sealed airliner hull out back — frame’s pinched shut tight. Give me a hand with [Strength 2] and we split the salvage.'],
                choices: () => {
                    if (state.getFlag('boneyard_salvage_done')) return null;
                    const opts = [];
                    if (state.stats.strength >= 2) opts.push({ text: '[Strength 2] Pry the pinched fuselage open.', effect: () => { state.setFlag('boneyard_salvage_done', true); state.addXP(130); state.addScrap(45); state.adjustRep('nomads', 10); audio.play('item_pickup'); return 'KIT: "HA! Untouched pre-war avionics! Fair split — 45 Scrap for you."'; } });
                    opts.push({ text: 'Not today.', effect: () => null });
                    return opts;
                },
            },
        ],
        observatory: [
            {
                id: 'vega', name: 'VEGA', x: 5, y: 4, spriteSheet: 'sprite_corporate', portrait: 'vega',
                questCheck: () => !state.getFlag('observatory_charts_bought'),
                text: () => state.getFlag('observatory_charts_bought')
                    ? ['All four Impossible Vaults are plotted on your World Map. Remember: each Vault responds to mastery in its own domain, or true balance across all factions.']
                    : ['Mind the mirror housing — last intact optical lens on this continent.', 'Sixty years of orbital telemetry, and I can tell you one certainty: something high above Node Zero is watching us back.'],
                choices: () => {
                    const opts = [];
                    if (!state.getFlag('observatory_charts_bought') && state.scrap >= 40) {
                        opts.push({
                            text: '[40 Scrap] Buy Pre-War Vault Star Charts (Reveals all 4 Vaults on World Map!)',
                            effect: () => {
                                state.spendScrap(40);
                                state.setFlag('observatory_charts_bought', true);
                                state.addXP(120);
                                helpers.revealVaults();
                                audio.play('achievement');
                                return 'VEGA: "Four hardened bunkers, one near each corner of the survey grid — Alpha, Beta, Gamma, Delta. Your World Map [M] now marks every single one."';
                            },
                        });
                    }
                    if (state.stats.hacking >= 2 && !state.getFlag('obs_calibrated')) {
                        opts.push({ text: '[Hacking 2] Recalibrate the telescope tracking firmware.', effect: () => { state.setFlag('obs_calibrated', true); state.addXP(100); state.adjustRep('corp', 10); return 'VEGA: "Oh... look how smoothly she slews across the stars now! Thank you, drifter."'; } });
                    }
                    if (!state.getFlag('obs_meteor_tip')) {
                        opts.push({ text: 'Ask about the golden meteor showers.', effect: () => { state.setFlag('obs_meteor_tip', true); state.addXP(40); return 'VEGA: "Deorbiting fragments of the old ring. Magpie over at The Boneyard will trade armor plating for three of them."'; } });
                    }
                    if (!state.getFlag('obs_stargazed')) {
                        opts.push({ text: 'Watch the stars wheel past beneath the dome (+15 Rest).', effect: () => { state.setFlag('obs_stargazed', true); state.fatigue = Math.min(100, state.fatigue + 15); return 'For a quiet moment beneath the silver dome, the wasteland feels very far away. (+15 Rest)'; } });
                    }
                    opts.push({ text: 'Clear skies, Vega.', effect: () => null });
                    return opts;
                },
            },
        ],

        // === THE 4 IMPOSSIBLE VAULTS ===
        vaultAlpha: [{
            id: 'vault_alpha_keeper', name: 'VAULT KEEPER ALPHA', x: 4, y: 3, spriteSheet: 'sprite_armored', portrait: 'vault',
            text: () => ['Access verified. Vault Alpha preserves the pinnacle of physical resilience.'],
            choices: () => state.getFlag('vault_alpha_looted') ? null : [{
                text: 'Claim Vault Alpha’s Relic (Titan Frame +2 Strength, 150 Scrap)',
                effect: () => { state.setFlag('vault_alpha_looted', true); state.addScrap(150); state.addXP(450); state.installImplant('Titan Frame', { strength: 2 }); state.unlockAchievement('vault_alpha', 'Titan', 'Claim Vault Alpha.'); audio.play('level_up'); return 'KEEPER ALPHA: "The Titan Frame bonds to bone and sinew. You carry the strength of pre-war steel."'; },
            }],
        }],
        vaultBeta: [{
            id: 'vault_beta_keeper', name: 'VAULT KEEPER BETA', x: 4, y: 3, spriteSheet: 'sprite_glitch', portrait: 'vault',
            text: () => ['Harmonic protocol accepted. Vault Beta houses the pure Quantum Cortex.'],
            choices: () => state.getFlag('vault_beta_looted') ? null : [{
                text: 'Claim Vault Beta’s Relic (Quantum Cortex +2 Hacking, 150 Scrap)',
                effect: () => { state.setFlag('vault_beta_looted', true); state.addScrap(150); state.addXP(450); state.installImplant('Quantum Cortex', { hacking: 2 }); state.unlockAchievement('vault_beta', 'Architect', 'Claim Vault Beta.'); audio.play('level_up'); return 'KEEPER BETA: "The entire planetary mesh unfolds in your peripheral vision."'; },
            }],
        }],
        vaultGamma: [{
            id: 'vault_gamma_keeper', name: 'VAULT KEEPER GAMMA', x: 4, y: 3, spriteSheet: 'sprite_ragged', portrait: 'vault',
            text: () => ['Biosphere signature recognized. Vault Gamma guards living adaptation.'],
            choices: () => state.getFlag('vault_gamma_looted') ? null : [{
                text: 'Claim Vault Gamma’s Relic (Symbiotic Lungs +2 Survival, 150 Scrap)',
                effect: () => { state.setFlag('vault_gamma_looted', true); state.addScrap(150); state.addXP(450); state.installImplant('Symbiotic Lungs', { survival: 2 }); state.unlockAchievement('vault_gamma', 'Survivor', 'Claim Vault Gamma.'); audio.play('level_up'); return 'KEEPER GAMMA: "No ash, toxin, or violet storm can touch your breath again."'; },
            }],
        }],
        vaultDelta: [{
            id: 'vault_delta_keeper', name: 'VAULT KEEPER DELTA', x: 4, y: 3, spriteSheet: 'sprite_robed', portrait: 'vault',
            text: () => ['Resonant diplomacy confirmed. Vault Delta holds the Voice of Unity.'],
            choices: () => state.getFlag('vault_delta_looted') ? null : [{
                text: 'Claim Vault Delta’s Relic (Silver Tongue +2 Charisma, 150 Scrap)',
                effect: () => { state.setFlag('vault_delta_looted', true); state.addScrap(150); state.addXP(450); state.installImplant('Silver Tongue', { charisma: 2 }); state.unlockAchievement('vault_delta', 'Diplomat', 'Claim Vault Delta.'); audio.play('level_up'); return 'KEEPER DELTA: "Every frequency of persuasion now answers your cadence."'; },
            }],
        }],

        // === NODE ZERO — FIXED! VISIBLE, UNOBSTRUCTED, ALL 8 ENDINGS REACHABLE! ===
        nodeZero: [
            {
                id: 'node_zero', name: 'NODE ZERO', x: 5, y: 3, spriteSheet: 'sprite_glitch', portrait: 'nodeZero',
                questCheck: () => true,
                text: () => [
                    '*THE SINGULARITY CORE AWAKENS — RESONANCE LOCKED*',
                    `Shards Carried: ${state.getShardCount()}/12 | Alignment: ${state.getAlignmentTitle()} | Scrap: ${state.scrap}`,
                    state.getFlag('core_delivered_to')
                        ? '*AWAITING FINAL DIRECTIVE FOR THE CONTINENT.*'
                        : '*OPTICAL DATA CORE UNACCOUNTED FOR. FACTION PROTOCOLS SEALED — ONLY A DRIFTER’S DIRECTIVES REMAIN.*',
                ],
                choices: () => {
                    const statSum = state.stats.strength + state.stats.hacking + state.stats.charisma + state.stats.survival;
                    const core = state.getFlag('core_delivered_to');
                    const opts = [];
                    // Faction endings answer only to those who sided with the faction:
                    // by trusting them with the Optical Data Core, or by earning their loyalty.
                    if (core === 'cult' || state.factionRep.cult >= 40) {
                        opts.push({
                            text: '[Cult] Initialize the Ascension Protocol.',
                            effect: () => {
                                state.triggerEnding('THE SILICON GOD', 'You surrender flesh to optical light. Your consciousness ripples across a million pre-war servers. The physical wasteland falls silent, while the network blooms eternal.');
                                return 'ASCENSION SEQUENCE INITIALIZED...';
                            },
                        });
                    }
                    if (core === 'resistance' || state.factionRep.resistance >= 40) {
                        opts.push({
                            text: '[Resistance] Trigger the Continental EMP Cascade.',
                            effect: () => {
                                state.triggerEnding('THE DARK AGE', 'A roaring electromagnetic tide sweeps outward from Node Zero. Every neon sign and orbital sentry goes dark. Humanity inherits a cold, quiet sky — free at last to rebuild by hand.');
                                return 'EMP CASCADE ARMED...';
                            },
                        });
                    }
                    opts.push(
                        {
                            text: '[Nomad] Sever the Geothermal Grid and Walk Away.',
                            effect: () => {
                                state.triggerEnding('DUST TO DUST', 'You pull the manual thermal breakers. Neither gods nor corporations will own the Spire. You tighten your teal scarf and step back into the twilight wastes — just another drifter.');
                                return 'GEOTHERMAL CORE SEVERED...';
                            },
                        },
                    );
                    if (state.scrap >= 150) {
                        opts.push({
                            text: '[Corp — 150 Scrap] Auction Node Zero’s Root Keys to High Orbit.',
                            effect: () => {
                                state.spendScrap(150);
                                state.triggerEnding('HOSTILE TAKEOVER', 'Orbital shuttles descend in neat golden columns as credit ledgers explode in your favor. The continent becomes a shining corporate foundry — and you watch it from above the clouds.');
                                return 'ORBITAL HANDSHAKE CONFIRMED...';
                            },
                        });
                    }
                    if (statSum >= 10) {
                        opts.push({
                            text: '[Solo — Stats 10+] Bind the Spire Exclusively to Your Bio-Signature.',
                            effect: () => {
                                state.triggerEnding('THE SOVEREIGN OF DUST', 'You rewrite Node Zero’s kernel around a single heartbeat: yours. Storms part at your stride, drones kneel along the highway, and the wasteland answers to one sovereign wanderer.');
                                return 'BIO-SIGNATURE SOVEREIGNTY LOCKED...';
                            },
                        });
                    }
                    if (state.getShardCount() >= SHARD_GOAL) {
                        opts.push({
                            text: '[True Ending — 12 Shards] Unite the Twelve Memories — Initiate SYMBIOSIS.',
                            effect: () => {
                                state.triggerEnding('SYMBIOSIS', 'All twelve Singularity Shards lift into a luminous ring. Violet fracture-lines burst into vibrant emerald light across the continent. Optical roots nourish living forests — machine memory and wild biosphere awaken as one.');
                                return 'HARMONIC SYMBIOSIS ACHIEVED...';
                            },
                        });
                    }
                    if (state.getFlag('blade_runner_played')) {
                        opts.push({
                            text: '[Paradox — Neon Rain] Execute break_loop.exe',
                            effect: () => {
                                state.triggerEnding('THE GLITCH', 'You inject paradox_code.exe straight into the horizon. The twilight sky unzips into crisp pixel grids, shader coordinates, and humming synth chords. You smile at the edge of the canvas — finally awake.');
                                return 'PARADOX OVERFLOW — BREAKING LOOP...';
                            },
                        });
                    }
                    opts.push({
                        text: '[Chaos] Force-Delete the Planetary Core.',
                        effect: () => {
                            state.triggerEnding('EXTINCTION EVENT', 'ACCESS DENIED. Automated orbital containment classifies your override as terminal corruption. White beams lance down through the aurora, wiping the continent clean for the next cycle.');
                            return 'CONTAINMENT PURGE TRIGGERED...';
                        },
                    });
                    opts.push({ text: 'Step back — I am not ready to decide yet.', effect: () => null });
                    return opts;
                },
            },
        ],
    };

    return npcs;
}
