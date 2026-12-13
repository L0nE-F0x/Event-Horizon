// ============================================================
// Event Horizon — Front-End UI Manager (Title Scene, HUD, Portrait
// Dialogue, Pause, Schema Settings, World Map, Game Over & Endings)
// ============================================================
import { GAME_VERSION, SETTINGS_SCHEMA, SHARD_GOAL } from '../config/constants.js';
import { ENDINGS } from '../lore/Endings.js';
import { pixelIcon } from './PixelIcon.js';
import { PORTRAITS } from '../lore/LoreData.js';

export class UIManager {
    constructor(state, audio, pda, mapOverlay, callbacks) {
        this.state = state;
        this.audio = audio;
        this.pda = pda;
        this.mapOverlay = mapOverlay;
        this.cb = callbacks;

        // DOM references
        this.bootVeil = document.getElementById('boot-veil');
        this.bootFill = document.getElementById('boot-bar-fill');
        this.bootPct = document.getElementById('boot-pct');
        this.titleScreen = document.getElementById('title-screen');
        this.hudLayer = document.getElementById('hud-layer');
        this.pauseModal = document.getElementById('pause-modal');
        this.settingsModal = document.getElementById('settings-modal');
        this.controlsModal = document.getElementById('controls-modal');
        this.worldMapModal = document.getElementById('worldmap-modal');
        this.dialogueBox = document.getElementById('dialogue-box');
        this.endModal = document.getElementById('end-modal');
        this.toastStack = document.getElementById('toast-stack');
        this.hurtVignette = document.getElementById('hurt-vignette');
        this.fpsBadge = document.getElementById('fps-badge');

        // Dialogue runtime state (wall-clock typewriter!)
        this.dialogue = null;
        this.paused = false;
        this.inWorld = false;
        this._hudCache = {};

        document.body.classList.toggle('calm-mode', !!this.state.settings.reducedMotion);
        for (const element of document.querySelectorAll('[data-icon]')) {
            element.insertAdjacentHTML('afterbegin', pixelIcon(element.dataset.icon));
        }
        this._bindTitle();
        this._bindButtons();
        this._buildSettingsForm();
    }

    _bindTitle() {
        const byId = id => document.getElementById(id);
        this.soundtrack = byId('soundtrack-modal');
        this.archive = byId('archive-modal');
        byId('btn-endings').onclick = () => {
            this.audio.play('ui_click');
            const entries = Object.entries(ENDINGS);
            byId('archive-list').innerHTML = entries.map(([id, e], i) => {
                const found = this.state.endings.has(id);
                return `<article class="tape ${found ? 'recovered' : ''}" tabindex="0">
                    <strong>0${i+1} &nbsp; ${found ? e.title : 'Undiscovered'}</strong>
                    <p>${found ? e.text : e.hint}</p>
                </article>`;
            }).join('');
            this.archive.classList.remove('hidden');
            byId('archive-close').focus();
        };
        byId('archive-close').onclick = () => this.togglePause();
        this.confirmNew = byId('new-modal');
        this.titleScreen.querySelector('.title-version').textContent = 'v' + GAME_VERSION;
        const fullscreen = byId('title-fullscreen');
        fullscreen.hidden = !document.fullscreenEnabled;
        document.addEventListener('fullscreenchange', () => {
            fullscreen.title = document.fullscreenElement ? 'Exit fullscreen' : 'Enter fullscreen';
            fullscreen.setAttribute('aria-label', fullscreen.title);
        });
        fullscreen.addEventListener('click', async () => {
            try {
                if (document.fullscreenElement) await document.exitFullscreen();
                else await document.documentElement.requestFullscreen();
            } catch {
                this.showToast('FULLSCREEN UNAVAILABLE', 'The browser blocked fullscreen mode.', '#f5b942');
            }
        });

        const toggleMute = () => {
            this.state.settings.muted = !this.state.settings.muted;
            this.state.saveSettings();
            this.audio.unlock();
            this.applySettingsUI();
            this.audio.play('ui_click');
        };
        byId('title-mute').addEventListener('click', toggleMute);
        byId('track-mute').addEventListener('click', toggleMute);
        this._syncMute();

        // Arrow keys move through the active layer, including settings rows.
        window.addEventListener('keydown', e => {
            const root = this._topMenuRoot();
            if (!root) return;
            if (root === this.pda.pdaEl && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
                if (this.pda.stepSelection(e.key === 'ArrowLeft' ? -1 : 1)) e.preventDefault();
                return;
            }
            if (!['Tab', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
            e.preventDefault();

            this.navigateMenu(e.key === 'ArrowUp' || e.shiftKey ? -1 : 1);
        }, true);
        this.titleScreen.addEventListener('pointermove', e => {
            const b = e.target.closest('.start-btn');
            if (b && b !== document.activeElement && e.pointerType === 'mouse') b.focus();
        });
        this.titleScreen.addEventListener('focusin', e => {
            if (e.target.matches('.start-btn')) this._selectTitleButton(e.target);
        });
        byId('new-cancel').onclick = () => this.togglePause();
        byId('new-accept').onclick = () => {
            this.confirmNew.classList.add('hidden');
            this.cb.onStartGame(false);
        };

        const tracks = [
            ['title', 'Event Horizon'], ['interior', 'Habitation Pod 04'],
            ['settlement', 'Nexus-7'], ['wilds', 'Outer Wilds'],
            ['desert', 'Western Dust'], ['swamp', 'Southern Swamp'],
            ['anomaly', 'Anomaly Belt'], ['combat', 'Hostile Contact'],
        ];
        const list = byId('track-list');
        for (const [i, [key, title]] of tracks.entries()) {
            const btn = document.createElement('button');
            btn.className = 'menu-btn menu-btn-secondary';
            btn.innerHTML = '<span>0' + (i + 1) + ' &nbsp; ' + title + '</span><span></span>';
            btn.onclick = () => {
                this.audio.play('ui_click');
                this.audio.previewTrack(key);
                this.updateSoundtrack();
            };
            btn.dataset.track = key;
            list.append(btn);
        }
        byId('btn-soundtrack').onclick = () => {
            this.audio.unlock();
            this.audio.play('ui_click');
            this.audio.setZone('title');
            this.soundtrack.classList.remove('hidden');
            this.updateSoundtrack();
            list.firstElementChild.focus();
        };
        byId('soundtrack-close').onclick = () => this.togglePause();
    }

    _selectTitleButton(button) {
        this.titleScreen.querySelector('.start-btn.selected')?.classList.remove('selected');
        this.lastTitleButton = button;
        button.classList.add('selected');
    }

    updateSoundtrack() {
        if (this.soundtrack.classList.contains('hidden')) return;
        const track = this.audio.musicTrack;
        const format = sec => Math.floor(sec / 60) + ':' + String(Math.floor(sec % 60)).padStart(2, '0');
        for (const btn of this.soundtrack.querySelectorAll('[data-track]')) {
            const meta = this.audio.manifest?.music?.[btn.dataset.track];
            const playing = track === btn.dataset.track;
            const text = playing ? '▶' : meta ? format(Math.round(meta.sec)) : '–';
            if (btn.lastElementChild.textContent !== text) btn.lastElementChild.textContent = text;
            if (btn.getAttribute('aria-pressed') !== String(playing)) btn.setAttribute('aria-pressed', playing);
        }
        const status = document.getElementById('track-status');
        const text = !this.audio.ctx ? 'Audio unavailable' :
            this.audio.muted ? 'Audio muted' :
            !this.audio.mediaMusicOk || this.audio.manifestState === 'failed' ? 'Offline synth active' :
            track ? format(this.audio.musicVoices[0]?.el.currentTime || 0) + ' / ' + format(Math.round(this.audio.manifest.music[track].sec)) :
            'Tuning in…';
        if (status.textContent !== text) status.textContent = text;
    }

    _syncMute() {
        const btn = document.getElementById('title-mute');
        const muted = this.state.settings.muted;
        btn.title = muted ? 'Unmute audio' : 'Mute audio';
        btn.setAttribute('aria-pressed', muted);
        document.getElementById('track-mute').textContent = muted ? 'UNMUTE' : 'MUTE';
    }

    _confirmRestart() {
        if (!this.state.hasSave()) return this.cb.onStartGame(false);
        this.confirmNew.classList.remove('hidden');
        document.getElementById('new-cancel').focus();
    }

    _bindButtons() {
        const hover = (el) => el?.addEventListener('mouseenter', () => this.audio.play('ui_hover'));

        const btnContinue = document.getElementById('btn-continue');
        const btnNew = document.getElementById('btn-new-game');
        const btnSettingsTitle = document.getElementById('btn-title-settings');
        const btnControlsTitle = document.getElementById('btn-title-controls');
        const btnDeleteSave = document.getElementById('btn-delete-save');

        this.titleScreen.querySelectorAll('button').forEach(hover);
        document.addEventListener('pointerover', e => {
            const btn = e.target.closest('.modal-backdrop button, .dlg-choice-btn, .hud-pill-btn');
            if (btn && !btn.disabled && e.pointerType === 'mouse' && !btn.contains(e.relatedTarget)) this.audio.play('ui_hover');
        });

        btnContinue?.addEventListener('click', () => {
            this.audio.unlock();
            this.audio.play('ui_click');
            this.cb.onStartGame(true);
        });
        btnNew?.addEventListener('click', () => {
            this.audio.unlock();
            this.audio.play('ui_click');
            this._confirmRestart();
        });
        btnSettingsTitle?.addEventListener('click', () => {
            this.audio.unlock();
            this.audio.play('ui_click');
            this.openSettings();
        });
        btnControlsTitle?.addEventListener('click', () => {
            this.audio.unlock();
            this.audio.play('ui_click');
            this.controlsModal.classList.remove('hidden');
            document.getElementById('controls-close')?.focus();
        });
        btnDeleteSave?.addEventListener('click', () => {
            this.audio.unlock();
            if (!btnDeleteSave.dataset.armed) {
                btnDeleteSave.dataset.armed = '1';
                btnDeleteSave.textContent = 'ERASE SAVE & ENDINGS?';
                this.audio.play('vault_reject');
                setTimeout(() => {
                    delete btnDeleteSave.dataset.armed;
                    btnDeleteSave.textContent = 'PURGE SAVE & ENDINGS';
                }, 4000);
                return;
            }
            delete btnDeleteSave.dataset.armed;
            btnDeleteSave.textContent = 'PURGE SAVE & ENDINGS';
            const deleted = this.state.deleteSave();
            this.settingsModal.classList.add('hidden');
            this.audio.play('ui_click');
            this.refreshTitleMenu();
            if (deleted) this.showToast('SAVE PURGED', 'All local progress cleared.', '#ef4444');
            else this.showToast('STORAGE BLOCKED', 'Could not clear local progress.', '#ef4444');
        });

        // Pause menu
        document.getElementById('pause-resume')?.addEventListener('click', () => { this.audio.play('ui_click'); this.setPaused(false); });
        document.getElementById('pause-save')?.addEventListener('click', () => {
            if (this.state.save()) {
                this.audio.play('save');
                this.showToast('SYSTEM SAVED', 'Progress stored locally.', '#2ef2d6');
            } else {
                this.audio.play('ui_click');
                this.showToast('SAVE FAILED', 'This browser is blocking local storage, so progress cannot be kept.', '#ef4444');
            }
        });
        document.getElementById('pause-settings')?.addEventListener('click', () => { this.audio.play('ui_click'); this.openSettings(); });
        document.getElementById('pause-controls')?.addEventListener('click', () => { this.audio.play('ui_click'); this.controlsModal.classList.remove('hidden'); document.getElementById('controls-close')?.focus(); });
        document.getElementById('pause-exit')?.addEventListener('click', () => {
            if (!this.state.save() && !window.confirm('Saving failed. Leave this journey without saving?')) return;
            this.audio.play('ui_click');
            this.showTitleScreen();
        });

        document.getElementById('settings-close')?.addEventListener('click', () => { this.audio.play('ui_click'); this.settingsModal.classList.add('hidden'); this._refocusMenu(); });
        document.getElementById('controls-close')?.addEventListener('click', () => { this.audio.play('ui_click'); this.controlsModal.classList.add('hidden'); this._refocusMenu(); });
        document.getElementById('worldmap-close')?.addEventListener('click', () => { this.audio.play('ui_click'); this.closeWorldMap(); });

        // HUD quick buttons: never keep keyboard focus (so Enter/Space stay game keys)
        // and never open over a conversation or the pause menu.
        const hudBtn = (id, fn) => {
            const el = document.getElementById(id);
            if (!el) return;
            el.addEventListener('mousedown', (e) => e.preventDefault());
            el.addEventListener('click', () => {
                el.blur();
                if (this.dialogue || this.paused || !this.endModal.classList.contains('hidden')) return;
                fn();
            });
        };
        hudBtn('hud-btn-pda', () => { this.closeWorldMap(); this.pda.togglePDA(); });
        hudBtn('hud-btn-log', () => { this.closeWorldMap(); this.pda.toggleJournal(); });
        hudBtn('hud-btn-map', () => this.toggleWorldMap());
        hudBtn('hud-btn-pause', () => this.togglePause());
        hudBtn('hud-minimap-wrap', () => this.toggleWorldMap());

        // Dialogue box click to finish typing / advance
        this.dialogueBox?.addEventListener('click', (e) => {
            if (e.target.closest('.dlg-choice-btn')) return;
            this.advanceDialogue();
        });
    }

    setBootProgress(ratio, label = '') {
        const pct = Math.min(100, Math.round(ratio * 100));
        if (this.bootFill) this.bootFill.style.transform = `scaleX(${Math.max(0.02, ratio)})`;
        if (this.bootPct) this.bootPct.textContent = `${pct}%${label ? ` • ${label}` : ''}`;
    }

    hideBootVeil() {
        this.bootVeil?.classList.add('hidden');
        this.refreshTitleMenu();
    }

    refreshTitleMenu() {
        const hasSave = this.state.hasSave();
        const btnContinue = document.getElementById('btn-continue');
        const btnDelete = document.getElementById('btn-delete-save');
        btnContinue?.classList.toggle('hidden', !hasSave);
        const count = this.state.endings.size;
        const archiveButton = document.getElementById('btn-endings');
        archiveButton.classList.toggle('hidden', !count);
        archiveButton.textContent = '★  Endings  ' + count + '/' + Object.keys(ENDINGS).length;
        document.getElementById('new-label').textContent = count ? 'New Game+' : 'New Game';
        btnDelete?.classList.toggle('hidden', !hasSave && !count);
        if (hasSave) document.getElementById('save-info').textContent = this.state.saveSummary();
        const first = hasSave ? btnContinue : document.getElementById('btn-new-game');
        this._selectTitleButton(first);
        first.focus();
    }

    showTitleScreen() {
        this.inWorld = false;
        this.paused = false;
        this.closeDialogue();
        this.pda.closeAll();
        this.closeWorldMap();
        this.clearToasts();
        document.body.classList.remove('in-ending');
        this.pauseModal.classList.add('hidden');
        this.endModal.classList.add('hidden');
        this.hudLayer.classList.add('hidden');
        this.titleScreen.classList.remove('hidden');
        this.refreshTitleMenu();
        this.audio.setZone('title', 'clear');
    }

    enterWorldUI() {
        this.clearToasts();
        this.inWorld = true;
        this.paused = false;
        document.body.classList.remove('in-ending');
        this.titleScreen.classList.add('hidden');
        this.pauseModal.classList.add('hidden');
        this.endModal.classList.add('hidden');
        this.applySettingsUI();
    }

    applySettingsUI() {
        this._syncMute();
        const s = this.state.settings;
        this.hudLayer.classList.toggle('hidden', !this.inWorld || s.zeroHud);
        this.fpsBadge?.classList.toggle('hidden', !this.inWorld || !s.showFps || s.zeroHud);
        document.body.classList.toggle('calm-mode', !!s.reducedMotion);
        document.body.classList.toggle('reduce-flashing', !!s.reduceFlashing);
        this.cb.onSettingsChanged?.(s);
    }

    _buildSettingsForm() {
        const container = document.getElementById('settings-form');
        if (!container) return;
        const renderControl = (key) => {
            const def = SETTINGS_SCHEMA[key];
            const val = this.state.settings[key];
            if (def.type === 'bool') {
                return `
                    <label class="setting-row">
                        <span>${def.label}</span>
                        <input type="checkbox" data-setting="${key}" ${val ? 'checked' : ''} />
                    </label>
                `;
            }
            if (def.type === 'range') {
                return `
                    <label class="setting-row">
                        <span>${def.label} <em id="sval-${key}">${Math.round(val * 100)}%</em></span>
                        <input type="range" min="${def.min}" max="${def.max}" step="${def.step}" value="${val}" style="--volume:${val * 100}%" data-setting="${key}" />
                    </label>
                `;
            }
            if (def.type === 'enum') {
                const opts = def.options.map(o => `<option value="${o}" ${val === o ? 'selected' : ''}>${o.toUpperCase()}</option>`).join('');
                return `
                    <label class="setting-row">
                        <span>${def.label}</span>
                        <select data-setting="${key}">${opts}</select>
                    </label>
                `;
            }
            return '';
        };
        const group = (heading, keys) => `<section><h3 class="pda-sec-title">${heading}</h3>${keys.map(renderControl).join('')}</section>`;
        container.innerHTML = `
            <div>
                ${group('Audio', ['masterVolume', 'musicVolume', 'sfxVolume', 'muted'])}
                ${group('Gameplay', ['difficulty', 'showWaypoints'])}
            </div>
            <div>
                ${group('Motion & light', ['screenShake', 'reduceFlashing', 'reducedMotion'])}
                ${group('Display', ['pixelZoom', 'zeroHud', 'showFps'])}
            </div>`;

        container.querySelectorAll('[data-setting]').forEach((input) => {
            input.addEventListener('input', () => {
                const key = input.dataset.setting;
                const def = SETTINGS_SCHEMA[key];
                if (def.type === 'bool') this.state.settings[key] = input.checked;
                else if (def.type === 'range') {
                    this.state.settings[key] = Number(input.value);
                    input.style.setProperty('--volume', Number(input.value) * 100 + '%');
                    const lbl = document.getElementById(`sval-${key}`);
                    if (lbl) lbl.textContent = `${Math.round(Number(input.value) * 100)}%`;
                } else if (def.type === 'enum') {
                    this.state.settings[key] = input.value;
                }
                this.state.saveSettings();
                this.applySettingsUI();
            });
        });
    }

    openSettings() {
        document.getElementById('btn-delete-save').classList.toggle('hidden', this.inWorld || (!this.state.hasSave() && !this.state.endings.size));
        this._buildSettingsForm();
        this.settingsModal.querySelector('.modal-content').scrollTop = 0;
        this.settingsModal.classList.remove('hidden');
        document.getElementById('settings-close')?.focus();
    }

    togglePause() {
        if (!this.archive.classList.contains('hidden')) {
            this.archive.classList.add('hidden');
            document.getElementById('btn-endings').focus();
            return;
        }
        if (!this.soundtrack.classList.contains('hidden')) {
            this.audio.previewTrack(null);
            this.soundtrack.classList.add('hidden');
            this._refocusMenu();
            return;
        }
        if (!this.confirmNew.classList.contains('hidden')) {
            this.confirmNew.classList.add('hidden');
            if (this.isEndScreen()) document.getElementById('go-restart').focus();
            else this._refocusMenu();
            return;
        }
        if (!this.settingsModal.classList.contains('hidden')) { this.settingsModal.classList.add('hidden'); this._refocusMenu(); return; }
        if (!this.controlsModal.classList.contains('hidden')) { this.controlsModal.classList.add('hidden'); this._refocusMenu(); return; }
        if (!this.inWorld || !this.endModal.classList.contains('hidden')) return;
        if (!this.worldMapModal.classList.contains('hidden')) { this.closeWorldMap(); return; }
        if (this.pda.isOpen()) { this.pda.closeAll(); return; }
        this.setPaused(!this.paused);
    }

    setPaused(flag) {
        this.paused = flag;
        this.pauseModal.classList.toggle('hidden', !flag);
        if (flag) {
            this.clearToasts();
            document.getElementById('pause-location').textContent = document.getElementById('hud-location').textContent;
            document.getElementById('pause-resume')?.focus();
        }
        else document.activeElement?.blur?.();
    }

    /** Pause when the player looks away (alt-tab, tab switch) so nothing hits them unseen. */
    autoPause() {
        if (this.inWorld && !this.isBlockingGameplay()) this.setPaused(true);
    }

    _refocusMenu() {
        if (!this.inWorld) this.lastTitleButton?.focus();
        else if (this.paused) document.getElementById('pause-resume')?.focus();
    }

    // --- Controller / keyboard menu navigation ---
    _topMenuRoot() {
        const visible = (el) => el && !el.classList.contains('hidden');
        if (visible(this.archive)) return this.archive;
        if (visible(this.soundtrack)) return this.soundtrack;
        if (visible(this.confirmNew)) return this.confirmNew;
        if (visible(this.settingsModal)) return this.settingsModal;
        if (visible(this.controlsModal)) return this.controlsModal;
        if (visible(this.endModal)) return this.endModal;
        if (this.dialogue?.showingChoices) return document.getElementById('dlg-choices');
        if (visible(this.worldMapModal)) return this.worldMapModal;
        const pdaRoot = ['pda-modal', 'journal-modal'].map(id => document.getElementById(id)).find(visible);
        if (pdaRoot) return pdaRoot;
        if (this.paused) return this.pauseModal;
        if (!this.inWorld && visible(this.titleScreen)) return this.titleScreen;
        return null;
    }

    _menuFocusables(root) {
        return [...root.querySelectorAll('button, input, select, [tabindex="0"]')].filter(el => !el.disabled && el.offsetParent !== null);
    }

    /** Moves focus through the topmost open menu. Returns false when no menu is open. */
    navigateMenu(step) {
        const root = this._topMenuRoot();
        if (!root) return false;
        const items = this._menuFocusables(root);
        if (!items.length) return true;
        const cur = items.indexOf(document.activeElement);
        const next = cur === -1 ? (step > 0 ? 0 : items.length - 1) : (cur + step + items.length) % items.length;
        items[next].focus();
        this.audio.play('ui_hover');
        return true;
    }

    /** Activates the focused menu control (controller A). Returns false when nothing was activated. */
    activateFocusedMenuItem() {
        const root = this._topMenuRoot();
        const el = document.activeElement;
        if (!root || !el || !root.contains(el) || el.offsetParent === null) return false;
        if (el.tagName === 'BUTTON') { el.click(); return true; }
        if (el.tagName === 'INPUT' && el.type === 'checkbox') {
            el.checked = !el.checked;
            el.dispatchEvent(new Event('input', { bubbles: true }));
            return true;
        }
        return false;
    }

    /** Adjusts a focused slider or dropdown (controller D-pad left/right). */
    adjustFocusedSetting(step) {
        const el = document.activeElement;
        if (this._topMenuRoot() === this.pda.pdaEl) return this.pda.stepSelection(step);
        if (!el || !this.settingsModal.contains(el)) return false;
        if (el.tagName === 'INPUT' && el.type === 'range') {
            const st = Number(el.step) || 0.05;
            el.value = String(Math.min(Number(el.max), Math.max(Number(el.min), Number(el.value) + step * st)));
        } else if (el.tagName === 'SELECT') {
            el.selectedIndex = (el.selectedIndex + step + el.options.length) % el.options.length;
        } else return false;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        return true;
    }

    /** Controller B / back: closes the topmost layer. */
    goBack() {
        if (!this.archive.classList.contains('hidden') || !this.soundtrack.classList.contains('hidden') || !this.confirmNew.classList.contains('hidden')) { this.togglePause(); return true; }
        if (!this.settingsModal.classList.contains('hidden') || !this.controlsModal.classList.contains('hidden')) { this.togglePause(); return true; }
        if (!this.endModal.classList.contains('hidden')) return true;
        if (this.dialogue) { this.closeDialogue(); return true; }
        if (!this.worldMapModal.classList.contains('hidden')) { this.closeWorldMap(); return true; }
        if (this.pda.isOpen()) { this.pda.closeAll(); return true; }
        if (this.paused) { this.setPaused(false); return true; }
        return false;
    }

    toggleWorldMap() {
        if (!this.inWorld || this.dialogue) return;
        const opening = this.worldMapModal.classList.contains('hidden');
        this.pda.closeAll();
        if (opening) {
            this.worldMapModal.classList.remove('hidden');
            this.audio.play('ui_click');
            this.cb.onRenderWorldMap();
            document.getElementById('worldmap-close').focus();
        } else {
            this.closeWorldMap();
        }
    }

    closeWorldMap() {
        this.worldMapModal.classList.add('hidden');
    }

    isEndScreen() {
        return !this.endModal.classList.contains('hidden');
    }

    isBlockingGameplay() {
        return !this.inWorld || this.paused || !!this.dialogue || this.pda.isOpen() ||
            !this.worldMapModal.classList.contains('hidden') ||
            !this.settingsModal.classList.contains('hidden') ||
            !this.controlsModal.classList.contains('hidden') ||
            !this.endModal.classList.contains('hidden');
    }

    // --- Portrait Dialogue System (Wall-Clock Typewriter) ---
    openDialogue({ speaker, portrait = 'hero', lines, choices = null, onClose = null }) {
        const cleanLines = Array.isArray(lines) ? lines.filter(Boolean) : [String(lines || '')];
        this.dialogue = {
            speaker: speaker || 'TRANSMISSION',
            portrait,
            lines: cleanLines,
            index: 0,
            charPos: 0,
            choices: typeof choices === 'function' ? choices() : choices,
            onClose,
            tickAccum: 0,
            showingChoices: false,
        };
        this.dialogueBox.classList.remove('hidden');
        this._renderDialogueHeader();
        document.body.classList.add('in-dialogue');
        this.audio.play('ui_click');
        this._renderDialogueLine();
    }

    _renderDialogueHeader() {
        const nameEl = document.getElementById('dlg-speaker');
        const portEl = document.getElementById('dlg-portrait');
        if (nameEl) nameEl.textContent = this.dialogue.speaker;
        if (portEl) {
            const p = PORTRAITS[this.dialogue.portrait] || PORTRAITS.hero;
            const sheetUrl = `./assets/art/portraits/${p.sheet}.png`;
            // Percentage offsets keep the 4x3 sheet aligned when a device rotates.
            portEl.style.backgroundImage = `url('${sheetUrl}')`;
            portEl.style.backgroundPosition = `${p.col * 100 / 3}% ${p.row * 50}%`;
            portEl.style.backgroundSize = '400% 300%';
        }
    }

    _renderDialogueLine() {
        const d = this.dialogue;
        if (!d) return;
        const textEl = document.getElementById('dlg-text');
        const choicesEl = document.getElementById('dlg-choices');
        const promptEl = document.getElementById('dlg-prompt');
        const full = d.lines[d.index] || '';
        if (full.length > 340 || this.state.settings.reducedMotion) {
            d.charPos = full.length;
        }
        textEl.textContent = full.slice(0, d.charPos);
        choicesEl.classList.add('hidden');
        choicesEl.innerHTML = '';
        promptEl.textContent = d.charPos < full.length ? '[E / CLICK] SKIP' : '[E / CLICK] CONTINUE';

        if (d.charPos >= full.length && d.index === d.lines.length - 1 && d.choices && d.choices.length > 0) {
            this._showChoices();
        }
    }

    _showChoices() {
        const d = this.dialogue;
        if (!d || d.showingChoices) return;
        d.showingChoices = true;
        const choicesEl = document.getElementById('dlg-choices');
        const promptEl = document.getElementById('dlg-prompt');
        choicesEl.innerHTML = '';
        d.choices.forEach((ch, i) => {
            const btn = document.createElement('button');
            btn.className = 'dlg-choice-btn';
            btn.textContent = `[${(i + 1) % 10}] ${ch.text}`;
            btn.addEventListener('mouseenter', () => this.audio.play('ui_hover'));
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.selectDialogueChoice(i);
            });
            choicesEl.appendChild(btn);
        });
        choicesEl.classList.remove('hidden');
        choicesEl.firstElementChild?.focus({ preventScroll: true });
        promptEl.textContent = d.choices.length > 1
            ? `SELECT RESPONSE [1–${d.choices.length >= 10 ? '9, 0' : d.choices.length}]`
            : 'SELECT RESPONSE [1]';
    }

    selectDialogueChoice(idx) {
        const d = this.dialogue;
        if (!d || !d.showingChoices || !d.choices?.[idx]) return;
        this.audio.play('ui_click');
        const result = d.choices[idx].effect?.();
        if (this.state.getFlag('game_won')) {
            this.closeDialogue();
            this.showEndingScreen();
            return;
        }
        if (result) {
            const resLines = Array.isArray(result) ? result : [result];
            d.lines = resLines;
            d.index = 0;
            d.charPos = 0;
            d.choices = null;
            d.showingChoices = false;
            this._renderDialogueLine();
        } else {
            this.closeDialogue();
        }
    }

    advanceDialogue() {
        const d = this.dialogue;
        if (!d) return;
        const full = d.lines[d.index] || '';
        if (d.charPos < full.length) {
            d.charPos = full.length;
            this._renderDialogueLine();
            return;
        }
        if (d.showingChoices) return;
        if (d.index < d.lines.length - 1) {
            d.index++;
            d.charPos = 0;
            this.audio.play('ui_click');
            this._renderDialogueLine();
        } else if (d.choices && d.choices.length > 0) {
            this._showChoices();
        } else {
            this.closeDialogue();
        }
    }

    closeDialogue() {
        if (!this.dialogue) return;
        const cb = this.dialogue.onClose;
        this.dialogue = null;
        this.dialogueBox.classList.add('hidden');
        document.body.classList.remove('in-dialogue');
        cb?.();
    }

    updateDialogueWallClock(wallDt) {
        const d = this.dialogue;
        if (!d) return;
        const full = d.lines[d.index] || '';
        if (d.charPos >= full.length) return;
        d.tickAccum += wallDt;
        const charsPerSec = 82;
        const add = Math.floor(d.tickAccum * charsPerSec);
        if (add > 0) {
            d.tickAccum -= add / charsPerSec;
            d.charPos = Math.min(full.length, d.charPos + add);
            const textEl = document.getElementById('dlg-text');
            if (textEl) textEl.textContent = full.slice(0, d.charPos);
            if (d.charPos % 4 === 0) this.audio.play('type_tick');
            if (d.charPos >= full.length) this._renderDialogueLine();
        }
    }

    updateScanner(scanner, device) {
        const key = device === 'gamepad' ? 'RT' : device === 'touch' ? '' : 'R';
        const near = scanner.nearby;
        const status = scanner.stride > 1 ? 'RUN ' + Math.ceil(3 - scanner.pulse.age) + 's' :
            scanner.cooldown > 0 ? Math.ceil(scanner.cooldown) + 's' : 'SCAN';
        const cacheKey = key + status + (near?.id || '');
        if (this._hudCache.scan === cacheKey) return;
        this._hudCache.scan = cacheKey;
        const button = document.getElementById('hud-btn-scan');
        button.classList.toggle('available', !!near);
        document.getElementById('scan-key').textContent = key ? '[' + key + ']' : '';
        document.getElementById('scan-label').textContent = status;
        button.disabled = scanner.cooldown > 0;
        const signal = document.getElementById('hud-signal');
        signal.classList.toggle('hidden', !near);
        signal.textContent = near ? 'SIGNAL IN RANGE  •  ' + (key ? '[' + key + '] ' : '') + 'SCAN' : '';
    }

    // --- Live HUD Updates (Write-on-change only, tabular numbers) ---
    updateHUD(map, fps, locationName = null) {
        if (!this.inWorld || this.state.settings.zeroHud) return;
        const st = this.state;
        const pl = st.player;

        const setBar = (id, pct, color = null) => {
            const p = Math.max(0, Math.min(100, Math.round(pct)));
            const key = `${id}:${p}:${color || ''}`;
            if (this._hudCache[id] === key) return;
            this._hudCache[id] = key;
            const el = document.getElementById(id);
            if (!el) return;
            el.style.width = `${p}%`;
            if (color) el.style.background = color;
        };
        const setTxt = (id, txt) => {
            if (this._hudCache[id] === txt) return;
            this._hudCache[id] = txt;
            const el = document.getElementById(id);
            if (el) el.textContent = txt;
        };

        const hpPct = (pl.hp / Math.max(1, pl.maxHp)) * 100;
        setBar('bar-hp', hpPct, hpPct < 28 ? '#ef4444' : '#2ef2d6');
        setBar('bar-stam', (pl.stamina / pl.maxStamina) * 100);
        setBar('bar-food', st.hunger, st.hunger < 25 ? '#ef4444' : (st.hunger < 50 ? '#f5b942' : '#4ade80'));
        setBar('bar-rest', st.fatigue, st.fatigue < 25 ? '#c084fc' : '#60a5fa');
        setBar('bar-xp', (st.leveling.xp / Math.max(1, st.leveling.nextXp)) * 100);

        setTxt('hud-hp-num', `${Math.ceil(pl.hp)}/${pl.maxHp}`);
        setTxt('hud-lvl', `LVL ${st.leveling.level}${st.leveling.points > 0 ? ' ★' : ''}`);
        setTxt('hud-scrap', `${st.scrap}`);
        setTxt('hud-shards', `${st.getShardCount()}/${SHARD_GOAL}`);

        const hh = String(Math.floor(st.timeOfDay)).padStart(2, '0');
        const mm = String(Math.floor((st.timeOfDay % 1) * 60)).padStart(2, '0');
        const loc = locationName || map.name;
        setTxt('hud-location', `${loc}  •  DAY ${st.day}  •  ${hh}:${mm}`);

        const q = st.getTrackedQuest();
        const nav = this.mapOverlay.nav;
        let objective = q?.desc || 'Seek Node Zero in the northeast.';
        if (map.id === 'hab' && q?.id === 'main') {
            objective = st.getFlag('hab_read') ? 'Leave through the south door.' : 'Check your terminal or leave through the south door.';
        }
        if (nav.pin) objective = map.isInterior ? 'Leave this sector to follow your waypoint.' : 'Follow the blue route to your waypoint.';
        const dest = nav.local;
        let bearing = '';
        if (dest && st.settings.showWaypoints) {
            const dx = dest.x - pl.x, dy = dest.y - pl.y;
            const dist = Math.round(Math.hypot(dx, dy));
            const heading = Math.round(Math.atan2(dy, dx) * 4 / Math.PI + 8) % 8;
            if (dist >= 2) bearing = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'][heading] + ' ' + dist + 'm';
        }
        setTxt('hud-quest', nav.pin ? nav.pin.label : q?.title || 'Free roam');
        setTxt('hud-bearing', bearing);
        setTxt('hud-objective', objective);
        if (this._hudCache.routeColor !== nav.color) {
            this._hudCache.routeColor = nav.color;
            document.getElementById('hud-task').style.setProperty('--route', nav.color);
        }

        // Quick Gadget indicator
        const emp = st.getItemCount('EMP Grenade');
        const frag = st.getItemCount('Frag Charge');
        const stim = st.getItemCount('Stim Pack');
        const gadgetLabel = emp > 0 ? `EMP ×${emp}` : frag > 0 ? `FRAG ×${frag}` : stim > 0 ? `STIM ×${stim}` : 'RATION';
        setTxt('hud-gadget-label', gadgetLabel);

        // Optional FPS counter (green >= 55, soft yellow below, never red!)
        if (st.settings.showFps && this.fpsBadge) {
            const rFps = Math.round(fps);
            setTxt('fps-badge', `${rFps} FPS`);
            this.fpsBadge.style.color = rFps >= 55 ? '#4ade80' : '#facc15';
        }
    }

    flashDamage() {
        if (!this.hurtVignette) return;
        this.hurtVignette.classList.remove('active');
        void this.hurtVignette.offsetWidth;
        this.hurtVignette.classList.add('active');
    }

    clearToasts() {
        if (this.toastStack) this.toastStack.innerHTML = '';
    }

    showToast(title, subtitle = '', accentColor = '#2ef2d6') {
        if ((this.inWorld && this.state.settings.zeroHud) || !this.toastStack) return;
        const el = document.createElement('div');
        el.className = 'toast-card';
        el.style.borderLeftColor = accentColor;
        el.innerHTML = `<div class="toast-title" style="color:${accentColor}">${title}</div>${subtitle ? `<div class="toast-sub">${subtitle}</div>` : ''}`;
        this.toastStack.appendChild(el);
        while (this.toastStack.children.length > 3) {
            this.toastStack.firstElementChild.remove();
        }
        setTimeout(() => {
            el.classList.add('out');
            setTimeout(() => el.remove(), 260);
        }, subtitle.length > 90 ? 7500 : 3600);
    }

    showGameOverScreen() {
        this.closeDialogue();
        this.pda.closeAll();
        this.closeWorldMap();
        this.clearToasts();
        document.body.classList.add('in-ending');
        this.endModal.innerHTML = `
            <div class="end-card danger">
                <div class="end-kicker">SIGNAL TERMINATED</div>
                <h2 class="end-title">SYSTEM FAILURE</h2>
                <p class="end-prose">Your vitals flatlined beneath the twilight sky. The wasteland keeps turning without you — unless you load your last checkpoint or step into a new cycle.</p>
                <div class="end-actions">
                    ${this.state.hasSave() ? '<button id="go-load" class="menu-btn">LOAD LAST SAVE</button>' : ''}
                    <button id="go-restart" class="menu-btn menu-btn-secondary">NEW JOURNEY</button>
                    <button id="go-title" class="menu-btn menu-btn-secondary">TITLE SCREEN</button>
                </div>
            </div>
        `;
        this.endModal.classList.remove('hidden');
        (document.getElementById('go-load') || document.getElementById('go-restart'))?.focus();
        document.getElementById('go-load')?.addEventListener('click', () => this.cb.onStartGame(true));
        document.getElementById('go-restart')?.addEventListener('click', () => this._confirmRestart());
        document.getElementById('go-title')?.addEventListener('click', () => this.showTitleScreen());
    }

    showEndingScreen() {
        this.clearToasts();
        document.body.classList.add('in-ending');
        if (this.state.storageBlocked) this.showToast('STORAGE BLOCKED', 'The ending archive may not persist.', '#f5b942');
        const title = this.state.getFlag('epilogue_title') || 'EVENT HORIZON';
        const text = this.state.getFlag('epilogue_text') || 'The cycle completes.';
        const mins = Math.max(1, Math.round(this.state.playTimeSec / 60));
        this.endModal.innerHTML = `
            <div class="end-card victory">
                <div class="end-kicker">CYCLE COMPLETE  •  ${this.state.endings.size}/${Object.keys(ENDINGS).length} ENDINGS</div>
                <h2 class="end-title">${title}</h2>
                <p class="end-prose">${text}</p>
                <div class="end-stats">
                    <div><span>LEVEL</span><strong>${this.state.leveling.level}</strong></div>
                    <div><span>SHARDS</span><strong>${this.state.getShardCount()}/${SHARD_GOAL}</strong></div>
                    <div><span>ECHOES</span><strong>${this.state.collectibles.echoes.length}/20</strong></div>
                    <div><span>ALIGNMENT</span><strong>${this.state.getAlignmentTitle()}</strong></div>
                    <div><span>TIME</span><strong>${mins}m</strong></div>
                </div>
                <div class="end-actions">
                    <button id="end-ngplus" class="menu-btn">BEGIN NEW GAME+ (+SHARD, +40 SCRAP)</button>
                    <button id="end-title" class="menu-btn menu-btn-secondary">RETURN TO TITLE</button>
                </div>
            </div>
        `;
        this.endModal.classList.remove('hidden');
        document.getElementById('end-ngplus')?.focus();
        this.audio.play('shard_collect');
        document.getElementById('end-ngplus')?.addEventListener('click', () => { this.endModal.classList.add('hidden'); this.cb.onStartGame(false); });
        document.getElementById('end-title')?.addEventListener('click', () => this.showTitleScreen());
    }
}
