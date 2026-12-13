// ============================================================
// Event Horizon — Tabbed PDA (Stackable Items w/ Pixel Icons,
// Cyberware, Stats, Factions, Readable Echo Archive & Shard Gallery)
// + Pinnable Quest Journal
// ============================================================
import { FACTIONS, FOOD_ITEMS, KEY_ITEMS, SHARD_GOAL } from '../config/constants.js';
import { ECHO_ARCHIVE, SHARD_VISIONS } from '../lore/LoreData.js';
import { SIGNALS, missingSignal, signalTarget } from '../gameplay/Scanner.js';
import { pixelIcon } from './PixelIcon.js';
import { ICON_ATLAS } from '../render/Renderer.js';

export class PDAManager {
    constructor(state, audio, assets, onRefreshHud) {
        this.state = state;
        this.audio = audio;
        this.assets = assets;
        this.onRefreshHud = onRefreshHud;

        this.pdaEl = document.getElementById('pda-modal');
        this.pdaBody = document.getElementById('pda-body');
        this.pdaMeta = document.getElementById('pda-meta');
        this.journalEl = document.getElementById('journal-modal');
        this.journalList = document.getElementById('journal-list');

        this.activeTab = 'items'; // 'items' | 'stats' | 'archive' | 'signals'
        this.selectedEchoIdx = null;
        this.selectedItem = null;
        this._bindTabs();
    }

    _bindTabs() {
        document.querySelectorAll('.pda-tab-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                this.audio.play('ui_click');
                this.activeTab = btn.dataset.tab;
                this.pdaBody.scrollTop = 0;
                this.renderPDA();
            });
        });
        document.getElementById('pda-close')?.addEventListener('click', () => this.closeAll());
        document.getElementById('journal-close')?.addEventListener('click', () => this.closeAll());
    }

    isOpen() {
        return !this.pdaEl.classList.contains('hidden') || !this.journalEl.classList.contains('hidden');
    }

    togglePDA() {
        const opening = this.pdaEl.classList.contains('hidden');
        this.closeAll();
        if (opening) {
            this.pdaBody.scrollTop = 0;
            this.pdaEl.classList.remove('hidden');
            this.audio.play('ui_click');
            this.renderPDA();
            this.pdaEl.querySelector('.pda-tab-btn.active').focus();
        }
    }

    toggleJournal() {
        const opening = this.journalEl.classList.contains('hidden');
        this.closeAll();
        if (opening) {
            this.journalEl.classList.remove('hidden');
            this.audio.play('ui_click');
            this.renderJournal();
            document.getElementById('journal-close').focus();
        }
    }

    closeAll() {
        this.pdaEl.classList.add('hidden');
        this.journalEl.classList.add('hidden');
    }

    _iconStyle(iconKey) {
        const [col, row] = ICON_ATLAS[iconKey] || [0, 1];
        // Percentage offsets keep each atlas cell centred at any display size.
        return `background-image:url('./assets/art/icons/icons.png');background-position:${col * 100 / 3}% ${row * 100 / 3}%;background-size:400% 400%;`;
    }

    renderPDA() {
        document.querySelectorAll('.pda-tab-btn').forEach((btn) => {
            btn.classList.toggle('active', btn.dataset.tab === this.activeTab);
            btn.setAttribute('aria-pressed', String(btn.dataset.tab === this.activeTab));
        });

        const hh = String(Math.floor(this.state.timeOfDay)).padStart(2, '0');
        const mm = String(Math.floor((this.state.timeOfDay % 1) * 60)).padStart(2, '0');
        this.pdaMeta.innerHTML = `${pixelIcon('clock')} Day ${this.state.day} <b>${hh}:${mm}</b>`;

        if (this.activeTab === 'items') this._renderItemsTab();
        else if (this.activeTab === 'stats') this._renderStatsTab();
        else if (this.activeTab === 'signals') this._renderSignalsTab();
        else this._renderArchiveTab();
    }

    // Left and right switch screens on the tab strip, or examine adjacent items.
    stepSelection(step) {
        const current = document.activeElement;
        if (!current?.matches('.pda-tab-btn, .pack-slot')) return false;
        const onTabs = current.matches('.pda-tab-btn');
        const choices = [...this.pdaEl.querySelectorAll(onTabs ? '.pda-tab-btn' : 'button.pack-slot')];
        const next = choices[(choices.indexOf(current) + step + choices.length) % choices.length];
        next.focus();
        next.click();
        return true;
    }

    _portrait() {
        const st = this.state;
        const { level, xp, nextXp } = st.leveling;
        const tracks = [
            ['heart', 'Health', Math.ceil(st.player.hp), st.player.maxHp],
            ['food', 'Food', Math.ceil(st.hunger), 100],
            ['moon', 'Rest', Math.ceil(st.fatigue), 100],
        ];
        const meter = (value, max) => `<div class="meter"><i style="width:${Math.min(100, 100 * value / max)}%"></i></div>`;
        return `<aside class="dossier">
            <div class="identity">
                <div class="hero-photo"></div>
                <div class="hero-details">
                    <strong>Level ${String(level).padStart(2,'0')}</strong>
                    <div>${st.getAlignmentTitle()}</div>
                    <div class="xp-line"><span>XP</span> ${xp} / ${nextXp}</div>
                    ${meter(xp, nextXp)}
                </div>
            </div>
            <div class="vital-list">
                ${tracks.map(([icon, label, value, max]) =>
                    `<div class="vital ${icon}">${pixelIcon(icon)}<b>${label}</b>${meter(value, max)}<span>${value}<small>/${max}</small></span></div>`).join('')}
            </div>
            <h3 class="pda-sec-title">Field log</h3>
            <dl class="resources">
                <div><dt><span class="px-icon" style="${this._iconStyle('scrap')}"></span>Scrap</dt><dd>${st.scrap}</dd></div>
                <div><dt><span class="px-icon" style="${this._iconStyle('star_fragment')}"></span>Star fragments</dt><dd>${st.getFlag('star_fragments') || 0}</dd></div>
                <div><dt>${pixelIcon('signals')}Radio fragments</dt><dd>${st.getFlag('broadcast_fragments') || 0}/7</dd></div>
                <div><dt>${pixelIcon('companion')}Companion</dt><dd>${st.activeCompanion ? 'Rook' : 'Solo'}</dd></div>
            </dl>
        </aside>`;
    }

    _renderItemsTab() {
        const entries = Object.entries(this.state.items).filter(([, qty]) => qty > 0);
        if (!this.state.hasItem(this.selectedItem)) this.selectedItem = entries[0]?.[0] ?? null;
        const slots = entries.map(([name, qty], i) => {
            const key = FOOD_ITEMS[name]?.icon || KEY_ITEMS[name]?.icon || 'scrap';
            return `<button class="pack-slot" data-slot="${i}" aria-pressed="${name === this.selectedItem}" aria-label="${name}, ${qty}">
                <span class="px-icon" style="${this._iconStyle(key)}"></span>
                <span class="stack-size">×${qty}</span>
            </button>`;
        });
        // Spare spaces are visual guides. The grid grows with inventory.
        while (slots.length < 12 || slots.length % 6) slots.push('<span class="pack-slot spare" aria-hidden="true"></span>');
        const implants = this.state.implants.map(imp => {
            const bonuses = Object.entries(imp.bonuses).map(([s, v]) => `+${v} ${s.toUpperCase()}`).join(', ');
            return `<div class="pda-chip"><span class="px-icon" style="${this._iconStyle('implant')}"></span><span><strong>${imp.name}</strong> <em>${bonuses}</em></span></div>`;
        });
        const count = entries.reduce((total, [, qty]) => total + qty, 0);
        this.pdaBody.innerHTML = `
            <div class="loadout">
                ${this._portrait()}
                <div class="pack">
                    <h3 class="pda-sec-title">Backpack <small>${count} ${count === 1 ? 'item' : 'items'}</small></h3>
                    <div class="pack-grid">${slots.join('')}</div>
                    <div class="inspection" aria-live="polite"></div>
                    <h3 class="pda-sec-title">Cyberware <small>${implants.length} installed</small></h3>
                    <div class="pda-chips">${implants.join('') || `<div class="implant-empty">${pixelIcon('chip')}<div>Install implants at Ironworks-9, Rust Haven Workshop or Central Tech Lab.</div></div>`}</div>
                </div>
            </div>`;
        const buttons = this.pdaBody.querySelectorAll('button.pack-slot');
        for (const button of buttons) {
            button.onclick = () => {
                this.audio.play('ui_click');
                this.selectedItem = entries[button.dataset.slot][0];
                for (const slot of buttons) slot.setAttribute('aria-pressed', String(slot === button));
                this._inspectItem();
            };
        }
        this._inspectItem();
    }

    _inspectItem() {
        const view = this.pdaBody.querySelector('.inspection');
        const name = this.selectedItem;
        if (!name) {
            view.innerHTML = `${pixelIcon('pack')}<div><strong>Empty pack</strong><p>Search supply crates or trade at a settlement.</p></div>`;
            return;
        }
        const food = FOOD_ITEMS[name];
        const item = food || KEY_ITEMS[name];
        const stim = name === 'Stim Pack';
        const canUse = food || (stim && this.state.player.hp < this.state.player.maxHp);
        const effects = [
            ['heart', 'HP', item?.hp], ['food', 'Food', food?.hunger], ['moon', 'Rest', food?.fatigue]
        ].filter(([, , value]) => value);
        view.innerHTML = `
            <span class="px-icon" style="${this._iconStyle(item?.icon || 'scrap')}"></span>
            <div><strong>${name}</strong><p>${item?.desc || 'Salvaged wasteland item.'}</p>
                ${effects.length ? `<div class="effects">${effects.map(([icon, label, value]) =>
                    `<span class="${icon}">${pixelIcon(icon)}+${value} ${label}</span>`).join('')}</div>` : ''}
            </div>
            ${canUse ? `<button class="mini-btn" data-use-item="${name}">${food ? 'Eat' : 'Use'}</button>` : ''}`;
        if (!canUse) return;
        view.querySelector('button').onclick = () => {
            if (food) {
                this.state.eatFood(name);
                this.audio.play('eat');
            } else {
                this.state.removeItem(name, 1);
                this.state.heal(item.hp);
                this.audio.play('heal');
            }
            this.renderPDA();
            this.onRefreshHud?.();
            // Return to a slot so another press cannot consume the next item.
            const focus = this.pdaBody.querySelector('.pack-slot[aria-pressed="true"]') || this.pdaEl.querySelector('.pda-tab-btn.active');
            focus.focus({ preventScroll: true });
        };
    }

    _renderStatsTab() {
        const pts = this.state.leveling.points;
        const statMeta = [
            { k: 'strength', label: 'STRENGTH', desc: 'Melee Energy Blade damage, prying crates & physical checks.' },
            { k: 'hacking',  label: 'HACKING',  desc: 'Plasma Sidearm damage, terminals, firewalls & drone overrides.' },
            { k: 'charisma', label: 'CHARISMA', desc: 'Persuasion checks, companion contracts & merchant diplomacy.' },
            { k: 'survival', label: 'SURVIVAL', desc: 'Damage mitigation, anomaly resilience & wilderness checks.' },
        ];

        const statsHtml = statMeta.map(m => `
            <div class="stat-upgrade-row">
                <div>
                    <div class="stat-name">${m.label} <strong class="stat-val">${this.state.stats[m.k]}</strong></div>
                    <div class="pda-item-desc">${m.desc}</div>
                </div>
                <button class="mini-btn ${pts > 0 ? 'pulse' : ''}" data-up-stat="${m.k}" ${pts <= 0 ? 'disabled' : ''}>+1</button>
            </div>
        `).join('');

        const alignPct = ((this.state.alignment + 50) / 100) * 100;

        const factionsHtml = Object.values(FACTIONS).map(f => {
            const rep = this.state.factionRep[f.id] || 0;
            const pct = ((rep + 100) / 200) * 100;
            return `
                <div class="faction-row">
                    <div class="faction-head">
                        <span style="color:${f.color};font-weight:700;">${f.icon} ${f.name}</span>
                        <span class="tabular">${rep > 0 ? '+' : ''}${rep}</span>
                    </div>
                    <div class="faction-bar-bg">
                        <div class="faction-center-tick"></div>
                        <div class="faction-bar-fill" style="width:${pct}%;background:${f.color};"></div>
                    </div>
                    <div class="pda-item-desc">${f.desc}</div>
                </div>
            `;
        }).join('');

        this.pdaBody.innerHTML = `
            <div class="pda-split">
                <div class="pda-col">
                    <h3 class="pda-sec-title">ATTRIBUTES ${pts > 0 ? `<span class="pts-pill">${pts} PT AVAILABLE</span>` : ''}</h3>
                    ${statsHtml}
                    <h3 class="pda-sec-title" style="margin-top:14px;">ALIGNMENT — ${this.state.getAlignmentTitle().toUpperCase()}</h3>
                    <div class="faction-bar-bg">
                        <div class="faction-center-tick"></div>
                        <div class="faction-bar-fill" style="width:${alignPct}%;background:linear-gradient(90deg,#2ef2d6,#e848b8);"></div>
                    </div>
                    <div class="align-labels"><span>HUMAN / RESISTANCE</span><span>SILICON / CULT</span></div>
                    <button id="pda-quick-save" class="menu-btn small-btn" style="margin-top:14px;width:100%;">SAVE PROGRESS</button>
                </div>
                <div class="pda-col">
                    <h3 class="pda-sec-title">FACTION REPUTATION</h3>
                    ${factionsHtml}
                </div>
            </div>
        `;

        this.pdaBody.querySelectorAll('[data-up-stat]').forEach((btn) => {
            btn.addEventListener('click', () => {
                if (this.state.upgradeStat(btn.dataset.upStat)) {
                    this.audio.play('level_up');
                    this.renderPDA();
                    this.onRefreshHud?.();
                }
            });
        });

        document.getElementById('pda-quick-save')?.addEventListener('click', () => {
            const ok = this.state.save();
            this.audio.play(ok ? 'save' : 'ui_click');
            const b = document.getElementById('pda-quick-save');
            if (b) b.textContent = ok ? 'PROGRESS SAVED ✓' : 'SAVE FAILED: STORAGE BLOCKED';
        });
    }

    _renderArchiveTab() {
        const shards = this.state.collectibles.shards;
        const echoes = this.state.collectibles.echoes;
        const achList = Object.values(this.state.achievements);

        if (this.selectedEchoIdx === null && echoes.length > 0) {
            this.selectedEchoIdx = echoes[echoes.length - 1];
        }

        const echoButtons = ECHO_ARCHIVE.map((e) => {
            const owned = echoes.includes(e.id);
            const active = this.selectedEchoIdx === e.id;
            return `<button class="echo-pill ${owned ? 'owned' : 'locked'} ${active ? 'active' : ''}" data-echo-id="${e.id}" ${owned ? '' : 'disabled'}>${owned ? String(e.id + 1).padStart(2, '0') : '–'}</button>`;
        }).join('');

        const selectedEcho = this.selectedEchoIdx !== null && echoes.includes(this.selectedEchoIdx)
            ? ECHO_ARCHIVE[this.selectedEchoIdx]
            : null;

        const shardHtml = shards.length === 0
            ? `<div class="shard-display"><span class="px-icon" style="${this._iconStyle('shard')}"></span></div><div class="pda-empty">Search wasteland ruins and vaults for the first shard.</div>`
            : shards.map((sid, i) => `
                <div class="vision-card">
                    <span class="px-icon sm" style="${this._iconStyle('shard')}"></span>
                    <div><strong>SHARD #${i + 1}</strong><div class="pda-item-desc">${SHARD_VISIONS[Math.min(i, SHARD_VISIONS.length - 1)]}</div></div>
                </div>
            `).join('');

        this.pdaBody.innerHTML = `
            <div class="pda-split">
                <div class="pda-col">
                    <h3 class="pda-sec-title">ECHO ARCHIVE (${echoes.length}/20)</h3>
                    <div class="echo-grid">${echoButtons}</div>
                    <div class="echo-reader">
                        ${selectedEcho
                            ? `<div class="echo-title">${selectedEcho.title}</div><p>${selectedEcho.text}</p>`
                            : '<div class="pda-empty">Recover Echo Logs from wasteland crates, crashed drones, and Sister Static to read them here.</div>'}
                    </div>
                    <h3 class="pda-sec-title" style="margin-top:12px;">ACHIEVEMENTS (${achList.length})</h3>
                    <div class="ach-list">${achList.length ? achList.map(a => `<span class="ach-tag">★ ${a.title}</span>`).join('') : '<span class="pda-empty">None unlocked yet.</span>'}</div>
                </div>
                <div class="pda-col">
                    <h3 class="pda-sec-title">SINGULARITY SHARDS (${this.state.getShardCount()}/${SHARD_GOAL})</h3>
                    <div class="pda-list">${shardHtml}</div>
                </div>
            </div>
        `;

        this.pdaBody.querySelectorAll('[data-echo-id]').forEach((btn) => {
            btn.addEventListener('click', () => {
                this.selectedEchoIdx = Number(btn.dataset.echoId);
                this.audio.play('ui_click');
                this.renderPDA();
            });
        });
    }

    _renderSignalsTab() {
        const owned = this.state.collectibles.signals;
        const next = missingSignal(this.state);
        const id = next ? 'nightShift' : 'openChannel';
        const target = next ? signalTarget(next) : 'nodeZero';
        const list = SIGNALS.map((tape, i) => {
            const found = owned.includes(tape.id);
            return `<div class="tape ${found ? 'recovered' : ''}">
                <strong>0${i+1} &nbsp; ${found ? tape.title : 'No reception'}</strong>
                <small>${tape.place}</small>
                ${found ? `<p>“${tape.text}”</p>` : ''}
            </div>`;
        }).join('');
        const pinned = this.state.pinnedQuestId === id && !this.state.getFlag('waypoint');
        this.pdaBody.innerHTML = `
            <div class="pda-split signal-log">
                <div class="pda-col">
                    <h3 class="pda-sec-title">The Night Shift &nbsp; ${owned.length}/${SIGNALS.length}</h3>
                    <div class="tape-reader">
                        <div class="waveform" aria-hidden="true"></div>
                        <p>${next ? 'Use a pulse scan near the gold signal at ' + next.place + '.' : 'Mara’s broadcast is complete. Open the channel at Node Zero to hear the reply.'}</p>
                        <button class="mini-btn" id="pin-tape">${pinned ? 'TRACKED' : 'TRACK ' + (next ? 'SIGNAL' : 'NODE ZERO')}</button>
                    </div>
                    <h3 class="pda-sec-title">Scanner upgrades</h3>
                    <div class="tape ${owned.length >= 2 ? 'recovered' : ''}">
                        <strong>${owned.length >= 2 ? 'ONLINE' : '2 SIGNALS'} &nbsp; Wideband</strong>
                        <p>Extend scan range from 9 to 14 tiles and reveal more of the map.</p>
                    </div>
                    <div class="tape ${owned.length >= 4 ? 'recovered' : ''}">
                        <strong>${owned.length >= 4 ? 'ONLINE' : '4 SIGNALS'} &nbsp; Slipstream</strong>
                        <p>Move 30% faster for three seconds after each scan.</p>
                    </div>
                </div>
                <div class="pda-col">${list}</div>
            </div>`;
        document.getElementById('pin-tape').onclick = () => {
            if (!this.state.quests[id]) this.state.updateQuest(id, 'active', 'Scan near ' + next.place + '.', 'The Night Shift', target);
            this.state.pinnedQuestId = id;
            this.state.setFlag('waypoint', null);
            this.audio.play('ui_click');
            this.closeAll();
        };
    }

    renderJournal() {
        const list = Object.values(this.state.quests);
        const activeCount = list.filter(q => q.status === 'active').length;
        document.getElementById('quest-count').textContent = `${activeCount} active · ${list.length - activeCount} complete`;
        if (list.length === 0) {
            this.journalList.innerHTML = '<div class="pda-empty">No active missions yet.</div>';
            return;
        }
        // Active quests first, completed below
        list.sort((a, b) => (a.status === 'active' ? -1 : 1) - (b.status === 'active' ? -1 : 1));
        this.journalList.innerHTML = list.map((q) => {
            const active = q.status === 'active';
            const pinned = this.state.pinnedQuestId === q.id && active && !this.state.getFlag('waypoint');
            return `
                <div class="quest-card ${active ? 'active' : 'done'} ${pinned ? 'pinned' : ''}">
                    <div class="quest-head">
                        <strong>${active ? pixelIcon(pinned ? 'pin' : 'journal') : '✓ '}${q.title}</strong>
                        ${active
                            ? `<button class="mini-btn" data-pin-quest="${q.id}">${pinned ? 'TRACKED' : 'PIN'}</button>`
                            : '<span class="done-badge">COMPLETE</span>'}
                    </div>
                    <div class="quest-desc">${q.desc}</div>
                </div>
            `;
        }).join('');

        this.journalList.querySelectorAll('[data-pin-quest]').forEach((btn) => {
            btn.addEventListener('click', () => {
                this.state.pinnedQuestId = btn.dataset.pinQuest;
                this.state.setFlag('waypoint', null);
                this.audio.play('ui_click');
                this.renderJournal();
                this.onRefreshHud?.();
            });
        });
    }
}
