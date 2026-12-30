/* ============================================================
   storage.js — Persistent high score & settings (LocalStorage)
   All access is wrapped so private browsing / blocked storage
   never breaks gameplay.
   ============================================================ */
(function (TR) {
  'use strict';

  const KEY_HIGH_SCORE = 'turboRush.highScore';
  const KEY_SETTINGS = 'turboRush.settings';
  const DEFAULT_SETTINGS = { sound: true };

  class Storage {
    getHighScore() {
      try {
        const value = parseInt(window.localStorage.getItem(KEY_HIGH_SCORE), 10);
        return Number.isFinite(value) && value > 0 ? value : 0;
      } catch (err) {
        return 0;
      }
    }

    setHighScore(score) {
      const value = Math.max(0, Math.floor(score));
      try {
        window.localStorage.setItem(KEY_HIGH_SCORE, String(value));
      } catch (err) {
        /* Storage unavailable — high score simply won't persist. */
      }
      return value;
    }

    getSettings() {
      try {
        const raw = window.localStorage.getItem(KEY_SETTINGS);
        return Object.assign({}, DEFAULT_SETTINGS, raw ? JSON.parse(raw) : {});
      } catch (err) {
        return Object.assign({}, DEFAULT_SETTINGS);
      }
    }

    setSettings(partial) {
      const settings = Object.assign({}, this.getSettings(), partial);
      try {
        window.localStorage.setItem(KEY_SETTINGS, JSON.stringify(settings));
      } catch (err) {
        /* Ignore storage errors. */
      }
      return settings;
    }
  }

  TR.Storage = Storage;
})(window.TurboRush = window.TurboRush || {});
