import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GROUND, PROP, SAVE_KEY, SOLID_PROPS } from '../src/config/constants.js';
import { GameState } from '../src/core/GameState.js';
import { Scanner, SIGNALS } from '../src/gameplay/Scanner.js';
import { Navigation, RouteGrid } from '../src/world/Navigation.js';
import { generateAllMaps } from '../src/world/WorldGenerator.js';

const maps = generateAllMaps();
const store = new Map();
globalThis.window = {};
Object.defineProperty(globalThis, 'localStorage', { value: {
    getItem: key => store.get(key),
    setItem: (key, value) => store.set(key, value),
    removeItem: key => store.delete(key),
}});

test('routes cross the gatehouse, avoid water and never enter unrelated buildings', () => {
    const grid = new RouteGrid(maps.world);
    const origin = { x: 61, y: 81 };
    const { props, ground, portals } = maps.world;
    for (const door of portals) {
        const path = grid.route(origin, door);
        assert.ok(path.length > 0, door.label);
        assert.deepEqual(path.at(-1), { x: door.x + .5, y: door.y + .5 });
        let last = origin;
        for (const p of path) {
            const x = Math.floor(p.x), y = Math.floor(p.y);
            const lx = Math.floor(last.x), ly = Math.floor(last.y);
            const jump = Math.max(Math.abs(x - lx), Math.abs(y - ly)) > 1;
            assert.notEqual(ground[y][x], GROUND.WATER);
            assert.ok(!SOLID_PROPS.has(props[y][x]));
            if (props[y][x] === PROP.DOOR && p !== path.at(-1)) {
                assert.ok(portals.find(q => q.x === x && q.y === y && q.toMap === 'gatehouse'));
            }
            if (jump) {
                assert.equal(props[y][x], PROP.DOOR);
                assert.equal(props[ly][lx], PROP.DOOR);
                assert.equal(Math.abs(y - ly), 2);
            } else if (x !== lx && y !== ly) {
                assert.ok(grid.open[y * maps.world.width + lx]);
                assert.ok(grid.open[ly * maps.world.width + x]);
            }
            last = p;
        }
    }
});

test('no route through a blocked corner', () => {
    const grid = new RouteGrid({
        width: 2, height: 2,
        props: [[PROP.NONE, PROP.CRATE], [PROP.NONE, PROP.NONE]],
        ground: [[GROUND.GRASS, GROUND.GRASS], [GROUND.WATER, GROUND.GRASS]],
    });
    assert.deepEqual(grid.route({ x: 0, y: 0 }, { x: 1, y: 1 }), []);
});

test('scanner rewards are unique even in reverse order and do not steal the main quest', () => {
    const state = new GameState();
    const scanner = new Scanner(state);
    for (const tape of [...SIGNALS].reverse()) {
        const map = maps[tape.id];
        state.currentMap = tape.id;
        Object.assign(state.player, { x: tape.x, y: tape.y });
        assert.equal(scanner.scan(map), true);
        assert.equal(scanner.scan(map), false);
        const xp = state.leveling.xp;
        scanner.update(6);
        assert.equal(scanner.scan(map), true);
        assert.equal(state.leveling.xp, xp);
        scanner.update(6);
        assert.equal(scanner.stride, 1);
    }
    assert.equal(state.collectibles.signals.length, 6);
    assert.equal(state.quests.openChannel.status, 'active');
    assert.equal(state.getTrackedQuest().id, 'main');
});

test('old saves gain an empty signal archive and keep their location and progress', () => {
    const state = new GameState();
    state.currentMap = 'cantina';
    state.addXP(27);
    state.save();
    const prior = JSON.parse(store.get(SAVE_KEY));
    delete prior.collectibles.signals;
    store.set(SAVE_KEY, JSON.stringify(prior));
    const resumed = new GameState();
    assert.equal(resumed.load(maps), true);
    assert.equal(resumed.currentMap, prior.currentMap);
    assert.deepEqual(resumed.collectibles.signals, []);
    assert.equal(resumed.leveling.xp, 27);

    const nav = new Navigation(maps, resumed);
    const pin = { x: 74.5, y: 101.5, label: 'Camp' };
    nav.setPin(pin);
    resumed.save();
    assert.equal(state.load(maps), true);
    assert.deepEqual(new Navigation(maps, state).pin, pin);
    state.currentMap = 'world';
    Object.assign(state.player, pin);
    assert.equal(new Navigation(maps, state).pin, null);
});

test('invalid checkpoints preserve both the active run and saved data', () => {
    const state = new GameState();
    const data = { currentMap: 'missing', player: { x: 5, y: 4, hp: 10 } };
    for (const bad of [data, { ...data, currentMap: 'world', player: { hp: 10 } }]) {
        store.set(SAVE_KEY, JSON.stringify(bad));
        assert.equal(state.load(maps), false);
        assert.equal(state.currentMap, 'hab');
        assert.equal(state.player.hp, 100);
        assert.equal(store.get(SAVE_KEY), JSON.stringify(bad));
    }
});

test('ending archive survives New Game+ and replay keeps a live checkpoint', () => {
    store.clear();
    const run = new GameState();
    run.currentMap = 'nodeZero';
    run.save();
    const before = store.get(SAVE_KEY);
    run.triggerEnding('nomad');
    assert.equal(run.save(), false);
    assert.equal(store.get(SAVE_KEY), before);
    const replay = new GameState();
    assert.deepEqual([...replay.endings], ['nomad']);
    assert.equal(replay.load(maps), true);
    assert.equal(replay.currentMap, 'nodeZero');
    replay.triggerEnding('channel');
    const next = new GameState();
    next.resetFresh();
    assert.deepEqual([...next.endings], ['nomad', 'channel']);
    assert.equal(next.ngPlusCount, 1);
    assert.equal(next.getShardCount(), 1);
    next.deleteSave();
    const clean = new GameState();
    assert.equal(clean.endings.size, 0);
    assert.equal(clean.hasSave(), false);
});
