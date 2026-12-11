// ============================================================
// Event Horizon — Biome-Aware Random Encounters (15) & World Events (5)
// Dedicated pixel-art enemy/creature sprites + safe-zone protection!
// ============================================================

export function getBiomeEncounterPool(biome) {
    // Every biome spawns thematic enemies & encounters (no swamp leeches in desert!)
    const sharedFriendly = ['merchant', 'lost_nomad', 'wounded_traveler', 'cult_missionary', 'rust_pilgrim'];
    const sharedHostile = ['drone_swarm', 'raider_scout', 'corp_patrol', 'corp_drone', 'bounty_hunter'];

    if (biome === 'swamp') return [...sharedFriendly, 'swamp_leech', 'toxic_sinkhole', 'feral_mutant', 'drone_swarm'];
    if (biome === 'anomaly') return ['anomaly_wisp', 'drone_swarm', 'corp_drone', 'bounty_hunter', 'rust_pilgrim', 'toxic_sinkhole'];
    if (biome === 'desert') return [...sharedFriendly, 'raider_scout', 'bounty_hunter', 'feral_mutant', 'corp_patrol'];
    if (biome === 'forest') return [...sharedFriendly, ...sharedHostile, 'feral_mutant', 'glow_stag'];
    return [...sharedFriendly, ...sharedHostile, 'glow_stag'];
}

export function createEncounterEntity(kind, x, y, state, audio, helpers) {
    const id = `enc_${kind}_${Date.now()}_${Math.floor(Math.random() * 999)}`;
    const finishEnc = () => helpers.removeEntityById(id);

    switch (kind) {
        case 'merchant':
            return {
                id, name: 'WASTELAND MERCHANT', x, y, spriteSheet: 'sprite_ragged', portrait: 'silk',
                isEncounter: true, isWanderer: true,
                text: () => ['I move with the wind. Got rare rations and med-stims if you’ve got Scrap.', `Scrap: ${state.scrap}`],
                choices: () => {
                    const opts = [];
                    if (state.stats.charisma >= 2 && !state.getFlag(`barter_${id}`)) {
                        opts.push({ text: '[Charisma 2] Haggle for spare salvage (+40 Scrap)', effect: () => { state.setFlag(`barter_${id}`, true); state.addScrap(40); return 'MERCHANT: "Sharp tongue! Fine, take my spare coils." (+40 Scrap)'; } });
                    }
                    if (state.scrap >= 18) opts.push({ text: '[18 Scrap] Buy Stim Pack', effect: () => { state.spendScrap(18); state.addItem('Stim Pack', 1); audio.play('item_pickup'); return 'MERCHANT: "Use it with [Q] in a tight spot."'; } });
                    if (state.scrap >= 8) opts.push({ text: '[8 Scrap] Buy Grilled Rat', effect: () => { state.spendScrap(8); state.addItem('Grilled Rat', 1); audio.play('item_pickup'); return 'MERCHANT: "Fresh off the fire."'; } });
                    if (state.scrap >= 16) opts.push({ text: '[16 Scrap] Buy Fresh Fruit', effect: () => { state.spendScrap(16); state.addItem('Fresh Fruit', 1); audio.play('item_pickup'); return 'MERCHANT: "Genuine greenhouse apple!"'; } });
                    opts.push({ text: 'Safe travels.', effect: () => null });
                    return opts;
                },
            };
        case 'lost_nomad':
            return {
                id, name: 'LOST NOMAD', x, y, spriteSheet: 'sprite_ragged', portrait: 'elara',
                isEncounter: true, isWanderer: true,
                text: () => {
                    if (!state.getFlag(`nomad_${id}`)) {
                        state.setFlag(`nomad_${id}`, true);
                        state.addXP(25);
                    }
                    return ['The violet lightning up northeast gets brighter every night.', 'Watch your footing out here, drifter — and keep your campfire lit. (+25 XP)'];
                },
            };
        case 'wounded_traveler':
            return {
                id, name: 'WOUNDED TRAVELER', x, y, spriteSheet: 'sprite_ragged', portrait: 'silk',
                isEncounter: true,
                text: () => ['*cough*... corrupted drone clipped my leg... spare a hand?'],
                choices: () => {
                    const opts = [];
                    if (state.stats.survival >= 1) opts.push({ text: '[Survival 1] Patch their wound with a field dressing.', effect: () => { state.addXP(65); state.addScrap(20); state.adjustRep('nomads', 15); finishEnc(); audio.play('heal'); return 'TRAVELER: "You saved my life... take these 20 Scrap coils, friend."'; } });
                    if (state.scrap >= 10) opts.push({ text: '[10 Scrap] Share med supplies.', effect: () => { state.spendScrap(10); state.addXP(45); state.adjustRep('nomads', 18); finishEnc(); return 'TRAVELER: "May the road reward your kindness."'; } });
                    opts.push({ text: 'I can’t spare anything.', effect: () => { state.adjustRep('nomads', -5); finishEnc(); return 'TRAVELER: "...then at least remember me."'; } });
                    return opts;
                },
            };
        case 'cult_missionary':
            return {
                id, name: 'CULT MISSIONARY', x, y, spriteSheet: 'sprite_robed', portrait: 'priest',
                isEncounter: true, isWanderer: true,
                text: () => ['The Singularity nears, wanderer! Will flesh cling to dust, or rise as pure code?'],
                choices: () => {
                    const opts = [
                        { text: 'Listen respectfully to their hymn (+15 Cult, +25 XP)', effect: () => { state.adjustRep('cult', 15); state.adjustAlignment(3); state.addXP(25); finishEnc(); return 'MISSIONARY: "The Holy Network notes your patience, initiate."'; } },
                    ];
                    if (state.stats.charisma >= 1) opts.push({ text: '[Charisma 1] "Your god is a fractured server farm." (+10 Resistance, -10 Cult)', effect: () => { state.adjustRep('cult', -10); state.adjustRep('resistance', 10); state.adjustAlignment(-3); state.addXP(35); finishEnc(); return 'MISSIONARY: "HERETIC! The Spire will remember your hubris!"'; } });
                    opts.push({ text: 'Walk on.', effect: () => null });
                    return opts;
                },
            };
        case 'rust_pilgrim':
            return {
                id, name: 'RUST PILGRIM', x, y, spriteSheet: 'sprite_robed', portrait: 'sister',
                isEncounter: true, isWanderer: true,
                text: () => ['*A cloaked traveler rings a small brass bell along the road.*', '"Every silent machine deserves a witness."'],
                choices: () => {
                    const opts = [
                        {
                            text: 'Ask what wonders they have witnessed (+30 XP)',
                            effect: () => {
                                state.addXP(30);
                                finishEnc();
                                const tales = [
                                    'PILGRIM: "A flooded chapel in the southern bog where the wet stone still hums in four-part harmony."',
                                    'PILGRIM: "An automated factory that builds one small tin bird every winter and leaves it on the doorstep."',
                                    'PILGRIM: "A silver stag in the quiet pinewoods whose antlers glow like summer moss."',
                                ];
                                return tales[Math.floor(Math.random() * tales.length)];
                            },
                        },
                    ];
                    if (state.scrap >= 5) opts.push({ text: '[5 Scrap] Donate to the pilgrimage (+10 Nomads, +10 Cult)', effect: () => { state.spendScrap(5); state.adjustRep('nomads', 10); state.adjustRep('cult', 10); state.adjustAlignment(2); finishEnc(); return 'PILGRIM: "The silent machines thank you." *The small bell rings strangely clear.*'; } });
                    opts.push({ text: 'Walk on.', effect: () => null });
                    return opts;
                },
            };
        case 'anomaly_wisp':
            return {
                id, name: 'ANOMALY WISP', x, y, enemyType: 'wisp', portrait: 'weaver',
                isEncounter: true, isHostile: false,
                text: () => ['*A cluster of obsidian shards orbits a humming cyan core right in front of you.*'],
                choices: () => {
                    const opts = [];
                    if (state.stats.survival >= 2 || state.stats.hacking >= 2) {
                        opts.push({ text: '[Survival 2 / Hacking 2] Attune safely to its frequency.', effect: () => { state.addXP(85); state.adjustRep('echo', 15); finishEnc(); audio.play('shard_collect'); return 'Coordinate patterns bloom behind your eyes before the wisp fades into light. (+85 XP, +15 Echo)'; } });
                    }
                    opts.push({
                        text: 'Reach out and touch the core.',
                        effect: () => {
                            finishEnc();
                            if (Math.random() > 0.35) { state.addXP(55); state.addScrap(32); audio.play('item_pickup'); return 'The wisp crystallizes into salvageable hyper-alloy! (+55 XP, +32 Scrap)'; }
                            state.takeDamage(14);
                            return 'Static arcs across your palm! (-14 HP)';
                        },
                    });
                    opts.push({ text: 'Leave it drifting.', effect: () => null });
                    return opts;
                },
            };
        case 'toxic_sinkhole':
            return {
                id, name: 'TOXIC SINKHOLE', x, y, wildlifeType: 'sinkhole', portrait: 'mutant',
                isEncounter: true, isHostile: false,
                text: () => ['*The crust fractures underfoot — glowing emerald-green vapors hiss from a bubbling pit!*'],
                choices: () => {
                    const opts = [];
                    if (state.hasItem('Anomaly Filter')) opts.push({ text: '[Anomaly Filter] Breathe cleanly & scoop crystallized salvage (+30 Scrap)', effect: () => { state.addXP(50); state.addScrap(30); finishEnc(); audio.play('item_pickup'); return 'Your Anomaly Filter neutralizes the fumes as you harvest rare alloy. (+30 Scrap)'; } });
                    if (state.stats.survival >= 2) opts.push({ text: '[Survival 2] Step cleanly around the fractured crust (+65 XP)', effect: () => { state.addXP(65); finishEnc(); return 'You read the unstable rim and skirt clear without a scratch.'; } });
                    opts.push({
                        text: 'Leap clear!',
                        effect: () => {
                            finishEnc();
                            if (Math.random() > 0.45) { state.addXP(25); return 'You vault clear just as the sinkhole collapses!'; }
                            state.takeDamage(16);
                            return 'Toxic vapor sears your lungs as you scramble out! (-16 HP)';
                        },
                    });
                    return opts;
                },
            };
        case 'glow_stag':
            return {
                id, name: 'GLOW STAG', x, y, enemyType: 'stag', portrait: 'stag',
                isEncounter: true, isWanderer: true,
                text: () => ['*An impossible creature stands silent among the pines — a silver stag crowned with bioluminescent emerald antlers.*', '*It watches you without a trace of fear.*'],
                choices: () => {
                    const opts = [];
                    if (state.stats.survival >= 2) {
                        opts.push({
                            text: '[Survival 2] Extend an open palm slowly.',
                            effect: () => {
                                state.addXP(120);
                                state.fatigue = Math.min(100, state.fatigue + 25);
                                state.heal(25);
                                state.unlockAchievement('glow_stag', 'The Old Forest Remembers', 'Touch the bioluminescent Glow Stag.');
                                finishEnc();
                                audio.play('shard_collect');
                                return 'Warmth older than the Collapse floods through your palm — then the stag melts silently between the pines. (+120 XP, +25 Rest, +25 HP)';
                            },
                        });
                    }
                    opts.push({ text: 'Stand still and watch it.', effect: () => { state.addXP(35); finishEnc(); return 'For a breathless moment, the wasteland feels wondrously alive. (+35 XP)'; } });
                    opts.push({ text: 'Let it go.', effect: () => { finishEnc(); return 'It bounds away in three silent leaps.'; } });
                    return opts;
                },
            };

        // --- HOSTILE ENCOUNTERS (Real-time combat + press E for RPG diplomacy/checks!) ---
        case 'drone_swarm':
            return {
                id, name: 'DRONE SWARM', x, y, enemyType: 'drone', portrait: 'drone',
                isEncounter: true, isHostile: true, maxHp: 48, hp: 48, attackDamage: 10, speed: 2.4, range: 5.2,
                onDefeat: () => {
                    state.addXP(35); state.addScrap(22);
                    if (state.quests.lastBroadcast?.status === 'active' && (state.getFlag('broadcast_fragments') || 0) < 7) {
                        const c = state.incFlag('broadcast_fragments', 1);
                        helpers.toast('RADIO FRAGMENT', `Recovered ${c}/7 for The Hermit`, '#2ef2d6');
                    }
                },
                text: () => ['*BZZZZT — UNAUTHORIZED DRIFTER DETECTED*'],
                choices: () => {
                    const opts = [];
                    if (state.activeCompanion === 'rook') opts.push({ text: '[ROOK] Drop it with a plasma burst!', effect: () => { helpers.defeatNPCById(id); return 'ROOK: *BLAM!* "Scrap metal. Let’s keep moving."'; } });
                    if (state.stats.hacking >= 2) opts.push({ text: '[Hacking 2] Short-circuit its flight gyro.', effect: () => { helpers.defeatNPCById(id); return 'The drone sparks and drops lifeless into the dirt.'; } });
                    opts.push({ text: 'Fight in real-time! (Close)', effect: () => null });
                    return opts;
                },
            };
        case 'raider_scout':
            return {
                id, name: 'RAIDER SCOUT', x, y, enemyType: 'raider', portrait: 'raider',
                isEncounter: true, isHostile: true, maxHp: 58, hp: 58, attackDamage: 12, speed: 2.3, range: 5.5,
                onDefeat: () => { state.addXP(45); state.addScrap(32); },
                text: () => ['"Hold it! Drop your Scrap or I’ll take it off your boots!"'],
                choices: () => {
                    const opts = [];
                    if (state.stats.charisma >= 2) opts.push({ text: '[Charisma 2] Talk him down before blood spills.', effect: () => { state.addXP(55); finishEnc(); return 'RAIDER: "...Yeah, you don’t look like easy prey. Forget I asked."'; } });
                    if (state.scrap >= 15) opts.push({ text: '[15 Scrap] Toss him toll scrap and move on.', effect: () => { state.spendScrap(15); finishEnc(); return 'RAIDER: "Smart choice."'; } });
                    opts.push({ text: 'Draw your sidearm! (Real-time fight)', effect: () => null });
                    return opts;
                },
            };
        case 'corp_patrol':
            return {
                id, name: 'CORP PATROL', x, y, spriteSheet: 'sprite_corporate', portrait: 'voss',
                isEncounter: true, isHostile: state.factionRep.corp < 25, maxHp: 64, hp: 64, attackDamage: 13, speed: 2.1, range: 5.8,
                onDefeat: () => { state.addXP(50); state.addScrap(35); state.adjustRep('corp', -8); },
                text: () => ['"HALT. Corporate transit sector. Present credentials immediately."'],
                choices: () => {
                    const opts = [];
                    if (state.hasItem('Rust Haven Pass')) opts.push({ text: '[Rust Haven Pass] Flash your Southern Trade Pass.', effect: () => { state.addXP(30); finishEnc(); return 'CORP PATROL: "Credentials green. Proceed."'; } });
                    if (state.stats.hacking >= 2) opts.push({ text: '[Hacking 2] Spoof transit clearance code.', effect: () => { state.addXP(55); state.adjustRep('resistance', 5); finishEnc(); return 'CORP PATROL: "...Clearance verified. Move along."'; } });
                    if (state.scrap >= 15) opts.push({ text: '[15 Scrap] Pay unofficial transit fee (+8 Corp)', effect: () => { state.spendScrap(15); state.adjustRep('corp', 8); finishEnc(); return 'CORP PATROL: "Fee logged. Carry on."'; } });
                    opts.push({ text: 'Refuse and fight!', effect: () => null });
                    return opts;
                },
            };
        case 'feral_mutant':
            return {
                id, name: 'FERAL MUTANT', x, y, enemyType: 'mutant', portrait: 'mutant',
                isEncounter: true, isHostile: !state.getFlag('warlord_alliance'), maxHp: 72, hp: 72, attackDamage: 15, speed: 2.7, range: 1.35, meleeOnly: true,
                onDefeat: () => { state.addXP(50); state.addScrap(22); },
                text: () => state.getFlag('warlord_alliance')
                    ? ['*The mutant sniffs Dustveil’s ash on your coat and backs away with a low grunt.*']
                    : ['*GRRAAAAGH! Claws slash through the dusty air!*'],
            };
        case 'corp_drone':
            return {
                id, name: 'CORP DRONE PATROL', x, y, enemyType: 'drone', portrait: 'drone',
                isEncounter: true, isHostile: true, maxHp: 62, hp: 62, attackDamage: 13, speed: 2.5, range: 6.0,
                onDefeat: () => {
                    state.addXP(55); state.addScrap(34);
                    if (state.quests.lastBroadcast?.status === 'active' && (state.getFlag('broadcast_fragments') || 0) < 7) {
                        state.incFlag('broadcast_fragments', 1);
                    }
                },
                text: () => ['*SCANNING... DEPLOYING COUNTERMEASURES*'],
                choices: () => {
                    const opts = [];
                    if (state.stats.hacking >= 2) opts.push({ text: '[Hacking 2] Override Friend-or-Foe tag.', effect: () => { helpers.defeatNPCById(id); state.adjustRep('resistance', 5); return 'DRONE: *ALLY CONFIRMED — ENTERING STANDBY.* You salvage 34 Scrap.'; } });
                    if (state.hasItem('EMP Grenade')) opts.push({ text: '[EMP Grenade] Detonate EMP pulse.', effect: () => { state.removeItem('EMP Grenade'); helpers.defeatNPCById(id); audio.play('emp'); return 'The EMP fries every circuit in the patrol drone!'; } });
                    opts.push({ text: 'Fight in real-time!', effect: () => null });
                    return opts;
                },
            };
        case 'swamp_leech':
            return {
                id, name: 'SWAMP LEECH NEST', x, y, enemyType: 'leech', portrait: 'mutant',
                isEncounter: true, isHostile: true, maxHp: 56, hp: 56, attackDamage: 13, speed: 2.2, range: 1.5, meleeOnly: true,
                onDefeat: () => { state.addXP(45); state.addScrap(18); },
                text: () => ['*Bioelectric swamp leeches surge up from the murky bog!*'],
            };
        case 'bounty_hunter':
        default:
            return {
                id, name: 'BOUNTY HUNTER', x, y, enemyType: 'raider', portrait: 'raider',
                isEncounter: true, isHostile: true, maxHp: 78, hp: 78, attackDamage: 15, speed: 2.5, range: 6.2,
                onDefeat: () => { state.addXP(75); state.addScrap(48); },
                text: () => ['"Hold still. There’s Scrap on a silhouette matching your visor."'],
                choices: () => {
                    const opts = [];
                    if (state.stats.charisma >= 3) opts.push({ text: '[Charisma 3] "Check the bounty chip again. Wrong face."', effect: () => { state.addXP(80); finishEnc(); return 'BOUNTY HUNTER: "...Huh. Glitched ledger. Walk away."'; } });
                    if (state.stats.hacking >= 2) opts.push({ text: '[Hacking 2] Inject a silent wipe into his bounty datapad.', effect: () => { state.addXP(75); finishEnc(); return 'BOUNTY HUNTER: "Contract signal dropped. Lucky day for you."'; } });
                    if (state.scrap >= 30) opts.push({ text: '[30 Scrap] Outbid his contract.', effect: () => { state.spendScrap(30); finishEnc(); return 'BOUNTY HUNTER: "Free market at work. Never saw you."'; } });
                    opts.push({ text: 'Settle it with plasma! (Fight)', effect: () => null });
                    return opts;
                },
            };
    }
}
