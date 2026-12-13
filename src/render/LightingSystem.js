// ============================================================
// Event Horizon — Dynamic 2D Atmospheric Lighting & Day/Night
// Offscreen low-res colored lightmap composited via 'multiply'
// Zero shader recompiles, warm-vs-cool contrast, capped glows
// ============================================================

function lerp(a, b, t) { return a + (b - a) * t; }
function lerpRGB(c1, c2, t) {
    return [
        Math.round(lerp(c1[0], c2[0], t)),
        Math.round(lerp(c1[1], c2[1], t)),
        Math.round(lerp(c1[2], c2[2], t)),
    ];
}

export class LightingSystem {
    constructor() {
        this.canvas = document.createElement('canvas');
        this.ctx = this.canvas.getContext('2d', { alpha: false });
        this.scale = 0.25; // Quarter-res lightmap gives velvety soft light pools at tiny GPU cost
        this.lights = [];
        this.spikeIntensity = 0; // Anomaly Spike world event tint
    }

    resize(viewW, viewH) {
        const lw = Math.max(64, Math.ceil(viewW * this.scale));
        const lh = Math.max(48, Math.ceil(viewH * this.scale));
        if (this.canvas.width !== lw || this.canvas.height !== lh) {
            this.canvas.width = lw;
            this.canvas.height = lh;
        }
    }

    clearLights() {
        this.lights.length = 0;
    }

    addLight(screenX, screenY, radiusPx, r, g, b, intensity = 1.0) {
        this.lights.push({ x: screenX, y: screenY, radius: radiusPx, r, g, b, intensity });
    }

    getAmbientRGB(timeOfDay, biome, weather) {
        if (biome === 'indoor') {
            return [113, 144, 178]; // Moody cool-slate interior lit cleanly by warm lamps/terminals
        }
        if (biome === 'indoor_anomaly') {
            return [135, 108, 178]; // Deep mystical violet interior
        }

        // Smooth 24-hour cycle: Dawn 5-8, Day 8-17, Dusk 17-20.5, Night 20.5-5
        const t = ((timeOfDay % 24) + 24) % 24;
        const NIGHT = [64, 76, 118];    // Readable deep twilight blue (never pitch black!)
        const DAWN  = [224, 174, 152];  // Warm apricot-rose dawn
        const DAY   = [246, 244, 236];  // Crisp bright sunlit wasteland
        const DUSK  = [198, 134, 156];  // Dramatic cyberpunk magenta-amber dusk

        let rgb;
        if (t < 5.0) rgb = NIGHT;
        else if (t < 7.5) rgb = lerpRGB(NIGHT, DAWN, (t - 5.0) / 2.5);
        else if (t < 9.5) rgb = lerpRGB(DAWN, DAY, (t - 7.5) / 2.0);
        else if (t < 17.0) rgb = DAY;
        else if (t < 19.2) rgb = lerpRGB(DAY, DUSK, (t - 17.0) / 2.2);
        else if (t < 21.2) rgb = lerpRGB(DUSK, NIGHT, (t - 19.2) / 2.0);
        else rgb = NIGHT;

        // Biome color grading shift
        if (biome === 'anomaly') {
            rgb = lerpRGB(rgb, [160, 118, 212], 0.42);
        } else if (biome === 'swamp') {
            rgb = lerpRGB(rgb, [152, 184, 172], 0.25);
        } else if (biome === 'desert') {
            rgb = lerpRGB(rgb, [252, 230, 192], 0.22);
        }

        // Weather darkening (gentle so gameplay stays crystal clear)
        if (weather === 'rain') {
            rgb = lerpRGB(rgb, [110, 135, 168], 0.22);
        } else if (weather === 'duststorm') {
            rgb = lerpRGB(rgb, [205, 165, 118], 0.28);
        }

        // Anomaly Spike event pull
        if (this.spikeIntensity > 0.01) {
            rgb = lerpRGB(rgb, [195, 92, 215], Math.min(0.45, this.spikeIntensity * 0.45));
        }

        return rgb;
    }

    getDarknessFactor(timeOfDay, biome) {
        if (biome === 'indoor' || biome === 'indoor_anomaly') return 0.55;
        const t = ((timeOfDay % 24) + 24) % 24;
        if (t >= 9 && t <= 17) return 0.15;
        if (t >= 21 || t <= 5) return 0.95;
        if (t < 9) return lerp(0.95, 0.15, (t - 5) / 4);
        return lerp(0.15, 0.95, (t - 17) / 4);
    }

    /**
     * Keeps the frame's light count bounded. Dense spots (the monolith wall along the map's
     * north-east edge emits 100+ lights) otherwise cost several ms on integrated GPUs.
     * The brightest lights nearest the screen centre win; the rest are dropped this frame.
     */
    _capLights(viewW, viewH, max = 48) {
        const L = this.lights;
        // Drop lights entirely off screen first
        let n = 0;
        for (let i = 0; i < L.length; i++) {
            const l = L[i];
            if (l.x + l.radius < 0 || l.y + l.radius < 0 || l.x - l.radius > viewW || l.y - l.radius > viewH) continue;
            L[n++] = l;
        }
        L.length = n;
        if (n <= max) return;
        const cx = viewW * 0.5, cy = viewH * 0.5, diag = Math.hypot(cx, cy) || 1;
        for (const l of L) l._rank = l.intensity * (1.25 - Math.hypot(l.x - cx, l.y - cy) / diag);
        L.sort((a, b) => b._rank - a._rank);
        L.length = max;
    }

    render(targetCtx, viewW, viewH, timeOfDay, biome, weather) {
        this.resize(viewW, viewH);
        this._capLights(viewW, viewH);
        const lctx = this.ctx;
        const lw = this.canvas.width;
        const lh = this.canvas.height;
        const s = this.scale;

        const [ar, ag, ab] = this.getAmbientRGB(timeOfDay, biome, weather);
        lctx.globalCompositeOperation = 'source-over';
        lctx.fillStyle = `rgb(${ar},${ag},${ab})`;
        lctx.fillRect(0, 0, lw, lh);

        // Add warm & neon dynamic point light pools into lightmap
        lctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < this.lights.length; i++) {
            const L = this.lights[i];
            const lx = L.x * s;
            const ly = L.y * s;
            const lr = Math.max(4, L.radius * s);
            if (lx + lr < 0 || ly + lr < 0 || lx - lr > lw || ly - lr > lh) continue;

            const grad = lctx.createRadialGradient(lx, ly, 0, lx, ly, lr);
            const a1 = Math.min(1, L.intensity);
            grad.addColorStop(0, `rgba(${L.r},${L.g},${L.b},${a1.toFixed(3)})`);
            grad.addColorStop(0.45, `rgba(${L.r},${L.g},${L.b},${(a1 * 0.48).toFixed(3)})`);
            grad.addColorStop(1, `rgba(${L.r},${L.g},${L.b},0)`);
            lctx.fillStyle = grad;
            lctx.fillRect(lx - lr, ly - lr, lr * 2, lr * 2);
        }

        // Composite lightmap over crisp pixel-art frame with multiply
        targetCtx.save();
        targetCtx.imageSmoothingEnabled = true;
        targetCtx.globalCompositeOperation = 'multiply';
        targetCtx.drawImage(this.canvas, 0, 0, viewW, viewH);

        // Subtle additive glow cores ONLY for high-energy emitters (small, jewel-like, never blown out!)
        targetCtx.globalCompositeOperation = 'lighter';
        const nightBoost = this.getDarknessFactor(timeOfDay, biome);
        for (let i = 0; i < this.lights.length; i++) {
            const L = this.lights[i];
            if (L.intensity < 0.4) continue;
            const coreR = L.radius * 0.34;
            const alpha = Math.min(0.33, L.intensity * (0.12 + nightBoost * 0.25));
            const grad = targetCtx.createRadialGradient(L.x, L.y, 0, L.x, L.y, coreR);
            grad.addColorStop(0, `rgba(${L.r},${L.g},${L.b},${alpha.toFixed(3)})`);
            grad.addColorStop(1, `rgba(${L.r},${L.g},${L.b},0)`);
            targetCtx.fillStyle = grad;
            targetCtx.beginPath();
            targetCtx.arc(L.x, L.y, coreR, 0, Math.PI * 2);
            targetCtx.fill();
        }
        targetCtx.restore();
    }
}
