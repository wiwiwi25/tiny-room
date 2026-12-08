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

## Tests

`.smoke.js` runs the game script inside a stubbed DOM with 62 assertions
covering the renderer, the roommate's mind, the poke ladder and her hiss
lock, per-player grudges, the mood-driven soundtrack, the material foley,
the save system, the NPC interaction menu and the multiplayer protocol (over
an in-process loopback broker with the exact same wire format as WebRTC):

```
node .smoke.js
```
