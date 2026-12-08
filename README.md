# Tiny Room — Reactive Roommate

A botanical lo-fi apartment in a single HTML file: procedural PixBuf pixel art,
a Web Audio synthesizer (only the three records are real `.mp3` files), an
isometric room you can rearrange, and a roommate who keeps a routine and
remembers what you moved.

Open `index.html` and press **Get Started**. No build step, no dependencies.

## Multiplayer (no backend)

Two to six people can share the same flat over WebRTC.

1. Click **MULTIPLAYER** in the HUD and hit **New Code** — you become the host.
2. Share the invite link (or the 4-character room code).
3. Friends open the link and walk into your apartment.

Everything is peer-to-peer: PeerJS is used only for the handshake (three public
STUN servers, no TURN, no server of ours), and the host relays for guests.
Furniture edits, the roommate's reactions, emotes and chat all travel the wire.

### Motion: 16 Hz, and why it stops stuttering

A walk is a continuous line, so a packet per tile is a slideshow. While you are
walking (or dancing) `tickPlayer()` streams a compact `{ t:'pos', fx, fy, dir,
pose, frame, dance }` every `MP_POS_INTERVAL` — 0.06 s, 16 Hz, two decimals of
a tile — and *immediately* whenever something a viewer can see switches
(facing, pose, which dance). Standing still is one heartbeat a second
(`MP_POS_IDLE`), which is all a peer needs to know you are still in the room.

On the receiving end nothing snaps. Every visitor keeps two positions:
`netX/netY` (the last thing the wire said) and `renderX/renderY` (what is
drawn), and `tickVisitors()` eases the second towards the first every frame
with `alpha = 1 − exp(−MP_POS_LERP · dt)` — ~0.23 at 60 fps, ~0.42 at 30 fps,
the *same* curve on every machine, because the formula is framerate-free. The
sprite, the nametag, the pair glow and the clickable hit box all read
`renderX/renderY`, and `fx/fy` mirrors them. Only a jump larger than
`MP_POS_SNAP` (3 tiles — a respawn, a room reset) is allowed to teleport,
because gliding through a wall would look worse than the cut.

**You are the authority on your own body.** A `pos` packet that names your own
id is dropped, and `applyRoomSnapshot()` sends `msg.host` and every `peers`
entry through `applyPeerEntry()`, which skips `peer.from === selfId` and counts
the skip in `selfSkips`. A host's snapshot can therefore never drag the local
player back to where the host last saw it. A re-hello can no longer teleport
either: only the *first* `hello` places an avatar (`placeVisitor`), everything
after it just steers the target.

`pair_dance` carries the sender's `fx/fy/dir`, so a dance lands with both bodies
already in place — the partner is steered in the same packet, not on the next
round of snapshots.

### Chat (free text, both directions)

Both sides get the same composer: the **MULTIPLAYER** popover carries one under
the roster (with the recent-chat log below it), the visitor bar carries another,
and a **CHAT** chip appears in the footer while a room is open. Press **Enter**
in the room to jump into the field (never while you are typing somewhere else),
**Enter** again to send, **Escape** to drop the draft. Lines are `maxlength="80"`,
flattened (control characters and runs of whitespace) and escaped before they
reach any `innerHTML`, and the last fifteen stay in the popover log with the
sender's name.

Each line travels as `{ t: 'chat', from, id, name, mid, text }`. A guest's
message goes guest → host → every other guest *and* the host's own screen; the
host's goes straight to everybody. The sender never receives its own packet back
(the host relays with `exceptSid`) and `mid` makes a line that arrives twice
across a reconnect log once.

On screen it is a floating speech bubble over the speaker's avatar for five
seconds (`AudioEngine.playPop()` on the way in), rendered by `ChatBubble`: the
text is wrapped into at most four 24-column rows and each row is rasterised by
`PixelText`, so plain ASCII stays crisp 3x5 pixels while Spanish accents, `ñ`,
`ü`, `ç` and Chinese fall back to a real canvas font instead of `?` boxes.

**If a friend cannot connect**, a strict ad/tracker blocker (Brave Shields,
uBlock, Safari Lockdown) will block the WebRTC signalling on `*.github.io`.
Allow the domain for that tab and rejoin, or try a different network — a
symmetric NAT with no TURN relay is reported as *"Connection blocked or timed
out — check ad/tracker blockers"* after 8 seconds instead of hanging.

## Poking, grudges and the soundtrack

Poke her and it builds: the first two are amused, three and four get you a
`!?` and a warning, and the fifth is a hiss — 20 seconds where she refuses to
talk to you until you apologise or hand over a gift. Stop poking for a few
seconds and the combo resets, so the escalation is about *persistence*, not
one stray click.

In a shared flat the grudge is per person: every client keeps a score for
everybody, ranked by `annoyance − affinity/4`, and the hiss names whoever is
currently winning it. Packets carry a stamp, so a late or replayed one can
never roll a grudge back.

The music is procedural and follows the room — *chill*, *night*, *tense* and
*angry* are separate arrangements, and a mood has to hold for a couple of
seconds before it swaps, so a single poke does not jar the loop. Objects land
with a sound that matches their material (ceramic, soft, metal, wood).

## The record player

The turntable is furniture you can flip (select it, press **E**), and it is
also a second, louder little band. Three records live in `AudioEngine.VINYL_TRACKS`:

| Record | Artist | Tempo | Key | The hook (four bars, 64 sixteenths) |
|---|---|---|---|---|
| About You | The 1975 | 96 | D major | Dmaj7 Bm7 Gmaj7 A6 — the vocal chorus "*Do you think I have forgotten...*": F#5 · F#5 · E5 · D5 · · · A4 · B4 · D5 · / E5 · · D5 · · B4(6) / the same line again on Gmaj7 / E5 · · F#5 · · D5(8) — "*...gotten about you*", `dreamy` (wide chorus stack, sine octave, late vibrato) |
| To the Bone | Pamungkas | 78 | F major | Fmaj7 C/E Dm7 Bbmaj7 — the chorus "*Have I ever told you / I want you to the bone*", every syllable pushed off the beat: · · C5 · C5 · B4 · A4 · G4 · A4(4) / · · A4 · G4 · F4 · G4 · A4 · G4(4) / · · F4 · G4 · A4 · C5 · D5 · C5 · A4 · / G4 · · F4 · · G4 · F4(6), `rhodes` (bell tine over a warm chorus body) |
| Robbers | The 1975 | 99 | E major | E B C#m7 A — the clean-guitar riff in eighths, then the vocal: E5 · B4 · G#4 · B4 · D#5 · B4 · G#4 · B4 · / D#5 · B4 · F#4 · B4 · C#5 · B4 · F#4 · B4 · / G#5 · · F#5 · · E5(4) B4(4) / G#5 · · F#5 · · E5(6) — "*now everybody's dead*", ringing into the echo, `pluck` (chorus pick with sine harmonics) |

**Three files, three fallbacks.** Each sleeve names its own record (`src`), and
the audio you hear is that file, streamed straight from the repo:

| Sleeve | File |
|---|---|
| About You | `assets/about-you.mp3` |
| To the Bone | `assets/to-the-bone.mp3` |
| Robbers | `assets/robbers.mp3` |

`startVinylAudio()` keeps one `HTMLAudioElement` per sleeve (`preload='auto'`,
`crossOrigin='anonymous'`), seeks it to whatever is left of the side
(`currentTime = (durationMs − remainingMs) / 1000`, so a guest joining
mid-side lands on the same second as the host) and plays it at
`VINYL_AUDIO_VOLUME` (0.85), with a 140 ms needle whisper at `VINYL_NEEDLE`
(0.006 — under a hundredth of full scale) underneath. Nothing about the file
goes through the Web Audio graph, so muting (**SND**) parks the element itself:
`setEnabled(false)` mutes it and stops it at once, and unmuting starts the same
side again from the clock. It never throws and never leaves the room silent — a
404 or a codec the browser refuses marks that `src` for the session and a
blocked autoplay is retried on the next gesture (`unlock()`), and either way
`scheduleVinyl()` stops keeping quiet so the synthesized arrangement below
finishes the side. `assets/.gitkeep` keeps the folder tracked; the three
filenames above are exactly what the crate asks for.

Everything else is synthesized: each track also carries a lead sheet written in
note names (`chords[]`, `bass[]`, `lead[]`, `voice`) and `AudioEngine.noteHz()`
resolves the names to Hz once per sheet. The grid is sixteen sixteenths to the
bar — `VINYL_BAR_STEPS` 16, `VINYL_STEPS` 64 for the hook, one step =
`(60 / bpm) / 4` seconds — and `lead[]` is written the way the line is played: a
flat run of the bar's sixteen tokens where a note name is an onset and `0` is a
real rest, with `['A4', 4]` for a note held four sixteenths (an eighth note is
therefore a name held two steps with a rest beside it, an eighth-note riff is a
name on every other token). That keeps the real melody — the exact pitches and
their rhythm — instead of flattening it into slow even quarter notes. The hooks
are transcribed bar by bar: 20 notes for *About You* (F#5 · F#5 · E5 · D5, then
the long B4, the same line again on Gmaj7 and the whole bar of D5 under
"-bout you"), 23 for *To the Bone* (the pushed · · C5 · C5 · B4 · A4 · G4
attack, the C/E answer, the climb to D5, the "to the bone" fall home on F4) and
23 for *Robbers* (the eight-eighth riff, its answer from B, then G#5 F#5 E5 B4
and G#5 F#5 E5 for "now everybody's dead"). A hold fills the steps after it, so
every bar still adds up to sixteen sixteenths, and no note ever spills across a
bar line.

Every sheet is two layers plus a groove: the chord on `pad` and the hook on
`leadPeak`, seven times louder. The pad is struck at the top of the bar and
restated as a short strummed hit every `pulse` steps (`pulseGain`, `strum`
spreads the chord's tones) — an eighth-note pulse for *About You*, one per beat
for the other two — over a warm driving bass (the written root on every
`bassSteps` entry, held `bassHold` steps: eighth notes for *About You* and
*Robbers*, a syncopated 1 · 4 · 1 · 4 for *To the Bone*), a soft kick on all
four beats, a whisper of hat on the off-beats and a crisp brush on beats 2 and
4 of every sleeve (`snare`).
`AudioEngine.vinylPlan(track, step)` returns exactly what a step contains, and
`vinylStepAt()` only sounds it, so the whole groove is testable without an
`AudioContext`.

**The crate picker.** Selecting the deck (or pressing **E** on it) floats a
small sleeve card above the turntable — the same spot the painted "now playing"
card sits, so the flat stays visible and playable behind it. It lists all three
records, marks the sleeve that is spinning with a live `♪ About You · 38s`
line, and offers three ways to change it: press a sleeve, hand the choice to
the die (**🎲 Random**), or lift the needle (**⏹ Stop**). Every label is
localized (en/es/fr/zh) and one click anywhere else puts the card back on the
shelf. Flipping the deck with **E** still advances the crate
(`about-you → to-the-bone → robbers → about-you`), so two turns in a row are
never the same song, while `setVinyl(true, { trackIndex })` pins one record —
that is what the picker and a network packet both do.

**A side is as long as the song — or 45 s on the synth.** `vinylDurationMs()`
answers that question and everything reads it: `220 000` for About You once its
metadata is in (`el.duration`), the sender's `durationMs` from a packet while a
guest is still loading, and `VINYL_FALLBACK_DURATION_MS` (45 000) for the
offline synth band, which is a four-bar loop and has no end of its own.

With a real `.mp3` the element's own clock *is* the side: `tickVinyl()` sets
`remainingMs = (el.duration − el.currentTime) × 1000` every frame, so the
floating picker counts down in real time (`♪ About You · 3:42` → `0:03`), the
45-second mark passes without the needle moving, and the song plays to its
natural end. `onloadedmetadata` / `ondurationchange` fire `vinylAudioMeta()`,
which is also where a packet that arrived before the metadata (`vinylSeekMs`)
finally lands the needle on the right second — a guest joining at 1:20 of a
3:40 song never starts at the 45 s mark.

When `el.ended` fires (or the clock reaches zero) the needle lifts itself: the
`recordPlayer`'s `state` flips back to 0, the file is paused and parked at 0 s,
the room's ambient loop ramps back up over `VINYL_RESTORE` (0.8 s), the
now-playing card disappears and she says the side is over. The same
`{over:true}` snapshot goes out on the wire, so every screen agrees who lifted
it. The last two seconds are a ramp, not a cut: while `remainingMs <=
VINYL_FADE_MS` (2000) `tickVinyl()` walks the file's volume down
`VINYL_AUDIO_VOLUME × remaining / VINYL_FADE_MS` to 0 — 0.85 → 0.64 → 0.43 →
0.21 → 0.085 → silence, landing exactly on the song's last beat. Picking
another sleeve mid-song rewinds the new side to its top.

The synth band keeps the old behaviour, because it has no `ended` to listen
for: `VINYL_FALLBACK_DURATION_MS` of frame time, counted from the frame `dt`
(not a `setTimeout`), so a pause, a mid-song switch or a hidden tab never
leaves a ghost timer behind. If a file 404s mid-session the side is clamped
back to those 45 s, so the offline band cannot loop for three and a half
minutes waiting for a song that never loaded.

**She picks her own.** During her *vinyl* activity she digs through the crate
herself: `AudioEngine.randomVinylIndex()` draws a sleeve at random but never
the one that just played, she drops it for a full side, dances, and says a line
about *that* record (localized `barks.track.<id>` pools).

The record has its own signal path — `vinylBus → vinylFilter (4.2 kHz lowpass)
→ master` — so the room's mood filter never muffles it. While it spins the
ambient loop ducks to `AMBIENT_LEVEL × VINYL_DUCK ≈ 0.12` and the record steps
forward, one linear ramp each way (`VINYL_RAMP` in, `VINYL_RESTORE` out). The
synth band — the fallback, and what covers the moment a file is still buffering
— is a groove plus one voice: the chord is a low-passed triangle + sine pad at
`VINYL_PAD_GAIN` (0.05), strummed at the top of the bar and pulsed under it, the
bass is a sine sub + triangle body + a quiet octave for small speakers, and the
hook is the sleeve's own instrument at `VINYL_LEAD_GAIN` (0.36) — so the melody
sits 7.2× above the accompaniment and is unmistakable from the first second,
while `VINYL_LEVEL` (1.05) leaves headroom so the stack peaks near 0.75 and
never clips into distortion.

That hook is never a dry click. Every `VINYL_VOICES` preset is built on
`vinylChorus()`: two detuned oscillators ±`VINYL_CHORUS_CENTS` (7) around the
pitch, a `VINYL_ATTACK` 20 ms swell and a `VINYL_RELEASE` 280 ms tail, all
triangles and sines. On top of that `dreamy` adds a sine octave and a late
vibrato (the *About You* wall of sound), `rhodes` a bell tine at 2× and 3×
under a filter that closes as the note rings (*To the Bone*), and `pluck` two
sine harmonics under a filter that shuts in a blink (*Robbers*).

The shimmer is a wet ping-pong echo on the lead bus, not on the record:
`vinylLeadBus → send (VINYL_ECHO_SEND) → 1800 Hz lowpass (VINYL_ECHO_TONE) →
DelayNode(dotted eighth) → StereoPanner(-0.85)`, with each delay cross-feeding
the other at `VINYL_ECHO_FEEDBACK` (0.32) through `StereoPanner(0.85)`, so
repeats alternate hard left and hard right, one dotted eighth apart, getting
darker as they fade. A dotted eighth is `VINYL_ECHO_BEATS` (0.75) × `60 / bpm`:
0.469 s at *About You*'s 96 BPM, 0.577 s at *To the Bone*'s 78. `setVinylEcho()`
retunes both delay lines on every needle drop (nothing is rebuilt, so a record
change never clicks), and the pad, bass and kit stay dry underneath.
Surface noise is a whisper, not a hiss: one dull, narrow, looped bed
(900 Hz – 2.6 kHz) at `VINYL_CRACKLE` (0.002 — 90% below the old 0.02) plus a
single 12 ms micro-pop at `VINYL_POP` (0.008) every `VINYL_POP_EVERY` (7)
steps, so about nine ticks per four-bar hook. No sawtooths anywhere: every
voice on the record is a triangle or a sine, and the kit is one sine thump plus
two short noise brushes. A cream "Now playing: …" card
floats above the credenza with three bars that bounce on the sequencer's own
eighths; it is world-space, so it follows the turntable through moves and
rotations, and it vanishes when the needle lifts.

The furniture is the single source of truth: `AudioEngine.syncVinyl()` makes the
`recordPlayer`'s `state` start or stop the deck, so the player, the roommate's
own *vinyl* activity and a saved layout all agree. In a shared room the needle
travels too — `room_snapshot` carries `vinyl: { on, index, playing, trackIndex,
remainingMs, durationMs }` for a late joiner and a `vinyl` packet follows every
needle drop, applied with `setVinyl(on, { remote: true })` so a guest only
echoes what the host chose and picks the side up where the room already is —
both sides of the wire seek the same file to `(durationMs − remainingMs) / 1000`
(220 000 for a 3:40 song, not a hard-coded 45 000), so the host and every guest
are on the same second of the same `.mp3`, and a lift parks the guest's element
at 0 s. If the packet lands before the guest's own metadata, `vinylSeekMs`
holds the target until `onloadedmetadata` arrives and the seek is redone by the
real duration.

**The surface under a real record.** The `.mp3` plays outside the Web Audio
graph, so its surface has to be painted back in by hand rather than riding the
file: `startCrackle()` keeps one dull, narrow bed (900 Hz – 2.6 kHz) at
`VINYL_CRACKLE_GAIN` (0.018 — still under the 0.025 "never reads as static"
ceiling), one soft micro-pop at `VINYL_SURFACE_POP` (0.006) every
`VINYL_SURFACE_POP_MIN..MAX` seconds (0.8 – 2.2 s, jittered, so it never becomes
a rhythm), and `vinylNeedleLift()` ticks once at `VINYL_LIFT` (0.03) as the arm
comes off — 0.02 s, mechanical, never a click. The synth band keeps
`VINYL_CRACKLE` (0.002) instead, and `retuneCrackle()` glides the bed between
the two levels over 0.3 s, so a file that dies (or comes back) never clicks.
All of it sits behind the same `enabled` flag as the rest of the band: **SND**
takes the surface with it instantly — no pops, no foley, no tail — and unmuting
brings it back warm. Her chores have their own synthesized cues in
`AudioEngine.foley()` — `sizzle` (six dull noise ticks, never a hiss), `kettle`
(a tone climbing to pitch and letting go), `clink` (two short ceramic ticks) and
`lift` (the needle tick above) — and the last cues are kept in
`AudioEngine.foleyLog` so a muted room still knows what she was doing.

## Her day

She keeps a routine of her own. `MemorySystem.desires()` gains `dance`, `nap`,
`cook` and `eat`, and every number the day turns on lives in
`Phase2LifeSystem`, where a test (and this table) can read it instead of
guessing:

| Constant | Value | What it decides |
|---|---|---|
| `NAP_TO` | 0.85 | a nap tops her energy up to ~85%, and ends when she gets there |
| `NAP_HOURS` | 14.2–16.2, 23.0–5.4 | the afternoon and the small hours are her two rests |
| `MEAL_HOURS` | 12.2–14.2, 18.6–20.2 | lunch and dinner: something warm in the pan |
| nap trigger | energy < 0.35 | a low battery outranks the clock, any time of day |
| `PAIR_BPM` | 105 | the tempo a dance moves to when no record is on |

**Cooking** walks to the stove when a pot is already on it and to the coffee
counter otherwise (`job.station` names which), steams, sizzles (`sizzle`, a
`kettle` at the counter) and leaves the dish it plated on the surface it cooked
at (`serveDish()`), so the room looks used afterwards. **Eating** takes a chair
beside the table (or the table itself, or the sofa — `job.seat` names which),
clinks, drops her hunger by 0.58, lifts her energy by 0.14 and clears the table:
`clearDish()` carries off the dish she plated and empties whatever else was
already there. **Napping** is a full lie-down (`nap`) on the bed when she is
really spent (under 0.22 energy) and the reclined one (`recline`) on the sofa
otherwise, z z z floating up, energy climbing 0.06/s until `NAP_TO`, then a
wake-up `stretch` for 1.8 s and a line from `barks.wake`. Poking her awake is
its own kind of rude: the first tap is sleepy (`zzz`, plus a little irritation)
and the second ends the nap and stands her up cross (`barks.napPoke`).

**Dancing** outranks almost everything while a record is playing — hers or
yours — at the deck, on the rug, or on the nearest free tile, at the tempo the
record itself keeps (`AudioEngine.pairBpm()`: 96/78/99 BPM, or `PAIR_BPM`), with
notes floating up for as long as the song lasts and a `danceBeat` phase the
renderer sways on. She will not dance for somebody she is cross with: a grudge
over 0.62 irritation, or a hiss still locking her tongue, ends the dance on the
spot with `barks.danceAngry` — and `NPCAgent.weight()` drops the choice to zero,
so she never even starts one. Every job keeps its own cooldown, and the glyphs
(`note`, `note2`, `z`, `heart`, `steam`) are drawn from squares by
`Renderer.drawGlyph()` on the same particle list as the sparkles.

In a shared flat her day travels too: `npc_state` carries the kind, pose,
furniture, place and emote she is holding (and `room_snapshot` carries one for a
late joiner), and a guest plays that out for three seconds at a time instead of
deciding a routine of its own — both screens see the same girl napping on the
same bed.

## Dancing together

Two connected players can dance together. Click a visitor's avatar and the
visitor bar offers **🕺 Groovy** and **💞 Romantic**; either one walks your avatar
up beside theirs, turns the pair to face each other and starts the dance, and one
packet puts the same dance on every screen:

```
{ t: 'pair_dance', from, to, style: 'groovy' | 'romantic', active: true, name }
```

* `groovy` stands one tile apart and steps side to side (`groove`); `romantic`
  stands 0.65 of a tile apart, sways (`slowdance`) and leaves a warm rose pool
  of light at the pair's feet plus hearts over both heads.
* `pairSpot()` picks the spot on one axis (never diagonally) and the pair always
  faces each other.
* Both sides keep a `Multiplayer.pairDance` — the local one, and the mirrored
  `remote: true` copy a guest builds from the packet — and both keep throwing a
  note (or a heart) every half second in `tickPairDance()`.
* Walking away, clicking bare floor, a WASD step or **STOP DANCE** ends it for
  both: `endPairDance()` puts the poses back and sends the matching
  `{ active: false }`, so a dance never outlives the person who started it —
  including when they leave the room.

## Controls

| | |
|---|---|
| Wheel / drag | zoom, pan |
| Click | select or place, click bare floor to walk (in a room) |
| WASD / arrows | walk your avatar |
| Enter | chat with the room (Enter sends, Esc drops the draft) |
| R / E | rotate, toggle state (on the turntable: the crate picker) |
| 1–4 | decorate, chaos, observe, photo mode |
| Space | pause |
| EN / ES / FR / 中文 | switch language (footer pill or title card) |

## Languages

English, Spanish, French and Simplified Chinese are translated end to end:
the footer chips, the drawer categories and all 40 furniture names, the
roommate's status line, every dialogue pool (warm, busy, standoff, annoyed,
hiss), the time-of-day greetings, the memory echoes, the whole pill menu, the
multiplayer panel and visitor bar. One dictionary (`I18N_TEXT`) holds all four
languages and a smoke test walks the English keys to prove none of them is
missing, so a half-finished translation can never ship as a blank chip.

The chosen language lives in `localStorage` (`tiny_room_lang_v1`) and defaults
to the browser's own language. Switching repaints everything immediately — no
reload — and re-runs `HUD.anchorPanels()`. Because Spanish and French labels
are wider than the English ones, `HUD.fitRow()` measures the footer against
the viewport and shrinks the chips together rather than letting them wrap into
a second row that would cover the room and move the popovers.

Canvas text stays crisp: `PixelText` is a 3x5 bitmap font and therefore
ASCII-only, so nametags and speech bubbles with accented letters (á é í ó ú ñ
ü ç) or Chinese characters fall back to a cached canvas-text sprite instead of
rendering as empty boxes.

## Props on multi-tile furniture

`GridWorld.surfaceAt()` answers for every tile of a piece of furniture's
*rotated* footprint, and `weldAll()` seats each stackable prop on whatever
surface it overlaps, storing local `(ox, oy)` offsets clamped to what the
parent can hold. Moving or quarter-turning the dining table therefore carries
its plate, bowl and any mug on top of it; a preset, a save or a remote
snapshot can never leave a prop floating where the table used to be.

Clicking a plate or a mug that happens to sit in front of the roommate picks
the *prop*: `InteractionController.propAt()` runs a stackable-prop pass before
her (tall) hitbox is honoured, so small tabletop things are grabbable while she
still wins over rugs, sofas and tables — and clicking her directly still opens
her reaction.

### Painter order for a prop on a surface

A prop welded to a surface sits *inside* its parent's footprint, so its raw
`(x + y + footprint)` depth key is smaller than the parent's — a 1x1 mug on the
back tile of a 3x1 counter keys to 4 while the counter keys to 6, and the
painter's back-to-front order used to draw the counter's sprite straight over
the mug (only its top edge peeked out; the mug was still there, invisible).
`GridWorld.paintKey()` is what the draw list is built from now: a child keys to
`max(own key, parent key + 0.05)`, recursively up the ancestor chain, so

* a welded prop always paints *after* the counter, credenza, sofa or table it
  rests on — never under it;
* siblings keep their own back-to-front order (the 1e-6 tie-break is far
  smaller than one tile of depth);
* the 0.05 step stays well under a full depth step, so the mug cannot pop
  through the sofa standing in front of the counter.

Picking follows the same idea: when the front-most opaque entry under the
cursor is a piece of furniture with `supportsObjects`, `Renderer.pickAt()` first
offers the click to a prop welded to *that* piece (`Renderer.weldedChildAt()`),
so the counter can never answer for the mug standing on it.

Dropping is answered by `InteractionController.surfaceHit()`, which tests the
cursor against both the isometric body *band* and the piece's **elevated top
plane** (`overBody()`), so every pixel of a counter's top face is a valid drop
target and not just its front lip; `GridWorld.freeSeat()` then picks the nearest
*tile of that parent* that no other prop already occupies, instead of refusing
the drop because the seat under the cursor was taken.

## Tests

`.smoke.js` runs the game script inside a stubbed DOM with 99 assertions
covering the renderer, the roommate's mind, the poke ladder and her hiss
lock, per-player grudges, the mood-driven soundtrack, the material foley,
the four-language UI (every key translated, a live switch that repaints the
footer, the drawer and her dialogue, the sticky preference and the
single-row footer), the multi-tile welding of the dining table, the painter
order that keeps a welded prop in front of its counter/credenza, prop-vs-
roommate click priority, dropping a prop on the counter, the sofa and the
dining table, the always-clickable footer, the save system, the NPC
interaction menu, free-text chat in both directions (a guest's line bubbling
and logging on the host and the other guest, the host's line reaching every
guest, empty/over-long/markup lines sanitized, the fifteen-line log, Enter and
Escape and SEND, the CHAT chip and the translated composer labels in
en/es/fr/zh), the record player (three needle drops walking the crate, every
lead sheet resolving to real Hz, the pins a network packet uses, its own
low-pass bus with the room ducking to ~0.12 and coming back, crackle in and
out, a full 64-step loop of all three songs against a stub `AudioContext`,
the surface bed capped at a tenth of the old hiss with its band dulled to
900 Hz – 2.6 kHz, the micro-pops soft, short and sparse, every voice on the
record a triangle or a sine, each sleeve's hook checked note for note on the
16-step grid — 20/23/23 onsets over four bars of sixteen steps, every pitch and
every hold matched to the vocal line, no note past a bar line, the lead 7.2× the
pad and in its own instrument (`dreamy`/`rhodes`/`pluck`) — the chorus voice and
the echo that make it shimmer (a lead bus inside the record, two delay lines a
dotted eighth of that song's beat cross-fed at 0.32 through a warm 1800 Hz
low-pass and panned hard left/right, retuned on every needle drop, and every
preset two oscillators ±7 cents behind a 20 ms swell and a 280 ms tail) — plus
the groove the plan hands back (a kick on every beat, the hat
on the off-beats, a brush on beats 2 and 4 of every sleeve, the pad strummed on
the pulse, the bass root on every step the sheet asks for), the deck following the
furniture, the packet keeping the crate index, the
card tracking the turntable in four languages and muting never throwing, the
crate picker pinning the exact sleeve with the room ducked and the synth's needle
lifting itself after 45 s of frame time and a mid-song switch rewinding the new
side, her random draw never repeating the last record, the side
travelling over the wire with `playing`, `trackIndex` and `remainingMs`, and
the real record itself: every sleeve naming its `assets/*.mp3`, the file
wired into an `<audio>` element at 0.85 with the room at 0.12 and the synth
yielding to it, the last two seconds ramping 0.85 → 0.42 → 0.21 → 0 before the
needle lifts and the element is parked at 0 s, a blocked autoplay (a handled
rejection, never an unhandled one) and a 404 (`onerror`) both handing the side
back to the synth — the blocked file retried on the next gesture — while mute
silences the file instantly and unmute resumes it, and a guest seeking the same
file to the same second from `trackIndex` + `remainingMs`), the file's *own*
length as the side (a 220 s song still playing at the 45 s mark, `durationMs`
220000 on the wire and in the snapshot, the picker reading `3:40`/`2:55` in
real M:SS, the last two seconds ramping 0.85 → 0.6375 → 0.085, `ended` lifting
the needle with an `{over:true}` announcement, the synth band still exactly 45 s
after a file fails, and a packet letting a late joiner seek to 60 s of a 200 s
song), the warm surface
under that file (the bed capped at 0.025 while the synth keeps 0.002, its dull
900 Hz – 2.6 kHz chain, 4–16 micro-pops per 12 s at ≤0.025 with buffers under
0.2 s, the needle-lift tick at ≤0.05, the bed gliding to zero and back over
0.3 s, and **SND** muting it instantly with no pops and no foley while the synth
yields the whole time the file plays), her routine (cooking leaves a plate on
the stove it cooked at, eating takes 0.58 off her hunger and clears the table,
a spent girl naps on the bed in a `nap` pose with z z z and wakes at exactly
`NAP_TO` with a 1.8 s stretch while a tired one reclines on the sofa, the first
poke being sleepy and the second ending the nap, a dance at the record's own
tempo and the same dance ended by a grudge, and a `dance` desire that dies with
her temper), paired dancing (groovy one tile apart and romantic 0.65 of a tile
apart, both in `groove`/`slowdance` on the host *and* the guest from one packet,
the walk-up spot, the notes that keep streaming, the pair glow, walking away and
**STOP DANCE** both ending it on both screens, and `npc_state` putting her nap on
the bed on the guest's screen and in the snapshot), the motion sync (16 `pos`
packets a second while walking — a continuous `fx/fy`, not a tile — a turn going
out in the same frame, two heartbeats in two idle seconds, `renderX/renderY`
easing towards `netX/netY` by `1 − exp(−16·dt)` per frame (0.47 of a tile in the
first frame of a two-tile walk, settled to under 0.01 after 0.66 s, the same
place at 30 fps as at 60), a jump past 3 tiles cutting instead of gliding, a
`room_snapshot` skipping your own id twice over while never moving you, an
echoed `pos` for yourself being refused, and `pair_dance` placing both bodies
from its own packet) and
multiplayer protocol (over an in-process loopback broker
with the exact same wire format as WebRTC):

```
node .smoke.js
```
