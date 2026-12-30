/* ============================================================
   game.js — Main loop, state machine, rendering & game rules
   Single requestAnimationFrame loop; delta-time driven.
   ============================================================ */
(function (TR) {
  'use strict';

  const C = TR.CONST;
  const STATES = { MENU: 'MENU', PLAYING: 'PLAYING', PAUSED: 'PAUSED', GAMEOVER: 'GAMEOVER' };

  function formatScore(value) {
    return Math.floor(value).toLocaleString('en-US');
  }

  const Game = {
    init: function () {
      this.canvas = document.getElementById('game-canvas');
      this.ctx = this.canvas.getContext('2d');
      this.storage = new TR.Storage();
      this.audio = new TR.AudioManager(this.storage);
      this.input = new TR.Input();
      this.player = new TR.Player();
      this.obstacles = new TR.ObstacleManager();

      this.input.onFirstInteraction = function () {
        this.audio.unlock();
      }.bind(this);

      this.state = STATES.MENU;
      this.rafId = null;
      this.lastTime = 0;
      this.time = 0;
      this.bgScroll = 0;
      this.elapsed = 0;
      this.difficulty = 1;
      this.lastLevel = 1;
      this.distance = 0;
      this.score = 0;
      this.coins = 0;
      this.previousHighScore = this.storage.getHighScore();
      this.bestScore = this.previousHighScore;
      this.beatRecordAnnounced = false;
      this.newRecord = false;
      this.shake = 0;
      this.banner = null;
      this.particles = [];
      this.popups = [];
      this.hudCache = {};

      this.isTouchDevice =
        ('ontouchstart' in window) ||
        (navigator.maxTouchPoints > 0) ||
        (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
      if (this.isTouchDevice) document.body.classList.add('touch-device');

      this.cacheUI();
      this.bindUI();
      this.bindWindowEvents();
      this.resize();
      this.syncSoundButtons();
      this.syncMenuHighScore();
      this.setState(STATES.MENU);
      this.startLoop();
    },

    cacheUI: function () {
      this.ui = {
        shell: document.getElementById('game-shell'),
        hud: document.getElementById('hud'),
        menuOverlay: document.getElementById('menu-overlay'),
        pauseOverlay: document.getElementById('pause-overlay'),
        gameoverOverlay: document.getElementById('gameover-overlay'),
        touchControls: document.getElementById('touch-controls'),
        score: document.getElementById('hud-score'),
        hi: document.getElementById('hud-hi'),
        coins: document.getElementById('hud-coins'),
        speed: document.getElementById('hud-speed'),
        distance: document.getElementById('hud-distance'),
        nitroPct: document.getElementById('hud-nitro-pct'),
        nitroFill: document.getElementById('hud-nitro-fill'),
        menuHi: document.getElementById('menu-hi-score'),
        pauseScore: document.getElementById('pause-score'),
        pauseDistance: document.getElementById('pause-distance'),
        finalScore: document.getElementById('final-score'),
        previousHighScore: document.getElementById('previous-high-score'),
        finalDistance: document.getElementById('final-distance'),
        finalCoins: document.getElementById('final-coins'),
        newRecordBadge: document.getElementById('new-record-badge')
      };
    },

    bindUI: function () {
      document.addEventListener('click', function (e) {
        const button = e.target.closest('[data-action]');
        if (!button) return;
        this.audio.unlock();
        this.audio.playUi();
        switch (button.getAttribute('data-action')) {
          case 'start':
          case 'restart':
            this.startGame();
            break;
          case 'resume':
            this.resumeGame();
            break;
          case 'pause':
            if (this.state === STATES.PLAYING) this.pauseGame();
            else if (this.state === STATES.PAUSED) this.resumeGame();
            break;
          case 'menu':
            this.goToMenu();
            break;
          case 'sound':
            this.toggleSound();
            break;
        }
      }.bind(this));
    },

    bindWindowEvents: function () {
      window.addEventListener('resize', function () {
        this.resize();
      }.bind(this));

      // Auto-pause when switching tabs or losing window focus.
      document.addEventListener('visibilitychange', function () {
        if (document.hidden && this.state === STATES.PLAYING) this.pauseGame();
      }.bind(this));

      window.addEventListener('blur', function () {
        if (this.state === STATES.PLAYING) this.pauseGame();
      }.bind(this));
    },

    /** Fit the fixed-aspect cabinet into any viewport, at crisp DPR. */
    resize: function () {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.canvas.width = Math.round(C.WIDTH * dpr);
      this.canvas.height = Math.round(C.HEIGHT * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.ctx.imageSmoothingEnabled = false;

      const padX = this.isTouchDevice ? 12 : 24;
      const reservedY = (this.isTouchDevice || window.innerWidth < 520) ? 16 : 52;
      const availW = Math.max(220, window.innerWidth - padX);
      const availH = Math.max(320, window.innerHeight - reservedY);
      const scale = Math.min(availW / C.WIDTH, availH / C.HEIGHT, 1.35);

      this.ui.shell.style.width = Math.floor(C.WIDTH * scale) + 'px';
      this.ui.shell.style.height = Math.floor(C.HEIGHT * scale) + 'px';
    },

    /* ---------------- State machine ---------------- */

    setState: function (state) {
      this.state = state;
      this.syncVisibility();

      if (state === STATES.PLAYING) {
        this.audio.unlock();
        this.audio.startEngine();
      } else {
        this.audio.stopEngine();
      }

      if (state === STATES.PAUSED) {
        this.ui.pauseScore.textContent = formatScore(this.score);
        this.ui.pauseDistance.textContent = Math.floor(this.distance) + ' M';
      } else if (state === STATES.MENU) {
        this.syncMenuHighScore();
      } else if (state === STATES.GAMEOVER) {
        this.populateResultScreen();
      }
    },

    syncVisibility: function () {
      const playingOrPaused = this.state === STATES.PLAYING || this.state === STATES.PAUSED;
      this.ui.hud.hidden = !playingOrPaused;
      this.ui.menuOverlay.hidden = this.state !== STATES.MENU;
      this.ui.pauseOverlay.hidden = this.state !== STATES.PAUSED;
      this.ui.gameoverOverlay.hidden = this.state !== STATES.GAMEOVER;
      this.ui.touchControls.classList.toggle('active', this.state === STATES.PLAYING);
      this.ui.shell.classList.toggle('touch-active', this.state === STATES.PLAYING && this.isTouchDevice);
    },

    startGame: function () {
      this.previousHighScore = this.storage.getHighScore();
      this.bestScore = this.previousHighScore;
      this.elapsed = 0;
      this.difficulty = 1;
      this.lastLevel = 1;
      this.distance = 0;
      this.score = 0;
      this.coins = 0;
      this.beatRecordAnnounced = false;
      this.newRecord = false;
      this.shake = 0;
      this.banner = null;
      this.particles.length = 0;
      this.popups.length = 0;
      this.hudCache = {};
      this.player.reset();
      this.obstacles.reset();
      this.input.clear();
      this.setState(STATES.PLAYING);
      this.updateHUD();
    },

    pauseGame: function () {
      if (this.state !== STATES.PLAYING) return;
      this.input.clear();
      this.setState(STATES.PAUSED);
    },

    resumeGame: function () {
      if (this.state !== STATES.PAUSED) return;
      this.input.clear();
      this.setState(STATES.PLAYING);
    },

    goToMenu: function () {
      this.input.clear();
      this.setState(STATES.MENU);
    },

    gameOver: function () {
      const finalScore = Math.floor(this.score);
      this.newRecord = finalScore > this.previousHighScore;
      if (this.newRecord) {
        this.bestScore = this.storage.setHighScore(finalScore);
      }
      this.audio.playGameOver();
      this.setState(STATES.GAMEOVER);
    },

    populateResultScreen: function () {
      this.ui.finalScore.textContent = formatScore(this.score);
      this.ui.previousHighScore.textContent = formatScore(this.previousHighScore);
      this.ui.finalDistance.textContent = Math.floor(this.distance) + ' M';
      this.ui.finalCoins.textContent = String(this.coins);
      this.ui.newRecordBadge.hidden = !this.newRecord;
    },

    syncMenuHighScore: function () {
      this.ui.menuHi.textContent = formatScore(this.storage.getHighScore());
    },

    toggleSound: function () {
      const enabled = this.audio.toggle();
      this.syncSoundButtons();
      if (enabled && this.state === STATES.PLAYING) {
        this.audio.startEngine();
      }
      return enabled;
    },

    syncSoundButtons: function () {
      const label = 'SOUND: ' + (this.audio.enabled ? 'ON' : 'OFF');
      const menuBtn = document.getElementById('menu-sound-btn');
      const pauseBtn = document.getElementById('pause-sound-btn');
      if (menuBtn) menuBtn.textContent = label;
      if (pauseBtn) pauseBtn.textContent = label;
      document.querySelectorAll('.hud-buttons [data-action="sound"]').forEach(function (btn) {
        btn.textContent = this.audio.enabled ? '♪' : '✕';
        btn.setAttribute('aria-label', this.audio.enabled ? 'Mute sound' : 'Unmute sound');
      }, this);
    },

    /* ---------------- Single game loop ---------------- */

    startLoop: function () {
      if (this.rafId !== null) return; // Guard against duplicate loops.
      this.lastTime = performance.now();
      const tick = function (now) {
        this.rafId = window.requestAnimationFrame(tick);
        const dt = Math.min(0.05, Math.max(0, (now - this.lastTime) / 1000));
        this.lastTime = now;
        this.update(dt);
        this.render();
      }.bind(this);
      this.rafId = window.requestAnimationFrame(tick);
    },

    update: function (dt) {
      this.time += dt;

      if (this.input.consume('pause')) {
        if (this.state === STATES.PLAYING) this.pauseGame();
        else if (this.state === STATES.PAUSED) this.resumeGame();
      }
      if (this.input.consume('confirm')) {
        if (this.state === STATES.MENU || this.state === STATES.GAMEOVER) this.startGame();
        else if (this.state === STATES.PAUSED) this.resumeGame();
      }

      if (this.state === STATES.MENU) {
        this.bgScroll += 120 * dt;
      } else if (this.state === STATES.PLAYING) {
        this.updatePlaying(dt);
      } else if (this.state === STATES.GAMEOVER) {
        // Let the crash explosion finish animating behind the results panel.
        this.updateParticles(dt);
        this.updatePopups(dt);
        if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 34);
      }

      this.input.endFrame();
    },

    updatePlaying: function (dt) {
      this.elapsed += dt;
      this.difficulty = Math.min(3.2, 1 + this.elapsed / 28);

      const level = Math.floor(this.difficulty);
      if (level > this.lastLevel) {
        this.lastLevel = level;
        this.addPopup(this.player.x, 470, 'LEVEL ' + level + '!', '#ffd93d', 1.4);
        this.audio.playHighScore();
      }

      const nitroStarted = this.player.update(dt, this.input, this.difficulty);
      if (nitroStarted) {
        this.audio.playNitro();
        this.shake = Math.max(this.shake, 4);
        this.addPopup(this.player.x, this.player.y - 80, 'NITRO!', '#38f2ff');
      }

      if (this.player.nitroActive) this.emitNitroParticles(dt);
      if (this.player.oilTimer > 0 && Math.random() < dt * 26) this.emitSmoke();

      this.bgScroll += this.player.speed * dt;
      this.obstacles.update(dt, this.player, this.difficulty);

      // Collision detection is handled by TR.Collision; game rules live here.
      const events = TR.Collision.detect(this.player, this.obstacles.items);
      for (let i = 0; i < events.length; i++) {
        if (this.handleCollisionEvent(events[i])) return; // Run ended.
      }

      this.distance += this.player.speed * dt * 0.1;
      this.score += this.player.speed * dt * 0.12 * (this.player.nitroActive ? 1.5 : 1);

      this.audio.updateEngine(this.player.speedRatio, this.player.nitroActive);
      this.updateParticles(dt);
      this.updatePopups(dt);
      this.updateBanner(dt);
      if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 30);
      this.updateHUD();

      const scoreInt = Math.floor(this.score);
      if (!this.beatRecordAnnounced && this.previousHighScore > 0 && scoreInt > this.previousHighScore) {
        this.beatRecordAnnounced = true;
        this.showBanner('★ NEW HIGH SCORE! ★', 2.8);
        this.audio.playHighScore();
      }
    },

    /** Returns true when the collision ended the game. */
    handleCollisionEvent: function (event) {
      const item = event.item;
      switch (event.type) {
        case 'crash':
          this.audio.playCrash();
          this.spawnCrashParticles();
          this.shake = 20;
          this.gameOver();
          return true;

        case 'oil':
          this.player.applyOil();
          this.audio.playOil();
          this.shake = Math.max(this.shake, 3);
          this.addPopup(this.player.x, this.player.y - 72, 'OIL SLICK!', '#c58aff', 1.2);
          break;

        case 'coin':
          this.coins += 1;
          this.score += 150;
          this.audio.playCoin();
          this.addPopup(item.x, item.y - 24, '+150', '#ffd93d');
          this.emitSparkles(item.x, item.y, '#ffd93d', 8);
          break;

        case 'nitro':
          this.player.addNitro(38);
          this.audio.playNitro();
          this.addPopup(item.x, item.y - 24, '+NITRO', '#38f2ff');
          this.emitSparkles(item.x, item.y, '#38f2ff', 10);
          break;

        case 'nearMiss':
          this.score += 50;
          this.audio.playNearMiss();
          this.addPopup(this.player.x, this.player.y - 95, 'NEAR MISS +50', '#3dff9e', 0.85);
          break;
      }
      return false;
    },

    updateHUD: function () {
      const ui = this.ui;
      const cache = this.hudCache;
      const scoreText = formatScore(this.score);
      const hiText = formatScore(Math.max(this.bestScore, Math.floor(this.score)));
      const coinText = String(this.coins);
      const speedText = String(this.player.kmh);
      const distanceText = Math.floor(this.distance) + ' M';
      const pct = Math.round(this.player.nitro);
      const fillClass = 'nitro-fill' +
        (this.player.nitroActive ? ' active' : (pct < 20 ? ' low' : ''));

      if (cache.score !== scoreText) { ui.score.textContent = scoreText; cache.score = scoreText; }
      if (cache.hi !== hiText) { ui.hi.textContent = hiText; cache.hi = hiText; }
      if (cache.coins !== coinText) { ui.coins.textContent = coinText; cache.coins = coinText; }
      if (cache.speed !== speedText) { ui.speed.textContent = speedText; cache.speed = speedText; }
      if (cache.distance !== distanceText) { ui.distance.textContent = distanceText; cache.distance = distanceText; }
      if (cache.pct !== pct) { ui.nitroPct.textContent = pct + '%'; cache.pct = pct; }
      if (cache.fill !== pct) {
        ui.nitroFill.style.width = pct + '%';
        cache.fill = pct;
      }
      if (cache.fillClass !== fillClass) {
        ui.nitroFill.className = fillClass;
        cache.fillClass = fillClass;
      }
    },

    /* ---------------- Particles & popups ---------------- */

    emitNitroParticles: function (dt) {
      const count = Math.random() < dt * 90 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        const side = Math.random() < 0.5 ? -9 : 9;
        this.particles.push({
          x: this.player.x + side + (Math.random() - 0.5) * 4,
          y: this.player.y + this.player.h / 2 - 2,
          vx: (Math.random() - 0.5) * 40,
          vy: 150 + Math.random() * 160,
          size: 4 + Math.random() * 5,
          color: Math.random() < 0.45 ? '#fff3a1' : '#ff7b1c',
          life: 0.22 + Math.random() * 0.14,
          maxLife: 0.36
        });
      }
    },

    emitSmoke: function () {
      this.particles.push({
        x: this.player.x + (Math.random() - 0.5) * 44,
        y: this.player.y + this.player.h / 2 - 10,
        vx: (Math.random() - 0.5) * 55,
        vy: 60 + Math.random() * 60,
        size: 7 + Math.random() * 6,
        color: '#a98ad6',
        life: 0.45,
        maxLife: 0.45
      });
    },

    emitSparkles: function (x, y, color, count) {
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + Math.random() * 0.5;
        const speed = 70 + Math.random() * 110;
        this.particles.push({
          x: x, y: y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: 3 + Math.random() * 3,
          color: color,
          life: 0.35 + Math.random() * 0.25,
          maxLife: 0.6
        });
      }
    },

    spawnCrashParticles: function () {
      const colors = ['#ffd93d', '#ff7b1c', '#ff3b4e', '#ffffff', '#3a3a4d'];
      for (let i = 0; i < 50; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 70 + Math.random() * 280;
        const life = 0.45 + Math.random() * 0.75;
        this.particles.push({
          x: this.player.x + (Math.random() - 0.5) * 20,
          y: this.player.y + (Math.random() - 0.5) * 30,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: 4 + Math.random() * 8,
          color: colors[Math.floor(Math.random() * colors.length)],
          life: life,
          maxLife: life
        });
      }
    },

    updateParticles: function (dt) {
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= Math.exp(-2.5 * dt);
        p.vy *= Math.exp(-1.2 * dt);
        p.life -= dt;
        if (p.life <= 0) this.particles.splice(i, 1);
      }
    },

    addPopup: function (x, y, text, color, duration) {
      this.popups.push({
        x: x, y: y, text: text, color: color,
        life: duration || 0.9,
        maxLife: duration || 0.9
      });
    },

    updatePopups: function (dt) {
      for (let i = this.popups.length - 1; i >= 0; i--) {
        const popup = this.popups[i];
        popup.y -= 48 * dt;
        popup.life -= dt;
        if (popup.life <= 0) this.popups.splice(i, 1);
      }
    },

    showBanner: function (text, duration) {
      this.banner = { text: text, life: duration, maxLife: duration };
    },

    updateBanner: function (dt) {
      if (!this.banner) return;
      this.banner.life -= dt;
      if (this.banner.life <= 0) this.banner = null;
    },

    /* ---------------- Rendering ---------------- */

    render: function () {
      const ctx = this.ctx;
      ctx.save();
      ctx.clearRect(0, 0, C.WIDTH, C.HEIGHT);
      if (this.shake > 0) {
        ctx.translate((Math.random() - 0.5) * this.shake * 2, (Math.random() - 0.5) * this.shake * 2);
      }

      this.drawScenery(ctx);
      this.drawRoad(ctx);

      if (this.state === STATES.MENU) {
        // Decorative car cruising on the menu's animated highway.
        ctx.save();
        ctx.translate(Math.sin(this.time * 0.8) * 26, this.player.y);
        ctx.rotate(Math.sin(this.time * 1.6) * 0.05);
        ctx.translate(0, -this.player.y);
        this.player.render(ctx, this.time);
        ctx.restore();
      } else {
        if (this.state !== STATES.GAMEOVER) this.obstacles.render(ctx);
        this.player.render(ctx, this.time);
      }

      this.drawParticles(ctx);
      this.drawPopups(ctx);
      if (this.state === STATES.PLAYING && this.player.nitroActive) this.drawSpeedLines(ctx);
      ctx.restore();

      if (this.banner && this.state === STATES.PLAYING) this.drawBanner(ctx);
    },

    drawScenery: function (ctx) {
      const scroll = this.bgScroll;
      const spacing = 150;

      // Alternating grass bands convey forward motion.
      ctx.fillStyle = '#155344';
      ctx.fillRect(0, 0, C.WIDTH, C.HEIGHT);
      const band = 75;
      const bandOffset = scroll % (band * 2);
      ctx.fillStyle = '#1b644f';
      for (let y = -band * 2 + bandOffset; y < C.HEIGHT; y += band * 2) {
        ctx.fillRect(0, y, C.WIDTH, band);
      }

      // Parallax roadside props anchored to stable world tile indices.
      const firstTile = Math.floor((scroll - C.HEIGHT) / spacing);
      const lastTile = Math.ceil(scroll / spacing);
      for (let tile = firstTile; tile <= lastTile; tile++) {
        const y = scroll - tile * spacing;
        this.drawProp(ctx, 38, y, tile);
        this.drawProp(ctx, 442, y + 70, tile + 13);
      }
    },

    drawProp: function (ctx, x, y, seed) {
      const kind = ((seed % 5) + 5) % 5;
      if (kind === 0 || kind === 3) {
        // Retro palm tree
        ctx.fillStyle = '#7d4b2a';
        ctx.fillRect(x - 4, y - 6, 8, 26);
        ctx.fillStyle = '#2fd07d';
        ctx.fillRect(x - 20, y - 12, 40, 8);
        ctx.fillRect(x - 14, y - 20, 28, 7);
        ctx.fillStyle = '#19a05c';
        ctx.fillRect(x - 8, y - 26, 16, 6);
      } else if (kind === 1) {
        // Neon billboard
        ctx.fillStyle = '#3d345c';
        ctx.fillRect(x - 6, y + 8, 6, 20);
        ctx.fillStyle = '#ff3ea5';
        ctx.fillRect(x - 24, y - 24, 44, 30);
        ctx.fillStyle = '#1b1030';
        ctx.fillRect(x - 21, y - 21, 38, 24);
        ctx.fillStyle = '#38f2ff';
        ctx.font = 'bold 9px "Courier New", monospace';
        ctx.textAlign = 'center';
        ctx.fillText('TURBO', x - 2, y - 10);
        ctx.fillStyle = '#ffd93d';
        ctx.fillText('RUSH', x - 2, y - 1);
      } else if (kind === 2) {
        // Bush cluster
        ctx.fillStyle = '#0e8a5c';
        ctx.fillRect(x - 18, y - 8, 36, 18);
        ctx.fillStyle = '#36c47e';
        ctx.fillRect(x - 12, y - 14, 24, 12);
      } else {
        // Road lamp
        ctx.fillStyle = '#4b5373';
        ctx.fillRect(x - 3, y - 24, 6, 44);
        ctx.fillRect(x - 3, y - 26, 22, 5);
        ctx.fillStyle = '#fff3a1';
        ctx.fillRect(x + 12, y - 21, 8, 5);
      }
    },

    drawRoad: function (ctx) {
      const scroll = this.bgScroll;

      // Gravel shoulders
      ctx.fillStyle = '#4a4561';
      ctx.fillRect(66, 0, 24, C.HEIGHT);
      ctx.fillRect(390, 0, 24, C.HEIGHT);

      // Animated red/white rumble strips
      const rumbleH = 34;
      const rOffset = scroll % (rumbleH * 2);
      for (let y = -rumbleH * 2 + rOffset; y < C.HEIGHT; y += rumbleH * 2) {
        ctx.fillStyle = '#ff3b4e';
        ctx.fillRect(76, y, 14, rumbleH);
        ctx.fillRect(390, y, 14, rumbleH);
        ctx.fillStyle = '#fff6e0';
        ctx.fillRect(76, y + rumbleH, 14, rumbleH);
        ctx.fillRect(390, y + rumbleH, 14, rumbleH);
      }

      // Asphalt
      ctx.fillStyle = '#242735';
      ctx.fillRect(C.ROAD_LEFT, 0, C.ROAD_RIGHT - C.ROAD_LEFT, C.HEIGHT);

      // Subtle scrolling asphalt texture bands
      ctx.fillStyle = '#292d3e';
      const texPeriod = 120;
      const texOffset = scroll % texPeriod;
      for (let y = -texPeriod + texOffset; y < C.HEIGHT; y += texPeriod) {
        ctx.fillRect(C.ROAD_LEFT + 4, y, C.ROAD_RIGHT - C.ROAD_LEFT - 8, 40);
      }

      // Solid edge lines
      ctx.fillStyle = '#e8f4ff';
      ctx.fillRect(93, 0, 3, C.HEIGHT);
      ctx.fillRect(384, 0, 3, C.HEIGHT);

      // Scrolling dashed lane dividers (3 lanes => 2 dividers)
      const dashPeriod = 76;
      const dashOffset = scroll % dashPeriod;
      ctx.fillStyle = '#ffd93d';
      for (let y = -dashPeriod + dashOffset; y < C.HEIGHT; y += dashPeriod) {
        ctx.fillRect(188, y, 4, 38);
        ctx.fillRect(288, y, 4, 38);
      }
    },

    drawParticles: function (ctx) {
      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
        ctx.globalAlpha = Math.max(0, Math.min(1, p.life / p.maxLife));
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
      ctx.globalAlpha = 1;
    },

    drawPopups: function (ctx) {
      ctx.textAlign = 'center';
      ctx.font = 'bold 16px "Courier New", monospace';
      for (let i = 0; i < this.popups.length; i++) {
        const popup = this.popups[i];
        ctx.globalAlpha = Math.max(0, Math.min(1, popup.life / popup.maxLife));
        ctx.lineWidth = 4;
        ctx.strokeStyle = '#0a081a';
        ctx.strokeText(popup.text, popup.x, popup.y);
        ctx.fillStyle = popup.color;
        ctx.fillText(popup.text, popup.x, popup.y);
      }
      ctx.globalAlpha = 1;
    },

    drawSpeedLines: function (ctx) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
      const period = 95;
      const offset = (this.time * 920) % period;
      for (let y = -period + offset; y < C.HEIGHT; y += period) {
        ctx.fillRect(100, y, 2, 42);
        ctx.fillRect(378, y + 30, 2, 42);
        ctx.fillRect(182, y + 55, 2, 26);
        ctx.fillRect(296, y + 12, 2, 26);
      }
    },

    drawBanner: function (ctx) {
      const alpha = Math.min(1, this.banner.life * 2);
      ctx.save();
      ctx.globalAlpha = alpha;
      const pulse = 1 + Math.sin(this.time * 12) * 0.03;
      ctx.translate(C.WIDTH / 2, 128);
      ctx.scale(pulse, pulse);

      ctx.fillStyle = 'rgba(14, 10, 36, 0.9)';
      ctx.fillRect(-148, -22, 296, 44);
      ctx.strokeStyle = '#ffd93d';
      ctx.lineWidth = 3;
      ctx.strokeRect(-148, -22, 296, 44);

      ctx.textAlign = 'center';
      ctx.font = 'bold 19px "Courier New", monospace';
      ctx.fillStyle = '#ffd93d';
      ctx.shadowColor = '#ff3ea5';
      ctx.shadowBlur = 14;
      ctx.fillText(this.banner.text, 0, 7);
      ctx.restore();
    }
  };

  TR.Game = Game;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { Game.init(); });
  } else {
    Game.init();
  }
})(window.TurboRush = window.TurboRush || {});
