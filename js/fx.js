// High-DPI Canvas Particle FX + Floating XP Popups + Haptics

const PALETTE_WIN = ['#10b981', '#34d399', '#fbbf24', '#38bdf8', '#ffffff'];
const PALETTE_GOLD = ['#fbbf24', '#f59e0b', '#fef08a', '#34d399', '#ffffff'];

class EffectsEngine {
  constructor() {
    this.canvas = null;
    this.ctx = null;
    this.particles = [];
    this.rings = [];
    this.raf = null;
    this.reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  init() {
    this.canvas = document.getElementById('fx-canvas');
    if (!this.canvas) return;
    this.ctx = this.canvas.getContext('2d');
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    if (!this.canvas || !this.ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(window.innerWidth * dpr);
    this.canvas.height = Math.floor(window.innerHeight * dpr);
    this.canvas.style.width = `${window.innerWidth}px`;
    this.canvas.style.height = `${window.innerHeight}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  vibrate(pattern) {
    if (navigator.vibrate) {
      try { navigator.vibrate(pattern); } catch { /* ignore */ }
    }
  }

  burstFromElement(el, { count = 34, gold = false } = {}) {
    if (this.reducedMotion || !el) return;
    const rect = el.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    this.burst(x, y, { count, colors: gold ? PALETTE_GOLD : PALETTE_WIN, ring: true });
  }

  burst(x, y, { count = 32, colors = PALETTE_WIN, ring = false } = {}) {
    if (this.reducedMotion) return;
    if (!this.canvas) this.init();
    if (!this.ctx) return;

    if (ring) {
      this.rings.push({
        x, y,
        r: 14,
        maxR: 118,
        alpha: 0.72,
        color: colors[0],
      });
    }

    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
      const speed = 3.2 + Math.random() * 6.8;
      const isStar = i % 5 === 0;
      this.particles.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 2.6,
        size: isStar ? 7 + Math.random() * 4 : 5 + Math.random() * 5,
        color: colors[Math.floor(Math.random() * colors.length)],
        rotation: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 0.3,
        gravity: 0.18 + Math.random() * 0.08,
        life: 1,
        decay: 0.016 + Math.random() * 0.012,
        shape: isStar ? 'star' : (i % 2 === 0 ? 'rect' : 'circle'),
      });
    }
    this.startLoop();
  }

  fireworks() {
    if (this.reducedMotion) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const bursts = [
      [w * 0.25, h * 0.28, 0],
      [w * 0.75, h * 0.26, 220],
      [w * 0.5, h * 0.18, 460],
      [w * 0.35, h * 0.4, 720],
      [w * 0.65, h * 0.4, 960],
    ];
    bursts.forEach(([x, y, delay]) => {
      setTimeout(() => this.burst(x, y, { count: 44, colors: PALETTE_GOLD, ring: true }), delay);
    });
  }

  spawnPopup(el, text, variant = '') {
    const layer = document.getElementById('popup-layer');
    if (!layer || !el) return;
    const rect = el.getBoundingClientRect();
    const pop = document.createElement('div');
    pop.className = `xp-popup ${variant ? `xp-popup--${variant}` : ''}`;
    pop.textContent = text;
    pop.style.left = `${Math.max(70, Math.min(window.innerWidth - 70, rect.left + rect.width / 2))}px`;
    pop.style.top = `${Math.max(60, rect.top + 8)}px`;
    layer.appendChild(pop);
    setTimeout(() => pop.remove(), 1000);
  }

  startLoop() {
    if (this.raf) return;
    const step = () => {
      const ctx = this.ctx;
      if (!ctx) return;
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

      // Shockwave rings
      for (let i = this.rings.length - 1; i >= 0; i--) {
        const ring = this.rings[i];
        ring.r += (ring.maxR - ring.r) * 0.14;
        ring.alpha -= 0.036;
        if (ring.alpha <= 0.01) {
          this.rings.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = ring.alpha;
        ctx.strokeStyle = ring.color;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(ring.x, ring.y, ring.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Particles
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vy += p.gravity;
        p.vx *= 0.985;
        p.rotation += p.vr;
        p.life -= p.decay;
        if (p.life <= 0) {
          this.particles.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;
        if (p.shape === 'rect') {
          ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65);
        } else if (p.shape === 'circle') {
          ctx.beginPath();
          ctx.arc(0, 0, p.size / 2.2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // 4-point sparkle
          const s = p.size * 0.6;
          ctx.beginPath();
          for (let j = 0; j < 8; j++) {
            const rad = j % 2 === 0 ? s : s * 0.35;
            const a = (Math.PI * j) / 4;
            if (j === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
            else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
          }
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }

      if (this.particles.length > 0 || this.rings.length > 0) {
        this.raf = requestAnimationFrame(step);
      } else {
        this.raf = null;
      }
    };
    this.raf = requestAnimationFrame(step);
  }
}

export const fx = new EffectsEngine();
