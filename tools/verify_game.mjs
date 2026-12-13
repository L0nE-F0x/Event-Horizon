#!/usr/bin/env node
/**
 * Event Horizon — Headless Chromium CDP End-to-End Playtest & Visual Capture Harness
 * Drives real browser navigation, real clicks, real keyboard presses, verifies state,
 * checks console/network errors, and captures full-viewport PNGs at 1280x720.
 */
import { startServer } from './serve.mjs';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';

const ROOT = path.resolve(process.argv[2] || '.');
const OUT_DIR = path.resolve(process.argv[3] || '/tmp/eh_captures');
fs.mkdirSync(OUT_DIR, { recursive: true });

class CDPClient {
    constructor(wsUrl) {
        this.ws = new WebSocket(wsUrl);
        this.id = 0;
        this.pending = new Map();
        this.events = [];
        this.consoleErrors = [];
        this.exceptions = [];
        this.failedRequests = [];
        this.urls = new Map();
    }

    async connect() {
        await new Promise((resolve, reject) => {
            this.ws.addEventListener('open', resolve);
            this.ws.addEventListener('error', reject);
        });
        this.ws.addEventListener('message', (ev) => {
            const msg = JSON.parse(ev.data);
            if (msg.id && this.pending.has(msg.id)) {
                const { resolve, reject } = this.pending.get(msg.id);
                this.pending.delete(msg.id);
                if (msg.error) reject(new Error(msg.error.message));
                else resolve(msg.result);
            } else if (msg.method) {
                if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
                    this.consoleErrors.push(msg.params.args.map(a => a.value || a.description).join(' '));
                } else if (msg.method === 'Runtime.exceptionThrown') {
                    this.exceptions.push(msg.params.exceptionDetails?.exception?.description || msg.params.exceptionDetails?.text || 'Unknown exception');
                } else if (msg.method === 'Network.requestWillBeSent') {
                    this.urls.set(msg.params.requestId, msg.params.request.url);
                } else if (msg.method === 'Network.loadingFailed') {
                    this.failedRequests.push(`${msg.params.errorText} (${msg.params.type}) ${this.urls.get(msg.params.requestId)}`);
                }
            }
        });
    }

    send(method, params = {}) {
        const id = ++this.id;
        return new Promise((resolve, reject) => {
            this.pending.set(id, { resolve, reject });
            this.ws.send(JSON.stringify({ id, method, params }));
        });
    }

    async evalJS(expression) {
        const res = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
        if (res.exceptionDetails) {
            throw new Error(`Eval error: ${res.exceptionDetails.exception?.description || res.exceptionDetails.text}`);
        }
        return res.result?.value;
    }

    async screenshot(name) {
        const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
        const file = path.join(OUT_DIR, `${name}.png`);
        fs.writeFileSync(file, Buffer.from(data, 'base64'));
        return file;
    }

    async pressKey(code, key, holdMs = 80) {
        await this.send('Input.dispatchKeyEvent', { type: 'keyDown', code, key, windowsVirtualKeyCode: key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0 });
        await sleep(holdMs);
        await this.send('Input.dispatchKeyEvent', { type: 'keyUp', code, key });
    }

    async clickSelector(selector) {
        const rect = await this.evalJS(`(() => {
            const el = document.querySelector(${JSON.stringify(selector)});
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
        })()`);
        if (!rect || rect.w === 0 || rect.h === 0) throw new Error(`Element not clickable: ${selector}`);
        await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: rect.x, y: rect.y });
        await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
        await sleep(40);
        await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect.x, y: rect.y, button: 'left', clickCount: 1 });
    }

    close() {
        try { this.ws.close(); } catch (_) {}
    }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
    const { server, port } = await startServer(ROOT);
    const url = `http://127.0.0.1:${port}/`;
    const debugPort = 9222 + Math.floor(Math.random() * 500);

    const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'eh-test-'));
    const chrome = spawn('chromium', [
        `--user-data-dir=${profile}`,
        '--headless=new',
        '--no-first-run',
        '--no-default-browser-check',
        `--remote-debugging-port=${debugPort}`,
        '--window-size=1280,720',
        '--no-sandbox',
        '--disable-gpu',
        '--disable-background-timer-throttling',
        '--disable-renderer-backgrounding',
        '--disable-background-networking',
        '--disable-extensions',
        '--autoplay-policy=user-gesture-required',
        '--disable-dev-shm-usage',
        'about:blank',
    ], { stdio: 'ignore' });

    try {
        // Wait for DevTools HTTP endpoint
        let pageWsUrl = null;
        for (let i = 0; i < 40; i++) {
            try {
                const res = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
                const list = await res.json();
                const page = list.find(t => t.type === 'page');
                if (page?.webSocketDebuggerUrl) {
                    pageWsUrl = page.webSocketDebuggerUrl;
                    break;
                }
            } catch (_) {}
            await sleep(150);
        }
        if (!pageWsUrl) throw new Error('Failed to connect to Chromium DevTools');

        const cdp = new CDPClient(pageWsUrl);
        await cdp.connect();
        await cdp.send('Page.enable');
        await cdp.send('Page.bringToFront');
        await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true });
        await cdp.send('Runtime.enable');
        await cdp.send('Network.enable');
        await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });

        await cdp.send('Page.navigate', { url });
        // Wait until all startup assets finish loading and boot veil hides
        let st = null;
        for (let i = 0; i < 60; i++) {
            st = await cdp.evalJS('window.__EH ? window.__EH.getState() : null');
            const veilHidden = await cdp.evalJS('document.getElementById("boot-veil")?.classList.contains("hidden")');
            if (st && veilHidden && st.loadedAssets === st.totalAssets) break;
            await sleep(200);
        }
        await sleep(300);

        const report = { checks: [], captures: {} };
        report.bootState = st;
        if (!st || st.loadedAssets !== st.totalAssets) {
            throw new Error(`Assets failed to load: ${JSON.stringify(st)}`);
        }
        if (!st.validation?.ok) {
            throw new Error(`Map validation failed: ${JSON.stringify(st.validation)}`);
        }

        // 1. Capture Title Screen
        report.captures.title = await cdp.screenshot('01_title_screen');
        report.checks.push({ name: 'Title Screen Cold Load', ok: st.phase === 'title', assets: `${st.loadedAssets}/${st.totalAssets}` });

        const titleArt = await cdp.evalJS(`(() => {
            const mark = document.querySelector('.game-title svg');
            return mark?.getBBox().width > 80 && mark.clientWidth > 250 &&
                document.querySelector('.title-backdrop')?.naturalWidth > 1000 &&
                document.querySelector('#btn-new-game.selected')?.offsetHeight > 0 &&
                document.fonts.check('700 16px Chakra');
        })()`);
        report.checks.push({ name: 'Rendered title mark, skyline, type and New Game selection', ok: !!titleArt });

        // 2. Click NEW GAME -> verify Habitation Pod 04
        await cdp.clickSelector('#btn-new-game');
        await sleep(900);
        const habState = await cdp.evalJS('window.__EH.getState()');
        report.captures.hab = await cdp.screenshot('02_hab_interior');
        report.checks.push({ name: 'Enter World -> Habitation Pod', ok: habState.phase === 'play' && habState.currentMap === 'hab', pos: habState.player });

        // 3. Real keyboard movement south out of Hab into The Compound!
        const startY = habState.player.y;
        await cdp.pressKey('KeyS', 's', 850);
        await sleep(450);
        const compState = await cdp.evalJS('window.__EH.getState()');
        report.captures.compound = await cdp.screenshot('03_compound_courtyard');
        report.checks.push({
            name: 'Real Input Walk & Door Transition to Compound',
            ok: compState.currentMap === 'world' && compState.player.y !== startY,
            fromMap: 'hab',
            toMap: compState.currentMap,
            pos: { x: +compState.player.x.toFixed(2), y: +compState.player.y.toFixed(2) },
        });

        // 4. Walk southeast to Elara (at comp.x+8=64.5, comp.y+8=84.5) & open Portrait Dialogue!
        await cdp.pressKey('KeyD', 'd', 680);
        await cdp.pressKey('KeyS', 's', 250);
        await sleep(180);
        await cdp.pressKey('KeyE', 'e', 80);
        await sleep(400);
        const dlgState = await cdp.evalJS('window.__EH.getState()');
        await cdp.pressKey('KeyE', 'e', 80);
        await sleep(180);
        await cdp.pressKey('KeyE', 'e', 80);
        await sleep(180);
        await cdp.pressKey('KeyE', 'e', 80);
        await sleep(250);
        report.captures.dialogue = await cdp.screenshot('04_portrait_dialogue');
        report.checks.push({ name: 'Portrait Dialogue & Choices', ok: dlgState.phase === 'dialogue' });
        if (dlgState.phase === 'dialogue') {
            await cdp.pressKey('Escape', 'Escape', 80);
            await sleep(200);
        }

        // 4b. Walk down Compound promenade right up to the Sealed South Wall & Pass-Through Gatehouse North Airlock!
        await cdp.evalJS('window.__EH.stageTeleport("world", 67.5, 91.5)');
        await sleep(300);
        report.captures.southGate = await cdp.screenshot('04b_compound_south_gate');

        // 4c. Walk straight SOUTH into Gatehouse North Airlock -> verify inside lived-in Gatehouse interior!
        await cdp.pressKey('KeyS', 's', 550);
        await sleep(400);
        const ghState = await cdp.evalJS('window.__EH.getState()');
        report.captures.gatehouseInterior = await cdp.screenshot('04c_gatehouse_interior');
        report.checks.push({
            name: 'Enter Pass-Through Gatehouse from North Courtyard',
            ok: ghState.currentMap === 'gatehouse',
            map: ghState.currentMap,
        });

        // 4d. Walk straight SOUTH through Gatehouse interior -> exit South Armored Blast Doors into Wasteland!
        await cdp.pressKey('KeyS', 's', 1350);
        await sleep(450);
        const exitState = await cdp.evalJS('window.__EH.getState()');
        report.captures.wastelandExit = await cdp.screenshot('04d_wasteland_exit');
        report.checks.push({
            name: 'Exit Gatehouse South Blast Doors into Wasteland',
            ok: exitState.currentMap === 'world' && exitState.player.y >= 95.5,
            pos: { x: +exitState.player.x.toFixed(2), y: +exitState.player.y.toFixed(2) },
        });

        // 5. Open PDA (Pack + Icons)
        await cdp.pressKey('KeyI', 'i', 80);
        await sleep(250);
        report.captures.pda = await cdp.screenshot('05_pda_pack');
        const packReady = await cdp.evalJS(`(() => {
            const pack = document.querySelector('#pda-body');
            const slot = pack.querySelector('button.pack-slot[aria-pressed=true]');
            return !!slot && pack.scrollWidth <= pack.clientWidth && document.fonts.check('24px Jersey') &&
                pack.querySelectorAll('.effects span').length === 3 &&
                pack.querySelector('.inspection strong').textContent === 'Ration Pack' &&
                getComputedStyle(pack.parentElement).borderImageSource.includes('chassis.svg');
        })()`);
        report.checks.push({ name: 'PDA renders the selected ration, its three effects and the terminal frame', ok: packReady });
        await cdp.pressKey('ArrowRight', 'ArrowRight');
        const statsOpen = await cdp.evalJS(`document.activeElement.dataset.tab === 'stats' &&
            document.querySelectorAll('#pda-body [data-up-stat]').length === 4`);
        report.captures.stats = await cdp.screenshot('05b_pda_stats');
        await cdp.pressKey('ArrowLeft', 'ArrowLeft');
        const packActive = await cdp.evalJS("document.activeElement.dataset.tab === 'items'");
        report.checks.push({ name: 'PDA arrows change tabs and retain keyboard focus', ok: statsOpen && packActive });
        await cdp.clickSelector('[data-use-item="Ration Pack"]');
        const emptyPack = await cdp.evalJS(`document.querySelector('.inspection strong').textContent === 'Empty pack' &&
            !document.querySelector('#pda-body [data-use-item], button.pack-slot') &&
            document.activeElement.dataset.tab === 'items'`);
        report.checks.push({ name: 'Last ration clears the slot, action and selection', ok: emptyPack });
        await cdp.pressKey('KeyI', 'i', 80);
        await sleep(200);

        // 6. Open World Map
        await cdp.pressKey('KeyM', 'm', 80);
        await sleep(300);
        report.captures.worldmap = await cdp.screenshot('06_world_map');
        await cdp.pressKey('KeyM', 'm', 80);
        await sleep(200);

        // 7. Stage to Nexus-7 (Bazaar), Neon Cantina Interior, Heavenfall Dropship & Sunken Chapel!
        await cdp.evalJS('window.__EH.stageTeleport("world", 104, 102)');
        await sleep(400);
        report.captures.nexus7 = await cdp.screenshot('07_nexus7_city');

        await cdp.evalJS('window.__EH.stageTeleport("cantina", 5, 5)');
        await sleep(350);
        report.captures.cantina = await cdp.screenshot('07b_cantina_interior');

        await cdp.evalJS('window.__EH.stageTeleport("world", 160, 42)');
        await sleep(350);
        report.captures.heavenfall = await cdp.screenshot('07c_heavenfall_dropship');

        await cdp.evalJS('window.__EH.stageTeleport("world", 78, 160)');
        await sleep(350);
        report.captures.sunkenChapel = await cdp.screenshot('07d_sunken_chapel');

        // 8. Stage to Corrupted Drone fight & fire Plasma Sidearm + Cyber-Dash!
        await cdp.evalJS('window.__EH.stageTeleport("world", 85, 112)');
        await sleep(250);
        await cdp.pressKey('KeyD', 'd', 150);
        await cdp.pressKey('KeyF', 'f', 80);
        await sleep(180);
        await cdp.pressKey('KeyF', 'f', 80);
        await sleep(160);
        report.captures.combat = await cdp.screenshot('08_realtime_combat');

        // 9. Test Pause -> Field Manual (Controls modal) & Zero-HUD toggle [H]
        await cdp.pressKey('KeyP', 'p', 80);
        await sleep(200);
        report.captures.pause = await cdp.screenshot('08b_pause');
        await cdp.clickSelector('#pause-settings');
        await sleep(150);
        report.captures.settings = await cdp.screenshot('08c_settings');
        const hasControls = await cdp.evalJS(`document.querySelectorAll('#settings-form [data-setting]').length === 12
            && document.querySelectorAll('#settings-form section').length === 4`);
        await cdp.clickSelector('#settings-close');
        report.checks.push({ name: 'Settings groups include all controls and close back to pause',
            ok: hasControls && await cdp.evalJS("document.activeElement.id === 'pause-resume'") });
        await cdp.clickSelector('#pause-controls');
        await sleep(200);
        const ctrlVisible = await cdp.evalJS('!document.getElementById("controls-modal").classList.contains("hidden")');
        report.checks.push({ name: 'Pause -> Field Manual Works', ok: ctrlVisible });
        await cdp.clickSelector('#controls-close');
        await sleep(150);
        await cdp.clickSelector('#pause-resume');
        await sleep(150);

        await cdp.pressKey('KeyH', 'h', 80);
        await sleep(150);
        const hudHidden = await cdp.evalJS('document.getElementById("hud-layer").classList.contains("hidden")');
        report.checks.push({ name: 'Zero-HUD Toggle [H]', ok: hudHidden });
        await cdp.pressKey('KeyH', 'h', 80);
        await sleep(150);

        // 9b. Controller B (dash) must never freeze the frame loop (it used to recurse forever)
        await cdp.evalJS(`(() => {
            const btn = (p) => ({ pressed: p, value: p ? 1 : 0 });
            window.__fakePad = { index: 0, connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 16 }, () => btn(false)) };
            navigator.getGamepads = () => [window.__fakePad];
            window.__fakePad.buttons[1] = btn(true);
        })()`);
        await sleep(250);
        await cdp.evalJS('window.__fakePad.buttons[1] = { pressed: false, value: 0 }');
        const beforePad = await cdp.evalJS('window.__EH.getState().player');
        await cdp.pressKey('KeyD', 'd', 400);
        await sleep(150);
        const afterPad = await cdp.evalJS('window.__EH.getState().player');
        await cdp.evalJS('navigator.getGamepads = () => []');
        report.checks.push({ name: 'Controller B Press Keeps Game Running', ok: Math.abs(afterPad.x - beforePad.x) > 0.3, moved: +(afterPad.x - beforePad.x).toFixed(2) });

        // 9c. Arriving at Central Node's fast-travel point lands on solid ground (it used to be the river)
        await cdp.evalJS('window.__EH.stageTeleport("world", 132, 70)');
        await sleep(400);
        const cnLand = await cdp.evalJS('window.__EH.getState().player');
        await cdp.pressKey('KeyA', 'a', 350);
        await sleep(150);
        const cnMoved = await cdp.evalJS('window.__EH.getState().player');
        report.checks.push({ name: 'Central Node Arrival On Solid Ground', ok: Math.abs(cnMoved.x - cnLand.x) > 0.3, landed: { x: cnLand.x, y: cnLand.y } });

        // 10. Stage to NODE ZERO -> verify NODE ZERO is visible, interactable, and shows endings!
        await cdp.evalJS('window.__EH.stageTeleport("nodeZero", 5, 4)');
        await sleep(350);
        await cdp.pressKey('KeyW', 'w', 120);
        await sleep(150);
        await cdp.pressKey('KeyE', 'e', 80);
        await sleep(200);
        const readChoices = async (want) => {
            let texts = [];
            for (let step = 0; step < 8; step++) {
                texts = await cdp.evalJS('[...document.querySelectorAll(".dlg-choice-btn")].map(b => b.textContent)');
                if (texts.length >= want) break;
                await cdp.pressKey('KeyE', 'e', 80);
                await sleep(180);
            }
            return texts;
        };
        // Without the Optical Data Core delivered, faction endings stay sealed
        const sealed = await readChoices(3);
        report.checks.push({
            name: 'NODE ZERO Seals Faction Endings Without the Core',
            ok: sealed.length >= 3 && !sealed.some(t => t.includes('[Cult]') || t.includes('[Resistance]')),
            choices: sealed,
        });
        await cdp.pressKey('Escape', 'Escape', 80);
        await sleep(200);
        // Deliver the Core to the Cult (staged) -> the Cult ending opens
        await cdp.evalJS('window.__EH.stageFlag("core_delivered_to", "cult")');
        await cdp.pressKey('KeyE', 'e', 80);
        await sleep(200);
        const opened = await readChoices(4);
        report.captures.nodeZero = await cdp.screenshot('09_node_zero_endings');
        report.checks.push({
            name: 'NODE ZERO Reachable & Endings Shown',
            ok: opened.length >= 4 && opened.some(t => t.includes('[Cult]')) && !opened.some(t => t.includes('[Resistance]')),
            choiceCount: opened.length,
        });

        // Select ending #1 -> capture Ending Epilogue!
        await cdp.pressKey('Digit1', '1', 80);
        await sleep(450);
        const endVisible = await cdp.evalJS('!document.getElementById("end-modal").classList.contains("hidden")');
        report.captures.ending = await cdp.screenshot('10_ending_epilogue');
        report.checks.push({ name: 'Ending Epilogue Triggered Cleanly', ok: endVisible });

        // Begin another run through the real menu. The existing save must be
        // protected until the user explicitly chooses the destructive action.
        const state = () => cdp.evalJS('window.__EH.getState()');
        const click = selector => cdp.clickSelector(selector);
        const key = (code, value) => cdp.pressKey(code, value, 65);
        const visible = selector => cdp.evalJS(`!!document.querySelector(${JSON.stringify(selector)})?.offsetWidth`);
        await click('#end-title');
        await click('#btn-endings');
        const gallery = await cdp.evalJS('document.querySelectorAll("#archive-list .recovered").length');
        await click('#archive-close');
        report.checks.push({ name: 'Ending archive retains one epilogue and the live checkpoint', ok: gallery === 1 && await visible('#btn-continue') });
        await click('#btn-continue');
        await key('KeyP', 'p');
        await click('#pause-exit');
        await key('ArrowDown', 'ArrowDown');
        const arrowSelectedNew = await cdp.evalJS("document.activeElement.id === 'btn-new-game'");
        await click('#btn-new-game');
        const confirmed = await visible('#new-modal');
        await click('#new-cancel');
        report.checks.push({ name: 'Keyboard navigation and overwrite guard', ok: arrowSelectedNew && confirmed && await visible('#btn-continue') });
        await click('#btn-soundtrack');
        await click('[data-track="desert"]');
        await sleep(650);
        const preview = (await state()).audio;
        report.checks.push({ name: 'Soundtrack preview streams the selected recording', preview, ok: preview.music === 'desert' && preview.musicPlaying === 1 });
        await key('Escape', 'Escape');
        await click('#btn-new-game');
        await click('#new-accept');
        await sleep(450);
        const fresh = await state();
        await key('KeyR', 'r');
        await sleep(250);
        report.captures.scan = await cdp.screenshot('11_scan');
        const firstScan = await state();
        await key('KeyR', 'r');
        const secondScan = await state();
        report.checks.push({
            name: 'First scan awards one transmission and respects cooldown',
            xp: [fresh.xp, firstScan.xp, secondScan.xp],
            seconds: [firstScan.scan.cooldown, secondScan.scan.cooldown],
            ok: fresh.signals.length === 0 && firstScan.signals.join() === 'hab' &&
                firstScan.xp === fresh.xp + 30 && secondScan.xp === firstScan.xp &&
                secondScan.scan.cooldown < firstScan.scan.cooldown && secondScan.scan.cooldown > 0,
        });
        await key('KeyI', 'i');
        await click('[data-tab="signals"]');
        report.captures.signals = await cdp.screenshot('12_signals');
        await click('#pin-tape');
        await key('KeyM', 'm');
        await click('#worldmap-canvas');
        const pinned = await state();
        report.captures.waypoint = await cdp.screenshot('13_waypoint');
        await click('#clear-pin');
        const restored = await state();
        await key('KeyM', 'm');
        report.checks.push({
            name: 'Map tap plots a route and clearing it restores tracked signal',
            ok: !!pinned.navigation.pin && pinned.navigation.steps > 0 && !restored.navigation.pin &&
                restored.quest === 'nightShift' && restored.navigation.steps > 0 && restored.navigation.local.y === 8.5,
        });

        // Stage only travel. Every recovery, including the new ending, goes
        // through gameplay inputs. Reload with half the tapes still missing.
        const stages = [['world', 73, 102], ['cantina', 5, 5], ['echoDriftArchive', 4, 4],
            ['heavenfall', 5, 5], ['observatory', 5, 5]];
        const recovered = [];
        for (const [map, x, y] of stages) {
            await cdp.evalJS(`window.__EH.stageTeleport("${map}", ${x}, ${y})`);
            await sleep(140);
            await key('KeyR', 'r');
            const current = await state();
            recovered.push(current);
            if (map === 'cantina') {
                await cdp.send('Page.reload', { ignoreCache: true });
                await sleep(300);
                for (let i = 0; i < 50 && !await visible('#btn-continue'); i++) await sleep(100);
                await click('#btn-continue');
                await sleep(300);
                const resumed = await state();
                report.checks.push({ name: 'Resume retains tapes, XP and quest', ok: resumed.currentMap === 'cantina' &&
                    resumed.signals.length === 3 && resumed.xp === current.xp && resumed.quest === 'nightShift' });
            }
        }
        const complete = recovered.at(-1);
        report.checks.push({ name: 'Wideband, Slipstream and final quest handoff',
            ok: recovered.every((s, i) => s.signals.length === i + 2) && recovered[0].scan.radius === 14 &&
                recovered[2].scan.stride === 1.3 && complete.quest === 'openChannel' });
        await cdp.evalJS('window.__EH.stageTeleport("nodeZero", 5, 4)');
        await sleep(180);
        await key('KeyE', 'e');
        const choices = await readChoices(4);
        const channel = choices.findIndex(t => t.includes('[The Night Shift]'));
        if (channel >= 0) await key('Digit' + (channel + 1), String(channel + 1));
        await sleep(200);
        const ending = await cdp.evalJS('document.querySelector("#end-modal .end-title")?.textContent');
        report.captures.openChannel = await cdp.screenshot('14_open_channel');
        report.checks.push({ name: 'Open Channel requires all six tapes', ok: !sealed.some(t => t.includes('[The Night Shift]')) &&
            channel >= 0 && ending === 'OPEN CHANNEL' && await visible('#end-modal') });

        report.consoleErrors = cdp.consoleErrors;
        report.exceptions = cdp.exceptions;
        report.failedRequests = cdp.failedRequests;
        report.allPassed = report.checks.every(c => c.ok) && cdp.consoleErrors.length === 0 && cdp.exceptions.length === 0 && cdp.failedRequests.length === 0;

        console.log(JSON.stringify(report, null, 2));
        cdp.close();
        if (!report.allPassed) process.exitCode = 1;
    } finally {
        const stopped = new Promise(resolve => chrome.once('exit', resolve));
        chrome.kill('SIGKILL');
        if (chrome.exitCode === null && !chrome.signalCode) await stopped;
        server.close();
        fs.rmSync(profile, { recursive: true, force: true, maxRetries: 4 });
    }
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
