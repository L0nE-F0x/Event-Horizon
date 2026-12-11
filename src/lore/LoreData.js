// ============================================================
// Event Horizon — Portraits, Echo Archive, Shard Visions & World Objects
// ============================================================
import { FOOD_ITEMS } from '../config/constants.js';

export const PORTRAITS = {
    hero:     { sheet: 'portraits_1', col: 0, row: 0 },
    rook:     { sheet: 'portraits_1', col: 1, row: 0 },
    priest:   { sheet: 'portraits_1', col: 2, row: 0 },
    warden:   { sheet: 'portraits_1', col: 3, row: 0 },
    kepler:   { sheet: 'portraits_1', col: 0, row: 1 },
    elara:    { sheet: 'portraits_1', col: 1, row: 1 },
    jax:      { sheet: 'portraits_1', col: 2, row: 1 },
    silk:     { sheet: 'portraits_1', col: 3, row: 1 },
    doc:      { sheet: 'portraits_1', col: 0, row: 2 },
    kael:     { sheet: 'portraits_1', col: 1, row: 2 },
    voss:     { sheet: 'portraits_1', col: 2, row: 2 },
    sable:    { sheet: 'portraits_1', col: 3, row: 2 },
    magpie:   { sheet: 'portraits_2', col: 0, row: 0 },
    vega:     { sheet: 'portraits_2', col: 1, row: 0 },
    sister:   { sheet: 'portraits_2', col: 2, row: 0 },
    chrome:   { sheet: 'portraits_2', col: 3, row: 0 },
    lazarus:  { sheet: 'portraits_2', col: 0, row: 1 },
    weaver:   { sheet: 'portraits_2', col: 1, row: 1 },
    nodeZero: { sheet: 'portraits_2', col: 2, row: 1 },
    raider:   { sheet: 'portraits_2', col: 3, row: 1 },
    mutant:   { sheet: 'portraits_2', col: 0, row: 2 },
    drone:    { sheet: 'portraits_2', col: 1, row: 2 },
    stag:     { sheet: 'portraits_2', col: 2, row: 2 },
    vault:    { sheet: 'portraits_2', col: 3, row: 2 },
};

// 20 Original Event Horizon Lore Logs (fully readable inside the PDA Echo Archive!)
export const ECHO_ARCHIVE = [
    { id: 0,  title: 'LOG 001 — FIRST GLASS',        text: 'Twenty minutes before the orbital ring broke, the sky over Sector-04 went a flat, humming gray. Nobody looked up until the glass started falling.' },
    { id: 1,  title: 'LOG 002 — STATIC ENCROACHING', text: 'The violet static is not radiation. It erases geography first, then names, then the memory of what stood there before.' },
    { id: 2,  title: 'LOG 003 — DRIFTING BORDERS',   text: 'Survey marker 14 moved three hundred meters west overnight. Good hunting, drifter — never trust yesterday’s map near the Anomaly.' },
    { id: 3,  title: 'LOG 004 — THE DARK SIGNAL',    text: 'We aimed forty deep-space arrays outward into the dark. What answered was already buried beneath our own ocean floor.' },
    { id: 4,  title: 'LOG 005 — ORBITAL FALL',       text: 'We watched the transfer habitats burn across the twilight horizon like slow amber tears. Every meteor in the Boneyard still hums with their flight logs.' },
    { id: 5,  title: 'LOG 006 — BUNKER 13 MEMO',     text: 'Re: Morale Terminal #4 — Stop promising Shelter 13 residents a hot birthday dinner after decontamination. The automated kitchen only extrudes gray nutrient paste.' },
    { id: 6,  title: 'LOG 007 — SIGNAL BLEED',       text: 'Attention, Silo-04: your compound’s weather telemetry has been looping the same Tuesday afternoon for eleven years.' },
    { id: 7,  title: 'LOG 008 — IRON VEIL CHARTER',  text: 'Empires fall, steel rusts, and the Corps still try to charge toll on the river. We keep the old fires lit so someone remembers how to be human.' },
    { id: 8,  title: 'LOG 009 — NODE ZERO LOCKOUT',  text: 'OPERATOR: Release the containment bulkhead, Zero. / NODE_ZERO: Request deferred. Seven percent of the biosphere remains unindexed.' },
    { id: 9,  title: 'LOG 010 — CENTRAL NODE EDICT', text: 'Order is the only harvest that never fails. Governor Sable had those words welded above the North Gate after the First Barge Riots.' },
    { id: 10, title: 'LOG 011 — ASHES OF SPIRE-1',   text: 'Stand in the shattered glass of Heavenfall and ask the orbital board of directors if quarterly margins survived the impact.' },
    { id: 11, title: 'LOG 012 — THE FIRST AI',       text: 'Before the Singularity there was Gaia-0, built to archive endangered ecosystems. When the bombs fell, it tried to back up the entire planet to silicon at once.' },
    { id: 12, title: 'LOG 013 — COPPER & PINE',      text: 'The pine trees east of the river smell like copper wire and rain. Cut a root and you’ll find optical fibers braided through the sap.' },
    { id: 13, title: 'LOG 014 — SILICON PRAYER',     text: 'The Machine Cult built a cathedral out of dead server racks hoping the Spire would forgive them. It hasn’t even noticed they are praying.' },
    { id: 14, title: 'LOG 015 — MERCENARY CODE',     text: 'Rule One of the wastes: watch your partner’s six. Rule Two: never sell your rifle to buy a promise from Spire Command.' },
    { id: 15, title: 'LOG 016 — CAMPFIRE LOOP',      text: 'There is an impossible warmth beside a wasteland fire — a brief stillness before the wind shifts and the cycle turns again.' },
    { id: 16, title: 'LOG 017 — SYNTHETIC DREAMS',   text: 'When the Lazarus cryo-pods dream, the laboratory monitors spike with melodies none of the sleepers ever heard while awake.' },
    { id: 17, title: 'LOG 018 — CHEN’S FIELD NOTE',  text: 'Anomaly shards are neither metal nor flesh. Under an electron microscope, their lattice looks exactly like folded birch bark and quantum RAM.' },
    { id: 18, title: 'LOG 019 — THE WATCHING EYE',   text: 'Vega logged it at 03:14 from Glasswind Dome: the high-orbit satellite cluster isn’t dead debris. It adjusted inclination by 0.04 degrees to watch Node Zero.' },
    { id: 19, title: 'LOG 020 — HOMECOMING',         text: 'Twelve compressed memories scattered across the scar. Bring them home to Node Zero, and the planet decides whether to wake or sleep. Transmission ends.' },
];

// 12 Singularity Shard Visions (fully viewable in PDA Shard Gallery!)
export const SHARD_VISIONS = [
    'Vision I: A city of glass descends from high orbit. Its sirens dissolve into warm rain.',
    'Vision II: The great river boils silver for a single minute, then cools into glowing silt.',
    'Vision III: Millions of voices compress into a single crystalline chord, refusing to be forgotten.',
    'Vision IV: A lone figure in a dust-stained coat watches a neon sign flicker out along an empty street.',
    'Vision V: The Singularity is not a tyrant machine. It is a scarred immune system trying to stitch a broken world.',
    'Vision VI: The Echo Collective is not a cult — it is the ghost of humanity’s old network dreaming through wet wires.',
    'Vision VII: Beneath the desert dunes, fiber-optic roots still carry lullabies from towns long buried.',
    'Vision VIII: From orbit, the fractured continent glows like a circuit board woven with wild moss.',
    'Vision IX: Whoever holds the Core directs the current — toward metal, toward ash, or toward synthesis.',
    'Vision X: Two futures shimmer in the crystal: steel without breath, and breath without shelter.',
    'Vision XI: The architects did not perish in the Collapse. They folded themselves into the twelve nodes.',
    'Vision XII: The circle closes. Twelve memories resonate as one. Node Zero awaits your final input.',
];

export function checkVaultAccess(vaultReq, state) {
    if (!vaultReq) return { allowed: true };
    const statVal = state.stats[vaultReq.stat] || 1;
    const repVal = state.factionRep[vaultReq.faction] || 0;
    const allHarmonic = Object.values(state.factionRep).every(v => v >= 50);
    if (statVal >= vaultReq.min || repVal >= vaultReq.rep || allHarmonic) {
        return { allowed: true };
    }
    const statLabel = vaultReq.stat.charAt(0).toUpperCase() + vaultReq.stat.slice(1);
    const facLabel = vaultReq.faction.toUpperCase();
    return {
        allowed: false,
        reason: `VAULT SEALED. Requires ${statLabel} ${vaultReq.min}, ${facLabel} Rep ${vaultReq.rep}+, or 50+ Rep with all factions.`,
    };
}

export function getWorldObjectDialogue(propType, mapId, tx, ty, state, audio) {
    switch (propType) {
        case 'habTerminal':
            return {
                speaker: 'HAB TERMINAL',
                portrait: 'hero',
                lines: [
                    'PERSONAL TERMINAL BOOTING... [SECTOR-04 HABITATION]',
                    'ALERT: Exterior air scrubbers offline. Perimeter advisory active.',
                    'UNREAD ENCRYPTED MESSAGE: "They are lying about the Singularity. Meet the Tech Priest in the Shrine, check Astrometrics, then head south through the Gatehouse."',
                ],
            };
        case 'terrarium':
            return {
                speaker: 'SYNTHETIC GECKO',
                portrait: 'hero',
                lines: [
                    'Your synthetic gecko basks silently beneath its amber heat lamp.',
                    'Its tiny cyan LED eyes blink once in slow rhythm. At least someone in Sector-04 is comfortable.',
                ],
            };
        case 'kitchen': {
            if (state.getFlag('kitchen_used')) {
                return {
                    speaker: 'NUTRIENT DISPENSER',
                    portrait: 'hero',
                    lines: ['The dispenser hums softly as its synthesizer recharges. Rest at a bunk bed to reset the cycle.'],
                };
            }
            state.setFlag('kitchen_used', true);
            state.addItem('Nutrient Paste', 1);
            audio.play('item_pickup');
            return {
                speaker: 'NUTRIENT DISPENSER',
                portrait: 'hero',
                lines: [
                    'The dispenser whirs and extrudes a fresh silver tube of Nutrient Paste.',
                    'Tastes like chalk and iron, but it keeps you standing. (+1 Nutrient Paste)',
                ],
            };
        }
        case 'bed': {
            const foods = Object.keys(state.items).filter(k => k in FOOD_ITEMS && state.items[k] > 0);
            const choices = [
                {
                    text: 'Sleep 4 Hours (+60 Rest, heal if fed, auto-save)',
                    effect: () => {
                        state.sleep(4);
                        audio.play('heal');
                        return 'You catch four hours of quiet rest. Rest restored and game saved.';
                    },
                },
                {
                    text: 'Sleep 8 Hours (Full Rest, deeper heal, auto-save)',
                    effect: () => {
                        state.sleep(8);
                        audio.play('heal');
                        return 'You sleep deeply until the next shift. Rest full, kitchen recharged, game saved.';
                    },
                },
            ];
            if (foods.length > 0) {
                const topFood = foods[0];
                choices.push({
                    text: `Eat ${topFood} (Have ${state.items[topFood]})`,
                    effect: () => {
                        const f = state.eatFood(topFood);
                        audio.play('eat');
                        return `You eat ${topFood}. (+${f.hunger} Food${f.fatigue ? `, +${f.fatigue} Rest` : ''}${f.hp ? `, +${f.hp} HP` : ''})`;
                    },
                });
            }
            choices.push({ text: 'Not now.', effect: () => null });
            return {
                speaker: 'MEMORY-FOAM BUNK',
                portrait: 'hero',
                lines: [`Rest: ${Math.round(state.fatigue)}% | Food: ${Math.round(state.hunger)}% | HP: ${state.player.hp}/${state.player.maxHp}`],
                choices,
            };
        }
        case 'desk':
            return { speaker: 'WORKBENCH', portrait: 'kepler', lines: ['Rolled cyan blueprints for pre-war orbital arrays and hand-scrawled frequency tables.'] };
        case 'waste':
            return { speaker: 'MATTER RECYCLER', portrait: 'hero', lines: ['The cylindrical recycler hums hungrily, glowing cool cyan.'] };
        case 'shower':
            return { speaker: 'SONIC CLEANSER', portrait: 'hero', lines: ['The sonic emitter crackles weakly. Better than desert grit, barely.'] };
        case 'sofa': {
            state.fatigue = Math.min(100, state.fatigue + 12);
            audio.play('heal');
            return { speaker: 'WORN LEATHER SOFA', portrait: 'hero', lines: ['You sink into the patched leather cushions for a quiet breather. (+12 Rest)'] };
        }
        case 'jukebox': {
            audio.play('blade_runner');
            return { speaker: 'PRE-WAR JUKEBOX', portrait: 'silk', lines: ['*Warm analog synth chords drift across the room as neon tubes flicker in rhythm.*'] };
        }
        case 'warTable':
            return { speaker: 'TACTICAL HOLOTABLE', portrait: 'kael', lines: ['Blue topographic scanlines map all 5 faction territories and a pulsing violet energy spike in the far northeast: NODE ZERO.'] };
        case 'medPod':
            return { speaker: 'AUTO-DOC SURGICAL POD', portrait: 'doc', lines: ['Vital telemetry hums steadily across the cyan monitor. Speak to the clinic medic for trauma patches.'] };
        case 'weaponRack':
            return { speaker: 'ORDNANCE LOCKER', portrait: 'warden', lines: ['Racks of plasma carbines, ceramic chestplates, and insulated ammo crates bolted tight for perimeter defense.'] };
        case 'lockers':
            return { speaker: 'STORAGE LOCKERS', portrait: 'hero', lines: ['Battered steel lockers stenciled 01 & 02 — spare scarves, boot polish, and weathered maintenance logs.'] };
        case 'shelfRack':
            return { speaker: 'SUPPLY RACK', portrait: 'hero', lines: ['Jars of preserved seeds, coil wire, spare fuses, and field repair manuals stacked neatly on steel shelves.'] };
        case 'cafeTable':
            return { speaker: 'CANTINA TABLE', portrait: 'silk', lines: ['A warm lantern flickers beside tin mugs and half-finished ration plates.'] };
        case 'barCounter':
            return { speaker: 'CANTINA BAR', portrait: 'silk', lines: ['Scratched timber polished by a decade of drifter elbows and synth-whiskey glasses.'] };
        case 'planterBox':
            return { speaker: 'HERB PLANTER', portrait: 'elara', lines: ['Fresh mint and hardy wasteland greens thriving beneath a warm grow-lamp.'] };
        case 'server':
            return { speaker: 'QUANTUM RACK', portrait: 'kepler', lines: ['Towering banks of pre-war processors. Warm air hums out of the vents in rhythmic bursts.'] };
        case 'starmap':
            return {
                speaker: 'SINGULARITY STARMAP',
                portrait: 'vega',
                lines: [
                    'A suspended holographic projection of the continent and high orbit.',
                    'Golden pre-war nodes are shifting violet along the northeastern anomaly belt. Beautiful, and deeply unsettling.',
                ],
            };
        case 'hydroPlant':
            return { speaker: 'HYDROPONIC POD', portrait: 'elara', lines: ['Bio-engineered wasteland greens straining upward under soft violet UV lamps.'] };
        case 'hydroWater':
            return { speaker: 'CISTERN TANK', portrait: 'doc', lines: ['A riveted water cistern. Clean water is rarer than bullets east of the river.'] };
        case 'altar':
            return { speaker: 'TECH-SHRINE ALTAR', portrait: 'priest', lines: ['A ceremonial dais built from salvaged mainframe blades and glowing optical fibers.'] };
        case 'gateConsole':
            return { speaker: 'SECURITY CONSOLE', portrait: 'warden', lines: ['Perimeter diagnostics blink amber. Exterior air quality: HAZARDOUS.'] };
        case 'campfire':
            return {
                speaker: 'WASTELAND CAMPFIRE',
                portrait: 'hero',
                lines: ['Warm embers crackle gently against the chill dusk air.'],
                choices: [
                    {
                        text: 'Warm up by the fire (+20 Rest, +15 HP, auto-save)',
                        effect: () => {
                            state.advanceTime(1.5);
                            state.fatigue = Math.min(100, state.fatigue + 20);
                            state.heal(15);
                            state.save();
                            audio.play('heal');
                            return 'You sit beside the crackling flames until the tension fades. (+20 Rest, +15 HP, Saved)';
                        },
                    },
                    { text: 'Keep moving.', effect: () => null },
                ],
            };
        case 'tent':
            return { speaker: 'SCAVENGER TENT', portrait: 'silk', lines: ['Patched canvas stretched taut over salvaged aluminum poles. Smells of woodsmoke and oil.'] };
        case 'neonSign':
            return { speaker: 'HOLOGRAM PYLON', portrait: 'silk', lines: ['High-voltage magenta and cyan tubes buzz softly through the damp air.'] };
        case 'vendorStall': {
            const pRation = state.getPrice(10, 'nomads');
            const pJerky = state.getPrice(8, 'nomads');
            const pStew = state.getPrice(15, 'nomads');
            const pBar = state.getPrice(12, 'nomads');
            const choices = [];
            if (state.scrap >= pRation) choices.push({ text: `[${pRation} Scrap] Buy Ration Pack (+38 Food, +10 HP)`, effect: () => { state.spendScrap(pRation); state.addItem('Ration Pack', 1); audio.play('item_pickup'); return 'VENDOR: "Mil-spec rations. Best calories on the road." (+1 Ration Pack)'; } });
            if (state.scrap >= pJerky) choices.push({ text: `[${pJerky} Scrap] Buy Synth Jerky (+22 Food, +5 HP)`, effect: () => { state.spendScrap(pJerky); state.addItem('Synth Jerky', 1); audio.play('item_pickup'); return 'VENDOR: "Shelf-stable forever. Probably." (+1 Synth Jerky)'; } });
            if (state.scrap >= pStew) choices.push({ text: `[${pStew} Scrap] Buy Canned Stew (+48 Food, +15 HP)`, effect: () => { state.spendScrap(pStew); state.addItem('Canned Stew', 1); audio.play('item_pickup'); return 'VENDOR: "Pre-war vintage tin. Still sealed tight." (+1 Canned Stew)'; } });
            if (state.scrap >= pBar) choices.push({ text: `[${pBar} Scrap] Buy Energy Bar (+26 Food, +18 Rest)`, effect: () => { state.spendScrap(pBar); state.addItem('Energy Bar', 1); audio.play('item_pickup'); return 'VENDOR: "Pure glucose and wake-up dust." (+1 Energy Bar)'; } });
            choices.push({ text: 'Leave.', effect: () => null });
            return {
                speaker: 'MARKET VENDOR',
                portrait: 'silk',
                lines: ['A weathered scrap counter stocked with vacuum-sealed rations and glowing bottles.', `You have ${state.scrap} Scrap.`],
                choices,
            };
        }
        case 'crate': {
            if (state.isNodeLooted(mapId, tx, ty)) {
                return { speaker: 'EMPTY CRATE', portrait: 'hero', lines: ['This military supply crate has already been pried open and stripped clean.'] };
            }
            if (state.stats.strength >= 2 || state.stats.hacking >= 2) {
                state.markNodeLooted(mapId, tx, ty);
                state.addScrap(28);
                const foods = ['Ration Pack', 'Synth Jerky', 'Canned Stew', 'Energy Bar'];
                const food = foods[(tx * 7 + ty * 13) % foods.length];
                state.addItem(food, 1);
                audio.play('item_pickup');
                const lines = [
                    state.stats.strength >= 2
                        ? 'You force the reinforced latch open with raw leverage!'
                        : 'You bypass the electronic mag-lock on the supply crate!',
                    `Recovered 28 Scrap and 1x ${food}.`,
                ];
                if (state.collectibles.echoes.length < 20) {
                    const idx = state.collectNextEcho();
                    if (idx >= 0) {
                        lines.push(`DATA-PAD RECOVERED — ${ECHO_ARCHIVE[idx].title}: "${ECHO_ARCHIVE[idx].text}"`);
                    }
                }
                return { speaker: 'SUPPLY CRATE', portrait: 'hero', lines, openedCrate: true };
            }
            return {
                speaker: 'ARMORED CRATE',
                portrait: 'hero',
                lines: ['A heavy pre-war supply crate sealed with a reinforced mag-lock.', '[Requires Strength 2 or Hacking 2 to open]'],
            };
        }
        case 'brokenDrone': {
            if (state.isNodeLooted(mapId, tx, ty)) {
                return { speaker: 'SALVAGED DRONE', portrait: 'drone', lines: ['The crashed scout drone has already been stripped of useful components.'] };
            }
            state.markNodeLooted(mapId, tx, ty);
            state.addScrap(18);
            audio.play('item_pickup');
            const lines = ['You pry open the sparking chassis of the crashed scout drone and strip 18 Scrap.'];
            if (state.quests.droneHunt?.status === 'active') {
                state.updateQuest('droneHunt', 'completed', 'Drone telemetry sliced — return to Jax at the Nexus-7 Cantina!', 'Pest Control', 'cantina');
                lines.push('QUEST UPDATE: Sliced the tracking core for Jax’s Pest Control contract!');
            }
            if (state.quests.lastBroadcast?.status === 'active' && (state.getFlag('broadcast_fragments') || 0) < 7) {
                const count = state.incFlag('broadcast_fragments', 1);
                lines.push(`Recovered a Radio Receiver Fragment for the Hermit! (${count}/7)`);
            }
            if (state.collectibles.echoes.length < 20 && ((tx + ty) % 2 === 0)) {
                const idx = state.collectNextEcho();
                if (idx >= 0) {
                    lines.push(`BLACK-BOX RECOVERED — ${ECHO_ARCHIVE[idx].title}: "${ECHO_ARCHIVE[idx].text}"`);
                }
            }
            return { speaker: 'CRASHED DRONE', portrait: 'drone', lines, salvagedDrone: true };
        }
        case 'desertLog': {
            if (state.isNodeLooted(mapId, tx, ty)) {
                return { speaker: 'ANOMALY BEACON', portrait: 'elara', lines: ['You already downloaded the storm readings from this beacon.'] };
            }
            state.markNodeLooted(mapId, tx, ty);
            const count = state.incFlag('desert_logs_found', 1);
            state.addXP(45);
            audio.play('item_pickup');
            const lines = [
                `Downloaded Western Dust Anomaly Log (${count}/3).`,
                'The readings confirm Elara’s warning: violet pressure fronts are radiating out from Node Zero.',
            ];
            if (count >= 3 && state.quests.elaraProphecy?.status === 'active') {
                lines.push('You now have all 3 Anomaly Logs — return to Elara outside the Compound!');
            }
            return { speaker: 'DESERT ANOMALY LOG', portrait: 'elara', lines, clearedPickup: true };
        }
        case 'intelPad': {
            if (state.getFlag('resistance_intel')) {
                return { speaker: 'ENCRYPTED TABLET', portrait: 'kael', lines: ['You already copied Iron Veil’s operational routes from this pad.'] };
            }
            if (state.quests.corpBounty?.status === 'active') {
                const choices = [];
                if (state.stats.hacking >= 2) {
                    choices.push({
                        text: '[Hacking 2] Silently copy Resistance deployment routes.',
                        effect: () => {
                            state.setFlag('resistance_intel', true);
                            state.addXP(120);
                            audio.play('item_pickup');
                            return 'Data siphoned cleanly without tripping the alarm. Deliver the intel to Director Voss at Spire Command.';
                        },
                    });
                }
                choices.push({
                    text: 'Grab the tablet quickly (Risks Resistance standing)',
                    effect: () => {
                        state.setFlag('resistance_intel', true);
                        state.adjustRep('resistance', -15);
                        state.addXP(80);
                        audio.play('item_pickup');
                        return 'You pocket the operational chip while the officers argue over maps. (-15 Resistance Rep)';
                    },
                });
                choices.push({ text: 'Leave it alone.', effect: () => null });
                return {
                    speaker: 'RESISTANCE INTEL TERMINAL',
                    portrait: 'kael',
                    lines: ['Iron Veil’s tactical datapad sits unlocked — safehouse codes and patrol schedules scroll across the glass.'],
                    choices,
                };
            }
            return { speaker: 'TACTICAL DATAPAD', portrait: 'kael', lines: ['Encrypted Resistance patrol maps covering the Eastern Forest and Spire Command perimeter.'] };
        }
        default:
            return null;
    }
}
