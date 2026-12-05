# Pixel Pitch

A retro, top-down arcade football game that runs in the browser. Up to four people can play at once, using any mix of keyboard and gamepads, on the same team or against each other.

**▶ [Play it in your browser](https://zsombornagy.github.io/retro-football/)**

| Title | Who's playing? |
| --- | --- |
| ![Title screen](docs/title.png) | ![Four players picking sides](docs/players.png) |
| **In play** | **Goal!** |
| ![Match in progress](docs/match.png) | ![Goal celebration](docs/goal.png) |

## Features

- **Fast arcade football.** It's 11-a-side on a scrolling pitch with tiny pixel players, one-button passing and shooting, and **aftertouch** to bend, lift or dip the ball after you kick it.
- **Local multiplayer for 1-4 players.** The keyboard splits into two control sets (WASD and the arrow keys), and any number of gamepads can join. Each person picks Home, Away or "not playing", so you can play solo vs the CPU, brother vs brother, co-op vs the CPU, or 2v2.
- **CPU opponents with three difficulty levels.** Teammates run into space, press, slide-tackle, cross from the wing and make keeper saves (and fumbles).
- **Full match flow.** Kick-offs, throw-ins, corners, goal kicks, half time with a change of ends, and a full-time result screen.
- **Eight fictional clubs** with their own kits (stripes, hoops, halves, sashes). Kits are switched automatically when two teams clash.
- **Retro visuals with some polish.** Outlined pixel players with run, slide, dive and celebration animations, a mowed pitch with worn goalmouths, a crowd that jumps when you score, plus grass flying off kicks, ball trails, net ripples, confetti, camera flashes and screen shake.
- **Original chiptune music.** A menu theme and a full-time fanfare, played by a small step sequencer (two pulse-wave voices, a triangle bass and noise drums). It can be switched off separately from the sound effects.
- **No asset files.** Every sprite is drawn in code, the pixel font is a hand-made 3×5 bitmap, and all music and sound (kicks, whistle, crowd) is synthesised with the Web Audio API.
- **Lightweight.** About 24 KB gzipped with no runtime dependencies. It renders at 320×240 and scales up with crisp pixels, so it runs well on older laptops.

## Controls

|              | Keys WASD   | Keys Arrows | Gamepad      |
| ------------ | ----------- | ----------- | ------------ |
| Move         | W A S D     | Arrow keys  | Stick / D-pad |
| Kick         | Space / F   | Enter / L   | A            |
| Switch / Lob | Shift / G   | R-Shift / K | B            |
| Pause        | Esc         | Esc         | Start        |

- **With the ball:** tap kick to pass to the teammate you're facing. Hold kick to shoot, and hold longer to hit it harder. Switch/Lob chips the ball, or crosses it from the wing.
- **Aftertouch:** right after a kick, steer sideways to bend the ball. Pull back to lift it and push forward to keep it low.
- **Without the ball:** kick does a sliding tackle, and Switch jumps to the player nearest the ball.
- `M` mutes. `F11` goes full screen.

Gamepads show up once you press a button on them, which is a browser security rule.

## Running locally

```bash
npm install
npm run dev      # start a dev server with hot reload
npm test         # headless match simulations
npm run build    # production build into dist/
```

## How it works

```
src/
  core/      engine bits: constants, input (keyboard + Gamepad API), synth sound effects,
             chiptune music sequencer, bitmap font
  data/      fictional teams and kit-clash logic
  game/
    entities.ts  Player, Team, Human (a controller steering a player), Ball physics
    match.ts     rules and match flow: possession, tackles, set pieces, goals, human control
    ai.ts        CPU decisions for outfield players, goalkeepers and set pieces
    sprites.ts   procedural player sprites, outlined and cached as tiny canvases
    effects.ts   particles, confetti, net ripple and screen shake (visual only)
    render.ts    pre-rendered stadium, draw order, HUD and radar
  scenes/    title, how-to, setup, controller assignment, match, result
tests/       headless full-match simulations
```

A few design notes:

- **Fixed timestep.** The simulation runs at 60 steps/s no matter the display refresh rate, so the game plays the same on any machine. That also lets the tests run whole matches headlessly in about a second.
- **2.5D ball.** The ball has a height (`z`) with gravity, bounces, air drag and rolling friction. It is drawn above its shadow, and the crossbar is a real height check.
- **Generic devices.** Every input source becomes the same `Device` shape, so the game never cares whether a player is on a keyboard or a pad.
- **Effects are listeners.** The match emits events (kick, tackle, post, save, goal) and the renderer turns them into effects. The simulation never depends on what's drawn, so tests run without a screen.
- **Music as text.** Tunes are written one bar per line, as note names in eighth notes, and compiled into note events that are scheduled slightly ahead on the Web Audio clock.
- **Simple, readable AI.** Each CPU player either chases the ball, carries it, or holds a formation slot that shifts with play. Difficulty only changes a handful of tuning numbers (speed, shot accuracy, tackle success, keeper skill, reaction time).
- **Balance with tests.** CPU-vs-CPU simulations check that matches finish and that scores stay realistic. The tuning numbers were adjusted using statistics gathered from those runs.

## Deploying

The included GitHub Actions workflow tests, builds and publishes the game to GitHub Pages on every push to `main`. To enable it, go to **Settings → Pages → Build and deployment** and set the source to **GitHub Actions**.

## Built with AI

I built this as a personal project together with an AI coding assistant, [Claude Code](https://claude.com/claude-code). I set the direction: a game in the style of the classic top-down 16-bit football games, for my kids to play alone or together on an old laptop, with any mix of controllers. I also tested and steered it from there. The AI wrote most of the code and used headless match simulations and browser screenshots to check its work.

## License

[MIT](LICENSE)
