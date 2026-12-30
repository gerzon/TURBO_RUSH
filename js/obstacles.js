/* ============================================================
   obstacles.js — Spawning, movement, drawing & collision
   detection for traffic, hazards and collectibles.
   ============================================================ */
(function (TR) {
  'use strict';

  const CONST = TR.CONST;

  const SHAPES = {
    car:     { w: 46, h: 82 },
    truck:   { w: 58, h: 136 },
    barrier: { w: 86, h: 26 },
    oil:     { w: 78, h: 58 },
    coin:    { w: 28, h: 28 },
    nitro:   { w: 30, h: 38 }
  };

  const CAR_COLORS = [
    { body: '#25d6ff', dark: '#0d7ca8', roof: '#9df2ff' },
    { body: '#ffd93d', dark: '#b88700', roof: '#fff3a1' },
    { body: '#b45cff', dark: '#6d23ad', roof: '#dfb4ff' },
    { body: '#3dff9e', dark: '#12945a', roof: '#b6ffd9' },
    { body: '#ff7b3d', dark: '#b33d0d', roof: '#ffc299' },
    { body: '#f2f4ff', dark: '#9aa4c4', roof: '#ffffff' }
  ];

  let nextEntityId = 1;

  class ObstacleManager {
    constructor() {
      this.items = [];
      this.spawnTimer = 0;
      this.lastSafeLane = 1;
    }

    reset() {
      this.items.length = 0;
      // Short grace period before the first traffic appears.
      this.spawnTimer = 0.8;
      this.lastSafeLane = 1;
    }

    update(dt, player, difficulty) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnRow(difficulty, player);
        const interval = Math.max(0.46, 1.22 - (difficulty - 1) * 0.25);
        this.spawnTimer = interval * (0.82 + Math.random() * 0.4);
      }

      // Move every entity toward the bottom at relative speed and cull off-screen ones.
      for (let i = this.items.length - 1; i >= 0; i--) {
        const item = this.items[i];
        item.anim += dt;
        item.y += (player.speed - item.speed) * dt;
        if (item.y > CONST.HEIGHT + 160 || item.collected) {
          this.items.splice(i, 1);
        }
      }
    }

    /** True when a lane has room for a new spawn (no vertical overlap). */
    canSpawnInLane(lane) {
      for (let i = 0; i < this.items.length; i++) {
        const item = this.items[i];
        if (item.lane === lane && item.y > -280 && item.y < 140) return false;
      }
      return true;
    }

    create(type, lane, y, speed) {
      const shape = SHAPES[type];
      const item = {
        id: nextEntityId++,
        type: type,
        lane: lane,
        x: CONST.laneCenter(lane),
        y: y,
        w: shape.w,
        h: shape.h,
        speed: speed || 0,
        anim: Math.random() * 6,
        collected: false,
        hit: false,
        nearMiss: false,
        color: CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)]
      };
      this.items.push(item);
      return item;
    }

    spawnRow(difficulty, player) {
      const available = [0, 1, 2].filter(function (lane) {
        return this.canSpawnInLane(lane);
      }, this);
      if (available.length === 0) return;

      // Never block all three lanes: at most two hazards per row, and prefer
      // keeping the previously open lane open so every wave is survivable.
      const hazardCount = difficulty > 1.45 && available.length === 3 && Math.random() < 0.55 ? 2 : 1;
      const hazardPool = available.filter(function (lane) {
        return hazardCount === 2 ? lane !== this.lastSafeLane : true;
      }, this);

      // Shuffle and take the desired number of hazard lanes.
      const shuffled = hazardPool.slice().sort(function () { return Math.random() - 0.5; });
      const hazardLanes = shuffled.slice(0, Math.min(hazardCount, shuffled.length));

      hazardLanes.forEach(function (lane) {
        const type = this.pickHazardType(difficulty);
        const y = -110 - Math.random() * 40;
        const ownSpeed = type === 'car'
          ? 55 + Math.random() * 80
          : (type === 'truck' ? 40 + Math.random() * 55 : 0);
        this.create(type, lane, y, ownSpeed);
      }, this);

      // Put rewards in lanes that remain clear.
      const freeLanes = available.filter(function (lane) {
        return hazardLanes.indexOf(lane) === -1;
      });

      if (freeLanes.length > 0) {
        const rewardLane = freeLanes[Math.floor(Math.random() * freeLanes.length)];
        const nitroChance = player && player.nitro < 45 ? 0.24 : 0.12;
        const roll = Math.random();

        if (roll < nitroChance) {
          this.create('nitro', rewardLane, -100);
        } else if (roll < 0.78) {
          // A short trail of coins for a satisfying collection line.
          const count = 2 + Math.floor(Math.random() * 2);
          for (let i = 0; i < count; i++) {
            this.create('coin', rewardLane, -90 - i * 66);
          }
        }
      }

      // Track one open lane for the following wave.
      if (freeLanes.length > 0) {
        this.lastSafeLane = freeLanes[0];
      }
    }

    pickHazardType(difficulty) {
      const roll = Math.random();
      const barrierChance = Math.min(0.25, 0.15 + (difficulty - 1) * 0.05);
      const oilChance = Math.min(0.22, 0.14 + (difficulty - 1) * 0.04);
      const truckChance = 0.18;

      if (roll < barrierChance) return 'barrier';
      if (roll < barrierChance + oilChance) return 'oil';
      if (roll < barrierChance + oilChance + truckChance) return 'truck';
      return 'car';
    }

    /* ---------------- Rendering ---------------- */

    render(ctx) {
      for (let i = 0; i < this.items.length; i++) {
        const item = this.items[i];
        if (item.y < -170) continue;
        switch (item.type) {
          case 'car': this.drawCar(ctx, item); break;
          case 'truck': this.drawTruck(ctx, item); break;
          case 'barrier': this.drawBarrier(ctx, item); break;
          case 'oil': this.drawOil(ctx, item); break;
          case 'coin': this.drawCoin(ctx, item); break;
          case 'nitro': this.drawNitro(ctx, item); break;
        }
      }
    }

    withShadow(ctx, item, drawFn) {
      ctx.save();
      ctx.translate(item.x, item.y);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
      ctx.fillRect(-item.w / 2 - 3, -item.h / 2 + 7, item.w + 6, item.h + 2);
      drawFn(ctx, item);
      ctx.restore();
    }

    drawCar(ctx, item) {
      this.withShadow(ctx, item, function (c, o) {
        const w = o.w;
        const h = o.h;
        const color = o.color;

        // Wheels
        c.fillStyle = '#11121d';
        c.fillRect(-w / 2 - 3, -h / 2 + 12, 7, 16);
        c.fillRect(w / 2 - 4, -h / 2 + 12, 7, 16);
        c.fillRect(-w / 2 - 3, h / 2 - 28, 7, 16);
        c.fillRect(w / 2 - 4, h / 2 - 28, 7, 16);

        // Body
        c.fillStyle = color.dark;
        c.fillRect(-w / 2, -h / 2, w, h);
        c.fillStyle = color.body;
        c.fillRect(-w / 2 + 2, -h / 2 + 2, w - 4, h - 4);
        c.fillStyle = color.roof;
        c.fillRect(-w / 2 + 4, -h / 2 + 4, w - 8, 14);

        // Cabin
        c.fillStyle = '#17213d';
        c.fillRect(-w / 2 + 7, -h / 2 + 24, w - 14, 32);
        c.fillStyle = '#4ec9ed';
        c.fillRect(-w / 2 + 9, -h / 2 + 26, w - 18, 10);

        // Tail lights (facing down toward the player)
        c.fillStyle = '#ff2b3d';
        c.fillRect(-w / 2 + 4, h / 2 - 6, 9, 5);
        c.fillRect(w / 2 - 13, h / 2 - 6, 9, 5);
      });
    }

    drawTruck(ctx, item) {
      this.withShadow(ctx, item, function (c, o) {
        const w = o.w;
        const h = o.h;

        // Trailer
        c.fillStyle = '#9aa6be';
        c.fillRect(-w / 2, -h / 2, w, h - 38);
        c.fillStyle = '#dbe4f5';
        c.fillRect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 46);
        c.fillStyle = o.color.body;
        c.fillRect(-w / 2 + 4, -h / 2 + 12, w - 8, 12);
        c.fillStyle = '#3d4a68';
        for (let y = -h / 2 + 36; y < h / 2 - 48; y += 18) {
          c.fillRect(-w / 2 + 8, y, w - 16, 3);
        }

        // Cab
        c.fillStyle = o.color.dark;
        c.fillRect(-w / 2 + 3, h / 2 - 36, w - 6, 34);
        c.fillStyle = o.color.body;
        c.fillRect(-w / 2 + 5, h / 2 - 34, w - 10, 30);
        c.fillStyle = '#48c6e8';
        c.fillRect(-w / 2 + 9, h / 2 - 30, w - 18, 10);

        // Wheels
        c.fillStyle = '#11121d';
        c.fillRect(-w / 2 - 4, -h / 2 + 14, 8, 20);
        c.fillRect(w / 2 - 4, -h / 2 + 14, 8, 20);
        c.fillRect(-w / 2 - 4, h / 2 - 30, 8, 18);
        c.fillRect(w / 2 - 4, h / 2 - 30, 8, 18);

        // Rear markers
        c.fillStyle = '#ff2b3d';
        c.fillRect(-w / 2 + 5, h / 2 - 6, 10, 5);
        c.fillRect(w / 2 - 15, h / 2 - 6, 10, 5);
      });
    }

    drawBarrier(ctx, item) {
      ctx.save();
      ctx.translate(item.x, item.y);
      const w = item.w;
      const h = item.h;

      // Legs / shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
      ctx.fillRect(-w / 2, -h / 2 + 6, w, h + 4);
      ctx.fillStyle = '#2b2b3d';
      ctx.fillRect(-w / 2 + 6, h / 2 - 2, 10, 8);
      ctx.fillRect(w / 2 - 16, h / 2 - 2, 10, 8);

      // Hazard-striped board
      ctx.fillStyle = '#ff3b4e';
      ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.fillStyle = '#fff4d1';
      for (let x = -w / 2; x < w / 2; x += 24) {
        ctx.beginPath();
        ctx.moveTo(x, -h / 2);
        ctx.lineTo(x + 12, -h / 2);
        ctx.lineTo(x + 4, h / 2);
        ctx.lineTo(x - 8, h / 2);
        ctx.closePath();
        ctx.fill();
      }
      ctx.strokeStyle = '#1b1525';
      ctx.lineWidth = 2;
      ctx.strokeRect(-w / 2, -h / 2, w, h);

      // Flashing amber beacons
      const blink = Math.sin(item.anim * 10) > 0;
      ctx.fillStyle = blink ? '#ffd93d' : '#8a5a00';
      ctx.fillRect(-w / 2 + 4, -h / 2 - 4, 7, 5);
      ctx.fillRect(w / 2 - 11, -h / 2 - 4, 7, 5);
      ctx.restore();
    }

    drawOil(ctx, item) {
      ctx.save();
      ctx.translate(item.x, item.y);
      const rw = item.w / 2;
      const rh = item.h / 2;

      ctx.fillStyle = '#0d0b1b';
      ctx.beginPath();
      ctx.ellipse(0, 0, rw, rh, 0.12, 0, Math.PI * 2);
      ctx.fill();

      // Iridescent sheen
      ctx.fillStyle = 'rgba(134, 72, 220, 0.55)';
      ctx.beginPath();
      ctx.ellipse(-10, -5, rw * 0.52, rh * 0.4, -0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(56, 242, 255, 0.35)';
      ctx.beginPath();
      ctx.ellipse(13, 7, rw * 0.35, rh * 0.25, 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.beginPath();
      ctx.ellipse(-4, -12, rw * 0.22, rh * 0.12, 0, 0, Math.PI * 2);
      ctx.fill();

      // Drips
      ctx.fillStyle = '#0d0b1b';
      ctx.beginPath();
      ctx.ellipse(-rw * 0.6, rh * 0.75, 7, 5, 0, 0, Math.PI * 2);
      ctx.ellipse(rw * 0.45, -rh * 0.8, 6, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    drawCoin(ctx, item) {
      ctx.save();
      ctx.translate(item.x, item.y + Math.sin(item.anim * 5) * 3);
      const spin = Math.abs(Math.cos(item.anim * 4));
      const rx = Math.max(4, 13 * spin);

      // Glow
      ctx.fillStyle = 'rgba(255, 217, 61, 0.22)';
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#c47c00';
      ctx.beginPath();
      ctx.ellipse(0, 0, rx + 2, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffd93d';
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, 12, 0, 0, Math.PI * 2);
      ctx.fill();

      if (rx > 8) {
        ctx.fillStyle = '#fff6b0';
        ctx.fillRect(-2, -7, 4, 14);
        ctx.fillRect(-5, -3, 10, 3);
        ctx.fillRect(-5, 3, 10, 3);
      }
      ctx.restore();
    }

    drawNitro(ctx, item) {
      ctx.save();
      ctx.translate(item.x, item.y + Math.sin(item.anim * 4) * 2);
      ctx.fillStyle = 'rgba(56, 242, 255, 0.25)';
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.fill();

      // Canister
      ctx.fillStyle = '#0a7cb3';
      ctx.fillRect(-12, -17, 24, 34);
      ctx.fillStyle = '#38f2ff';
      ctx.fillRect(-10, -15, 20, 30);
      ctx.fillStyle = '#b7fbff';
      ctx.fillRect(-10, -15, 5, 30);
      ctx.fillStyle = '#1a2745';
      ctx.fillRect(-6, -20, 12, 5);
      ctx.fillRect(-6, 15, 12, 5);

      // Lightning bolt
      ctx.fillStyle = '#ffd93d';
      ctx.beginPath();
      ctx.moveTo(2, -10);
      ctx.lineTo(-6, 1);
      ctx.lineTo(0, 1);
      ctx.lineTo(-3, 11);
      ctx.lineTo(7, -2);
      ctx.lineTo(1, -2);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  /* ============================================================
     Collision detection — separated from spawning & game logic.
     Inset hitboxes make near-misses feel fair in an arcade game.
     ============================================================ */
  const Collision = {
    overlaps: function (a, b, inset) {
      return (
        a.x + inset < b.x + b.w - inset &&
        a.x + a.w - inset > b.x + inset &&
        a.y + inset < b.y + b.h - inset &&
        a.y + a.h - inset > b.y + inset
      );
    },

    /**
     * Returns a list of collision events for this frame:
     *   { type: 'crash'|'oil'|'coin'|'nitro'|'nearMiss', item }
     */
    detect: function (player, items) {
      const events = [];
      const p = player.bounds;

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.collected || item.hit) continue;
        if (Math.abs(item.y - player.y) > 170) continue;

        const b = { x: item.x - item.w / 2, y: item.y - item.h / 2, w: item.w, h: item.h };

        // Near-miss: passed closely without colliding with a vehicle.
        if ((item.type === 'car' || item.type === 'truck') && !item.nearMiss && item.y >= player.y) {
          const horizontalGap = Math.max(0, Math.abs(item.x - player.x) - (item.w + p.w) / 2);
          if (horizontalGap > 0 && horizontalGap < 34) {
            item.nearMiss = true;
            events.push({ type: 'nearMiss', item: item });
          }
        }

        const inset = item.type === 'oil' ? 10 : 6;
        if (this.overlaps(p, b, inset)) {
          switch (item.type) {
            case 'car':
            case 'truck':
            case 'barrier':
              events.push({ type: 'crash', item: item });
              return events; // End the run immediately.
            case 'oil':
              if (player.oilCooldown <= 0) {
                item.hit = true;
                events.push({ type: 'oil', item: item });
              }
              break;
            case 'coin':
              item.collected = true;
              events.push({ type: 'coin', item: item });
              break;
            case 'nitro':
              item.collected = true;
              events.push({ type: 'nitro', item: item });
              break;
          }
        }
      }
      return events;
    }
  };

  TR.ObstacleManager = ObstacleManager;
  TR.Collision = Collision;
})(window.TurboRush = window.TurboRush || {});
