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
        this.actionCallbacks = new Map();

        this._bindWindowEvents();
        this._bindTouchControls();
    }

    onAction(action, fn) {
        if (!this.actionCallbacks.has(action)) this.actionCallbacks.set(action, new Set());
        this.actionCallbacks.get(action).add(fn);
    }

    _fireAction(action) {
        this.justPressed.add(action);
        const cbs = this.actionCallbacks.get(action);
        if (cbs) {
            for (const fn of cbs) fn(action);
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
            if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA')) return;
            this.device = 'keyboard';
            const firstPress = !this.keysDown.has(e.code);
            this.keysDown.add(e.code);

            // Number keys 1-8 for dialogue choices
            if (firstPress && e.code.startsWith('Digit')) {
                const n = Number(e.code.slice(5));
                if (n >= 1 && n <= 8) this._fireAction(`choice_${n}`);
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
            if (e.button === 0) {
                this.mouse.left = true;
                this.mouse.justLeft = true;
                this._fireAction('attack');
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
                this._fireAction('pause');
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

    pollGamepad() {
        if (!navigator.getGamepads) return { x: 0, y: 0 };
        const pads = navigator.getGamepads();
        let pad = this.gamepadIndex !== null ? pads[this.gamepadIndex] : null;
        if (!pad) {
            for (const p of pads) {
                if (p && p.connected) { pad = p; this.gamepadIndex = p.index; break; }
            }
        }
        if (!pad) return { x: 0, y: 0 };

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

        // Standard Gamepad mapping: 0=A(interact), 1=B(dash), 2=X(attack), 3=Y(gadget), 8=Back(map), 9=Start(pause)
        const map = { 0: 'interact', 1: 'dash', 2: 'attack', 3: 'gadget', 4: 'inventory', 5: 'journal', 8: 'map', 9: 'pause' };
        for (const [idxStr, act] of Object.entries(map)) {
            const idx = Number(idxStr);
            const pressed = !!pad.buttons[idx]?.pressed;
            const prev = !!this._prevPadButtons[idx];
            if (pressed && !prev) {
                this.device = 'gamepad';
                this._fireAction(act);
            }
            this._prevPadButtons[idx] = pressed;
        }
        return { x: gx, y: gy };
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

        const padVec = this.pollGamepad();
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
