// ============================================================
// Event Horizon — Weather, Localized Embers, Combat VFX & Floating Text
// Crisp pixel-styled particle engine with bounded pools
// ============================================================

export class ParticleSystem {
    constructor() {
        this.particles = [];
        this.maxParticles = 360;
        this.floatingTexts = [];
        this.afterimages = [];
        this.weather = 'clear'; // 'clear' | 'rain' | 'duststorm'
        this.weatherTimer = 85;
        this.meteorActive = false;
        this.ambientSpawnAccum = 0;
    }

    reset() {
        this.particles.length = 0;
        this.floatingTexts.length = 0;
        this.afterimages.length = 0;
    }

    spawn(p) {
        if (this.particles.length >= this.maxParticles) {
            this.particles.shift();
        }
        this.particles.push({
            x: p.x, y: p.y,
            vx: p.vx || 0, vy: p.vy || 0,
            z: p.z || 0, vz: p.vz || 0,
            gravity: p.gravity || 0,
            life: p.life || 0.6,
            maxLife: p.life || 0.6,
            size: p.size || 2,
            color: p.color || '#2ef2d6',
            kind: p.kind || 'pixel', // 'pixel' | 'streak' | 'ring' | 'splash' | 'ember'
            glow: !!p.glow,
        });
    }

    addFloatingText(worldX, worldY, text, color = '#ffffff', scale = 1.0) {
        // Merge recent numeric pops near same spot within 180ms for crisp readability
        if (/^-\d+$/.test(text)) {
            const val = Number(text);
            for (const ft of this.floatingTexts) {
                if (ft.numeric && ft.age < 0.22 && Math.hypot(ft.x - worldX, ft.y - worldY) < 0.8 && ft.color === color) {
                    ft.numVal += val;
                    ft.text = String(ft.numVal);
                    ft.age = 0;
                    ft.scale = Math.min(1.4, ft.scale + 0.12);
                    return;
                }
            }
            this.floatingTexts.push({ x: worldX, y: worldY, text, color, scale, age: 0, maxAge: 0.95, numeric: true, numVal: val });
            return;
        }
        this.floatingTexts.push({ x: worldX, y: worldY, text, color, scale, age: 0, maxAge: 1.15, numeric: false, numVal: 0 });
    }

    addAfterimage(x, y, dir, frame) {
        this.afterimages.push({ x, y, dir, frame, life: 0.22, maxLife: 0.22 });
    }

    burst(worldX, worldY, count, color, speed = 2.8, size = 2.5, life = 0.4, glow = true) {
        for (let i = 0; i < count; i++) {
            const ang = Math.random() * Math.PI * 2;
            const spd = speed * (0.35 + Math.random() * 0.85);
            this.spawn({
                x: worldX + (Math.random() - 0.5) * 0.15,
                y: worldY + (Math.random() - 0.5) * 0.15,
                vx: Math.cos(ang) * spd,
                vy: Math.sin(ang) * spd,
                z: 0.35,
                vz: 1.2 + Math.random() * 1.4,
                gravity: 6.5,
                life: life * (0.7 + Math.random() * 0.5),
                size: size * (0.7 + Math.random() * 0.5),
                color,
                glow,
            });
        }
    }

    ring(worldX, worldY, color, maxRadiusTiles = 2.8, life = 0.35) {
        this.spawn({
            x: worldX, y: worldY,
            size: maxRadiusTiles,
            life,
            color,
            kind: 'ring',
            glow: true,
        });
    }

    spawnMeteorStreak(worldX, worldY) {
        this.spawn({
            x: worldX - 5.5,
            y: worldY - 8.5,
            vx: 11.0,
            vy: 17.0,
            life: 0.52,
            size: 4,
            color: '#ffd166',
            kind: 'streak',
            glow: true,
        });
    }

    update(dt, camX, camY, viewTilesW, viewTilesH, biome, timeOfDay, visibleCampfires, calmMode = false) {
        // Weather progression outdoors
        if (biome !== 'indoor' && biome !== 'indoor_anomaly') {
            this.weatherTimer -= dt;
            if (this.weatherTimer <= 0) {
                this.weatherTimer = 65 + Math.random() * 95;
                if (this.weather !== 'clear') {
                    this.weather = Math.random() < 0.72 ? 'clear' : this.weather;
                } else {
                    const r = Math.random();
                    if (biome === 'desert') this.weather = r < 0.4 ? 'duststorm' : 'clear';
                    else if (biome === 'swamp') this.weather = r < 0.55 ? 'rain' : 'clear';
                    else this.weather = r < 0.32 ? 'rain' : (r < 0.45 ? 'duststorm' : 'clear');
                }
            }
        }

        // Localized campfire embers (originating from EACH actual campfire, not the player!)
        if (!calmMode && visibleCampfires && visibleCampfires.length > 0) {
            for (const cf of visibleCampfires) {
                if (Math.random() < dt * 7.5) {
                    this.spawn({
                        x: cf.x + (Math.random() - 0.5) * 0.36,
                        y: cf.y - 0.15,
                        vx: (Math.random() - 0.5) * 0.45,
                        vy: -(0.7 + Math.random() * 0.9),
                        life: 0.65 + Math.random() * 0.65,
                        size: 2,
                        color: Math.random() < 0.5 ? '#ff9e3d' : '#ffe066',
                        kind: 'ember',
                        glow: true,
                    });
                }
            }
        }

        // Ambient weather / biome particles
        if (!calmMode) {
            this.ambientSpawnAccum += dt;
            const spawnStep = this.weather === 'rain' ? 0.018 : this.weather === 'duststorm' ? 0.025 : 0.085;
            while (this.ambientSpawnAccum >= spawnStep) {
                this.ambientSpawnAccum -= spawnStep;
                const rx = camX + (Math.random() - 0.5) * (viewTilesW + 4);
                const ry = camY + (Math.random() - 0.5) * (viewTilesH + 4);

                if (biome === 'indoor' || biome === 'indoor_anomaly') {
                    this.spawn({
                        x: rx, y: ry,
                        vx: (Math.random() - 0.5) * 0.18,
                        vy: -0.14 - Math.random() * 0.16,
                        life: 1.8 + Math.random() * 1.4,
                        size: 1.6,
                        color: biome === 'indoor_anomaly' ? '#c084fc' : '#64748b',
                        glow: biome === 'indoor_anomaly',
                    });
                } else if (this.weather === 'rain') {
                    this.spawn({
                        x: rx, y: ry - 2,
                        vx: -1.4,
                        vy: 12.5,
                        life: 0.42,
                        size: 2.2,
                        color: '#7dd3fc',
                        kind: 'streak',
                        glow: false,
                    });
                    if (Math.random() < 0.35) {
                        this.spawn({ x: rx, y: ry, life: 0.24, size: 0.22, color: '#93c5fd', kind: 'splash' });
                    }
                } else if (this.weather === 'duststorm' || biome === 'desert') {
                    this.spawn({
                        x: rx - 2, y: ry,
                        vx: this.weather === 'duststorm' ? 7.5 : 1.6,
                        vy: 0.5 + (Math.random() - 0.5) * 0.6,
                        life: 1.1,
                        size: this.weather === 'duststorm' ? 2.5 : 1.8,
                        color: '#d4a373',
                    });
                } else if (biome === 'anomaly') {
                    this.spawn({
                        x: rx, y: ry,
                        vx: (Math.random() - 0.5) * 0.7,
                        vy: -0.5 - Math.random() * 0.7,
                        life: 1.3 + Math.random() * 0.9,
                        size: 2.2,
                        color: Math.random() < 0.5 ? '#c084fc' : '#2ef2d6',
                        glow: true,
                    });
                } else {
                    // Night fireflies or daytime pollen/dust motes
                    const isNight = timeOfDay < 6.5 || timeOfDay > 19.0;
                    this.spawn({
                        x: rx, y: ry,
                        vx: (Math.random() - 0.5) * 0.45,
                        vy: -0.15 + (Math.random() - 0.5) * 0.35,
                        life: 1.8 + Math.random() * 1.5,
                        size: isNight ? 2.2 : 1.6,
                        color: isNight ? '#a3e635' : '#cbd5e1',
                        glow: isNight,
                    });
                }
            }
        }

        // Integrate particles
        for (let i = this.particles.length - 1; i >= 0; i--) {
            const p = this.particles[i];
            p.life -= dt;
            if (p.life <= 0) {
                this.particles.splice(i, 1);
                continue;
            }
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            if (p.gravity) {
                p.vz -= p.gravity * dt;
                p.z = Math.max(0, p.z + p.vz * dt);
            }
        }

        // Integrate afterimages
        for (let i = this.afterimages.length - 1; i >= 0; i--) {
            this.afterimages[i].life -= dt;
            if (this.afterimages[i].life <= 0) this.afterimages.splice(i, 1);
        }

        // Integrate floating texts
        for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
            const ft = this.floatingTexts[i];
            ft.age += dt;
            ft.y -= dt * 0.75;
            if (ft.age >= ft.maxAge) this.floatingTexts.splice(i, 1);
        }
    }

    render(ctx, camX, camY, viewW, viewH, tileScreenPx) {
        const halfW = viewW * 0.5;
        const halfH = viewH * 0.5;

        ctx.save();
        for (let i = 0; i < this.particles.length; i++) {
            const p = this.particles[i];
            const sx = Math.round((p.x - camX) * tileScreenPx + halfW);
            const sy = Math.round((p.y - p.z - camY) * tileScreenPx + halfH);
            if (sx < -64 || sy < -64 || sx > viewW + 64 || sy > viewH + 64) continue;

            const t = p.life / p.maxLife;
            ctx.globalAlpha = Math.max(0, Math.min(1, t < 0.25 ? t / 0.25 : (t > 0.85 ? (1 - t) / 0.15 : 0.92)));
            ctx.globalCompositeOperation = p.glow ? 'lighter' : 'source-over';

            if (p.kind === 'streak') {
                ctx.strokeStyle = p.color;
                ctx.lineWidth = Math.max(1.5, p.size * 0.65);
                ctx.beginPath();
                ctx.moveTo(sx, sy);
                ctx.lineTo(sx - p.vx * 1.4, sy - p.vy * 1.4);
                ctx.stroke();
            } else if (p.kind === 'ring') {
                const rad = (1 - t) * p.size * tileScreenPx;
                ctx.strokeStyle = p.color;
                ctx.lineWidth = Math.max(2, 4 * t);
                ctx.beginPath();
                ctx.arc(sx, sy, Math.max(2, rad), 0, Math.PI * 2);
                ctx.stroke();
            } else if (p.kind === 'splash') {
                const rad = (1 - t) * p.size * tileScreenPx;
                ctx.strokeStyle = p.color;
                ctx.lineWidth = 1.5;
                ctx.beginPath();
                ctx.ellipse(sx, sy, Math.max(2, rad), Math.max(1, rad * 0.5), 0, 0, Math.PI * 2);
                ctx.stroke();
            } else {
                const s = Math.max(2, Math.round(p.size * (tileScreenPx / 48)));
                ctx.fillStyle = p.color;
                ctx.fillRect(sx - (s >> 1), sy - (s >> 1), s, s);
            }
        }

        // Crisp floating damage / reward texts
        ctx.globalCompositeOperation = 'source-over';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (const ft of this.floatingTexts) {
            const sx = Math.round((ft.x - camX) * tileScreenPx + halfW);
            const sy = Math.round((ft.y - camY) * tileScreenPx + halfH);
            const t = ft.age / ft.maxAge;
            ctx.globalAlpha = t > 0.7 ? Math.max(0, (1 - t) / 0.3) : 1;
            const fontSize = Math.round(14 * ft.scale);
            ctx.font = `700 ${fontSize}px "Courier New", monospace`;
            ctx.fillStyle = '#06080f';
            ctx.fillText(ft.text, sx + 1, sy + 2);
            ctx.fillText(ft.text, sx - 1, sy + 1);
            ctx.fillStyle = ft.color;
            ctx.fillText(ft.text, sx, sy);
        }
        ctx.restore();
    }
}
