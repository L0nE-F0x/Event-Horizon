// ============================================================
// Event Horizon — WebAudio Synth & Generative Biome Soundscape
// Master Compressor/Limiter Chain + Separate Volume/Duck Buses
// ============================================================

// Recorded audio generated with ElevenLabs (assets/audio/, built by tools/generate_audio.mjs).
// Anything missing or unplayable (an offline first visit, a decode failure) falls back to
// the synth below, so the game never goes silent and never needs the network to start.
const AUDIO_BASE = './assets/audio/';
// Mix on top of each file's own loudness target (see TARGET in tools/generate_audio.mjs)
const SAMPLE_MIX = { sfx: 1.5, ui: 1.0, step: 0.47, ambience: 3.6, music: 3.5 };
const SAMPLE_DUCK = {
    emp: [0.45, 0.35, 0.8], explosion: [0.4, 0.35, 0.9], shard_collect: [0.5, 0.5, 1.0],
    level_up: [0.5, 0.45, 0.9], blade_runner: [0.25, 4.5, 1.5],
};
// Sounds heard over and over get a small random pitch so they never sound machine-gunned
const SAMPLE_JITTER = new Set(['shoot', 'slash', 'dash', 'hit', 'kill', 'damage', 'item_pickup', 'ui_click', 'ui_hover', 'type_tick']);
const SAMPLE_MIN_GAP = { type_tick: 0.045, ui_hover: 0.05 };
const AMBIENCE_FOR_ZONE = {
    wild: 'wild', outdoor: 'wild', forest: 'forest', desert: 'desert', swamp: 'swamp',
    city: 'settlement', indoor: 'interior', anomaly: 'anomaly', indoor_anomaly: 'anomaly',
};
const MUSIC_FOR_ZONE = {
    title: 'title', wild: 'wilds', outdoor: 'wilds', forest: 'wilds', desert: 'desert', swamp: 'swamp',
    city: 'settlement', indoor: 'interior', anomaly: 'anomaly', indoor_anomaly: 'anomaly',
};
const OUTDOOR_ZONES = new Set(['wild', 'outdoor', 'forest', 'desert', 'swamp', 'city', 'anomaly']);
const MUSIC_LOOP_XFADE = 4.0; // seconds of overlap where a track loops back to its start
const MUSIC_ZONE_XFADE = 2.5; // seconds to cross from one region's track to the next

export class AudioEngine {
    constructor() {
        this.ctx = null;
        this.initialized = false;
        this.muted = false;
        this.volumes = { master: 0.7, music: 0.55, sfx: 0.8, ui: 0.75 };
        this.buses = {};
        this.noiseBuffers = {};
        this.currentZone = null;
        this.ambientNodes = [];
        this.musicTimer = null;
        this.musicStep = 0;
        this.combatIntensity = 0;
        this.lastStepVariant = -1;
        this.unlockRefusals = 0;
        this._boundVisibility = () => this._onVisibility();

        // Recorded (ElevenLabs) audio
        this.manifest = null;
        this.manifestState = 'idle'; // idle | loading | ready | failed
        this._manifestPromise = null;
        this.samples = new Map();      // 'sfx:<id>' -> { buf, gain, bus }, 'step:<surface>' -> [buf]
        this.loopBuffers = new Map();  // ambience name -> Promise<AudioBuffer|null> (small LRU)
        this._lastSamplePlay = new Map();
        this._stepTake = 0;
        this._zoneActive = false;
        this.mediaMusicOk = true;
        this.musicTrack = null;
        this.musicVoices = [];
        this.combatVoices = [];
        this._combatQuietSec = 0;
        this._musicZone = null;
    }

    applySettings(settings) {
        this.muted = !!settings.muted;
        this.volumes.master = Number.isFinite(settings.masterVolume) ? settings.masterVolume : 0.7;
        this.volumes.music = Number.isFinite(settings.musicVolume) ? settings.musicVolume : 0.55;
        this.volumes.sfx = Number.isFinite(settings.sfxVolume) ? settings.sfxVolume : 0.8;
        this.volumes.ui = Math.min(1, this.volumes.sfx * 0.9);
        this._syncGains();
        // Unmuting must bring sound back right away, even if the context was suspended meanwhile
        if (this.ctx && !this.muted && !document.hidden && this.ctx.state === 'suspended') {
            this.ctx.resume().catch(() => {});
        }
    }

    unlock() {
        if (!this.ctx) {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return false;
            try {
                this.ctx = new AudioCtx();
                this._buildMasterChain();
                this._buildNoiseBuffers();
                document.addEventListener('visibilitychange', this._boundVisibility);
                this.initialized = true;
                this._loadManifest();
            } catch (err) {
                console.warn('[AudioEngine] Failed to create AudioContext:', err);
                return false;
            }
        }
        if (this.ctx.state === 'suspended') {
            this.ctx.resume().catch(() => {
                this.unlockRefusals++;
            });
        }
        this._syncGains();
        return true;
    }

    _onVisibility() {
        if (!this.ctx) return;
        const voices = [...this.musicVoices, ...this.combatVoices];
        if (document.hidden) {
            this.ctx.suspend().catch(() => {});
            for (const v of voices) v.el.pause();
        } else {
            if (!this.muted) this.ctx.resume().catch(() => {});
            for (const v of voices) if (!v.dead) v.el.play().catch(() => {});
        }
    }

    /** Read-only snapshot for the test harness (window.__EH.getState().audio). */
    debugState() {
        return {
            ctx: this.ctx ? this.ctx.state : 'none',
            manifest: this.manifestState,
            samples: this.samples.size,
            zone: this.currentZone,
            music: this.mediaMusicOk ? this.musicTrack : 'synth',
            musicPlaying: this.musicVoices.filter((v) => !v.dead && !v.el.paused).length,
            combatLayer: this.combatVoices.length,
            ambienceNodes: this.ambientNodes.length,
            synthSequencer: !!this.musicTimer,
        };
    }

    // ---------- Recorded audio: loading ----------

    _loadManifest() {
        if (this._manifestPromise) return this._manifestPromise;
        this.manifestState = 'loading';
        this._manifestPromise = fetch(AUDIO_BASE + 'manifest.json')
            .then((r) => (r.ok ? r.json() : null))
            .then((m) => {
                this.manifest = m && typeof m === 'object' ? m : null;
                this.manifestState = this.manifest ? 'ready' : 'failed';
                if (this.manifest) this._loadOneShots();
            })
            .catch(() => { this.manifestState = 'failed'; });
        return this._manifestPromise;
    }

    async _decode(file) {
        try {
            const res = await fetch(AUDIO_BASE + file);
            if (!res.ok) return null;
            return await this.ctx.decodeAudioData(await res.arrayBuffer());
        } catch (_) {
            return null;
        }
    }

    async _loadOneShots() {
        const m = this.manifest;
        const tasks = [];
        for (const [id, info] of Object.entries(m.sfx || {})) {
            tasks.push(async () => {
                const buf = await this._decode(info.file);
                if (buf) this.samples.set(`sfx:${id}`, { buf, gain: Number(info.gain) || 1, bus: info.bus === 'ui' ? 'ui' : 'sfx' });
            });
        }
        for (const [surface, files] of Object.entries(m.steps || {})) {
            tasks.push(async () => {
                const bufs = (await Promise.all(files.map((f) => this._decode(f)))).filter(Boolean);
                if (bufs.length) this.samples.set(`step:${surface}`, bufs);
            });
        }
        // A few at a time, so decoding never lands on one frame
        let i = 0;
        await Promise.all(Array.from({ length: 4 }, async () => {
            while (i < tasks.length) await tasks[i++]();
        }));
    }

    _getLoopBuffer(name) {
        const cached = this.loopBuffers.get(name);
        if (cached) {
            this.loopBuffers.delete(name);
            this.loopBuffers.set(name, cached);
            return cached;
        }
        const info = this.manifest?.ambience?.[name];
        const p = info ? this._decode(info.file).then((buf) => (buf ? this._seamless(buf) : null)) : Promise.resolve(null);
        this.loopBuffers.set(name, p);
        // Decoded beds are a few MB each: keep the handful in use
        while (this.loopBuffers.size > 4) this.loopBuffers.delete(this.loopBuffers.keys().next().value);
        return p;
    }

    /** Folds a loop's tail into its head (equal-power) so it repeats with no seam or click. */
    _seamless(buf, fadeSec = 0.35, leadSec = 0.03) {
        const sr = buf.sampleRate;
        const lead = Math.floor(leadSec * sr); // skips the encoder's start-up padding
        const fade = Math.floor(fadeSec * sr);
        const len = buf.length - lead - fade;
        if (len <= fade * 2) return buf;
        const out = this.ctx.createBuffer(buf.numberOfChannels, len, sr);
        for (let c = 0; c < buf.numberOfChannels; c++) {
            const a = buf.getChannelData(c).subarray(lead);
            const o = out.getChannelData(c);
            o.set(a.subarray(0, len));
            for (let i = 0; i < fade; i++) {
                const t = (i / fade) * Math.PI * 0.5;
                o[i] = a[i] * Math.sin(t) + a[len + i] * Math.cos(t);
            }
        }
        return out;
    }

    // ---------- Recorded audio: playback ----------

    _playBuffer(buf, busName, gain, rate = 1) {
        const ctx = this.ctx;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.playbackRate.value = rate;
        const g = ctx.createGain();
        g.gain.value = gain;
        src.connect(g);
        g.connect(this.buses[busName]?.vol || this.masterGain);
        src.onended = () => { try { g.disconnect(); } catch (_) {} };
        src.start(ctx.currentTime);
    }

    _playSampleSfx(type) {
        const s = this.samples.get(`sfx:${type}`);
        if (!s) return false;
        const now = this.ctx.currentTime;
        // A burst of the same sound within a few ms collapses into one
        if (now - (this._lastSamplePlay.get(type) ?? -1) < (SAMPLE_MIN_GAP[type] ?? 0.025)) return true;
        this._lastSamplePlay.set(type, now);
        const duck = SAMPLE_DUCK[type];
        if (duck) this.duckMusic(...duck);
        const rate = SAMPLE_JITTER.has(type) ? 0.95 + Math.random() * 0.1 : 1;
        this._playBuffer(s.buf, s.bus, s.gain * SAMPLE_MIX[s.bus], rate);
        return true;
    }

    _startSampleAmbience(zone, weather, key) {
        const amb = this.manifest.ambience;
        const layers = [];
        const bed = AMBIENCE_FOR_ZONE[zone];
        if (bed && amb[bed]) layers.push([bed, 1.0, true]);
        if (OUTDOOR_ZONES.has(zone)) {
            if (weather === 'rain' && amb.rain) layers.push(['rain', 0.9, false]);
            if (weather === 'duststorm' && amb.duststorm) layers.push(['duststorm', 1.0, false]);
        }
        for (const [name, level, isBed] of layers) {
            this._getLoopBuffer(name).then((buf) => {
                if (!this.ctx || this.currentZone !== key) return;
                if (!buf) {
                    if (isBed) this._startSynthAmbience(zone, weather);
                    return;
                }
                const ctx = this.ctx;
                const now = ctx.currentTime;
                const src = ctx.createBufferSource();
                src.buffer = buf;
                src.loop = true;
                const g = ctx.createGain();
                g.gain.setValueAtTime(0.0001, now);
                g.gain.linearRampToValueAtTime(SAMPLE_MIX.ambience * level, now + 1.5);
                src.connect(g);
                g.connect(this.buses.ambience.vol);
                src.start(now, Math.random() * buf.duration);
                this.ambientNodes.push(src, g);
            });
        }
    }

    previewTrack(track) {
        if (!this.ctx || this.currentZone !== 'title:clear') return;
        this.preview = track;
        if (this.manifestState === 'ready') this._startMusic('title');
    }

    _startMusic(zone) {
        this._musicZone = zone;
        const track = zone === 'title' && this.preview ? this.preview : MUSIC_FOR_ZONE[zone] || 'wilds';
        if (!this.mediaMusicOk || !this.manifest?.music?.[track]) {
            this._stopMediaMusic(0.6);
            this._startMusicSequencer(zone);
            return;
        }
        // Recorded music takes over from the sequencer
        if (this.musicTimer) {
            clearInterval(this.musicTimer);
            this.musicTimer = null;
            this._musicZoneKey = null;
        }
        this._ensureMusicLayers();
        if (this.musicTrack === track && this.musicVoices.length) return;
        this.musicTrack = track;
        const fade = zone === 'title' ? 0.38 : MUSIC_ZONE_XFADE;
        for (const v of this.musicVoices) this._fadeOutVoice(v, fade);
        this.musicVoices = [];
        const v = this._spawnMusicVoice(track, fade, 'zone');
        if (v) this.musicVoices.push(v);
    }

    _ensureMusicLayers() {
        if (this.zoneMusicGain) return;
        this.zoneMusicGain = this.ctx.createGain();
        this.zoneMusicGain.connect(this.buses.music.vol);
        this.combatMusicGain = this.ctx.createGain();
        this.combatMusicGain.gain.value = 0;
        this.combatMusicGain.connect(this.buses.music.vol);
        this._musicTickTimer = setInterval(() => this._musicTick(), 250);
    }

    /** Music streams through a media element, so a long track never sits decoded in memory. */
    _spawnMusicVoice(track, fadeSec, layer) {
        const info = this.manifest.music[track];
        const el = new Audio();
        el.preload = 'auto';
        el.src = AUDIO_BASE + info.file;
        let node;
        try {
            node = this.ctx.createMediaElementSource(el);
        } catch (_) {
            this._musicFailed();
            return null;
        }
        const g = this.ctx.createGain();
        g.gain.value = 0.0001;
        node.connect(g);
        g.connect(layer === 'combat' ? this.combatMusicGain : this.zoneMusicGain);
        const voice = { track, layer, el, node, g, handedOff: false, dead: false };
        el.addEventListener('error', () => { if (!voice.dead) this._musicFailed(); }, { once: true });
        el.addEventListener('timeupdate', () => {
            if (voice.handedOff || voice.dead) return;
            const d = el.duration;
            if (Number.isFinite(d) && d > MUSIC_LOOP_XFADE * 3 && el.currentTime >= d - MUSIC_LOOP_XFADE) this._loopVoice(voice);
        });
        el.addEventListener('ended', () => { if (!voice.handedOff && !voice.dead) this._loopVoice(voice); });
        el.play().then(() => {
            if (voice.dead || !this.ctx) return;
            const now = this.ctx.currentTime;
            g.gain.cancelScheduledValues(now);
            g.gain.setValueAtTime(0.0001, now);
            g.gain.linearRampToValueAtTime(SAMPLE_MIX.music, now + Math.max(0.05, fadeSec));
        }, (err) => {
            if (err?.name !== 'AbortError' && !voice.dead) this._musicFailed();
        });
        return voice;
    }

    _loopVoice(voice) {
        voice.handedOff = true;
        const list = voice.layer === 'combat' ? this.combatVoices : this.musicVoices;
        const idx = list.indexOf(voice);
        if (idx < 0) return;
        list.splice(idx, 1);
        const next = this._spawnMusicVoice(voice.track, MUSIC_LOOP_XFADE, voice.layer);
        if (next) list.push(next);
        this._fadeOutVoice(voice, MUSIC_LOOP_XFADE);
    }

    _fadeOutVoice(v, sec) {
        if (v.dead) return;
        v.dead = true;
        if (this.ctx) {
            const now = this.ctx.currentTime;
            const g = v.g.gain;
            g.cancelScheduledValues(now);
            g.setValueAtTime(Math.max(0.0001, g.value), now);
            g.linearRampToValueAtTime(0.0001, now + sec);
        }
        setTimeout(() => {
            try { v.el.pause(); v.el.removeAttribute('src'); v.el.load(); } catch (_) {}
            try { v.node.disconnect(); v.g.disconnect(); } catch (_) {}
        }, sec * 1000 + 250);
    }

    _stopMediaMusic(sec = 0.6) {
        for (const v of [...this.musicVoices, ...this.combatVoices]) this._fadeOutVoice(v, sec);
        this.musicVoices = [];
        this.combatVoices = [];
        this.musicTrack = null;
    }

    _musicFailed() {
        // Offline before the music was ever cached, or the browser can't play it: synth from here on
        if (!this.mediaMusicOk) return;
        this.mediaMusicOk = false;
        this._stopMediaMusic(0.4);
        if (this._musicZone) this._startMusicSequencer(this._musicZone);
    }

    /** Fades the combat layer in over the region's track while enemies are engaged. */
    _musicTick() {
        if (!this.ctx || !this.zoneMusicGain) return;
        const ci = Math.max(0, Math.min(1, this.combatIntensity || 0));
        const canFight = this.mediaMusicOk && this.manifest?.music?.combat && this._musicZone && this._musicZone !== 'title';
        if (canFight && ci > 0.3 && !this.combatVoices.length) {
            const v = this._spawnMusicVoice('combat', 1.2, 'combat');
            if (v) this.combatVoices.push(v);
        }
        this._combatQuietSec = ci < 0.08 ? this._combatQuietSec + 0.25 : 0;
        if (this.combatVoices.length && (this._combatQuietSec > 6 || !canFight)) {
            for (const v of this.combatVoices) this._fadeOutVoice(v, 2.5);
            this.combatVoices = [];
        }
        const mix = this.combatVoices.length ? Math.max(0, Math.min(1, (ci - 0.1) / 0.5)) : 0;
        const now = this.ctx.currentTime;
        this.combatMusicGain.gain.setTargetAtTime(mix, now, 0.6);
        this.zoneMusicGain.gain.setTargetAtTime(1 - 0.75 * mix, now, 0.6);
    }

    _buildMasterChain() {
        const ctx = this.ctx;
        const masterGain = ctx.createGain();
        const glue = ctx.createDynamicsCompressor();
        glue.threshold.value = -14;
        glue.knee.value = 14;
        glue.ratio.value = 3.5;
        glue.attack.value = 0.008;
        glue.release.value = 0.18;

        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -1.5;
        limiter.knee.value = 0;
        limiter.ratio.value = 20;
        limiter.attack.value = 0.001;
        limiter.release.value = 0.06;

        masterGain.connect(glue);
        glue.connect(limiter);
        limiter.connect(ctx.destination);
        this.masterGain = masterGain;

        for (const name of ['music', 'ambience', 'sfx', 'ui']) {
            const vol = ctx.createGain();
            const duck = ctx.createGain();
            duck.gain.value = 1.0;
            vol.connect(duck);
            duck.connect(masterGain);
            this.buses[name] = { vol, duck };
        }
        this._syncGains();
    }

    _buildNoiseBuffers() {
        const ctx = this.ctx;
        const makeWhite = (sec) => {
            const len = Math.floor(ctx.sampleRate * sec);
            const buf = ctx.createBuffer(1, len, ctx.sampleRate);
            const d = buf.getChannelData(0);
            for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
            return buf;
        };
        const makePink = (sec) => {
            const len = Math.floor(ctx.sampleRate * sec);
            const buf = ctx.createBuffer(1, len, ctx.sampleRate);
            const d = buf.getChannelData(0);
            let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
            for (let i = 0; i < len; i++) {
                const w = Math.random() * 2 - 1;
                b0 = 0.99886 * b0 + w * 0.0555179;
                b1 = 0.99332 * b1 + w * 0.0750759;
                b2 = 0.96900 * b2 + w * 0.1538520;
                b3 = 0.86650 * b3 + w * 0.3104856;
                b4 = 0.55000 * b4 + w * 0.5329522;
                b5 = -0.7616 * b5 - w * 0.0168980;
                d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.09;
                b6 = w * 0.115926;
            }
            return buf;
        };
        this.noiseBuffers.short = makeWhite(0.45);
        this.noiseBuffers.wind = makePink(4.3);
        this.noiseBuffers.rain = makeWhite(3.7);
    }

    _syncGains() {
        if (!this.ctx || !this.masterGain) return;
        const now = this.ctx.currentTime;
        const targetMaster = this.muted ? 0.0001 : Math.max(0.0001, this.volumes.master);
        this.masterGain.gain.setTargetAtTime(targetMaster, now, 0.025);
        this.buses.music.vol.gain.setTargetAtTime(this.volumes.music * 0.42, now, 0.04);
        this.buses.ambience.vol.gain.setTargetAtTime(this.volumes.music * 0.36, now, 0.04);
        this.buses.sfx.vol.gain.setTargetAtTime(this.volumes.sfx * 0.85, now, 0.02);
        this.buses.ui.vol.gain.setTargetAtTime(this.volumes.ui * 0.65, now, 0.02);
    }

    duckMusic(amount = 0.55, holdSec = 0.25, releaseSec = 0.6) {
        if (!this.ctx || !this.buses.music) return;
        const g = this.buses.music.duck.gain;
        const now = this.ctx.currentTime;
        g.cancelScheduledValues(now);
        g.setValueAtTime(g.value, now);
        g.linearRampToValueAtTime(amount, now + 0.03);
        g.setValueAtTime(amount, now + holdSec);
        g.linearRampToValueAtTime(1.0, now + holdSec + releaseSec);
    }

    _note(freq, start, dur, type = 'sine', gainVal = 0.1, busName = 'sfx', filterHz = 0, attack = 0.008) {
        if (!this.ctx || this.muted) return;
        const ctx = this.ctx;
        const bus = this.buses[busName]?.vol || this.masterGain;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(Math.max(20, freq), start);

        g.gain.setValueAtTime(0.0001, start);
        g.gain.linearRampToValueAtTime(Math.max(0.0002, gainVal), start + attack);
        g.gain.exponentialRampToValueAtTime(0.0001, start + Math.max(attack + 0.01, dur));

        if (filterHz > 0) {
            const f = ctx.createBiquadFilter();
            f.type = 'lowpass';
            f.frequency.setValueAtTime(filterHz, start);
            osc.connect(f);
            f.connect(g);
        } else {
            osc.connect(g);
        }
        g.connect(bus);
        osc.start(start);
        osc.stop(start + dur + 0.03);
    }

    _noise(start, dur, gainVal, filterHz, q = 1.0, filterType = 'lowpass', busName = 'sfx') {
        if (!this.ctx || this.muted || !this.noiseBuffers.short) return;
        const ctx = this.ctx;
        const bus = this.buses[busName]?.vol || this.masterGain;
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffers.short;
        const f = ctx.createBiquadFilter();
        f.type = filterType;
        f.frequency.setValueAtTime(filterHz, start);
        f.Q.value = q;
        const g = ctx.createGain();
        g.gain.setValueAtTime(Math.max(0.0002, gainVal), start);
        g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
        src.connect(f);
        f.connect(g);
        g.connect(bus);
        src.start(start, Math.random() * 0.15, Math.min(dur + 0.02, 0.42));
    }

    setZone(zone, weather = 'clear') {
        const key = `${zone}:${weather}`;
        if (this.currentZone === key && this._zoneActive) return;
        this.currentZone = key;
        this.preview = null;
        this._zoneActive = false;
        if (!this.ctx) return;
        this._zoneActive = true;
        this.stopAmbient();
        if (this.manifestState === 'loading') {
            // Wait for the recorded audio list rather than starting the synth and swapping a moment later
            this._loadManifest().then(() => {
                if (this.currentZone === key) this._startZoneAudio(zone, weather, key);
            });
            return;
        }
        this._startZoneAudio(zone, weather, key);
    }

    _startZoneAudio(zone, weather, key) {
        const amb = this.manifest?.ambience;
        if (amb && (zone === 'title' || amb[AMBIENCE_FOR_ZONE[zone]])) {
            this._startSampleAmbience(zone, weather, key);
        } else {
            this._startSynthAmbience(zone, weather);
        }
        this._startMusic(zone);
    }

    _startSynthAmbience(zone, weather) {
        const ctx = this.ctx;
        const now = ctx.currentTime;
        const ambBus = this.buses.ambience.vol;

        // Subtle atmospheric bed per zone
        const baseFreq = zone === 'anomaly' || zone === 'indoor_anomaly' ? 46.25
            : zone === 'city' ? 55.0
            : zone === 'indoor' ? 61.74
            : 58.27;

        const drone = ctx.createOscillator();
        drone.type = zone === 'anomaly' || zone === 'indoor_anomaly' ? 'sawtooth' : 'triangle';
        drone.frequency.value = baseFreq;
        const lpf = ctx.createBiquadFilter();
        lpf.type = 'lowpass';
        lpf.frequency.value = zone === 'anomaly' ? 160 : 190;
        const dg = ctx.createGain();
        dg.gain.setValueAtTime(0.0001, now);
        dg.gain.linearRampToValueAtTime(zone === 'indoor' ? 0.055 : 0.045, now + 1.2);
        drone.connect(lpf);
        lpf.connect(dg);
        dg.connect(ambBus);
        drone.start(now);
        this.ambientNodes.push(drone, dg);

        // Wind / rain bed outdoors
        if (zone !== 'indoor' && zone !== 'indoor_anomaly' && this.noiseBuffers.wind) {
            const src = ctx.createBufferSource();
            src.buffer = weather === 'rain' ? this.noiseBuffers.rain : this.noiseBuffers.wind;
            src.loop = true;
            const bf = ctx.createBiquadFilter();
            bf.type = 'bandpass';
            bf.frequency.value = weather === 'rain' ? 1600 : weather === 'duststorm' ? 620 : 380;
            bf.Q.value = weather === 'rain' ? 0.5 : 0.85;
            const wg = ctx.createGain();
            const targetW = weather === 'rain' ? 0.095 : weather === 'duststorm' ? 0.11 : 0.045;
            wg.gain.setValueAtTime(0.0001, now);
            wg.gain.linearRampToValueAtTime(targetW, now + 1.5);
            src.connect(bf);
            bf.connect(wg);
            wg.connect(ambBus);
            src.start(now, Math.random() * 1.5);
            this.ambientNodes.push(src, wg);
        }
    }

    _startMusicSequencer(zone) {
        const wantKey = zone === 'indoor_anomaly' ? 'anomaly'
            : (['title', 'outdoor', 'city', 'indoor', 'anomaly'].includes(zone) ? zone : 'outdoor');
        // Same progression already playing (e.g. only the weather or biome changed): keep the bar going
        if (this.musicTimer && this._musicZoneKey === wantKey) return;
        this._musicZoneKey = wantKey;
        if (this.musicTimer) {
            clearInterval(this.musicTimer);
            this.musicTimer = null;
        }
        // Generative dark cyberpunk synth progressions (D minor / F# minor / A Dorian)
        const progressions = {
            title: [[146.83, 220.0, 261.63, 329.63], [130.81, 196.0, 246.94, 293.66], [116.54, 174.61, 220.0, 293.66], [110.0, 164.81, 220.0, 261.63]],
            outdoor: [[146.83, 220.0, 329.63], [116.54, 174.61, 261.63], [130.81, 196.0, 293.66], [110.0, 164.81, 246.94]],
            city: [[110.0, 164.81, 261.63, 329.63], [98.0, 146.83, 246.94, 293.66], [87.31, 130.81, 220.0, 261.63], [98.0, 146.83, 220.0, 329.63]],
            indoor: [[146.83, 220.0], [130.81, 196.0], [116.54, 174.61], [110.0, 164.81]],
            anomaly: [[138.59, 207.65, 311.13], [123.47, 185.0, 293.66], [110.0, 164.81, 277.18], [130.81, 196.0, 311.13]],
        };
        const key = zone === 'indoor_anomaly' ? 'anomaly' : (progressions[zone] ? zone : 'outdoor');
        const chords = progressions[key];

        const playBar = () => {
            if (!this.ctx || this.ctx.state !== 'running' || this.muted) return;
            const now = this.ctx.currentTime + 0.05;
            const chord = chords[this.musicStep % chords.length];
            const isCombat = this.combatIntensity > 0.25;
            const dur = isCombat ? 1.8 : 3.4;

            // Warm soft synth pad
            for (let i = 0; i < chord.length; i++) {
                this._note(chord[i], now + i * 0.06, dur, 'triangle', 0.055 / chord.length + 0.018, 'music', isCombat ? 1100 : 720, 0.35);
            }
            // Delicate sparse crystalline melody note
            if (this.musicStep % 2 === 0 || isCombat) {
                const top = chord[chord.length - 1] * 2;
                this._note(top, now + 0.9, 1.4, 'sine', 0.028, 'music', 1600, 0.08);
            }
            // Subtle rhythmic bass pulse during combat or city
            if (isCombat || key === 'city') {
                const bass = chord[0] * 0.5;
                const pulses = isCombat ? 4 : 2;
                const step = dur / pulses;
                for (let p = 0; p < pulses; p++) {
                    this._note(bass, now + p * step, step * 0.72, 'sawtooth', isCombat ? 0.06 : 0.032, 'music', 320, 0.015);
                }
            }
            this.musicStep++;
        };

        // Let the bar that is already sounding finish before the new progression starts
        const wait = Math.max(0, (this._nextBarAt || 0) - performance.now());
        const start = () => {
            playBar();
            this._nextBarAt = performance.now() + 3500;
            this.musicTimer = setInterval(() => { playBar(); this._nextBarAt = performance.now() + 3500; }, 3500);
        };
        if (wait > 50) {
            this.musicTimer = setTimeout(() => { this.musicTimer = null; start(); }, Math.min(wait, 3500));
        } else {
            start();
        }
    }

    stopAmbient() {
        // Fade the outgoing bed instead of cutting it (a hard stop clicks)
        const nodes = this.ambientNodes;
        this.ambientNodes = [];
        if (!nodes.length) return;
        const t = this.ctx ? this.ctx.currentTime : 0;
        for (const node of nodes) {
            try {
                if (node.gain) {
                    node.gain.cancelScheduledValues(t);
                    node.gain.setValueAtTime(Math.max(0.0001, node.gain.value), t);
                    node.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
                } else if (typeof node.stop === 'function') {
                    node.stop(t + 0.65);
                }
            } catch (_) {}
        }
        setTimeout(() => {
            for (const node of nodes) {
                try { node.disconnect(); } catch (_) {}
            }
        }, 800);
    }

    playFootstep(surface = 'dirt') {
        if (!this.ctx || this.muted) return;
        const takes = this.samples.get(`step:${surface}`) || this.samples.get('step:dirt');
        if (takes) {
            this._stepTake = (this._stepTake + 1) % takes.length;
            this._playBuffer(takes[this._stepTake], 'sfx', SAMPLE_MIX.step, 0.92 + Math.random() * 0.16);
            return;
        }
        let v = Math.floor(Math.random() * 4);
        if (v === this.lastStepVariant) v = (v + 1) % 4;
        this.lastStepVariant = v;

        const now = this.ctx.currentTime;
        const profiles = {
            grass: { hz: 950 + v * 120, dur: 0.055, vol: 0.045, type: 'bandpass' },
            dirt: { hz: 1200 + v * 140, dur: 0.05, vol: 0.05, type: 'bandpass' },
            sand: { hz: 1700 + v * 160, dur: 0.065, vol: 0.048, type: 'bandpass' },
            swamp: { hz: 520 + v * 90, dur: 0.075, vol: 0.06, type: 'bandpass' },
            metal: { hz: 2200 + v * 200, dur: 0.045, vol: 0.055, type: 'bandpass' },
            anomaly: { hz: 1400 + v * 180, dur: 0.06, vol: 0.05, type: 'bandpass' },
        };
        const p = profiles[surface] || profiles.dirt;
        this._noise(now, p.dur, p.vol, p.hz, 1.4, p.type, 'sfx');
        if (surface === 'metal') {
            this._note(260 + v * 28, now, 0.04, 'triangle', 0.025, 'sfx', 700, 0.003);
        }
    }

    play(type) {
        if (!this.ctx || this.muted) return;
        if (this._playSampleSfx(type)) return;
        const now = this.ctx.currentTime;
        switch (type) {
            case 'signal':
            case 'scan': {
                this._note(330, now, .46, 'sine', .09);
                this._note(659.25, now + .075, .65, 'sine', .07);
                if (type === 'signal') {
                    this._note(987.77, now + .28, 1, 'sine', .066);
                    this._note(1318.5, now + .49, 1.2, 'sine', .05);
                }
                break;
            }
            case 'shoot': {
                // Punchy plasma sidearm leading the mix
                this._note(150, now, 0.11, 'sine', 0.22, 'sfx', 400, 0.002);
                const osc = this.ctx.createOscillator();
                const g = this.ctx.createGain();
                osc.type = 'sawtooth';
                osc.frequency.setValueAtTime(760 + Math.random() * 90, now);
                osc.frequency.exponentialRampToValueAtTime(140, now + 0.11);
                g.gain.setValueAtTime(0.18, now);
                g.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
                const lp = this.ctx.createBiquadFilter();
                lp.type = 'lowpass';
                lp.frequency.value = 2600;
                osc.connect(lp); lp.connect(g); g.connect(this.buses.sfx.vol);
                osc.start(now); osc.stop(now + 0.13);
                this._noise(now, 0.06, 0.11, 2200, 0.8, 'bandpass', 'sfx');
                break;
            }
            case 'slash': {
                this._noise(now, 0.12, 0.16, 1800, 1.5, 'bandpass', 'sfx');
                const osc = this.ctx.createOscillator();
                const g = this.ctx.createGain();
                osc.type = 'triangle';
                osc.frequency.setValueAtTime(540, now);
                osc.frequency.exponentialRampToValueAtTime(160, now + 0.11);
                g.gain.setValueAtTime(0.16, now);
                g.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
                osc.connect(g); g.connect(this.buses.sfx.vol);
                osc.start(now); osc.stop(now + 0.13);
                break;
            }
            case 'dash': {
                this._noise(now, 0.16, 0.13, 1200, 0.9, 'bandpass', 'sfx');
                this._note(320, now, 0.14, 'sine', 0.1, 'sfx', 1200, 0.005);
                this._note(560, now + 0.03, 0.12, 'triangle', 0.07, 'sfx', 1500, 0.005);
                break;
            }
            case 'hit': {
                this._note(220 + Math.random() * 40, now, 0.07, 'square', 0.13, 'sfx', 900, 0.002);
                this._noise(now, 0.05, 0.12, 1600, 1.0, 'lowpass', 'sfx');
                break;
            }
            case 'kill': {
                this._note(110, now, 0.18, 'sine', 0.22, 'sfx', 400, 0.003);
                this._note(523.25, now + 0.02, 0.12, 'triangle', 0.14, 'sfx', 2400, 0.003);
                this._note(783.99, now + 0.07, 0.16, 'triangle', 0.12, 'sfx', 2400, 0.004);
                this._noise(now, 0.18, 0.15, 950, 0.7, 'lowpass', 'sfx');
                break;
            }
            case 'emp': {
                this.duckMusic(0.45, 0.35, 0.8);
                const osc = this.ctx.createOscillator();
                const g = this.ctx.createGain();
                osc.type = 'sawtooth';
                osc.frequency.setValueAtTime(980, now);
                osc.frequency.exponentialRampToValueAtTime(55, now + 0.45);
                g.gain.setValueAtTime(0.22, now);
                g.gain.exponentialRampToValueAtTime(0.0001, now + 0.48);
                osc.connect(g); g.connect(this.buses.sfx.vol);
                osc.start(now); osc.stop(now + 0.5);
                this._noise(now, 0.25, 0.16, 1400, 1.2, 'bandpass', 'sfx');
                break;
            }
            case 'explosion': {
                this.duckMusic(0.4, 0.35, 0.9);
                this._note(80, now, 0.38, 'sine', 0.28, 'sfx', 240, 0.004);
                this._noise(now, 0.38, 0.24, 520, 0.7, 'lowpass', 'sfx');
                break;
            }
            case 'damage': {
                this._noise(now, 0.16, 0.18, 420, 0.8, 'lowpass', 'sfx');
                this._note(110, now, 0.16, 'sawtooth', 0.16, 'sfx', 320, 0.003);
                break;
            }
            case 'door': {
                this._noise(now, 0.18, 0.08, 1800, 1.2, 'bandpass', 'sfx');
                this._note(220, now, 0.12, 'sine', 0.09, 'sfx', 900, 0.01);
                this._note(330, now + 0.07, 0.14, 'sine', 0.08, 'sfx', 1100, 0.01);
                break;
            }
            case 'item_pickup': {
                [523.25, 659.25, 783.99].forEach((f, i) => this._note(f, now + i * 0.055, 0.14, 'triangle', 0.12, 'sfx', 2600, 0.004));
                break;
            }
            case 'shard_collect': {
                this.duckMusic(0.5, 0.5, 1.0);
                [440, 554.37, 659.25, 880, 1108.73].forEach((f, i) => this._note(f, now + i * 0.08, 0.42, 'sine', 0.13, 'sfx', 3200, 0.01));
                break;
            }
            case 'level_up': {
                this.duckMusic(0.5, 0.45, 0.9);
                [392.0, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) => this._note(f, now + i * 0.075, 0.32, 'triangle', 0.13, 'sfx', 2800, 0.008));
                break;
            }
            case 'achievement': {
                [587.33, 739.99, 880, 1174.66].forEach((f, i) => this._note(f, now + i * 0.08, 0.28, 'sine', 0.11, 'ui', 3000, 0.008));
                break;
            }
            case 'heal': {
                [392, 523.25, 659.25].forEach((f, i) => this._note(f, now + i * 0.06, 0.2, 'sine', 0.1, 'sfx', 2000, 0.01));
                break;
            }
            case 'eat': {
                this._noise(now, 0.06, 0.09, 1600, 1.2, 'bandpass', 'sfx');
                this._noise(now + 0.09, 0.06, 0.08, 1300, 1.2, 'bandpass', 'sfx');
                this._note(440, now + 0.16, 0.14, 'triangle', 0.08, 'sfx', 1500, 0.008);
                break;
            }
            case 'meteor': {
                const osc = this.ctx.createOscillator();
                const g = this.ctx.createGain();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(1400, now);
                osc.frequency.exponentialRampToValueAtTime(180, now + 0.55);
                g.gain.setValueAtTime(0.09, now);
                g.gain.exponentialRampToValueAtTime(0.0001, now + 0.6);
                osc.connect(g); g.connect(this.buses.sfx.vol);
                osc.start(now); osc.stop(now + 0.62);
                this._noise(now + 0.48, 0.28, 0.14, 340, 0.8, 'lowpass', 'sfx');
                break;
            }
            case 'secret_wall': {
                this._noise(now, 0.4, 0.13, 280, 0.9, 'lowpass', 'sfx');
                this._note(146.83, now, 0.35, 'triangle', 0.12, 'sfx', 600, 0.02);
                this._note(220, now + 0.18, 0.3, 'sine', 0.1, 'sfx', 1200, 0.02);
                break;
            }
            case 'vault_reject': {
                this._note(220, now, 0.15, 'square', 0.11, 'ui', 700, 0.005);
                this._note(146.83, now + 0.14, 0.24, 'square', 0.11, 'ui', 500, 0.005);
                break;
            }
            case 'town_enter': {
                [293.66, 369.99, 440, 587.33].forEach((f, i) => this._note(f, now + i * 0.09, 0.55, 'triangle', 0.075, 'ui', 1600, 0.03));
                break;
            }
            case 'encounter_alert': {
                [520, 620, 740].forEach((f, i) => this._note(f, now + i * 0.075, 0.08, 'square', 0.085, 'sfx', 1400, 0.004));
                break;
            }
            case 'ui_hover': {
                this._note(680, now, 0.035, 'sine', 0.04, 'ui', 2200, 0.003);
                break;
            }
            case 'ui_click': {
                this._note(540, now, 0.045, 'triangle', 0.075, 'ui', 2200, 0.003);
                this._note(820, now + 0.02, 0.05, 'sine', 0.05, 'ui', 2400, 0.003);
                break;
            }
            case 'type_tick': {
                this._note(560 + Math.random() * 140, now, 0.02, 'triangle', 0.022, 'ui', 1800, 0.002);
                break;
            }
            case 'save': {
                [440, 587.33, 880].forEach((f, i) => this._note(f, now + i * 0.06, 0.18, 'sine', 0.09, 'ui', 2400, 0.005));
                break;
            }
            case 'blade_runner': {
                this.duckMusic(0.25, 4.5, 1.5);
                this._note(329.63, now, 2.2, 'sawtooth', 0.12, 'music', 920, 0.35);
                this._note(440.0, now + 1.8, 2.2, 'sawtooth', 0.12, 'music', 1050, 0.35);
                this._note(392.0, now + 3.6, 3.0, 'sawtooth', 0.13, 'music', 980, 0.4);
                break;
            }
        }
    }
}
