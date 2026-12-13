// ============================================================
// Event Horizon — Single-Source-of-Truth World Blueprint (260x180)
// All settlement bounds, building footprints, doors, POIs, vaults,
// river docks, camps & safe zones defined ONCE here.
// ============================================================

export const WORLD_W = 260;
export const WORLD_H = 180;

// Deterministic river X centerline at any row y (pinned straight at x=132 through Central Node)
export function getRiverCenterX(y) {
    if (y >= 46 && y <= 76) return 132;
    const wave = Math.sin(y * 0.045) * 10 + Math.cos(y * 0.022) * 5;
    return Math.round(132 + wave);
}

// 8 Major Settlements (each has safeZone radius preventing hostile random ambush inside town)
export const SETTLEMENTS = {
    COMPOUND: {
        id: 'COMPOUND', name: 'THE COMPOUND', subtitle: 'Sector-04 Habitation Silo',
        x: 56, y: 76, w: 24, h: 19, cx: 68, cy: 85, floor: 'city', wall: 'compound',
        safeRadius: 18,
        buildings: [
            { id: 'hab',       name: 'HABITATION POD',  style: 'hab',            rx: 3,  ry: 2,  w: 4, h: 3 },
            { id: 'astro',     name: 'ASTROMETRICS',    style: 'astro',          rx: 16, ry: 2,  w: 4, h: 3 },
            { id: 'hydro',     name: 'HYDROPONICS BAY', style: 'hydro',          rx: 3,  ry: 8,  w: 4, h: 3 },
            { id: 'shrine',    name: 'MACHINE SHRINE',  style: 'shrine',         rx: 16, ry: 8,  w: 4, h: 3 },
            { id: 'gatehouse', name: 'SOUTH GATEHOUSE', style: 'gatehouse_pass', rx: 10, ry: 17, w: 4, h: 3, isPassThrough: true },
        ],
    },
    NEXUS_7: {
        id: 'NEXUS_7', name: 'NEXUS-7', subtitle: 'Neon Wasteland Oasis',
        x: 96, y: 94, w: 18, h: 14, cx: 105, cy: 101, floor: 'city', wall: 'city',
        safeRadius: 14,
        buildings: [
            { id: 'cantina', name: 'NEON CANTINA', style: 'bazaar', rx: 2,  ry: 2, w: 4, h: 3 },
            { id: 'clinic',  name: 'CYBER-CLINIC', style: 'clinic', rx: 11, ry: 2, w: 4, h: 3 },
        ],
    },
    CENTRAL_NODE: {
        id: 'CENTRAL_NODE', name: 'CENTRAL NODE', subtitle: 'Neutral River Metropolis',
        x: 118, y: 50, w: 28, h: 22, cx: 132, cy: 61, floor: 'city', wall: 'city',
        safeRadius: 18,
        buildings: [
            { id: 'cnCityHall',   name: 'CITY HALL',         style: 'corp',       rx: 3,  ry: 2,  w: 4, h: 3 },
            { id: 'cnBarracks',   name: 'NODE BARRACKS',     style: 'watchtower', rx: 3,  ry: 14, w: 4, h: 3 },
            { id: 'cnDockmaster', name: 'DOCKMASTER OFFICE', style: 'watertower', rx: 20, ry: 2,  w: 4, h: 3 },
            { id: 'cnTechLab',    name: 'CENTRAL TECH LAB',  style: 'astro',      rx: 20, ry: 8,  w: 4, h: 3 },
            { id: 'cnTavern',     name: 'THE RUSTY ANCHOR',  style: 'cantina',    rx: 20, ry: 14, w: 4, h: 3 },
        ],
    },
    ASHFALL: {
        id: 'ASHFALL', name: 'ASHFALL', subtitle: 'Northern Frontier Outpost',
        x: 78, y: 24, w: 16, h: 12, cx: 86, cy: 30, floor: 'ruins', wall: 'barricade',
        safeRadius: 12,
        buildings: [
            { id: 'ashfallBarracks', name: 'FRONTIER BARRACKS', style: 'watchtower', rx: 2, ry: 2, w: 4, h: 3 },
            { id: 'ashfallMedBay',   name: 'TRAUMA MED BAY',    style: 'clinic',     rx: 9, ry: 2, w: 4, h: 3 },
        ],
    },
    IRON_VEIL: {
        id: 'IRON_VEIL', name: 'IRON VEIL', subtitle: 'Hidden Resistance Stronghold',
        x: 174, y: 66, w: 16, h: 12, cx: 182, cy: 72, floor: 'ruins', wall: 'compound',
        safeRadius: 12,
        buildings: [
            { id: 'ironVeilWarRoom', name: 'WAR ROOM',          style: 'watchtower', rx: 2, ry: 2, w: 4, h: 3 },
            { id: 'ironVeilArmory',  name: 'RESISTANCE ARMORY', style: 'workshop',   rx: 9, ry: 2, w: 4, h: 3 },
        ],
    },
    SPIRE_COMMAND: {
        id: 'SPIRE_COMMAND', name: 'SPIRE COMMAND', subtitle: 'Corporate Eastern Sector HQ',
        x: 226, y: 84, w: 16, h: 12, cx: 234, cy: 90, floor: 'city', wall: 'city',
        safeRadius: 12,
        buildings: [
            { id: 'spireComBriefing', name: 'BRIEFING COMMAND', style: 'corp',  rx: 2, ry: 2, w: 4, h: 3 },
            { id: 'spireComLab',      name: 'ANOMALY CORP LAB', style: 'astro', rx: 9, ry: 2, w: 4, h: 3 },
        ],
    },
    RUST_HAVEN: {
        id: 'RUST_HAVEN', name: 'RUST HAVEN', subtitle: 'Free Trade Scrap Town',
        x: 182, y: 120, w: 16, h: 12, cx: 190, cy: 126, floor: 'dirt', wall: 'barricade',
        safeRadius: 12,
        buildings: [
            { id: 'rustHavenBar',      name: 'THE RUSTY NAIL', style: 'cantina',  rx: 2, ry: 2, w: 4, h: 3 },
            { id: 'rustHavenWorkshop', name: 'TINKER WORKS',   style: 'workshop', rx: 9, ry: 2, w: 4, h: 3 },
        ],
    },
    ECHO_DRIFT: {
        id: 'ECHO_DRIFT', name: 'ECHO DRIFT', subtitle: 'Swamp Frequency Commune',
        x: 100, y: 142, w: 16, h: 12, cx: 108, cy: 148, floor: 'cable', wall: 'fence',
        safeRadius: 12,
        buildings: [
            { id: 'echoDriftSanctum', name: 'ECHO SANCTUM', style: 'shrine', rx: 2, ry: 2, w: 4, h: 3 },
            { id: 'echoDriftArchive', name: 'DATA ARCHIVE', style: 'astro',  rx: 9, ry: 2, w: 4, h: 3 },
        ],
    },
};

// 15 Standalone POIs + 4 Impossible Vaults (all have clean 4x3 bespoke building sprites & protected aprons)
export const POIS = [
    { id: 'ironworks',     name: 'IRONWORKS-9',           subtitle: 'Cyberware Salvage Foundry',   x: 138, y: 82,  style: 'workshop', shard: true },
    { id: 'bunker13',      name: 'BUNKER 13',             subtitle: 'Sealed Pre-War Shelter',      x: 42,  y: 112, style: 'ruin',     shard: false },
    { id: 'dustveil',      name: 'DUSTVEIL',              subtitle: 'Nomad & Mutant Encampment',   x: 24,  y: 64,  style: 'bazaar',     shard: true },
    { id: 'observatory',   name: 'GLASSWIND OBSERVATORY', subtitle: 'Pre-War Skywatch Dome',       x: 30,  y: 38,  style: 'astro',      shard: false },
    { id: 'lastSignal',    name: 'LAST SIGNAL',           subtitle: 'Derelict Radio Relay',        x: 18,  y: 50,  style: 'ruin',       shard: true },
    { id: 'lazarus',       name: 'LAZARUS LAB',           subtitle: 'Cryogenics Research Division',x: 92,  y: 62,  style: 'clinic',     shard: true,  shardGate: { stat: 'hacking', min: 2 } },
    { id: 'heavenfall',    name: 'HEAVENFALL',            subtitle: 'Crashed Orbital Platform',    x: 158, y: 38,  style: 'dropship',   shard: true,  shardGate: { stat: 'strength', min: 2 } },
    { id: 'purpleHeart',   name: 'PURPLE HEART',          subtitle: 'Anomaly Research Outpost',    x: 208, y: 34,  style: 'shrine',     shard: true,  shardGate: { stat: 'survival', min: 2 } },
    { id: 'nodeZero',      name: 'NODE ZERO',             subtitle: 'The Singularity Core',        x: 224, y: 22,  style: 'nodeZero',   shard: true,  shardGate: { stat: 'hacking', min: 3 } },
    { id: 'aquaDeep',      name: 'AQUA DEEP',             subtitle: 'Flooded Sub-Lab',             x: 52,  y: 148, style: 'watertower', shard: true },
    { id: 'sunkenChapel',  name: 'THE SUNKEN CHAPEL',     subtitle: 'Drowned Pre-War Monastery',   x: 76,  y: 156, style: 'chapel',     shard: false },
    { id: 'eternalRoad',   name: 'ETERNAL ROAD',          subtitle: 'Nomad Wayshrine',             x: 102, y: 126, style: 'shrine',     shard: false },
    { id: 'ghostline',     name: 'GHOSTLINE',             subtitle: 'Echo Frequency Node',         x: 144, y: 112, style: 'shrine',     shard: false },
    { id: 'boneyard',      name: 'THE BONEYARD',          subtitle: 'Aircraft Graveyard',          x: 162, y: 108, style: 'dropship',   shard: false },
    { id: 'mirrorChamber', name: 'MIRROR CHAMBER',        subtitle: 'Deep Anomaly Sanctum',        x: 230, y: 152, style: 'nodeZero', shard: true,  shardGate: { stat: 'charisma', min: 3 } },

    // 4 Impossible Vaults (one near each continental corner, revealed by Vega's Vault Star Charts!)
    { id: 'vaultAlpha', name: 'VAULT ALPHA', subtitle: 'Impossible Vault — Force',   x: 12,  y: 12,  style: 'vault', isVault: true, shard: true, vaultReq: { stat: 'strength', min: 4, faction: 'resistance', rep: 60 } },
    { id: 'vaultBeta',  name: 'VAULT BETA',  subtitle: 'Impossible Vault — Code',    x: 244, y: 164, style: 'vault', isVault: true, shard: true, vaultReq: { stat: 'hacking',  min: 4, faction: 'corp',       rep: 60 } },
    { id: 'vaultGamma', name: 'VAULT GAMMA', subtitle: 'Impossible Vault — Life',    x: 16,  y: 162, style: 'vault', isVault: true, shard: true, vaultReq: { stat: 'survival', min: 4, faction: 'nomads',     rep: 60 } },
    { id: 'vaultDelta', name: 'VAULT DELTA', subtitle: 'Impossible Vault — Voice',   x: 242, y: 12,  style: 'vault', isVault: true, shard: true, vaultReq: { stat: 'charisma', min: 4, faction: 'echo',       rep: 60 } },
];

// Roadside Scavenger Camps (Rook is at camps[0]!)
export const CAMPS = [
    { id: 'camp_south', x: 74, y: 102, name: 'Rook’s Campfire' },
    { id: 'camp_east',  x: 92, y: 104, name: 'Nomad Rest' },
    { id: 'camp_north', x: 112, y: 42, name: 'Frontier Camp' },
];

// 5 River Barge Docks along the great North-South river
export const RIVER_DOCKS = [
    { id: 'dock_north', name: 'NORTH BRIDGE DOCK',  y: 22 },
    { id: 'dock_cn',    name: 'CENTRAL NODE DOCK',  y: 62 },
    { id: 'dock_mid',   name: 'MIDLAND DOCK',       y: 98 },
    { id: 'dock_south', name: 'SOUTH BRIDGE DOCK',  y: 132 },
    { id: 'dock_swamp', name: 'SWAMP DELTA DOCK',   y: 162 },
];

// Desert Anomaly Logs for Elara's Prophecy quest (actually exist in the Western Dust!)
export const DESERT_LOGS = [
    { x: 34, y: 52, title: 'Western Dust Log #1' },
    { x: 22, y: 84, title: 'Western Dust Log #2' },
    { x: 38, y: 98, title: 'Western Dust Log #3' },
];

// Geographic Biome Classifier (never confused by river water or fences!)
export function getWorldBiome(x, y) {
    // Check settlements first so towns never trigger wild swamp/anomaly hazards
    for (const s of Object.values(SETTLEMENTS)) {
        if (x >= s.x - 2 && x <= s.x + s.w + 2 && y >= s.y - 2 && y <= s.y + s.h + 2) {
            if (s.id === 'ECHO_DRIFT') return 'swamp';
            return 'city';
        }
    }
    if (x > 186 && y < 56) return 'anomaly';
    if (x > 218 && y > 138) return 'anomaly'; // Mirror Chamber anomaly pocket
    if (x < 50 && y < 134) return 'desert';
    if (y > 136) return 'swamp';
    const distCenter = Math.hypot(x - 69, y - 87);
    if (distCenter > 42) return 'forest';
    return 'grassland';
}

export function isInSafeZone(x, y) {
    for (const s of Object.values(SETTLEMENTS)) {
        if (Math.hypot(x - s.cx, y - s.cy) <= s.safeRadius) return true;
    }
    return false;
}

export function getMapWaypointCoords(targetMapId) {
    // Map any interior or POI id to its world entrance coordinate for compass/map waypoint!
    for (const s of Object.values(SETTLEMENTS)) {
        if (s.id === targetMapId) return { x: s.cx, y: s.cy, label: s.name };
        for (const b of s.buildings) {
            if (b.id === targetMapId) return { x: s.x + b.rx + 2, y: s.y + b.ry + b.h, label: b.name };
        }
    }
    for (const p of POIS) {
        if (p.id === targetMapId) return { x: p.x + 2, y: p.y + 3, label: p.name };
    }
    const camp = CAMPS.find(c => c.id === targetMapId);
    if (camp) return { x: camp.x, y: camp.y, label: camp.name };
    if (targetMapId === 'hermit') return { x: 24, y: 42, label: 'THE HERMIT' };
    if (targetMapId === 'drone_forest') return { x: 88, y: 112, label: 'CORRUPTED DRONE' };
    if (targetMapId === 'cn_forest_road') return { x: 118, y: 80, label: 'FOREST PATROL' };
    if (targetMapId === 'desert_logs') return { x: 34, y: 52, label: 'WESTERN DUST' };
    return null;
}
