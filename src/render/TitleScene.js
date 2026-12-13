// Painted coordinates of title_scene.webp. The image and this layer resize together.

export class TitleScene {
    constructor(canvas) {
        this.ctx = canvas.getContext('2d');
        this.lastTime = -1;
        this.stars = Array.from({ length: 240 }, (_, i) => ({
            x: Math.floor(Math.random() * 1344),
            y: Math.floor(Math.random() * 315),
            speed: 0.5 + Math.random(),
            size: i % 19 === 0 ? 2 : 1,
        }));
    }

    render(time, { reducedMotion, reduceFlashing }) {
        const t = reducedMotion ? 0 : time / 1000;
        if (this.lastTime === t || (t > this.lastTime && t - this.lastTime < 1 / 30)) return;
        this.lastTime = t;
        const ctx = this.ctx;
        const lightTime = reduceFlashing ? 0 : t;
        ctx.clearRect(0, 0, 1344, 756);
        ctx.save();
        const halo = (x, y, r, color) => {
            const g = ctx.createRadialGradient(x, y, 0, x, y, r);
            g.addColorStop(0, color);
            g.addColorStop(1, 'transparent');
            ctx.fillStyle = g;
            ctx.fillRect(x - r, y - r, r * 2, r * 2);
        };
        const star = (x, y, s, col) => {
            ctx.fillStyle = col;
            ctx.fillRect(x - 2*s, y, 5*s, s);
            ctx.fillRect(x, y - 3*s, s, 7*s);
            ctx.fillRect(x - 1, y - 1, s + 2, s + 2);
        };
        for (const [i, { x, y, speed, size }] of this.stars.entries()) {
            ctx.globalAlpha = (.58 + .37 * Math.sin(lightTime * speed + i)) * (1 - y / 340);
            ctx.fillStyle = '#9feeff';
            if (size === 2) star(x, y, size, i % 2 ? '#ffdb97' : '#b2eeff');
            else ctx.fillRect(x, y, i % 3 ? 1 : 2, i % 3 ? 1 : 2);
        }
        ctx.globalAlpha = 1;
        // A distant shower with a long quiet interval between pairs.
        for (let i = 0; i < 2; i++) {
            const u = (t + i * 0.48) % 9;
            if (u > 1.6) continue;
            const x = 1270 - u * 202 - i * 34, y = 10 + u * 142 + i * 42;
            for (let j = 0; j < 72; j += 2) {
                ctx.globalAlpha = (1 - j / 72) * Math.sin(u / 1.6 * Math.PI);
                ctx.fillStyle = i ? '#8ff6ff' : '#ffdfaa';
                ctx.fillRect(Math.round(x + j), Math.round(y - j * .7), 2, 2);
            }
        }
        ctx.globalAlpha = 1;
        halo(893, 182, 176, '#4231b44a');
        halo(906, 62, 38, '#36efffbf');
        star(906, 61, 2, '#dbffff');
        // Sparks orbit in front of the spire and disappear behind it on the far side.
        ctx.save();
        ctx.translate(892, 175);
        ctx.rotate(-0.156);
        for (let i = 0; i < 3; i++) {
            const rx = 159 + i * 18, ry = 40 + i * 6;
            ctx.strokeStyle = ['#57fff772', '#bd81ff99', '#64eaff4d'][i];
            ctx.lineWidth = i === 1 ? 2 : 1;
            ctx.beginPath();
            ctx.ellipse(0, 0, rx, ry, 0, -1.31, 4.45);
            ctx.stroke();
            for (let j = 0; j < 34; j++) {
                const a = j * 2.4 + i * 2.13 + t * (.18 + i * .06);
                const x = rx * Math.cos(a);
                const y = ry * Math.sin(a);
                if (Math.abs(x) < 46 && y < 0) continue;
                if (j % 14 === 0) {
                    halo(x, y, 18, '#37c8ffbf');
                    star(x, y, 1.5, '#d1ffff');
                } else {
                    ctx.fillStyle = i === 1 ? '#eeacffb3' : '#53e9ff97';
                    ctx.fillRect(x, y + j % 9 - 4, 2, 2);
                }
            }
        }
        ctx.restore();
        halo(883, 460, 125, '#8958ed63');
        halo(1204, 620, 122, '#ff772080');
        halo(1205, 616, 46 + 3 * Math.sin(lightTime * 6), '#ff9d37ab');
        for (let i = 0; i < 59; i++) {
            const u = (i * .619 + t * (.22 + .034 * (i % 7))) % 1;
            const x = 1205 + (i % 19 - 9) * (1.8 + u * 4) + u * 61 + Math.sin(u * 9 + i) * 6;
            const y = 617 - u * (64 + (i % 16) * 9);
            ctx.globalAlpha = 1 - u;
            ctx.fillStyle = i % 3 ? '#ff9e32' : '#ffe495';
            ctx.fillRect(Math.round(x), Math.round(y), 2, i % 3 ? 3 : 5);
        }
        ctx.restore();
    }
}
