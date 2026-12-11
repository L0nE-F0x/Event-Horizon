# Event Horizon — Project Overview

## 1. Overview
- **Stack:** Vanilla ES Modules + Native HTML5 Canvas 2D HD-Pixel-Art Engine + WebAudio API. Zero CDN dependencies and zero build step — static deployment directly from `.` (`netlify.toml`).
- **Art Assets:** Cohesive 32-bit pixel-art atlases under `assets/art/` (terrain, walls, 18 bespoke 2.5D buildings & landmarks, outdoor props, walkable ground decals, 24 lived-in interior furniture props, 7 character sheets, enemies, wildlife, 24 dialogue portraits, and 16 item icons).
- **Service Worker:** `sw.js` precaches all core scripts, styles, and art assets for offline play and serves same-origin requests network-first, so updates land on the next visit. `tools/package.mjs` stamps a content-hashed `CACHE_NAME` into the packaged copy, so no manual bump is needed.
- **Audio:** Sound effects, footsteps, ambience beds and region music generated with ElevenLabs (Sound Effects v3, Music v2.5) live in `assets/audio/` with a `manifest.json`. `AudioEngine` plays them (music streamed and crossfaded per region, a combat layer that follows the fight) and falls back to its WebAudio synth for anything missing or offline. Regenerate with `npm run audio` (prompts in `tools/audio/sounds.mjs`; the key comes from `.env`, created by `npx @elevenlabs/cli onboard init`).
- **Packaging:** `node tools/package.mjs` copies only the shipped files into `dist/` (what `opengame.json` deploys); `opengame check . --build` runs it.

## 2. Architecture Map
| Path | Role |
| --- | --- |
| `index.html`, `styles/main.css` | Front-end shell, responsive `--u` HUD, portrait dialogue, tabbed PDA, world map, settings, field manual, ending screens, mobile touch controls |
| `src/main.js` | Main loop (wall-clock UI + simulation-clock gameplay + rate-capped hitstop), portal/zone transitions, interactions, state contract (`window.__EH`) |
| `src/config/constants.js` | Tile/prop/decal/biome IDs, 5 factions, stackable food/key items, typed `SETTINGS_SCHEMA`, default bindings, `ASSET_MANIFEST` |
| `src/core/AssetLoader.js` | Parallel asset preloader with honest progress reporting |
| `src/core/AudioEngine.js` | ElevenLabs sample playback (one-shots, footsteps, seamless ambience loops, streamed region music with combat layer) over a WebAudio synth fallback; glue compressor + safety limiter, master/music/SFX/UI buses with ducking |
| `src/core/GameState.js` | Stackable inventory, dt-scaled survival, stats/XP, 5-faction rep, alignment modifiers, 20 Echo Logs, 12 Shards, 21 achievements, typed settings, NG+ |
| `src/core/InputManager.js` | Unified keyboard (8-dir), mouse aim, gamepad, and mobile touch controls |
| `src/world/WorldBlueprint.js` | 260×180 continental blueprint (8 settlements, 15 POIs, 4 Vaults, 5 River Docks, 3 camps, 3 Desert Logs, safe zones) |
| `src/world/WorldGenerator.js` | Deterministic 42-map generator (organic winding roads, fBm woodland groves, walkable ground decals, fortified settlements, handcrafted interiors) |
| `src/world/MapValidator.js` | Fail-closed startup validator verifying all 42 maps, portals, NPCs, building aprons, docks, Shards, and full continental BFS reachability |
| `src/lore/LoreData.js` | 24 dialogue portraits, 20 Echo Logs, 12 Shard Visions, world object dialogues, Vault checks |
| `src/lore/NPCRegistry.js` | 72 NPCs across 42 maps, quests, traders, cyberware clinics, companion Rook, and NODE ZERO's 8 endings |
| `src/lore/Encounters.js` | 15 biome-aware encounters and 5 world events |
| `src/gameplay/EntitySystem.js` | Companion Rook AI, corner-slide movement, NPC separation, wildlife critters, safe-zone gating, faction skirmishes |
| `src/gameplay/CombatSystem.js` | Real-time action-RPG combat (Plasma Sidearm, Energy Blade, Cyber-Dash, EMP/Frag/Stim/Food gadgets, telegraphed enemy attacks) |
| `src/render/Renderer.js` | 16×16 chunk-cached terrain with multi-tone biome/shoreline transitions, walkable ground decals, 2.5D wall parapets, grounded AO & Y-sorted sprites |
| `src/render/LightingSystem.js` | Quarter-res colored dynamic lightmap + day/night & biome grading |
| `src/render/ParticleSystem.js` | Biome weather, campfire embers, combat sparks, dash afterimages, floating damage popups |
| `src/ui/MapOverlay.js` | Circular minimap + cached 260×180 continental map with fog-of-war & waypoint markers |
| `src/ui/PDAManager.js` | Tabbed Field PDA (Pack & Cyberware, Stats & Factions, Echo Archive & Shards) + pinnable Quest Journal |
| `src/ui/UIManager.js` | Title vista, HUD, portrait typewriter dialogue, pause/settings/field manual modals, Game Over & Victory Epilogue |
| `tools/pixel_pipeline.py` & `tools/build_art.py` | Pixel-art atlas mastering pipeline and QA contact sheet generator |
| `tools/verify_game.mjs` | Automated headless Chromium playtest and screenshot verification harness (`node tools/verify_game.mjs . <outDir>`) |
| `tools/generate_audio.mjs` | ElevenLabs audio generator: downloads to `tools/audio/raw/` (gitignored), trims and loudness-matches with ffmpeg, writes `assets/audio/manifest.json` |
| `tools/package.mjs` | Release packager: shipped files only into `dist/`, hashed service-worker cache name, fails if a precached file is missing |
