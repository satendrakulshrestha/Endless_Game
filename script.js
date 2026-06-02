/* ═══════════════════════════════════════════════════════════════
   NEON DASH — script.js
   A complete Endless Runner built with HTML5 Canvas + Vanilla JS
   No external libraries. Object-Oriented Architecture.
   Target: 60 FPS on modern devices.
═══════════════════════════════════════════════════════════════ */

'use strict';

/* ──────────────────────────────────────────────────────────────
   §1  CONSTANTS & CONFIG
────────────────────────────────────────────────────────────── */
const CFG = {
  GRAVITY:          0.55,
  JUMP_FORCE:      -13,
  DOUBLE_JUMP_FORCE:-11,
  BASE_SPEED:       5,
  MAX_SPEED:        18,
  SPEED_INC_RATE:   0.0008,   // added per frame
  GROUND_RATIO:     0.78,     // canvas height ratio for ground line
  PLAYER_WIDTH:     38,
  PLAYER_HEIGHT:    52,
  PLAYER_X:         110,
  COIN_SCORE:       10,
  COMBO_WINDOW:     3000,     // ms to maintain combo
  MAGNET_RADIUS:    160,
  SHIELD_DURATION:  6000,
  SPEED_DURATION:   5000,
  MAGNET_DURATION:  7000,
  OBSTACLE_MIN_GAP: 320,
  CLOUD_COUNT:      6,
  STAR_COUNT:       80,
  DAY_CYCLE:        30000,    // ms for full day→night→day
};

/* ──────────────────────────────────────────────────────────────
   §2  AUDIO ENGINE  (Web Audio API — no files needed)
────────────────────────────────────────────────────────────── */
class AudioEngine {
  constructor() {
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.35;
      this.masterGain.connect(this.ctx.destination);
      this.ok = true;
    } catch(e) { this.ok = false; }
  }

  resume() { if (this.ok && this.ctx.state === 'suspended') this.ctx.resume(); }

  _play(freq, type, duration, startVol, endVol, startTime = 0) {
    if (!this.ok) return;
    const t = this.ctx.currentTime + startTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(startVol, t);
    gain.gain.exponentialRampToValueAtTime(Math.max(endVol, 0.001), t + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + duration + 0.01);
  }

  jump() {
    this._play(280, 'sine', 0.15, 0.4, 0.01);
    this._play(420, 'sine', 0.12, 0.25, 0.01, 0.04);
  }
  doubleJump() {
    this._play(380, 'sine', 0.12, 0.4, 0.01);
    this._play(560, 'sine', 0.1, 0.3, 0.01, 0.04);
    this._play(740, 'sine', 0.1, 0.2, 0.01, 0.08);
  }
  coin() {
    this._play(880, 'sine', 0.08, 0.35, 0.01);
    this._play(1320,'sine', 0.06, 0.2, 0.01, 0.06);
  }
  powerup() {
    [300,400,500,650,800].forEach((f,i) => this._play(f,'square',0.15,0.2,0.01,i*0.06));
  }
  death() {
    this._play(400,'sawtooth',0.4,0.5,0.01);
    this._play(250,'sawtooth',0.35,0.4,0.01,0.1);
    this._play(150,'sawtooth',0.3,0.35,0.01,0.22);
    this._play(80, 'sawtooth',0.2,0.3,0.4, 0.35);
  }
  score(val) {
    const f = 300 + Math.min(val, 200);
    this._play(f,'triangle',0.12,0.3,0.01);
  }
  milestone() {
    [400,500,600,800].forEach((f,i) => this._play(f,'triangle',0.2,0.35,0.01,i*0.08));
  }
}

/* ──────────────────────────────────────────────────────────────
   §3  PARTICLE SYSTEM
────────────────────────────────────────────────────────────── */
class Particle {
  constructor(x, y, color, opts = {}) {
    this.x = x; this.y = y;
    this.color = color;
    this.vx = (Math.random() - 0.5) * (opts.spread || 6);
    this.vy = (Math.random() - 0.5) * (opts.spread || 6) - (opts.upForce || 2);
    this.life = 1;
    this.decay = opts.decay || (0.02 + Math.random() * 0.03);
    this.size = opts.size || (2 + Math.random() * 3);
    this.gravity = opts.gravity !== undefined ? opts.gravity : 0.12;
    this.shape = opts.shape || 'circle'; // 'circle' | 'spark' | 'square'
  }
  update() {
    this.x += this.vx;
    this.y += this.vy;
    this.vy += this.gravity;
    this.vx *= 0.97;
    this.life -= this.decay;
  }
  draw(ctx) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, this.life);
    ctx.fillStyle = this.color;
    if (this.shape === 'square') {
      ctx.fillRect(this.x - this.size/2, this.y - this.size/2, this.size, this.size);
    } else if (this.shape === 'spark') {
      ctx.strokeStyle = this.color;
      ctx.lineWidth = this.size * 0.5;
      ctx.beginPath();
      ctx.moveTo(this.x, this.y);
      ctx.lineTo(this.x - this.vx * 3, this.y - this.vy * 3);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.size * this.life, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

class ParticleSystem {
  constructor() { this.particles = []; }

  spawnCoin(x, y) {
    const colors = ['#ffe600','#ffaa00','#ffffff','#00f5ff'];
    for (let i = 0; i < 14; i++) {
      this.particles.push(new Particle(x, y, colors[i % colors.length], {
        spread: 7, upForce: 3, decay: 0.025, size: 2.5,
        shape: i % 3 === 0 ? 'square' : 'circle'
      }));
    }
    // Sparks
    for (let i = 0; i < 6; i++) {
      this.particles.push(new Particle(x, y, '#ffe600', {
        spread: 10, upForce: 4, decay: 0.04, size: 1.5, shape: 'spark', gravity: 0.2
      }));
    }
  }

  spawnCollision(x, y) {
    const colors = ['#ff2d78','#ff6b35','#ffffff','#ff0044'];
    for (let i = 0; i < 24; i++) {
      this.particles.push(new Particle(x, y, colors[i % colors.length], {
        spread: 10, upForce: 4, decay: 0.018, size: 3,
        shape: i % 4 === 0 ? 'spark' : 'circle', gravity: 0.18
      }));
    }
  }

  spawnPowerup(x, y, color) {
    for (let i = 0; i < 20; i++) {
      this.particles.push(new Particle(x, y, color, {
        spread: 9, upForce: 5, decay: 0.02, size: 3,
        shape: i % 2 === 0 ? 'spark' : 'circle', gravity: 0.1
      }));
    }
  }

  spawnTrail(x, y, color) {
    this.particles.push(new Particle(x, y, color, {
      spread: 2, upForce: 0, decay: 0.06, size: 2.5, gravity: 0.05
    }));
  }

  update() {
    this.particles = this.particles.filter(p => {
      p.update(); return p.life > 0;
    });
  }

  draw(ctx) {
    this.particles.forEach(p => p.draw(ctx));
  }
}

/* ──────────────────────────────────────────────────────────────
   §4  BACKGROUND LAYERS  (parallax + day/night)
────────────────────────────────────────────────────────────── */
class Star {
  constructor(cw, ch) { this.reset(cw, ch, true); }
  reset(cw, ch, initial = false) {
    this.x = Math.random() * cw;
    this.y = Math.random() * ch * 0.65;
    this.r = 0.5 + Math.random() * 1.5;
    this.alpha = 0.3 + Math.random() * 0.7;
    this.twinkleSpeed = 0.01 + Math.random() * 0.03;
    this.twinklePhase = Math.random() * Math.PI * 2;
  }
  update(t) {
    this.twinklePhase += this.twinkleSpeed;
    this.currentAlpha = this.alpha * (0.5 + 0.5 * Math.sin(this.twinklePhase));
  }
  draw(ctx, nightRatio) {
    ctx.save();
    ctx.globalAlpha = this.currentAlpha * nightRatio;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

class Cloud {
  constructor(cw, ch, speed) {
    this.reset(cw, ch, speed, true);
  }
  reset(cw, ch, speed, initial = false) {
    this.cw = cw; this.ch = ch;
    this.x = initial ? Math.random() * cw : cw + 100 + Math.random() * 200;
    this.y = ch * (0.05 + Math.random() * 0.3);
    this.speed = (0.3 + Math.random() * 0.5) * (speed / CFG.BASE_SPEED) * 0.8;
    this.scale = 0.5 + Math.random() * 1.2;
    this.alpha = 0.15 + Math.random() * 0.25;
    this.type = Math.floor(Math.random() * 3);
  }
  update(gameSpeed) {
    this.x -= this.speed * (gameSpeed / CFG.BASE_SPEED);
    if (this.x < -250) this.reset(this.cw, this.ch, gameSpeed);
  }
  draw(ctx, nightRatio) {
    ctx.save();
    ctx.globalAlpha = this.alpha * (1 - nightRatio * 0.8);
    ctx.fillStyle = '#b0d4ff';
    ctx.translate(this.x, this.y);
    ctx.scale(this.scale, this.scale);
    this._drawShape(ctx);
    ctx.restore();
  }
  _drawShape(ctx) {
    const blobs = [
      [{x:0,y:0,r:28},{x:30,y:-10,r:36},{x:70,y:0,r:30},{x:45,y:12,r:22}],
      [{x:0,y:0,r:22},{x:28,y:-8,r:30},{x:55,y:0,r:26}],
      [{x:0,y:0,r:18},{x:22,y:-12,r:28},{x:50,y:-6,r:24},{x:74,y:4,r:20},{x:36,y:10,r:18}],
    ];
    blobs[this.type].forEach(b => {
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI*2); ctx.fill();
    });
  }
}

class Background {
  constructor(cw, ch) {
    this.cw = cw; this.ch = ch;
    this.stars = Array.from({length: CFG.STAR_COUNT}, () => new Star(cw, ch));
    this.clouds = Array.from({length: CFG.CLOUD_COUNT}, () => new Cloud(cw, ch, CFG.BASE_SPEED));
    this.dayT = 0;           // 0=day, 0.5=night, 1=day again
    this.bgOffset = 0;       // mountain parallax
    this.mountainPts = this._genMountains(cw, ch);
    this.mountainPts2 = this._genMountains(cw, ch, 0.7, 80);
  }

  _genMountains(cw, ch, hScale = 1, seed = 0) {
    const pts = [{x: 0, y: ch * 0.85}];
    let x = 0;
    while (x < cw + 300) {
      x += 60 + Math.random() * 80;
      const h = ch * (0.45 + Math.random() * 0.28) * hScale + seed;
      pts.push({x, y: ch - h});
    }
    pts.push({x: cw + 400, y: ch * 0.85});
    pts.push({x: cw + 400, y: ch});
    pts.push({x: 0, y: ch});
    return pts;
  }

  _drawMountain(ctx, pts, fillColor, xOffset) {
    if (!pts || pts.length < 3) return;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pts[0].x + xOffset, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x + xOffset, pts[i].y);
    }
    ctx.closePath();
    ctx.fillStyle = fillColor;
    ctx.fill();
    ctx.restore();
  }

  update(dt, gameSpeed) {
    this.dayT = (this.dayT + dt / CFG.DAY_CYCLE) % 1;
    this.bgOffset = (this.bgOffset - gameSpeed * 0.18) % (this.cw + 400);
    this.stars.forEach(s => s.update(dt));
    this.clouds.forEach(c => c.update(gameSpeed));
  }

  getNightRatio() {
    // 0 at t=0 (day), peaks at t=0.5 (night), back to 0 at t=1
    return Math.pow(Math.sin(this.dayT * Math.PI), 1.5);
  }

  drawSky(ctx) {
    const night = this.getNightRatio();
    // Day: deep blue tones. Night: very dark purple-black
    const sky1 = lerpColor('#0a1628', '#020409', night);
    const sky2 = lerpColor('#1a3a5c', '#050215', night);
    const sky3 = lerpColor('#2d6a8c', '#0d0525', night);

    const grad = ctx.createLinearGradient(0, 0, 0, this.ch * 0.8);
    grad.addColorStop(0, sky1);
    grad.addColorStop(0.5, sky2);
    grad.addColorStop(1, sky3);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.cw, this.ch);

    // Sun / Moon
    const bodyX = this.cw * 0.8;
    const bodyY = this.ch * (0.12 + night * 0.08);
    if (night < 0.5) {
      // Sun
      const sunAlpha = 1 - night * 1.8;
      if (sunAlpha > 0) {
        ctx.save(); ctx.globalAlpha = Math.max(0, sunAlpha);
        const sunG = ctx.createRadialGradient(bodyX, bodyY, 2, bodyX, bodyY, 38);
        sunG.addColorStop(0,'#fff7aa'); sunG.addColorStop(0.3,'#ffd700'); sunG.addColorStop(1,'rgba(255,180,0,0)');
        ctx.fillStyle = sunG;
        ctx.beginPath(); ctx.arc(bodyX, bodyY, 38, 0, Math.PI*2); ctx.fill();
        ctx.restore();
      }
    } else {
      // Moon
      const moonAlpha = (night - 0.5) * 2;
      ctx.save(); ctx.globalAlpha = Math.max(0, moonAlpha);
      ctx.fillStyle = '#e8e8d0';
      ctx.beginPath(); ctx.arc(bodyX, bodyY, 22, 0, Math.PI*2); ctx.fill();
      ctx.fillStyle = lerpColor('transparent','#08021a', 0.85);
      ctx.beginPath(); ctx.arc(bodyX + 10, bodyY - 4, 19, 0, Math.PI*2); ctx.fill();
      ctx.restore();
    }

    // Stars
    this.stars.forEach(s => s.draw(ctx, night));
  }

  drawMidground(ctx) {
    const night = this.getNightRatio();
    const m1Color = lerpColor('#1a3a5c','#110a22', night);
    const m2Color = lerpColor('#0f2236','#0a0618', night);
    // Far mountains (two segments for looping)
    const off = this.bgOffset;
    this._drawMountain(ctx, this.mountainPts2, m1Color, off);
    this._drawMountain(ctx, this.mountainPts2, m1Color, off + this.cw + 400);
    this._drawMountain(ctx, this.mountainPts, m2Color, off * 0.5);
    this._drawMountain(ctx, this.mountainPts, m2Color, off * 0.5 + this.cw + 400);
  }

  drawClouds(ctx) {
    this.clouds.forEach(c => c.draw(ctx, this.getNightRatio()));
  }

  drawGround(ctx, groundY) {
    const night = this.getNightRatio();
    const g1 = lerpColor('#0d2035','#100820', night);
    const g2 = lerpColor('#091525','#080515', night);
    // Ground fill
    ctx.fillStyle = g1;
    ctx.fillRect(0, groundY, this.cw, this.ch - groundY);

    // Neon ground line
    const lineColor = night > 0.5 ? '#bf5fff' : '#00f5ff';
    ctx.save();
    ctx.shadowColor = lineColor;
    ctx.shadowBlur = 12;
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, groundY);
    ctx.lineTo(this.cw, groundY);
    ctx.stroke();

    // Grid lines on ground
    ctx.globalAlpha = 0.12;
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 1;
    ctx.shadowBlur = 0;
    for (let x = 0; x < this.cw; x += 60) {
      ctx.beginPath();
      ctx.moveTo(x, groundY);
      ctx.lineTo(x - 40, this.ch);
      ctx.stroke();
    }
    ctx.restore();
  }
}

/* ──────────────────────────────────────────────────────────────
   §5  PLAYER CHARACTER
────────────────────────────────────────────────────────────── */
class Player {
  constructor(x, groundY) {
    this.startX = x;
    this.groundY = groundY;
    this.w = CFG.PLAYER_WIDTH;
    this.h = CFG.PLAYER_HEIGHT;
    this.x = x;
    this.y = groundY - this.h;
    this.vy = 0;
    this.onGround = true;
    this.canDoubleJump = false;
    this.hasDoubleJumped = false;
    this.isDead = false;
    this.animFrame = 0;
    this.animTimer = 0;
    this.legPhase = 0;
    this.blinkTimer = 0;
    this.eyeOpen = true;
    // Power-ups
    this.shield = false;
    this.shieldTimer = 0;
    this.shieldAngle = 0;
    this.speedBoost = false;
    this.speedTimer = 0;
    this.magnet = false;
    this.magnetTimer = 0;
    this.invincible = false;
    this.invincibleTimer = 0;
    this.trailTimer = 0;
  }

  jump(audio) {
    if (this.onGround) {
      this.vy = CFG.JUMP_FORCE;
      this.onGround = false;
      this.canDoubleJump = true;
      this.hasDoubleJumped = false;
      audio.jump();
      return true;
    } else if (this.canDoubleJump && !this.hasDoubleJumped) {
      this.vy = CFG.DOUBLE_JUMP_FORCE;
      this.hasDoubleJumped = true;
      this.canDoubleJump = false;
      audio.doubleJump();
      return true;
    }
    return false;
  }

  applyPowerup(type, audio) {
    audio.powerup();
    if (type === 'shield') { this.shield = true; this.shieldTimer = CFG.SHIELD_DURATION; }
    else if (type === 'speed') { this.speedBoost = true; this.speedTimer = CFG.SPEED_DURATION; }
    else if (type === 'magnet') { this.magnet = true; this.magnetTimer = CFG.MAGNET_DURATION; }
  }

  update(dt) {
    // Gravity
    this.vy += CFG.GRAVITY;
    this.y += this.vy;
    if (this.y >= this.groundY - this.h) {
      this.y = this.groundY - this.h;
      this.vy = 0;
      this.onGround = true;
      this.canDoubleJump = false;
      this.hasDoubleJumped = false;
    }

    // Power-up timers
    if (this.shield) { this.shieldTimer -= dt; if (this.shieldTimer <= 0) this.shield = false; }
    if (this.speedBoost) { this.speedTimer -= dt; if (this.speedTimer <= 0) this.speedBoost = false; }
    if (this.magnet) { this.magnetTimer -= dt; if (this.magnetTimer <= 0) this.magnet = false; }
    if (this.invincible) { this.invincibleTimer -= dt; if (this.invincibleTimer <= 0) this.invincible = false; }

    // Shield spin
    this.shieldAngle += 0.04;

    // Animation
    this.animTimer += dt;
    if (this.animTimer > 80) { this.animFrame = (this.animFrame + 1) % 4; this.animTimer = 0; }
    if (this.onGround) this.legPhase += 0.3;

    // Blink
    this.blinkTimer += dt;
    if (this.blinkTimer > 2800 + Math.random() * 1200) {
      this.eyeOpen = false;
      setTimeout(() => { this.eyeOpen = true; this.blinkTimer = 0; }, 100);
    }
  }

  getHitbox() {
    const shrink = 6;
    return { x: this.x + shrink, y: this.y + shrink, w: this.w - shrink*2, h: this.h - shrink };
  }

  draw(ctx, particles, gameSpeed) {
    const cx = this.x + this.w / 2;
    const cy = this.y + this.h / 2;
    const t = Date.now();

    // Trail when speed boost
    if (this.speedBoost) {
      this.trailTimer += 16;
      if (this.trailTimer > 30) {
        particles.spawnTrail(this.x + 4, cy, '#ffe600');
        this.trailTimer = 0;
      }
    }

    // Invincibility flash
    if (this.invincible && Math.floor(t / 80) % 2 === 0) return;

    ctx.save();

    // ── Body ──
    const bodyGrad = ctx.createLinearGradient(this.x, this.y, this.x + this.w, this.y + this.h);
    if (this.speedBoost) {
      bodyGrad.addColorStop(0,'#ffee00'); bodyGrad.addColorStop(1,'#ff8800');
    } else {
      bodyGrad.addColorStop(0,'#00c8ff'); bodyGrad.addColorStop(1,'#0055cc');
    }
    ctx.fillStyle = bodyGrad;
    ctx.shadowColor = this.speedBoost ? '#ffe600' : '#00f5ff';
    ctx.shadowBlur = 14;

    // Torso (rounded rect)
    this._roundRect(ctx, this.x + 4, this.y + 12, this.w - 8, this.h - 24, 6);
    ctx.fill();

    // ── Head ──
    ctx.shadowBlur = 8;
    ctx.fillStyle = this.speedBoost ? '#fff0a0' : '#c0e8ff';
    this._roundRect(ctx, this.x + 5, this.y, this.w - 10, 20, 7);
    ctx.fill();

    // Visor
    ctx.fillStyle = this.speedBoost ? 'rgba(255,100,0,0.8)' : 'rgba(0,20,60,0.85)';
    ctx.shadowBlur = 0;
    this._roundRect(ctx, this.x + 7, this.y + 4, this.w - 14, 11, 3);
    ctx.fill();

    // Eyes
    if (this.eyeOpen) {
      const eyeColor = this.shield ? '#bf5fff' : (this.magnet ? '#39ff14' : '#00f5ff');
      ctx.fillStyle = eyeColor;
      ctx.shadowColor = eyeColor; ctx.shadowBlur = 6;
      ctx.beginPath(); ctx.arc(this.x + 11, this.y + 10, 2.5, 0, Math.PI*2); ctx.fill();
      ctx.beginPath(); ctx.arc(this.x + this.w - 11, this.y + 10, 2.5, 0, Math.PI*2); ctx.fill();
    }

    // ── Legs ──
    ctx.shadowBlur = 0;
    const legY = this.y + this.h - 14;
    const legSwing = this.onGround ? Math.sin(this.legPhase) * 7 : 0;
    ctx.fillStyle = this.speedBoost ? '#cc7700' : '#0044aa';
    ctx.fillRect(this.x + 7, legY, 9, 14 + Math.max(0, legSwing));
    ctx.fillRect(this.x + this.w - 16, legY, 9, 14 - Math.min(0, legSwing));

    // Feet
    ctx.fillStyle = '#001133';
    ctx.fillRect(this.x + 4, legY + 12 + Math.max(0, legSwing), 14, 5);
    ctx.fillRect(this.x + this.w - 18, legY + 12 - Math.min(0, legSwing), 14, 5);

    // ── Arm (running animation) ──
    const armSwing = this.onGround ? Math.sin(this.legPhase + Math.PI) * 9 : 0;
    ctx.strokeStyle = this.speedBoost ? '#ff8800' : '#0077dd';
    ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = 4;
    ctx.beginPath();
    ctx.moveTo(this.x + 4, this.y + 22);
    ctx.lineTo(this.x - 6, this.y + 32 + armSwing);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(this.x + this.w - 4, this.y + 22);
    ctx.lineTo(this.x + this.w + 6, this.y + 32 - armSwing);
    ctx.stroke();

    // ── Shield ──
    if (this.shield) {
      ctx.save();
      ctx.translate(cx, cy);
      const shieldGrad = ctx.createRadialGradient(0,0,20, 0,0,40);
      shieldGrad.addColorStop(0,'rgba(191,95,255,0)');
      shieldGrad.addColorStop(0.7,'rgba(191,95,255,0.15)');
      shieldGrad.addColorStop(1,'rgba(191,95,255,0.55)');
      ctx.fillStyle = shieldGrad;
      ctx.beginPath(); ctx.arc(0,0,40,0,Math.PI*2); ctx.fill();
      // Rotating ring
      for (let i = 0; i < 6; i++) {
        const a = this.shieldAngle + (i / 6) * Math.PI * 2;
        ctx.fillStyle = `hsla(${280 + i*10}, 100%, 70%, 0.9)`;
        ctx.shadowColor = '#bf5fff'; ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(Math.cos(a)*36, Math.sin(a)*36, 3, 0, Math.PI*2);
        ctx.fill();
      }
      ctx.restore();
    }

    ctx.restore();
  }

  _roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
}

/* ──────────────────────────────────────────────────────────────
   §6  OBSTACLE TYPES
────────────────────────────────────────────────────────────── */
class Obstacle {
  constructor(x, groundY, type, speed) {
    this.groundY = groundY;
    this.type = type;
    this.speed = speed;
    this.alive = true;
    this.animPhase = Math.random() * Math.PI * 2;

    switch(type) {
      case 'cactus':
        this.w = 28; this.h = 55;
        this.color = '#00ff88'; this.glowColor = '#00ff88';
        break;
      case 'cactus_wide':
        this.w = 52; this.h = 40;
        this.color = '#00ff88'; this.glowColor = '#00ff88';
        break;
      case 'spike':
        this.w = 22; this.h = 34;
        this.color = '#ff2d78'; this.glowColor = '#ff2d78';
        break;
      case 'laser':
        this.w = 14; this.h = 72;
        this.color = '#ff2d78'; this.glowColor = '#ff2d78';
        break;
      case 'box':
        this.w = 40; this.h = 40;
        this.color = '#ff8800'; this.glowColor = '#ff8800';
        break;
      case 'floater':
        this.w = 34; this.h = 34;
        this.color = '#bf5fff'; this.glowColor = '#bf5fff';
        this.floatBase = groundY - 85;
        break;
      default:
        this.w = 26; this.h = 46;
        this.color = '#00f5ff'; this.glowColor = '#00f5ff';
    }
    this.x = x;
    this.y = groundY - this.h;
    if (type === 'floater') this.y = this.floatBase;
  }

  update(dt) {
    this.x -= this.speed;
    this.animPhase += 0.05;
    if (this.type === 'floater') {
      this.y = this.floatBase + Math.sin(this.animPhase) * 12;
    }
    if (this.x + this.w < 0) this.alive = false;
  }

  getHitbox() {
    const s = 5;
    return { x: this.x + s, y: this.y + s, w: this.w - s*2, h: this.h - s };
  }

  draw(ctx) {
    ctx.save();
    ctx.shadowColor = this.glowColor;
    ctx.shadowBlur = 16;

    switch(this.type) {
      case 'cactus':      this._drawCactus(ctx); break;
      case 'cactus_wide': this._drawCactusWide(ctx); break;
      case 'spike':       this._drawSpike(ctx); break;
      case 'laser':       this._drawLaser(ctx); break;
      case 'box':         this._drawBox(ctx); break;
      case 'floater':     this._drawFloater(ctx); break;
      default:            this._drawDefault(ctx);
    }
    ctx.restore();
  }

  _drawCactus(ctx) {
    ctx.fillStyle = this.color;
    const x = this.x, y = this.y, w = this.w, h = this.h;
    // Trunk
    ctx.fillRect(x + w/2 - 5, y, 10, h);
    // Left arm
    ctx.fillRect(x, y + h * 0.35, w/2 - 4, 8);
    ctx.fillRect(x, y + h * 0.2, 8, h * 0.18);
    // Right arm
    ctx.fillRect(x + w/2 + 4, y + h * 0.5, w/2 - 4, 8);
    ctx.fillRect(x + w - 8, y + h * 0.32, 8, h * 0.22);
    // Glow lines
    ctx.strokeStyle = '#ffffff33';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x+w/2, y+4); ctx.lineTo(x+w/2, y+h-4); ctx.stroke();
  }

  _drawCactusWide(ctx) {
    ctx.fillStyle = this.color;
    const x = this.x, y = this.y, w = this.w, h = this.h;
    ctx.fillRect(x + 6, y, 10, h);
    ctx.fillRect(x + w - 16, y, 10, h);
    ctx.fillRect(x, y + h * 0.4, w, 10);
    // Tips
    ctx.fillRect(x + 6, y, 10, h * 0.3);
    ctx.fillRect(x + w - 16, y + h * 0.1, 10, h * 0.35);
  }

  _drawSpike(ctx) {
    const x = this.x, y = this.y, w = this.w, h = this.h;
    const count = 3;
    const sw = w / count;
    for (let i = 0; i < count; i++) {
      ctx.fillStyle = `hsl(${340 + i*10}, 100%, 60%)`;
      ctx.beginPath();
      ctx.moveTo(x + i*sw, y + h);
      ctx.lineTo(x + i*sw + sw/2, y);
      ctx.lineTo(x + i*sw + sw, y + h);
      ctx.closePath(); ctx.fill();
    }
  }

  _drawLaser(ctx) {
    const x = this.x, y = this.y, w = this.w, h = this.h;
    // Pillar base
    ctx.fillStyle = '#550020';
    ctx.fillRect(x, y + h - 12, w, 12);
    // Beam
    const pulseAlpha = 0.7 + 0.3 * Math.sin(this.animPhase * 3);
    ctx.globalAlpha = pulseAlpha;
    const grad = ctx.createLinearGradient(x, y, x+w, y);
    grad.addColorStop(0,'transparent'); grad.addColorStop(0.5,this.color); grad.addColorStop(1,'transparent');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, w, h - 12);
    ctx.globalAlpha = 1;
    // Emitter
    ctx.fillStyle = '#ff0055';
    ctx.beginPath(); ctx.arc(x + w/2, y, 7, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(x + w/2, y, 3, 0, Math.PI*2); ctx.fill();
  }

  _drawBox(ctx) {
    const x = this.x, y = this.y, w = this.w, h = this.h;
    ctx.fillStyle = '#442200';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = this.color;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(x, y, w, h);
    // Cross pattern
    ctx.strokeStyle = this.color + '88';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y); ctx.lineTo(x+w, y+h);
    ctx.moveTo(x+w, y); ctx.lineTo(x, y+h);
    ctx.stroke();
  }

  _drawFloater(ctx) {
    const cx = this.x + this.w/2, cy = this.y + this.h/2;
    // Rotating ring
    ctx.strokeStyle = this.color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, this.w/2, 0, Math.PI*2);
    ctx.stroke();
    // Core
    const coreGrad = ctx.createRadialGradient(cx, cy, 2, cx, cy, this.w/2 - 5);
    coreGrad.addColorStop(0,'#ffffff');
    coreGrad.addColorStop(0.4, this.color);
    coreGrad.addColorStop(1,'transparent');
    ctx.fillStyle = coreGrad;
    ctx.beginPath(); ctx.arc(cx, cy, this.w/2 - 5, 0, Math.PI*2); ctx.fill();
    // Orbiting dot
    const orbX = cx + Math.cos(this.animPhase * 2) * (this.w/2 - 2);
    const orbY = cy + Math.sin(this.animPhase * 2) * (this.w/2 - 2);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(orbX, orbY, 3, 0, Math.PI*2); ctx.fill();
  }

  _drawDefault(ctx) {
    ctx.fillStyle = this.color;
    ctx.fillRect(this.x, this.y, this.w, this.h);
  }
}

/* ──────────────────────────────────────────────────────────────
   §7  COLLECTIBLES: Coins & Power-ups
────────────────────────────────────────────────────────────── */
class Coin {
  constructor(x, y, speed) {
    this.x = x; this.y = y;
    this.baseY = y;
    this.r = 10;
    this.speed = speed;
    this.alive = true;
    this.phase = Math.random() * Math.PI * 2;
    this.collected = false;
  }
  update(dt) {
    this.x -= this.speed;
    this.phase += 0.06;
    this.y = this.baseY + Math.sin(this.phase) * 5;
    if (this.x + this.r < 0) this.alive = false;
  }
  draw(ctx) {
    if (this.collected) return;
    ctx.save();
    ctx.shadowColor = '#ffe600'; ctx.shadowBlur = 12;
    const grad = ctx.createRadialGradient(this.x - 3, this.y - 3, 1, this.x, this.y, this.r);
    grad.addColorStop(0,'#fff5a0');
    grad.addColorStop(0.5,'#ffd700');
    grad.addColorStop(1,'#cc8800');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(this.x, this.y, this.r, 0, Math.PI*2); ctx.fill();
    // $ symbol
    ctx.fillStyle = '#aa6600';
    ctx.font = `bold ${this.r}px Orbitron, monospace`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.shadowBlur = 0;
    ctx.fillText('¢', this.x, this.y + 1);
    ctx.restore();
  }
  getHitbox() { return { x: this.x - this.r, y: this.y - this.r, w: this.r*2, h: this.r*2 }; }
}

const POWERUP_TYPES = [
  { type:'shield', emoji:'🛡️', color:'#bf5fff', label:'Shield' },
  { type:'speed',  emoji:'⚡', color:'#ffe600', label:'Speed' },
  { type:'magnet', emoji:'🧲', color:'#39ff14', label:'Magnet' },
];

class Powerup {
  constructor(x, y, speed) {
    const def = POWERUP_TYPES[Math.floor(Math.random() * POWERUP_TYPES.length)];
    this.type = def.type;
    this.emoji = def.emoji;
    this.color = def.color;
    this.label = def.label;
    this.x = x; this.y = y; this.baseY = y;
    this.r = 18;
    this.speed = speed;
    this.alive = true;
    this.phase = Math.random() * Math.PI * 2;
  }
  update(dt) {
    this.x -= this.speed;
    this.phase += 0.04;
    this.y = this.baseY + Math.sin(this.phase) * 8;
    if (this.x + this.r < 0) this.alive = false;
  }
  draw(ctx) {
    ctx.save();
    ctx.shadowColor = this.color; ctx.shadowBlur = 20;
    // Outer glow ring
    ctx.strokeStyle = this.color;
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(this.x, this.y, this.r + 4, 0, Math.PI*2); ctx.stroke();
    // Inner fill
    ctx.fillStyle = 'rgba(8,10,28,0.85)';
    ctx.beginPath(); ctx.arc(this.x, this.y, this.r, 0, Math.PI*2); ctx.fill();
    // Emoji
    ctx.shadowBlur = 0;
    ctx.font = `${this.r}px serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(this.emoji, this.x, this.y + 1);
    ctx.restore();
  }
  getHitbox() { return { x: this.x - this.r, y: this.y - this.r, w: this.r*2, h: this.r*2 }; }
}

/* ──────────────────────────────────────────────────────────────
   §8  ACHIEVEMENT SYSTEM
────────────────────────────────────────────────────────────── */
const ACHIEVEMENTS = [
  { id:'first_coin',   label:'First Coin',    desc:'Collect your first coin',  check: s => s.totalCoins >= 1 },
  { id:'coin_x10',     label:'Coin Hoarder',  desc:'Collect 10 coins',         check: s => s.totalCoins >= 10 },
  { id:'coin_x50',     label:'Gold Rush',     desc:'Collect 50 coins',         check: s => s.totalCoins >= 50 },
  { id:'score_1k',     label:'Rookie',        desc:'Score 1,000 points',       check: s => s.bestScore >= 1000 },
  { id:'score_5k',     label:'Veteran',       desc:'Score 5,000 points',       check: s => s.bestScore >= 5000 },
  { id:'score_10k',    label:'Legend',        desc:'Score 10,000 points',      check: s => s.bestScore >= 10000 },
  { id:'combo_5',      label:'Combo Master',  desc:'Reach x5 combo',           check: s => s.maxCombo >= 5 },
  { id:'powerup_all',  label:'Power Hungry',  desc:'Collect all power-up types', check: s => s.powerupsCollected.size >= 3 },
  { id:'speed_demon',  label:'Speed Demon',   desc:'Reach max speed',          check: s => s.reachedMaxSpeed },
];

class AchievementSystem {
  constructor() {
    const saved = JSON.parse(localStorage.getItem('nd_achievements') || '{}');
    this.unlocked = new Set(Object.keys(saved).filter(k => saved[k]));
    this.pendingToast = [];
  }

  check(stats) {
    ACHIEVEMENTS.forEach(ach => {
      if (!this.unlocked.has(ach.id) && ach.check(stats)) {
        this.unlocked.add(ach.id);
        this.pendingToast.push(ach.label);
        this._save();
      }
    });
  }

  _save() {
    const obj = {};
    this.unlocked.forEach(id => obj[id] = true);
    localStorage.setItem('nd_achievements', JSON.stringify(obj));
  }

  renderBadges(container) {
    container.innerHTML = '';
    ACHIEVEMENTS.forEach(ach => {
      const el = document.createElement('div');
      el.className = 'ach-badge' + (this.unlocked.has(ach.id) ? '' : ' locked');
      el.textContent = ach.label;
      el.title = ach.desc;
      container.appendChild(el);
    });
  }
}

/* ──────────────────────────────────────────────────────────────
   §9  FLOATING SCORE UI
────────────────────────────────────────────────────────────── */
function spawnFloatScore(container, text, x, y, color = '#ffe600') {
  const el = document.createElement('div');
  el.className = 'float-score';
  el.textContent = text;
  el.style.left = x + 'px';
  el.style.top  = y + 'px';
  el.style.color = color;
  container.appendChild(el);
  setTimeout(() => el.remove(), 1300);
}

/* ──────────────────────────────────────────────────────────────
   §10  UTILITY FUNCTIONS
────────────────────────────────────────────────────────────── */
function rectsOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x &&
         a.y < b.y + b.h && a.y + a.h > b.y;
}

function lerpColor(hex1, hex2, t) {
  // Handle 'transparent'
  if (hex1 === 'transparent') hex1 = '#00000000';
  if (hex2 === 'transparent') hex2 = '#00000000';
  const parse = h => {
    if (h.length === 7) return [parseInt(h.slice(1,3),16), parseInt(h.slice(3,5),16), parseInt(h.slice(5,7),16), 255];
    return [parseInt(h.slice(1,3),16), parseInt(h.slice(3,5),16), parseInt(h.slice(5,7),16), parseInt(h.slice(7,9)||'ff',16)];
  };
  const a = parse(hex1), b = parse(hex2);
  const r = Math.round(a[0] + (b[0]-a[0])*t);
  const g = Math.round(a[1] + (b[1]-a[1])*t);
  const bv= Math.round(a[2] + (b[2]-a[2])*t);
  return `rgb(${r},${g},${bv})`;
}

function formatNum(n) {
  return n >= 10000 ? (n/1000).toFixed(1)+'k' : n.toString();
}

/* ──────────────────────────────────────────────────────────────
   §11  MAIN GAME CLASS
────────────────────────────────────────────────────────────── */
class Game {
  constructor() {
    // DOM
    this.canvas        = document.getElementById('gameCanvas');
    this.ctx           = this.canvas.getContext('2d');
    this.hudScore      = document.getElementById('hudScore');
    this.hudCombo      = document.getElementById('hudCombo');
    this.hudCoins      = document.getElementById('hudCoins');
    this.hudBest       = document.getElementById('hudBest');
    this.floatContainer= document.getElementById('floatingScores');
    this.achieveToast  = document.getElementById('achievementToast');
    this.toastName     = document.getElementById('toastName');
    this.pauseBtn      = document.getElementById('pauseBtn');

    // UI overlays
    this.startMenu     = document.getElementById('startMenu');
    this.pauseMenu     = document.getElementById('pauseMenu');
    this.gameOverMenu  = document.getElementById('gameOverMenu');

    // Systems
    this.audio         = new AudioEngine();
    this.particles     = new ParticleSystem();
    this.achievements  = new AchievementSystem();

    // Persistent data
    this.bestScore     = parseInt(localStorage.getItem('nd_best') || '0');
    this.totalCoins    = parseInt(localStorage.getItem('nd_coins') || '0');
    this.maxCombo      = parseInt(localStorage.getItem('nd_maxcombo') || '0');
    this.powerupsCollected = new Set(JSON.parse(localStorage.getItem('nd_pus') || '[]'));
    this.reachedMaxSpeed = localStorage.getItem('nd_maxspeed') === '1';

    // State
    this.state         = 'start'; // start | playing | paused | gameover
    this.score         = 0;
    this.coins         = 0;
    this.distance      = 0;
    this.combo         = 1;
    this.comboTimer    = 0;
    this.gameSpeed     = CFG.BASE_SPEED;
    this.frameCount    = 0;
    this.lastTime      = 0;
    this.obstacles     = [];
    this.coinObjs      = [];
    this.powerupObjs   = [];
    this.obstacleTimer = 0;
    this.coinTimer     = 0;
    this.powerupTimer  = 0;
    this.milestones    = new Set();
    this.toastQueue    = [];
    this.toastShowing  = false;

    // Ground Y
    this.groundY = 0;
    this.player  = null;
    this.bg      = null;

    this._resize();
    this._bindEvents();
    this._initUI();

    // Start loop
    requestAnimationFrame(ts => this._loop(ts));
  }

  /* ── Setup ── */
  _resize() {
    const dpr = window.devicePixelRatio || 1;
    const W = Math.min(window.innerWidth, 900);
    const H = Math.min(window.innerHeight, 550);
    this.cw = W; this.ch = H;
    this.canvas.width  = W * dpr;
    this.canvas.height = H * dpr;
    this.canvas.style.width  = W + 'px';
    this.canvas.style.height = H + 'px';
    this.ctx.scale(dpr, dpr);
    this.groundY = Math.round(H * CFG.GROUND_RATIO);
    // Re-create background/player if already playing
    this.bg = new Background(this.cw, this.ch);
    if (this.player) {
      this.player.groundY = this.groundY;
      this.player.y = this.groundY - this.player.h;
    }
  }

  _bindEvents() {
    // Keyboard
    window.addEventListener('keydown', e => {
      if (e.code === 'Space' || e.code === 'ArrowUp') {
        e.preventDefault();
        this._handleJump();
      }
      if (e.code === 'Escape' || e.code === 'KeyP') this._togglePause();
    });

    // Touch
    this.canvas.addEventListener('touchstart', e => {
      e.preventDefault();
      this.audio.resume();
      this._handleJump();
    }, { passive: false });
    document.addEventListener('touchstart', e => this.audio.resume(), { once: true });

    // Mouse click on canvas (desktop)
    this.canvas.addEventListener('click', () => this._handleJump());

    // Resize
    window.addEventListener('resize', () => this._resize());

    // Buttons
    document.getElementById('startBtn').addEventListener('click', () => this.startGame());
    document.getElementById('pauseBtn').addEventListener('click', () => this._togglePause());
    document.getElementById('resumeBtn').addEventListener('click', () => this._togglePause());
    document.getElementById('pauseRestartBtn').addEventListener('click', () => this.startGame());
    document.getElementById('restartBtn').addEventListener('click', () => this.startGame());
    document.getElementById('goMenuBtn').addEventListener('click', () => this._showStart());
  }

  _initUI() {
    document.getElementById('menuBest').textContent = formatNum(this.bestScore);
    document.getElementById('hudBest').textContent  = formatNum(this.bestScore);
    this.achievements.renderBadges(document.getElementById('achievementList'));
  }

  /* ── Game State Control ── */
  startGame() {
    this.score        = 0;
    this.coins        = 0;
    this.distance     = 0;
    this.combo        = 1;
    this.comboTimer   = 0;
    this.gameSpeed    = CFG.BASE_SPEED;
    this.frameCount   = 0;
    this.obstacles    = [];
    this.coinObjs     = [];
    this.powerupObjs  = [];
    this.obstacleTimer= 0;
    this.coinTimer    = 0;
    this.powerupTimer = 0;
    this.milestones   = new Set();
    this.particles    = new ParticleSystem();
    this.bg           = new Background(this.cw, this.ch);
    this.player       = new Player(CFG.PLAYER_X, this.groundY);

    this._setState('playing');
    this.audio.resume();
    this.lastTime = performance.now();
  }

  _setState(s) {
    this.state = s;
    this.startMenu.classList.add('hidden');
    this.pauseMenu.classList.add('hidden');
    this.gameOverMenu.classList.add('hidden');
    this.pauseBtn.style.display = s === 'playing' ? 'flex' : 'none';
    if (s === 'playing') {
      this.canvas.style.cursor = 'none';
    } else {
      this.canvas.style.cursor = 'default';
    }
    if (s === 'start')    this.startMenu.classList.remove('hidden');
    if (s === 'paused')   this.pauseMenu.classList.remove('hidden');
    if (s === 'gameover') this._showGameOver();
  }

  _showStart() {
    this._setState('start');
    document.getElementById('menuBest').textContent = formatNum(this.bestScore);
    this.achievements.renderBadges(document.getElementById('achievementList'));
  }

  _togglePause() {
    if (this.state === 'playing') {
      this.state = 'paused';
      this.pauseMenu.classList.remove('hidden');
      this.pauseBtn.textContent = '▶';
    } else if (this.state === 'paused') {
      this.state = 'playing';
      this.pauseMenu.classList.add('hidden');
      this.pauseBtn.textContent = '⏸';
      this.lastTime = performance.now();
    }
  }

  _handleJump() {
    if (this.state === 'start') { this.startGame(); return; }
    if (this.state === 'gameover') { this.startGame(); return; }
    if (this.state === 'paused') { this._togglePause(); return; }
    if (this.state === 'playing') this.player.jump(this.audio);
  }

  _showGameOver() {
    // Update best score
    const isNew = this.score > this.bestScore;
    if (isNew) {
      this.bestScore = this.score;
      localStorage.setItem('nd_best', this.bestScore);
    }
    // Persist lifetime coins & combo
    this.totalCoins += this.coins;
    localStorage.setItem('nd_coins', this.totalCoins);
    if (this.combo > this.maxCombo) {
      this.maxCombo = this.combo;
      localStorage.setItem('nd_maxcombo', this.maxCombo);
    }
    // Fill game over overlay
    document.getElementById('goScore').textContent    = formatNum(Math.floor(this.score));
    document.getElementById('goCoins').textContent    = this.coins;
    document.getElementById('goDistance').textContent = Math.floor(this.distance) + 'm';
    document.getElementById('goBest').textContent     = formatNum(this.bestScore);
    document.getElementById('hudBest').textContent    = formatNum(this.bestScore);
    document.getElementById('newHighScore').classList.toggle('hidden', !isNew);
    this.gameOverMenu.classList.remove('hidden');
    this.pauseBtn.style.display = 'none';

    // Check achievements
    this._checkAchievements();
    this.audio.death();
  }

  _checkAchievements() {
    const stats = {
      totalCoins: this.totalCoins + this.coins,
      bestScore: this.bestScore,
      maxCombo: this.maxCombo,
      powerupsCollected: this.powerupsCollected,
      reachedMaxSpeed: this.reachedMaxSpeed,
    };
    this.achievements.check(stats);
    this.achievements.renderBadges(document.getElementById('achievementList'));
    // Queue toasts
    if (this.achievements.pendingToast.length) {
      this.toastQueue.push(...this.achievements.pendingToast);
      this.achievements.pendingToast = [];
      this._processToastQueue();
    }
  }

  _processToastQueue() {
    if (this.toastShowing || !this.toastQueue.length) return;
    this.toastShowing = true;
    const name = this.toastQueue.shift();
    this.toastName.textContent = name;
    this.achieveToast.classList.add('show');
    setTimeout(() => {
      this.achieveToast.classList.remove('show');
      setTimeout(() => {
        this.toastShowing = false;
        this._processToastQueue();
      }, 500);
    }, 2800);
  }

  /* ── Main Loop ── */
  _loop(timestamp) {
    const dt = Math.min(timestamp - this.lastTime, 50); // cap at 50ms
    this.lastTime = timestamp;

    if (this.state === 'playing') this._update(dt);
    this._draw();

    requestAnimationFrame(ts => this._loop(ts));
  }

  /* ── Update ── */
  _update(dt) {
    this.frameCount++;
    const p = this.player;

    // Speed increase
    this.gameSpeed = Math.min(
      CFG.BASE_SPEED + this.frameCount * CFG.SPEED_INC_RATE,
      CFG.MAX_SPEED
    );
    const effectiveSpeed = p.speedBoost ? this.gameSpeed * 1.6 : this.gameSpeed;

    if (this.gameSpeed >= CFG.MAX_SPEED && !this.reachedMaxSpeed) {
      this.reachedMaxSpeed = true;
      localStorage.setItem('nd_maxspeed', '1');
    }

    // Distance & score
    this.distance += effectiveSpeed * 0.05;
    const baseScore = effectiveSpeed * 0.5;
    this.score += baseScore * this.combo;

    // Combo decay
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0 && this.combo > 1) {
        this.combo = Math.max(1, this.combo - 1);
        this.comboTimer = 0;
      }
    }

    // Update background
    this.bg.update(dt, effectiveSpeed);

    // Player
    p.update(dt);

    // Spawn obstacles
    this.obstacleTimer -= dt;
    if (this.obstacleTimer <= 0) {
      this._spawnObstacle(effectiveSpeed);
      const gap = Math.max(CFG.OBSTACLE_MIN_GAP, 700 - this.gameSpeed * 18);
      this.obstacleTimer = (gap / effectiveSpeed) * 16;
    }

    // Spawn coins
    this.coinTimer -= dt;
    if (this.coinTimer <= 0) {
      this._spawnCoins(effectiveSpeed);
      this.coinTimer = 900 + Math.random() * 800;
    }

    // Spawn powerups
    this.powerupTimer -= dt;
    if (this.powerupTimer <= 0) {
      if (Math.random() < 0.35) this._spawnPowerup(effectiveSpeed);
      this.powerupTimer = 8000 + Math.random() * 6000;
    }

    // Update obstacles
    this.obstacles.forEach(o => o.update(dt));
    this.obstacles = this.obstacles.filter(o => o.alive);

    // Update coins (magnet)
    this.coinObjs.forEach(c => {
      if (p.magnet && !c.collected) {
        const dx = (p.x + p.w/2) - c.x;
        const dy = (p.y + p.h/2) - c.y;
        const dist = Math.sqrt(dx*dx + dy*dy);
        if (dist < CFG.MAGNET_RADIUS) {
          c.x += dx * 0.12;
          c.y += dy * 0.12;
        }
      }
      c.update(dt);
    });
    this.coinObjs = this.coinObjs.filter(c => c.alive);

    // Update powerups
    this.powerupObjs.forEach(pu => pu.update(dt));
    this.powerupObjs = this.powerupObjs.filter(pu => pu.alive);

    // Particles
    this.particles.update();

    // Collision detection
    this._checkCollisions(p, effectiveSpeed);

    // Score milestones
    const ms = Math.floor(this.score / 500) * 500;
    if (ms > 0 && !this.milestones.has(ms)) {
      this.milestones.add(ms);
      this.audio.milestone();
      spawnFloatScore(this.floatContainer, `MILESTONE! +${ms}`, this.cw/2 - 60, this.ch/2 - 40, '#00f5ff');
    }

    // Update HUD
    this.hudScore.textContent = formatNum(Math.floor(this.score));
    this.hudCombo.textContent = `x${this.combo}`;
    this.hudCoins.textContent = this.coins;

    // Power-up indicators
    document.getElementById('puShield').classList.toggle('active', p.shield);
    document.getElementById('puSpeed').classList.toggle('active', p.speedBoost);
    document.getElementById('puMagnet').classList.toggle('active', p.magnet);
  }

  _spawnObstacle(speed) {
    const types = ['cactus','cactus_wide','spike','laser','box','floater'];
    // Higher speed = wider variety
    const avail = this.gameSpeed > 10
      ? types
      : types.slice(0, 4);
    const type = avail[Math.floor(Math.random() * avail.length)];
    this.obstacles.push(new Obstacle(this.cw + 50, this.groundY, type, speed));
  }

  _spawnCoins(speed) {
    const count = 3 + Math.floor(Math.random() * 5);
    const startX = this.cw + 60;
    const patterns = ['line','arc','spread'];
    const pat = patterns[Math.floor(Math.random() * patterns.length)];
    for (let i = 0; i < count; i++) {
      let x, y;
      if (pat === 'line') {
        x = startX + i * 32;
        y = this.groundY - 50 - Math.random() * 60;
      } else if (pat === 'arc') {
        const a = (i / (count-1)) * Math.PI;
        x = startX + i * 28;
        y = this.groundY - 45 - Math.sin(a) * 60;
      } else {
        x = startX + i * 36;
        y = this.groundY - 40 - Math.random() * 90;
      }
      this.coinObjs.push(new Coin(x, y, speed));
    }
  }

  _spawnPowerup(speed) {
    const x = this.cw + 80;
    const y = this.groundY - 80 - Math.random() * 60;
    this.powerupObjs.push(new Powerup(x, y, speed));
  }

  _checkCollisions(p, speed) {
    const ph = p.getHitbox();

    // Obstacles
    for (const obs of this.obstacles) {
      if (rectsOverlap(ph, obs.getHitbox())) {
        if (p.shield) {
          // Shield absorbs hit
          p.shield = false;
          p.invincible = true;
          p.invincibleTimer = 1500;
          this.particles.spawnCollision(obs.x + obs.w/2, obs.y + obs.h/2);
          obs.alive = false;
          this.audio.powerup();
          spawnFloatScore(this.floatContainer, 'BLOCKED!', p.x + 40, p.y, '#bf5fff');
        } else if (!p.invincible) {
          // Death
          this.particles.spawnCollision(p.x + p.w/2, p.y + p.h/2);
          this._setState('gameover');
          return;
        }
      }
    }

    // Coins
    for (const coin of this.coinObjs) {
      if (!coin.collected && rectsOverlap(ph, coin.getHitbox())) {
        coin.collected = true;
        coin.alive = false;
        this.coins++;
        // Combo
        this.combo = Math.min(this.combo + 1, 10);
        this.comboTimer = CFG.COMBO_WINDOW;
        const pts = CFG.COIN_SCORE * this.combo;
        this.score += pts;
        this.particles.spawnCoin(coin.x, coin.y);
        this.audio.coin();
        spawnFloatScore(this.floatContainer, `+${pts}`, coin.x, coin.y - 16, '#ffe600');
      }
    }

    // Power-ups
    for (const pu of this.powerupObjs) {
      if (rectsOverlap(ph, pu.getHitbox())) {
        p.applyPowerup(pu.type, this.audio);
        this.powerupsCollected.add(pu.type);
        localStorage.setItem('nd_pus', JSON.stringify([...this.powerupsCollected]));
        this.particles.spawnPowerup(pu.x, pu.y, pu.color);
        pu.alive = false;
        spawnFloatScore(this.floatContainer, pu.label + '!', pu.x - 20, pu.y - 20, pu.color);
        this._checkAchievements();
      }
    }
  }

  /* ── Draw ── */
  _draw() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.cw, this.ch);

    if (this.state === 'start') {
      // Draw static pretty background behind the menu
      if (this.bg) {
        this.bg.drawSky(ctx);
        this.bg.drawMidground(ctx);
        this.bg.drawClouds(ctx);
        this.bg.drawGround(ctx, this.groundY);
      }
      return;
    }

    // Sky
    this.bg.drawSky(ctx);
    this.bg.drawMidground(ctx);
    this.bg.drawClouds(ctx);

    // Ground
    this.bg.drawGround(ctx, this.groundY);

    // Draw coins
    this.coinObjs.forEach(c => c.draw(ctx));

    // Draw power-ups
    this.powerupObjs.forEach(pu => pu.draw(ctx));

    // Draw obstacles
    this.obstacles.forEach(o => o.draw(ctx));

    // Draw particles (below player)
    this.particles.draw(ctx);

    // Draw player
    if (this.player) this.player.draw(ctx, this.particles, this.gameSpeed);

    // Speed effect overlay
    if (this.player && this.player.speedBoost) {
      const lines = ctx.createLinearGradient(0,0,this.cw,0);
      lines.addColorStop(0,'rgba(255,230,0,0.08)');
      lines.addColorStop(0.3,'rgba(255,230,0,0.0)');
      ctx.fillStyle = lines;
      ctx.fillRect(0,0,this.cw,this.ch);
    }

    // Paused dim
    if (this.state === 'paused') {
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(0,0,this.cw,this.ch);
    }

    // Speed indicator (right side)
    if (this.state === 'playing') {
      this._drawSpeedBar(ctx);
    }
  }

  _drawSpeedBar(ctx) {
    const x = this.cw - 18;
    const h = 120;
    const y = this.ch / 2 - h / 2;
    const ratio = (this.gameSpeed - CFG.BASE_SPEED) / (CFG.MAX_SPEED - CFG.BASE_SPEED);

    ctx.save();
    ctx.globalAlpha = 0.6;
    // Track
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    this._roundRectPath(ctx, x, y, 6, h, 3);
    ctx.fill();
    // Fill
    const barH = h * ratio;
    const grad = ctx.createLinearGradient(0, y+h-barH, 0, y+h);
    grad.addColorStop(0, '#00f5ff');
    grad.addColorStop(1, '#ff2d78');
    ctx.fillStyle = grad;
    ctx.shadowColor = '#00f5ff'; ctx.shadowBlur = 8;
    this._roundRectPath(ctx, x, y + h - barH, 6, barH, 3);
    ctx.fill();
    ctx.restore();
  }

  _roundRectPath(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
}

/* ──────────────────────────────────────────────────────────────
   §12  LOADING SCREEN ANIMATION
────────────────────────────────────────────────────────────── */
function runLoader(onComplete) {
  const bar  = document.getElementById('loaderBar');
  const text = document.getElementById('loaderText');
  const msgs = [
    'Initializing Systems...',
    'Loading Neon Grid...',
    'Charging Power-Ups...',
    'Generating Obstacles...',
    'Warming Up Engines...',
    'Ready!',
  ];
  let pct = 0;
  let step = 0;

  const tick = () => {
    pct += 1 + Math.random() * 3;
    if (pct > 100) pct = 100;
    bar.style.width = pct + '%';

    const msgIdx = Math.min(Math.floor((pct / 100) * msgs.length), msgs.length - 1);
    text.textContent = msgs[msgIdx];

    if (pct < 100) {
      setTimeout(tick, 25 + Math.random() * 30);
    } else {
      setTimeout(onComplete, 350);
    }
  };
  tick();
}

/* ──────────────────────────────────────────────────────────────
   §13  BOOTSTRAP
────────────────────────────────────────────────────────────── */
window.addEventListener('DOMContentLoaded', () => {
  const loader = document.getElementById('loadingScreen');

  runLoader(() => {
    loader.classList.add('fade-out');
    setTimeout(() => {
      loader.style.display = 'none';
      // Kick off the game
      window._game = new Game();
    }, 650);
  });
});