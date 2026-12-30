/* ============================================================
   player.js — Player car, driving physics, nitro & oil handling
   Logical canvas coordinates are fixed (480 x 720); CSS scales
   the canvas to fit the viewport.
   ============================================================ */
(function (TR) {
  'use strict';

  const CONST = {
    WIDTH: 480,
    HEIGHT: 720,
    ROAD_LEFT: 90,
    ROAD_RIGHT: 390,
    LANES: 3,
    LANE_WIDTH: 100,
    laneCenter: function (index) {
      return 90 + 50 + index * 100; // 140, 240, 340
    }
  };

  const MIN_SPEED = 150;      // px/s of road scroll while braking
  const MAX_NORMAL_SPEED = 430;
  const MAX_NITRO_SPEED = 610;
  const NITRO_DRAIN = 36;     // energy units per second
  const NITRO_RECHARGE = 6.5; // energy units per second
  const OIL_DURATION = 2.2;   // seconds of reduced grip

  class Player {
    constructor() {
      this.w = 46;
      this.h = 82;
      this.reset();
    }

    reset() {
      this.x = CONST.laneCenter(1);
      this.y = 588;
      this.vx = 0;
      this.speed = 235;
      this.tilt = 0;
      this.nitro = 100;
      this.nitroActive = false;
      this.oilTimer = 0;
      this.oilCooldown = 0;
      this.elapsed = 0;
      this.scraping = false;
      this.wobble = 0;
    }

    get bounds() {
      return { x: this.x - this.w / 2, y: this.y - this.h / 2, w: this.w, h: this.h };
    }

    /** Speed as an arcade-style km/h readout. */
    get kmh() {
      return Math.round(this.speed * 0.45);
    }

    /** 0..1 ratio used for engine audio and speed effects. */
    get speedRatio() {
      return Math.max(0, Math.min(1, (this.speed - MIN_SPEED) / (MAX_NITRO_SPEED - MIN_SPEED)));
    }

    addNitro(amount) {
      this.nitro = Math.min(100, this.nitro + amount);
    }

    applyOil() {
      this.oilTimer = OIL_DURATION;
      this.oilCooldown = 1.2;
      this.vx += (Math.random() < 0.5 ? -1 : 1) * 90;
    }

    /**
     * Update driving physics. Returns true on the frame nitro starts
     * so the game can play the activation sound.
     */
    update(dt, input, difficulty) {
      this.elapsed += dt;
      if (this.oilTimer > 0) this.oilTimer = Math.max(0, this.oilTimer - dt);
      if (this.oilCooldown > 0) this.oilCooldown = Math.max(0, this.oilCooldown - dt);

      // Nitro requires a small reserve to engage, then drains until empty.
      const wasActive = this.nitroActive;
      const wantsNitro = input.isDown('nitro');
      if (wantsNitro && this.nitro > (wasActive ? 0 : 8)) {
        this.nitroActive = true;
        this.nitro = Math.max(0, this.nitro - NITRO_DRAIN * dt);
        if (this.nitro === 0) this.nitroActive = false;
      } else {
        this.nitroActive = false;
        this.nitro = Math.min(100, this.nitro + NITRO_RECHARGE * dt);
      }
      const nitroStarted = this.nitroActive && !wasActive;

      // Forward speed: gradually faster cruise as difficulty climbs,
      // plus player gas/brake and nitro override.
      const cruise = Math.min(345, 225 + (difficulty - 1) * 38);
      let targetSpeed = cruise;
      if (input.isDown('up')) targetSpeed = Math.min(MAX_NORMAL_SPEED, cruise + 105);
      if (input.isDown('down')) targetSpeed = MIN_SPEED;
      if (this.nitroActive) targetSpeed = Math.min(MAX_NITRO_SPEED, Math.max(targetSpeed, 540) + (input.isDown('up') ? 70 : 0));

      const accel = this.nitroActive ? 950 : (input.isDown('down') ? 560 : 330);
      const delta = targetSpeed - this.speed;
      this.speed += Math.sign(delta) * Math.min(Math.abs(delta), accel * dt);

      // Lateral steering with momentum; oil dramatically lowers grip.
      const oily = this.oilTimer > 0;
      const direction = (input.isDown('right') ? 1 : 0) - (input.isDown('left') ? 1 : 0);
      const steerAccel = oily ? 1250 : (this.nitroActive ? 2650 : 2250);
      const grip = oily ? 1.6 : 9.5;

      this.vx += direction * steerAccel * dt;
      if (oily) {
        // Unpredictable slide while on oil.
        this.vx += Math.sin(this.elapsed * 7.1) * 260 * dt;
      }
      this.vx *= Math.exp(-grip * dt);

      const maxVx = oily ? 380 : (this.nitroActive ? 360 : 300);
      this.vx = Math.max(-maxVx, Math.min(maxVx, this.vx));
      this.x += this.vx * dt;

      // Keep the car on the asphalt; hitting the edge scrubs sideways speed.
      const minX = CONST.ROAD_LEFT + this.w / 2 + 6;
      const maxX = CONST.ROAD_RIGHT - this.w / 2 - 6;
      this.scraping = this.x < minX || this.x > maxX;
      if (this.scraping) {
        this.x = Math.max(minX, Math.min(maxX, this.x));
        this.vx *= -0.15;
      }

      // Visual body lean + oil wobble.
      const targetTilt = (this.vx / 300) * 0.24 + (oily ? Math.sin(this.elapsed * 16) * 0.09 : 0);
      this.tilt += (targetTilt - this.tilt) * Math.min(1, dt * 12);
      this.wobble = oily ? Math.sin(this.elapsed * 14) * 3 : 0;

      return nitroStarted;
    }

    /** Retro pixel-style top-down race car. */
    render(ctx, time) {
      const w = this.w;
      const h = this.h;
      const bob = Math.sin(time * 18) * 0.7;

      ctx.save();
      ctx.translate(this.x + this.wobble, this.y + bob);
      ctx.rotate(this.tilt);

      // Ground shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
      ctx.fillRect(-w / 2 - 4, -h / 2 + 9, w + 8, h + 2);

      // Nitro exhaust jets (rear = bottom of the car)
      if (this.nitroActive) {
        const flicker = 14 + Math.random() * 22;
        ctx.fillStyle = '#ff7b1c';
        ctx.fillRect(-13, h / 2 - 2, 9, flicker);
        ctx.fillRect(4, h / 2 - 2, 9, flicker);
        ctx.fillStyle = '#fff3a1';
        ctx.fillRect(-11, h / 2 - 2, 5, flicker * 0.65);
        ctx.fillRect(6, h / 2 - 2, 5, flicker * 0.65);
      }

      // Tires
      ctx.fillStyle = '#12121d';
      ctx.fillRect(-w / 2 - 4, -h / 2 + 12, 8, 17);
      ctx.fillRect(w / 2 - 4, -h / 2 + 12, 8, 17);
      ctx.fillRect(-w / 2 - 4, h / 2 - 30, 8, 18);
      ctx.fillRect(w / 2 - 4, h / 2 - 30, 8, 18);

      // Main body (bright candy red with darker edge)
      ctx.fillStyle = '#8e1224';
      ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.fillStyle = '#ff3549';
      ctx.fillRect(-w / 2 + 2, -h / 2 + 2, w - 4, h - 4);

      // Hood highlight and twin racing stripes
      ctx.fillStyle = '#ff7b47';
      ctx.fillRect(-w / 2 + 4, -h / 2 + 4, w - 8, 22);
      ctx.fillStyle = '#ffe14d';
      ctx.fillRect(-7, -h / 2 + 2, 5, h - 4);
      ctx.fillRect(2, -h / 2 + 2, 5, h - 4);

      // Cockpit / windshield
      ctx.fillStyle = '#161d3a';
      ctx.fillRect(-w / 2 + 7, -h / 2 + 25, w - 14, 34);
      ctx.fillStyle = '#48d8ff';
      ctx.fillRect(-w / 2 + 9, -h / 2 + 27, w - 18, 12);
      ctx.fillStyle = '#1e6f9c';
      ctx.fillRect(-w / 2 + 9, -h / 2 + 48, w - 18, 9);

      // Rear spoiler
      ctx.fillStyle = '#1b1b2e';
      ctx.fillRect(-w / 2 - 2, h / 2 - 12, w + 4, 7);
      ctx.fillStyle = '#ffe14d';
      ctx.fillRect(-w / 2 + 2, h / 2 - 11, 8, 5);
      ctx.fillRect(w / 2 - 10, h / 2 - 11, 8, 5);

      // Headlights and tail lights
      ctx.fillStyle = '#fff8c4';
      ctx.fillRect(-w / 2 + 4, -h / 2 + 1, 9, 5);
      ctx.fillRect(w / 2 - 13, -h / 2 + 1, 9, 5);
      ctx.fillStyle = this.nitroActive ? '#ff2a55' : '#c4182c';
      ctx.fillRect(-w / 2 + 4, h / 2 - 5, 10, 4);
      ctx.fillRect(w / 2 - 14, h / 2 - 5, 10, 4);

      // Oil sheen indicator
      if (this.oilTimer > 0) {
        ctx.fillStyle = 'rgba(160, 90, 255, 0.28)';
        ctx.fillRect(-w / 2 - 2, -h / 2, w + 4, h);
      }

      ctx.restore();
    }
  }

  TR.CONST = CONST;
  TR.Player = Player;
})(window.TurboRush = window.TurboRush || {});
