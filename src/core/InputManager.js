// ============================================================
// Event Horizon — Unified Input Manager (Keyboard, Mouse, Gamepad, Touch)
// Zero dropped releases, single action map, device auto-detection
// ============================================================

export class InputManager {
    constructor(canvas, state) {
        this.canvas = canvas;
        this.state = state;
        this.keysDown = new Set();
        this.justPressed = new Set();
        this.mouse = { x: 0, y: 0, worldX: 0, worldY: 0, left: false, right: false, justLeft: false, justRight: false, active: false };
        this.touchVec = { x: 0, y: 0 };
        this.device = 'keyboard'; // 'keyboard' | 'gamepad' | 'touch'
        this.gamepadIndex = null;
        this._prevPadButtons = [];
        this._prevStickNav = 0;
        this.padVec = { x: 0, y: 0 };
        this.actionCallbacks = new Map();

        this._bindWindowEvents();
        this._bindTouchControls();
    }

    onAction(action, fn) {
        if (!this.actionCallbacks.has(action)) this.actionCallbacks.set(action, new Set());
        this.actionCallbacks.get(action).add(fn);
    }

    _fireAction(action, info = null) {
        this.justPressed.add(action);
        const cbs = this.actionCallbacks.get(action);
        if (cbs) {
            for (const fn of cbs) {
                // One failing handler must never take input (or the frame) down with it
                try { fn(action, info); } catch (err) { console.error(`[Input] '${action}' handler failed:`, err); }
            }
        }
    }

    _codeToAction(code) {
        const b = this.state.settings.bindings;
        for (const [act, bound] of Object.entries(b)) {
            if (bound === code) return act;
        }
        // Standard fallback aliases so arrows, Enter, Space, Escape always feel natural
        if (code === 'ArrowUp') return 'up';
        if (code === 'ArrowDown') return 'down';
        if (code === 'ArrowLeft') return 'left';
        if (code === 'ArrowRight') return 'right';
        if (code === 'Space') return 'interact';
        if (code === 'Escape') return 'pause';
        if (code === 'ShiftRight') return 'dash';
        return null;
    }

    _bindWindowEvents() {
        window.addEventListener('keydown', (e) => {
            if (e.defaultPrevented) return;
            const tag = e.target?.tagName;
            if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') {
                // Escape still closes menus while a settings control has focus
                if (e.code !== 'Escape') return;
                e.target.blur();
            }
            // A focused menu button answers Enter/Space natively; never double-fire game actions
            if ((e.code === 'Enter' || e.code === 'Space') && tag === 'BUTTON' && e.target.offsetParent !== null) return;
            this.device = 'keyboard';
            const firstPress = !this.keysDown.has(e.code);
            this.keysDown.add(e.code);

            // Number keys 1-9 and 0 for dialogue choices
            if (firstPress && e.code.startsWith('Digit')) {
                const n = Number(e.code.slice(5));
                if (n >= 0 && n <= 9) this._fireAction(`choice_${n || 10}`);
            }
            if (firstPress && e.code === 'Enter') {
                this._fireAction('confirm');
            }

            const action = this._codeToAction(e.code);
            if (action) {
                if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
                    e.preventDefault();
                }
                if (firstPress) this._fireAction(action);
            }
        });

        window.addEventListener('keyup', (e) => {
            this.keysDown.delete(e.code);
        });

        window.addEventListener('pointerdown', e => {
            this.device = e.pointerType === 'touch' ? 'touch' : 'keyboard';
        }, true);

        // Listen for pointer release on WINDOW (not canvas) so releases over overlays never get stuck
        window.addEventListener('pointerup', (e) => {
            if (e.button === 0) this.mouse.left = false;
            if (e.button === 2) this.mouse.right = false;
        });

        window.addEventListener('pointercancel', () => this.clearHeld());
        window.addEventListener('blur', () => this.clearHeld());
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) this.clearHeld();
        });

        this.canvas.addEventListener('pointermove', (e) => {
            const r = this.canvas.getBoundingClientRect();
            this.mouse.x = e.clientX - r.left;
            this.mouse.y = e.clientY - r.top;
            this.mouse.active = true;
            this.mouse.lastMoveTs = performance.now();
            if (e.pointerType === 'mouse') this.device = 'keyboard';
        });

        this.canvas.addEventListener('pointerdown', (e) => {
            if (e.pointerType === 'touch') {
                this.device = 'touch';
                return;
            }
            this.device = 'keyboard';
            const r = this.canvas.getBoundingClientRect();
            this.mouse.x = e.clientX - r.left;
            this.mouse.y = e.clientY - r.top;
            this.mouse.active = true;
            this.mouse.lastMoveTs = performance.now();
            if (e.button === 0) {
                this.mouse.left = true;
                this.mouse.justLeft = true;
                this._fireAction('attack', { source: 'mouse' });
            } else if (e.button === 2) {
                this.mouse.right = true;
                this.mouse.justRight = true;
                this._fireAction('dash');
            }
        });

        this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

        window.addEventListener('gamepadconnected', (e) => {
            this.gamepadIndex = e.gamepad.index;
        });
        window.addEventListener('gamepaddisconnected', (e) => {
            if (this.gamepadIndex === e.gamepad.index) {
                this.gamepadIndex = null;
                this._prevPadButtons = [];
                this.padVec = { x: 0, y: 0 };
                this._fireAction('pad_disconnect');
            }
        });
    }

    _bindTouchControls() {
        const zone = document.getElementById('touch-joystick');
        const thumb = document.getElementById('touch-thumb');
        if (zone && thumb) {
            let activeId = null;
            let originX = 0, originY = 0;
            const maxR = 44;

            const updateJoy = (cx, cy) => {
                const dx = cx - originX;
                const dy = cy - originY;
                const dist = Math.hypot(dx, dy);
                if (dist < 8) {
                    this.touchVec.x = 0;
                    this.touchVec.y = 0;
                    thumb.style.transform = 'translate(-50%, -50%)';
                    return;
                }
                const clamped = Math.min(dist, maxR);
                const nx = dx / dist;
                const ny = dy / dist;
                this.touchVec.x = nx * (clamped / maxR);
                this.touchVec.y = ny * (clamped / maxR);
                thumb.style.transform = `translate(calc(-50% + ${nx * clamped}px), calc(-50% + ${ny * clamped}px))`;
            };

            zone.addEventListener('pointerdown', (e) => {
                e.preventDefault();
                this.device = 'touch';
                activeId = e.pointerId;
                zone.setPointerCapture?.(e.pointerId);
                const rect = zone.getBoundingClientRect();
                originX = rect.left + rect.width / 2;
                originY = rect.top + rect.height / 2;
                updateJoy(e.clientX, e.clientY);
            });
            zone.addEventListener('pointermove', (e) => {
                if (e.pointerId !== activeId) return;
                e.preventDefault();
                updateJoy(e.clientX, e.clientY);
            });
            const endJoy = (e) => {
                if (e.pointerId !== activeId) return;
                activeId = null;
                this.touchVec.x = 0;
                this.touchVec.y = 0;
                thumb.style.transform = 'translate(-50%, -50%)';
            };
            zone.addEventListener('pointerup', endJoy);
            zone.addEventListener('pointercancel', endJoy);
        }

        const bindBtn = (id, action) => {
            const el = document.getElementById(id);
            if (!el) return;
            el.addEventListener('pointerdown', (e) => {
                e.preventDefault();
                e.stopPropagation();
                this.device = 'touch';
                this._fireAction(action);
            });
        };
        bindBtn('touch-btn-interact', 'interact');
        bindBtn('touch-btn-attack', 'attack');
        bindBtn('touch-btn-dash', 'dash');
        bindBtn('touch-btn-gadget', 'gadget');
    }

    clearHeld() {
        this.keysDown.clear();
        this.mouse.left = false;
        this.mouse.right = false;
        this.touchVec.x = 0;
        this.touchVec.y = 0;
    }

    isActionDown(action) {
        const b = this.state.settings.bindings;
        if (b[action] && this.keysDown.has(b[action])) return true;
        if (action === 'up' && this.keysDown.has('ArrowUp')) return true;
        if (action === 'down' && this.keysDown.has('ArrowDown')) return true;
        if (action === 'left' && this.keysDown.has('ArrowLeft')) return true;
        if (action === 'right' && this.keysDown.has('ArrowRight')) return true;
        if (action === 'attack' && this.mouse.left) return true;
        return false;
    }

    /**
     * Polls the gamepad once per frame (called from the main loop, on every screen,
     * so a controller can drive menus and dialogue too). Button state is recorded
     * before any action fires, so a handler that reads input can never re-trigger it.
     */
    updateGamepad() {
        this.padVec = { x: 0, y: 0 };
        if (!navigator.getGamepads) return;
        const pads = navigator.getGamepads();
        let pad = this.gamepadIndex !== null ? pads[this.gamepadIndex] : null;
        if (!pad) {
            for (const p of pads) {
                if (p && p.connected) { pad = p; this.gamepadIndex = p.index; break; }
            }
        }
        if (!pad) return;

        let gx = pad.axes[0] || 0;
        let gy = pad.axes[1] || 0;
        const mag = Math.hypot(gx, gy);
        if (mag < 0.18) { gx = 0; gy = 0; }
        else {
            this.device = 'gamepad';
            const scaled = Math.min(1, (mag - 0.18) / 0.82);
            gx = (gx / mag) * scaled;
            gy = (gy / mag) * scaled;
        }
        this.padVec = { x: gx, y: gy };

        // Standard mapping: 0=A interact/select, 1=B dash/back, 2=X attack, 3=Y gadget,
        // 4/5 bumpers PDA/journal, 8=Back map, 9=Start pause, 12-15 D-pad menu navigation
        const map = {
            0: 'interact', 1: 'pad_b', 2: 'attack', 3: 'gadget', 4: 'inventory', 5: 'journal', 7: 'scan',
            8: 'map', 9: 'pause', 12: 'nav_up', 13: 'nav_down', 14: 'nav_left', 15: 'nav_right',
        };
        const fired = [];
        for (const [idxStr, act] of Object.entries(map)) {
            const idx = Number(idxStr);
            const pressed = !!pad.buttons[idx]?.pressed;
            const prev = !!this._prevPadButtons[idx];
            this._prevPadButtons[idx] = pressed;
            if (pressed && !prev) fired.push(act);
        }
        // Stick flicks also step through menus (edge-triggered, no auto-repeat)
        const stickNav = gy < -0.6 ? -1 : gy > 0.6 ? 1 : 0;
        if (stickNav !== 0 && stickNav !== this._prevStickNav) fired.push(stickNav < 0 ? 'nav_up_stick' : 'nav_down_stick');
        this._prevStickNav = stickNav;

        for (const act of fired) {
            this.device = 'gamepad';
            this._fireAction(act, { source: 'gamepad' });
        }
    }

    getMoveVector() {
        let vx = 0, vy = 0;
        if (this.isActionDown('left')) vx -= 1;
        if (this.isActionDown('right')) vx += 1;
        if (this.isActionDown('up')) vy -= 1;
        if (this.isActionDown('down')) vy += 1;

        if (vx === 0 && vy === 0 && (this.touchVec.x !== 0 || this.touchVec.y !== 0)) {
            vx = this.touchVec.x;
            vy = this.touchVec.y;
        }

        const padVec = this.padVec;
        if (vx === 0 && vy === 0 && (padVec.x !== 0 || padVec.y !== 0)) {
            vx = padVec.x;
            vy = padVec.y;
        }

        const mag = Math.hypot(vx, vy);
        if (mag > 1) {
            vx /= mag;
            vy /= mag;
        }
        return { x: vx, y: vy };
    }

    endFrame() {
        this.justPressed.clear();
        this.mouse.justLeft = false;
        this.mouse.justRight = false;
    }
}
