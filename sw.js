// ============================================================
// Event Horizon — Service Worker (Offline Static Cache)
// ============================================================
const CACHE_NAME = 'event-horizon-v42';

const CORE_ASSETS = [
    './index.html',
    './manifest.json',
    './styles/main.css',
    './src/main.js',
    './src/config/constants.js',
    './src/core/AssetLoader.js',
    './src/core/AudioEngine.js',
    './src/core/GameState.js',
    './src/core/InputManager.js',
    './src/world/WorldBlueprint.js',
    './src/world/WorldGenerator.js',
    './src/world/MapValidator.js',
    './src/lore/LoreData.js',
    './src/lore/NPCRegistry.js',
    './src/lore/Encounters.js',
    './src/gameplay/EntitySystem.js',
    './src/gameplay/CombatSystem.js',
    './src/render/LightingSystem.js',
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
            Promise.all(names.filter((n) => n !== CACHE_NAME).map((n) => caches.delete(n))),
        ),
    );
    self.clients.claim();
});

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET' || !req.url.startsWith('http')) return;

    if (req.mode === 'navigate') {
        event.respondWith(
            fetch(req).then((res) => {
                if (res && res.status === 200) {
                    const copy = res.clone();
                    caches.open(CACHE_NAME).then((c) => c.put(req, copy));
                }
                return res;
            }).catch(() => caches.match('./index.html')),
        );
        return;
    }

    event.respondWith(
        caches.match(req).then((cached) => {
            const net = fetch(req).then((res) => {
                if (res && res.status === 200) {
                    const copy = res.clone();
                    caches.open(CACHE_NAME).then((c) => c.put(req, copy));
                }
                return res;
            }).catch(() => cached);
            return cached || net;
        }),
    );
});
