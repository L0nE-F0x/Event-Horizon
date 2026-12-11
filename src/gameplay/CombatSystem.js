// ============================================================
// Event Horizon — Real-Time Top-Down Action-RPG Combat System
// Plasma Sidearm + Close Energy Blade + Cyber-Dash + EMP/Frag/Stim
// Crisp hit feedback, rate-capped hitstop, telegraphed enemy attacks
// ============================================================
import { isPointSolid, moveWithCollision } from './EntitySystem.js';

export class CombatSystem {
    constructor(state, audio, particles, renderer) {
        this.state = state;
        this.audio = audio;
        this.particles = particles;
        this.renderer = renderer;

        this.projectiles = [];
        this.slashes = [];
        this.attackCooldown = 0;
        this.dashCooldown = 0;
        this.dashTimer = 0;
        this.dashVx = 0;
        this.dashVy = 0;
        this.invulnTimer = 0;
        this.hitstopTimer = 0;
        this.hitstopLockout = 0;
        this._afterimageAccum = 0;
    }

    reset() {
        this.projectiles.length = 0;
        this.slashes.length = 0;
        this.attackCooldown = 0;
        this.dashCooldown = 0;
        this.dashTimer = 0;
        this.invulnTimer = 0;
        this.hitstopTimer = 0;
    }

    spawnProjectile(x, y, vx, vy, damage, friendly) {
        this.projectiles.push({ x, y, vx, vy, damage, friendly, life: 1.15 });
    }

    // The blade sweeps the half-circle the player faces (plus a little behind the shoulder),
    // matching the drawn arc; point-blank foes are always caught.
    _inBladeArc(dx, dy, d, dirVec) {
        if (d < 0.45) return true;
        return (dx * dirVec.x + dy * dirVec.y) / d > -0.25;
    }

    tryPlayerAttack(entities, aimWorldPos = null) {
        if (this.attackCooldown > 0) return false;
        const pl = this.state.player;
        const dirVec = this._getAimDirection(pl, aimWorldPos);
        pl.dir = Math.abs(dirVec.x) > Math.abs(dirVec.y)
            ? (dirVec.x >= 0 ? 'right' : 'left')
            : (dirVec.y >= 0 ? 'down' : 'up');

        // Auto-select the Energy Blade when a hostile is within close quarters (< 1.75 tiles) AND
        // inside the arc the blade will sweep. A foe behind you must not swallow the shot you aimed ahead.
        let closeHostile = null;
        for (const npc of entities.activeNPCs) {
            if (!npc.isHostile || npc.dead || npc.hidden) continue;
            const d = Math.hypot(npc.x - pl.x, npc.y - pl.y);
            if (d <= 1.75 && this._inBladeArc(npc.x - pl.x, npc.y - pl.y, d, dirVec)) {
                closeHostile = npc;
                break;
            }
        }

        const angle = Math.atan2(dirVec.y, dirVec.x);
        pl.attackTimer = 0.22;

        if (closeHostile) {
            // Sweeping Cyan Energy Blade Arc
            this.attackCooldown = 0.28;
            const dmg = 18 + this.state.stats.strength * 7;
            this.slashes.push({ x: pl.x, y: pl.y, angle, radius: 1.55, life: 0.16, maxLife: 0.16 });
            this.audio.play('slash');

            for (const npc of [...entities.activeNPCs]) {
                if (!npc.isHostile || npc.dead || npc.hidden) continue;
                const dx = npc.x - pl.x;
                const dy = npc.y - pl.y;
                const d = Math.hypot(dx, dy);
                if (d <= 1.85 && this._inBladeArc(dx, dy, d, dirVec)) {
                    this.damageEnemy(npc, dmg, dx / Math.max(0.1, d), dy / Math.max(0.1, d), entities);
                }
            }
            return true;
        }

        // Plasma Sidearm Bolt
        this.attackCooldown = 0.26;
        const dmg = 14 + this.state.stats.hacking * 5 + this.state.stats.strength * 2;
        const speed = 13.5;
        this.spawnProjectile(
            pl.x + dirVec.x * 0.45,
            pl.y + dirVec.y * 0.45,
            dirVec.x * speed,
            dirVec.y * speed,
            dmg,
            true,
        );
        this.particles.burst(pl.x + dirVec.x * 0.5, pl.y + dirVec.y * 0.5, 5, '#2ef2d6', 2.4, 2.0, 0.16, true);
        this.audio.play('shoot');
        return true;
    }

    tryDash(moveVec) {
        const pl = this.state.player;
        if (this.dashCooldown > 0 || pl.stamina < 30) return false;
        let dx = moveVec.x, dy = moveVec.y;
        if (dx === 0 && dy === 0) {
            const d = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[pl.dir] || [0, 1];
            dx = d[0]; dy = d[1];
        }
        const mag = Math.hypot(dx, dy) || 1;
        this.dashVx = (dx / mag) * 15.5;
        this.dashVy = (dy / mag) * 15.5;
        this.dashTimer = 0.17;
        this.invulnTimer = 0.30;
        this.dashCooldown = 0.45;
        pl.stamina = Math.max(0, pl.stamina - 30);
        this.particles.burst(pl.x, pl.y, 8, '#2ef2d6', 2.5, 2.2, 0.26, true);
        this.audio.play('dash');
        return true;
    }

    useGadget(entities) {
        const pl = this.state.player;
        const nearbyHostiles = entities.activeNPCs.filter(n => n.isHostile && !n.dead && !n.hidden && Math.hypot(n.x - pl.x, n.y - pl.y) < 5.5);

        // 0. Badly hurt: a Stim comes before any grenade
        if (pl.hp < pl.maxHp * 0.4 && this.state.hasItem('Stim Pack')) {
            return this._useStim(pl);
        }

        // 1. EMP Grenade against hostiles (huge bonus vs drones + 3s stun!)
        if (nearbyHostiles.length > 0 && this.state.hasItem('EMP Grenade')) {
            this.state.removeItem('EMP Grenade', 1);
            this.particles.ring(pl.x, pl.y, '#38bdf8', 4.5, 0.45);
            this.particles.burst(pl.x, pl.y, 20, '#38bdf8', 4.5, 2.6, 0.45, true);
            this.audio.play('emp');
            this.renderer.addTrauma(0.45, this.state.settings.screenShake);
            for (const foe of nearbyHostiles) {
                foe.stunTimer = 3.2;
                const dmg = foe.enemyType === 'drone' ? 62 : 28;
                this.damageEnemy(foe, dmg, 0, 0, entities);
            }
            this.particles.addFloatingText(pl.x, pl.y - 0.8, 'EMP PULSE!', '#38bdf8', 1.15);
            return 'emp';
        }

        // 2. Frag Charge AoE Blast
        if (nearbyHostiles.length > 0 && this.state.hasItem('Frag Charge')) {
            this.state.removeItem('Frag Charge', 1);
            this.particles.ring(pl.x, pl.y, '#ff9e3d', 3.8, 0.4);
            this.particles.burst(pl.x, pl.y, 24, '#ff7b3d', 5.2, 3.0, 0.5, true);
            this.audio.play('explosion');
            this.renderer.addTrauma(0.65, this.state.settings.screenShake);
            for (const foe of nearbyHostiles) {
                const dx = foe.x - pl.x, dy = foe.y - pl.y;
                const d = Math.hypot(dx, dy) || 1;
                this.damageEnemy(foe, 55, dx / d, dy / d, entities);
            }
            this.particles.addFloatingText(pl.x, pl.y - 0.8, 'FRAG BLAST!', '#ff9e3d', 1.15);
            return 'frag';
        }

        // 3. Quick Stim Pack heal
        if (pl.hp < pl.maxHp && this.state.hasItem('Stim Pack')) {
            return this._useStim(pl);
        }

        // 4. Quick Eat first food if hungry
        const foodKey = Object.keys(this.state.items).find(k => ['Ration Pack', 'Canned Stew', 'Grilled Rat', 'Synth Jerky', 'Energy Bar', 'Fresh Fruit', 'Nutrient Paste', 'Mystery Meat'].includes(k) && this.state.items[k] > 0);
        if (foodKey && (this.state.hunger < 85 || pl.hp < pl.maxHp)) {
            this.state.eatFood(foodKey);
            this.particles.addFloatingText(pl.x, pl.y - 0.7, `ATE ${foodKey.toUpperCase()}`, '#f5b942', 0.95);
            this.audio.play('eat');
            return 'food';
        }

        this.particles.addFloatingText(pl.x, pl.y - 0.7, 'NO GADGET READY', '#94a3b8', 0.9);
        return null;
    }

    _useStim(pl) {
        this.state.removeItem('Stim Pack', 1);
        const gained = this.state.heal(35);
        this.particles.ring(pl.x, pl.y, '#4ade80', 1.5, 0.35);
        this.particles.addFloatingText(pl.x, pl.y - 0.7, `+${gained} HP`, '#4ade80', 1.05);
        this.audio.play('heal');
        return 'stim';
    }

    damageEnemy(npc, amount, kbX, kbY, entities) {
        if (npc.dead) return;
        npc.hp = (npc.hp ?? npc.maxHp ?? 50) - amount;
        npc.hitFlash = 0.14;
        npc.aggro = true;
        npc.provokedTimer = 6; // Fights back even if the player retreats into a safe zone
        // Knockback slides along walls instead of shoving the enemy into them
        const map = this._map;
        if (map && (kbX || kbY)) moveWithCollision(map, npc, kbX * 0.22, kbY * 0.22, 0.25);

        const sparkColor = npc.enemyType === 'drone' ? '#ffd166' : '#f87171';
        this.particles.burst(npc.x, npc.y, 9, sparkColor, 3.2, 2.4, 0.3, true);
        const jitterX = (Math.random() - 0.5) * 0.48;
        const jitterY = -1.05 - Math.random() * 0.25;
        this.particles.addFloatingText(npc.x + jitterX, npc.y + jitterY, `-${Math.round(amount)}`, '#fde047', 1.05);

        if (npc.hp <= 0) {
            entities.defeatEntityById(npc.id);
            this.renderer.addTrauma(0.32, this.state.settings.screenShake);
            // Rate-capped crisp 42ms hitstop on kills
            if (this.hitstopLockout <= 0 && !this.state.settings.reducedMotion) {
                this.hitstopTimer = 0.042;
                this.hitstopLockout = 0.55;
            }
        } else {
            this.audio.play('hit');
            this.renderer.addTrauma(0.14, this.state.settings.screenShake);
        }
    }

    updateHostileAI(npc, pl, dt, map) {
        const dx = pl.x - npc.x;
        const dy = pl.y - npc.y;
        const dist = Math.hypot(dx, dy) || 0.001;
        npc.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');

        const attackRange = npc.range || 1.4;

        // Wind-up telegraph phase (0.42s readable red ring before strike/shot!)
        if (npc.windupTimer > 0) {
            npc.moving = false;
            npc.windupTimer -= dt;
            if (npc.windupTimer <= 0) {
                npc.attackAnim = 0.25;
                npc.attackCooldown = npc.meleeOnly ? 1.25 : 1.55;
                if (npc.meleeOnly) {
                    if (dist <= attackRange + 0.55) {
                        this._hitPlayer(npc.attackDamage || 12, dx / dist, dy / dist);
                    }
                } else {
                    const spd = 8.6;
                    this.spawnProjectile(npc.x, npc.y, (dx / dist) * spd, (dy / dist) * spd, npc.attackDamage || 11, false);
                    this.audio.play('shoot');
                }
            }
            return;
        }

        if (dist <= attackRange && npc.attackCooldown <= 0) {
            npc.windupTimer = 0.42;
            npc.moving = false;
            return;
        }

        if (dist > (npc.meleeOnly ? 0.95 : attackRange * 0.72)) {
            const spd = (npc.speed || 2.3) * dt;
            npc.moving = moveWithCollision(map, npc, (dx / dist) * spd, (dy / dist) * spd, 0.25);
            npc.animTime += dt;
        } else {
            npc.moving = false;
        }
    }

    _hitPlayer(rawDmg, dirX, dirY) {
        if (this.invulnTimer > 0) return;
        const dealt = this.state.takeDamage(rawDmg, { x: dirX, y: dirY });
        if (dealt <= 0) return;
        this.invulnTimer = 0.55;
        this.state.player.hitFlash = 0.25;
        this.particles.burst(this.state.player.x, this.state.player.y, 10, '#ef4444', 3.0, 2.5, 0.35, true);
        this.particles.addFloatingText(this.state.player.x, this.state.player.y - 1.32, `-${dealt}`, '#ef4444', 1.15);
        this.renderer.addTrauma(0.45, this.state.settings.screenShake);
        this.audio.play('damage');
    }

    _getAimDirection(pl, aimWorldPos) {
        if (aimWorldPos) {
            const dx = aimWorldPos.x - pl.x;
            const dy = aimWorldPos.y - pl.y;
            const d = Math.hypot(dx, dy);
            if (d > 0.25) return { x: dx / d, y: dy / d };
        }
        const map = { up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } };
        return map[pl.dir] || { x: 0, y: 1 };
    }

    update(dt, map, entities) {
        this._map = map;
        const pl = this.state.player;
        if (this.attackCooldown > 0) this.attackCooldown -= dt;
        if (this.dashCooldown > 0) this.dashCooldown -= dt;
        if (this.invulnTimer > 0) this.invulnTimer -= dt;
        if (this.hitstopLockout > 0) this.hitstopLockout -= dt;
        if (pl.attackTimer > 0) pl.attackTimer = Math.max(0, pl.attackTimer - dt);
        if (pl.hitFlash > 0) pl.hitFlash = Math.max(0, pl.hitFlash - dt);

        // Stamina regeneration
        pl.stamina = Math.min(pl.maxStamina, pl.stamina + dt * 32);

        // Active Cyber-Dash motion + cyan afterimage trail
        if (this.dashTimer > 0) {
            this.dashTimer -= dt;
            moveWithCollision(map, pl, this.dashVx * dt, this.dashVy * dt, 0.25);
            this._afterimageAccum += dt;
            if (this._afterimageAccum >= 0.035) {
                this._afterimageAccum = 0;
                this.particles.addAfterimage(pl.x, pl.y, pl.dir, 1);
            }
        }

        // Update slashes
        for (let i = this.slashes.length - 1; i >= 0; i--) {
            this.slashes[i].life -= dt;
            if (this.slashes[i].life <= 0) this.slashes.splice(i, 1);
        }

        // Update projectiles
        for (let i = this.projectiles.length - 1; i >= 0; i--) {
            const p = this.projectiles[i];
            p.life -= dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;

            if (p.life <= 0 || isPointSolid(map, p.x, p.y, 0.12)) {
                this.particles.burst(p.x, p.y, 5, p.friendly ? '#2ef2d6' : '#ff6b6b', 2.0, 2.0, 0.2, true);
                this.projectiles.splice(i, 1);
                continue;
            }

            if (p.friendly) {
                let hit = false;
                for (const npc of [...entities.activeNPCs]) {
                    if (!npc.isHostile || npc.dead || npc.hidden) continue;
                    if (Math.hypot(npc.x - p.x, npc.y - p.y) < 0.62) {
                        const spd = Math.hypot(p.vx, p.vy) || 1;
                        this.damageEnemy(npc, p.damage, p.vx / spd, p.vy / spd, entities);
                        hit = true;
                        break;
                    }
                }
                if (hit) this.projectiles.splice(i, 1);
            } else {
                if (Math.hypot(pl.x - p.x, pl.y - p.y) < 0.52) {
                    const spd = Math.hypot(p.vx, p.vy) || 1;
                    this._hitPlayer(p.damage, p.vx / spd, p.vy / spd);
                    this.projectiles.splice(i, 1);
                }
            }
        }
    }
}
