(() => {
  'use strict';

  // Logical coordinate space (16:9 tactical NOC arena)
  const WORLD_W = 1280;
  const WORLD_H = 720;
  const MAX_SHIELD_PER_SERVER = 3;
  const STARTING_SEC_CAPACITY = 6;
  const MAX_SEC_CAPACITY = 8;
  const DEPLOY_SYNC_TIME = 0.32;
  const STORAGE_KEY = 'packet_ward_g0453_best';

  const SERVER_DEFS = [
    { id: 0, name: 'AUTH', role: 'IDENTITY', x: 200, y: 545, color: '#22d3ee' },
    { id: 1, name: 'API',  role: 'GATEWAY',  x: 420, y: 590, color: '#38bdf8' },
    { id: 2, name: 'DB',   role: 'VAULT',    x: 640, y: 525, color: '#34d399' },
    { id: 3, name: 'CORE', role: 'COMPUTE',  x: 860, y: 590, color: '#60a5fa' },
    { id: 4, name: 'LOG',  role: 'TELEMETRY', x: 1080, y: 545, color: '#2dd4bf' },
  ];

  const INGRESS_DEFS = [
    { id: 0, label: 'ING-01', x: 140, y: 56 },
    { id: 1, label: 'ING-02', x: 390, y: 42 },
    { id: 2, label: 'ING-03', x: 640, y: 36 },
    { id: 3, label: 'ING-04', x: 890, y: 42 },
    { id: 4, label: 'ING-05', x: 1140, y: 56 },
  ];

  const PACKET_TYPES = {
    probe: {
      label: 'PROBE',
      color: '#f43f5e',
      core: '#ffe4e6',
      hp: 20,
      damage: 14,
      speed: 92,
      score: 30,
      emp: 5,
      radius: 10,
    },
    swarm: {
      label: 'DDOS',
      color: '#fbbf24',
      core: '#fef3c7',
      hp: 13,
      damage: 9,
      speed: 122,
      score: 20,
      emp: 3.5,
      radius: 8,
    },
    worm: {
      label: 'WORM',
      color: '#a855f7',
      core: '#f3e8ff',
      hp: 56,
      damage: 28,
      speed: 60,
      score: 80,
      emp: 11,
      radius: 14,
    },
    exploit: {
      label: 'EXPLOIT',
      color: '#f472b6',
      core: '#fdf2f8',
      hp: 30,
      damage: 22,
      speed: 138,
      score: 110,
      emp: 13,
      radius: 11,
    },
    patch: {
      label: 'PATCH',
      color: '#34d399',
      core: '#ecfdf5',
      hp: 999,
      damage: -14,
      speed: 88,
      score: 45,
      emp: 10,
      radius: 10,
      friendly: true,
    },
  };

  // DOM References
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');

  const startOverlay = document.getElementById('startOverlay');
  const pauseOverlay = document.getElementById('pauseOverlay');
  const gameOverOverlay = document.getElementById('gameOverOverlay');

  const startBtn = document.getElementById('startBtn');
  const resumeBtn = document.getElementById('resumeBtn');
  const pauseRestartBtn = document.getElementById('pauseRestartBtn');
  const restartBtn = document.getElementById('restartBtn');
  const muteBtn = document.getElementById('muteBtn');
  const pauseBtn = document.getElementById('pauseBtn');
  const recallBtn = document.getElementById('recallBtn');
  const empBtn = document.getElementById('empBtn');
  const empFill = document.getElementById('empFill');
  const empText = document.getElementById('empText');

  const hudScore = document.getElementById('hudScore');
  const hudWave = document.getElementById('hudWave');
  const hudCombo = document.getElementById('hudCombo');
  const hudOnline = document.getElementById('hudOnline');
  const hudBest = document.getElementById('hudBest');
  const secCountText = document.getElementById('secCountText');
  const secTokensEl = document.getElementById('secTokens');

  const finalScore = document.getElementById('finalScore');
  const finalWave = document.getElementById('finalWave');
  const finalIntercepted = document.getElementById('finalIntercepted');
  const finalBest = document.getElementById('finalBest');

  // Audio synthesizer (lazy-initialized on user gesture)
  const audio = {
    ctx: null,
    muted: false,
    unlock() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') {
          this.ctx.resume().catch(() => {});
        }
        return;
      }
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
        }
      } catch (_err) {
        this.ctx = null;
      }
    },
    tone(freq, endFreq, duration, type = 'sine', gainVal = 0.06) {
      if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
      try {
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now);
        if (endFreq !== freq) {
          osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
        }
        gain.gain.setValueAtTime(gainVal, now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + duration);
      } catch (_err) {
        // Ignore audio errors on restricted devices
      }
    },
    playAllocate() { this.tone(520, 780, 0.08, 'triangle', 0.065); },
    playReclaim() { this.tone(420, 260, 0.08, 'triangle', 0.055); },
    playLaser() { this.tone(940, 420, 0.055, 'sine', 0.025); },
    playPop() { this.tone(620, 980, 0.07, 'square', 0.025); },
    playHit() { this.tone(180, 70, 0.14, 'sawtooth', 0.07); },
    playHeal() { this.tone(480, 960, 0.16, 'sine', 0.055); },
    playLost() { this.tone(240, 48, 0.42, 'sawtooth', 0.09); },
    playEmp() { this.tone(300, 60, 0.45, 'sine', 0.11); },
    playWave() { this.tone(380, 760, 0.22, 'triangle', 0.06); },
    playError() { this.tone(160, 130, 0.07, 'square', 0.03); },
  };

  // Safe localStorage helpers
  function loadBestScore() {
    try {
      const val = parseInt(localStorage.getItem(STORAGE_KEY) || '0', 10);
      return Number.isFinite(val) && val > 0 ? val : 0;
    } catch (_err) {
      return 0;
    }
  }

  function saveBestScore(val) {
    try {
      localStorage.setItem(STORAGE_KEY, String(Math.floor(val)));
    } catch (_err) {
      // Ignore storage errors
    }
  }

  // Viewport transform state
  const view = {
    cssW: 1280,
    cssH: 720,
    dpr: 1,
    scale: 1,
    offsetX: 0,
    offsetY: 0,
  };

  // Game state
  let mode = 'menu'; // 'menu' | 'playing' | 'paused' | 'gameover'
  let elapsed = 0;
  let lastTime = 0;
  let shake = 0;
  let hitStop = 0;

  let score = 0;
  let bestScore = loadBestScore();
  let wave = 1;
  let combo = 1;
  let comboTimer = 0;
  let interceptedCount = 0;
  let secCapacity = STARTING_SEC_CAPACITY;
  let empCharge = 0;

  let waveSpawnRemaining = 0;
  let waveSpawnTimer = 0;
  let waveBreakTimer = 0;
  let patchTimer = 11;
  let banner = { text: '', sub: '', timer: 0, color: '#22d3ee' };

  let hoveredServerId = -1;
  let hoveredMinusId = -1;

  let servers = [];
  let ingressPorts = [];
  let packets = [];
  let beams = [];
  let drones = [];
  let particles = [];
  let floatTexts = [];
  let empWaves = [];
  let bgPulses = [];
  let routeCache = new Map();

  // Build deterministic angled PCB-style routes between each ingress & server
  function buildRoutes() {
    routeCache.clear();
    for (const ing of INGRESS_DEFS) {
      for (const srv of SERVER_DEFS) {
        const key = `${ing.id}-${srv.id}`;
        const midY1 = 155 + ((ing.id * 29 + srv.id * 17) % 70);
        const midY2 = srv.y - 125 - ((ing.id * 19 + srv.id * 31) % 35);
        const biasX = (srv.x - ing.x) * 0.42 + (ing.id - 2) * 18;
        const midX = ing.x + biasX;
        const pts = [
          { x: ing.x, y: ing.y + 18 },
          { x: ing.x, y: midY1 },
          { x: midX, y: midY1 + 52 },
          { x: midX, y: midY2 - 36 },
          { x: srv.x, y: midY2 },
          { x: srv.x, y: srv.y - 44 },
        ];
        // Precompute segment lengths
        const segLengths = [];
        let totalLength = 0;
        for (let i = 0; i < pts.length - 1; i++) {
          const dx = pts[i + 1].x - pts[i].x;
          const dy = pts[i + 1].y - pts[i].y;
          const len = Math.hypot(dx, dy);
          segLengths.push(len);
          totalLength += len;
        }
        routeCache.set(key, { pts, segLengths, totalLength });
      }
    }
  }

  function sampleRoute(route, t) {
    const clamped = Math.max(0, Math.min(1, t));
    const targetDist = clamped * route.totalLength;
    let acc = 0;
    for (let i = 0; i < route.segLengths.length; i++) {
      const len = route.segLengths[i];
      if (acc + len >= targetDist || i === route.segLengths.length - 1) {
        const localT = len > 0 ? (targetDist - acc) / len : 0;
        const a = route.pts[i];
        const b = route.pts[i + 1];
        return {
          x: a.x + (b.x - a.x) * localT,
          y: a.y + (b.y - a.y) * localT,
          angle: Math.atan2(b.y - a.y, b.x - a.x),
        };
      }
      acc += len;
    }
    const last = route.pts[route.pts.length - 1];
    return { x: last.x, y: last.y, angle: Math.PI / 2 };
  }

  function createServers() {
    return SERVER_DEFS.map((def) => ({
      ...def,
      hp: 100,
      maxHp: 100,
      alive: true,
      shields: 0,
      syncTimer: 0,
      fireCooldown: 0,
      pulsePhase: Math.random() * Math.PI * 2,
      hitFlash: 0,
      healFlash: 0,
      alertGlow: 0,
      glitch: 0,
      radius: 44,
    }));
  }

  function createIngressPorts() {
    return INGRESS_DEFS.map((def) => ({
      ...def,
      alert: 0,
      spin: Math.random() * Math.PI * 2,
    }));
  }

  function seedBgPulses() {
    bgPulses = [];
    for (let i = 0; i < 16; i++) {
      const ingId = i % INGRESS_DEFS.length;
      const srvId = (i * 2) % SERVER_DEFS.length;
      bgPulses.push({
        routeKey: `${ingId}-${srvId}`,
        t: Math.random(),
        speed: 0.14 + Math.random() * 0.18,
        color: i % 3 === 0 ? '#34d399' : '#22d3ee',
      });
    }
  }

  function getAllocatedUnits() {
    let total = 0;
    for (const s of servers) {
      if (s.alive) total += s.shields;
    }
    return total;
  }

  function getFreeUnits() {
    return Math.max(0, secCapacity - getAllocatedUnits());
  }

  function getOnlineCount() {
    let count = 0;
    for (const s of servers) if (s.alive) count++;
    return count;
  }

  function showBanner(text, sub, color = '#22d3ee', duration = 2.0) {
    banner.text = text;
    banner.sub = sub;
    banner.color = color;
    banner.timer = duration;
  }

  function spawnParticles(x, y, color, count = 10, speed = 120, size = 2.6) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = (0.35 + Math.random() * 0.75) * speed;
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        life: 0.35 + Math.random() * 0.4,
        maxLife: 0.75,
        color,
        size: size * (0.6 + Math.random() * 0.8),
      });
    }
  }

  function spawnFloatText(x, y, text, color = '#e2f1ff', size = 14) {
    floatTexts.push({
      x,
      y,
      vy: -36,
      text,
      color,
      size,
      life: 0.95,
      maxLife: 0.95,
    });
  }

  function spawnDrone(fromX, fromY, toX, toY, color) {
    drones.push({
      sx: fromX,
      sy: fromY,
      tx: toX,
      ty: toY,
      t: 0,
      duration: 0.24,
      color,
    });
  }

  function updateHud() {
    hudScore.textContent = String(Math.floor(score)).padStart(5, '0');
    hudWave.textContent = String(wave).padStart(2, '0');
    hudCombo.textContent = `x${combo.toFixed(1)}`;
    const online = getOnlineCount();
    hudOnline.textContent = `${online}/${servers.length}`;
    hudOnline.className = `stat-value ${online <= 2 ? 'accent-crimson' : 'accent-emerald'}`;
    hudBest.textContent = String(Math.floor(bestScore)).padStart(5, '0');

    const free = getFreeUnits();
    secCountText.textContent = `${free} / ${secCapacity} FREE`;
    secCountText.style.color = free > 0 ? '#34d399' : '#fbbf24';

    // Sync hex token tray
    if (secTokensEl.children.length !== secCapacity) {
      secTokensEl.innerHTML = '';
      for (let i = 0; i < secCapacity; i++) {
        const tok = document.createElement('span');
        tok.className = 'sec-token';
        secTokensEl.appendChild(tok);
      }
    }
    for (let i = 0; i < secCapacity; i++) {
      const tok = secTokensEl.children[i];
      tok.className = i < free ? 'sec-token free' : 'sec-token allocated';
    }

    const empPct = Math.floor(Math.min(100, empCharge));
    empFill.style.width = `${empPct}%`;
    const empReady = empPct >= 100 && mode === 'playing';
    empBtn.disabled = !empReady;
    empBtn.classList.toggle('ready', empReady);
    empText.textContent = empReady ? 'EMP READY [SPC]' : `EMP ${empPct}%`;

    recallBtn.disabled = mode !== 'playing' || getAllocatedUnits() === 0;
    pauseBtn.disabled = mode !== 'playing' && mode !== 'paused';
    pauseBtn.textContent = mode === 'paused' ? 'RESUME' : 'PAUSE';
    muteBtn.textContent = audio.muted ? 'SFX: OFF' : 'SFX: ON';
  }

  function startWave(waveNum) {
    wave = waveNum;
    waveSpawnRemaining = 6 + waveNum * 3;
    waveSpawnTimer = 0.65;
    if (waveNum === 3 || waveNum === 6) {
      if (secCapacity < MAX_SEC_CAPACITY) {
        secCapacity++;
        showBanner(`WAVE ${String(waveNum).padStart(2, '0')}`, 'CAPACITY UPGRADE: +1 SEC UNIT', '#34d399', 2.4);
        audio.playWave();
        updateHud();
        return;
      }
    }
    showBanner(`WAVE ${String(waveNum).padStart(2, '0')}`, 'HOSTILE TRAFFIC INBOUND', '#22d3ee', 1.9);
    audio.playWave();
    updateHud();
  }

  function resetGameState() {
    servers = createServers();
    ingressPorts = createIngressPorts();
    packets = [];
    beams = [];
    drones = [];
    particles = [];
    floatTexts = [];
    empWaves = [];
    score = 0;
    wave = 1;
    combo = 1;
    comboTimer = 0;
    interceptedCount = 0;
    secCapacity = STARTING_SEC_CAPACITY;
    empCharge = 25;
    patchTimer = 10;
    shake = 0;
    hitStop = 0;
    hoveredServerId = -1;
    hoveredMinusId = -1;

    // Pre-assign 2 units to give the player an immediate visual example
    servers[0].shields = 1;
    servers[2].shields = 1;
    startWave(1);
    updateHud();
  }

  function setOverlayState() {
    startOverlay.classList.toggle('visible', mode === 'menu');
    pauseOverlay.classList.toggle('visible', mode === 'paused');
    gameOverOverlay.classList.toggle('visible', mode === 'gameover');
  }

  function startGame() {
    audio.unlock();
    resetGameState();
    mode = 'playing';
    setOverlayState();
    updateHud();
  }

  function togglePause() {
    if (mode === 'playing') {
      mode = 'paused';
    } else if (mode === 'paused') {
      mode = 'playing';
    } else {
      return;
    }
    setOverlayState();
    updateHud();
  }

  function triggerGameOver() {
    mode = 'gameover';
    if (score > bestScore) {
      bestScore = Math.floor(score);
      saveBestScore(bestScore);
    }
    finalScore.textContent = String(Math.floor(score));
    finalWave.textContent = String(wave);
    finalIntercepted.textContent = String(interceptedCount);
    finalBest.textContent = String(Math.floor(bestScore));
    setOverlayState();
    updateHud();
  }

  function allocateShield(serverId) {
    if (mode !== 'playing') return;
    const srv = servers[serverId];
    if (!srv || !srv.alive) return;
    if (srv.shields >= MAX_SHIELD_PER_SERVER) {
      audio.playError();
      spawnFloatText(srv.x, srv.y - 54, 'MAX SHIELD', '#fbbf24', 12);
      return;
    }
    if (getFreeUnits() <= 0) {
      audio.playError();
      spawnFloatText(srv.x, srv.y - 54, 'NO FREE SEC', '#f43f5e', 12);
      return;
    }
    srv.shields++;
    srv.syncTimer = DEPLOY_SYNC_TIME;
    srv.healFlash = 0.28;
    spawnDrone(WORLD_W * 0.5, WORLD_H - 12, srv.x, srv.y, '#34d399');
    spawnParticles(srv.x, srv.y, '#34d399', 8, 90, 2.2);
    spawnFloatText(srv.x, srv.y - 54, `+SEC [LVL ${srv.shields}]`, '#34d399', 12);
    audio.playAllocate();
    updateHud();
  }

  function reclaimShield(serverId) {
    if (mode !== 'playing') return;
    const srv = servers[serverId];
    if (!srv || !srv.alive || srv.shields <= 0) return;
    srv.shields--;
    spawnDrone(srv.x, srv.y, WORLD_W * 0.5, WORLD_H - 12, '#22d3ee');
    spawnFloatText(srv.x, srv.y - 54, '-SEC', '#22d3ee', 12);
    audio.playReclaim();
    updateHud();
  }

  function recallAllShields() {
    if (mode !== 'playing') return;
    let reclaimed = 0;
    for (const srv of servers) {
      if (srv.alive && srv.shields > 0) {
        reclaimed += srv.shields;
        spawnDrone(srv.x, srv.y, WORLD_W * 0.5, WORLD_H - 12, '#22d3ee');
        srv.shields = 0;
      }
    }
    if (reclaimed > 0) {
      audio.playReclaim();
      showBanner('SEC RECALLED', `${reclaimed} UNITS RETURNED TO POOL`, '#34d399', 1.1);
      updateHud();
    }
  }

  function triggerEmpPurge() {
    if (mode !== 'playing' || empCharge < 100) return;
    empCharge = 0;
    empWaves.push({ x: WORLD_W * 0.5, y: WORLD_H * 0.58, r: 24, maxR: 980, life: 0.72, maxLife: 0.72 });
    empWaves.push({ x: WORLD_W * 0.5, y: WORLD_H * 0.58, r: 8, maxR: 860, life: 0.55, maxLife: 0.55 });
    audio.playEmp();
    shake = 12;
    hitStop = 0.05;

    let cleared = 0;
    for (let i = packets.length - 1; i >= 0; i--) {
      const p = packets[i];
      if (!p.friendly) {
        cleared++;
        interceptedCount++;
        const pts = Math.round(p.score * combo);
        score += pts;
        spawnParticles(p.x, p.y, p.color, 10, 150, 2.8);
        spawnFloatText(p.x, p.y, `+${pts}`, '#22d3ee', 13);
        packets.splice(i, 1);
      }
    }
    if (cleared > 0) {
      combo = Math.min(4.0, combo + 0.1 * Math.min(6, cleared));
      comboTimer = 4.5;
    }
    showBanner('EMP PURGE', `${cleared} THREATS NEUTRALIZED`, '#22d3ee', 1.4);
    updateHud();
  }

  function pickTargetServer(typeKey) {
    const aliveServers = servers.filter((s) => s.alive);
    if (aliveServers.length === 0) return null;

    if (typeKey === 'patch') {
      // Prioritize damaged servers
      const damaged = aliveServers.filter((s) => s.hp < s.maxHp);
      const pool = damaged.length > 0 ? damaged : aliveServers;
      pool.sort((a, b) => a.hp - b.hp);
      return pool[0];
    }

    if (typeKey === 'exploit') {
      // Exploits hunt shielded or high-value servers
      const sorted = [...aliveServers].sort((a, b) => b.shields - a.shields || b.hp - a.hp);
      return Math.random() < 0.65 ? sorted[0] : aliveServers[Math.floor(Math.random() * aliveServers.length)];
    }

    return aliveServers[Math.floor(Math.random() * aliveServers.length)];
  }

  function spawnPacket(typeKey, forcedTargetId = null, forcedIngressId = null, startOffset = 0) {
    const def = PACKET_TYPES[typeKey];
    const target = forcedTargetId !== null ? servers[forcedTargetId] : pickTargetServer(typeKey);
    if (!target || !target.alive) return;

    const ingressId = forcedIngressId !== null ? forcedIngressId : Math.floor(Math.random() * INGRESS_DEFS.length);
    const routeKey = `${ingressId}-${target.id}`;
    const route = routeCache.get(routeKey);
    if (!route) return;

    const waveSpeedBoost = typeKey === 'patch' ? 1 : 1 + Math.min(0.65, (wave - 1) * 0.065);
    const waveHpBoost = typeKey === 'patch' ? 1 : 1 + (wave - 1) * 0.14;
    const startT = Math.max(0, startOffset);
    const pos = sampleRoute(route, startT);

    packets.push({
      type: typeKey,
      color: def.color,
      core: def.core,
      friendly: Boolean(def.friendly),
      hp: def.hp * waveHpBoost,
      maxHp: def.hp * waveHpBoost,
      damage: def.damage,
      score: def.score,
      emp: def.emp,
      radius: def.radius,
      speed: def.speed * waveSpeedBoost,
      ingressId,
      targetId: target.id,
      routeKey,
      t: startT,
      x: pos.x,
      y: pos.y,
      angle: pos.angle,
      slowTimer: 0,
      trail: [],
      wobble: Math.random() * Math.PI * 2,
    });

    if (!def.friendly) {
      ingressPorts[ingressId].alert = 1.0;
    }
  }

  function spawnWaveUnit() {
    const r = Math.random();
    if (wave >= 3 && r < 0.18) {
      spawnPacket('exploit');
    } else if (wave >= 2 && r < 0.4) {
      spawnPacket('worm');
    } else if (r < 0.64) {
      // DDoS swarm burst targeting the same server
      const target = pickTargetServer('swarm');
      if (target) {
        const ingressId = Math.floor(Math.random() * INGRESS_DEFS.length);
        const burst = wave >= 4 ? 3 : 2;
        for (let i = 0; i < burst; i++) {
          spawnPacket('swarm', target.id, ingressId, -i * 0.045);
        }
      }
    } else {
      spawnPacket('probe');
    }
  }

  function destroyPacket(index, fromShield) {
    const p = packets[index];
    packets.splice(index, 1);
    spawnParticles(p.x, p.y, p.color, p.type === 'worm' ? 16 : 9, 130, 2.5);

    if (fromShield && !p.friendly) {
      interceptedCount++;
      comboTimer = 4.2;
      combo = Math.min(4.0, +(combo + 0.08).toFixed(2));
      const pts = Math.round(p.score * combo);
      score += pts;
      empCharge = Math.min(100, empCharge + p.emp);
      spawnFloatText(p.x, p.y - 6, `+${pts}`, p.color, 13);
      audio.playPop();
      if (score > bestScore) {
        bestScore = Math.floor(score);
        saveBestScore(bestScore);
      }
      updateHud();
    }
  }

  function applyPacketImpact(index) {
    const p = packets[index];
    packets.splice(index, 1);
    const srv = servers[p.targetId];
    if (!srv || !srv.alive) return;

    if (p.friendly) {
      srv.hp = Math.min(srv.maxHp, srv.hp + Math.abs(p.damage));
      srv.healFlash = 0.55;
      score += p.score;
      empCharge = Math.min(100, empCharge + p.emp);
      spawnParticles(srv.x, srv.y, '#34d399', 12, 110, 2.5);
      spawnFloatText(srv.x, srv.y - 52, `PATCH +${Math.abs(p.damage)}`, '#34d399', 14);
      audio.playHeal();
      updateHud();
      return;
    }

    // Damage reduction based on active shield units
    const reductionTable = [0, 0.35, 0.6, 0.8];
    let reduction = reductionTable[srv.shields] || 0;
    if (srv.syncTimer > 0) reduction *= 0.6;
    const dmg = Math.max(2, Math.round(p.damage * (1 - reduction)));

    srv.hp -= dmg;
    srv.hitFlash = 0.45;
    srv.glitch = 1.0;
    combo = 1;
    comboTimer = 0;
    shake = Math.max(shake, srv.shields > 0 ? 5 : 9);

    spawnParticles(srv.x, srv.y - 16, p.color, 14, 150, 2.8);
    spawnFloatText(srv.x, srv.y - 52, `-${dmg} HP`, '#f43f5e', 14);
    audio.playHit();

    if (srv.hp <= 0) {
      srv.hp = 0;
      srv.alive = false;
      const freed = srv.shields;
      srv.shields = 0;
      shake = 16;
      hitStop = 0.08;
      spawnParticles(srv.x, srv.y, '#f43f5e', 30, 210, 3.6);
      spawnParticles(srv.x, srv.y, '#fbbf24', 16, 170, 2.8);
      showBanner(`${srv.name} OFFLINE`, freed > 0 ? `${freed} SEC UNIT RETURNED` : 'NODE COMPROMISED', '#f43f5e', 2.2);
      audio.playLost();

      // Retarget any remaining packets aimed at this destroyed node
      for (const rem of packets) {
        if (rem.targetId === srv.id) {
          const next = pickTargetServer(rem.type);
          if (next) {
            rem.targetId = next.id;
            rem.routeKey = `${rem.ingressId}-${next.id}`;
          }
        }
      }

      if (getOnlineCount() === 0) {
        triggerGameOver();
        return;
      }
    }
    updateHud();
  }

  function update(dt) {
    elapsed += dt;

    // Ambient route pulses always animate (keeps menu and pause lively)
    for (const pulse of bgPulses) {
      pulse.t += pulse.speed * dt;
      if (pulse.t > 1) {
        pulse.t = 0;
        const ingId = Math.floor(Math.random() * INGRESS_DEFS.length);
        const srvId = Math.floor(Math.random() * SERVER_DEFS.length);
        pulse.routeKey = `${ingId}-${srvId}`;
      }
    }
    for (const port of ingressPorts) {
      port.spin += dt * 1.1;
      port.alert = Math.max(0, port.alert - dt * 1.5);
    }

    if (mode !== 'playing') {
      return;
    }

    if (hitStop > 0) {
      hitStop -= dt;
      return;
    }

    shake = Math.max(0, shake - dt * 32);

    if (banner.timer > 0) {
      banner.timer = Math.max(0, banner.timer - dt);
    }

    if (comboTimer > 0) {
      comboTimer -= dt;
      if (comboTimer <= 0 && combo > 1) {
        combo = 1;
        updateHud();
      }
    }

    // Friendly repair packet cadence
    patchTimer -= dt;
    if (patchTimer <= 0) {
      patchTimer = 14 + Math.random() * 6;
      const hurtExists = servers.some((s) => s.alive && s.hp < s.maxHp - 10);
      if (hurtExists) {
        spawnPacket('patch');
      }
    }

    // Wave spawning
    if (waveSpawnRemaining > 0) {
      waveSpawnTimer -= dt;
      if (waveSpawnTimer <= 0) {
        spawnWaveUnit();
        waveSpawnRemaining--;
        const baseInterval = Math.max(0.58, 1.85 - wave * 0.14);
        waveSpawnTimer = baseInterval * (0.78 + Math.random() * 0.44);
      }
    } else if (packets.filter((p) => !p.friendly).length === 0) {
      if (waveBreakTimer <= 0) {
        waveBreakTimer = 2.4;
        const clearBonus = wave * 120;
        score += clearBonus;
        if (score > bestScore) {
          bestScore = Math.floor(score);
          saveBestScore(bestScore);
        }
        showBanner(`WAVE ${String(wave).padStart(2, '0')} CLEARED`, `BONUS +${clearBonus}`, '#34d399', 1.8);
        updateHud();
      } else {
        waveBreakTimer -= dt;
        if (waveBreakTimer <= 0) {
          startWave(wave + 1);
        }
      }
    }

    // Update servers & turret defense firing
    for (const srv of servers) {
      srv.pulsePhase += dt * (2.2 + srv.shields * 1.1);
      srv.hitFlash = Math.max(0, srv.hitFlash - dt);
      srv.healFlash = Math.max(0, srv.healFlash - dt);
      srv.glitch = Math.max(0, srv.glitch - dt * 2.8);
      srv.alertGlow = Math.max(0, srv.alertGlow - dt * 2.2);
      if (srv.syncTimer > 0) srv.syncTimer = Math.max(0, srv.syncTimer - dt);

      if (!srv.alive) continue;

      // Level 3 Aegis self-repair
      if (srv.shields >= 3 && srv.hp < srv.maxHp && srv.syncTimer <= 0) {
        srv.hp = Math.min(srv.maxHp, srv.hp + 1.8 * dt);
      }

      if (srv.shields > 0) {
        srv.fireCooldown -= dt;
        const range = 135 + srv.shields * 56;
        const fireInterval = srv.shields === 1 ? 0.56 : srv.shields === 2 ? 0.34 : 0.21;
        const shotDmg = srv.shields === 1 ? 14 : srv.shields === 2 ? 20 : 28;
        const effectiveInterval = srv.syncTimer > 0 ? fireInterval * 1.65 : fireInterval;

        if (srv.fireCooldown <= 0) {
          let bestIdx = -1;
          let bestDist = range;
          for (let i = 0; i < packets.length; i++) {
            const p = packets[i];
            if (p.friendly || p.t < 0) continue;
            const d = Math.hypot(p.x - srv.x, p.y - srv.y);
            if (d < bestDist) {
              bestDist = d;
              bestIdx = i;
            }
          }
          if (bestIdx !== -1) {
            const targetPkt = packets[bestIdx];
            srv.fireCooldown = effectiveInterval;
            targetPkt.hp -= shotDmg;
            if (srv.shields >= 2) {
              targetPkt.slowTimer = 0.65;
            }
            const beamColor = srv.shields >= 3 ? '#34d399' : srv.shields === 2 ? '#22d3ee' : '#38bdf8';
            beams.push({
              x1: srv.x,
              y1: srv.y - 10,
              x2: targetPkt.x,
              y2: targetPkt.y,
              color: beamColor,
              life: 0.14,
              maxLife: 0.14,
            });
            audio.playLaser();
            if (targetPkt.hp <= 0) {
              destroyPacket(bestIdx, true);
            } else {
              spawnParticles(targetPkt.x, targetPkt.y, beamColor, 3, 65, 1.8);
            }
          }
        }
      }
    }

    // Update packets
    for (let i = packets.length - 1; i >= 0; i--) {
      const p = packets[i];
      const route = routeCache.get(p.routeKey);
      if (!route) {
        packets.splice(i, 1);
        continue;
      }

      if (p.slowTimer > 0) p.slowTimer -= dt;
      const slowFactor = p.slowTimer > 0 ? 0.56 : 1;
      p.t += (p.speed * slowFactor * dt) / route.totalLength;
      p.wobble += dt * 7;

      const pos = sampleRoute(route, Math.max(0, p.t));
      const lateral = p.type === 'exploit' ? Math.sin(p.wobble) * 5.5 : 0;
      p.x = pos.x + Math.cos(pos.angle + Math.PI / 2) * lateral;
      p.y = pos.y + Math.sin(pos.angle + Math.PI / 2) * lateral;
      p.angle = pos.angle;

      if (p.t >= 0) {
        p.trail.push({ x: p.x, y: p.y });
        if (p.trail.length > (p.type === 'exploit' ? 12 : 7)) {
          p.trail.shift();
        }
      }

      // Highlight threatened server
      if (!p.friendly && p.t > 0.35) {
        const target = servers[p.targetId];
        if (target && target.alive) {
          target.alertGlow = Math.max(target.alertGlow, Math.min(1, p.t));
        }
      }

      if (p.t >= 1) {
        applyPacketImpact(i);
      }
    }

    // Update visual effects
    for (let i = beams.length - 1; i >= 0; i--) {
      beams[i].life -= dt;
      if (beams[i].life <= 0) beams.splice(i, 1);
    }

    for (let i = drones.length - 1; i >= 0; i--) {
      drones[i].t += dt / drones[i].duration;
      if (drones[i].t >= 1) drones.splice(i, 1);
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= 0.94;
      pt.vy *= 0.94;
      pt.life -= dt;
      if (pt.life <= 0) particles.splice(i, 1);
    }

    for (let i = floatTexts.length - 1; i >= 0; i--) {
      const ft = floatTexts[i];
      ft.y += ft.vy * dt;
      ft.life -= dt;
      if (ft.life <= 0) floatTexts.splice(i, 1);
    }

    for (let i = empWaves.length - 1; i >= 0; i--) {
      const ew = empWaves[i];
      ew.life -= dt;
      const progress = 1 - ew.life / ew.maxLife;
      ew.r = 24 + (ew.maxR - 24) * (1 - Math.pow(1 - progress, 3));
      if (ew.life <= 0) empWaves.splice(i, 1);
    }
  }

  // Rendering helpers
  function drawGrid() {
    ctx.save();
    ctx.fillStyle = '#060c15';
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // Subtle radial NOC spotlight
    const grad = ctx.createRadialGradient(WORLD_W * 0.5, WORLD_H * 0.52, 40, WORLD_W * 0.5, WORLD_H * 0.52, 680);
    grad.addColorStop(0, 'rgba(34, 211, 238, 0.08)');
    grad.addColorStop(0.6, 'rgba(12, 24, 42, 0.04)');
    grad.addColorStop(1, 'rgba(2, 5, 10, 0.4)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // Crisp tactical grid
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.055)';
    const step = 40;
    ctx.beginPath();
    for (let x = 0; x <= WORLD_W; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, WORLD_H);
    }
    for (let y = 0; y <= WORLD_H; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(WORLD_W, y);
    }
    ctx.stroke();

    // Crosshair ticks at major intersections
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.14)';
    ctx.beginPath();
    for (let x = 160; x < WORLD_W; x += 160) {
      for (let y = 120; y < WORLD_H; y += 120) {
        ctx.moveTo(x - 5, y);
        ctx.lineTo(x + 5, y);
        ctx.moveTo(x, y - 5);
        ctx.lineTo(x, y + 5);
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawRoutes() {
    ctx.save();
    // Base dimmed PCB traces
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.10)';
    for (const route of routeCache.values()) {
      ctx.beginPath();
      ctx.moveTo(route.pts[0].x, route.pts[0].y);
      for (let i = 1; i < route.pts.length; i++) {
        ctx.lineTo(route.pts[i].x, route.pts[i].y);
      }
      ctx.stroke();
    }

    // Highlight active threat traces for immediate readability
    const activeThreatRoutes = new Map();
    for (const p of packets) {
      if (p.t < 0 || p.friendly) continue;
      activeThreatRoutes.set(p.routeKey, p.color);
    }
    for (const [key, color] of activeThreatRoutes.entries()) {
      const route = routeCache.get(key);
      if (!route) continue;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.24;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(route.pts[0].x, route.pts[0].y);
      for (let i = 1; i < route.pts.length; i++) {
        ctx.lineTo(route.pts[i].x, route.pts[i].y);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Ambient background data pulses
    for (const pulse of bgPulses) {
      const route = routeCache.get(pulse.routeKey);
      if (!route) continue;
      const pos = sampleRoute(route, pulse.t);
      ctx.fillStyle = pulse.color;
      ctx.globalAlpha = 0.42;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawIngressPorts() {
    ctx.save();
    for (const port of ingressPorts) {
      ctx.save();
      ctx.translate(port.x, port.y);

      const alertColor = port.alert > 0.15 ? '#f43f5e' : '#22d3ee';
      ctx.strokeStyle = alertColor;
      ctx.globalAlpha = 0.35 + port.alert * 0.55;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 20, port.spin, port.spin + Math.PI * 1.4);
      ctx.stroke();

      // Inner port body
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#091423';
      ctx.strokeStyle = alertColor;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-20, -10);
      ctx.lineTo(20, -10);
      ctx.lineTo(14, 14);
      ctx.lineTo(-14, 14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = alertColor;
      ctx.beginPath();
      ctx.arc(0, 2, 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#7ea0be';
      ctx.font = '600 10px "Cascadia Code", Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(port.label, 0, -18);
      ctx.restore();
    }
    ctx.restore();
  }

  function drawHexagon(cx, cy, r, rotation = 0) {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = rotation + (i * Math.PI) / 3;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  function drawServers() {
    for (const srv of servers) {
      ctx.save();
      const gx = srv.glitch > 0 ? (Math.random() - 0.5) * srv.glitch * 6 : 0;
      const gy = srv.glitch > 0 ? (Math.random() - 0.5) * srv.glitch * 6 : 0;
      ctx.translate(srv.x + gx, srv.y + gy);

      const isHovered = hoveredServerId === srv.id && srv.alive && mode === 'playing';
      const baseColor = !srv.alive
        ? '#334155'
        : srv.hitFlash > 0
          ? '#f43f5e'
          : srv.healFlash > 0
            ? '#34d399'
            : srv.shields >= 3
              ? '#34d399'
              : srv.color;

      // Active defense radius ring when shielded or hovered
      if (srv.alive && (srv.shields > 0 || isHovered)) {
        const range = srv.shields > 0 ? 135 + srv.shields * 56 : 165;
        ctx.save();
        ctx.strokeStyle = srv.shields > 0 ? baseColor : 'rgba(52, 211, 153, 0.35)';
        ctx.globalAlpha = isHovered ? 0.28 : 0.08 + srv.shields * 0.04;
        ctx.lineWidth = isHovered ? 1.8 : 1.1;
        ctx.setLineDash([6, 8]);
        ctx.beginPath();
        ctx.arc(0, 0, range, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // Danger telegraph halo
      if (srv.alive && srv.alertGlow > 0.1) {
        ctx.save();
        ctx.strokeStyle = '#f43f5e';
        ctx.globalAlpha = srv.alertGlow * (0.28 + Math.sin(elapsed * 14) * 0.12);
        ctx.lineWidth = 3;
        drawHexagon(0, 0, 56 + Math.sin(elapsed * 10) * 3, Math.PI / 6);
        ctx.stroke();
        ctx.restore();
      }

      // Shield orbit rings
      if (srv.alive && srv.shields > 0) {
        for (let lvl = 1; lvl <= srv.shields; lvl++) {
          ctx.save();
          const r = 46 + lvl * 8;
          ctx.strokeStyle = lvl === 3 ? '#34d399' : lvl === 2 ? '#22d3ee' : '#38bdf8';
          ctx.lineWidth = lvl === 3 ? 2.4 : 1.8;
          ctx.globalAlpha = srv.syncTimer > 0 ? 0.45 : 0.78;
          const rot = srv.pulsePhase * (lvl % 2 === 0 ? -0.45 : 0.55) + lvl * 0.4;
          drawHexagon(0, 0, r, rot);
          ctx.stroke();
          ctx.restore();
        }
      }

      // Server chassis card
      const w = 84;
      const h = 68;
      ctx.fillStyle = srv.alive ? (isHovered ? '#102238' : '#091526') : '#0b0f17';
      ctx.strokeStyle = isHovered ? '#34d399' : baseColor;
      ctx.lineWidth = isHovered ? 2.6 : 1.9;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, 8);
      ctx.fill();
      ctx.stroke();

      // Rack bay stripes inside node
      for (let i = 0; i < 3; i++) {
        const ry = -20 + i * 11;
        ctx.fillStyle = srv.alive ? 'rgba(34, 211, 238, 0.08)' : 'rgba(51, 65, 85, 0.25)';
        ctx.fillRect(-31, ry, 62, 6);
        // Blinking LED dot
        if (srv.alive) {
          const on = Math.sin(elapsed * 5 + srv.id * 1.7 + i * 2.1) > -0.2;
          ctx.fillStyle = srv.hp < 35 ? '#f43f5e' : on ? '#34d399' : '#164e63';
          ctx.fillRect(23, ry + 1.5, 5, 3);
        }
      }

      // Label
      ctx.fillStyle = srv.alive ? '#f0faff' : '#475569';
      ctx.font = '700 13px "Cascadia Code", Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(srv.name, 0, 20);

      // Hotkey badge top-left
      ctx.fillStyle = 'rgba(5, 10, 18, 0.9)';
      ctx.strokeStyle = srv.alive ? 'rgba(34, 211, 238, 0.4)' : 'rgba(71, 85, 105, 0.4)';
      ctx.lineWidth = 1;
      ctx.fillRect(-40, -32, 16, 15);
      ctx.strokeRect(-40, -32, 16, 15);
      ctx.fillStyle = srv.alive ? '#7dd3fc' : '#475569';
      ctx.font = '700 10px "Cascadia Code", Consolas, monospace';
      ctx.fillText(String(srv.id + 1), -32, -21);

      // Shield pips under server name
      if (srv.alive) {
        for (let p = 0; p < MAX_SHIELD_PER_SERVER; p++) {
          const px = -14 + p * 14;
          const py = 28;
          ctx.fillStyle = p < srv.shields ? (srv.shields >= 3 ? '#34d399' : '#22d3ee') : 'rgba(126, 160, 190, 0.2)';
          ctx.beginPath();
          ctx.arc(px, py, 3.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Integrity HP bar below chassis
      const barW = 78;
      const barH = 7;
      const barY = 44;
      ctx.fillStyle = 'rgba(5, 10, 18, 0.9)';
      ctx.fillRect(-barW / 2, barY, barW, barH);
      const hpPct = srv.maxHp > 0 ? Math.max(0, srv.hp / srv.maxHp) : 0;
      ctx.fillStyle = !srv.alive ? '#334155' : hpPct > 0.55 ? '#34d399' : hpPct > 0.3 ? '#fbbf24' : '#f43f5e';
      ctx.fillRect(-barW / 2 + 1, barY + 1, (barW - 2) * hpPct, barH - 2);
      ctx.strokeStyle = 'rgba(126, 160, 190, 0.35)';
      ctx.lineWidth = 1;
      ctx.strokeRect(-barW / 2, barY, barW, barH);

      // Sub-caption
      ctx.fillStyle = srv.alive ? '#7ea0be' : '#f43f5e';
      ctx.font = '600 9px "Cascadia Code", Consolas, monospace';
      ctx.fillText(srv.alive ? `${Math.ceil(srv.hp)}% • ${srv.role}` : 'OFFLINE', 0, 64);

      // Reclaim "−" clickable chip when server has shields
      if (srv.alive && srv.shields > 0 && mode === 'playing') {
        const mx = 42;
        const my = -34;
        const mHover = hoveredMinusId === srv.id;
        ctx.fillStyle = mHover ? '#f43f5e' : '#0f172a';
        ctx.strokeStyle = mHover ? '#fda4af' : '#38bdf8';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(mx, my, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = mHover ? '#ffffff' : '#bae6fd';
        ctx.font = '700 14px "Cascadia Code", Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('−', mx, my + 0.5);
        ctx.textBaseline = 'alphabetic';
      }

      // Sync progress indicator
      if (srv.alive && srv.syncTimer > 0) {
        const pct = 1 - srv.syncTimer / DEPLOY_SYNC_TIME;
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, 32, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  function drawPackets() {
    for (const p of packets) {
      if (p.t < 0) continue;

      // Motion trail
      if (p.trail.length > 1) {
        ctx.save();
        for (let i = 0; i < p.trail.length - 1; i++) {
          const alpha = (i / p.trail.length) * 0.45;
          ctx.strokeStyle = p.color;
          ctx.globalAlpha = alpha;
          ctx.lineWidth = Math.max(1.2, (i / p.trail.length) * p.radius * 0.7);
          ctx.beginPath();
          ctx.moveTo(p.trail[i].x, p.trail[i].y);
          ctx.lineTo(p.trail[i + 1].x, p.trail[i + 1].y);
          ctx.stroke();
        }
        ctx.restore();
      }

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 12;

      if (p.type === 'probe') {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(p.radius + 2, 0);
        ctx.lineTo(0, p.radius * 0.8);
        ctx.lineTo(-p.radius, 0);
        ctx.lineTo(0, -p.radius * 0.8);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = p.core;
        ctx.beginPath();
        ctx.arc(1, 0, 3, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.type === 'swarm') {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(p.radius + 2, 0);
        ctx.lineTo(-p.radius, p.radius * 0.85);
        ctx.lineTo(-p.radius * 0.45, 0);
        ctx.lineTo(-p.radius, -p.radius * 0.85);
        ctx.closePath();
        ctx.fill();
      } else if (p.type === 'worm') {
        drawHexagon(0, 0, p.radius, p.wobble * 0.25);
        ctx.fillStyle = p.color;
        ctx.fill();
        ctx.strokeStyle = p.core;
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.fillStyle = p.core;
        ctx.beginPath();
        ctx.arc(0, 0, 4, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.type === 'exploit') {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(p.radius + 5, 0);
        ctx.lineTo(-p.radius, p.radius * 0.72);
        ctx.lineTo(-p.radius * 0.2, 0);
        ctx.lineTo(-p.radius, -p.radius * 0.72);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.3;
        ctx.stroke();
      } else if (p.type === 'patch') {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = p.core;
        ctx.fillRect(-5, -1.8, 10, 3.6);
        ctx.fillRect(-1.8, -5, 3.6, 10);
      }

      ctx.restore();

      // Tiny HP arc for tougher damaged packets
      if (!p.friendly && p.hp < p.maxHp) {
        const pct = Math.max(0, p.hp / p.maxHp);
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,0.22)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius + 5, -Math.PI / 2, Math.PI * 1.5);
        ctx.stroke();
        ctx.strokeStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius + 5, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  function drawEffects() {
    // Interceptor beams
    for (const b of beams) {
      const alpha = b.life / b.maxLife;
      ctx.save();
      ctx.strokeStyle = b.color;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = 2.8 * alpha + 1;
      ctx.shadowColor = b.color;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1);
      ctx.lineTo(b.x2, b.y2);
      ctx.stroke();
      ctx.restore();
    }

    // Flying SEC allocation drones
    for (const d of drones) {
      const ease = 1 - Math.pow(1 - d.t, 3);
      const x = d.sx + (d.tx - d.sx) * ease;
      const y = d.sy + (d.ty - d.sy) * ease - Math.sin(d.t * Math.PI) * 32;
      ctx.save();
      ctx.fillStyle = d.color;
      ctx.shadowColor = d.color;
      ctx.shadowBlur = 12;
      drawHexagon(x, y, 7, d.t * 5);
      ctx.fill();
      ctx.restore();
    }

    // EMP Shockwaves
    for (const ew of empWaves) {
      const alpha = ew.life / ew.maxLife;
      ctx.save();
      ctx.strokeStyle = '#22d3ee';
      ctx.globalAlpha = alpha * 0.9;
      ctx.lineWidth = 6 * alpha + 2;
      ctx.shadowColor = '#22d3ee';
      ctx.shadowBlur = 18;
      ctx.beginPath();
      ctx.arc(ew.x, ew.y, ew.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Particles
    for (const pt of particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Floating combat telemetry
    for (const ft of floatTexts) {
      const alpha = Math.max(0, ft.life / ft.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = ft.color;
      ctx.font = `700 ${ft.size}px "Cascadia Code", Consolas, monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }

    // Center Wave / Status Banner
    if (banner.timer > 0) {
      const alpha = Math.min(1, banner.timer * 1.6);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.textAlign = 'center';
      ctx.fillStyle = banner.color;
      ctx.shadowColor = banner.color;
      ctx.shadowBlur = 16;
      ctx.font = '800 30px "Cascadia Code", Consolas, monospace';
      ctx.fillText(banner.text, WORLD_W * 0.5, 290);
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#e2f1ff';
      ctx.font = '600 13px "Cascadia Code", Consolas, monospace';
      ctx.fillText(banner.sub, WORLD_W * 0.5, 316);
      ctx.restore();
    }
  }

  function render() {
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.fillStyle = '#040810';
    ctx.fillRect(0, 0, view.cssW, view.cssH);

    const sx = shake > 0 ? (Math.random() - 0.5) * shake : 0;
    const sy = shake > 0 ? (Math.random() - 0.5) * shake : 0;

    ctx.save();
    ctx.translate(view.offsetX + sx, view.offsetY + sy);
    ctx.scale(view.scale, view.scale);

    drawGrid();
    drawRoutes();
    drawIngressPorts();
    drawServers();
    drawPackets();
    drawEffects();

    // Subtle arena border inside logical frame
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.16)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(1, 1, WORLD_W - 2, WORLD_H - 2);

    ctx.restore();
  }

  // Coordinate mapping & hit testing
  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    view.cssW = Math.max(1, rect.width);
    view.cssH = Math.max(1, rect.height);
    view.dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(view.cssW * view.dpr);
    canvas.height = Math.round(view.cssH * view.dpr);

    view.scale = Math.min(view.cssW / WORLD_W, view.cssH / WORLD_H);
    view.offsetX = (view.cssW - WORLD_W * view.scale) * 0.5;
    view.offsetY = (view.cssH - WORLD_H * view.scale) * 0.5;
  }

  function clientToWorld(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - view.offsetX) / view.scale,
      y: (clientY - rect.top - view.offsetY) / view.scale,
    };
  }

  function hitTestControls(wx, wy) {
    let minusHit = -1;
    let serverHit = -1;

    for (const srv of servers) {
      if (!srv.alive) continue;
      if (srv.shields > 0) {
        const mx = srv.x + 42;
        const my = srv.y - 34;
        if (Math.hypot(wx - mx, wy - my) <= 15) {
          minusHit = srv.id;
          break;
        }
      }
      if (Math.abs(wx - srv.x) <= 52 && Math.abs(wy - srv.y) <= 46) {
        serverHit = srv.id;
      }
    }
    return { minusHit, serverHit };
  }

  // Event listeners
  window.addEventListener('resize', resizeCanvas);

  canvas.addEventListener('mousemove', (e) => {
    const { x, y } = clientToWorld(e.clientX, e.clientY);
    const hit = hitTestControls(x, y);
    hoveredMinusId = hit.minusHit;
    hoveredServerId = hit.minusHit !== -1 ? hit.minusHit : hit.serverHit;
    canvas.style.cursor = (mode === 'playing' && (hoveredServerId !== -1 || hoveredMinusId !== -1))
      ? 'pointer'
      : 'crosshair';
  });

  canvas.addEventListener('mouseleave', () => {
    hoveredServerId = -1;
    hoveredMinusId = -1;
  });

  canvas.addEventListener('mousedown', (e) => {
    if (mode !== 'playing') return;
    audio.unlock();
    const { x, y } = clientToWorld(e.clientX, e.clientY);
    const hit = hitTestControls(x, y);

    if (e.button === 2) {
      if (hit.minusHit !== -1) reclaimShield(hit.minusHit);
      else if (hit.serverHit !== -1) reclaimShield(hit.serverHit);
      return;
    }

    if (e.button === 0) {
      if (hit.minusHit !== -1) {
        reclaimShield(hit.minusHit);
      } else if (hit.serverHit !== -1) {
        allocateShield(hit.serverHit);
      }
    }
  });

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  window.addEventListener('keydown', (e) => {
    const key = e.key;
    if (key === ' ' || key === 'Spacebar') {
      if (mode === 'playing') {
        e.preventDefault();
        triggerEmpPurge();
      }
      return;
    }
    if (key === 'Enter' && (mode === 'menu' || mode === 'gameover')) {
      startGame();
      return;
    }
    if (key === 'p' || key === 'P' || key === 'Escape') {
      togglePause();
      return;
    }
    if (key === 'm' || key === 'M') {
      audio.muted = !audio.muted;
      updateHud();
      return;
    }
    if (mode !== 'playing') return;

    if (key === 'r' || key === 'R') {
      recallAllShields();
      return;
    }
    if (key >= '1' && key <= '5') {
      const id = parseInt(key, 10) - 1;
      if (e.shiftKey) reclaimShield(id);
      else allocateShield(id);
    }
  });

  startBtn.addEventListener('click', startGame);
  resumeBtn.addEventListener('click', togglePause);
  pauseRestartBtn.addEventListener('click', startGame);
  restartBtn.addEventListener('click', startGame);
  pauseBtn.addEventListener('click', togglePause);
  recallBtn.addEventListener('click', () => {
    audio.unlock();
    recallAllShields();
  });
  empBtn.addEventListener('click', () => {
    audio.unlock();
    triggerEmpPurge();
  });
  muteBtn.addEventListener('click', () => {
    audio.unlock();
    audio.muted = !audio.muted;
    updateHud();
  });

  // Single unified requestAnimationFrame loop
  function loop(timestamp) {
    const dt = lastTime === 0 ? 0 : Math.min((timestamp - lastTime) / 1000, 0.05);
    lastTime = timestamp;

    update(dt);
    render();

    requestAnimationFrame(loop);
  }

  // Bootstrap
  buildRoutes();
  servers = createServers();
  ingressPorts = createIngressPorts();
  seedBgPulses();
  resizeCanvas();
  setOverlayState();
  updateHud();
  requestAnimationFrame(loop);
})();
