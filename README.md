# Tiny Room — Reactive Roommate

A botanical lo-fi apartment in a single HTML file: procedural PixBuf pixel art,
a Web Audio synthesizer (no samples), an isometric room you can rearrange, and a
roommate who keeps a routine and remembers what you moved.

Open `index.html` and press **Get Started**. No build step, no dependencies.

## Multiplayer (no backend)

Two to six people can share the same flat over WebRTC.

1. Click **MULTIPLAYER** in the HUD and hit **New Code** — you become the host.
2. Share the invite link (or the 4-character room code).
3. Friends open the link and walk into your apartment.

Everything is peer-to-peer: PeerJS is used only for the handshake (three public
STUN servers, no TURN, no server of ours), and the host relays for guests.
Furniture edits, the roommate's reactions, emotes and chat all travel the wire.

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

## Controls

| | |
|---|---|
| Wheel / drag | zoom, pan |
| Click | select or place, click bare floor to walk (in a room) |
| WASD / arrows | walk your avatar |
| R / E | rotate, toggle state |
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

`.smoke.js` runs the game script inside a stubbed DOM with 77 assertions
covering the renderer, the roommate's mind, the poke ladder and her hiss
lock, per-player grudges, the mood-driven soundtrack, the material foley,
the four-language UI (every key translated, a live switch that repaints the
footer, the drawer and her dialogue, the sticky preference and the
single-row footer), the multi-tile welding of the dining table, the painter
order that keeps a welded prop in front of its counter/credenza, prop-vs-
roommate click priority, dropping a prop on the counter, the sofa and the
dining table, the always-clickable footer, the save system, the NPC
interaction menu and multiplayer protocol (over an in-process loopback broker
with the exact same wire format as WebRTC):

```
node .smoke.js
```
