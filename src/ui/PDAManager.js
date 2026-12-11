// ============================================================
// Event Horizon — Tabbed PDA (Stackable Items w/ Pixel Icons,
// Cyberware, Stats, Factions, Readable Echo Archive & Shard Gallery)
// + Pinnable Quest Journal
// ============================================================
import { FACTIONS, FOOD_ITEMS, KEY_ITEMS, SHARD_GOAL } from '../config/constants.js';
import { ECHO_ARCHIVE, SHARD_VISIONS } from '../lore/LoreData.js';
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

        this.activeTab = 'items'; // 'items' | 'stats' | 'archive'
        this.selectedEchoIdx = null;
        this._bindTabs();
    }

    _bindTabs() {
        document.querySelectorAll('.pda-tab-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                this.audio.play('ui_click');
                this.activeTab = btn.dataset.tab;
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
            this.pdaEl.classList.remove('hidden');
            this.audio.play('ui_click');
            this.renderPDA();
        }
    }

    toggleJournal() {
        const opening = this.journalEl.classList.contains('hidden');
        this.closeAll();
        if (opening) {
            this.journalEl.classList.remove('hidden');
            this.audio.play('ui_click');
            this.renderJournal();
        }
    }

    closeAll() {
        this.pdaEl.classList.add('hidden');
        this.journalEl.classList.add('hidden');
    }

    _iconStyle(iconKey) {
        const [col, row] = ICON_ATLAS[iconKey] || [0, 1];
        // icons.png is 128x128 (4x4 of 32x32), displayed at 32x32 crisp pixelated
        return `background-image:url('./assets/art/icons/icons.png');background-position:-${col * 32}px -${row * 32}px;background-size:128px 128px;`;
    }

    renderPDA() {
        document.querySelectorAll('.pda-tab-btn').forEach((btn) => {
            btn.classList.toggle('active', btn.dataset.tab === this.activeTab);
        });

        const hh = String(Math.floor(this.state.timeOfDay)).padStart(2, '0');
        const mm = String(Math.floor((this.state.timeOfDay % 1) * 60)).padStart(2, '0');
        this.pdaMeta.textContent = `DAY ${this.state.day} • ${hh}:${mm} • LVL ${this.state.leveling.level} • ${this.state.scrap} SCRAP`;

        if (this.activeTab === 'items') this._renderItemsTab();
        else if (this.activeTab === 'stats') this._renderStatsTab();
        else this._renderArchiveTab();
    }

    _renderItemsTab() {
        const entries = Object.entries(this.state.items).filter(([, qty]) => qty > 0);
        const itemRows = entries.length === 0
            ? '<div class="pda-empty">Pack is empty. Scavenge crates or trade at settlement stalls.</div>'
            : entries.map(([name, qty]) => {
                const food = FOOD_ITEMS[name];
                const key = KEY_ITEMS[name];
                const iconKey = food?.icon || key?.icon || 'scrap';
                const desc = food?.desc || key?.desc || 'Salvaged wasteland item.';
                const canUse = !!food || (name === 'Stim Pack' && this.state.player.hp < this.state.player.maxHp);
                const btnLabel = food ? 'EAT' : 'USE';
                return `
                    <div class="pda-item-row">
                        <span class="px-icon" style="${this._iconStyle(iconKey)}"></span>
                        <div class="pda-item-info">
                            <div class="pda-item-name">${name} <span class="qty-badge">×${qty}</span></div>
                            <div class="pda-item-desc">${desc}</div>
                        </div>
                        ${canUse ? `<button class="mini-btn" data-use-item="${name}">${btnLabel}</button>` : ''}
                    </div>
                `;
            }).join('');

        const implantsHtml = this.state.implants.length === 0
            ? '<div class="pda-empty">No cyberware installed yet. Visit Ironworks-9, Rust Haven Workshop, or Central Tech Lab.</div>'
            : this.state.implants.map(imp => {
                const bonusText = Object.entries(imp.bonuses).map(([s, v]) => `+${v} ${s.toUpperCase()}`).join(', ');
                return `<div class="pda-chip"><span class="px-icon sm" style="${this._iconStyle('implant')}"></span><span><strong>${imp.name}</strong> <em>${bonusText}</em></span></div>`;
            }).join('');

        const starCount = this.state.getFlag('star_fragments') || 0;
        const radioCount = this.state.getFlag('broadcast_fragments') || 0;

        this.pdaBody.innerHTML = `
            <div class="pda-split">
                <div class="pda-col">
                    <h3 class="pda-sec-title">BACKPACK & CONSUMABLES</h3>
                    <div class="pda-list">${itemRows}</div>
                </div>
                <div class="pda-col">
                    <h3 class="pda-sec-title">FIELD SUMMARY</h3>
                    <div class="pda-summary-grid">
                        <div class="summary-card"><span>SCRAP</span><strong>${this.state.scrap}</strong></div>
                        <div class="summary-card"><span>STAR FRAGS</span><strong>${starCount}</strong></div>
                        <div class="summary-card"><span>RADIO FRAGS</span><strong>${radioCount}/7</strong></div>
                        <div class="summary-card"><span>COMPANION</span><strong>${this.state.activeCompanion ? 'ROOK' : 'SOLO'}</strong></div>
                    </div>
                    <h3 class="pda-sec-title" style="margin-top:14px;">INSTALLED CYBERWARE (${this.state.implants.length})</h3>
                    <div class="pda-chips">${implantsHtml}</div>
                </div>
            </div>
        `;

        this.pdaBody.querySelectorAll('[data-use-item]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const name = btn.dataset.useItem;
                if (FOOD_ITEMS[name]) {
                    this.state.eatFood(name);
                    this.audio.play('eat');
                } else if (name === 'Stim Pack') {
                    this.state.removeItem('Stim Pack', 1);
                    this.state.heal(35);
                    this.audio.play('heal');
                }
                this.renderPDA();
                this.onRefreshHud?.();
            });
        });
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
            return `<button class="echo-pill ${owned ? 'owned' : 'locked'} ${active ? 'active' : ''}" data-echo-id="${e.id}" ${owned ? '' : 'disabled'}>${owned ? String(e.id + 1).padStart(2, '0') : '??'}</button>`;
        }).join('');

        const selectedEcho = this.selectedEchoIdx !== null && echoes.includes(this.selectedEchoIdx)
            ? ECHO_ARCHIVE[this.selectedEchoIdx]
            : null;

        const shardHtml = shards.length === 0
            ? '<div class="pda-empty">No Singularity Shards recovered yet. Explore wasteland ruins and vaults!</div>'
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
                    <h3 class="pda-sec-title" style="margin-top:12px;">ACHIEVEMENTS (${achList.length}/21)</h3>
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

    renderJournal() {
        const list = Object.values(this.state.quests);
        if (list.length === 0) {
            this.journalList.innerHTML = '<div class="pda-empty">No active missions yet.</div>';
            return;
        }
        // Active quests first, completed below
        list.sort((a, b) => (a.status === 'active' ? -1 : 1) - (b.status === 'active' ? -1 : 1));
        this.journalList.innerHTML = list.map((q) => {
            const active = q.status === 'active';
            const pinned = this.state.pinnedQuestId === q.id && active;
            return `
                <div class="quest-card ${active ? 'active' : 'done'} ${pinned ? 'pinned' : ''}">
                    <div class="quest-head">
                        <strong>${active ? (pinned ? '◈ ' : '◇ ') : '✓ '}${q.title}</strong>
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
                this.audio.play('ui_click');
                this.renderJournal();
                this.onRefreshHud?.();
            });
        });
    }
}
