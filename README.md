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

`.smoke.js` runs the game script inside a stubbed DOM with 55 assertions
covering the renderer, the roommate's mind, the save system, the NPC
interaction menu and the multiplayer protocol (over an in-process loopback
broker with the exact same wire format as WebRTC):

```
node .smoke.js
```
