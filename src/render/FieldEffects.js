// Visible survey cues use the renderer’s snapped camera in both passes.
export function drawTrail(ctx, nav, pulse, ox, oy, tile, time, calm) {
    if (!pulse || !nav.path.length) return;
    ctx.save();
    ctx.fillStyle = nav.color;
    ctx.strokeStyle = '#0d1927';
    ctx.lineWidth = 2;
    const fade = Math.min(1, 5 - pulse.age);
    for (let i = 0; i < Math.min(nav.path.length, 26); i++) {
        const p = nav.path[i];
        if (Math.hypot(p.x - pulse.x, p.y - pulse.y) > pulse.radius) break;
        const x = Math.round(ox + p.x * tile), y = Math.round(oy + p.y * tile);
        const beat = calm ? .75 : .66 + .32 * Math.cos(time * 5 - i);
        ctx.globalAlpha = beat * fade;
        ctx.beginPath();
        ctx.moveTo(x, y - 5);
        ctx.lineTo(x + 5, y);
        ctx.lineTo(x, y + 5);
        ctx.lineTo(x - 5, y);
        ctx.closePath();
        ctx.stroke();
        ctx.fill();
    }
    ctx.restore();
}

function drawPulse(ctx, map, pulse, ox, oy, tile, calm, reduceFlashing) {
    const x = Math.round(ox + pulse.x * tile), y = Math.round(oy + pulse.y * tile);
    const progress = Math.min(pulse.age / .95, 1);
    const radius = calm ? pulse.radius : pulse.radius * (1 - (1 - progress) ** 2);
    ctx.save();
    if (progress < 1 && !calm) {
        ctx.globalAlpha = (1 - progress) * (reduceFlashing ? .38 : .9);
        const r = Math.max(1, radius * tile);
        const g = ctx.createRadialGradient(x, y, r * .65, x, y, r);
        g.addColorStop(0, '#25ffc900');
        g.addColorStop(.88, '#3fffe551');
        g.addColorStop(1, '#b0fffe88');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#95fff8';
        ctx.stroke();
        ctx.setLineDash([3, 9]);
        ctx.beginPath();
        ctx.arc(x, y, r * .93, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
    }
    ctx.globalAlpha = Math.min(1, 5 - pulse.age);
    ctx.font = '700 12px Chakra, monospace';
    ctx.textAlign = 'center';
    for (const m of pulse.marks) {
        if (m.distance > radius || map.props[Math.floor(m.y)][Math.floor(m.x)] !== m.prop) continue;
        const mx = Math.round(ox + m.x * tile), my = Math.round(oy + (m.y - .21) * tile);
        const d = Math.round(tile * .42);
        ctx.fillStyle = '#6affeb';
        for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
            ctx.fillRect(mx + d * dx, my + d * dy, -dx * 10, -dy * 2);
            ctx.fillRect(mx + d * dx, my + d * dy, -dx * 2, -dy * 10);
        }
        const w = ctx.measureText(m.label).width + 12;
        ctx.fillStyle = '#001720eb';
        ctx.fillRect(mx - w / 2, my + d + 3, w, 18);
        ctx.fillStyle = '#a5fff2';
        ctx.fillText(m.label, mx, my + d + 16);
    }
    ctx.restore();
}

export function drawSurvey(ctx, map, state, scanner, nav, ox, oy, tile, time, prompt) {
    const { reducedMotion, reduceFlashing, showWaypoints } = state.settings;
    if (scanner.pulse) drawPulse(ctx, map, scanner.pulse, ox, oy, tile, reducedMotion, reduceFlashing);
    const target = showWaypoints && nav.local;
    const tape = scanner.nearby;
    const bob = reducedMotion ? 0 : Math.round(Math.sin(time * 2.8) * 3);
    ctx.save();
    if (target && !(tape && tape.x === target.x && tape.y === target.y) &&
        !(prompt && prompt.x === target.x && prompt.y === target.y)) {
        const x = Math.round(ox + target.x * tile);
        const y = Math.round(oy + (target.y - .96) * tile) + bob;
        ctx.translate(x, y);
        ctx.rotate(Math.PI / 4);
        ctx.lineWidth = 2;
        ctx.fillStyle = '#061223de';
        ctx.strokeStyle = nav.color;
        ctx.fillRect(-8, -8, 16, 16);
        ctx.strokeRect(-8, -8, 16, 16);
        ctx.fillStyle = nav.color;
        ctx.fillRect(-3, -3, 6, 6);
    }
    ctx.restore();
    if (tape && !(prompt && prompt.x === tape.x && prompt.y === tape.y)) {
        const x = Math.round(ox + tape.x * tile), y = Math.round(oy + (tape.y - 1) * tile) + bob;
        ctx.fillStyle = '#071420ea';
        ctx.fillRect(x - 20, y - 13, 40, 26);
        ctx.fillStyle = '#ffce70';
        for (let i = -3; i <= 3; i++) {
            const height = reducedMotion ? 8 - Math.abs(i) * 2 : Math.round(2 + 7 * Math.abs(Math.cos(time * 3 + i)) * (1 - Math.abs(i) / 4));
            ctx.fillRect(x + i * 5 - 1, y - height, 3, height * 2);
        }
        ctx.fillRect(x - 4, y + 13, 9, 2);
        ctx.fillRect(x - 2, y + 15, 5, 2);
    }
}

// Side walls of the silo, seen beyond the lit floor of small rooms.
// Static ribbing, conduits and vents are baked once per viewport.
export function drawHull(width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#060d19';
    ctx.fillRect(0, 0, width, height);
    for (let i = 0; i < width; i += 112) {
        ctx.fillStyle = '#0c1a2b';
        ctx.fillRect(i, 0, 92, height);
        ctx.fillStyle = '#122134';
        ctx.fillRect(i + 5, 0, 3, height);
        ctx.fillRect(i + 12, 0, 3, height);
        for (let j = -100; j < height; j += 178) {
            ctx.fillStyle = '#060f1b';
            ctx.fillRect(i + 23, j + 14, 58, 146);
            ctx.fillStyle = '#122438';
            ctx.fillRect(i, j, 110, 5);
            for (let k = 0; k < 9; k++) ctx.fillRect(i + 27, j + 20 + k * 8, 50, 3);
            ctx.fillStyle = '#183446';
            ctx.fillRect(i + 27, j + 146, 22, 4);
            ctx.fillStyle = '#206575';
            ctx.fillRect(i + 70, j + 146, 5, 4);
        }
    }
    const g = ctx.createRadialGradient(width / 2, height / 2, 10, width / 2, height / 2, Math.max(width, height) * .58);
    g.addColorStop(0, '#15375d38');
    g.addColorStop(1, '#00030cea');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
    return canvas;
}
