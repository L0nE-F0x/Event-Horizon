import { PROP } from '../config/constants.js';
import { CAMPS } from '../world/WorldBlueprint.js';

// Each tape stands on its own. Players can pick them up in any order.
export const SIGNALS = [
    {
        id: 'hab', x: 6.5, y: 1.5, place: 'Habitation Pod 04', title: 'Roll call',
        text: 'This is Mara on the night shift. I have forty beds, three working kettles and a pencil. If you can hear me, tell me your name. I’ll put the kettle on.',
    },
    {
        id: 'world', x: CAMPS[0].x + .5, y: CAMPS[0].y + .5, place: 'Rook’s campfire', title: 'Two knocks',
        text: 'Someone south of the gate has a transmitter with a broken mic. Two knocks for yes, friend. Are you alone? … Oh. All right. I’ll get a second page.',
    },
    {
        id: 'cantina', x: 1.5, y: 1.5, place: 'Neon Cantina', title: 'By request',
        text: 'Nexus, turn that jukebox up. We’ve got a birthday in Pod Four. She’s nine today and she can’t remember what it sounds like when a whole room sings.',
    },
    {
        id: 'echoDriftArchive', x: 6.5, y: 1.5, place: 'Echo Drift Data Archive', title: 'The ledger',
        text: 'I sent the names to the Spire. It sent back a number. I sent them again, one name per transmission. It took me eleven nights.',
    },
    {
        id: 'heavenfall', x: 4.5, y: 3.5, place: 'Heavenfall', title: 'Return address',
        text: 'The last ship came down today. No crew. Just a little red light in the cabin, blinking for every name I read. Someone up there kept count.',
    },
    {
        id: 'observatory', x: 4.5, y: 2.5, place: 'Glasswind Observatory', title: 'Day shift',
        text: 'I found the switch. Node Zero has been listening to us for years. It can talk back, too. When you get there, open the channel. You’ll know the sound.',
    },
];

const MARKS = new Map([
    [PROP.ITEM_STAR, 'STAR'], [PROP.ITEM_CORE, 'CORE'], [PROP.ITEM_CACHE, 'CACHE'],
    [PROP.ITEM_SHARD, 'SHARD'], [PROP.DESERT_LOG, 'LOG'], [PROP.INTEL_PAD, 'INTEL'],
    [PROP.CRATE, 'CRATE'], [PROP.BROKEN_DRONE, 'SALVAGE'], [PROP.SECRET_WALL, 'SEAM'],
    [PROP.TERMINAL_HAB, 'TERMINAL'], [PROP.TERMINAL_PUBLIC, 'TERMINAL'],
    [PROP.BED, 'REST'], [PROP.CAMPFIRE, 'CAMP'], [PROP.KITCHEN, 'FOOD'],
]);

export function missingSignal(state) {
    return SIGNALS.find(s => !state.collectibles.signals.includes(s.id));
}

export function signalTarget(signal) {
    return signal.id === 'world' ? 'camp_south' : signal.id;
}

export const SCAN_DURATION = 5;
export class Scanner {
    constructor(state) {
        this.state = state;
        this.reset();
    }

    reset() {
        this.cooldown = 0;
        this.pulse = null;
    }

    get range() {
        return (this.state.collectibles.signals.length >= 2 ? 14 : 9) + (this.state.hasItem('Signal Booster') ? 4 : 0);
    }

    get stride() {
        return this.pulse?.boost && this.pulse.age < 3 ? 1.3 : 1;
    }

    get nearby() {
        const { currentMap, collectibles, player } = this.state;
        const s = SIGNALS.find(tape => tape.id === currentMap);
        return s && !collectibles.signals.includes(s.id) && Math.hypot(player.x - s.x, player.y - s.y) <= this.range ? s : null;
    }

    update(dt) {
        this.cooldown = Math.max(0, this.cooldown - dt);
        if (this.pulse) {
            this.pulse.age += dt;
            if (this.pulse.age >= SCAN_DURATION) this.pulse = null;
        }
    }

    scan(map) {
        if (this.cooldown > 0) return false;
        const state = this.state;
        const { x, y } = state.player;
        const radius = this.range;
        const marks = [];
        for (let j = Math.max(0, Math.floor(y - radius)); j < Math.min(map.height, y + radius); j++) {
            for (let i = Math.max(0, Math.floor(x - radius)); i < Math.min(map.width, x + radius); i++) {
                const prop = map.props[j][i];
                const label = MARKS.get(prop);
                if (!label) continue;
                const distance = Math.hypot(i + .5 - x, j + .5 - y);
                if (distance <= radius) marks.push({ x: i + .5, y: j + .5, distance, label, prop });
            }
        }
        const signal = this.nearby;
        if (signal) this._recover(signal);
        this.cooldown = SCAN_DURATION;
        this.pulse = { x, y, age: 0, radius, marks, signal, boost: state.collectibles.signals.length >= 4 };
        return true;
    }

    _recover(signal) {
        const state = this.state;
        const collected = state.collectibles.signals;
        collected.push(signal.id);
        state.addXP(30);
        const next = missingSignal(state);
        const progress = collected.length + '/' + SIGNALS.length;
        if (next) {
            state.updateQuest('nightShift', 'active', 'Scan near ' + next.place + ' (' + progress + ' signals).', 'The Night Shift', signalTarget(next));
        } else {
            const tracking = state.pinnedQuestId === 'nightShift';
            state.updateQuest('nightShift', 'completed', 'All six tapes recovered. Open the channel at Node Zero.');
            state.updateQuest('openChannel', 'active', 'Open Mara’s channel at Node Zero.', 'Day Shift', 'nodeZero');
            if (tracking) state.pinnedQuestId = 'openChannel';
            state.unlockAchievement('night_shift', 'Good Morning', 'Reconstruct all six night shift transmissions.');
        }
        const bonus = collected.length === 2 ? ' • Range upgraded' : collected.length === 4 ? ' • Sprint unlocked' : '';
        state.emit('toast', {
            title: 'THE NIGHT SHIFT  ' + progress + bonus,
            subtitle: '“' + signal.text + '”',
            color: '#ffce76',
        });
        state.save();
    }
}
