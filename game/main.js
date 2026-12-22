'use strict';
/* Cinder Circuit — Kart Grand Prix.
   Race seven AI rivals over three laps of a sunset coastal circuit.
   Drift bends to charge a boost, grab floating item boxes, and use
   turbo, shield, oil and homing spark items to cross the line first. */

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const titleScreen = document.getElementById('titleScreen');
const resultScreen = document.getElementById('resultScreen');
const pauseScreen = document.getElementById('pauseScreen');

const track = buildTrack();
const SEGMENTS = track.segments;
const TRACK_LEN = track.length;
const FINISH_DIST = TOTAL_LAPS * TRACK_LEN + (START_SEG * SEG_LEN - GRID_Z);

const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');
let rng = seeded(parseInt(params.get('seed') || '7', 10) || 7);

const keys = {};
let mouseDown = false;

const game = {
  state: 'title',        // title | countdown | racing | paused | finished
  time: 0,
  countdown: 0,
  countdownText: '',
  raceTime: 0,
  lap: 1,
  lapStart: 0,
  lastLap: null,
  bestLap: null,
  position: 8,
  message: '',
  messageT: 0,
  skyShift: 0,
  shake: 0,
  muted: false,
  finishPlace: 0,
  standings: [],
};

/* The player kart. total is race distance from the grid slot;
   position is the wrapped z on the loop used for rendering. */
const player = {
  total: 0,
  position: GRID_Z,
  x: -0.45,
  speed: 0,
  steer: 0,
  item: null,
  boostTime: 0,
  shieldTime: 0,
  spinTime: 0,
  drifting: false,
  driftCharge: 0,
  offRoad: false,
  finished: false,
  finishTime: null,
  bumpCooldown: 0,
};

/* Rival karts, each with its own skill, line and item habits. */
let rivals = [];
let oilSlicks = [];
let sparks = [];
let smoke = [];

function makeRivals() {
  rivals = RIVALS.map((look, i) => {
    const row = Math.floor(i / 2);
    return {
      look,
      name: look.name,
      skill: look.skill,
      // Grid: two karts per row ahead of the player, rows well spaced
      // so the whole field reads from the back slot.
      total: 1150 + row * 980,
      x: i % 2 === 0 ? 0.48 : -0.48,
      speed: 0,
      wobble: rng() * Math.PI * 2,
      spinTime: 0,
      boostTime: 0,
      itemTimer: 6 + rng() * 14,
      finished: false,
      finishTime: null,
      number: String(i + 2),
    };
  });
}

function resetRace() {
  rng = seeded(parseInt(params.get('seed') || '7', 10) || 7);
  player.total = 0;
  player.position = GRID_Z;
  player.x = 0;
  player.speed = 0;
  player.steer = 0;
  player.item = null;
  player.boostTime = 0;
  player.shieldTime = 0;
  player.spinTime = 0;
  player.drifting = false;
  player.driftCharge = 0;
  player.finished = false;
  player.finishTime = null;
  player.bumpCooldown = 0;
  makeRivals();
  oilSlicks = [];
  sparks = [];
  smoke = [];
  for (const seg of SEGMENTS) {
    for (const box of seg.boxes) box.taken = 0;
  }
  game.raceTime = 0;
  game.lap = 1;
  game.lapStart = 0;
  game.lastLap = null;
  game.bestLap = null;
  game.message = '';
  game.messageT = 0;
  game.shake = 0;
  game.finishPlace = 0;
  game.standings = [];
  updatePosition();
}

function say(text, seconds) {
  game.message = text;
  game.messageT = seconds || 2.2;
}

function segmentAt(z) {
  const n = SEGMENTS.length;
  const idx = Math.floor(z / SEG_LEN) % n;
  return SEGMENTS[(idx + n) % n];
}

function wrappedZ(total) {
  const z = (GRID_Z + total) % TRACK_LEN;
  return z < 0 ? z + TRACK_LEN : z;
}

/* Everyone ranked by race distance; finished karts by finish time. */
function ranking() {
  const all = [{ name: 'YOU', total: player.total, me: true,
    finished: player.finished, finishTime: player.finishTime, look: PLAYER_LOOK }];
  for (const r of rivals) {
    all.push({ name: r.name, total: r.total, me: false,
      finished: r.finished, finishTime: r.finishTime, look: r.look });
  }
  all.sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.total - a.total;
  });
  return all;
}

function updatePosition() {
  const order = ranking();
  game.position = order.findIndex((r) => r.me) + 1;
  return order;
}

/* ---------- input ---------- */
const PREVENT = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'];
window.addEventListener('keydown', (ev) => {
  if (PREVENT.includes(ev.code)) ev.preventDefault();
  if (ev.repeat) return;
  keys[ev.code] = true;
  if (ev.code === 'KeyM') {
    game.muted = Sound.toggleMute();
    return;
  }
  if (game.state === 'title' && (ev.code === 'Enter' || ev.code === 'Space')) {
    startCountdown();
  } else if (game.state === 'racing' || game.state === 'countdown') {
    if (ev.code === 'KeyE') useItem();
    if (ev.code === 'KeyP' || ev.code === 'Escape') pauseGame();
    if (ev.code === 'KeyR') startCountdown();
  } else if (game.state === 'paused') {
    if (ev.code === 'KeyP' || ev.code === 'Escape' || ev.code === 'Enter') resumeGame();
    if (ev.code === 'KeyR') startCountdown();
  } else if (game.state === 'finished') {
    if (ev.code === 'KeyR' || ev.code === 'Enter') startCountdown();
  }
});
window.addEventListener('keyup', (ev) => { keys[ev.code] = false; });
canvas.addEventListener('mousedown', () => {
  mouseDown = true;
  if (game.state === 'racing') useItem();
});
window.addEventListener('mouseup', () => { mouseDown = false; });

function inputAxis() {
  const left = keys.ArrowLeft || keys.KeyA;
  const right = keys.ArrowRight || keys.KeyD;
  return (right ? 1 : 0) - (left ? 1 : 0);
}
function wantsGas() { return !!(keys.ArrowUp || keys.KeyW); }
function wantsBrake() { return !!(keys.ArrowDown || keys.KeyS); }
function wantsDrift() { return !!(keys.ShiftLeft || keys.ShiftRight || keys.Space); }

/* ---------- flow ---------- */
function showOnly(el) {
  for (const s of [titleScreen, resultScreen, pauseScreen]) {
    s.classList.toggle('hidden', s !== el);
  }
}

function startCountdown() {
  Sound.ensure();
  Sound.click();
  resetRace();
  game.state = 'countdown';
  game.countdown = 3.999;
  game.countdownText = '3';
  showOnly(null);
}

function pauseGame() {
  if (game.state !== 'racing' && game.state !== 'countdown') return;
  game.state = 'paused';
  showOnly(pauseScreen);
  Sound.engine(0, false, false);
}

function resumeGame() {
  Sound.ensure();
  game.state = game.countdown > 0 ? 'countdown' : 'racing';
  showOnly(null);
}

document.getElementById('startBtn').addEventListener('click', startCountdown);
document.getElementById('restartBtn').addEventListener('click', startCountdown);
document.getElementById('resumeBtn').addEventListener('click', resumeGame);

/* ---------- items ---------- */
function grantItem() {
  // Comeback weighting: the further back you are, the stronger the draw.
  const place = game.position;
  const table = place <= 2
    ? ['oil', 'shield', 'turbo', 'oil']
    : place <= 5
      ? ['turbo', 'shield', 'spark', 'oil']
      : ['turbo', 'spark', 'turbo', 'shield'];
  player.item = table[Math.floor(rng() * table.length)];
  say('ITEM: ' + ITEMS[player.item].label + ' — press E', 2.4);
  Sound.pickup();
}

function useItem() {
  if (game.state !== 'racing' || !player.item || player.finished) return;
  const item = player.item;
  player.item = null;
  if (item === 'turbo') {
    player.boostTime = Math.max(player.boostTime, 2.4);
    say('TURBO BOOST!', 1.4);
    Sound.boost();
  } else if (item === 'shield') {
    player.shieldTime = 9;
    say('AEGIS SHIELD UP!', 1.6);
    Sound.shield();
  } else if (item === 'oil') {
    oilSlicks.push({ total: player.total - 500, x: player.x, life: 30, owner: 'you' });
    say('OIL SLICK DROPPED!', 1.6);
    Sound.oil();
  } else if (item === 'spark') {
    // Homing spark: chase the nearest rival still ahead of you.
    let target = null;
    for (const r of rivals) {
      const gap = r.total - player.total;
      if (gap > 200 && gap < 26000 && (!target || gap < target.total - player.total)) {
        target = r;
      }
    }
    if (target) {
      sparks.push({ total: player.total + 400, x: player.x, target, life: 4 });
      say('HOMING SPARK AWAY!', 1.6);
    } else {
      player.boostTime = Math.max(player.boostTime, 1.2);
      say('NO TARGET — SPARK BOOST!', 1.6);
    }
    Sound.spark();
  }
}

function spinKart(kart, isPlayer) {
  if (isPlayer && player.shieldTime > 0) {
    player.shieldTime = 0;
    say('SHIELD BLOCKED IT!', 1.8);
    Sound.shield();
    return;
  }
  kart.spinTime = 1.5;
  kart.speed *= 0.25;
  if (isPlayer) {
    say('YOU SPUN OUT!', 1.8);
    Sound.spin();
    game.shake = Math.max(game.shake, 0.5);
  }
}

/* ---------- per-frame updates ---------- */
function updatePlayer(dt) {
  const seg = segmentAt(player.position);
  const speedPct = player.speed / MAX_SPEED;
  const boosting = player.boostTime > 0;
  player.boostTime = Math.max(0, player.boostTime - dt);
  player.shieldTime = Math.max(0, player.shieldTime - dt);
  player.bumpCooldown = Math.max(0, player.bumpCooldown - dt);

  const steer = inputAxis();
  player.steer = lerp(player.steer, steer, Math.min(1, dt * 10));

  if (player.spinTime > 0) {
    player.spinTime -= dt;
    player.speed = Math.max(0, player.speed - MAX_SPEED * 0.55 * dt);
  } else {
    // Steering bites harder at speed; drifting sharpens it further.
    const wantDrift = wantsDrift() && steer !== 0 && speedPct > 0.42;
    if (wantDrift && !player.drifting) player.driftCharge = 0;
    if (!wantDrift && player.drifting) {
      if (player.driftCharge >= 0.55) {
        player.boostTime = Math.max(player.boostTime, 0.7 + player.driftCharge * 1.1);
        say(player.driftCharge >= 1 ? 'PERFECT DRIFT BOOST!' : 'DRIFT BOOST!', 1.3);
        Sound.boost();
      }
      player.driftCharge = 0;
    }
    player.drifting = wantDrift;
    if (player.drifting) {
      player.driftCharge = Math.min(1.25, player.driftCharge + dt * 0.62);
      spawnSmoke();
    }
    const dx = dt * (player.drifting ? 1.75 : 1.18) * clamp(Math.abs(speedPct) + 0.12, 0, 1.15);
    player.x += steer * dx;
    // Centrifugal push tries to throw the kart off the outside.
    player.x -= dx * speedPct * seg.curve * (player.drifting ? 0.13 : 0.24);

    const topSpeed = MAX_SPEED * (boosting ? 1.42 : 1);
    if (wantsGas()) {
      player.speed += MAX_SPEED * (boosting ? 0.62 : 0.42) * dt;
    } else if (wantsBrake()) {
      player.speed -= MAX_SPEED * (player.speed > 0 ? 0.95 : 0.3) * dt;
    } else {
      player.speed -= MAX_SPEED * 0.16 * dt;
    }
    if (player.drifting) player.speed -= MAX_SPEED * 0.05 * dt;
    player.speed = clamp(player.speed, -MAX_SPEED * 0.22, topSpeed);
    if (!boosting && player.speed > MAX_SPEED) {
      player.speed = Math.max(MAX_SPEED, player.speed - MAX_SPEED * 0.5 * dt);
    }
  }

  // Off-road: sand and grass drag hard; barriers stop you outright.
  player.offRoad = Math.abs(player.x) > 1.04;
  if (player.offRoad && player.speed > MAX_SPEED * 0.34) {
    player.speed -= MAX_SPEED * 1.15 * dt;
    game.shake = Math.max(game.shake, 0.18);
  }
  if (Math.abs(player.x) > 2.25) {
    player.x = Math.sign(player.x) * 2.25;
    if (player.speed > MAX_SPEED * 0.4) {
      player.speed *= 0.55;
      Sound.crash();
      game.shake = Math.max(game.shake, 0.45);
      say('BARRIER!', 1);
    }
  }

  const before = player.total;
  player.total += player.speed * dt;
  if (player.total < -600) player.total = -600;
  player.position = wrappedZ(player.total);
  game.skyShift += seg.curve * speedPct * dt * 55;

  checkItemBoxes(seg);
  checkOil(player, true);
  checkRivalBumps();
  checkLapAndFinish(before);
}

function spawnSmoke() {
  if (smoke.length > 90) return;
  smoke.push({
    x: VIEW_W / 2 + (rng() - 0.5) * 260 - player.steer * 90,
    y: VIEW_H - 52 - rng() * 26,
    r: 12 + rng() * 22,
    life: 1,
  });
}

function checkItemBoxes(seg) {
  if (player.item || player.speed < MAX_SPEED * 0.1) return;
  for (let ahead = 0; ahead <= 1; ahead++) {
    const s = SEGMENTS[(seg.index + ahead) % SEGMENTS.length];
    for (const box of s.boxes) {
      if (box.taken > 0) continue;
      if (Math.abs(player.x - box.offset) < 0.42) {
        box.taken = 14; // respawns after 14 seconds
        grantItem();
        return;
      }
    }
  }
}

function checkOil(kart, isPlayer) {
  if (kart.spinTime > 0) return;
  for (const slick of oilSlicks) {
    if (isPlayer && slick.owner === 'you' && game.raceTime < 1) continue;
    if (Math.abs(slick.total - kart.total) < 420 &&
        Math.abs(slick.x - kart.x) < 0.5 &&
        Math.abs(kart.speed) > MAX_SPEED * 0.25) {
      slick.life = 0;
      spinKart(kart, isPlayer);
      if (!isPlayer) say(kart.name + ' HIT YOUR OIL!', 1.8);
      return;
    }
  }
}

function checkRivalBumps() {
  if (player.bumpCooldown > 0) return;
  for (const r of rivals) {
    const gap = r.total - player.total;
    if (Math.abs(gap) < 620 && Math.abs(r.x - player.x) < 0.52) {
      player.bumpCooldown = 0.55;
      const side = player.x < r.x ? -1 : 1;
      player.x += side * 0.22;
      r.x -= side * 0.14;
      if (gap > 0 && player.speed > r.speed) {
        player.speed = r.speed * 0.92;
        say('BUMPED ' + r.name + '!', 1.1);
      } else {
        player.speed *= 0.88;
      }
      Sound.crash();
      game.shake = Math.max(game.shake, 0.35);
      return;
    }
  }
}

function checkLapAndFinish(before) {
  const startOffset = START_SEG * SEG_LEN - GRID_Z;
  const lapBefore = Math.floor((before - startOffset) / TRACK_LEN);
  const lapAfter = Math.floor((player.total - startOffset) / TRACK_LEN);
  if (lapAfter > lapBefore && player.total > startOffset) {
    const lapTime = game.raceTime - game.lapStart;
    game.lastLap = lapTime;
    if (!game.bestLap || lapTime < game.bestLap) game.bestLap = lapTime;
    game.lapStart = game.raceTime;
    game.lap = Math.min(TOTAL_LAPS, lapAfter + 1);
    if (player.total < FINISH_DIST) {
      say(game.lap === TOTAL_LAPS
        ? 'FINAL LAP!  ' + fmtTime(lapTime)
        : 'LAP ' + game.lap + '  ·  ' + fmtTime(lapTime), 2.6);
      Sound.lap();
    }
  }
  if (!player.finished && player.total >= FINISH_DIST) {
    player.finished = true;
    player.finishTime = game.raceTime;
    finishRace();
  }
}

function updateRival(r, dt) {
  r.boostTime = Math.max(0, r.boostTime - dt);
  if (r.spinTime > 0) {
    r.spinTime -= dt;
    r.speed = Math.max(0, r.speed - MAX_SPEED * 0.5 * dt);
    r.total += r.speed * dt;
    return;
  }
  const z = wrappedZ(r.total);
  const seg = segmentAt(z + PLAYER_Z);
  const ahead = segmentAt(z + PLAYER_Z + SEG_LEN * 14);
  // Skill sets the pace; sharp bends ahead force a lift.
  let target = MAX_SPEED * r.skill;
  const bend = Math.max(Math.abs(seg.curve), Math.abs(ahead.curve));
  if (bend > 2.6) target *= 0.8;
  else if (bend > 1.6) target *= 0.9;
  // Mild rubber-banding keeps the pack honest but beatable.
  const gap = r.total - player.total;
  if (gap > 14000) target *= 0.94;
  else if (gap < -14000) target *= 1.05;
  if (r.boostTime > 0) target = MAX_SPEED * 1.3;
  if (r.speed < target) r.speed = Math.min(target, r.speed + MAX_SPEED * 0.4 * dt);
  else r.speed = Math.max(target, r.speed - MAX_SPEED * 0.7 * dt);

  // Racing line: lean into the bend, wander a little, dodge neighbours.
  r.wobble += dt * 0.7;
  let wantX = clamp(-ahead.curve * 0.17, -0.62, 0.62) + Math.sin(r.wobble) * 0.22;
  for (const other of rivals) {
    if (other === r) continue;
    if (Math.abs(other.total - r.total) < 900 && Math.abs(other.x - r.x) < 0.55) {
      wantX += r.x < other.x ? -0.5 : 0.5;
    }
  }
  if (Math.abs(player.total - r.total) < 900 && Math.abs(player.x - r.x) < 0.55) {
    wantX += r.x < player.x ? -0.45 : 0.45;
  }
  r.x += clamp(wantX - r.x, -dt * 1.5, dt * 1.5);
  r.x = clamp(r.x, -0.92, 0.92);
  r.total += r.speed * dt;

  // Rivals use items too: boosts, oil behind them, sparks at you.
  r.itemTimer -= dt;
  if (r.itemTimer <= 0 && !r.finished) {
    r.itemTimer = 9 + rng() * 16;
    const roll = rng();
    if (roll < 0.45) {
      r.boostTime = 2;
    } else if (roll < 0.75) {
      oilSlicks.push({ total: r.total - 500, x: r.x, life: 26, owner: r.name });
      if (gap > 0 && gap < 9000) say(r.name + ' DROPPED OIL!', 1.5);
    } else if (gap > 1500 && gap < 20000 && player.shieldTime <= 0) {
      sparks.push({ total: r.total + 400, x: r.x, target: 'player', life: 4 });
      say(r.name + ' FIRED A SPARK!', 1.6);
      Sound.spark();
    }
  }
  checkOil(r, false);
  if (!r.finished && r.total >= FINISH_DIST) {
    r.finished = true;
    r.finishTime = game.raceTime;
    say(r.name + ' FINISHED!', 2);
  }
}

function updateHazards(dt) {
  for (const slick of oilSlicks) slick.life -= dt;
  oilSlicks = oilSlicks.filter((s) => s.life > 0);
  for (const seg of SEGMENTS) {
    for (const box of seg.boxes) {
      if (box.taken > 0) box.taken -= dt;
    }
  }
  for (const spark of sparks) {
    spark.life -= dt;
    spark.total += MAX_SPEED * 1.55 * dt;
    const targetTotal = spark.target === 'player' ? player.total : spark.target.total;
    const targetX = spark.target === 'player' ? player.x : spark.target.x;
    spark.x += clamp(targetX - spark.x, -dt * 2.4, dt * 2.4);
    if (spark.total >= targetTotal - 200) {
      spark.life = 0;
      if (spark.target === 'player') {
        spinKart(player, true);
      } else {
        spinKart(spark.target, false);
        say('SPARK HIT ' + spark.target.name + '!', 1.8);
      }
      Sound.crash();
    }
  }
  sparks = sparks.filter((s) => s.life > 0);
  for (const p of smoke) {
    p.life -= dt * 1.6;
    p.y -= dt * 46;
    p.r += dt * 34;
  }
  smoke = smoke.filter((p) => p.life > 0);
}

function finishRace() {
  const order = updatePosition();
  game.finishPlace = game.position;
  game.standings = order;
  game.state = 'finished';
  const win = game.finishPlace === 1;
  document.getElementById('resultTitle').textContent =
    win ? 'YOU WIN!' : 'FINISHED ' + ordinal(game.finishPlace);
  document.getElementById('resultSub').textContent =
    'Cinder Circuit · ' + fmtTime(player.finishTime) +
    ' · best lap ' + fmtTime(game.bestLap);
  const list = document.getElementById('standings');
  list.innerHTML = '';
  order.forEach((r, i) => {
    const li = document.createElement('li');
    if (r.me) li.className = 'me';
    const place = document.createElement('span');
    place.className = 'place';
    place.textContent = (i + 1) + '.';
    const swatch = document.createElement('span');
    swatch.className = 'swatch';
    swatch.style.background = r.look.body;
    const who = document.createElement('span');
    who.className = 'who';
    who.textContent = r.name;
    const when = document.createElement('span');
    when.className = 'when';
    when.textContent = r.finished ? fmtTime(r.finishTime)
      : '+' + Math.max(0, (FINISH_DIST - r.total) / MAX_SPEED).toFixed(1) + 's back';
    li.append(place, swatch, who, when);
    list.appendChild(li);
  });
  showOnly(resultScreen);
  Sound.finish(win);
  Sound.engine(0, false, false);
}

function ordinal(n) {
  return n + (['th', 'st', 'nd', 'rd'][((n % 100) > 10 && (n % 100) < 14) ? 0 : Math.min(n % 10, 4)] || 'th');
}

/* ---------- rendering the scene ---------- */
function project(p, cameraX, cameraY, cameraZ) {
  p.camera.x = (p.world.x || 0) - cameraX;
  p.camera.y = p.world.y - cameraY;
  p.camera.z = p.world.z - cameraZ;
  p.screen.scale = CAMERA_DEPTH / Math.max(1, p.camera.z);
  p.screen.x = Math.round(VIEW_W / 2 + p.screen.scale * p.camera.x * VIEW_W / 2);
  p.screen.y = Math.round(VIEW_H / 2 - p.screen.scale * p.camera.y * VIEW_H / 2);
  p.screen.w = Math.round(p.screen.scale * ROAD_HALF * VIEW_W / 2);
}

function render() {
  // The camera sits PLAYER_Z behind the player's kart, so a rival a
  // kart-length ahead renders a kart-length away, not on the lens.
  const camPos = player.position - PLAYER_Z;
  const baseSeg = segmentAt(camPos);
  const basePct = (((camPos % SEG_LEN) + SEG_LEN) % SEG_LEN) / SEG_LEN;
  const playerSeg = segmentAt(player.position);
  const playerPct = (player.position % SEG_LEN) / SEG_LEN;
  const playerY = lerp(playerSeg.p1.world.y, playerSeg.p2.world.y, playerPct);
  const shakeY = game.shake > 0 ? (rng() - 0.5) * game.shake * 22 : 0;

  ctx.save();
  if (shakeY) ctx.translate(0, shakeY);
  drawSky(ctx, game.skyShift, game.time);

  let maxY = VIEW_H;
  let x = 0;
  let dx = -(baseSeg.curve * basePct);
  const drawn = [];
  for (let n = 0; n < DRAW_DIST; n++) {
    const seg = SEGMENTS[(baseSeg.index + n) % SEGMENTS.length];
    seg.looped = seg.index < baseSeg.index;
    seg.fog = Math.pow(n / DRAW_DIST, 2.4);
    seg.clip = maxY;
    const camZ = camPos - (seg.looped ? TRACK_LEN : 0);
    project(seg.p1, player.x * ROAD_HALF - x, playerY + CAMERA_H, camZ);
    project(seg.p2, player.x * ROAD_HALF - x - dx, playerY + CAMERA_H, camZ);
    x += dx;
    dx += seg.curve;
    if (seg.p1.camera.z <= CAMERA_DEPTH ||
        seg.p2.screen.y >= seg.p1.screen.y ||
        seg.p2.screen.y >= maxY) {
      continue;
    }
    drawSegment(ctx, seg,
      seg.p1.screen.x, seg.p1.screen.y, seg.p1.screen.w,
      seg.p2.screen.x, seg.p2.screen.y, seg.p2.screen.w);
    drawn.push(seg);
    maxY = seg.p1.screen.y;
  }

  // Sprites, boxes, hazards and karts: far to near so near ones overlap.
  for (let i = drawn.length - 1; i >= 0; i--) {
    const seg = drawn[i];
    const scale = seg.p1.screen.scale;
    const clipH = seg.clip;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, VIEW_W, clipH);
    ctx.clip();
    for (const spr of seg.sprites) {
      if (spr.kind === 'gantry') {
        drawGantry(ctx, seg.p1.screen.x, seg.p1.screen.y, seg.p1.screen.w);
        continue;
      }
      const destW = SPRITE_WORLD_W[spr.kind] * spr.scale * scale * VIEW_W / 2;
      if (destW < 3) continue;
      const destX = seg.p1.screen.x + scale * spr.offset * ROAD_HALF * VIEW_W / 2;
      SPRITE_DRAW[spr.kind](ctx, destX, seg.p1.screen.y, destW, game.time);
    }
    for (const box of seg.boxes) {
      if (box.taken > 0) continue;
      const destW = 560 * scale * VIEW_W / 2;
      if (destW < 4) continue;
      const destX = seg.p1.screen.x + scale * box.offset * ROAD_HALF * VIEW_W / 2;
      drawItemBox(ctx, destX, seg.p1.screen.y, destW, game.time, seg.index + box.offset * 4);
    }
    for (const slick of oilSlicks) {
      if (segmentAt(wrappedZ(slick.total)).index !== seg.index) continue;
      const destW = 900 * scale * VIEW_W / 2;
      const destX = seg.p1.screen.x + scale * slick.x * ROAD_HALF * VIEW_W / 2;
      drawOilSlick(ctx, destX, seg.p1.screen.y, destW);
    }
    for (const spark of sparks) {
      if (segmentAt(wrappedZ(spark.total)).index !== seg.index) continue;
      const destW = 420 * scale * VIEW_W / 2;
      const destX = seg.p1.screen.x + scale * spark.x * ROAD_HALF * VIEW_W / 2;
      drawSpark(ctx, destX, seg.p1.screen.y - destW * 0.5, Math.max(10, destW));
    }
    for (const r of rivals) {
      if (r.total - player.total < -350) continue; // behind the camera kart
      const rz = wrappedZ(r.total);
      if (segmentAt(rz).index !== seg.index) continue;
      const pct = (rz % SEG_LEN) / SEG_LEN;
      const kartScale = lerp(seg.p1.screen.scale, seg.p2.screen.scale, pct);
      const destX = lerp(seg.p1.screen.x, seg.p2.screen.x, pct) +
        kartScale * r.x * ROAD_HALF * VIEW_W / 2;
      const destY = lerp(seg.p1.screen.y, seg.p2.screen.y, pct);
      const destW = 880 * kartScale * VIEW_W / 2;
      if (destW < 6) continue;
      drawKart(ctx, destX, destY, destW, r.look, {
        number: r.number,
        name: Math.abs(r.total - player.total) < 6500 && destW > 72 ? r.name : '',
        flame: r.boostTime > 0 ? game.time : 0,
        spin: r.spinTime > 0 ? game.time : 0,
      });
    }
    ctx.restore();
  }

  drawSmoke(ctx, smoke);
  // The player's own kart, big at the bottom centre.
  const bounce = Math.abs(player.speed) > 100
    ? Math.sin(game.time * 31) * clamp(Math.abs(player.speed) / MAX_SPEED, 0, 1) * 2.4 : 0;
  drawKart(ctx, VIEW_W / 2 - player.steer * 14, VIEW_H - 22 + bounce, 315, PLAYER_LOOK, {
    number: '1',
    steer: player.steer + (player.drifting ? player.steer * 0.7 : 0),
    flame: player.boostTime > 0 ? game.time : 0,
    shield: player.shieldTime > 0,
    spin: player.spinTime > 0 ? game.time : 0,
  });
  ctx.restore();

  if (game.state !== 'title') {
    drawHud(ctx, {
      lap: game.lap,
      position: game.position,
      raceTime: game.raceTime,
      bestLap: game.bestLap,
      speed: player.speed,
      boosting: player.boostTime > 0,
      item: player.item,
      driftCharge: player.driftCharge,
      shieldTime: player.shieldTime,
      message: game.message,
      messageT: game.messageT,
      countdownText: game.countdownText,
      muted: game.muted,
      progressDots: progressDots(),
    });
  }
}

function drawSpark(ctx2, x, y, w) {
  const glow = ctx2.createRadialGradient(x, y, 1, x, y, w);
  glow.addColorStop(0, 'rgba(255,240,160,0.95)');
  glow.addColorStop(1, 'rgba(255,200,60,0)');
  ctx2.fillStyle = glow;
  ctx2.beginPath(); ctx2.arc(x, y, w, 0, Math.PI * 2); ctx2.fill();
  ctx2.fillStyle = '#ffe14d';
  ctx2.font = '900 ' + w * 1.1 + 'px "Trebuchet MS", sans-serif';
  ctx2.textAlign = 'center';
  ctx2.fillText('ϟ', x, y + w * 0.38);
}

function progressDots() {
  const dots = [{ t: player.total / FINISH_DIST, color: PLAYER_LOOK.body, me: true }];
  for (const r of rivals) {
    dots.push({ t: r.total / FINISH_DIST, color: r.look.body, me: false });
  }
  return dots;
}

/* ---------- main loop ---------- */
let lastStamp = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - lastStamp) / 1000;
  lastStamp = now;
  dt = clamp(dt, 0, 0.05);
  if (game.state === 'paused') { render(); return; }
  if (SHOT) {
    // Staged screenshot scenes hold their pose; only the clock that
    // bobs item boxes and waves flags keeps ticking.
    game.time += dt;
    render();
    return;
  }
  game.time += dt;
  game.shake = Math.max(0, game.shake - dt * 1.8);
  if (game.messageT > 0) game.messageT -= dt;

  if (game.state === 'countdown') {
    const before = Math.ceil(game.countdown);
    game.countdown -= dt;
    const after = Math.ceil(game.countdown);
    if (after !== before && after >= 1) Sound.countBeep(false);
    if (game.countdown <= 0) {
      game.state = 'racing';
      game.countdownText = 'GO!';
      game.messageT = Math.max(game.messageT, 0);
      setTimeout(() => { if (game.countdownText === 'GO!') game.countdownText = ''; }, 850);
      say('GO! Cross the line first!', 1.6);
      Sound.countBeep(true);
    } else {
      game.countdownText = String(Math.ceil(game.countdown));
    }
    // Revving on the grid: rivals creep, player can hold gas.
    for (const r of rivals) r.speed = 0;
  } else if (game.state === 'racing') {
    game.raceTime += dt;
    updatePlayer(dt);
    for (const r of rivals) updateRival(r, dt);
    updateHazards(dt);
    if (game.state === 'racing') updatePosition();
  } else if (game.state === 'finished') {
    // Victory lap roll-out behind the results panel.
    player.speed = Math.max(0, player.speed - MAX_SPEED * 0.25 * dt);
    player.total += player.speed * dt;
    player.position = wrappedZ(player.total);
    for (const r of rivals) {
      r.speed = Math.max(0, r.speed - MAX_SPEED * 0.2 * dt);
      r.total += r.speed * dt;
    }
    updateHazards(dt);
  } else if (game.state === 'title') {
    // Attract mode: slow dolly along the start straight.
    player.position = GRID_Z + Math.sin(game.time * 0.12) * SEG_LEN * 2;
    game.skyShift = Math.sin(game.time * 0.05) * 30;
  }

  Sound.engine(Math.abs(player.speed) / MAX_SPEED,
    game.state === 'racing' || game.state === 'countdown',
    player.boostTime > 0);
  render();
}

/* ---------- staged screenshot scenes (?shot=...&seed=N) ----------
   Deterministic poses so the four entry screenshots show the grid,
   mid-race action, an item moment and the finish. */
function stageShot(kind) {
  resetRace();
  showOnly(null);
  const startOffset = START_SEG * SEG_LEN - GRID_Z;
  if (kind === 'grid') {
    game.state = 'countdown';
    game.countdown = 2.4;
    game.countdownText = '3';
    game.raceTime = 0;
    player.speed = 0;
    say('8 RACERS · 3 LAPS', 99);
  } else if (kind === 'race') {
    game.state = 'racing';
    // Lap 2, flat out through the harbour bend, pack around you,
    // item boxes dead ahead, turbo in the slot, drift charged.
    player.total = startOffset + TRACK_LEN + 168 * SEG_LEN;
    player.position = wrappedZ(player.total);
    player.x = -0.18;
    player.speed = MAX_SPEED * 1.18;
    player.boostTime = 1.6;
    player.item = 'turbo';
    player.driftCharge = 0.92;
    player.steer = 0.7;
    game.lap = 2;
    game.raceTime = 47.3;
    game.lapStart = 24.1;
    game.bestLap = 23.2;
    const gaps = [5200, 2600, 1150, -700, -1900, -3400, -5600];
    const lanes = [0.42, -0.5, 0.55, -0.62, 0.3, -0.25, 0.62];
    rivals.forEach((r, i) => {
      r.total = player.total + gaps[i];
      r.x = lanes[i];
      r.speed = MAX_SPEED * r.skill;
      r.boostTime = i === 2 ? 1.2 : 0;
    });
    say('DRIFT BOOST READY!', 99);
    for (let i = 0; i < 26; i++) spawnSmoke();
    for (const p of smoke) p.life = 0.55 + rng() * 0.45;
  } else if (kind === 'items') {
    game.state = 'racing';
    // Just grabbed a homing spark; box row and target rival ahead.
    player.total = startOffset + 238 * SEG_LEN;
    player.position = wrappedZ(player.total);
    player.x = 0.05;
    player.speed = MAX_SPEED * 0.96;
    player.item = 'spark';
    player.shieldTime = 6;
    game.lap = 1;
    game.raceTime = 18.6;
    game.lapStart = 0;
    const gaps = [6800, 3400, 1500, -1200, -2600, -4300, -6100];
    const lanes = [-0.45, 0.5, -0.15, 0.6, -0.55, 0.25, -0.3];
    rivals.forEach((r, i) => {
      r.total = player.total + gaps[i];
      r.x = lanes[i];
      r.speed = MAX_SPEED * r.skill;
    });
    oilSlicks.push({ total: player.total + 3600, x: 0.55, life: 20, owner: 'MIRA' });
    say('ITEM: HOMING SPARK — press E', 99);
  } else if (kind === 'finish') {
    game.state = 'racing';
    player.total = FINISH_DIST + 300;
    player.position = wrappedZ(player.total);
    player.x = 0.1;
    player.speed = MAX_SPEED * 0.7;
    game.lap = TOTAL_LAPS;
    game.raceTime = 71.4;
    game.lapStart = 48.2;
    game.bestLap = 22.8;
    const gaps = [-5200, -8600, -12200, -16400, -21000, -26400, -32800];
    const lanes = [0.5, -0.5, 0.2, -0.3, 0.62, -0.62, 0.05];
    rivals.forEach((r, i) => {
      r.total = player.total + gaps[i];
      r.x = lanes[i];
      r.speed = MAX_SPEED * r.skill;
    });
    player.finished = true;
    player.finishTime = game.raceTime;
    finishRace();
    say('', 0);
  }
  updatePosition();
  render();
  window.__shotReady = true;
}

/* ---------- boot ---------- */
resetRace();
if (SHOT) {
  stageShot(SHOT);
} else {
  game.state = 'title';
  showOnly(titleScreen);
  render();
}
window.__game = { game, player, rivals: () => rivals, track, startCountdown, useItem };
window.__gameReady = true;
requestAnimationFrame(frame);
