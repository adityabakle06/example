// ---------- 1. SETUP ----------
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

const FONT = "'Avenir Next', 'Helvetica Neue', Arial, sans-serif";


// ---------- 2. HIGH SCORE ----------
const HIGHSCORE_KEY = "starDefenderHighScore";
let highScore = 0;
let newHighScore = false;

function loadHighScore() {
  try {
    const saved = localStorage.getItem(HIGHSCORE_KEY);
    highScore = saved ? (parseInt(saved, 10) || 0) : 0;
  } catch (error) {
    highScore = 0;
  }
}

function saveHighScore() {
  try {
    localStorage.setItem(HIGHSCORE_KEY, String(highScore));
  } catch (error) {
    // Storage is blocked. The game still works, it just can't remember.
  }
}

loadHighScore();


// ---------- 3. KEYBOARD INPUT ----------
const keys = {};

window.addEventListener("keydown", function (event) {
  keys[event.code] = true;

  startAudio();

  if (!event.repeat) {
    handleKeyPress(event.code);
  }

  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(event.code)) {
    event.preventDefault();
  }
});

window.addEventListener("keyup", function (event) {
  keys[event.code] = false;
});

window.addEventListener("blur", function () {
  for (const code in keys) {
    keys[code] = false;
  }
  pauseGame();
});

document.addEventListener("visibilitychange", function () {
  if (document.hidden) {
    pauseGame();
  }
});

window.addEventListener("pointerdown", startAudio);


// ---------- 4. GAME STATE ----------
// "menu", "playing", "paused" or "gameover"
let gameState = "menu";

let score = 0;
let lives = 3;
let level = 1;
let gameTime = 0;
let shake = 0;
let levelBanner = 0;

let gameOverTime = 0;
const GAMEOVER_LOCK = 1.5;
let fadeIn = 0.5;

const DIFFICULTY_PER_LEVEL = 0.3;
const MAX_LIVES = 5;

function getDifficulty() {
  return 1 + (level - 1) * DIFFICULTY_PER_LEVEL;
}

function difficultyPercent() {
  return Math.round((getDifficulty() - 1) * 100);
}

function addScore(points) {
  score += points;
  if (score > highScore) {
    highScore = score;
    newHighScore = true;
  }
}

// (NEW) The result of the most recent finished game, as one tidy bundle of data.
// A leaderboard or database will need exactly this, so we collect it in ONE place.
let lastRun = null;

function finishRun() {
  lastRun = {
    score: score,
    level: level,
    seconds: Math.round(gameTime),
    date: new Date().toISOString()
  };

  if (newHighScore) saveHighScore();

  // FUTURE: this is the single place where we will send "lastRun" to a leaderboard.
}


// ---------- 5. SCREEN CHANGES ----------
function handleKeyPress(code) {
  if (code === "KeyM") {
    toggleMute();
    return;
  }

  if (gameState === "menu") {
    if (code === "Enter" || code === "Space") startGame();

  } else if (gameState === "playing") {
    if (code === "KeyP" || code === "Escape") pauseGame();

  } else if (gameState === "paused") {
    if (code === "KeyP" || code === "Escape" || code === "Enter") resumeGame();
    else if (code === "KeyQ") goToMenu();

  } else if (gameState === "gameover" && gameOverTime > GAMEOVER_LOCK) {
    if (code === "Enter" || code === "KeyR") startGame();
    else if (code === "KeyQ" || code === "Escape") goToMenu();
  }
}

function pauseGame() {
  if (gameState !== "playing") return;
  gameState = "paused";
  setMusicLevel(0.2);
}

function resumeGame() {
  if (gameState !== "paused") return;
  gameState = "playing";
  setMusicLevel(1);
}


// ---------- 6. THE PLAYER'S SHIP ----------
const player = {
  x: canvas.width / 2,
  y: canvas.height - 80,
  vx: 0,
  vy: 0,
  speed: 320,
  width: 60,
  height: 60,
  radius: 16,
  invincible: 0,
  shootTimer: 0,
  fireDelay: 0.18,
  shield: false,
  rapidTimer: 0
};


// ---------- 7. BULLETS ----------
const bullets = [];
const BULLET_SPEED = 700;
const BULLET_DAMAGE = 10;       // (NEW) how much health one bullet removes from a rock

function shoot() {
  bullets.push({ x: player.x - 15, y: player.y - 8, width: 4, height: 16 });
  bullets.push({ x: player.x + 15, y: player.y - 8, width: 4, height: 16 });
  playSound("shoot");
}


// ---------- 8. ASTEROIDS ----------
const asteroids = [];
let spawnTimer = 1;

const ROCK_COLORS = { 1: "#7f8799", 2: "#8d7456", 3: "#8e5b4b" };

// (NEW) Turns a health number into a toughness tier:
// 1 = weak (grey), 2 = medium (brown), 3 = tough (rusty red)
function rockTier(hp) {
  if (hp >= 70) return 3;
  if (hp >= 40) return 2;
  return 1;
}

function spawnAsteroid() {
  // (CHANGED) 1) Pick the health FIRST: a random two-digit number from 10 to 99.
  // Raising a random number to a power makes small, weak rocks more common
  // than giant ones, so giant rocks stay special.
  const hp = 10 + Math.floor(Math.pow(Math.random(), 1.4) * 90);

  // (CHANGED) 2) The size comes FROM the health: 10 hp = radius 16, 99 hp = radius 44.
  // That guarantees bigger rock = bigger number.
  const radius = 16 + ((hp - 10) / 89) * 28;

  // Lumpy outline
  const points = [];
  const corners = 11;
  for (let i = 0; i < corners; i++) {
    const angle = (i / corners) * Math.PI * 2;
    const dist = radius * (0.8 + Math.random() * 0.28);
    points.push({ x: Math.cos(angle) * dist, y: Math.sin(angle) * dist });
  }

  // Craters
  const craters = [];
  const craterCount = 3 + Math.floor(Math.random() * 2);
  for (let i = 0; i < craterCount; i++) {
    const angle = Math.random() * Math.PI * 2;
    const dist = Math.random() * radius * 0.55;
    craters.push({
      x: Math.cos(angle) * dist,
      y: Math.sin(angle) * dist,
      r: radius * (0.12 + Math.random() * 0.14)
    });
  }

  // (NEW) 3) The curvy path. The rock falls straight down, while its sideways
  // position swings back and forth like a wave:
  //     x = baseX + amplitude * sin(phase + age * frequency)
  const amplitude = 50 + Math.random() * 100;     // how far it swings: 50 to 150 pixels
  const frequency = 0.9 + Math.random() * 0.9;    // how fast it swings
  const phase = Math.random() * Math.PI * 2;      // random start, so some go left first, some right
  const margin = radius + amplitude;              // keeps the whole swing inside the screen
  const baseX = margin + Math.random() * (canvas.width - margin * 2);

  const speedBoost = Math.min(getDifficulty(), 3);

  asteroids.push({
    x: baseX + Math.sin(phase) * amplitude,       // (CHANGED) starting spot on the wave
    y: -radius - 10,
    baseX: baseX,                                 // (NEW) the center line of the wave
    amplitude: amplitude,                         // (NEW)
    frequency: frequency,                         // (NEW)
    phase: phase,                                 // (NEW)
    age: 0,                                       // (NEW) seconds since it appeared
    vy: (70 + Math.random() * 90) * speedBoost,   // falling speed
    radius: radius,
    hp: hp,
    maxHp: hp,
    color: ROCK_COLORS[rockTier(hp)],
    craters: craters,
    rotation: Math.random() * Math.PI * 2,
    spin: (Math.random() - 0.5) * 2,
    flash: 0,
    points: points
  });
}


// ---------- 9. POWER-UPS ----------
const powerups = [];

const POWERUP_INFO = {
  shield: { color: "#00e5ff", letter: "S", label: "SHIELD!" },
  rapid:  { color: "#ffee58", letter: "R", label: "RAPID FIRE!" },
  life:   { color: "#ff4d6d", letter: "+", label: "EXTRA LIFE!" }
};

function maybeDropPowerup(x, y, toughness) {
  // Tougher rocks drop more often: 12%, 16% or 20%
  const chance = 0.08 + toughness * 0.04;
  if (Math.random() > chance) return;

  const roll = Math.random();
  let type = "shield";
  if (roll > 0.85) type = "life";
  else if (roll > 0.45) type = "rapid";

  if (type === "life" && lives >= MAX_LIVES) type = "shield";

  powerups.push({ x: x, y: y, vy: 90, type: type, age: 0 });
  playPowerSound("drop");
}

function collectPowerup(p) {
  const info = POWERUP_INFO[p.type];

  if (p.type === "shield") {
    player.shield = true;
  } else if (p.type === "rapid") {
    player.rapidTimer = 8;
  } else if (p.type === "life") {
    lives = Math.min(MAX_LIVES, lives + 1);
  }

  addPopup(p.x, p.y - 25, info.label, info.color, 22);
  spawnParticles(p.x, p.y, 20, info.color, 200);
  playPowerSound("powerup");
}

function updatePowerups(dt) {
  for (let i = powerups.length - 1; i >= 0; i--) {
    const p = powerups[i];

    p.y += p.vy * dt;
    p.age += dt;

    if (p.y > canvas.height + 30) {
      powerups.splice(i, 1);
      continue;
    }

    const distance = Math.hypot(p.x - player.x, p.y - player.y);
    if (distance < 16 + player.radius + 10) {
      collectPowerup(p);
      powerups.splice(i, 1);
    }
  }
}


// ---------- 10. FLOATING TEXT POPUPS ----------
const popups = [];

function addPopup(x, y, text, color, size) {
  popups.push({
    x: Math.max(70, Math.min(canvas.width - 70, x)),
    y: y,
    text: text,
    color: color,
    size: size,
    life: 0.9,
    maxLife: 0.9
  });
}

function updatePopups(dt) {
  for (let i = popups.length - 1; i >= 0; i--) {
    const p = popups[i];

    p.y -= 45 * dt;
    p.life -= dt;

    if (p.life <= 0) {
      popups.splice(i, 1);
    }
  }
}


// ---------- 11. PARTICLES ----------
const particles = [];

function spawnParticles(x, y, count, color, power) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = Math.random() * power;
    const life = 0.3 + Math.random() * 0.5;

    particles.push({
      x: x,
      y: y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: life,
      maxLife: life,
      color: color,
      size: 1.5 + Math.random() * 2.5
    });
  }
}


// ---------- 12. THE STARS AND THE NEBULA ----------
const stars = [];

for (let i = 0; i < 100; i++) {
  const speed = Math.random() * 100 + 30;

  stars.push({
    x: Math.random() * canvas.width,
    y: Math.random() * canvas.height,
    speed: speed,
    size: 0.5 + speed / 60,
    brightness: 0.2 + speed / 160
  });
}

const nebulaCanvas = document.createElement("canvas");
nebulaCanvas.width = canvas.width;
nebulaCanvas.height = canvas.height;
let nebulaOffset = 0;

function buildNebula() {
  const n = nebulaCanvas.getContext("2d");
  const W = nebulaCanvas.width;
  const H = nebulaCanvas.height;

  const clouds = [
    { x: 150, y: 120, r: 260, color: "106, 44, 255", a: 0.30 },
    { x: 660, y: 260, r: 300, color: "255, 58, 140", a: 0.20 },
    { x: 300, y: 470, r: 280, color: "47, 107, 255", a: 0.26 },
    { x: 700, y: 540, r: 220, color: "0, 229, 255", a: 0.14 }
  ];

  for (const c of clouds) {
    for (const shift of [-H, 0, H]) {
      const g = n.createRadialGradient(c.x, c.y + shift, 0, c.x, c.y + shift, c.r);
      g.addColorStop(0, "rgba(" + c.color + "," + c.a + ")");
      g.addColorStop(1, "rgba(" + c.color + ",0)");
      n.fillStyle = g;
      n.fillRect(0, 0, W, H);
    }
  }
}

buildNebula();

function drawNebula() {
  const y = nebulaOffset % canvas.height;
  ctx.drawImage(nebulaCanvas, 0, y);
  ctx.drawImage(nebulaCanvas, 0, y - canvas.height);
}


// ---------- 13. STARTING AND RESETTING ----------
function startGame() {
  score = 0;
  lives = 3;
  level = 1;
  gameTime = 0;
  shake = 0;
  levelBanner = 0;
  spawnTimer = 1;
  newHighScore = false;
  gameOverTime = 0;

  player.x = canvas.width / 2;
  player.y = canvas.height - 80;
  player.vx = 0;
  player.vy = 0;
  player.shootTimer = 0;
  player.invincible = 0;
  player.shield = false;
  player.rapidTimer = 0;

  bullets.length = 0;
  asteroids.length = 0;
  particles.length = 0;
  powerups.length = 0;
  popups.length = 0;

  setMusicTempo(1);
  setMusicLevel(1);
  playSound("start");

  fadeIn = 0.5;
  gameState = "playing";
}

function goToMenu() {
  level = 1;
  spawnTimer = 1;
  shake = 0;
  levelBanner = 0;
  player.shield = false;
  player.rapidTimer = 0;

  bullets.length = 0;
  asteroids.length = 0;
  particles.length = 0;
  powerups.length = 0;
  popups.length = 0;

  setMusicTempo(1);
  setMusicLevel(1);

  fadeIn = 0.5;
  gameState = "menu";
}


// ---------- 14. UPDATE ----------
function updatePlayer(dt) {
  let dirX = 0;
  let dirY = 0;

  if (keys["ArrowLeft"]  || keys["KeyA"]) dirX -= 1;
  if (keys["ArrowRight"] || keys["KeyD"]) dirX += 1;
  if (keys["ArrowUp"]    || keys["KeyW"]) dirY -= 1;
  if (keys["ArrowDown"]  || keys["KeyS"]) dirY += 1;

  if (dirX !== 0 && dirY !== 0) {
    dirX *= 0.7071;
    dirY *= 0.7071;
  }

  const targetVx = dirX * player.speed;
  const targetVy = dirY * player.speed;
  const smoothing = Math.min(1, 12 * dt);

  player.vx += (targetVx - player.vx) * smoothing;
  player.vy += (targetVy - player.vy) * smoothing;

  player.x += player.vx * dt;
  player.y += player.vy * dt;

  const halfW = player.width / 2;
  const halfH = player.height / 2;
  player.x = Math.max(halfW, Math.min(canvas.width - halfW, player.x));
  player.y = Math.max(halfH, Math.min(canvas.height - halfH, player.y));

  player.invincible = Math.max(0, player.invincible - dt);
  player.rapidTimer = Math.max(0, player.rapidTimer - dt);
}

function updateShooting(dt) {
  player.shootTimer -= dt;

  const delay = player.rapidTimer > 0 ? 0.1 : player.fireDelay;

  if (keys["Space"] && player.shootTimer <= 0) {
    shoot();
    player.shootTimer = delay;
  }
}

function updateBullets(dt) {
  for (let i = bullets.length - 1; i >= 0; i--) {
    bullets[i].y -= BULLET_SPEED * dt;

    if (bullets[i].y < -20) {
      bullets.splice(i, 1);
    }
  }
}

function updateAsteroids(dt) {
  spawnTimer -= dt;
  if (spawnTimer <= 0) {
    spawnAsteroid();
    spawnTimer = gameState === "menu" ? 1.6 : Math.max(0.2, 0.9 / getDifficulty());
  }

  for (let i = asteroids.length - 1; i >= 0; i--) {
    const a = asteroids[i];

    // (CHANGED) Falling down is steady, but the sideways position is a wave.
    // The old straight-line movement and the wall-bounce code are gone.
    a.age += dt;
    a.y += a.vy * dt;
    a.x = a.baseX + Math.sin(a.phase + a.age * a.frequency) * a.amplitude;

    a.rotation += a.spin * dt;
    a.flash -= dt;

    if (a.y > canvas.height + a.radius + 20) {
      asteroids.splice(i, 1);
    }
  }
}

function checkBulletHits() {
  for (let i = asteroids.length - 1; i >= 0; i--) {
    const a = asteroids[i];

    for (let j = bullets.length - 1; j >= 0; j--) {
      const b = bullets[j];
      const distance = Math.hypot(b.x - a.x, b.y - a.y);

      if (distance < a.radius + 4) {
        bullets.splice(j, 1);
        a.hp -= BULLET_DAMAGE;                  // (CHANGED) was: a.hp -= 1
        a.flash = 0.08;
        spawnParticles(b.x, b.y, 4, "#ffee58", 120);

        if (a.hp <= 0) {
          const points = a.maxHp;               // (CHANGED) score = the rock's starting health
          spawnParticles(a.x, a.y, 25 + a.radius, "#ff9a3c", 260);
          spawnParticles(a.x, a.y, 15, "#b8b0a8", 160);
          addScore(points);
          addPopup(a.x, a.y, "+" + points, "#ffee58", Math.round(14 + points * 0.14));
          maybeDropPowerup(a.x, a.y, rockTier(a.maxHp));    // (CHANGED)
          playSound("explode");
          asteroids.splice(i, 1);
          break;
        } else {
          playSound("hit");
        }
      }
    }
  }
}

function checkPlayerHits() {
  if (player.invincible > 0) return;

  const hitRadius = player.shield ? 38 : player.radius;

  for (let i = asteroids.length - 1; i >= 0; i--) {
    const a = asteroids[i];
    const distance = Math.hypot(a.x - player.x, a.y - player.y);

    if (distance < a.radius * 0.85 + hitRadius) {
      spawnParticles(a.x, a.y, 30, "#ff9a3c", 260);
      asteroids.splice(i, 1);

      if (player.shield) {
        player.shield = false;
        player.invincible = 0.6;
        shake = 0.2;
        spawnParticles(player.x, player.y, 30, "#00e5ff", 280);
        addPopup(player.x, player.y - 45, "SHIELD DOWN", "#00e5ff", 18);
        playPowerSound("shieldbreak");
        return;
      }

      lives -= 1;
      shake = 0.4;

      if (lives <= 0) {
        gameState = "gameover";
        gameOverTime = 0;
        finishRun();                            // (CHANGED) saves the record AND builds the result
        shake = 0.8;
        spawnParticles(player.x, player.y, 90, "#ff3a8c", 420);
        spawnParticles(player.x, player.y, 50, "#7fe9ff", 300);
        playSound("gameover");
        setMusicLevel(0.15);
      } else {
        player.invincible = 2;
        spawnParticles(player.x, player.y, 25, "#7fe9ff", 200);
        playSound("crash");
      }
      return;
    }
  }
}

function updateLevel(dt) {
  gameTime += dt;

  const newLevel = 1 + Math.floor(gameTime / 15);
  if (newLevel > level) {
    level = newLevel;
    levelBanner = 2;
    playSound("levelup");
    setMusicTempo(level);
  }
  levelBanner = Math.max(0, levelBanner - dt);
}

function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];

    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 1 - 2 * dt;
    p.vy *= 1 - 2 * dt;
    p.life -= dt;

    if (p.life <= 0) {
      particles.splice(i, 1);
    }
  }
}

function update(dt) {
  if (gameState === "paused") return;

  nebulaOffset += 14 * dt;

  for (const star of stars) {
    star.y += star.speed * dt;

    if (star.y > canvas.height) {
      star.y = 0;
      star.x = Math.random() * canvas.width;
    }
  }

  if (gameState === "playing") {
    updateLevel(dt);
    updatePlayer(dt);
    updateShooting(dt);
    updateBullets(dt);
    updateAsteroids(dt);
    checkBulletHits();
    checkPlayerHits();
    updatePowerups(dt);

  } else if (gameState === "menu") {
    updateAsteroids(dt);

  } else if (gameState === "gameover") {
    gameOverTime += dt;
  }

  updateParticles(dt);
  updatePopups(dt);
  shake = Math.max(0, shake - dt);
  fadeIn = Math.max(0, fadeIn - dt);
}


// ---------- 15. DRAW ----------

// The fighter ship. The nose points UP (negative y).
function drawShip(scale, showFlame) {
  ctx.save();
  ctx.scale(scale, scale);

  if (showFlame) {
    const len = 18 + Math.random() * 14;

    for (const ex of [-5, 5]) {
      ctx.shadowColor = "#2f9bff";
      ctx.shadowBlur = 18;
      ctx.fillStyle = "#2f9bff";
      ctx.beginPath();
      ctx.moveTo(ex - 3.5, 27);
      ctx.quadraticCurveTo(ex - 3, 27 + len * 0.6, ex, 27 + len);
      ctx.quadraticCurveTo(ex + 3, 27 + len * 0.6, ex + 3.5, 27);
      ctx.closePath();
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.fillStyle = "#e8fbff";
      ctx.beginPath();
      ctx.moveTo(ex - 1.8, 27);
      ctx.quadraticCurveTo(ex - 1.5, 27 + len * 0.35, ex, 27 + len * 0.55);
      ctx.quadraticCurveTo(ex + 1.5, 27 + len * 0.35, ex + 1.8, 27);
      ctx.closePath();
      ctx.fill();
    }
  }

  ctx.shadowColor = "rgba(120, 140, 255, 0.65)";
  ctx.shadowBlur = 14;

  ctx.fillStyle = "#3a2a6b";
  ctx.beginPath();
  ctx.moveTo(-8, -14);
  ctx.lineTo(-30, 20);
  ctx.lineTo(-30, 28);
  ctx.lineTo(-9, 24);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(8, -14);
  ctx.lineTo(30, 20);
  ctx.lineTo(30, 28);
  ctx.lineTo(9, 24);
  ctx.closePath();
  ctx.fill();

  ctx.shadowColor = "#ff3a8c";
  ctx.shadowBlur = 10;
  ctx.strokeStyle = "#ff3a8c";
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-8, -14);
  ctx.lineTo(-30, 20);
  ctx.moveTo(8, -14);
  ctx.lineTo(30, 20);
  ctx.stroke();

  ctx.shadowBlur = 0;
  ctx.fillStyle = "#c3cbe8";
  ctx.fillRect(-17, -6, 4, 14);
  ctx.fillRect(13, -6, 4, 14);

  ctx.shadowColor = "rgba(120, 140, 255, 0.65)";
  ctx.shadowBlur = 14;
  const hull = ctx.createLinearGradient(-9, 0, 9, 0);
  hull.addColorStop(0, "#252d52");
  hull.addColorStop(0.5, "#8294d6");
  hull.addColorStop(1, "#252d52");
  ctx.fillStyle = hull;
  ctx.beginPath();
  ctx.moveTo(0, -34);
  ctx.bezierCurveTo(6, -26, 9, -12, 9, 4);
  ctx.lineTo(9, 24);
  ctx.lineTo(-9, 24);
  ctx.lineTo(-9, 4);
  ctx.bezierCurveTo(-9, -12, -6, -26, 0, -34);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.fillStyle = "#ff3a8c";
  ctx.fillRect(-1, 4, 2, 18);

  ctx.fillStyle = "#151a30";
  ctx.fillRect(-8, 24, 6, 5);
  ctx.fillRect(2, 24, 6, 5);

  const glass = ctx.createLinearGradient(0, -18, 0, 2);
  glass.addColorStop(0, "#b9f6ff");
  glass.addColorStop(1, "#0a5d8f");
  ctx.fillStyle = glass;
  ctx.strokeStyle = "#00e5ff";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(0, -8, 4.5, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "rgba(255, 255, 255, 0.6)";
  ctx.beginPath();
  ctx.ellipse(-1.5, -12, 1.2, 3.5, 0, 0, Math.PI * 2);
  ctx.fill();

  if (Math.floor(performance.now() / 350) % 2 === 0) {
    ctx.shadowBlur = 10;

    ctx.shadowColor = "#ff3b3b";
    ctx.fillStyle = "#ff3b3b";
    ctx.beginPath();
    ctx.arc(-30, 24, 2.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowColor = "#3bff7a";
    ctx.fillStyle = "#3bff7a";
    ctx.beginPath();
    ctx.arc(30, 24, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawPlayer() {
  if (gameState !== "playing" && gameState !== "paused") return;

  if (player.invincible > 0 && Math.floor(player.invincible * 12) % 2 === 1) {
    return;
  }

  ctx.save();
  ctx.translate(player.x, player.y);
  ctx.rotate(player.vx / player.speed * 0.25);
  drawShip(1, true);
  ctx.restore();

  if (player.shield) {
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 150);

    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.fillStyle = "rgba(0, 229, 255, 0.10)";
    ctx.strokeStyle = "rgba(0, 229, 255, " + (0.55 + 0.35 * pulse) + ")";
    ctx.lineWidth = 3;
    ctx.shadowColor = "#00e5ff";
    ctx.shadowBlur = 18;
    ctx.beginPath();
    ctx.arc(0, 0, 40, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

function drawBullets() {
  ctx.save();
  ctx.fillStyle = "#ffee58";
  ctx.shadowColor = "#ffd600";
  ctx.shadowBlur = 12;

  for (const b of bullets) {
    ctx.fillRect(b.x - b.width / 2, b.y - b.height / 2, b.width, b.height);
  }

  ctx.restore();
}

function traceRock(a) {
  ctx.beginPath();
  ctx.moveTo(a.points[0].x, a.points[0].y);
  for (let i = 1; i < a.points.length; i++) {
    ctx.lineTo(a.points[i].x, a.points[i].y);
  }
  ctx.closePath();
}

function drawAsteroids() {
  for (const a of asteroids) {
    ctx.save();
    ctx.translate(a.x, a.y);
    ctx.rotate(a.rotation);

    traceRock(a);

    if (a.flash > 0) {
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.restore();
      continue;
    }

    ctx.fillStyle = a.color;
    ctx.fill();

    ctx.save();
    ctx.clip();

    for (const c of a.craters) {
      ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
    }

    ctx.rotate(-a.rotation);
    const light = ctx.createRadialGradient(
      -a.radius * 0.4, -a.radius * 0.4, a.radius * 0.1,
      0, 0, a.radius * 1.2
    );
    light.addColorStop(0, "rgba(255, 255, 255, 0.35)");
    light.addColorStop(0.45, "rgba(255, 255, 255, 0)");
    light.addColorStop(1, "rgba(0, 0, 0, 0.6)");
    ctx.fillStyle = light;
    ctx.fillRect(-a.radius * 1.5, -a.radius * 1.5, a.radius * 3, a.radius * 3);

    ctx.restore();

    traceRock(a);
    ctx.strokeStyle = "rgba(15, 10, 25, 0.9)";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.restore();
  }
}

// (NEW) The health number on every rock. It is drawn separately, with no rotation,
// so the digits always stay upright and easy to read while the rock spins.
function drawAsteroidNumbers() {
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";

  for (const a of asteroids) {
    const size = Math.max(13, a.radius * 0.6);          // bigger rock = bigger digits
    const text = String(Math.max(0, Math.ceil(a.hp)));

    ctx.font = "bold " + size + "px " + FONT;
    ctx.lineWidth = 4;
    ctx.strokeStyle = "rgba(10, 8, 20, 0.9)";            // dark outline for readability
    ctx.fillStyle = a.flash > 0 ? "#ff4d6d" : "#ffffff";

    ctx.strokeText(text, a.x, a.y + 1);                  // outline first
    ctx.fillText(text, a.x, a.y + 1);                    // white digits on top
  }

  ctx.restore();
}

function drawPowerups() {
  for (const p of powerups) {
    const info = POWERUP_INFO[p.type];
    const pulse = 1 + Math.sin(p.age * 6) * 0.1;

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(pulse, pulse);

    ctx.shadowColor = info.color;
    ctx.shadowBlur = 22;
    ctx.fillStyle = "rgba(10, 10, 40, 0.85)";
    ctx.strokeStyle = info.color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.fillStyle = info.color;
    ctx.font = "bold 18px " + FONT;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(info.letter, 0, 1);

    ctx.restore();
  }
}

function drawPopups() {
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  for (const p of popups) {
    ctx.globalAlpha = Math.min(1, (p.life / p.maxLife) * 2);
    ctx.font = "bold " + p.size + "px " + FONT;
    ctx.fillStyle = p.color;
    ctx.shadowColor = p.color;
    ctx.shadowBlur = 10;
    ctx.fillText(p.text, p.x, p.y);
  }

  ctx.restore();
}

function drawParticles() {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";

  for (const p of particles) {
    ctx.globalAlpha = p.life / p.maxLife;
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }

  ctx.restore();
}

function drawHUD() {
  ctx.save();
  ctx.font = "bold 22px " + FONT;
  ctx.textBaseline = "top";
  ctx.fillStyle = "white";
  ctx.shadowColor = "#00e5ff";
  ctx.shadowBlur = 10;

  ctx.textAlign = "left";
  ctx.fillText("SCORE  " + score, 20, 18);

  ctx.font = "13px " + FONT;
  ctx.fillStyle = "#ffd54f";
  ctx.shadowColor = "#ffb300";
  ctx.fillText("BEST  " + highScore, 20, 48);

  ctx.font = "bold 22px " + FONT;
  ctx.fillStyle = "white";
  ctx.shadowColor = "#00e5ff";
  ctx.textAlign = "center";
  ctx.fillText("LEVEL  " + level, canvas.width / 2, 18);

  ctx.font = "13px " + FONT;
  ctx.fillStyle = "#ff8fb8";
  ctx.shadowColor = "#ff3a8c";
  const pct = difficultyPercent();
  ctx.fillText(pct === 0 ? "DIFFICULTY  NORMAL" : "DIFFICULTY  +" + pct + "%",
               canvas.width / 2, 48);

  for (let i = 0; i < lives; i++) {
    ctx.save();
    ctx.translate(canvas.width - 32 - i * 38, 36);
    drawShip(0.5, false);
    ctx.restore();
  }

  if (levelBanner > 0) {
    ctx.globalAlpha = Math.min(1, levelBanner);
    ctx.textBaseline = "middle";

    ctx.font = "bold 48px " + FONT;
    ctx.fillStyle = "#ffee58";
    ctx.shadowColor = "#ffd600";
    ctx.shadowBlur = 25;
    ctx.fillText("LEVEL " + level, canvas.width / 2, 150);

    ctx.font = "bold 20px " + FONT;
    ctx.fillStyle = "#ff8fb8";
    ctx.shadowColor = "#ff3a8c";
    ctx.shadowBlur = 15;
    ctx.fillText("DIFFICULTY +" + pct + "%", canvas.width / 2, 195);
  }

  ctx.restore();
}

function drawBottomLabels() {
  ctx.save();
  ctx.font = "13px " + FONT;
  ctx.textBaseline = "bottom";
  ctx.fillStyle = "rgba(255, 255, 255, 0.6)";

  ctx.textAlign = "left";
  ctx.fillText(soundLabel(), 20, canvas.height - 14);

  if (gameState === "playing") {
    ctx.textAlign = "right";
    ctx.fillText("[P]  PAUSE", canvas.width - 20, canvas.height - 14);
  }

  if (gameState === "playing" || gameState === "paused") {
    ctx.textAlign = "center";
    ctx.font = "bold 14px " + FONT;

    if (player.rapidTimer > 0) {
      ctx.fillStyle = "#ffee58";
      ctx.fillText("RAPID FIRE  " + player.rapidTimer.toFixed(1) + "s",
                   canvas.width / 2, canvas.height - 14);
    }
    if (player.shield) {
      ctx.fillStyle = "#00e5ff";
      ctx.fillText("SHIELD ACTIVE",
                   canvas.width / 2, canvas.height - (player.rapidTimer > 0 ? 36 : 14));
    }
  }

  ctx.restore();
}

function roundedRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y,     x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x,     y + h, r);
  ctx.arcTo(x,     y + h, x,     y,     r);
  ctx.arcTo(x,     y,     x + w, y,     r);
  ctx.closePath();
}

function drawMenu() {
  const cx = canvas.width / 2;
  const t = performance.now() / 1000;

  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const grad = ctx.createLinearGradient(cx - 290, 0, cx + 290, 0);
  grad.addColorStop(0, "#00e5ff");
  grad.addColorStop(1, "#ff3a8c");
  ctx.font = "bold 68px " + FONT;
  ctx.fillStyle = grad;
  ctx.shadowColor = "rgba(120, 140, 255, 0.9)";
  ctx.shadowBlur = 30;
  ctx.fillText("STAR DEFENDER", cx, 110 + Math.sin(t * 1.5) * 4);

  ctx.font = "18px " + FONT;
  ctx.fillStyle = "#c9d1ff";
  ctx.shadowColor = "#00e5ff";
  ctx.shadowBlur = 10;
  ctx.fillText("SURVIVE THE ASTEROID STORM", cx, 165);

  if (highScore > 0) {
    ctx.font = "bold 22px " + FONT;
    ctx.fillStyle = "#ffd54f";
    ctx.shadowColor = "#ffb300";
    ctx.fillText("HIGH SCORE  " + highScore, cx, 215);
  }

  ctx.save();
  ctx.translate(cx, 320 + Math.sin(t * 2) * 8);
  ctx.rotate(Math.sin(t * 1.2) * 0.08);
  drawShip(1.3, true);
  ctx.restore();

  ctx.font = "17px " + FONT;
  ctx.fillStyle = "rgba(255, 255, 255, 0.8)";
  ctx.shadowBlur = 0;
  ctx.fillText("MOVE:  Arrow keys or W A S D", cx, 445);
  ctx.fillText("SHOOT:  Hold SPACE", cx, 472);
  ctx.fillText("PAUSE:  P or ESC          SOUND:  M", cx, 499);

  ctx.globalAlpha = 0.65 + 0.35 * Math.sin(t * 4);
  ctx.font = "bold 28px " + FONT;
  ctx.fillStyle = "#ffffff";
  ctx.shadowColor = "#00e5ff";
  ctx.shadowBlur = 18;
  ctx.fillText("PRESS ENTER TO START", cx, 552);

  ctx.restore();
}

function drawPaused() {
  const cx = canvas.width / 2;

  ctx.save();
  ctx.fillStyle = "rgba(5, 5, 15, 0.7)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  ctx.font = "bold 60px " + FONT;
  ctx.fillStyle = "#ffffff";
  ctx.shadowColor = "#00e5ff";
  ctx.shadowBlur = 25;
  ctx.fillText("PAUSED", cx, 240);

  ctx.font = "22px " + FONT;
  ctx.shadowBlur = 10;
  ctx.fillText("Press P or ESC to resume", cx, 320);

  ctx.fillStyle = "#ff8fb8";
  ctx.shadowColor = "#ff3a8c";
  ctx.fillText("Press Q to quit to the menu", cx, 360);

  ctx.restore();
}

function drawGameOver() {
  const cx = canvas.width / 2;
  const t = performance.now() / 1000;

  const appear = Math.min(1, Math.max(0, (gameOverTime - 0.5) / 0.5));
  const countT = Math.min(1, Math.max(0, (gameOverTime - 0.6) / 1.0));
  const eased = 1 - Math.pow(1 - countT, 3);
  const shownScore = Math.round(score * eased);
  const canRestart = gameOverTime > GAMEOVER_LOCK;

  ctx.save();

  ctx.fillStyle = "rgba(5, 5, 15, " + (0.7 * appear) + ")";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.globalAlpha = appear;
  ctx.translate(0, (1 - appear) * 30);

  roundedRect(cx - 230, 110, 460, 395, 24);
  ctx.fillStyle = "rgba(15, 15, 45, 0.85)";
  ctx.fill();
  ctx.strokeStyle = "#ff3a8c";
  ctx.lineWidth = 2;
  ctx.shadowColor = "#ff3a8c";
  ctx.shadowBlur = 20;
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  ctx.font = "bold 56px " + FONT;
  ctx.fillStyle = "#ff4d6d";
  ctx.shadowColor = "#ff3a8c";
  ctx.shadowBlur = 25;
  ctx.fillText("GAME OVER", cx, 170);

  ctx.font = "16px " + FONT;
  ctx.fillStyle = "#9fb0ff";
  ctx.shadowBlur = 0;
  ctx.fillText("SCORE", cx, 232);

  ctx.font = "bold 58px " + FONT;
  ctx.fillStyle = "#ffffff";
  ctx.shadowColor = "#00e5ff";
  ctx.shadowBlur = 18;
  ctx.fillText(String(shownScore), cx, 280);

  ctx.font = "22px " + FONT;
  ctx.shadowBlur = 8;
  ctx.fillText("LEVEL REACHED  " + level, cx, 335);

  if (newHighScore) {
    if (countT >= 1) {
      ctx.save();
      ctx.globalAlpha = 0.7 + 0.3 * Math.sin(t * 6);
      ctx.font = "bold 28px " + FONT;
      ctx.fillStyle = "#ffd54f";
      ctx.shadowColor = "#ffb300";
      ctx.shadowBlur = 20;
      ctx.fillText("NEW HIGH SCORE!", cx, 382);
      ctx.restore();
    }
  } else {
    ctx.font = "22px " + FONT;
    ctx.fillStyle = "#ffd54f";
    ctx.shadowColor = "#ffb300";
    ctx.shadowBlur = 8;
    ctx.fillText("BEST  " + highScore, cx, 382);
  }

  if (canRestart) {
    if (Math.floor(t * 2) % 2 === 0) {
      ctx.font = "bold 22px " + FONT;
      ctx.fillStyle = "#ffffff";
      ctx.shadowColor = "#00e5ff";
      ctx.shadowBlur = 12;
      ctx.fillText("Press ENTER to play again", cx, 438);
    }

    ctx.font = "16px " + FONT;
    ctx.fillStyle = "rgba(255, 255, 255, 0.65)";
    ctx.shadowBlur = 0;
    ctx.fillText("Press Q for the main menu", cx, 472);
  }

  ctx.restore();
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  if (shake > 0 && gameState !== "paused") {
    ctx.translate((Math.random() - 0.5) * shake * 30,
                  (Math.random() - 0.5) * shake * 30);
  }

  drawNebula();

  ctx.fillStyle = "white";
  for (const star of stars) {
    ctx.globalAlpha = star.brightness;
    ctx.fillRect(star.x, star.y, star.size, star.size);
  }
  ctx.globalAlpha = 1;

  if (gameState === "menu") {
    ctx.globalAlpha = 0.45;
    drawAsteroids();
    ctx.globalAlpha = 1;
  } else {
    drawAsteroids();
    drawAsteroidNumbers();          // (NEW) health numbers (not shown on the title screen)
  }

  drawPowerups();
  drawBullets();
  drawParticles();
  drawPlayer();
  drawPopups();

  ctx.restore();

  if (gameState === "menu") {
    drawMenu();
  } else {
    drawHUD();
    if (gameState === "paused")   drawPaused();
    if (gameState === "gameover") drawGameOver();
  }

  drawBottomLabels();

  if (fadeIn > 0) {
    ctx.fillStyle = "rgba(5, 5, 15, " + (fadeIn / 0.5) + ")";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
}


// ---------- 16. THE GAME LOOP ----------
let lastTime = 0;

function gameLoop(timestamp) {
  const dt = Math.min((timestamp - lastTime) / 1000, 0.05);
  lastTime = timestamp;

  update(dt);
  draw();

  requestAnimationFrame(gameLoop);
}

requestAnimationFrame(gameLoop);