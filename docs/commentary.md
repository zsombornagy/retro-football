# Commentary: design notes

How Pixel Pitch's commentators decide what to say and when, what we learned from how big football games do it, and where it could go next (recorded voice-over).

The code lives in `src/game/audio/commentary/` (what to say) and `src/engine/speech.ts` (when to say it, and saying it). The script is `lines.ts`.

## The core idea

Commentary is a **scheduling** problem more than a writing one. The match changes every fraction of a second, and a line is only worth saying while it is still true. "Great defending" said just after a goal goes in is not just late, it's wrong. So the system's job is to keep a coherent, up-to-date story while the state keeps changing.

The commercial games work the same way, as far as public sources show (see below). The simulation reports meaningful events and the match state. A commentary layer picks lines that fit, and a scheduler decides whether each one plays now, cuts in, or is thrown away.

```mermaid
flowchart LR
  S[Match events + state] --> C[Commentator<br/>pick a line that fits]
  H[Decks, cooldowns] --> C
  I[Is an attack on?] --> C
  C --> Q[Speaker<br/>cut in / drop / skip]
  Q --> V[Voice<br/>browser TTS today]
```

## What we do

**Events, not guesses.** The commentator only listens to the match's typed events (`shot`, `save`, `tackle`, `goal`…) and reads the match state. It never infers anything from what's on screen. If the simulation can't tell whether something was remarkable, the commentary shouldn't claim it was.

**Priorities.** Every sequence has one:

| Priority | What | Examples |
| -: | --- | --- |
| 3 | Big moments | goals, woodwork, half time, full time, the welcome |
| 2 | Action | shots, saves, through balls, chances, crosses, added time |
| 1 | Clock and minor calls | minute calls, corners, headers, tackles |
| 0 | Routine and chat | possession calls, passes, filler, jokes |

**Never late.** Nothing waits behind other talk. A new sequence either cuts in or is dropped:

- Priority 3 cuts in over anything below 3. Priorities 1 and 2 cut in over chat below them.
- Action (2 or more) also cuts in when the current talk has gone on for over 2.5 s. A goal's lines only give way to another big moment.
- Everything else is dropped.

**Handing over, not cutting off.** When a sequence cuts in, it starts with the commentator who *wasn't* talking, so it sounds like the partner jumping in. Browser speech can only say one line at a time, so they can't truly talk over each other. That needs audio files (see below). Chat that gives way to an attack finishes its sentence first, and only the rest of it is dropped. After a cut, the next line waits 120 ms, because some browsers silently drop a line spoken straight after a cancel. That was one cause of the commentary going quiet for no reason.

**Every line has a shelf life.** If a line can't start in time it is skipped. Play-by-play goes stale fast (`MAX_AGE` in `commentator.ts`): a shot call lasts 0.6 s, a corner 2.5 s, everything else 1.5 s.

**Follow-ups must still be true.** In a sequence ("Great save!" → "That keeper is having a great game"), each later line is checked just before it starts. It's skipped if a goal has gone in since, or, for chat, if an attack has started.

**No chat during attacks.** While the ball is in the final third of the team that has it, filler, jokes and minute calls are stopped and held back. Play-by-play carries on. This is the simple version of FIFA's "intensity" filter.

**Variety.**

- Every kind of line is a shuffled deck, and no line repeats until the rest of its deck is used. Jokes are never told twice in a match.
- A player isn't named again in routine calls (possession, passes, tackles…) within 6 match seconds. A name-free line is used instead, or nothing.
- Chat topics with a "fact" in them (stats, possession, tactics) rest for 60 match seconds between mentions. The sponsor rests for 150, and every mention counts: the welcome, half time and chat.

**Moods.** Each line carries a mood (calm, tense, excited, scream, sad), which becomes pitch, speed and volume. Two voices take turns. When the browser has only one voice (common on Windows), the two commentators get clearly different pitch and pace.

**Subtitles.** The speaker records the line it is saying (`Speaker.caption`). The match screen shows it like a film subtitle: lead voice in white, co-commentator in pale yellow. Each line stays up long enough to read even if the voice is quick, and room is always kept below it for each person's button hints, so it never covers them. It can be switched off in Options.

**Debugging.** In development builds every decision goes to the browser console at the "Verbose" level. Each entry is a SAY, CUT, DROP or SKIP, with the reason and the match clock:

```
[commentary 10'] SAY   p2 v0 "Denied by Bramwick!"
[commentary 10'] DROP  p1 "Ten minutes gone." (busy with p2)
[commentary 12'] SKIP  "That keeper is having a great game." (no longer true)
[commentary 14'] CUT   chat (attack building)
```

When the commentary says something odd, this log shows which rule let it through.

## What the big games do

This section summarises a research write-up on EA's FIFA / FC and Konami's PES / eFootball (December 2026). That write-up's sources weren't independently checked, so treat the details as indicative.

- **A decision layer between game and speech.** FIFA's audio director described a "commentary AI": many small context rules ("in this situation say this, never that"), with no hard-wired script. Bad combinations found in playtesting become new rules.
- **Intensity gating.** FIFA shares an intensity value with the crowd audio. As it rises, analysis and small talk are shut off, and they open up again when play calms down.
- **Priority, interrupt, resume.** Konami patents describe events with priorities. Shots and goals interrupt analysis. An interrupted line only resumes if nothing since contradicts it ("they're defending well" is dropped if they conceded).
- **Queue entries expire.** A "he's through!" is worth a few hundred milliseconds; analysis can wait seconds.
- **Repetition is managed at several levels:** the exact recording, the topic, the player's name, sentence shape, and which speaker.
- **Play-by-play and colour.** Play-by-play is short, urgent and lead-voiced. Colour (analysis) is longer, can wait and can be interrupted. Two-voice exchanges are recorded as response pairs, and the reply is conditional too.
- **Recorded audio, assembled.** PES moved from whole recorded sentences to stitching fragments together. Player names are recorded in several intensities (neutral, attack, shot, goal…), and each language gets its own set of rules and lines.
- **AI voices are used offline, not live.** EA FC 26 used an authorised AI recreation of a commentator's voice to generate player names, and FC 27 ships an AI-recreated John Motson. Both are generated during production. No shipped football game is known to generate commentary with a language model during the match: the delay and the risk of saying something wrong are the obstacles.
- **Tooling matters as much as the selector.** Konami and EA both stress commentary debugging tools.

## Not done (yet), on purpose

- **Resuming interrupted lines.** It's odd with text-to-speech, and our lines are short. If we get longer analysis pieces, add a per-line "may resume" flag and a check that the line is still true.
- **A scoring function over candidates.** Decks plus filters do the job at our size. Worth it if lines get many conditions.
- **Live generated commentary.** Too slow and too hard to control, for the reasons above.

## Towards recorded voice-over (e.g. ElevenLabs)

The plan is to be happy with the script and timing first, then swap the voice. The split already supports that:

- `Speaker` is the only thing that makes sound. A VO speaker would keep the same `speak(lines, priority, chat)` / `interruptChat` / `stop` interface, and the same lifetime, validity and cut-in rules, but play audio clips instead of TTS.
- **Generate clips ahead of time, not live.** Every line in `lines.ts` × mood × voice becomes a file, looked up by line text (or an id). Lines with placeholders need either:
  - stitching: `[Bramwick, shot intensity] + ["has a go!"]`. Names would be recorded per mood (neutral, attack, shot, goal), and the joins need care so pitch and energy don't jump; or
  - pre-rendering whole lines per player for the most common calls. There are 88 players, so it's feasible for short lines like "{player} shoots!".
- Scores, team names and minute calls are a small closed set, so they can be pre-rendered in full.
- Preload what's likely next: goal calls, today's 22 names, set-piece calls. Keep the rest compressed and load it on demand.
- Real clip lengths replace the speaker's current guesses at how long a line takes. That makes the cut-in and shelf-life rules exact.
- With audio clips the two commentators can overlap: the interrupting voice starts while the other fades out over a few hundred milliseconds, as on TV.
