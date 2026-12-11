#!/usr/bin/env node
/**
 * Event Horizon — ElevenLabs audio generator (developer tool; never shipped).
 *
 * Generates every sound in tools/audio/sounds.mjs with ElevenLabs (Sound Effects v3 and
 * Music v2.5), keeps the untouched downloads in tools/audio/raw/ (gitignored, so a re-run
 * never pays for a sound twice), then trims and loudness-matches them with ffmpeg into
 * assets/audio/ and writes assets/audio/manifest.json for AudioEngine.
 *
 * The API key comes from .env (written by `npx @elevenlabs/cli onboard init`) or the
 * environment. It is only sent to ElevenLabs, never printed, and never reaches the game.
 *
 * Usage:
 *   node tools/generate_audio.mjs                 generate what is missing, then process
 *   node tools/generate_audio.mjs --credits       show plan and remaining credits only
 *   node tools/generate_audio.mjs --dry-run       list what would be generated
 *   node tools/generate_audio.mjs --only=sfx:shoot,music,amb:rain   limit to ids or groups
 *   node tools/generate_audio.mjs --force         regenerate even if a download exists
 *   node tools/generate_audio.mjs --process-only  skip the API, rebuild assets from raw/
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { SFX, STEPS, AMBIENCE, MUSIC } from './audio/sounds.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RAW = path.join(ROOT, 'tools/audio/raw');
const OUT = path.join(ROOT, 'assets/audio');
const TMP = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'eh-audio-'));

const SFX_MODEL = 'eleven_text_to_sound_v3';
const MUSIC_MODEL = 'music_v2_5';

// Loudness targets for the files themselves; AudioEngine sets the mix on top
const TARGET = {
    oneShotMomentary: -14, // LUFS (momentary max) for sound effects and UI
    ambience: -26,         // LUFS integrated
    music: -18,            // LUFS integrated
};

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const onlyArg = args.find((a) => a.startsWith('--only='));
const only = onlyArg ? onlyArg.slice(7).split(',').map((s) => s.trim()).filter(Boolean) : null;

// ---------- the job list ----------
const jobs = [];
for (const [id, s] of Object.entries(SFX)) {
    jobs.push({ group: 'sfx', id, key: `sfx:${id}`, raw: `sfx_${id}.mp3`, out: `sfx/${id}.mp3`, kind: 'oneshot', spec: s });
}
for (const [surface, s] of Object.entries(STEPS)) {
    for (let n = 1; n <= s.takes; n++) {
        jobs.push({ group: 'steps', id: `${surface}_${n}`, key: `step:${surface}`, surface, raw: `step_${surface}_${n}.mp3`, out: `sfx/step_${surface}_${n}.mp3`, kind: 'oneshot', spec: s });
    }
}
for (const [id, s] of Object.entries(AMBIENCE)) {
    jobs.push({ group: 'amb', id, key: `amb:${id}`, raw: `amb_${id}.mp3`, out: `amb/${id}.mp3`, kind: 'loop', spec: s });
}
for (const [id, s] of Object.entries(MUSIC)) {
    jobs.push({ group: 'music', id, key: `music:${id}`, raw: `music_${id}.mp3`, out: `music/${id}.mp3`, kind: 'music', spec: s });
}
const selected = jobs.filter((j) => !only || only.some((o) => o === j.group || o === j.key || o === `${j.group}:${j.id}`));

// ---------- ElevenLabs ----------
async function client() {
    const envPath = path.join(ROOT, '.env');
    if (!process.env.ELEVENLABS_API_KEY && fs.existsSync(envPath)) process.loadEnvFile(envPath);
    if (!process.env.ELEVENLABS_API_KEY) {
        throw new Error('No ELEVENLABS_API_KEY. Run `npx -y @elevenlabs/cli@latest onboard init` in the project folder first.');
    }
    // Imported only after the key is in the environment, which is where the SDK reads it
    const { ElevenLabsClient } = await import('@elevenlabs/elevenlabs-js');
    return new ElevenLabsClient();
}

async function streamToBuffer(stream) {
    if (stream instanceof Uint8Array) return Buffer.from(stream);
    if (typeof stream?.getReader === 'function') {
        const reader = stream.getReader();
        const chunks = [];
        for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            chunks.push(Buffer.from(value));
        }
        return Buffer.concat(chunks);
    }
    if (stream?.[Symbol.asyncIterator]) {
        const chunks = [];
        for await (const c of stream) chunks.push(Buffer.from(c));
        return Buffer.concat(chunks);
    }
    throw new Error('Unexpected audio response type');
}

function describeError(err) {
    const status = err?.statusCode ?? err?.status;
    const detail = err?.body?.detail;
    const msg = typeof detail === 'string' ? detail : (detail?.message || detail?.status || err?.message || String(err));
    const hint = detail?.prompt_suggestion ? ` (suggested prompt: ${detail.prompt_suggestion})` : '';
    return `${status ? `HTTP ${status}: ` : ''}${msg}${hint}`.slice(0, 400);
}

async function generate(el, job) {
    const s = job.spec;
    if (job.kind === 'music') {
        return el.music.compose({
            prompt: s.text,
            musicLengthMs: Math.round(s.sec * 1000),
            modelId: MUSIC_MODEL,
            forceInstrumental: true,
            outputFormat: 'mp3_44100_192',
        });
    }
    return el.textToSoundEffects.convert({
        text: s.text,
        modelId: SFX_MODEL,
        durationSeconds: s.sec,
        promptInfluence: job.kind === 'loop' ? 0.45 : 0.6,
        loop: job.kind === 'loop',
        outputFormat: 'mp3_44100_192',
    });
}

async function withRetry(fn, label) {
    for (let attempt = 1; ; attempt++) {
        try {
            return await fn();
        } catch (err) {
            const status = err?.statusCode ?? err?.status;
            if ((status === 429 || status >= 500) && attempt < 5) {
                const wait = 4000 * attempt;
                console.log(`  ${label}: busy (HTTP ${status}), retrying in ${wait / 1000}s`);
                await new Promise((r) => setTimeout(r, wait));
                continue;
            }
            throw err;
        }
    }
}

async function pool(items, size, fn) {
    let i = 0;
    await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
        while (i < items.length) await fn(items[i++]);
    }));
}

// ---------- ffmpeg processing ----------
function ff(argsList) {
    const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-y', ...argsList], { encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`ffmpeg failed: ${(r.stderr || '').split('\n').slice(-4).join(' ')}`);
    return r.stderr || '';
}

function measure(file) {
    // Padding lets clips shorter than the meter's 400 ms window still get a momentary reading
    const log = ff(['-i', file, '-af', 'apad=pad_dur=0.5,ebur128=peak=sample', '-f', 'null', '-']);
    const momentary = [...log.matchAll(/\sM:\s*(-?[\d.]+)/g)].map((m) => Number(m[1])).filter(Number.isFinite);
    const iMatches = [...log.matchAll(/\sI:\s*(-?[\d.]+) LUFS/g)];
    const pMatches = [...log.matchAll(/Peak:\s*(-?[\d.]+|-inf) dBFS/g)];
    return {
        integrated: iMatches.length ? Number(iMatches[iMatches.length - 1][1]) : -70,
        momentaryMax: momentary.length ? Math.max(...momentary) : -70,
        peak: pMatches.length ? Number(pMatches[pMatches.length - 1][1]) : 0,
    };
}

function duration(file) {
    const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file], { encoding: 'utf8' });
    return Number((r.stdout || '').trim()) || 0;
}

function processJob(job) {
    const src = path.join(RAW, job.raw);
    const dst = path.join(OUT, job.out);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    const tmp = path.join(TMP, `${job.group}_${job.id}.wav`);
    const s = job.spec;

    if (job.kind === 'oneshot') {
        // Trim the silence in front (it reads as input lag) and behind, cap the length, de-click
        const f = [
            'silenceremove=start_periods=1:start_threshold=-48dB:start_silence=0.004',
            'areverse', 'silenceremove=start_periods=1:start_threshold=-60dB', 'areverse',
            'afade=t=in:d=0.002',
        ];
        if (s.maxSec) {
            const fade = Math.min(0.05, s.maxSec * 0.3);
            f.push(`atrim=0:${s.maxSec}`, `afade=t=out:st=${(s.maxSec - fade).toFixed(3)}:d=${fade.toFixed(3)}`);
        }
        ff(['-i', src, '-af', f.join(','), '-ac', '1', '-ar', '44100', tmp]);
        const m = measure(tmp);
        const gain = Math.min(TARGET.oneShotMomentary - m.momentaryMax, -1 - m.peak);
        ff(['-i', tmp, '-af', `volume=${gain.toFixed(2)}dB`, '-ac', '1', '-c:a', 'libmp3lame', '-b:a', '96k', dst]);
    } else if (job.kind === 'loop') {
        // Left untrimmed so the seam stays where ElevenLabs made it loop; AudioEngine crossfades it
        const m = measure(src);
        const gain = Math.min(TARGET.ambience - m.integrated, -1.5 - m.peak);
        ff(['-i', src, '-af', `volume=${gain.toFixed(2)}dB`, '-ac', '2', '-c:a', 'libmp3lame', '-b:a', '128k', dst]);
    } else {
        ff(['-i', src, '-af', [
            'silenceremove=start_periods=1:start_threshold=-55dB:start_silence=0.01',
            'areverse', 'silenceremove=start_periods=1:start_threshold=-60dB', 'areverse',
        ].join(','), '-ac', '2', '-ar', '44100', tmp]);
        const m = measure(tmp);
        const gain = Math.min(TARGET.music - m.integrated, -1.5 - m.peak);
        ff(['-i', tmp, '-af', `volume=${gain.toFixed(2)}dB`, '-ac', '2', '-c:a', 'libmp3lame', '-b:a', '128k', dst]);
    }
    fs.rmSync(tmp, { force: true });
    return { file: job.out, sec: Number(duration(dst).toFixed(3)) };
}

function writeManifest() {
    const manifest = {
        version: 1,
        generatedWith: { provider: 'ElevenLabs', sfxModel: SFX_MODEL, musicModel: MUSIC_MODEL },
        sfx: {}, steps: {}, ambience: {}, music: {},
    };
    for (const job of jobs) {
        const dst = path.join(OUT, job.out);
        if (!fs.existsSync(dst)) continue;
        const sec = Number(duration(dst).toFixed(3));
        if (job.group === 'sfx') manifest.sfx[job.id] = { file: job.out, gain: job.spec.gain ?? 1, bus: job.spec.bus || 'sfx', sec };
        else if (job.group === 'steps') (manifest.steps[job.surface] ||= []).push(job.out);
        else if (job.group === 'amb') manifest.ambience[job.id] = { file: job.out, sec };
        else manifest.music[job.id] = { file: job.out, sec };
    }
    fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
    return manifest;
}

// ---------- main ----------
fs.mkdirSync(RAW, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });

if (flag('credits')) {
    const el = await client();
    const sub = await el.user.subscription.get();
    console.log(`ElevenLabs plan: ${sub.tier} (${sub.status}). Credits used ${sub.characterCount} of ${sub.characterLimit}, ${sub.characterLimit - sub.characterCount} left.`);
    process.exit(0);
}

const todo = selected.filter((j) => flag('force') || !fs.existsSync(path.join(RAW, j.raw)));
if (flag('dry-run')) {
    for (const j of todo) console.log(`would generate ${j.key.padEnd(22)} ${j.kind.padEnd(8)} ${j.spec.sec}s  ${j.spec.text.slice(0, 70)}…`);
    console.log(`${todo.length} to generate, ${selected.length - todo.length} already downloaded`);
    process.exit(0);
}

const failures = [];
if (!flag('process-only') && todo.length) {
    const el = await client();
    console.log(`Generating ${todo.length} sound(s) with ElevenLabs…`);
    await pool(todo, 3, async (job) => {
        const label = `${job.group}:${job.id}`;
        try {
            const stream = await withRetry(() => generate(el, job), label);
            const buf = await streamToBuffer(stream);
            if (buf.length < 1000) throw new Error(`response too small (${buf.length} bytes)`);
            fs.writeFileSync(path.join(RAW, job.raw), buf);
            console.log(`  ✓ ${label} (${(buf.length / 1024).toFixed(0)} KiB)`);
        } catch (err) {
            failures.push(label);
            console.log(`  ✗ ${label}: ${describeError(err)}`);
        }
    });
}

let processed = 0;
for (const job of selected) {
    if (!fs.existsSync(path.join(RAW, job.raw))) continue;
    try {
        processJob(job);
        processed++;
    } catch (err) {
        failures.push(`process ${job.key}`);
        console.log(`  ✗ processing ${job.group}:${job.id}: ${err.message}`);
    }
}
const manifest = writeManifest();
fs.rmSync(TMP, { recursive: true, force: true });

const count = (o) => Object.keys(o).length;
const bytes = jobs.reduce((n, j) => n + (fs.existsSync(path.join(OUT, j.out)) ? fs.statSync(path.join(OUT, j.out)).size : 0), 0);
console.log(`Processed ${processed}. Manifest: ${count(manifest.sfx)} effects, ${count(manifest.steps)} footstep surfaces, ${count(manifest.ambience)} ambience beds, ${count(manifest.music)} music tracks, ${(bytes / 1048576).toFixed(2)} MiB.`);
if (failures.length) {
    console.log(`Failed: ${failures.join(', ')}. The game falls back to its synth for anything missing.`);
    process.exitCode = 1;
}
