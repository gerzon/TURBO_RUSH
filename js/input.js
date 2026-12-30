/* ============================================================
   input.js — Keyboard + multi-touch input handling
   Produces a small action vocabulary:
     left, right, up, down, nitro (held)
     pause, confirm (single-press)
   ============================================================ */
(function (TR) {
  'use strict';

  const KEY_MAP = {
    ArrowLeft: 'left',
    KeyA: 'left',
    ArrowRight: 'right',
    KeyD: 'right',
    ArrowUp: 'up',
    KeyW: 'up',
    ArrowDown: 'down',
    KeyS: 'down',
    Space: 'nitro',
    Escape: 'pause',
    KeyP: 'pause',
    Enter: 'confirm',
    NumpadEnter: 'confirm'
  };

  const PREVENT_DEFAULT_KEYS = new Set([
    'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'
  ]);

  class Input {
    constructor() {
      this.activeKeys = new Set();
      this.heldKeys = new Set();
      this.pressed = new Set();
      this.activePointers = new Map(); // pointerId -> control action
      this.heldTouch = new Set();
      this.onFirstInteraction = null;
      this.bindKeyboard();
      this.bindTouchControls();
    }

    bindKeyboard() {
      window.addEventListener('keydown', function (e) {
        const action = KEY_MAP[e.code];
        if (PREVENT_DEFAULT_KEYS.has(e.code)) e.preventDefault();
        if (!action) return;
        if (this.onFirstInteraction) this.onFirstInteraction();

        if (!this.activeKeys.has(e.code)) {
          this.activeKeys.add(e.code);
          if (!e.repeat) this.pressed.add(action);
        }
        this.syncKeyActions();
      }.bind(this), { passive: false });

      window.addEventListener('keyup', function (e) {
        if (!KEY_MAP[e.code]) return;
        this.activeKeys.delete(e.code);
        this.syncKeyActions();
      }.bind(this));

      // Never leave a key stuck down when focus leaves the page.
      window.addEventListener('blur', function () {
        this.clear();
      }.bind(this));
    }

    syncKeyActions() {
      this.heldKeys.clear();
      this.activeKeys.forEach(function (code) {
        this.heldKeys.add(KEY_MAP[code]);
      }, this);
    }

    bindTouchControls() {
      const controls = document.querySelectorAll('[data-control]');
      controls.forEach(function (button) {
        const action = button.getAttribute('data-control');

        const release = function (e) {
          if (this.activePointers.has(e.pointerId)) {
            this.activePointers.delete(e.pointerId);
            this.syncTouchActions();
          }
        }.bind(this);

        button.addEventListener('pointerdown', function (e) {
          e.preventDefault();
          if (this.onFirstInteraction) this.onFirstInteraction();
          this.activePointers.set(e.pointerId, action);
          this.pressed.add(action);
          button.classList.add('pressed');
          if (button.setPointerCapture) {
            try { button.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
          }
          this.syncTouchActions();
        }.bind(this), { passive: false });

        button.addEventListener('pointerup', function (e) {
          button.classList.remove('pressed');
          release(e);
        }.bind(this));

        button.addEventListener('pointercancel', function (e) {
          button.classList.remove('pressed');
          release(e);
        }.bind(this));

        button.addEventListener('lostpointercapture', function (e) {
          button.classList.remove('pressed');
          release(e);
        }.bind(this));

        button.addEventListener('contextmenu', function (e) {
          e.preventDefault();
        }.bind(this));
      }, this);
    }

    syncTouchActions() {
      this.heldTouch.clear();
      this.activePointers.forEach(function (action) {
        this.heldTouch.add(action);
      }, this);

      // Clear visual pressed state on buttons without an active pointer.
      document.querySelectorAll('[data-control].pressed').forEach(function (button) {
        let stillPressed = false;
        this.activePointers.forEach(function (action) {
          if (action === button.getAttribute('data-control')) stillPressed = true;
        });
        if (!stillPressed) button.classList.remove('pressed');
      }, this);
    }

    isDown(action) {
      return this.heldKeys.has(action) || this.heldTouch.has(action);
    }

    /** Returns true once for a press; consumed so it can't retrigger. */
    consume(action) {
      if (this.pressed.has(action)) {
        this.pressed.delete(action);
        return true;
      }
      return false;
    }

    /** Called at the end of every game frame to discard stale presses. */
    endFrame() {
      this.pressed.clear();
    }

    /** Clear all held inputs (pause, blur, state changes). */
    clear() {
      this.activeKeys.clear();
      this.heldKeys.clear();
      this.pressed.clear();
      this.activePointers.clear();
      this.heldTouch.clear();
      document.querySelectorAll('[data-control].pressed').forEach(function (button) {
        button.classList.remove('pressed');
      });
    }
  }

  TR.Input = Input;
})(window.TurboRush = window.TurboRush || {});
