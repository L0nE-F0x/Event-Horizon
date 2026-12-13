// ============================================================
// Event Horizon — Service Worker (Offline Static Cache)
// ============================================================
const CACHE_NAME = 'event-horizon-v45'; // tools/package.mjs stamps a content hash here for releases
const NETWORK_TIMEOUT_MS = 4000;
// After one request stalls, answer from the cache at once for a while instead of making
// every later wave of module imports wait out its own timeout
const STALL_MEMORY_MS = 15000;
let stalledUntil = 0;

const CORE_ASSETS = [
    './index.html',
    './manifest.json',
    './styles/main.css',
    './styles/title.css',
    './styles/field.css',
    './assets/fonts/jersey.woff2',
    './assets/art/ui/chassis.svg',
    './assets/art/ui/dusk.svg',
    './src/ui/PixelIcon.js',
    './assets/fonts/chakra.woff2',
    './assets/fonts/plex.woff2',
    './src/render/TitleScene.js',
    './src/main.js',
    './src/config/constants.js',
    './src/core/AssetLoader.js',
    './src/core/AudioEngine.js',
    './src/core/GameState.js',
    './src/core/InputManager.js',
    './src/world/WorldBlueprint.js',
    './src/world/WorldGenerator.js',
    './src/world/MapValidator.js',
    './src/world/Navigation.js',
    './src/lore/LoreData.js',
    './src/lore/Endings.js',
    './src/lore/NPCRegistry.js',
    './src/lore/Encounters.js',
    './src/gameplay/Scanner.js',
    './src/gameplay/EntitySystem.js',
    './src/gameplay/CombatSystem.js',
    './src/render/LightingSystem.js',
    './src/render/FieldEffects.js',
    './src/render/ParticleSystem.js',
    './src/render/Renderer.js',
    './src/ui/MapOverlay.js',
    './src/ui/PDAManager.js',
    './src/ui/UIManager.js',
    './assets/art/title_scene.webp',
    './assets/art/tiles/tiles_ground.png',
    './assets/art/tiles/tiles_walls.png',
    './assets/art/buildings/buildings_1.png',
    './assets/art/buildings/buildings_2.png',
    './assets/art/buildings/buildings_3.png',
    './assets/art/props/props_outdoor.png',
    './assets/art/props/props_interior.png',
    './assets/art/props/props_interior_2.png',
    './assets/art/props/props_decals.png',
    './assets/art/sprites/sprite_hero.png',
    './assets/art/sprites/sprite_rook.png',
    './assets/art/sprites/sprite_armored.png',
    './assets/art/sprites/sprite_robed.png',
    './assets/art/sprites/sprite_ragged.png',
    './assets/art/sprites/sprite_corporate.png',
    './assets/art/sprites/sprite_glitch.png',
    './assets/art/sprites/sprites_enemies.png',
    './assets/art/sprites/sprites_wildlife.png',
    './assets/art/portraits/portraits_1.png',
    './assets/art/portraits/portraits_2.png',
    './assets/art/icons/icons.png',
];

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then(async (cache) => {
            for (const url of CORE_ASSETS) {
                try { await cache.add(url); } catch (_) {}
            }
        }),
    );
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((names) =>
            Promise.all(names.filter((n) => n.startsWith('event-horizon-') && n !== CACHE_NAME).map((n) => caches.delete(n))),
        ),
    );
    self.clients.claim();
});

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET' || !req.url.startsWith('http')) return;

    if (new URL(req.url).origin !== self.location.origin) return;

    // Network-first for every same-origin file: an online player always runs one
    // consistent release (ES modules are never mixed across versions), and the
    // precache only answers when the network is unavailable.
    // A connection that is up but stalled falls back to the precache after a few seconds;
    // the network answer still refreshes the cache whenever it lands.
    // The page itself is requested as "/" but precached as index.html
    const fromCache = () => caches.match(req, { ignoreSearch: true })
        .then((cached) => cached || (req.mode === 'navigate' ? caches.match('./index.html') : null))
        .catch(() => null);
    const network = fetch(req).then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
    });
    event.respondWith(new Promise((resolve) => {
        let settled = false;
        const settle = (res) => { if (!settled && res) { settled = true; resolve(res); } };
        const wait = Date.now() < stalledUntil ? 0 : NETWORK_TIMEOUT_MS;
        const timer = setTimeout(() => {
            if (wait) stalledUntil = Date.now() + STALL_MEMORY_MS;
            fromCache().then(settle);
        }, wait);
        network.then((res) => { clearTimeout(timer); stalledUntil = 0; settle(res); }, () => {
            clearTimeout(timer);
            fromCache().then((res) => settle(res || Response.error()));
        });
    }));
});
