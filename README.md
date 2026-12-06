# Pixel Pitch

A retro, top-down arcade football game that runs in the browser. Up to four people can play at once, using any mix of keyboard and gamepads, on the same team or against each other.

**▶ [Play it in your browser](https://zsombornagy.github.io/retro-football/)**

| Title | Everyone picks their own team |
| --- | --- |
| ![Title screen](docs/title.png) | ![Three players picking their teams](docs/players.png) |
| **In play, with button hints** | **Goal!** |
| ![Match in progress](docs/match.png) | ![Goal celebration](docs/goal.png) |

## Features

- **Fast arcade football.** It's 11-a-side on a scrolling pitch with tiny pixel players, and **aftertouch** to bend, lift or dip the ball after you kick it.
- **Two control layouts.** Modern controls take their cues from today's console football games: assisted passing with a target marker, through balls, finesse shots, sprint with stamina, a standing tackle, chasing the ball, calling for runs and teammate pressing. The classic layout does it all with two buttons.
- **Local multiplayer for 1-4 players.** The keyboard splits into two control sets (WASD and the arrow keys), and any number of gamepads can join. First each person picks Home, Away or "not playing", then each side picks its own team at the same time. You can play solo vs the CPU, brother vs brother, co-op vs the CPU, or 2v2.
- **Easy to pick up.** Button hints at the bottom of the screen name each player's own keys or pad buttons and change with the situation. Passes go to feet, chipped balls can't be snatched out of the air by opponents, and a throw-in or corner that goes straight out is simply taken again.
- **Set pieces with options.** At throw-ins and corners, tap for a short one, hold for a long throw or a cross, or call a teammate over for a quick short pass.
- **CPU opponents with three difficulty levels.** Teammates run into space, press, slide-tackle, cross from the wing and make keeper saves (and fumbles). The CPU is tuned to feel fair: a sprinting person is faster than any CPU player, and the CPU gets fewer goes at taking the ball off you.
- **Full match flow.** Kick-offs, throw-ins, corners, goal kicks, half time with a change of ends, and a full-time result screen.
- **Commentators.** Two commentators talk through the match using the browser's text-to-speech. They name players on the ball and call passes, crosses, through balls, shots, headers, saves, goals with the scorer and what it means for the score, the clock and possession. Lines carry a mood (an excited, drawn-out "Goal!", a deflated miss) using pitch and speed, big moments are shared between the two voices, and quiet spells get chat and about 60 jokes. Every kind of line is dealt like a shuffled deck, so nothing repeats until the rest have been used, and no joke is told twice in a match. The script lives in `src/core/commentary-lines.ts`. Commentary can be switched off in Options.
- **Made-up sponsors** like Byte Burger, Turbo Socks and Noodle Net on the advertising boards, with a half-time "brought to you by" spot.
- **Eight fictional clubs** with their own kits (stripes, hoops, halves, sashes). Kits are switched automatically when two teams clash.
- **Retro visuals with some polish.** Outlined pixel players with run, slide, dive and celebration animations, a mowed pitch with worn goalmouths, a crowd that jumps when you score, plus grass flying off kicks, ball trails, net ripples, confetti, camera flashes and screen shake.
- **Original chiptune music.** A menu theme and a full-time fanfare, played by a small step sequencer (two pulse-wave voices, a triangle bass and noise drums). It can be switched off separately from the sound effects.
- **No asset files.** Every sprite is drawn in code, the pixel font is a hand-made 3×5 bitmap, and all music and sound (kicks, whistle, crowd) is synthesised with the Web Audio API.
- **Lightweight.** About 40 KB gzipped with no runtime dependencies. It renders at 320×240 and scales up with crisp pixels, so it runs well on older laptops.

## Controls

There are two layouts, chosen in **Options**. **Modern** (the default) works like today's console football games. **Classic** uses just two buttons.

**Modern**

|                     | Keys WASD | Keys Arrows | Gamepad |
| ------------------- | --------- | ----------- | ------- |
| Move                | W A S D   | Arrow keys  | Left stick |
| Pass / hold: chase  | Space     | `.` or Enter | A |
| Shoot / slide       | E         | `/`         | X |
| Lob, cross / tackle | Q         | `,`         | B |
| Through ball        | R         | L           | Y |
| Switch / make a run | F         | K           | LB |
| Finesse / team press | C        | J           | RB |
| Sprint              | Left Shift | Right Shift | RT |
| Pause               | Esc       | Esc         | Start |

- **Passing has aim assist:** the pass goes to the teammate nearest where you point, and a ring shows who that is. Hold to add pace.
- **Shooting:** hold shoot for power. Hold finesse while shooting to curl it into the far corner.
- **Through ball:** played into space ahead of a teammate, who runs on to it. **Make a run** sends a forward in behind.
- **Without the ball:** hold pass to chase the ball automatically. Use lob for a standing tackle, shoot for a slide, and switch to change player. On a gamepad, flick the right stick towards the teammate you want. Hold finesse to get a teammate pressing too.
- **Sprint** is faster than any CPU player, but it uses up energy (the bar under your player), which comes back when you stop sprinting.
- **First-time kicks:** press pass or shoot just before the ball reaches you.

**Classic**

|              | Keys WASD   | Keys Arrows | Gamepad      |
| ------------ | ----------- | ----------- | ------------ |
| Move         | W A S D     | Arrow keys  | Stick / D-pad |
| Kick         | Space / F   | Enter / L   | A            |
| Switch       | Shift / G   | R-Shift / K | B            |
| Sprint       | -           | -           | RT           |

- **With the ball:** tap kick to pass to the teammate you're facing. Hold kick to shoot, and hold longer to hit it harder. Switch plays a high ball, or a cross from the wing.
- **Without the ball:** run into the ball to take it. Kick does a sliding tackle, and Switch jumps to the player nearest the ball.
- **Throw-ins and corners:** tap kick for a short one, hold for a long throw or a cross, and press Switch to call a teammate over.

**Both:** right after a kick, steer sideways to bend the ball (aftertouch). Button hints at the bottom of the screen show your own keys for whatever is happening. `M` mutes and `F11` goes full screen.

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
             chiptune music sequencer, text-to-speech commentary, bitmap font
  data/      fictional teams and player names, kit-clash logic and made-up sponsors
  game/
    entities.ts  Player, Team, Human (a controller steering a player), Ball physics
    match.ts     rules and match flow: possession, tackles, set pieces, goals, human control
    ai.ts        CPU decisions for outfield players, goalkeepers and set pieces
    sprites.ts   procedural player sprites, outlined and cached as tiny canvases
    effects.ts   particles, confetti, net ripple and screen shake (visual only)
    render.ts    pre-rendered stadium, draw order, HUD and radar
  scenes/    title, how-to, options, who's playing, team select, match, result
tests/       headless full-match simulations
```

A few design notes:

- **Fixed timestep.** The simulation runs at 60 steps/s no matter the display refresh rate, so the game plays the same on any machine. That also lets the tests run whole matches headlessly in about a second.
- **2.5D ball.** The ball has a height (`z`) with gravity, bounces, air drag and rolling friction. It is drawn above its shadow, and the crossbar is a real height check.
- **Generic devices.** Every input source becomes the same `Device` shape, so the game never cares whether a player is on a keyboard or a pad.
- **Effects are listeners.** The match emits events (kick, tackle, post, save, goal, half time and so on). The renderer turns them into effects and the commentators turn them into speech. The simulation never depends on either, so tests run without a screen or speakers.
- **Music as text.** Tunes are written one bar per line, as note names in eighth notes, and compiled into note events that are scheduled slightly ahead on the Web Audio clock.
- **Simple, readable AI.** Each CPU player either chases the ball, carries it, or holds a formation slot that shifts with play. Difficulty only changes a handful of tuning numbers (speed, shot accuracy, tackle success, keeper skill, reaction time).
- **Balance with tests.** CPU-vs-CPU simulations check that matches finish and that scores stay realistic. The tuning numbers were adjusted using statistics gathered from those runs.
- **Playtest feedback as tests.** Each complaint from real playtesters (kids) became a scripted scenario. Examples: a chipped pass over an opponent, a receiver holding the stick the wrong way, an attacker walking the ball at the keeper, and a throw-in going straight out.

## Deploying

The included GitHub Actions workflow tests, builds and publishes the game to GitHub Pages on every push to `main`. The title screen's top-right corner shows the version, the commit it was built from and the build date (for example `V0.4.0 7433a2f 2026-12-06`). Compare it with the latest commit to check you're playing the newest build. The pause menu shows it too. To enable it, go to **Settings → Pages → Build and deployment** and set the source to **GitHub Actions**.

## Built with AI

I built this as a personal project together with an AI coding assistant, [Claude Code](https://claude.com/claude-code). I set the direction: a game in the style of the classic top-down 16-bit football games, for my kids to play alone or together on an old laptop, with any mix of controllers. I also tested and steered it from there. The AI wrote most of the code and used headless match simulations and browser screenshots to check its work.

## License

[MIT](LICENSE)
