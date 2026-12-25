# Pixel Pitch

A retro, top-down arcade football game that runs in the browser. Up to four people can play at once, using any mix of keyboard and gamepads, on the same team or against each other.

**▶ [Play it in your browser](https://zsombornagy.github.io/retro-football/)** · [What's new](CHANGELOG.md)

| Title | Everyone picks their own team |
| --- | --- |
| ![Title screen](docs/title.png) | ![Three players picking their teams](docs/players.png) |
| **In play, with button hints** | **Goal!** |
| ![Match in progress](docs/match.png) | ![Goal celebration](docs/goal.png) |
| **Full time, with match stats** | **Practice mode** |
| ![Full-time result with match stats](docs/stats.png) | ![Practice mode kick-off](docs/practice.png) |

## Features

- **Fast arcade football.** It's 11-a-side on a scrolling pitch with tiny pixel players, and **aftertouch** to bend, lift or dip the ball after you kick it.
- **Two control layouts.** Modern controls take their cues from today's console football games: assisted passing with a target marker, through balls, finesse shots, sprint with stamina, a standing tackle, chasing the ball, calling for runs and teammate pressing. The classic layout does it all with two buttons.
- **Local multiplayer for 1-4 players.** The keyboard splits into two control sets (WASD and the arrow keys), and any number of gamepads can join. First each person picks Home, Away or "not playing", then each side picks its own team at the same time. You can play solo vs the CPU, brother vs brother, co-op vs the CPU, or 2v2.
- **Easy to pick up.** Button hints at the bottom of the screen name each player's own keys or pad buttons and change with the situation. Passes go to feet, chipped balls can't be snatched out of the air by opponents, each person's arrow and radar dot are in their team's shirt colour (a second person on the same team gets a clearly different colour, and with more than one person the arrows say P1, P2), arrows at every kick-off and a glowing goal on the radar show which way you attack, a marker always shows who the change-player button will switch to, and a throw-in or corner that goes straight back out over its own line is simply taken again.
- **Set pieces with options.** At throw-ins and corners, tap for a short one, hold for a long throw or a cross, or call a teammate over for a quick short pass. A ball that goes out keeps rolling, then is thrown back to the taker.
- **A referee, fouls and cards.** The referee runs around following play, goes over to fouls and holds up the card. Sliding into a player without getting the ball, or from behind, is a foul: a free kick, or a penalty in the box. Free kicks and penalties have an aim line. Fouls from behind are often a yellow, bringing down someone clean through on goal can be a red, and a second yellow is a red too. A sent-off player leaves, and the team plays on with ten.
- **CPU opponents with three difficulty levels.** Teammates run into space, press, slide-tackle, cross from the wing and make keeper saves (and fumbles). The CPU is tuned to feel fair: a sprinting person is faster than any CPU player, and the CPU gets fewer goes at taking the ball off you.
- **Full match flow.** Kick-offs, throw-ins, corners, goal kicks, free kicks, penalties, added time at the end of each half (more after goals, and the referee lets an attack in the box finish), half time with a change of ends, and a full-time result screen.
- **Match stats.** Possession, shots, shots on target, passes and pass accuracy, tackles won, corners, fouls and cards, with the goal scorers and their minutes. They are on the pause screen and the full-time screen.
- **Practice mode.** Your team against nobody but a keeper, with no clock and the button hints always on. The ball always comes back to you, so you can try every control in peace.
- **Commentators.** Two commentators talk through the match using the browser's text-to-speech. They name players on the ball and call passes, crosses, through balls, shots, headers, saves, goals with the scorer and what it means for the score, the clock and possession. Lines carry a mood (an excited, drawn-out "Goal!", a deflated miss) using pitch and speed, big moments are shared between the two voices, lines that can't be said in time are dropped rather than said late, and quiet spells get chat and about 60 jokes. Every kind of line is dealt like a shuffled deck, so nothing repeats until the rest have been used, and no joke is told twice in a match. What they say can also be shown as subtitles, above the button hints. The script lives in `src/game/audio/commentary/lines.ts`. Commentary and subtitles can each be switched off in Options.
- **Made-up sponsors** like Byte Burger, Turbo Socks and Noodle Net on the advertising boards, with a half-time "brought to you by" spot.
- **Eight fictional clubs** with their own kits (stripes, hoops, halves, sashes). Kits are switched automatically when two teams clash. Each club has a fixed squad of eleven made-up players, and each player always looks the same.
- **Retro visuals with some polish.** Outlined pixel players with run, slide, dive and celebration animations, a mowed pitch with worn goalmouths, a crowd that jumps when you score, plus grass flying off kicks, ball trails, net ripples, confetti, camera flashes and screen shake.
- **Original chiptune music.** A menu theme and a full-time fanfare, played by a small step sequencer (two pulse-wave voices, a triangle bass and noise drums). It can be switched off separately from the sound effects.
- **No asset files.** Every sprite is drawn in code, the pixel font is a hand-made 3×5 bitmap, and all music and sound (kicks, whistle, crowd) is synthesised with the Web Audio API.
- **Lightweight.** About 50 KB gzipped with no runtime dependencies. It renders at 320×240 and scales up with crisp pixels, so it runs well on older laptops.

## Tested and balanced by simulation

The football simulation is pure and deterministic: it advances in exact 1/60 s steps, takes all its randomness from a seeded generator, and never touches the browser. So whole matches can be played headlessly, over a thousand times faster than real time, through exactly the same code you play in the browser. That is how the game is tested and tuned:

- **Balance is tuned from measurements, not by feel alone.** `npm run docs:charts` plays 24 seeded CPU-vs-CPU matches per difficulty level and measures them. It redraws the charts below and rewrites the table in this README. When fouls arrived, for example, the first version gave about 10 fouls and 0.8 red cards a match. A few measured tuning passes brought that to about 6 fouls, 2 yellows and a red every third match.
- **Balance is guarded in CI.** `tests/balance.test.ts` fails if the harder levels stop defending better than the easy one, or if matches drift towards no goals, shooting galleries or too many fouls.
- **Playtest complaints become tests.** Each problem from real playtesting, such as throw-ins going straight back out or a pass the receiver couldn't reach, is set up as a scripted situation and checked, so it stays fixed.
- **Same seed, same match.** A test replays a match from its seed and checks it comes out identical, which is also the foundation for replays or online play later.

<!-- balance:start -->
| Per match (24 seeded matches per level) | EASY | NORMAL | HARD |
| --- | ---: | ---: | ---: |
| Goals | 4.1 | 3.5 | 2.2 |
| Shots | 19.5 | 14.2 | 8.5 |
| Saves | 12.4 | 9.6 | 5.6 |
| Passes (completed) | 48 (62%) | 65 (61%) | 93 (62%) |
| Fouls | 3.0 | 6.5 | 10.1 |
| Cards | 0.9 | 1.8 | 2.6 |
| Penalties | 0.2 | 0.3 | 0.1 |

A full 4-minute match (14,400 simulation steps) runs headlessly in about 132 ms, roughly 1,800 times faster than real time.
<!-- balance:end -->

<p align="center">
  <img src="docs/chart-levels.svg" alt="Shots, saves and goals per match by CPU level" width="400">
  <img src="docs/chart-shots.svg" alt="Shot map of the attacking half with goals highlighted" width="400">
</p>

Harder CPUs defend better: they tackle sooner and keepers save more, so both sides create fewer chances. Tackling sooner also means more fouls. They keep the ball better too, with almost twice as many passes as on easy. Most goals come from inside the box and in front of goal, which is what you'd hope to see.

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
- **Without the ball:** hold pass to chase the ball automatically. Use lob for a standing tackle, shoot for a slide, and switch to change player: a small hollow arrow with the button's name marks who you'd switch to. Switching works even mid-slide, and the game won't switch you straight back. On a gamepad, flick the right stick towards the teammate you want. Hold finesse to get a teammate pressing too.
- **Sprint** is faster than any CPU player, but it uses up energy (the bar under your player), which comes back when you stop sprinting. Every player has their own energy, so switching to a teammate gives you fresh legs.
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
npm run docs:charts  # regenerate the charts in docs/ from simulated matches
npm run build    # production build into dist/
```

## How it works

Pixel Pitch is about 6,800 lines of TypeScript with no runtime dependencies. It is built in layers so that it can grow into a bigger game: a small game-agnostic **engine**, a football **simulation** that knows nothing about screens or speakers, and **presentation** (rendering, sound, commentary) that only listens to what the simulation reports.

### Architecture

```mermaid
flowchart TB
  subgraph app["app/ · ties it together"]
    direction LR
    App["App<br/>settings, scene director"] --> Scenes["scenes/<br/>title · controllers · team select<br/>options · how-to · match · result"]
  end
  subgraph game["game/ · football"]
    direction TB
    subgraph sim["sim/ · the rules (pure, deterministic)"]
      Match["Match<br/>step()"]
    end
    AI["ai/<br/>CPU players and keepers"]
    Control["control/<br/>people: schemes, switching, set pieces"]
    Render["render/<br/>stadium, sprites, camera,<br/>effects, banner, HUD"]
    Audio["audio/<br/>sfx, tunes, commentary"]
    Match -- "calls each step" --> AI
    Match -- "calls each step" --> Control
    Match -. "MatchEvents" .-> Render
    Match -. "MatchEvents" .-> Audio
  end
  subgraph engine["engine/ · not football-specific"]
    direction LR
    E1["input"] ~~~ E2["loop · scene"] ~~~ E3["audio · sequencer · speech"] ~~~ E4["font · canvas · rng · math"]
  end
  data["data/<br/>teams, squads, sponsors"]
  app --> game
  game --> engine
  game --> data
  app --> engine
```

The arrows are enforced: `tests/architecture.test.ts` reads every source file and fails if a folder imports from a layer it shouldn't, or if the simulation touches `window`, `document`, audio, speech or `Math.random`.

| Layer | Folder | Knows about | Job |
| --- | --- | --- | --- |
| Engine | `src/engine/` | nothing else | Fixed-step loop, scenes with fades, input devices, Web Audio synth, chiptune sequencer, two-voice speech, bitmap font, seeded RNG |
| Data | `src/data/` | engine | Eight fictional clubs, kit-clash logic, fixed squads (names and looks), sponsors |
| Simulation | `src/game/sim/` | ai, control, data, engine | The rules of football. One `Match` object, advanced by `step(dt)` |
| AI | `src/game/ai/` | sim | What CPU players do each step |
| Control | `src/game/control/` | sim | What people's buttons do: modern and classic schemes |
| Render | `src/game/render/` | sim (read only) | Draws a `Match`; turns events into effects |
| Audio | `src/game/audio/` | sim (read only) | Turns events into sound effects and commentary |
| App | `src/app/` | everything | Menus, settings, wiring a match to its renderer and sound |

### Source layout

```
src/
  main.ts                 boots the canvas, audio unlock and the game loop
  engine/
    loop.ts               fixed 60 Hz timestep with a render callback per frame
    scene.ts              Scene interface + SceneDirector (fade out, swap, fade in)
    input.ts              keyboard sets + Gamepad API → uniform Device (held/pressed/released)
    audio.ts              Web Audio context, master gain, tone/noise helpers
    sequencer.ts          text-notated chiptune player, scheduled ahead on the audio clock
    speech.ts             two text-to-speech voices with moods and priorities; never late
    font.ts  canvas.ts  rng.ts  math.ts
  data/                   teams.ts (kits, clash check)  squads.ts (names, looks)  sponsors.ts
  game/
    config.ts             view size, pitch geometry, physics constants
    sim/
      match.ts            Match: state, step order, event queue (on/emit)
      events.ts           every MatchEvent, as a typed union
      stats.ts            match stats, built from events (possession, shots, passes…)
      tuning.ts           all gameplay numbers: CPU levels, formation, sprint, aftertouch…
      ball.ts  ball-physics.ts     the 2.5D ball and its per-step update
      player.ts  human.ts          Player, Team, and Human (a person steering a player)
      movement.ts         run speeds, acceleration, separation, dribbling
      kicks.ts  passing.ts         every way to kick the ball, and pass targeting
      touches.ts          first touch, headers, keeper handling, tackles and steals
      referee.ts          ball out of play, goals, chances
      restarts.ts  flow.ts         set pieces (ball thrown back), kick-offs, added time, half time, full time
      fouls.ts            fouls from slide tackles, cards, send-offs, free kicks and penalties
      official.ts         the referee as a figure on the pitch: follows play, shows cards
    ai/                   index (mode select), outfield, keeper, positioning, set-pieces
    control/              schemes, modern, classic, keymaps, human-control, switching, set-pieces
    render/               match-renderer (the passes), stadium, sprites, actors, camera,
                          effects, markers, banner, hud
    audio/                sfx, tunes, match-sounds, commentary/ (commentator, decks, lines)
  app/
    app.ts  settings.ts  ui.ts  stats-panel.ts  subtitles.ts
    scenes/               title, controllers, teamselect, options, howto, match, result
tests/                    simulations, playtest scenarios, controls, commentary, architecture
scripts/charts.mjs        regenerates the charts below from headless matches
```

### The frame

The browser calls `requestAnimationFrame` at whatever rate the display runs. `engine/loop.ts` turns that into a **fixed 60 Hz simulation**: it adds up elapsed time and runs as many 1/60 s steps as fit (capped, so a backgrounded tab doesn't fast-forward), then renders once.

```mermaid
sequenceDiagram
  autonumber
  participant RAF as requestAnimationFrame
  participant GL as engine/loop
  participant In as Input
  participant App as App → MatchScene
  participant M as Match
  participant L as listeners<br/>(renderer, sounds, commentary)
  RAF->>GL: frame (dt varies)
  loop while accumulated ≥ 1/60 s
    GL->>In: poll() — keys & pads → Devices
    GL->>App: update(1/60)
    App->>M: step(1/60)
    M->>M: humans → clock → chasers → restart →<br/>players (AI) → ball → touches → referee → flow
    M-->>L: flush queued MatchEvents
  end
  GL->>App: render(dt)
  App->>L: renderer.draw(match)
```

Because the simulation only ever advances in exact 1/60 s steps and draws all randomness from a seeded generator (`Match.rng`), **the same seed and the same inputs replay the same match**. The tests rely on this, and it is the foundation for replays, online play or "watch the CPU" demos later.

Inside `Match.step()` the order matters, and is written out in one place:

| # | System | File | What it does |
| -: | --- | --- | --- |
| 1 | People | `control/human-control.ts` | Sprint and stamina, the change-player button and right-stick flick (whatever the player is doing) |
| 2 | Clock, stats | `sim/match.ts` | The clock runs in play and during set pieces, not at kick-offs; possession is counted |
| 3 | Retake window | `sim/restarts.ts` | A throw-in or corner that goes straight back out over its own line is taken again |
| 4 | Chasers | `ai/positioning.ts` | Picks the one player per team who goes for the ball |
| 5 | Set piece | `sim/restarts.ts` | Walks the taker to the spot, keeps opponents back, lets the CPU take it |
| 6 | Players | `sim/movement.ts` → `ai/`, `control/` | CPU decisions or a person's stick and buttons, then acceleration towards each player's desired velocity. Slide tackles may foul (`sim/fouls.ts`) |
| 6b | Send-offs, referee | `sim/fouls.ts`, `sim/official.ts` | Red-carded players leave; the referee moves |
| 7 | Ball | `sim/ball-physics.ts` | Aftertouch, curl, flight, bounces |
| 8 | Touches | `sim/touches.ts` | Who gets the ball, headers, saves, tackles |
| 9 | Referee | `sim/referee.ts` | Out of play, goals, near misses |
| 10 | Auto switch | `control/switching.ts` | Hands each person the right player |
| 11 | Flow | `sim/flow.ts` | Celebrations, the added-time board, half time, full time |
| 12 | Events | `sim/match.ts` | Delivers this step's events to listeners |

### Match flow

```mermaid
stateDiagram-v2
  direction LR
  [*] --> restart: kick-off
  restart --> play: set piece taken
  play --> restart: ball out of play<br/>(throw-in, corner, goal kick)
  play --> goal: ball crosses the line
  goal --> restart: after 3 s, kick-off<br/>for the team that conceded
  play --> break: 45 min + added time
  restart --> break: 45 min + added time
  break --> restart: half time, ends swapped
  break --> [*]: full time (phase "over")
```

The phase lives on `Match.phase`. Restarts are kick-offs, throw-ins, corners, goal kicks, free kicks and penalties. At a penalty everyone but the taker and the keeper waits outside the box. At 45 minutes the fourth official's board goes up (`addedtime`): one to three minutes, plus one per goal in the half, a little more in the second half. The clock reads `45+1'`, and the whistle waits up to a minute and a half of match time while the ball is live in a penalty area.

In **practice** (`MatchConfig.practice`) the away side is only a keeper and there is no clock. Restarts the keeper-only side can't take go to the home side instead.

 A `restart` carries its type (kick-off, throw-in, corner, goal kick), the team, the spot and the taker. A person on that team takes it with their buttons, and the CPU takes it after a short think (`ai/set-pieces.ts`).

### Events: how the simulation talks to everything else

The simulation never plays a sound or draws a particle. It **emits events**, and anything interested subscribes:

```ts
const stop = match.on((e) => {
  if (e.type === 'goal') console.log(`${e.team.data.name} scored`);
});
```

Events are queued during a step and delivered together at the end of it, so a listener always sees a consistent world. `sim/events.ts` defines them as one TypeScript union, so each listener gets exact types for every field:

| Group | Events |
| --- | --- |
| Ball contact | `kick` `bounce` `deflect` `post` `challenge` `tackle` `save` |
| Play by play | `possess` `pass` `through` `lob` `shot` `header` `chance` `miss` `call` `foul` |
| Match flow | `kickoff` `restart` `retake` `goal` `addedtime` `halftime` `fulltime` |

```mermaid
flowchart TB
  M((Match)) -- events --> S["MatchSounds<br/>kick thud, whistle,<br/>crowd roar"]
  M -- events --> E["Effects<br/>grass, net ripple,<br/>shake, confetti"]
  M -- events --> B["Banner<br/>GOAL! · THROW-IN · HALF TIME"]
  M -- events --> C["Commentary<br/>two voices"]
  M -- events --> T["Tests and the<br/>chart script"]
```

Adding a feature like a replay buffer or achievements is a new listener, and the simulation doesn't change. Match stats work the same way, but they are kept on the match itself (`sim/stats.ts`, fed from `emit`) so the pause and result screens and the tests can all read them.

### The ball

The ball is 2.5D: a position on the pitch plus a **height `z`**. In the air it falls under gravity (600 px/s²) with light air drag, and on landing it keeps 45% of its vertical speed. On the grass it rolls with exponential friction. It is drawn raised by `z` above a shadow that stays on the ground, which is all it takes to read as height. The crossbar is a real height check: a shot over 20 px high misses.

<p align="center"><img src="docs/chart-lob.svg" alt="Height of a lobbed ball over distance, for lobs aimed 100, 200 and 300 px away" width="400"></p>

A lob is solved backwards from where it should land. `lobTo()` picks a launch speed upwards from the distance, works out the flight time, and sets the forward speed so that, after air drag, the ball comes down on target. While a chipped ball is in the air, only the intended receiver can trap it, so opponents standing under its path can't pluck it out.

After a person kicks the ball, they have half a second of **aftertouch**: steering sideways bends it, and steering forwards or backwards lifts or dips it. Finesse shots get a sideways **curl** for a short time instead.

### Players, people and the CPU

Every player has a **desired velocity**, and movement accelerates them towards it. Whoever is deciding, a person's stick or the CPU, only ever sets that desired velocity, faces a direction and maybe kicks. Movement, separation and dribbling are then the same for everyone, so people and CPU obey the same physics.

**People** (`control/`). Each `Human` wraps an input device and steers one player at a time. Moving, switching and running onto passes are shared. What the buttons do comes from a pluggable **`ControlScheme`**:

```ts
interface ControlScheme {               // abridged, see control/schemes.ts
  id: SchemeId;
  keyboard: readonly KeyboardSet[];      // which keys make up each keyboard player
  primary: { button: Button; name: string };
  sprint(d: Device): boolean;
  chase(d: Device): boolean;
  act(m: Match, h: Human, p: Player, dt: number): void;   // the buttons, in play
  onReceive(m: Match, h: Human, p: Player): void;         // first-time kicks
  hint(m: Match, h: Human, label: (b: Button) => string): string;  // on-screen help
}
```

A third scheme, say one-button for small children, is a new file and a line in `SCHEMES`. The hints, menus and keyboard layout all follow it.

**Input.** Every keyboard set and gamepad becomes the same `Device`: a stick (`x`, `y`, plus `rx`, `ry` for the right stick) and eight buttons (`a b x y lb rb rt start`), each with `held`, `pressed` (this step) and `released` (this step) flags. Game code never knows whether it is talking to a keyboard or a pad. Button names on screen come from the device itself, so a hint reads "SPACE" for one person and "A" for another.

**The CPU** (`ai/`). Each outfield player is in one of a few modes, checked in order:

```mermaid
flowchart LR
  A{On the ball?} -- yes --> D["dribble · pass · shoot · cross<br/>(outfield.ts)"]
  A -- no --> B{Set piece?}
  B -- yes --> P["take up set-piece position"]
  B -- no --> C{Team's chaser,<br/>or pressing?}
  C -- yes --> CH["go for the ball"]
  C -- no --> R{Asked to<br/>make a run?}
  R -- yes --> RUN["sprint in behind"]
  R -- no --> F["hold a formation slot<br/>that shifts with play"]
```

The keeper has his own logic: he stays on the line between the ball and his goal, dives at shots, rushes out at loose balls and dribblers in the box, then throws or kicks it out. Difficulty never adds special cases. It only changes the numbers in a `CpuProfile` (speed, shot accuracy, steal chance, slide rate, keeper skill, reaction time, how often to pass, how hard to swerve). A person's CPU teammates use their own helpful profile, whatever the opponent's level.

### Balance, measured

Difficulty only changes the numbers in a `CpuProfile`, and those numbers are tuned by playing headless matches and counting. The measurements, charts and the CI guardrails are in [Tested and balanced by simulation](#tested-and-balanced-by-simulation) near the top.

### Rendering

The game draws into a **320×240 canvas** and CSS scales it up by a whole number with nearest-neighbour filtering, which keeps the pixels crisp. All art is generated in code at start-up. There are no image files.

- **The stadium** (`render/stadium.ts`) is painted once, pixel by pixel, into canvases the size of the whole ground: mown stripes, worn goalmouths, line markings, sponsor boards and stands. The crowd version comes in two frames, sitting and cheering. A fixed-seed RNG scatters the fans, so the stadium looks the same every time. Each frame then copies only the part under the camera, which is a single `drawImage` call however detailed the art is.
- **Players** (`render/sprites.ts`) are drawn into 22×24 canvases from the kit colours, skin and hair, given a dark outline, and cached by key. That covers four facings, a four-frame run cycle, and holding, sliding, lunging (standing tackle), diving and cheering poses for every kit. Sprites for the teams on the pitch are warmed up before kick-off.

<p align="center"><img src="docs/render/sprites.png" alt="Sprite sheet: run cycles in four directions, other poses, keepers and all eight kits" width="552"></p>

- **The camera** (`render/camera.ts`) eases towards a point a little ahead of the ball, raised by its height, and stops at the edge of the stadium. It belongs to the renderer, so the simulation never knows what is on screen.

Each frame is built in **eight named passes**. Any pass can be switched off at runtime (`app.renderer.layers.delete('crowd')` in the dev console), which is how the pictures below were made:

| 1. Stadium | 2. + Crowd | 3. + Shadows |
| --- | --- | --- |
| ![Stadium only](docs/render/1-stadium.png) | ![With the crowd](docs/render/2-crowd.png) | ![With shadows](docs/render/3-shadows.png) |
| **4. + Actors** | **5. + Effects and markers** | **6. + HUD** |
| ![With players, ball and goals](docs/render/4-actors.png) | ![With effects and markers](docs/render/5-markers.png) | ![The finished frame](docs/render/6-hud.png) |

| Pass | Layer | What is drawn | How |
| -: | --- | --- | --- |
| 1 | `stadium` | Pitch, markings, boards, stands | One `drawImage` from the pre-rendered ground |
| 2 | `crowd` | Fans, jumping during a goal | Same, from the sitting or cheering crowd canvas |
| 3 | `shadows` | Player and ball shadows | Drawn before anything stands on them; the ball's shadow stays on the grass while the ball flies |
| 4 | `actors` | Players, ball, both goals | **Painter's algorithm:** sorted by `y` and drawn back to front. The far goal sorts behind everyone, and the near goal's frame in front |
| 5 | `effects` | Grass kicked up, ball trail, net ripple, camera flashes | Particles spawned from events, with their own RNG so they never change the match |
| 6 | `markers` | Arrow over each person's player, pass target ring, set-piece aim | Read from `Human` state |
| 7 | `confetti` | Goal confetti | Screen-space, over the world |
| 8 | `hud` | Scoreboard, clock, radar, player name, banner, button hints | Screen-space, fixed position |

Screen shake is applied by offsetting the camera origin, so every world pass shakes together and the HUD stays still.

<p align="center"><img src="docs/goal.png" alt="A goal: the banner, confetti, net ripple and cheering crowd" width="480"></p>

### Sound and commentary

- **Sound effects** (`game/audio/sfx.ts`) are synthesised on the fly with the Web Audio API: filtered noise for the crowd bed and kicks, and short tones for the whistle and menus. `MatchSounds` listens to match events and plays them, with the crowd getting louder as the ball nears either goal.
- **Music** is written as text, one bar per string (`"E5 - . G5 …"`), with a chord per bar. The sequencer (`engine/sequencer.ts`) compiles this into notes, derives a bass line and arpeggio from the chords, and schedules everything slightly ahead on the audio clock for sample-accurate timing.
- **Commentary** (`game/audio/commentary/`) listens to events and picks lines from shuffled decks, so nothing repeats until the rest of the deck has been used. Lines carry a mood (excited, calm, deflated), which `engine/speech.ts` turns into pitch and rate for two browser voices. Lines also carry a priority. Nothing is ever queued behind other talk: a new sequence either cuts in (a goal over anything; action over chat or a long-running sequence) or is dropped, and a line that couldn't start within 1.5 s is skipped. That way speech never falls behind the play. When the browser has only one voice, as is common on Windows, the two commentators get clearly different pitch and pace. Options shows which voices are in use. The whole script is in `lines.ts`. The design (priorities, shelf lives, attack gating, cooldowns, the debug log) and notes on moving to recorded voice-over are in [docs/commentary.md](docs/commentary.md).

### Testing

`npm test` runs about 130 tests in a few seconds with no browser:

- **Whole matches.** CPU-vs-CPU and button-mashing four-player matches run to full time. They check the score stays realistic, positions stay finite, ends swap at half time and every person keeps a distinct player.
- **Determinism.** The same seed gives an identical match, and a different seed gives a different one.
- **Playtest scenarios.** Each complaint from real playtesting is set up as a scripted situation and checked. Examples: a chipped pass over an opponent, a receiver holding the stick the wrong way, an attacker walking the ball at the keeper, and throw-ins going straight out.
- **Controls.** Modern pass assist, sprint and per-player stamina, changing player mid-slide, standing tackles, finesse shots and calling for a throw-in.
- **Match flow and data.** Added time, stats that add up, fixed squads with unique made-up names, and practice mode (the ball always comes back, the match never ends).
- **Commentary script.** Every placeholder in every line is one the commentators can fill.
- **Balance.** Seeded CPU matches at each level, checked against the tuned ranges (see [Tested and balanced by simulation](#tested-and-balanced-by-simulation)).
- **Architecture.** The layer rules above.

### Extending it

| To add… | Touch |
| --- | --- |
| A team | `data/teams.ts` (kit colours and pattern; clashes are handled) and its eleven in `data/squads.ts` |
| A CPU difficulty | a `CpuProfile` in `sim/tuning.ts` |
| A control scheme | a new `control/*.ts` implementing `ControlScheme`, listed in `SCHEMES` |
| A new event (e.g. fouls) | `sim/events.ts`, emit it from the sim, react in sounds, commentary or effects |
| A render effect | `render/effects.ts` `onEvent`, or a new pass in `match-renderer.ts` |
| A screen | a `Scene` in `app/scenes/`, reached with `app.go(...)` |
| A stat | `sim/stats.ts` `record()`, and a row in `app/stats-panel.ts` |
| Replays, achievements | a `match.on(...)` listener |

## Deploying

The included GitHub Actions workflow tests, builds and publishes the game to GitHub Pages on every push to `main`. The title screen's top-right corner shows the version, the commit it was built from and the build date (for example `V0.9.0 e0b060a 2026-12-11`). Compare it with the latest commit to check you're playing the newest build. Each push that changes the game bumps the version in `package.json` and adds an entry to [CHANGELOG.md](CHANGELOG.md). The game reads that file at build time for its WHAT'S NEW page. The pause menu shows it too. To enable it, go to **Settings → Pages → Build and deployment** and set the source to **GitHub Actions**.

## Built with AI

I built this as a personal project together with an AI coding assistant, [Claude Code](https://claude.com/claude-code). I set the direction: a game in the style of the classic top-down 16-bit football games, for my kids to play alone or together on an old laptop, with any mix of controllers. I also tested and steered it from there. The AI wrote most of the code and used headless match simulations and browser screenshots to check its work.

## License

[MIT](LICENSE)
