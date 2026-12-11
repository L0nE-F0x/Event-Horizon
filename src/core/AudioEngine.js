// ============================================================
// Event Horizon — WebAudio Synth & Generative Biome Soundscape
// Master Compressor/Limiter Chain + Separate Volume/Duck Buses
// ============================================================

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
        if (document.hidden) {
            this.ctx.suspend().catch(() => {});
        } else if (!this.muted) {
            this.ctx.resume().catch(() => {});
        }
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
        if (this.currentZone === key && this.ambientNodes.length > 0) return;
        this.currentZone = key;
        if (!this.ctx) return;

        this.stopAmbient();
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

        this._startMusicSequencer(zone);
    }

    _startMusicSequencer(zone) {
        const wantKey = zone === 'indoor_anomaly' ? 'anomaly' : zone;
        // Same progression already playing (e.g. only the weather changed): keep the bar going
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
        const now = this.ctx.currentTime;
        switch (type) {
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
