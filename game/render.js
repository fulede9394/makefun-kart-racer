'use strict';
/* Cinder Circuit renderer: pseudo-3D segment road, hand-drawn karts,
   scenery, item boxes and a big readable HUD, all on one canvas. */

const VIEW_W = 1280;
const VIEW_H = 720;
const HORIZON = 300;

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function lerp(a, b, t) { return a + (b - a) * t; }
function overlap(x1, w1, x2, w2, pct) {
  const half = (pct || 1) / 2;
  return !((x1 + w1 * half) < (x2 - w2 * half) || (x1 - w1 * half) > (x2 + w2 * half));
}
function fmtTime(sec) {
  if (!isFinite(sec) || sec == null) return '--:--.-';
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
}

function poly(ctx, x1, y1, x2, y2, x3, y3, x4, y4, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
  ctx.lineTo(x3, y3); ctx.lineTo(x4, y4);
  ctx.closePath(); ctx.fill();
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/* Sunset sky, sun, sea band, headland silhouettes, drifting clouds.
   skyShift moves the backdrop as the road curves. */
function drawSky(ctx, skyShift, time) {
  const grad = ctx.createLinearGradient(0, 0, 0, HORIZON + 90);
  grad.addColorStop(0, '#3d2a63');
  grad.addColorStop(0.45, '#a03d63');
  grad.addColorStop(0.78, '#f07f4a');
  grad.addColorStop(1, '#ffc46b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  // Low sun with a soft halo, parked over the sea.
  const sunX = VIEW_W * 0.72 - (skyShift * 0.35 % 900);
  const halo = ctx.createRadialGradient(sunX, 238, 10, sunX, 238, 210);
  halo.addColorStop(0, 'rgba(255,226,150,0.95)');
  halo.addColorStop(0.35, 'rgba(255,170,90,0.45)');
  halo.addColorStop(1, 'rgba(255,150,80,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(sunX - 220, 10, 440, 440);
  ctx.fillStyle = '#ffe9a8';
  ctx.beginPath(); ctx.arc(sunX, 238, 52, 0, Math.PI * 2); ctx.fill();

  // Clouds: flat rounded puffs tinted by the sunset.
  ctx.fillStyle = 'rgba(255,190,160,0.55)';
  for (let i = 0; i < 7; i++) {
    const cx = ((i * 263 + time * 4 - skyShift * 0.6) % 1500 + 1500) % 1500 - 110;
    const cy = 46 + (i % 3) * 44;
    const cw = 90 + (i % 4) * 34;
    ctx.beginPath();
    ctx.ellipse(cx, cy, cw, 15, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + cw * 0.4, cy + 8, cw * 0.6, 12, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Far headlands, then the glittering sea strip.
  ctx.fillStyle = '#5a3560';
  ctx.beginPath();
  ctx.moveTo(0, HORIZON + 26);
  for (let x = 0; x <= VIEW_W; x += 80) {
    const y = HORIZON - 26 - 34 * Math.abs(Math.sin((x + skyShift * 0.8) * 0.004));
    ctx.lineTo(x, y);
  }
  ctx.lineTo(VIEW_W, HORIZON + 26);
  ctx.closePath(); ctx.fill();
  const sea = ctx.createLinearGradient(0, HORIZON, 0, HORIZON + 60);
  sea.addColorStop(0, '#f2a65e');
  sea.addColorStop(1, '#2a7f8c');
  ctx.fillStyle = sea;
  ctx.fillRect(0, HORIZON + 18, VIEW_W, 44);
  ctx.fillStyle = 'rgba(255,240,200,0.5)';
  for (let i = 0; i < 26; i++) {
    const gx = (i * 173 + Math.sin(time * 2 + i) * 14 + VIEW_W) % VIEW_W;
    ctx.fillRect(gx, HORIZON + 24 + (i % 4) * 8, 26, 2);
  }
}

/* One road segment: ground, sand shoulder, rumble strips, asphalt,
   lane dashes, and the checkered start line where it belongs. */
function drawSegment(ctx, seg, x1, y1, w1, x2, y2, w2) {
  const c = seg.color;
  const r1 = w1 / 7, r2 = w2 / 7;
  const l1 = w1 / 40, l2 = w2 / 40;
  ctx.fillStyle = c.grass;
  ctx.fillRect(0, y2, VIEW_W, y1 - y2);
  poly(ctx, x1 - w1 - r1 * 2.2, y1, x1 - w1, y1, x2 - w2, y2, x2 - w2 - r2 * 2.2, y2, c.sand);
  poly(ctx, x1 + w1 + r1 * 2.2, y1, x1 + w1, y1, x2 + w2, y2, x2 + w2 + r2 * 2.2, y2, c.sand);
  poly(ctx, x1 - w1 - r1, y1, x1 - w1, y1, x2 - w2, y2, x2 - w2 - r2, y2, c.rumble);
  poly(ctx, x1 + w1 + r1, y1, x1 + w1, y1, x2 + w2, y2, x2 + w2 + r2, y2, c.rumble);
  poly(ctx, x1 - w1, y1, x1 + w1, y1, x2 + w2, y2, x2 - w2, y2, c.road);
  if (c.lane) {
    poly(ctx, x1 - l1 / 2, y1, x1 + l1 / 2, y1, x2 + l2 / 2, y2, x2 - l2 / 2, y2, c.lane);
    const q1 = w1 * 0.5, q2 = w2 * 0.5;
    poly(ctx, x1 - q1 - l1 / 2, y1, x1 - q1 + l1 / 2, y1, x2 - q2 + l2 / 2, y2, x2 - q2 - l2 / 2, y2, 'rgba(255,233,176,0.55)');
    poly(ctx, x1 + q1 - l1 / 2, y1, x1 + q1 + l1 / 2, y1, x2 + q2 + l2 / 2, y2, x2 + q2 - l2 / 2, y2, 'rgba(255,233,176,0.55)');
  }
  if (seg.index === START_SEG) {
    // Checkered finish line across the full road width.
    const cols = 10;
    for (let i = 0; i < cols; i++) {
      const t0 = i / cols, t1 = (i + 1) / cols;
      const ax1 = lerp(x1 - w1, x1 + w1, t0), ax2 = lerp(x1 - w1, x1 + w1, t1);
      const bx1 = lerp(x2 - w2, x2 + w2, t0), bx2 = lerp(x2 - w2, x2 + w2, t1);
      poly(ctx, ax1, y1, ax2, y1, bx2, y2, bx1, y2, i % 2 ? '#14141c' : '#f7f4ea');
    }
  }
  if (seg.fog > 0) {
    ctx.fillStyle = 'rgba(244,150,96,' + (seg.fog * 0.55).toFixed(3) + ')';
    ctx.fillRect(0, y2, VIEW_W, y1 - y2);
  }
}

/* ---- Scenery sprites, drawn as bold flat shapes anchored at (x, y)
   on the ground, w pixels wide. ---- */
function drawPalm(ctx, x, y, w) {
  const h = w * 1.5;
  ctx.strokeStyle = '#7a4a2b';
  ctx.lineWidth = Math.max(2, w * 0.09);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x + w * 0.12, y - h * 0.6, x + w * 0.3, y - h);
  ctx.stroke();
  const tx = x + w * 0.3, ty = y - h;
  ctx.strokeStyle = '#1f7a4d';
  ctx.lineWidth = Math.max(2, w * 0.07);
  for (let i = 0; i < 7; i++) {
    const ang = Math.PI * (0.08 + i * 0.14);
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.quadraticCurveTo(
      tx + Math.cos(ang) * w * 0.42, ty - Math.sin(ang) * w * 0.4,
      tx + Math.cos(ang) * w * 0.62, ty - Math.sin(ang) * w * 0.34 + w * 0.22);
    ctx.stroke();
  }
  ctx.fillStyle = '#5d3a1e';
  ctx.beginPath(); ctx.arc(tx - w * 0.06, ty + w * 0.05, w * 0.07, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(tx + w * 0.08, ty + w * 0.07, w * 0.06, 0, Math.PI * 2); ctx.fill();
}

function drawRock(ctx, x, y, w) {
  ctx.fillStyle = '#8d7d8f';
  ctx.beginPath();
  ctx.moveTo(x - w / 2, y);
  ctx.lineTo(x - w * 0.32, y - w * 0.55);
  ctx.lineTo(x + w * 0.05, y - w * 0.78);
  ctx.lineTo(x + w * 0.42, y - w * 0.4);
  ctx.lineTo(x + w / 2, y);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,220,190,0.35)';
  ctx.beginPath();
  ctx.moveTo(x - w * 0.32, y - w * 0.55);
  ctx.lineTo(x + w * 0.05, y - w * 0.78);
  ctx.lineTo(x + w * 0.1, y - w * 0.3);
  ctx.lineTo(x - w * 0.12, y - w * 0.28);
  ctx.closePath(); ctx.fill();
}

function drawLantern(ctx, x, y, w, time) {
  const h = w * 2.1;
  ctx.fillStyle = '#3a2b45';
  ctx.fillRect(x - w * 0.05, y - h, w * 0.1, h);
  const glow = ctx.createRadialGradient(x, y - h, 2, x, y - h, w * 0.85);
  glow.addColorStop(0, 'rgba(255,214,120,0.85)');
  glow.addColorStop(1, 'rgba(255,180,80,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(x, y - h, w * 0.85, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffd678';
  roundRectPath(ctx, x - w * 0.2, y - h - w * 0.26, w * 0.4, w * 0.52, w * 0.14);
  ctx.fill();
  ctx.strokeStyle = '#b85c14';
  ctx.lineWidth = Math.max(1.5, w * 0.04);
  ctx.stroke();
  ctx.fillStyle = '#8a3b2e';
  ctx.fillRect(x - w * 0.24, y - h - w * 0.36, w * 0.48, w * 0.1);
  void time;
}

function drawBanner(ctx, x, y, w) {
  const h = w * 1.7;
  ctx.fillStyle = '#4a3555';
  ctx.fillRect(x - w * 0.42, y - h, w * 0.07, h);
  ctx.fillRect(x + w * 0.35, y - h, w * 0.07, h);
  const cols = ['#e2543e', '#ffb347', '#2fae72', '#3e7fe2', '#e24d8a'];
  for (let i = 0; i < 5; i++) {
    const fx = x - w * 0.38 + i * w * 0.155;
    ctx.fillStyle = cols[i];
    ctx.beginPath();
    ctx.moveTo(fx, y - h);
    ctx.lineTo(fx + w * 0.15, y - h);
    ctx.lineTo(fx + w * 0.075, y - h + w * 0.34);
    ctx.closePath(); ctx.fill();
  }
}

function drawFlag(ctx, x, y, w, time) {
  const h = w * 2.4;
  ctx.fillStyle = '#e8e2d4';
  ctx.fillRect(x - w * 0.035, y - h, w * 0.07, h);
  const wave = Math.sin(time * 6 + x * 0.01) * w * 0.06;
  const cols = 4, rows = 3, fw = w * 0.85, fh = w * 0.55;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 ? '#14141c' : '#f7f4ea';
      ctx.fillRect(x + c * fw / cols, y - h + r * fh / rows + wave * (c / cols),
        fw / cols + 1, fh / rows + 1);
    }
  }
}

function drawBillboard(ctx, x, y, w) {
  const h = w * 1.05;
  ctx.fillStyle = '#4a3555';
  ctx.fillRect(x - w * 0.3, y - h * 0.55, w * 0.09, h * 0.55);
  ctx.fillRect(x + w * 0.21, y - h * 0.55, w * 0.09, h * 0.55);
  ctx.fillStyle = '#2b1d3d';
  roundRectPath(ctx, x - w / 2, y - h, w, h * 0.62, w * 0.05);
  ctx.fill();
  ctx.strokeStyle = '#ffb347';
  ctx.lineWidth = Math.max(2, w * 0.025);
  ctx.stroke();
  ctx.fillStyle = '#ffd98a';
  ctx.textAlign = 'center';
  ctx.font = '900 italic ' + Math.max(8, w * 0.17) + 'px "Trebuchet MS", sans-serif';
  ctx.fillText('CINDER', x, y - h * 0.68);
  ctx.fillStyle = '#7fe3d0';
  ctx.font = '800 ' + Math.max(6, w * 0.11) + 'px "Trebuchet MS", sans-serif';
  ctx.fillText('CIRCUIT GP', x, y - h * 0.48);
}

function drawGrandstand(ctx, x, y, w) {
  const h = w * 0.62;
  ctx.fillStyle = '#6b4a72';
  ctx.fillRect(x - w / 2, y - h, w, h);
  const crowd = ['#ffb347', '#7fe3d0', '#ff8fab', '#ffe9b0', '#9fd0ff', '#f4f1e6'];
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 22; c++) {
      ctx.fillStyle = crowd[(r * 7 + c * 3) % crowd.length];
      const px = x - w / 2 + (c + 0.5) * w / 22;
      const py = y - h + (r + 0.7) * h / 6;
      ctx.beginPath();
      ctx.arc(px, py, Math.max(1.5, w * 0.014), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.fillStyle = '#e2543e';
  poly(ctx, x - w * 0.56, y - h, x + w * 0.56, y - h,
    x + w * 0.48, y - h - w * 0.14, x - w * 0.48, y - h - w * 0.14, '#e2543e');
  ctx.fillStyle = '#fff3d6';
  ctx.textAlign = 'center';
  ctx.font = '900 ' + Math.max(8, w * 0.075) + 'px "Trebuchet MS", sans-serif';
  ctx.fillText('CINDER CIRCUIT', x, y - h - w * 0.035);
}

/* The start gantry spans the whole road: two towers and a banner. */
function drawGantry(ctx, cx, groundY, roadW) {
  const top = groundY - roadW * 0.62;
  const towerW = Math.max(6, roadW * 0.09);
  ctx.fillStyle = '#3a2b45';
  ctx.fillRect(cx - roadW - towerW, top, towerW, groundY - top);
  ctx.fillRect(cx + roadW, top, towerW, groundY - top);
  ctx.fillStyle = '#ffb347';
  ctx.fillRect(cx - roadW - towerW, top, towerW, towerW * 0.5);
  ctx.fillRect(cx + roadW, top, towerW, towerW * 0.5);
  const bh = Math.max(14, roadW * 0.17);
  ctx.fillStyle = '#2b1d3d';
  roundRectPath(ctx, cx - roadW - towerW, top - bh * 0.4,
    (roadW + towerW) * 2, bh, bh * 0.22);
  ctx.fill();
  ctx.strokeStyle = '#ffb347';
  ctx.lineWidth = Math.max(2, roadW * 0.012);
  ctx.stroke();
  ctx.fillStyle = '#fff3d6';
  ctx.textAlign = 'center';
  ctx.font = '900 italic ' + Math.max(11, bh * 0.62) + 'px "Trebuchet MS", sans-serif';
  ctx.fillText('CINDER CIRCUIT', cx, top + bh * 0.32);
  // Row of start lights under the banner.
  for (let i = 0; i < 5; i++) {
    const lx = cx + (i - 2) * roadW * 0.16;
    ctx.fillStyle = '#14141c';
    ctx.beginPath(); ctx.arc(lx, top + bh * 0.78, Math.max(3, roadW * 0.035), 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#7fe37f';
    ctx.beginPath(); ctx.arc(lx, top + bh * 0.78, Math.max(2, roadW * 0.024), 0, Math.PI * 2); ctx.fill();
  }
}

const SPRITE_DRAW = {
  palm: drawPalm, rock: drawRock, lantern: drawLantern,
  banner: drawBanner, flag: drawFlag, billboard: drawBillboard,
  grandstand: drawGrandstand,
};
const SPRITE_WORLD_W = {
  palm: 620, rock: 780, lantern: 300, banner: 900,
  flag: 420, billboard: 1500, grandstand: 3400,
};

/* A floating item box: glowing cube with a star, bobbing and spinning. */
function drawItemBox(ctx, x, y, w, time, phase) {
  const bob = Math.sin(time * 3.2 + phase) * w * 0.12;
  const cy = y - w * 0.85 + bob;
  const glow = ctx.createRadialGradient(x, cy, 2, x, cy, w * 1.15);
  glow.addColorStop(0, 'rgba(255,225,120,0.75)');
  glow.addColorStop(1, 'rgba(255,200,80,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(x, cy, w * 1.15, 0, Math.PI * 2); ctx.fill();
  ctx.save();
  ctx.translate(x, cy);
  ctx.rotate(Math.sin(time * 2.4 + phase) * 0.16);
  const s = w * 0.62;
  const body = ctx.createLinearGradient(-s, -s, s, s);
  body.addColorStop(0, '#ffe98a');
  body.addColorStop(0.55, '#ffb347');
  body.addColorStop(1, '#f07f2e');
  ctx.fillStyle = body;
  roundRectPath(ctx, -s / 2, -s / 2, s, s, s * 0.18);
  ctx.fill();
  ctx.strokeStyle = '#fff3d6';
  ctx.lineWidth = Math.max(2, w * 0.045);
  ctx.stroke();
  ctx.fillStyle = '#fff7e0';
  ctx.font = '900 ' + s * 0.72 + 'px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', 0, s * 0.04);
  ctx.restore();
  ctx.textBaseline = 'alphabetic';
}

function drawOilSlick(ctx, x, y, w) {
  ctx.fillStyle = 'rgba(26,18,44,0.88)';
  ctx.beginPath();
  ctx.ellipse(x, y, w * 0.55, w * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(150,110,255,0.5)';
  ctx.beginPath();
  ctx.ellipse(x - w * 0.18, y - w * 0.03, w * 0.2, w * 0.05, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(90,220,255,0.45)';
  ctx.beginPath();
  ctx.ellipse(x + w * 0.2, y + w * 0.02, w * 0.14, w * 0.04, 0.15, 0, Math.PI * 2);
  ctx.fill();
}

/* A kart seen from behind: fat rear tyres, spoiler, seat, driver with
   a striped helmet. w is the kart width in pixels, (x, y) its ground
   contact centre. opts: steer -1..1, flame, shield, spin, name. */
function drawKart(ctx, x, y, w, look, opts) {
  const o = opts || {};
  const h = w * 0.78;
  ctx.save();
  ctx.translate(x, y);
  if (o.spin) ctx.rotate(Math.sin(o.spin * 14) * 0.35);
  else if (o.steer) ctx.rotate(o.steer * 0.045);

  // Ground shadow.
  ctx.fillStyle = 'rgba(10,6,20,0.38)';
  ctx.beginPath();
  ctx.ellipse(0, -h * 0.015, w * 0.52, h * 0.09, 0, 0, Math.PI * 2);
  ctx.fill();

  // Boost flames from the twin exhausts.
  if (o.flame) {
    const fl = h * (0.34 + 0.16 * Math.sin(o.flame * 40));
    for (const sx of [-0.17, 0.17]) {
      const grad = ctx.createLinearGradient(0, -h * 0.16, 0, -h * 0.16 + fl);
      grad.addColorStop(0, '#fff3b0');
      grad.addColorStop(0.45, '#ff9d3c');
      grad.addColorStop(1, 'rgba(226,84,62,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(w * sx - w * 0.055, -h * 0.17);
      ctx.lineTo(w * sx + w * 0.055, -h * 0.17);
      ctx.lineTo(w * sx, -h * 0.17 + fl);
      ctx.closePath(); ctx.fill();
    }
  }

  // Rear tyres with hub caps.
  for (const sx of [-1, 1]) {
    const tx = sx * w * 0.36, tw = w * 0.27, th = h * 0.46;
    ctx.fillStyle = '#17171f';
    roundRectPath(ctx, tx - tw / 2, -th, tw, th, tw * 0.32);
    ctx.fill();
    ctx.fillStyle = '#2c2c38';
    roundRectPath(ctx, tx - tw * 0.34, -th * 0.94, tw * 0.68, th * 0.8, tw * 0.24);
    ctx.fill();
    ctx.fillStyle = look.trim;
    ctx.beginPath();
    ctx.arc(tx, -th * 0.42, tw * 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#17171f';
    ctx.beginPath();
    ctx.arc(tx, -th * 0.42, tw * 0.09, 0, Math.PI * 2);
    ctx.fill();
  }

  // Chassis and rear bodywork.
  ctx.fillStyle = look.body;
  roundRectPath(ctx, -w * 0.34, -h * 0.52, w * 0.68, h * 0.4, w * 0.09);
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  roundRectPath(ctx, -w * 0.34, -h * 0.3, w * 0.68, h * 0.18, w * 0.07);
  ctx.fill();
  ctx.fillStyle = look.trim;
  ctx.fillRect(-w * 0.34, -h * 0.52, w * 0.68, h * 0.07);
  // Exhaust pipes.
  ctx.fillStyle = '#9aa3b2';
  for (const sx of [-0.17, 0.17]) {
    roundRectPath(ctx, w * sx - w * 0.045, -h * 0.24, w * 0.09, h * 0.1, w * 0.03);
    ctx.fill();
  }
  // Number plate.
  if (w > 54) {
    ctx.fillStyle = '#fff7e8';
    roundRectPath(ctx, -w * 0.11, -h * 0.47, w * 0.22, h * 0.17, w * 0.03);
    ctx.fill();
    ctx.fillStyle = '#2b1d3d';
    ctx.font = '900 ' + h * 0.14 + 'px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(o.number || '7', 0, -h * 0.345);
  }

  // Spoiler on two struts, narrower than the rear track.
  ctx.fillStyle = '#2b1d3d';
  ctx.fillRect(-w * 0.22, -h * 0.74, w * 0.05, h * 0.26);
  ctx.fillRect(w * 0.17, -h * 0.74, w * 0.05, h * 0.26);
  ctx.fillStyle = look.body;
  roundRectPath(ctx, -w * 0.4, -h * 0.83, w * 0.8, h * 0.11, w * 0.035);
  ctx.fill();
  ctx.fillStyle = look.trim;
  ctx.fillRect(-w * 0.4, -h * 0.83, w * 0.8, h * 0.04);
  ctx.fillStyle = look.body;
  ctx.fillRect(-w * 0.435, -h * 0.87, w * 0.05, h * 0.17);
  ctx.fillRect(w * 0.385, -h * 0.87, w * 0.05, h * 0.17);

  // Seat, driver torso, arms to the wheel.
  ctx.fillStyle = '#33254a';
  roundRectPath(ctx, -w * 0.17, -h * 0.74, w * 0.34, h * 0.4, w * 0.07);
  ctx.fill();
  ctx.fillStyle = look.body;
  roundRectPath(ctx, -w * 0.13, -h * 0.8, w * 0.26, h * 0.32, w * 0.08);
  ctx.fill();
  ctx.strokeStyle = look.body;
  ctx.lineWidth = w * 0.07;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-w * 0.12, -h * 0.68);
  ctx.lineTo(-w * 0.21, -h * 0.54);
  ctx.moveTo(w * 0.12, -h * 0.68);
  ctx.lineTo(w * 0.21, -h * 0.54);
  ctx.stroke();

  // Helmet with a centre stripe and visor shadow.
  const hy = -h * 0.95, hr = w * 0.145;
  ctx.fillStyle = look.trim;
  ctx.beginPath(); ctx.arc(0, hy, hr, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = look.body;
  ctx.beginPath();
  ctx.arc(0, hy, hr, Math.PI * 1.08, Math.PI * 1.92);
  ctx.lineTo(0, hy);
  ctx.closePath(); ctx.fill();
  ctx.fillRect(-hr * 0.32, hy - hr, hr * 0.64, hr * 1.15);
  ctx.fillStyle = 'rgba(20,16,40,0.85)';
  roundRectPath(ctx, -hr * 0.85, hy - hr * 0.12, hr * 1.7, hr * 0.42, hr * 0.2);
  ctx.fill();

  // Aegis shield bubble.
  if (o.shield) {
    ctx.strokeStyle = 'rgba(110,225,255,0.9)';
    ctx.lineWidth = Math.max(2, w * 0.018);
    ctx.fillStyle = 'rgba(110,225,255,0.14)';
    ctx.beginPath();
    ctx.ellipse(0, -h * 0.48, w * 0.58, h * 0.62, 0, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  }
  ctx.restore();

  // Name tag above rival karts.
  if (o.name && w > 46) {
    ctx.font = '800 ' + clamp(w * 0.16, 13, 24) + 'px "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    const tw = ctx.measureText(o.name).width + 16;
    ctx.fillStyle = 'rgba(24,14,36,0.72)';
    roundRectPath(ctx, x - tw / 2, y - h * 1.32 - 24, tw, 26, 8);
    ctx.fill();
    ctx.fillStyle = '#fff3d6';
    ctx.fillText(o.name, x, y - h * 1.32 - 5);
  }
}

/* Drift smoke puffs behind the player kart. */
function drawSmoke(ctx, particles) {
  for (const p of particles) {
    ctx.fillStyle = 'rgba(240,238,250,' + (p.life * 0.4).toFixed(3) + ')';
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function hudPanel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(24,14,36,0.66)';
  roundRectPath(ctx, x, y, w, h, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,179,71,0.75)';
  ctx.lineWidth = 2;
  ctx.stroke();
}

/* Big bold HUD: lap, position, timer, speed, item slot, race progress
   strip with every racer as a coloured dot, drift charge meter. */
function drawHud(ctx, g) {
  ctx.textBaseline = 'alphabetic';
  // Lap counter, top left.
  hudPanel(ctx, 22, 20, 196, 86);
  ctx.fillStyle = '#ffd98a';
  ctx.font = '800 19px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('LAP', 40, 50);
  ctx.fillStyle = '#fff7e8';
  ctx.font = '900 italic 52px "Trebuchet MS", sans-serif';
  ctx.fillText(g.lap + ' / ' + TOTAL_LAPS, 38, 98);

  // Position, top centre.
  hudPanel(ctx, VIEW_W / 2 - 118, 20, 236, 86);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd98a';
  ctx.font = '800 19px "Trebuchet MS", sans-serif';
  ctx.fillText('POSITION', VIEW_W / 2, 50);
  ctx.fillStyle = g.position === 1 ? '#7fe37f' : '#fff7e8';
  ctx.font = '900 italic 52px "Trebuchet MS", sans-serif';
  ctx.fillText(g.position + ' / 8', VIEW_W / 2, 98);

  // Race timer + best lap, top right.
  hudPanel(ctx, VIEW_W - 250, 20, 228, 86);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffd98a';
  ctx.font = '800 17px "Trebuchet MS", sans-serif';
  ctx.fillText('TIME', VIEW_W - 42, 48);
  ctx.fillStyle = '#fff7e8';
  ctx.font = '900 36px "Trebuchet MS", sans-serif';
  ctx.fillText(fmtTime(g.raceTime), VIEW_W - 40, 86);
  ctx.fillStyle = '#cdbfe0';
  ctx.font = '700 16px "Trebuchet MS", sans-serif';
  ctx.fillText('BEST ' + fmtTime(g.bestLap), VIEW_W - 42, 102);

  // Speedometer, bottom right above the item slot.
  const kmh = Math.round(Math.abs(g.speed) / MAX_SPEED * 168);
  ctx.textAlign = 'right';
  ctx.fillStyle = g.boosting ? '#7fe37f' : '#fff7e8';
  ctx.font = '900 italic 64px "Trebuchet MS", sans-serif';
  ctx.fillText(String(kmh), VIEW_W - 108, VIEW_H - 152);
  ctx.fillStyle = '#ffd98a';
  ctx.font = '800 20px "Trebuchet MS", sans-serif';
  ctx.fillText('km/h', VIEW_W - 34, VIEW_H - 152);

  // Item slot, bottom right.
  const ix = VIEW_W - 168, iy = VIEW_H - 104;
  hudPanel(ctx, ix, iy, 146, 84);
  ctx.textAlign = 'center';
  if (g.item) {
    const def = ITEMS[g.item];
    ctx.fillStyle = def.color;
    ctx.font = '900 40px "Trebuchet MS", sans-serif';
    ctx.fillText(def.glyph, ix + 73, iy + 44);
    ctx.fillStyle = '#fff7e8';
    ctx.font = '900 19px "Trebuchet MS", sans-serif';
    ctx.fillText(def.short, ix + 73, iy + 70);
  } else {
    ctx.fillStyle = 'rgba(255,247,232,0.4)';
    ctx.font = '900 34px "Trebuchet MS", sans-serif';
    ctx.fillText('?', ix + 73, iy + 44);
    ctx.font = '800 15px "Trebuchet MS", sans-serif';
    ctx.fillText('NO ITEM', ix + 73, iy + 70);
  }
  ctx.fillStyle = '#ffd98a';
  ctx.font = '800 14px "Trebuchet MS", sans-serif';
  ctx.fillText('E / CLICK', ix + 73, iy - 8);

  // Drift charge meter, bottom left.
  hudPanel(ctx, 22, VIEW_H - 104, 220, 84);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd98a';
  ctx.font = '800 16px "Trebuchet MS", sans-serif';
  ctx.fillText('DRIFT BOOST', 40, VIEW_H - 72);
  ctx.fillStyle = 'rgba(255,247,232,0.18)';
  roundRectPath(ctx, 40, VIEW_H - 60, 184, 20, 9);
  ctx.fill();
  const charge = clamp(g.driftCharge, 0, 1);
  if (charge > 0.02) {
    ctx.fillStyle = charge >= 1 ? '#7fe37f' : '#ffb347';
    roundRectPath(ctx, 40, VIEW_H - 60, 184 * charge, 20, 9);
    ctx.fill();
  }
  ctx.fillStyle = '#cdbfe0';
  ctx.font = '700 14px "Trebuchet MS", sans-serif';
  ctx.fillText(g.shieldTime > 0 ? 'SHIELD UP' : 'hold SHIFT in bends', 40, VIEW_H - 28);

  // Race progress strip: start flag to checkered flag, racer dots.
  const px0 = 330, px1 = VIEW_W - 330, py = VIEW_H - 44;
  ctx.fillStyle = 'rgba(24,14,36,0.55)';
  roundRectPath(ctx, px0 - 46, py - 26, (px1 - px0) + 92, 52, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,247,232,0.65)';
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(px0, py); ctx.lineTo(px1, py); ctx.stroke();
  ctx.font = '800 15px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd98a';
  ctx.fillText('START', px0 - 24, py + 5);
  ctx.fillText('FINISH', px1 + 26, py + 5);
  for (const dot of g.progressDots) {
    const dx = px0 + clamp(dot.t, 0, 1) * (px1 - px0);
    ctx.fillStyle = dot.color;
    ctx.beginPath();
    ctx.arc(dx, py, dot.me ? 11 : 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = dot.me ? '#fff7e8' : 'rgba(20,16,40,0.8)';
    ctx.lineWidth = dot.me ? 3 : 2;
    ctx.stroke();
  }

  // Centre message banner (item pickup, final lap, wrong way...).
  if (g.message && g.messageT > 0) {
    ctx.font = '900 italic 44px "Trebuchet MS", sans-serif';
    const mw = ctx.measureText(g.message).width + 56;
    ctx.fillStyle = 'rgba(24,14,36,0.72)';
    roundRectPath(ctx, VIEW_W / 2 - mw / 2, 128, mw, 64, 16);
    ctx.fill();
    ctx.strokeStyle = '#ffb347';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#ffe9b0';
    ctx.textAlign = 'center';
    ctx.fillText(g.message, VIEW_W / 2, 172);
  }

  // Countdown numerals.
  if (g.countdownText) {
    ctx.textAlign = 'center';
    ctx.font = '900 italic 170px "Trebuchet MS", sans-serif';
    ctx.fillStyle = 'rgba(20,10,30,0.55)';
    ctx.fillText(g.countdownText, VIEW_W / 2 + 6, 396);
    ctx.fillStyle = g.countdownText === 'GO!' ? '#7fe37f' : '#ffd98a';
    ctx.fillText(g.countdownText, VIEW_W / 2, 390);
  }
  if (g.muted) {
    ctx.textAlign = 'right';
    ctx.fillStyle = '#cdbfe0';
    ctx.font = '800 16px "Trebuchet MS", sans-serif';
    ctx.fillText('MUTED (M)', VIEW_W - 30, 132);
  }
}
