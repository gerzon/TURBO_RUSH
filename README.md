# TURBO RUSH

A retro arcade top-down racing game built with HTML5 Canvas, CSS3, and vanilla JavaScript — no build step, dependencies, or internet connection required.

## Run

Open `index.html` directly in any modern web browser (works from `file://`).

## Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Steer | `←` / `→` or `A` / `D` | Left / Right buttons |
| Accelerate / Brake | `↑` / `↓` or `W` / `S` | ▲ / ▼ buttons |
| Nitro boost | `Space` | NITRO button |
| Pause / Resume | `P` or `Esc` | Pause button in HUD |
| Start / Restart | `Enter` | On-screen buttons |

## Gameplay

- Dodge traffic cars, trucks, road barriers and oil slicks on a 3-lane endless highway.
- Cars, trucks and barriers end the run; oil slicks temporarily reduce steering grip.
- Collect gold coins (+150 pts) and nitro canisters (+38% energy), and skim past traffic for near-miss bonuses (+50 pts).
- Nitro drains while boosting and recharges gradually when released.
- Distance, score, coins, high score, and sound preference are saved in LocalStorage.
- The game auto-pauses when the browser tab becomes inactive.

## Structure

```
index.html
css/style.css
js/game.js       — main loop, state machine, rules, canvas scenery/HUD rendering
js/player.js     — car physics, nitro, oil handling, player rendering
js/obstacles.js  — spawning, entity rendering, collision detection (TR.Collision)
js/input.js      — keyboard & multi-touch input
js/audio.js      — Web Audio API procedural sound effects
js/storage.js    — LocalStorage high score & settings
assets/images/   — optional sprite assets (art is drawn procedurally)
assets/sounds/   — optional audio assets (sound is synthesized procedurally)
```
# TURBO_RUSH
