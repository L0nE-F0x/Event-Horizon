// ============================================================
// Event Horizon — ElevenLabs audio brief
// Every sound effect, ambience bed and music track the game plays, with the prompt it is
// generated from. tools/generate_audio.mjs turns this list into assets/audio/.
// Prompts never name artists, films or games (the Music API refuses them, and the game's
// sound should be its own).
// ============================================================

const STYLE = 'post-apocalyptic cyberpunk';

/**
 * One-shot sound effects, keyed by the name AudioEngine.play() uses.
 * sec: length asked for (0.5-30). maxSec: hard trim after leading silence is removed.
 * gain: mix trim relative to the rest of the category. bus: 'sfx' or 'ui'.
 */
export const SFX = {
    shoot:           { sec: 0.6, maxSec: 0.45, gain: 0.8, text: 'Compact sci-fi plasma pistol shot: a sharp electric zap with a snappy bright transient and a short hissing tail, punchy, dry, no echo' },
    slash:           { sec: 0.6, maxSec: 0.5,  gain: 0.9, text: 'Energy blade swing: a fast whooshing hum of a glowing plasma sword slicing through the air, crisp and short' },
    dash:            { sec: 0.6, maxSec: 0.5,  gain: 0.8, text: 'Cybernetic dash: a quick airy whoosh with a subtle electric servo whine, a fast burst of movement' },
    hit:             { sec: 0.5, maxSec: 0.4,  gain: 0.8, text: 'Plasma bolt impact on metal armor: a crunchy sparking hit with a short metallic clank' },
    kill:            { sec: 1.2, maxSec: 1.2,  gain: 1.0, text: 'Small hostile robot drone destroyed: an electric sparking crunch, a short mechanical breakup and a dull thud' },
    emp:             { sec: 2.0, gain: 1.0, text: 'EMP grenade detonation: a deep electric whomp with crackling electrical discharge fading into a falling power-down whine' },
    explosion:       { sec: 2.0, gain: 1.1, text: 'Frag grenade explosion outdoors: a punchy close explosion with scattering debris, heavy low end, short tail' },
    damage:          { sec: 0.5, maxSec: 0.45, gain: 0.9, text: 'Player takes a hit: a short dull body impact thud with a brief rattle of armor plates, no voice' },
    door:            { sec: 1.5, gain: 0.8, text: 'Heavy sci-fi bunker door sliding open with a pneumatic hiss and a metallic clunk at the end' },
    item_pickup:     { sec: 0.5, maxSec: 0.5,  gain: 0.7, text: 'Picking up scrap metal parts: a quick bright metallic jingle, satisfying and short, video game pickup' },
    shard_collect:   { sec: 2.5, gain: 0.9, text: 'Mysterious glowing crystal shard collected: a shimmering ethereal chime swell with a soft glassy resonance, magical sci-fi' },
    level_up:        { sec: 2.0, gain: 0.9, text: 'Level up: a rising bright synth arpeggio ending on a triumphant shimmering chord, retro-futuristic video game sound' },
    achievement:     { sec: 1.5, gain: 0.8, text: 'Achievement unlocked: a short warm synth chime with a gentle sparkle, positive and rewarding' },
    heal:            { sec: 1.2, gain: 0.8, text: 'Medical stim injection: a quick pneumatic syringe hiss followed by a soft rising healing hum' },
    eat:             { sec: 1.2, gain: 0.8, text: 'Eating from a ration pack: a crinkly foil wrapper and two quick chewing bites' },
    meteor:          { sec: 4.0, gain: 1.0, text: 'Meteor streaking across the sky: a long rising rumble and roar ending in a distant heavy impact boom' },
    secret_wall:     { sec: 2.5, gain: 0.9, text: 'Hidden stone wall grinding open: heavy rock scraping and rumbling with dust and pebbles falling' },
    vault_reject:    { sec: 0.8, gain: 0.7, text: 'Security terminal access denied: a harsh two-tone electronic error buzz' },
    town_enter:      { sec: 2.0, gain: 0.7, text: 'Arriving at a safe settlement: a warm soft synth bell swell, welcoming and calm' },
    encounter_alert: { sec: 1.5, gain: 0.9, text: 'Danger alert sting: a tense low synth stab with a metallic hit, ominous and short' },
    save:            { sec: 1.0, gain: 0.7, text: 'Data saved confirmation: a short clean digital chime with a soft electronic shimmer' },
    blade_runner:    { sec: 8.0, gain: 0.8, text: 'Distant rain on neon-lit city streets at night with a slow melancholic analog synthesizer swell, cinematic and moody' },
    ui_hover:        { sec: 0.5, maxSec: 0.12, gain: 0.5, bus: 'ui', text: 'Soft subtle user interface hover tick, a tiny clean electronic blip, very short and quiet' },
    ui_click:        { sec: 0.5, maxSec: 0.2,  gain: 0.8, bus: 'ui', text: 'Crisp sci-fi user interface button click, a short clean digital tap' },
    type_tick:       { sec: 0.5, maxSec: 0.07, gain: 0.45, bus: 'ui', text: 'A single soft retro computer terminal keystroke tick, very short and dry' },
};

/** Footsteps: two takes per surface, picked alternately and pitch-jittered in play. */
const STEP_SURFACES = {
    grass:   'soft grass and dry leaves',
    dirt:    'dry dirt and fine gravel',
    sand:    'loose desert sand',
    swamp:   'shallow muddy swamp water, a wet squelch',
    metal:   'a hollow metal grating floor',
    anomaly: 'brittle crystalline ground with a faint glassy ring',
};
export const STEPS = Object.fromEntries(Object.entries(STEP_SURFACES).map(([surface, desc]) => [surface, {
    takes: 2,
    sec: 0.5,
    maxSec: 0.32,
    text: `One single boot footstep on ${desc}, close-up, dry, only one step`,
}]));

/** Seamless ambience beds (generated with loop: true). Weather beds layer over the zone bed. */
export const AMBIENCE = {
    wild:       { sec: 20, text: 'Open wasteland grassland ambience: gentle wind through tall dry grass, a few distant birds, sparse and calm, no music' },
    forest:     { sec: 20, text: 'Quiet pine forest ambience: soft wind moving through the trees, rustling needles, an occasional distant bird call, no music' },
    desert:     { sec: 20, text: 'Desert ambience: dry hot wind with fine sand hissing across dunes and rusted metal wreckage, empty and desolate, no music' },
    swamp:      { sec: 20, text: 'Swamp ambience at dusk: croaking frogs, buzzing insects, slow water drips and bubbling mud, no music' },
    settlement: { sec: 20, text: 'Post-apocalyptic survivor town ambience: distant muffled chatter, a humming generator, clanking tools, faint buzzing neon signs, no music' },
    interior:   { sec: 20, text: 'Inside a sealed underground bunker: a steady ventilation hum, soft electrical buzz, an occasional distant pipe creak, no music' },
    anomaly:    { sec: 20, text: 'Eerie reality-warping anomaly zone: a deep resonant drone, crystalline shimmering, slow unsettling pulses, otherworldly, no music' },
    rain:       { sec: 20, text: 'Steady rain falling outdoors on rocks and scrap metal, no thunder, no music' },
    duststorm:  { sec: 20, text: 'Howling dust storm: strong gusting wind with sand blasting against metal sheets, intense, no music' },
};

/** Instrumental music, one track per region plus a combat layer. sec: length asked for. */
export const MUSIC = {
    title:      { sec: 80,  text: `Main title theme for a ${STYLE} role-playing game: slow, melancholic yet hopeful; warm analog synth pads, a lonely clean electric guitar melody, deep sub bass, wide reverb; cinematic, 80 BPM, instrumental` },
    wilds:      { sec: 100, text: `Exploration music for a ruined, overgrown ${STYLE} wasteland at dawn: sparse fingerpicked acoustic guitar over soft analog synth pads and a gentle pulse, wistful and open, 75 BPM, instrumental, steady energy with no big climax, seamless background loop` },
    desert:     { sec: 90,  text: 'Exploration music for a scorching desert of rusted wreckage: slow hypnotic hand percussion, low droning strings, twangy reverb guitar, shimmering heat haze, sparse, 70 BPM, instrumental, steady energy with no big climax, seamless background loop' },
    swamp:      { sec: 90,  text: 'Exploration music for a misty toxic swamp: murky low synth drones, slow detuned plucks, soft eerie wooden percussion, mysterious, 65 BPM, instrumental, steady energy with no big climax, seamless background loop' },
    settlement: { sec: 100, text: `Background music for a neon-lit survivor town in a ${STYLE} world: laid-back downtempo synthwave, warm electric piano, soft drum machine, lo-fi texture, safe and cozy, 85 BPM, instrumental, steady energy with no big climax, seamless background loop` },
    interior:   { sec: 80,  text: 'Quiet interior music inside an old bunker: minimal ambient synth pads, a soft music-box arpeggio, intimate and calm, 60 BPM, instrumental, seamless background loop' },
    anomaly:    { sec: 90,  text: 'Music for a reality-warping anomaly zone: unsettling dissonant choir-like synth pads, reversed textures, slow pulsing low drones, glassy shimmer, otherworldly and tense, instrumental, seamless background loop' },
    combat:     { sec: 60,  text: `Combat music for a ${STYLE} action role-playing game: driving aggressive synth bass, pounding electronic drums, tense pulsing arpeggios, urgent, 128 BPM, instrumental, constant intensity from start to end, seamless loop` },
};
