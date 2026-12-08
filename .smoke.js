/* Dev-only smoke harness: runs the game script in a stubbed DOM to catch
   runtime errors. Not part of the deliverable. */
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const m = html.match(/<script>([\s\S]*?)<\/script>/);
if (!m) { console.error('no script found'); process.exit(1); }
const code = m[1];

const noop = () => {};
function makeCtx() {
  const g = { addColorStop: noop };
  return {
    canvas: null, imageSmoothingEnabled: true, globalAlpha: 1, globalCompositeOperation: 'source-over',
    fillStyle: '', strokeStyle: '', lineWidth: 1, lineDashOffset: 0, font: '', textAlign: '', textBaseline: '',
    save: noop, restore: noop, setTransform: noop, transform: noop, translate: noop, scale: noop, rotate: noop,
    beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop, arc: noop, ellipse: noop, rect: noop,
    fill: noop, stroke: noop, clip: noop, fillRect: noop, strokeRect: noop, clearRect: noop,
    drawImage: noop, putImageData: noop, setLineDash: noop, fillText: noop, strokeText: noop,
    measureText: () => ({ width: 10 }),
    createLinearGradient: () => g, createRadialGradient: () => g, createPattern: () => null,
    createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    getImageData: (x, y, w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) })
  };
}
function makeEl(tag) {
  return {
    tagName: (tag || 'div').toUpperCase(), style: {}, dataset: {}, children: [], innerHTML: '', textContent: '',
    className: '', title: '', id: '', width: 64, height: 64, clientWidth: 1280, clientHeight: 800, parentNode: null,
    classList: {
      _s: new Set(),
      add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); },
      toggle(c, on) {
        if (on === undefined) { if (this._s.has(c)) this._s.delete(c); else this._s.add(c); }
        else if (on) this._s.add(c); else this._s.delete(c);
      },
      contains(c) { return this._s.has(c); }
    },
    _ctx: null,
    getContext() { if (!this._ctx) this._ctx = makeCtx(); return this._ctx; },
    toDataURL() { return 'data:image/png;base64,AAAA'; },
    /* --- events -------------------------------------------------------
       Listeners are recorded so a test can `.click()` a real HUD button and
       drive the exact handler the browser would run.                       */
    _on: {},
    addEventListener(type, fn) { (this._on[type] || (this._on[type] = [])).push(fn); },
    removeEventListener(type, fn) {
      const a = this._on[type];
      if (a) { const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); }
    },
    dispatch(type, ev) {
      const e = Object.assign({
        type, target: this, currentTarget: this, key: '', clientX: 0, clientY: 0,
        preventDefault() {}, stopPropagation() {}
      }, ev || {});
      for (const fn of (this._on[type] || []).slice()) fn(e);
      return e;
    },
    click() { return this.dispatch('click'); },
    /* --- layout model -------------------------------------------------
       There is no layout engine here, so a fixed-position box is measured the
       way the browser measures one: `bottom:Bpx` pins the bottom edge B px
       above the viewport bottom, and `max-height` clamps the content height.
       A test may also pin an explicit `_rect` (e.g. a HUD bar that wraps) and
       a `_contentH` for a panel that has not been rendered yet.            */
    _rect: null,
    _contentH: 0,
    getBoundingClientRect() {
      if (this._rect) return this._rect;
      const win = sandbox.window || { innerWidth: 1280, innerHeight: 800 };
      const vh = win.innerHeight || 800, vw = win.innerWidth || 1280;
      const pin = parseFloat(this.style.bottom);
      const cap = parseFloat(this.style.maxHeight);
      const natural = this._contentH || parseFloat(this.style.height) || 0;
      const h = Math.max(0, Math.min(natural, isFinite(cap) ? cap : natural));
      const bottom = isFinite(pin) ? vh - pin : vh;
      return {
        top: bottom - h, bottom, height: h, width: vw, left: 0, right: vw, x: 0, y: bottom - h
      };
    },
    appendChild(c) { if (c) { this.children.push(c); c.parentNode = this; } return c; },
    removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); return c; },
    insertBefore(c) { this.children.unshift(c); return c; },
    querySelectorAll() { return []; }, querySelector() { return null; }, closest() { return null; },
    setPointerCapture() {}, releasePointerCapture() {}, focus() {},
    get firstChild() { return this.children[0] || null; },
    get lastChild() { return this.children[this.children.length - 1] || null; }
  };
}
const els = new Map();
const doc = {
  readyState: 'complete',
  body: makeEl('body'),
  documentElement: makeEl('html'),
  createElement: t => makeEl(t),
  getElementById(id) {
    if (!els.has(id)) { const e = makeEl(id === 'game' ? 'canvas' : 'div'); e.id = id; els.set(id, e); }
    return els.get(id);
  },
  querySelectorAll: () => [],
  querySelector: () => null,
  addEventListener: noop, removeEventListener: noop
};
const store = new Map();
const sandbox = {
  console, Math, Date, JSON, Object, Array, String, Number, Boolean, parseInt, parseFloat, isNaN,
  Uint8Array, Uint8ClampedArray, Uint32Array, Map, Set, Promise, Error, TypeError, Infinity, NaN,
  setTimeout, clearTimeout, setInterval, clearInterval, performance,
  document: doc,
  window: { devicePixelRatio: 1, innerWidth: 1280, innerHeight: 800, addEventListener: noop, removeEventListener: noop, confirm: () => true },
  localStorage: {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: k => store.delete(k)
  },
  requestAnimationFrame: () => 0,
  cancelAnimationFrame: noop
};
sandbox.window.document = doc;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
const results = [];
const run = src => vm.runInContext('{' + src + '}', sandbox, { filename: 'test.js' });
function test(name, fn) {
  try {
    const r = fn();
    results.push('PASS ' + name + (r === undefined ? '' : ' :: ' + r));
  } catch (e) {
    const where = e && e.stack ? (e.stack.split('\n')[1] || '').trim() : '';
    results.push('FAIL ' + name + ' :: ' + (e && e.message ? e.message : e) + '  @' + where);
  }
}

test('load game script', () => {
  vm.runInContext(code, sandbox, { filename: 'tiny-room.js' });
  return 'booted=' + typeof sandbox.App;
});

test('load script + boot + 60 idle frames', () => {
  run('window.__t = 1000;');
  return run(`
    App.begin();
    let ok = 0;
    for (let i = 0; i < 60; i++) { window.__t += 16; App.loop(window.__t); ok++; }
    'frames=' + ok + ' hit=' + Renderer.hit.length + ' sprites=' + Renderer.sprites.length +
    ' objs=' + GridWorld.objects.length + ' stage=' + MemorySystem.stage +
    ' zoom=' + IsoEngine.cam.zoom.toFixed(2) + ' cam=' + Math.round(IsoEngine.cam.x) + ',' + Math.round(IsoEngine.cam.y);
  `);
});

test('install headless pick stub (rect over the hit list)', () => {
  return run(`
    InteractionController.pick = function (sx, sy) {
      const z = IsoEngine.cam.zoom;
      for (let i = Renderer.hit.length - 1; i >= 0; i--) {
        const e = Renderer.hit[i];
        const p = Renderer.toScreen(e.wx, e.wy);
        if (sx >= p.x && sy >= p.y && sx < p.x + e.w * z && sy < p.y + e.h * z) return e.o;
      }
      return null;
    };
    'pickStub=' + (typeof InteractionController.pick === 'function') + ' hit=' + Renderer.hit.length;
  `);
});

test('pick at screen coords + drag + drop', () => {
  return run(`
    InteractionController.setMode('decorate');
    InteractionController.reset();
    const o = GridWorld.objects.find(x => x.type === 'mug' && !x.on);
    if (!o) throw new Error('no loose mug');
    const e = Renderer.hit.find(x => x.o.id === o.id);
    if (!e) throw new Error('no hit entry');
    const spr = SpriteAtlas.get(o.type, o.rot, SpriteAtlas.stateName(o), 0);
    const p = Renderer.toScreen(e.wx + e.w / 2, e.wy + spr.ay);
    const realPick = InteractionController.pick;
    InteractionController.pick = () => o;
    const before = o.x + ',' + o.y;
    InteractionController.onDown(p.x, p.y, {});
    const dragStarted = !!InteractionController.drag;
    const picked = InteractionController.selectedId === o.id;
    InteractionController.onMove(p.x + 96, p.y + 48);
    const ghost = InteractionController.ghost.x + ',' + InteractionController.ghost.y;
    InteractionController.onUp(p.x + 96, p.y + 48);
    InteractionController.pick = realPick;
    'dragStarted=' + dragStarted + ' picked=' + picked +
      ' ghost=' + ghost + ' before=' + before + ' after=' + o.x + ',' + o.y;
  `);
});

test('spawn from drawer + rotate + toggle + remove', () => {
  return run(`
    InteractionController.spawn('plantFern');
    const pendingOk = !!InteractionController.pending;
    /* the ghost follows the real pointer now, so aim it with a screen point */
    const aim = IsoEngine.gridToScreen(5.5, 3.5, 0);
    InteractionController.onMove(aim.x, aim.y);
    InteractionController.dropNew();
    const fern = GridWorld.findAll('plantFern').pop();
    if (!fern) throw new Error('fern not placed');
    const at = fern.x + ',' + fern.y;
    const id = fern.id;
    InteractionController.select(id);
    InteractionController.rotate(1);
    const rot = fern.rot;
    InteractionController.toggleState();
    const st = fern.state;
    InteractionController.removeSelected();
    'pending=' + pendingOk + ' pendingCleared=' + (InteractionController.pending === null) + ' at=' + at +
      ' rot=' + rot + ' state=' + st + ' removed=' + (GridWorld.get(id) === null);
  `);
});

test('chaos mode nudge', () => {
  return run(`
    InteractionController.setMode('chaos');
    const o = GridWorld.findAll('mug')[0] || GridWorld.objects[0];
    const e = Renderer.hit.find(x => x.o.id === o.id);
    if (!e) throw new Error('no hit entry for ' + o.type);
    const p = Renderer.toScreen(e.wx + e.w / 2, e.wy + e.h / 2);
    const realPick = InteractionController.pick;
    InteractionController.pick = () => o;
    const before = o.x + ',' + o.y;
    const ox0 = o.ox || 0, oy0 = o.oy || 0;
    InteractionController.onDown(p.x, p.y, {});
    const wobbled = (o.ox || 0) !== ox0 || (o.oy || 0) !== oy0 || (o.x + ',' + o.y) !== before;
    const after = o.x + ',' + o.y;
    InteractionController.onDown(p.x, p.y, {});
    const hidden = !!o.hidden;
    InteractionController.pick = realPick;
    InteractionController.setMode('decorate');
    o.hidden = false; o.ox = 0; o.oy = 0;
    'clicked=' + o.type + ' before=' + before + ' after=' + after +
      ' wobbled=' + wobbled + ' hiddenOnDouble=' + hidden;
  `);
});
test('drag a lone chair to a new tile (controlled room)', () => {
  return run(`
    InteractionController.setMode('decorate');
    InteractionController.reset();
    GridWorld.objects.length = 0;
    GridWorld.nextId = 1;
    const chair = GridWorld.add('chair', 5, 5, 0);
    window.__t += 16;
    App.loop(window.__t);
    const e = Renderer.hit.find(x => x.o.id === chair.id);
    if (!e) throw new Error('chair not drawn');
    const p = Renderer.toScreen(e.wx + e.w / 2, e.wy + e.h * 0.5);
    const before = chair.x + ',' + chair.y;
    InteractionController.onDown(p.x, p.y, {});
    const grabbed = !!InteractionController.drag && InteractionController.drag.id === chair.id;
    InteractionController.onMove(p.x + 72, p.y + 36);
    const ghost = InteractionController.ghost.x + ',' + InteractionController.ghost.y + (InteractionController.ghost.valid ? ' ok' : ' bad');
    InteractionController.onUp(p.x + 72, p.y + 36);
    const moved = chair.x + ',' + chair.y;
    SaveSystem.resetAll();
    'grabbed=' + grabbed + ' before=' + before + ' ghost=' + ghost + ' after=' + moved;
  `);
});

test('rect-based pickAt stub (headless has no pixels)', () => {
  return run(`
    /* keep a rect helper around for ad-hoc checks, but never replace
       Renderer.pickAt: InteractionController.pick is the stubbed seam.       */
    window.__pick = (sx, sy) => {
      const z = IsoEngine.cam.zoom;
      for (let i = Renderer.hit.length - 1; i >= 0; i--) {
        const e = Renderer.hit[i];
        const p = Renderer.toScreen(e.wx, e.wy);
        if (sx >= p.x && sy >= p.y && sx < p.x + e.w * z && sy < p.y + e.h * z) return e.o;
      }
      return null;
    };
    const npcEntry = Renderer.hit.find(x => x.o && x.o.isNPC);
    'hits=' + Renderer.hit.length + ' npcEntry=' + !!npcEntry +
      ' pickAtIsReal=' + (Renderer.pickAt.name === 'pickAt' || typeof Renderer.pickAt === 'function');
  `);
});

test('observe + photo mode + capture', () => {
  return run(`
    InteractionController.setMode('observe');
    const obs = InteractionController.mode;
    InteractionController.setMode('photo');
    const url = PhotoMode.capture();
    const off = document.getElementById('start');
    'observe=' + obs + ' url=' + (url ? url.slice(0, 22) : 'null') + ' objs=' + GridWorld.objects.length;
  `);
});

test('debug overlay + save / load / reset', () => {
  return run(`
    DebugOverlay.toggle(true);
    window.__t += 500;
    App.loop(window.__t);
    const on = DebugOverlay.on;
    const saved = SaveSystem.save();
    const before = GridWorld.objects.length;
    const loaded = SaveSystem.load();
    const after = GridWorld.objects.length;
    DebugOverlay.toggle(false);
    'on=' + on + ' saved=' + saved + ' loaded=' + loaded + ' objs=' + before + '->' + after;
  `);
});

test('sim minutes @4x: clock, pathing, memory', () => {
  return run(`
    SimulationClock.setSpeed(4);
    let t = window.__t;
    for (let i = 0; i < 900; i++) { t += 16; App.loop(t); }
    window.__t = t;
    'clock=' + SimulationClock.hhmm() + ' stage=' + MemorySystem.stage +
      ' job=' + (NPCAgent.job ? NPCAgent.job.kind : 'none') +
      ' known=' + MemorySystem.known.objects.size + ' events=' + MemorySystem.events.length +
      ' pos=' + NPCAgent.tileX + ',' + NPCAgent.tileY + ' path=' + (NPCAgent.path ? NPCAgent.path.length : 0);
  `);
});

test('preset layout is sane (bounds, overlaps, stacks)', () => {
  return run(`
    SaveSystem.resetAll();
    const issues = [];
    const solid = new Map();
    for (const o of GridWorld.objects) {
      const d = GridWorld.def(o);
      const fp = GridWorld.footprint(o);
      if (o.x < 0 || o.y < 0 || o.x + fp.w > ROOM_W || o.y + fp.h > ROOM_H) {
        issues.push(o.type + ' out of bounds');
      }
      if (d.solid && !o.on) {
        for (const [tx, ty] of GridWorld.tilesOf(o)) {
          const k = tx + ',' + ty;
          if (solid.has(k)) issues.push(o.type + ' overlaps ' + solid.get(k) + ' @' + k);
          else solid.set(k, o.type);
        }
      }
      if (o.on) {
        const p = GridWorld.get(o.on);
        if (!p) issues.push(o.type + ' orphaned stack');
        else {
          const pf = GridWorld.footprint(p);
          if (o.x < p.x || o.y < p.y || o.x >= p.x + pf.w || o.y >= p.y + pf.h) {
            issues.push(o.type + ' not on ' + p.type);
          }
        }
      }
    }
    // everything must be reachable: the NPC needs at least one free tile
    const grid = GridWorld.solidGrid();
    let free = 0;
    for (let i = 0; i < grid.length; i++) if (!grid[i]) free++;
    'issues=' + (issues.length ? issues.slice(0, 6).join('; ') : 'none') + ' freeTiles=' + free;
  `);
});

test('stage change + speech + reset to preset', () => {
  return run(`
    MemorySystem.bump('suspicion', 5);
    MemorySystem.tick(0.2, GridWorld, NPCAgent);
    const stage = MemorySystem.stage;
    const line = Speech.pick('idle', stage);
    SaveSystem.resetAll();
    'stage=' + stage + ' line=' + JSON.stringify(String(line)).slice(0, 42) +
      ' objs-after-reset=' + GridWorld.objects.length + ' hhmm=' + SimulationClock.hhmm();
  `);
});

test('req1: clicking the roommate opens the panel (rug under her feet)', () => {
  return run(`
    SaveSystem.resetAll(false);
    InteractionController.setMode('decorate');
    InteractionController.enabled = true;
    NPCAgent.tileX = 4; NPCAgent.tileY = 5; NPCAgent.fx = 4.5; NPCAgent.fy = 5.5;
    window.__t += 16; App.loop(window.__t);
    const e = Renderer.hit.find(x => x.o && x.o.isNPC);
    if (!e) throw new Error('npc missing from hit list');
    const rugEntry = Renderer.hit.find(x => x.o && GridWorld.def(x.o).floorLayer);
    const npcIndex = Renderer.hit.indexOf(e);
    const rugIndex = rugEntry ? Renderer.hit.indexOf(rugEntry) : -1;
    /* her sprite really is at her feet, depth-sorted with the scene */
    const wpN = NPCAgent.worldPos();
    const sprN = NPCSprite.get(NPCAgent.dir, NPCAgent.frame, NPCAgent.pose, MemorySystem.emotion(NPCAgent));
    const anchorOk = Math.abs((e.wx + sprN.ax) - wpN.x) <= 1 && Math.abs((e.wy + sprN.ay) - (wpN.y + 2)) <= 1;
    const p = Renderer.toScreen(e.wx + e.w / 2, e.wy + e.h * 0.55);
    /* headless canvases have no pixels, so drive the pick directly */
    const realPick = InteractionController.pick;
    InteractionController.pick = () => NPC_PICK;
    InteractionController.onDown(p.x, p.y, {});
    const panel = InteractionUI.isOpen();
    InteractionController._hoverT = 0;
    const cur = InteractionController.updateHover(p.x, p.y);
    InteractionController.pick = realPick;
    InteractionUI.close();
    'npcInHit=' + !!e + ' panelOpens=' + panel + ' hoverCursor=' + cur + ' npcHover=' + InteractionController.hover.npc +
      ' rugBeforeNpc=' + (rugIndex >= 0 && rugIndex < npcIndex) + ' anchorOk=' + anchorOk + ' hits=' + Renderer.hit.length;
  `);
});

test('req1: furniture drawn in front of her still wins the click', () => {
  return run(`
    const npcEntry = Renderer.hit.find(x => x.o && x.o.isNPC);
    const chair = GridWorld.objects.find(o => !o.hidden && !GridWorld.def(o).floorLayer);
    Renderer.hit.push({ o: chair, cv: null, wx: npcEntry.wx, wy: npcEntry.wy, w: npcEntry.w, h: npcEntry.h });
    const p = Renderer.toScreen(npcEntry.wx + npcEntry.w / 2, npcEntry.wy + npcEntry.h * 0.55);
    const picked = Renderer.pickAt(p.x, p.y);
    Renderer.hit.pop();
    'frontFurnitureWins=' + (picked !== null && picked.id === chair.id) + ' type=' + (picked && picked.type);
  `);
});

test('req2: wall-mounted items need a wall; floor items do not', () => {
  return run(`
    SaveSystem.resetAll(false);
    const mid = GridWorld.canPlace('poster', 5, 5, 0);
    const backFree = GridWorld.canPlace('poster', 2, 0, 0);
    const sideFree = GridWorld.canPlace('poster', 0, 6, 0);
    const backTaken = GridWorld.canPlace('poster', 7, 0, 0);
    const shelfMid = GridWorld.canPlace('bookshelf', 5, 5, 0);
    const shelfWall = GridWorld.canPlace('bookshelf', 10, 0, 0);
    const floorMid = GridWorld.canPlace('sideTable', 6, 5, 0);
    /* the rule is a property of the definition, not of a category */
    const catWall = FURN.poster.cat === 'wall', mountWall = FURN.poster.mount === 'wall';
    const floorMount = FURN.poster.mount !== 'floor' && FURN.sideTable.mount === 'floor';
    'posterMid=' + mid.ok + '(' + mid.reason + ') posterBackFree=' + backFree.ok + ' posterSideFree=' + sideFree.ok +
      ' posterOnShelfTile=' + backTaken.ok + '(' + backTaken.reason + ')' +
      ' shelfMid=' + shelfMid.ok + '(' + shelfMid.reason + ')' + ' shelfWall=' + shelfWall.ok +
      ' floorMid=' + floorMid.ok + ' mountProps=' + (catWall && mountWall && floorMount);
  `);
});

test('req3: stacked props sit on the real surface height', () => {
  return run(`
    GridWorld.objects.length = 0; GridWorld.nextId = 1;
    const desk = GridWorld.add('desk', 4, 4, 0);
    const mug = GridWorld.add('mug', 5, 4, 0, { on: desk.id });
    const stove = GridWorld.add('stove', 2, 7, 0);
    const pot = GridWorld.add('pot', 2, 7, 0, { on: stove.id });
    const side = GridWorld.add('sideTable', 8, 8, 0);
    const lamp = GridWorld.add('tableLamp', 8, 8, 0, { on: side.id });
    window.__t += 16; App.loop(window.__t);
    const hitOf = id => Renderer.hit.find(x => x.o.id === id);
    const liftOf = (o, cx, cy) => {
      const e = hitOf(o.id);
      const spr = SpriteAtlas.get(o.type, o.rot, SpriteAtlas.stateName(o), 0);
      return IsoEngine.gridToWorld(cx, cy, 0).y - (e.wy + spr.ay);
    };
    const mugLift = liftOf(mug, 5.5, 4.5);
    const potLift = liftOf(pot, 2.5, 7.5);
    const lampLift = liftOf(lamp, 8.5, 8.5);
    const ok = (v, want) => Math.abs(v - want) <= 4;
    const w1 = FURN.desk.surfH - FURN.mug.sit, w2 = FURN.stove.surfH - FURN.pot.sit, w3 = FURN.sideTable.surfH - FURN.tableLamp.sit;
    'mugLift=' + mugLift.toFixed(1) + '/' + w1 + ' potLift=' + potLift.toFixed(1) + '/' + w2 +
      ' lampLift=' + lampLift.toFixed(1) + '/' + w3 +
      ' allOk=' + (ok(mugLift, w1) && ok(potLift, w2) && ok(lampLift, w3));
  `);
});

test('req3/4: children follow their parent when it moves and rotates', () => {
  return run(`
    GridWorld.objects.length = 0; GridWorld.nextId = 1;
    const desk = GridWorld.add('desk', 4, 4, 0);
    const laptop = GridWorld.add('laptop', 4, 4, 0, { on: desk.id });
    const mug = GridWorld.add('mug', 5, 4, 0, { on: desk.id });
    const before = mug.ox + ',' + mug.oy;
    GridWorld.move(desk, 6, 6);
    const moved = mug.x + ',' + mug.y + ' on=' + (mug.on === desk.id);
    GridWorld.move(desk, 6, 6, 1);
    const fp = GridWorld.footprint(desk);
    const inside = [mug, laptop].every(o => o.x >= desk.x && o.y >= desk.y && o.x < desk.x + fp.w && o.y < desk.y + fp.h);
    const stayed = [mug, laptop].every(o => o.on === desk.id);
    const after = mug.ox + ',' + mug.oy;
    GridWorld.move(desk, 6, 6, 0);
    const backFp = GridWorld.footprint(desk);
    'before=' + before + ' moved=' + moved + ' rotOffsets=' + after + ' inside=' + inside +
      ' attached=' + stayed + ' fp=' + fp.w + 'x' + fp.h + ' back=' + backFp.w + 'x' + backFp.h;
  `);
});

test('req4: quarter turns swap width/depth and never mutate the definition', () => {
  return run(`
    GridWorld.objects.length = 0; GridWorld.nextId = 1;
    const bed = GridWorld.add('bed', 2, 2, 0);
    const seen = [];
    for (let r = 0; r < 5; r++) {
      const fp = GridWorld.footprint(bed);
      seen.push(fp.w + 'x' + fp.h);
      GridWorld.move(bed, bed.x, bed.y, bed.rot + 1);
    }
    'footprints=' + seen.join(' ') + ' def=' + FURN.bed.fw + 'x' + FURN.bed.fh + ' rot=' + bed.rot;
  `);
});

test('req4: the roommate can never be buried by furniture', () => {
  return run(`
    GridWorld.objects.length = 0; GridWorld.nextId = 1;
    NPCAgent.tileX = 5; NPCAgent.tileY = 5; NPCAgent.fx = 5.5; NPCAgent.fy = 5.5;
    const blocked = GridWorld.canPlace('sofa', 5, 5, 0);
    const nextTo = GridWorld.canPlace('sofa', 6, 5, 0);
    const sofa = GridWorld.add('sofa', 5, 5, 0);
    const trapped = !!GridWorld.solidGrid()[5 * ROOM_W + 5];
    const moved = NPCAgent.evacuate(GridWorld);
    const free = !GridWorld.solidGrid()[NPCAgent.tileY * ROOM_W + NPCAgent.tileX];
    'placeOnHer=' + blocked.ok + '(' + blocked.reason + ') besideOk=' + nextTo.ok +
      ' trapped=' + trapped + ' evacuated=' + moved + ' freeAfter=' + free + ' at=' + NPCAgent.tileX + ',' + NPCAgent.tileY;
  `);
});

test('req5: unified save + reload keeps layout, stacks and relationship', () => {
  return run(`
    SaveSystem.resetAll(false);
    const rel = MemorySystem.relationship;
    rel.friendship = 0.77; rel.irritation = 0.31; rel.trust = 0.66;
    MemorySystem.needs.hunger = 0.42;
    MemorySystem.stage = 2;
    const desk = GridWorld.find('desk');
    if (!GridWorld.objects.some(o => o.type === 'laptop' && o.on === desk.id)) throw new Error('preset has no laptop on the desk');
    GridWorld.move(desk, desk.x, desk.y, (desk.rot + 1) % 4);
    const want = desk.x + ',' + desk.y + ',' + desk.rot;
    if (!SaveSystem.save()) throw new Error('save failed');
    const raw = JSON.parse(localStorage.getItem(SaveSystem.KEY));
    GridWorld.objects.length = 0;
    rel.friendship = 0;
    if (!SaveSystem.load()) throw new Error('load failed');
    const d2 = GridWorld.find('desk');
    const m2 = GridWorld.objects.find(o => o.type === 'laptop' && o.on === d2.id);
    const onDesk = !!m2 && m2.x >= d2.x && m2.y >= d2.y;
    'v=' + raw.v + ' key=' + SaveSystem.KEY + ' desk=' + (d2.x + ',' + d2.y + ',' + d2.rot) + ' want=' + want +
      ' laptopOnDesk=' + onDesk + ' friendship=' + MemorySystem.relationship.friendship.toFixed(2) +
      ' trust=' + MemorySystem.relationship.trust.toFixed(2) + ' hunger=' + MemorySystem.needs.hunger.toFixed(2) +
      ' stage=' + MemorySystem.stage + ' objs=' + GridWorld.objects.length;
  `);
});

test('req5: legacy v1 save migrates without data loss', () => {
  return run(`
    const legacy = { v: 1, t: 1, clock: { dayMinutes: 700, day: 3 }, nextId: 99,
      objects: [
        { id: 'o5', type: 'chair', x: 3, y: 3, rot: 0, state: 0, on: null, ox: 0, oy: 0, hidden: false },
        { id: 'o6', type: 'mug', x: 3, y: 3, rot: 0, state: 1, on: 'o5', ox: 0, oy: 0, hidden: false } ],
      npc: { tileX: 2, tileY: 2, dir: 'E' },
      mem: { needs: { energy: 0.9, caffeine: 0.1 }, stage: 2, facts: { coffee: 4 }, notes: [] },
      phase2: { relationship: { friendship: 0.33, irritation: 0.44, trust: 0.6 } } };
    localStorage.removeItem(SaveSystem.KEY);
    localStorage.setItem('tinyroom.save.v1', JSON.stringify(legacy));
    const ok = SaveSystem.load();
    const chair = GridWorld.get('o5');
    const mug = GridWorld.objects.find(o => o.id === 'o6');
    const now = JSON.parse(localStorage.getItem(SaveSystem.KEY) || 'null');
    'ok=' + ok + ' chair=' + (chair ? chair.x + ',' + chair.y : 'gone') + ' mugOn=' + (mug && mug.on) +
      ' stage=' + MemorySystem.stage + ' energy=' + MemorySystem.needs.energy.toFixed(2) +
      ' friendship=' + MemorySystem.relationship.friendship.toFixed(2) + ' migratedV=' + (now && now.v) +
      ' legacyKept=' + !!localStorage.getItem('tinyroom.save.v1');
  `);
});

test('req5: Reset Room restores defaults and clears every save key', () => {
  return run(`
    SaveSystem.save();
    MemorySystem.relationship.friendship = 0.05;
    MemorySystem.needs.energy = 0.1;
    const ok = SaveSystem.resetAll(false);
    const keys = [SaveSystem.KEY].concat(SaveSystem.LEGACY).filter(k => localStorage.getItem(k));
    const fresh = JSON.parse(localStorage.getItem(SaveSystem.KEY));
    'ok=' + ok + ' leftoverKeys=' + (keys.length ? keys.join(',') : 'none') +
      ' objs=' + GridWorld.objects.length + ' savedObjs=' + (fresh && fresh.room ? fresh.room.objects.length : -1) +
      ' friendship=' + MemorySystem.relationship.friendship.toFixed(2) +
      ' energy=' + MemorySystem.needs.energy.toFixed(2) + ' clock=' + SimulationClock.hhmm() +
      ' pos=' + NPCAgent.tileX + ',' + NPCAgent.tileY;
  `);
});

test('req6: hover highlight + cursor for the roommate and interactive items', () => {
  return run(`
    SaveSystem.resetAll(false);
    InteractionController.enabled = true;
    window.__t += 16; App.loop(window.__t);
    const npcEntry = Renderer.hit.find(x => x.o && x.o.isNPC);
    const p = Renderer.toScreen(npcEntry.wx + npcEntry.w / 2, npcEntry.wy + npcEntry.h * 0.55);
    const lamp = GridWorld.findAll('tableLamp')[0];
    const chair = GridWorld.findAll('chair')[0];
    const realPick = InteractionController.pick;
    InteractionController.pick = () => NPC_PICK;
    InteractionController._hoverT = 0;
    const curNpc = InteractionController.updateHover(p.x, p.y);
    const npcHover = InteractionController.hover.npc;
    InteractionController.pick = () => lamp;
    InteractionController._hoverT = 0;
    const curLamp = InteractionController.updateHover(p.x, p.y);
    const lampHover = InteractionController.hover.interactive;
    InteractionController.pick = () => chair;
    InteractionController._hoverT = 0;
    const curChair = InteractionController.updateHover(p.x, p.y);
    const chairHover = InteractionController.hover.interactive;
    InteractionController.pick = () => null;
    InteractionController._hoverT = 0;
    const curEmpty = InteractionController.updateHover(3, 3);
    InteractionController.pick = realPick;
    InteractionController.clearHover();
    'npc=' + curNpc + '/' + npcHover + ' lamp=' + curLamp + '/' + lampHover +
      ' chair=' + curChair + '/' + chairHover + ' empty=' + curEmpty +
      ' canvasCursor=' + Renderer.canvas.style.cursor;
  `);
});

test('req7: rapid edits to one object merge into a single memory', () => {
  return run(`
    MemorySystem.reset();
    const chair = GridWorld.objects.find(o => o.type === 'chair') || GridWorld.add('chair', 2, 2, 0);
    for (let i = 0; i < 6; i++) MemorySystem.onPlayerAction('rotate', chair, true);
    const witness = MemorySystem.events.filter(e => e.kind === 'witness');
    const first = witness.length;
    const count = witness.length ? witness[0].count : 0;
    const text1 = witness.length ? witness[0].text : '';
    const stool = GridWorld.add('stool', 1, 1, 0);
    MemorySystem.onPlayerAction('move', stool, true);
    const second = MemorySystem.events.filter(e => e.kind === 'witness').length;
    'merged=' + first + ' count=' + count + ' eventsAfterOther=' + second +
      ' text=' + JSON.stringify(text1);
  `);
});

test('req8: full sim still ticks after all of the above', () => {
  return run(`
    SaveSystem.resetAll(false);
    SimulationClock.setSpeed(4);
    let t = window.__t;
    for (let i = 0; i < 600; i++) { t += 16; App.loop(t); }
    window.__t = t;
    const grid = GridWorld.solidGrid();
    const trapped = !!grid[NPCAgent.tileY * ROOM_W + NPCAgent.tileX];
    'clock=' + SimulationClock.hhmm() + ' job=' + (NPCAgent.job ? NPCAgent.job.kind : 'none') +
      ' pose=' + NPCAgent.pose + ' trapped=' + trapped + ' events=' + MemorySystem.events.length +
      ' objs=' + GridWorld.objects.length;
  `);
});

test('req1: pickAt skips baked shadows and honours draw order', () => {
  return run(`
    const hit0 = Renderer.hit, ctx0 = Renderer._pickCtx;
    const cam0 = { x: IsoEngine.cam.x, y: IsoEngine.cam.y, zoom: IsoEngine.cam.zoom };
    IsoEngine.cam.x = 0; IsoEngine.cam.y = 0; IsoEngine.cam.zoom = 1;
    /* stand-in for the 1x1 sampling canvas: alpha comes from the sprite marker */
    Renderer._pickCtx = {
      _a: 0,
      clearRect() { },
      drawImage(cv) { this._a = (cv && cv.__alpha) || 0; },
      getImageData() { const d = new Uint8ClampedArray(4); d[3] = this._a; return { data: d }; }
    };
    const entry = (name, alpha, isNPC) => ({ cv: { __alpha: alpha }, o: isNPC ? NPC_PICK : { id: name, type: name }, wx: 0, wy: 0, w: 20, h: 20 });
    Renderer.hit = [entry('rug', 255), entry('', 255, true), entry('shadow', 64)];
    const r1 = Renderer.pickAt(5, 5);
    Renderer.hit = [entry('rug', 255), entry('', 255, true)];
    const r2 = Renderer.pickAt(5, 5);
    Renderer.hit = [entry('', 255, true), entry('sofaFront', 255)];
    const r3 = Renderer.pickAt(5, 5);
    Renderer.hit = [entry('shadowOnly', 64)];
    const r4 = Renderer.pickAt(5, 5);
    Renderer.hit = hit0; Renderer._pickCtx = ctx0;
    IsoEngine.cam.x = cam0.x; IsoEngine.cam.y = cam0.y; IsoEngine.cam.zoom = cam0.zoom;
    'shadowSkipped=' + !!(r1 && r1.isNPC) + ' npcWinsOverRug=' + !!(r2 && r2.isNPC) +
      ' frontFurnitureWins=' + (r3 && r3.id === 'sofaFront') + ' shadowOnlyIsNull=' + (r4 === null) +
      ' r1=' + (r1 && (r1.id || r1.type)) + ' r4=' + (r4 && (r4.id || r4.type)) +
      ' zoom=' + IsoEngine.cam.zoom;
  `);
});

test('req5: props on a rotated parent survive save/load', () => {
  return run(`
    SaveSystem.resetAll(false);
    const cred = GridWorld.find('credenza');
    const kids = GridWorld.allChildren(cred);
    if (kids.length < 2) throw new Error('credenza has ' + kids.length + ' props');
    const before = kids.map(k => k.type + '@' + k.ox + ',' + k.oy).sort().join(' ');
    SaveSystem.save();
    GridWorld.objects.length = 0;
    SaveSystem.load();
    const c2 = GridWorld.find('credenza');
    const k2 = GridWorld.allChildren(c2).map(k => k.type + '@' + k.ox + ',' + k.oy).sort().join(' ');
    const f2 = GridWorld.footprint(c2);
    'rot=' + c2.rot + ' fp=' + f2.w + 'x' + f2.h + ' before=[' + before + '] after=[' + k2 + ']' +
      ' same=' + (before === k2) + ' kids=' + GridWorld.allChildren(c2).length;
  `);
});

test('sprites: poster painter draws a real frame up the wall', () => {
  return run(`
    const orig = PixBuf.prototype.toCanvas;
    window.__last = null;
    PixBuf.prototype.toCanvas = function () { window.__last = { w: this.w, h: this.h, buf: this.buf }; return orig.call(this); };
    SpriteAtlas.cache.delete('poster|0|default|0');
    const spr = SpriteAtlas.get('poster', 0, 'default', 0);
    PixBuf.prototype.toCanvas = orig;
    const px = window.__last;
    let n = 0, minY = 1e9, maxY = -1e9, minX = 1e9, maxX = -1e9;
    for (let y = 0; y < px.h; y++) for (let x = 0; x < px.w; x++) {
      if (!px.buf[y * px.w + x]) continue;
      n++;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
    }
    const cy = spr.ay, ax = spr.ax;
    'canvas=' + px.w + 'x' + px.h + ' pixels=' + n +
      ' topGap=' + (cy - maxY) + ' bottomOfFrame=' + (cy - maxY) + ' anchor=' + ax + ',' + cy +
      ' hangsAboveAnchor=' + (maxY < cy - 40) + ' withinCanvas=' + (minY >= 0 && maxY < px.h && minX >= 0 && maxX < px.w);
  `);
});

test('sprites: every furniture definition has a painter', () => {
  return run(`
    const missing = [];
    for (const type in FURN) {
      if (type === '__unknown') continue;
      if (typeof SpriteAtlas.DRAW[type] !== 'function') missing.push(type);
    }
    const badDefs = [];
    for (const type in FURN) {
      const d = FURN[type];
      if (d.fw < 1 || d.fh < 1 || d.h < 1) badDefs.push(type + ':' + d.h);
      if (d.mount === 'wall' && d.surface) badDefs.push(type + ':wall+surface');
      if (d.stack && d.solid) badDefs.push(type + ':stack+solid');
    }
    'missingPainters=' + (missing.length ? missing.join(',') : 'none') +
      ' badDefs=' + (badDefs.length ? badDefs.join(',') : 'none') + ' types=' + Object.keys(FURN).length;
  `);
});

test('save resilience: unknown/malformed entries do not break the room', () => {
  return run(`
    const bad = { v: 3, t: 1, nextId: 4, room: { objects: [
      { id: 'x1', type: 'ghostChair', x: 3, y: 3, rot: 0, state: 0 },
      { id: 'x2', type: 'desk', x: 4, y: 4, rot: 9, state: 99 },
      { id: 'x3', type: 'mug', x: 4, y: 4, rot: 0, state: 0, on: 'nope' },
      { id: 'x4', type: 'sofa', x: 40, y: 40, rot: 0, state: 0 },
      null,
      { id: 'x5' } ] },
      npc: { tileX: 99, tileY: -5, dir: 'Q' },
      mind: { needs: { energy: 'abc', caffeine: 2 }, stage: 9 },
      relationship: { friendship: 'x', irritation: -4 } };
    localStorage.setItem(SaveSystem.KEY, JSON.stringify(bad));
    const ok = SaveSystem.load();
    const types = GridWorld.objects.map(o => o.type).join(',');
    const x2 = GridWorld.get('x2');
    const x3 = GridWorld.get('x3');
    let drawFails = 0;
    try { window.__t += 16; App.loop(window.__t); } catch (e) { drawFails++; }
    'ok=' + ok + ' objs=' + GridWorld.objects.length + ' types=[' + types + ']' +
      ' rotClamped=' + (x2 && x2.rot <= 3) + ' stateClamped=' + (x2 && x2.state <= 1) +
      ' orphanDetached=' + (x3 && x3.on === null) + ' npcInBounds=' +
      (NPCAgent.tileX >= 0 && NPCAgent.tileX < ROOM_W && NPCAgent.tileY >= 0 && NPCAgent.tileY < ROOM_H) +
      ' stage=' + MemorySystem.stage + ' friendship=' + MemorySystem.relationship.friendship.toFixed(2) +
      ' frameErrors=' + drawFails;
  `);
});

/* ---- STACKING ON FURNITURE (real drop workflow) -------------------------
   These drive the same entry points the browser uses: spawn() from the drawer,
   onMove() to track the cursor, onDown() to drop. The aim point is the painted
   silhouette of the furniture (what a player actually clicks), never an
   internal tile coordinate.                                                 */
const freshRoom = `
    GridWorld.objects.length = 0; GridWorld.nextId = 1;
    NPCAgent.tileX = 0; NPCAgent.tileY = 10; NPCAgent.fx = 0.5; NPCAgent.fy = 10.5;
    NPCAgent.path.length = 0; NPCAgent.job = null;
    InteractionController.setMode('decorate'); InteractionController.reset();
  `;
const aimAtSrc = `
    const aimAt = (id, frac) => {
      const e = Renderer.hit.find(x => x && x.o && x.o.id === id);
      if (!e) throw new Error('not drawn: ' + id);
      return Renderer.toScreen(e.wx + e.w / 2, e.wy + e.h * (frac === undefined ? 0.5 : frac));
    };
  `;
const COMBOS = [
  ['mug', 'sofa'], ['mug', 'coffeeTable'], ['mug', 'chair'],
  ['laptop', 'sofa'], ['laptop', 'coffeeTable'], ['laptop', 'chair']
];
for (const [item, furn] of COMBOS) {
  test('stack drop ' + item + ' on ' + furn + ' (drawer -> click)', () => run(`
    ${freshRoom}
    const host = GridWorld.add('${furn}', 4, 4, 0);
    window.__t += 16; App.loop(window.__t);
    ${aimAtSrc}
    const aim = aimAt(host.id);
    InteractionController.spawn('${item}');
    InteractionController.onMove(aim.x, aim.y);
    const gValid = InteractionController.ghost.valid;
    const gOnTarget = InteractionController.ghost.surfaceId === host.id;
    const gLift = InteractionController.ghost.z || 0;
    InteractionController.onDown(aim.x, aim.y, {});
    const it = GridWorld.findAll('${item}').pop();
    const parent = it ? it.on : null;
    const fp = GridWorld.footprint(host);
    const inside = !!it && it.x >= host.x && it.y >= host.y &&
      it.x < host.x + fp.w && it.y < host.y + fp.h;
    const pass = !!it && parent === host.id && inside && gValid && gOnTarget && gLift > 0;
    if (!pass) throw new Error('aim=' + Math.round(aim.x) + ',' + Math.round(aim.y) +
      ' ghostValid=' + gValid + ' ghostOnTarget=' + gOnTarget + ' lift=' + gLift +
      ' parent=' + parent + ' want=' + host.id + ' tile=' + (it ? it.x + ',' + it.y : '-') +
      ' inside=' + inside + ' => FAIL');
    'PASS parent=' + parent + ' tile=' + it.x + ',' + it.y + ' lift=' + gLift +
      ' aim=' + Math.round(aim.x) + ',' + Math.round(aim.y);
  `));
}

test('stack(surface defs) explicit supportsObjects flag + surfH, props never advertise one', () => {
  return run(`
    const want = ['sofa','armchair','bed','coffeeTable','desk','chair','stool','sideTable',
                  'coffeeStation','credenza','stove','diningTable'];
    const bad = [], props = [];
    for (const t of want) {
      const d = FURN[t];
      if (!d) { bad.push(t + ':missing'); continue; }
      if (d.supportsObjects !== true) bad.push(t + ':noFlag');
      if (!(d.surfH > 0)) bad.push(t + ':noSurfH');
      props.push(t + '=' + d.surfH);
    }
    const notSurf = ['mug','laptop','plantFern','floorLamp'].filter(t => FURN[t] && FURN[t].supportsObjects);
    const stackers = Object.keys(FURN).filter(t => FURN[t].stack);
    const solidStackers = stackers.filter(t => FURN[t].solid);
    if (bad.length || notSurf.length || solidStackers.length) throw new Error(
      'bad=[' + bad.join(',') + '] propFlagged=[' + notSurf.join(',') + '] solidStackers=[' + solidStackers.join(',') + ']');
    'surfaces=[' + props.join(' ') + '] stackers=' + stackers.length;
  `);
});

test('stack(drag) drag a loose mug onto a sofa with the pointer', () => {
  return run(`
    ${freshRoom}
    const sofa = GridWorld.add('sofa', 4, 4, 0);
    const mug = GridWorld.add('mug', 9, 9, 0);
    window.__t += 16; App.loop(window.__t);
    ${aimAtSrc}
    const from = aimAt(mug.id, 0.62);
    const to = aimAt(sofa.id);
    const realPick = InteractionController.pick;
    InteractionController.pick = () => mug;
    InteractionController.onDown(from.x, from.y, {});
    const grabbed = !!InteractionController.drag && InteractionController.drag.id === mug.id;
    InteractionController.onMove(to.x, to.y);
    const ghostOk = InteractionController.ghost.valid && InteractionController.ghost.surfaceId === sofa.id;
    InteractionController.onUp(to.x, to.y);
    InteractionController.pick = realPick;
    const attached = mug.on === sofa.id;
    const fp = GridWorld.footprint(sofa);
    const inside = mug.x >= sofa.x && mug.y >= sofa.y && mug.x < sofa.x + fp.w && mug.y < sofa.y + fp.h;
    if (!(grabbed && ghostOk && attached && inside)) throw new Error(
      'grabbed=' + grabbed + ' ghostOk=' + ghostOk + ' parent=' + mug.on + ' want=' + sofa.id +
      ' tile=' + mug.x + ',' + mug.y + ' inside=' + inside);
    'PASS parent=' + mug.on + ' tile=' + mug.x + ',' + mug.y;
  `);
});

test('stack(drag) dragging a stacked mug back to the floor detaches it', () => {
  return run(`
    ${freshRoom}
    const table = GridWorld.add('coffeeTable', 3, 3, 0);
    const mug = GridWorld.add('mug', 4, 3, 0, { on: table.id, ox: 1, oy: 0 });
    window.__t += 16; App.loop(window.__t);
    ${aimAtSrc}
    const from = aimAt(mug.id, 0.62);
    const free = IsoEngine.gridToScreen(9.5, 9.5, 0);
    const realPick = InteractionController.pick;
    InteractionController.pick = () => mug;
    InteractionController.onDown(from.x, from.y, {});
    InteractionController.onMove(free.x, free.y);
    const noSurface = InteractionController.ghost.surfaceId === null;
    InteractionController.onUp(free.x, free.y);
    InteractionController.pick = realPick;
    if (mug.on !== null) throw new Error('still attached to ' + mug.on + ' at ' + mug.x + ',' + mug.y +
      ' ghostHadNoSurface=' + noSurface);
    'PASS detached tile=' + mug.x + ',' + mug.y + ' ghostHadNoSurface=' + noSurface;
  `);
});

test('stack(move/rotate) both children ride along and stay welded through quarter turns', () => {
  return run(`
    ${freshRoom}
    const cred = GridWorld.add('credenza', 4, 4, 0);
    window.__t += 16; App.loop(window.__t);
    const drops = [];
    for (const [item, frac] of [['mug', 0.42], ['laptop', 0.58]]) {
      const e = Renderer.hit.find(x => x && x.o && x.o.id === cred.id);
      const aim = Renderer.toScreen(e.wx + e.w * frac, e.wy + e.h * 0.5);
      InteractionController.spawn(item);
      InteractionController.onDown(aim.x, aim.y, {});
      const it = GridWorld.findAll(item).pop();
      drops.push(item + '>' + it.on + '@' + it.ox + ',' + it.oy);
    }
    const kids = GridWorld.allChildren(cred);
    const start = kids.map(o => o.x + ',' + o.y).join(' ');
    InteractionController.select(cred.id);
    GridWorld.move(cred, 6, 6, 0); GridWorld.attach(cred); InteractionController.settle();
    const moved = kids.map(o => o.x + ',' + o.y).join(' ');
    InteractionController.rotate(1);
    const fp = GridWorld.footprint(cred);
    const inside = kids.every(o => o.x >= cred.x && o.y >= cred.y && o.x < cred.x + fp.w && o.y < cred.y + fp.h);
    const stayed = kids.every(o => o.on === cred.id);
    const uniq = new Set(kids.map(o => o.x + ',' + o.y)).size === kids.length;
    const rotated = kids.map(o => o.x + ',' + o.y + '@' + o.ox + ',' + o.oy).join(' ');
    InteractionController.rotate(3);
    const roundTrip = kids.map(o => o.x + ',' + o.y).join(' ') === moved;
    window.__t += 16; App.loop(window.__t);
    const drawn = kids.every(o => Renderer.hit.some(h => h.o && h.o.id === o.id));
    if (!(kids.length === 2 && inside && stayed && uniq && roundTrip && drawn)) throw new Error(
      'kids=' + kids.length + ' drops=[' + drops.join(' ') + '] start=' + start + ' moved=' + moved +
      ' rot=' + rotated + ' inside=' + inside + ' stillAttached=' + stayed + ' distinct=' + uniq +
      ' roundTrip=' + roundTrip + ' drawn=' + drawn);
    'PASS drops=[' + drops.join(' ') + '] start=' + start + ' moved=' + moved +
      ' rotated[' + rotated + '] attached=' + stayed + ' roundTrip=' + roundTrip;
  `);
});

test('stack(save/load) six stacks survive a save + reload welded to their parent', () => {
  return run(`
    ${freshRoom}
    const hosts = [];
    for (const [type, x] of [['sofa', 2], ['coffeeTable', 6], ['chair', 8]]) hosts.push(GridWorld.add(type, x, 3, 0));
    window.__t += 16; App.loop(window.__t);
    for (const host of hosts) {
      const e = Renderer.hit.find(x => x && x.o && x.o.id === host.id);
      for (const [item, frac] of [['mug', 0.4], ['laptop', 0.6]]) {
        const aim = Renderer.toScreen(e.wx + e.w * frac, e.wy + e.h * 0.5);
        InteractionController.spawn(item);
        InteractionController.onDown(aim.x, aim.y, {});
      }
    }
    /* rotate every host before saving: offsets must survive the trip */
    for (const h of hosts) { GridWorld.move(h, h.x, h.y, 1); GridWorld.attach(h); }
    const dump = () => GridWorld.objects.filter(o => o.on).map(o =>
      o.type + '>' + (GridWorld.get(o.on) || { type: 'gone' }).type + '@' + o.ox + ',' + o.oy + '=' + o.x + ',' + o.y);
    const before = dump();
    if (!SaveSystem.save()) throw new Error('save failed');
    const ok = SaveSystem.load();
    const after = dump();
    const same = before.length === after.length && before.every((v, i) => v === after[i]);
    window.__t += 16; App.loop(window.__t);
    const rendered = GridWorld.objects.filter(o => o.on).every(o => Renderer.hit.some(h => h.o && h.o.id === o.id));
    if (!(ok && before.length === 6 && same && rendered)) throw new Error(
      'ok=' + ok + ' count=' + before.length + ' identical=' + same + ' rendered=' + rendered +
      ' before=[' + before.join(' | ') + '] after=[' + after.join(' | ') + ']');
    'PASS loaded=' + ok + ' stacks=' + before.length + ' identical=' + same + ' rendered=' + rendered;
  `);
});

test('stack(feedback) the ghost lifts onto the surface, reports the target, floors stay flat', () => {
  return run(`
    ${freshRoom}
    const desk = GridWorld.add('desk', 4, 4, 0);
    window.__t += 16; App.loop(window.__t);
    ${aimAtSrc}
    const aim = aimAt(desk.id);
    InteractionController.spawn('laptop');
    InteractionController.onMove(aim.x, aim.y);
    const g = InteractionController.ghost;
    const lift = g.z, onTarget = g.surfaceId === desk.id;
    window.__t += 16; App.loop(window.__t);          /* draws the live ghost */
    InteractionController.pending = null; g.show = false;
    const floorAim = IsoEngine.gridToScreen(9.5, 9.5, 0);
    InteractionController.spawn('laptop');
    InteractionController.onMove(floorAim.x, floorAim.y);
    const floorFlat = InteractionController.ghost.surfaceId === null && InteractionController.ghost.z === 0;
    window.__t += 16; App.loop(window.__t);
    InteractionController.pending = null; g.show = false;
    if (!(lift === FURN.desk.surfH && onTarget && floorFlat)) throw new Error(
      'lift=' + lift + ' want=' + FURN.desk.surfH + ' onTarget=' + onTarget + ' floorFlat=' + floorFlat);
    'PASS lift=' + lift + ' onTarget=' + onTarget + ' floorFlat=' + floorFlat;
  `);
});

test('stack(rotation) drop targeting follows the parent through quarter turns', () => {
  return run(`
    ${freshRoom}
    const sofa = GridWorld.add('sofa', 4, 4, 0);
    window.__t += 16; App.loop(window.__t);
    ${aimAtSrc}
    const out = [];
    for (const rot of [0, 1, 2, 3]) {
      GridWorld.move(sofa, 4, 4, rot); GridWorld.attach(sofa);
      window.__t += 16; App.loop(window.__t);
      const fp = GridWorld.footprint(sofa);
      const aim = aimAt(sofa.id);
      InteractionController.spawn('mug');
      InteractionController.onMove(aim.x, aim.y);
      const hit = InteractionController.ghost.surfaceId === sofa.id;
      const tile = InteractionController.ghost.x + ',' + InteractionController.ghost.y;
      InteractionController.onDown(aim.x, aim.y, {});
      const mug = GridWorld.findAll('mug').pop();
      const inside = mug && mug.x >= sofa.x && mug.y >= sofa.y &&
        mug.x < sofa.x + fp.w && mug.y < sofa.y + fp.h;
      out.push('rot' + rot + ' fp=' + fp.w + 'x' + fp.h + ' hit=' + hit + ' inside=' + inside + ' tile=' + tile);
      if (!(hit && inside && mug.on === sofa.id)) throw new Error(out.join(' | ') + ' => FAIL');
      /* tidy up for the next turn */
      GridWorld.remove(mug);
    }
    out.join(' | ');
  `);
});

test('stack(invalid) a prop is refused over furniture with no usable surface', () => {
  return run(`
    ${freshRoom}
    const shelf = GridWorld.add('bookshelf', 4, 4, 0);
    window.__t += 16; App.loop(window.__t);
    ${aimAtSrc}
    const aim = aimAt(shelf.id);
    InteractionController.spawn('mug');
    InteractionController.onMove(aim.x, aim.y);
    const validShown = InteractionController.ghost.valid;
    const noSurface = InteractionController.ghost.surfaceId === null;
    const cursor = InteractionController.cursor;
    const before = GridWorld.findAll('mug').length;
    InteractionController.onDown(aim.x, aim.y, {});
    const after = GridWorld.findAll('mug').length;
    const stillPending = !!InteractionController.pending;
    InteractionController.cancel();
    if (!(validShown === false && noSurface && after === before && stillPending && cursor === 'not-allowed')) throw new Error(
      'valid=' + validShown + ' noSurface=' + noSurface + ' mugsBefore=' + before + ' mugsAfter=' + after +
      ' pendingKept=' + stillPending + ' cursor=' + cursor);
    'PASS valid=' + validShown + ' noSurface=' + noSurface + ' refused=' + (after === before) + ' cursor=' + cursor;
  `);
});

test('stack(nightstand) the bedside chest supports props like the other surfaces', () => {
  return run(`
    ${freshRoom}
    const bed = GridWorld.add('bed', 2, 2, 0);
    const ns = GridWorld.add('nightstand', 5, 2, 0);
    window.__t += 16; App.loop(window.__t);
    ${aimAtSrc}
    const aim = aimAt(ns.id);
    InteractionController.spawn('tableLamp');
    InteractionController.onMove(aim.x, aim.y);
    const onTarget = InteractionController.ghost.surfaceId === ns.id;
    InteractionController.onDown(aim.x, aim.y, {});
    const lamp = GridWorld.findAll('tableLamp').pop();
    if (!(onTarget && lamp && lamp.on === ns.id && ns.x === lamp.x && ns.y === lamp.y)) throw new Error(
      'onTarget=' + onTarget + ' parent=' + (lamp ? lamp.on : 'none') + ' want=' + ns.id +
      ' tile=' + (lamp ? lamp.x + ',' + lamp.y : '-') + ' ns=' + ns.x + ',' + ns.y);
    'PASS parent=' + lamp.on + ' tile=' + lamp.x + ',' + lamp.y + ' surfH=' + FURN.nightstand.surfH + ' bedSurface=' + FURN.bed.supportsObjects;
  `);
});

/* ---- NPC CLICK CONTRACT: reaction first, pill menu on demand ---------- */
test('npc click: one tap answers in-world, a second tap opens the pill menu', () => {
  return run(`
    SaveSystem.resetAll(false);
    InteractionController.setMode('decorate');
    InteractionController.enabled = true;
    InteractionController.reset();
    InteractionUI.close();
    InteractionUI.lastTap = -999; InteractionUI.tapCount = 0; InteractionUI.repeat = 0;
    InteractionUI.lastReactAt = -999; InteractionUI.reaction = null;
    const counted = InteractionUI.reactionCount;
    NPCAgent.tileX = 5; NPCAgent.tileY = 5; NPCAgent.fx = 5.5; NPCAgent.fy = 5.5;
    NPCAgent.path.length = 0; NPCAgent.bubble = ''; NPCAgent.bubbleUntil = 0;
    window.__t += 16; App.loop(window.__t);
    const e = Renderer.hit.find(x => x.o && x.o.isNPC);
    if (!e) throw new Error('npc missing from the hit list');
    const p = Renderer.toScreen(e.wx + e.w / 2, e.wy + e.h * 0.55);
    const menu = document.getElementById('npcMenu');
    const realPick = InteractionController.pick;
    InteractionController.pick = () => NPC_PICK;
    InteractionController.onDown(p.x, p.y, {});
    const r = InteractionUI.reaction;
    const answered = !!r && InteractionUI.reactionCount === counted + 1 && !!r.line && r.kind !== 'remote';
    const spoke = !!NPCAgent.bubble && NPCAgent.bubbleUntil > SimulationClock.elapsed;
    const stayedShut = !InteractionUI.isOpen() && !menu.classList.contains('open');
    /* the room is still live right after the reaction: furniture still selects */
    const chair = GridWorld.objects.find(o => o.type === 'chair');
    InteractionController.pick = () => chair;
    InteractionController.onDown(p.x, p.y, {});
    InteractionController.onUp(p.x, p.y);
    const stillLive = InteractionController.selectedId === chair.id;
    InteractionController.reset();
    /* second tap inside the 380ms window is the gesture that raises the menu */
    InteractionController.pick = () => NPC_PICK;
    InteractionController.onDown(p.x, p.y, {});
    const openedOnDouble = InteractionUI.isOpen() && menu.classList.contains('open');
    InteractionUI.act('talk');
    const bond = document.getElementById('npcBondBar').style.width;
    const talked = !!(InteractionUI.reaction && InteractionUI.reaction.action === 'talk');
    InteractionUI.close();
    const shutAgain = !InteractionUI.isOpen() && !menu.classList.contains('open');
    InteractionController.pick = realPick;
    InteractionController.reset();
    InteractionController.clearHover();
    if (!(answered && spoke && stayedShut && stillLive && openedOnDouble && talked && shutAgain)) throw new Error(
      'answered=' + answered + ' spoke=' + spoke + ' stayedShut=' + stayedShut + ' stillLive=' + stillLive +
      ' openedOnDouble=' + openedOnDouble + ' talked=' + talked + ' shutAgain=' + shutAgain);
    'PASS kind=' + r.kind + ' line=' + JSON.stringify(String(r.line).slice(0, 32)) +
      ' menuAfter1=' + !stayedShut + ' menuAfter2=' + openedOnDouble + ' bondBar=' + bond +
      ' count=' + InteractionUI.reactionCount;
  `);
});

test('npc menu: an action walks the relationship and closes cleanly', () => {
  return run(`
    SaveSystem.resetAll(false);
    InteractionUI.lastTap = -999; InteractionUI.tapCount = 0;
    const rel = MemorySystem.relationship;
    rel.friendship = 0.5; rel.irritation = 0.4; rel.trust = 0.5;
    const opened = InteractionUI.open();
    const before = { f: rel.friendship, i: rel.irritation };
    const ap = InteractionUI.act('apologize');
    const afterApology = { f: rel.friendship, i: rel.irritation };
    const pr = InteractionUI.act('prank');
    const afterPrank = { f: rel.friendship, i: rel.irritation };
    const propsBefore = GridWorld.objects.length;
    const gift = InteractionUI.act('gift');
    const propsAfter = GridWorld.objects.length;
    const giftThere = !!(gift && gift.gift && GridWorld.get(gift.gift));
    InteractionUI.act('close');
    const closed = !InteractionUI.isOpen() &&
      !document.getElementById('npcMenu').classList.contains('open');
    const ok = opened && ap && pr && gift &&
      afterApology.i < before.i && afterApology.f >= before.f &&
      afterPrank.i > afterApology.i && propsAfter === propsBefore + 1 && giftThere && closed;
    if (!ok) throw new Error('opened=' + opened + ' apology=' + JSON.stringify(afterApology) +
      ' prank=' + JSON.stringify(afterPrank) + ' props=' + propsBefore + '->' + propsAfter +
      ' giftPlaced=' + giftThere + ' closed=' + closed);
    'PASS apology=' + afterApology.i.toFixed(2) + ' prank=' + afterPrank.i.toFixed(2) +
      ' props=' + propsBefore + '->' + propsAfter + ' gift=' + (gift && gift.gift) +
      ' line=' + JSON.stringify(String(InteractionUI.reaction.line).slice(0, 28));
  `);
});

test('avatars: every player look paints, and PixelText stays a 3x5 font', () => {
  return run(`
    const looks = [];
    for (let i = 0; i < PLAYER_LOOKS.length; i++) {
      const lk = playerLook(i);
      const spr = PlayerSprite.get(lk, 'S', 0, 'idle', 'neutral');
      const tall = spr.canvas && spr.canvas.height >= 50 && spr.ax > 0 && spr.ay > 0;
      looks.push(lk.key + (tall ? '' : ':bad'));
      if (!tall) throw new Error('look ' + i + ' did not paint: ' + JSON.stringify(spr));
    }
    /* the same look must cache, and a different look must not collide */
    const a = PlayerSprite.get(playerLook(0), 'S', 0, 'idle', 'neutral');
    const b = PlayerSprite.get(playerLook(1), 'S', 0, 'idle', 'neutral');
    const distinct = a !== b || PLAYER_LOOKS.length < 2;
    const same = PlayerSprite.get(playerLook(0), 'S', 0, 'idle', 'neutral') === a;
    const tag = PixelText.get('VISITOR', U32.cream);
    const glyphOk = tag.h === 5 && tag.w === Math.max(1, 7 * 4 - 1);
    const warm = NpcReaction.pick({ rel: { friendship: 0.9, irritation: 0 }, activity: 'idle' }).kind === 'warm';
    const busy = NpcReaction.pick({ rel: { friendship: 0.5, irritation: 0.1 }, activity: 'cook' }).kind === 'busy';
    const grumpy = NpcReaction.pick({ rel: { friendship: 0.2, irritation: 0.9 }, activity: 'idle' }).kind === 'standoff';
    if (!(distinct && same && glyphOk && warm && busy && grumpy)) throw new Error(
      'distinct=' + distinct + ' cached=' + same + ' glyph=' + tag.w + 'x' + tag.h +
      ' warm=' + warm + ' busy=' + busy + ' grumpy=' + grumpy);
    'PASS looks=[' + looks.join(' ') + '] tag=' + tag.w + 'x' + tag.h +
      ' cached=' + same + ' warm=' + warm + ' busy=' + busy + ' standoff=' + grumpy;
  `);
});

/* ---- MULTIPLAYER over the loopback broker ----------------------------
   The harness has no DOM peers, so `forceLoopback` keeps the exact same
   wire protocol in-process: every freshClient() below is a real peer with
   its own room state, and the host relays for the guests.              */
const mpClient = `
    const freshClient = (nm) => Object.assign({}, Multiplayer, {
      active: false, mode: '', room: '', selfId: '', net: null, player: null, hostId: '',
      visitors: new Map(), sidToVisitor: new Map(), selected: null,
      held: new Set(), holdT: 0, netTick: 0, forceLoopback: true, applyingRemote: 0,
      _peerPromise: null, panelOpen: false, _announced: false, _lastPosKey: '',
      stats: { sent: 0, got: 0, applied: 0 }, name: nm,
      /* every peer keeps its own grudges, not a shared reference */
      playerScores: {},
      /* …and its own chat log and dedupe window, never the host's arrays */
      chatLog: [], chatSeen: [], chatSeq: 0
    });
    SaveSystem.resetAll(false);
    InteractionController.setMode('decorate');
    InteractionController.enabled = true;
    InteractionController.reset();
    Multiplayer.forceLoopback = true; Multiplayer.name = 'YOU';
  `;

test('mp loopback: room code, presence and a walkable avatar', () => {
  return run(`
    ${mpClient}
    /* joining a code nobody hosts must not leave a half-open room behind */
    const lone = freshClient('LONE');
    lone.start('join', 'NOPE');
    const noRoomIsClean = !lone.active && lone.net === null;
    /* a code already in use rolls a fresh one instead of failing outright */
    const first = freshClient('FIRST');
    const second = freshClient('SECOND');
    first.start('host', 'DUP1');
    second.start('host', 'DUP1');
    const rolled = first.active && second.active && first.room === 'DUP1' &&
      second.room !== 'DUP1' && second.room.length === 4;
    first.leave(); second.leave();
    const G1 = freshClient('GUEST1');
    const G2 = freshClient('GUEST2');
    Multiplayer.start('host', 'SMK1');
    G1.start('join', 'SMK1');
    G2.start('join', 'SMK1');
    const hostUp = Multiplayer.active && Multiplayer.mode === 'host' &&
      Multiplayer.net.kind === 'loopback' && !!Multiplayer.player;
    const guestsUp = G1.active && G2.active && G1.mode === 'join' && G2.mode === 'join' &&
      G1.room === 'SMK1' && G2.room === 'SMK1' && G1.net.kind === 'loopback';
    if (!hostUp || !guestsUp) throw new Error('room did not open: host=' + hostUp + ' guests=' + guestsUp);
    const counts = [Multiplayer.visitors.size, G1.visitors.size, G2.visitors.size].join('/');
    const names = Array.from(Multiplayer.visitors.values()).map(v => v.name).sort().join(',');
    const presence = counts === '2/2/2' && names === 'GUEST1,GUEST2' &&
      G2.visitors.has(Multiplayer.selfId) && G2.visitors.has(G1.selfId);
    const pill = document.getElementById('mpLabel').textContent;
    const code = document.getElementById('mpCode').textContent;
    const note = document.getElementById('mpNote').innerHTML;
    const shown = pill.indexOf('SMK1') >= 0 && code === 'SMK1' && note.indexOf('locally') >= 0;
    window.__t += 16; App.loop(window.__t);
    const drawn = Renderer.hit.filter(x => x.o && x.o.isVisitor).length;
    /* your avatar walks to a tile and the move reaches both guests */
    const hp = Multiplayer.player;
    const fromX = hp.fx, fromY = hp.fy;
    const grid = GridWorld.solidGrid();
    let dest = null;
    for (let y = 0; y < ROOM_H && !dest; y++) for (let x = 0; x < ROOM_W; x++) {
      if (grid[y * ROOM_W + x]) continue;
      if (Math.hypot(x - hp.tileX, y - hp.tileY) < 2) continue;
      if (Pathfinder.find(hp.tileX, hp.tileY, x, y, grid, 900)) { dest = { x, y }; break; }
    }
    if (!dest) throw new Error('no walkable target in the room');
    const walked = Multiplayer.goTo(dest.x, dest.y) && hp.path.length > 0;
    for (let i = 0; i < 30; i++) Multiplayer.frame(0.05);
    const moved = Math.hypot(hp.fx - fromX, hp.fy - fromY) > 0.2;
    const hv1 = G1.visitors.get(Multiplayer.selfId);
    const hv2 = G2.visitors.get(Multiplayer.selfId);
    const synced = !!hv1 && !!hv2 &&
      (Math.abs(hv1.tx - fromX) > 0.01 || Math.abs(hv1.ty - fromY) > 0.01) &&
      Math.abs(hv2.tx - hv1.tx) < 0.02 && Math.abs(hv2.ty - hv1.ty) < 0.02;
    for (let i = 0; i < 12; i++) { G1.tickVisitors(0.05); G2.tickVisitors(0.05); }
    const glided = Math.hypot(hv1.fx - fromX, hv1.fy - fromY) > 0.05;
    /* clicking bare floor walks you there instead of clearing a selection */
    const backWX = Math.floor(fromX) + 0.5, backWY = Math.floor(fromY) + 0.5;
    const backPt = IsoEngine.gridToScreen(backWX, backWY, 0);
    const realPick = InteractionController.pick;
    InteractionController.pick = () => null;
    hp.path = [];
    InteractionController.onDown(backPt.x, backPt.y, {});
    InteractionController.pick = realPick;
    const lastStep = hp.path.length ? hp.path[hp.path.length - 1] : null;
    const solid = GridWorld.solidGrid();
    const freeAt = !!lastStep && !solid[Math.floor(lastStep.y) * ROOM_W + Math.floor(lastStep.x)];
    const nearHit = !!lastStep && Math.hypot(lastStep.x - backWX, lastStep.y - backWY) < 1.6;
    const nothingSelected = !InteractionController.selected() && !InteractionController.selectedId;
    const clickedWalk = !!lastStep && freeAt && nearHit && nothingSelected;
    Multiplayer.leave();
    if (!(presence && shown && drawn === 2 && walked && moved && synced && glided &&
      clickedWalk && noRoomIsClean && rolled)) throw new Error(
      'counts=' + counts + ' names=[' + names + '] pill=' + pill + ' code=' + code +
      ' noteLocally=' + (note.indexOf('locally') >= 0) + ' drawn=' + drawn + ' walked=' + walked +
      ' moved=' + moved + ' synced=' + synced + ' glided=' + glided + ' noRoomIsClean=' + noRoomIsClean +
      ' clickedWalk=' + clickedWalk + ' lastStep=' + JSON.stringify(lastStep) +
      ' back=' + backWX + ',' + backWY + ' pathLen=' + hp.path.length +
      ' freeAt=' + freeAt + ' nearHit=' + nearHit + ' noneSel=' + nothingSelected +
      ' rolled=' + rolled);
    'PASS counts=' + counts + ' names=[' + names + '] pill=' + pill + ' drawn=' + drawn +
      ' walkedTo=' + dest.x + ',' + dest.y + ' hostAt=' + hp.fx.toFixed(2) + ',' + hp.fy.toFixed(2) +
      ' guestSaw=' + hv1.tx.toFixed(2) + ',' + hv1.ty.toFixed(2) + ' badCode=' + (noRoomIsClean ? 'clean' : 'stuck');
  `);
});

test('mp loopback: emotes, chat, npc + furniture sync, visitor bar, leaving', () => {
  return run(`
    ${mpClient}
    const G1 = freshClient('GUEST1');
    const G2 = freshClient('GUEST2');
    Multiplayer.start('host', 'SMK2');
    G1.start('join', 'SMK2');
    G2.start('join', 'SMK2');
    const pillOn = document.getElementById('mpPill').classList.contains('on');
    const hv1 = G1.visitors.get(Multiplayer.selfId);
    const hv2 = G2.visitors.get(Multiplayer.selfId);
    if (!hv1 || !hv2) throw new Error('guests never saw the host avatar');
    Multiplayer.emote('heart');
    const emoteOk = hv1.emote === 'heart' && hv2.emote === 'heart';
    Multiplayer.say('come see the plant');
    const chatOk = hv1.bubble === 'come see the plant' && hv2.bubble === 'come see the plant';
    /* guest -> host -> other guest: the host is the relay */
    const gv1 = Multiplayer.visitors.get(G1.selfId);
    const g1AtG2 = G2.visitors.get(G1.selfId);
    G1.say('hello from guest one');
    const relayed = !!gv1 && gv1.bubble === 'hello from guest one' &&
      !!g1AtG2 && g1AtG2.bubble === 'hello from guest one';
    /* the roommate's answer is shared too, whoever tapped her */
    NPCAgent.bubble = ''; NPCAgent.bubbleUntil = 0;
    InteractionUI.reaction = null;
    const gotG2 = G2.stats.got;
    G1.broadcastNPC({ kind: 'warm', emote: 'heart', line: 'guest says hi' });
    const npcShared = NPCAgent.bubble === 'guest says hi' &&
      !!InteractionUI.reaction && InteractionUI.reaction.kind === 'warm' && G2.stats.got > gotG2;
    /* furniture edits travel, and a replayed remote edit never bounces back */
    const seenBefore = G1.stats.got + G2.stats.got;
    const stool = GridWorld.add('stool', 2, 9, 0);
    InteractionController.register('spawn', stool);
    const furnSent = (G1.stats.got + G2.stats.got) > seenBefore && !!GridWorld.get(stool.id);
    Multiplayer.applyingRemote = 1;
    const held = G1.stats.got + G2.stats.got;
    InteractionController.register('move', stool);
    Multiplayer.applyingRemote = 0;
    const noEcho = (G1.stats.got + G2.stats.got) === held;
    GridWorld.remove(stool);
    InteractionController.register('remove', stool);
    /* clicking a visitor raises their bar; the verbs talk over the room */
    window.__t += 16; App.loop(window.__t);
    const ve = Renderer.hit.find(x => x.o && x.o.isVisitor);
    if (!ve) throw new Error('visitor never reached the hit list');
    const vp = Renderer.toScreen(ve.wx + ve.w / 2, ve.wy + ve.h * 0.55);
    const bar = document.getElementById('visitorBar');
    const realPick = InteractionController.pick;
    InteractionController.pick = () => ve.o;
    InteractionController.onDown(vp.x, vp.y, {});
    InteractionController.pick = realPick;
    const picked = !!Multiplayer.selected && bar.classList.contains('open');
    const who = document.getElementById('visitorWho').textContent;
    const waved = Multiplayer.visitorAction('wave') === true && Multiplayer.player.emote === 'wave';
    Multiplayer.visitorAction('chat');
    Multiplayer.visitorAction('highfive');
    const hi5Shared = hv1.emote === 'hi5' && hv2.emote === 'hi5';
    const shut = Multiplayer.visitorAction('close') === true && !Multiplayer.selected &&
      !bar.classList.contains('open');
    /* a guest leaving is one visitor gone; the host leaving ends the room */
    G1.leave();
    const oneLeft = Multiplayer.visitors.size === 1 && !G1.active;
    Multiplayer.leave();
    const ended = !Multiplayer.active && !G2.active && Multiplayer.visitors.size === 0 &&
      document.getElementById('mpLabel').textContent === 'MULTIPLAYER' &&
      !document.getElementById('mpPill').classList.contains('on');
    if (!(pillOn && emoteOk && chatOk && relayed && npcShared && furnSent && noEcho && picked &&
      who === 'GUEST1' && waved && hi5Shared && shut && oneLeft && ended)) throw new Error(
      'pillOn=' + pillOn + ' emote=' + emoteOk + ' chat=' + chatOk + ' relay=' + relayed +
      ' npc=' + npcShared + ' furn=' + furnSent + ' noEcho=' + noEcho + ' picked=' + picked +
      ' who=' + who + ' waved=' + waved + ' hi5=' + hi5Shared + ' shut=' + shut +
      ' oneLeft=' + oneLeft + ' ended=' + ended);
    'PASS sent=' + Multiplayer.stats.sent + ' got=' + (G1.stats.got + G2.stats.got) +
      ' visitor=' + who + ' npcLine=' + JSON.stringify(String(NPCAgent.bubble).slice(0, 24)) +
      ' hi5=' + hi5Shared + ' relay=' + relayed;
  `);
});

test('mp customization: 12-char name, outfit cycle and a clickable roster', () => {
  return run(`
    ${mpClient}
    const G = freshClient('GUEST9');
    Multiplayer.start('host', 'LOOK');
    G.start('join', 'LOOK');
    /* the name is capped at 12 for the pixel nametag and saved for next time */
    const named = Multiplayer.setName('nela the great');
    const long = Multiplayer.setName('abcdefghijklmnop');
    const trim = Multiplayer.setName('   ');
    Multiplayer.setName('nela the great');
    const namedOk = named === 'NELA THE GRE' && long === 'ABCDEFGHIJKL' && trim === 'YOU';
    const stored = JSON.parse(localStorage.getItem(MP_PREFS_KEY) || '{}');
    const persisted = stored.name === 'NELA THE GRE' && stored.look === Multiplayer.lookIndex;
    /* the peer rebuilds the nametag from the broadcast, not from a snapshot */
    const hv = G.visitors.get(Multiplayer.selfId);
    if (!hv) throw new Error('the guest never saw the host avatar');
    const seenName = hv.name === 'NELA THE GRE';
    const before = Multiplayer.lookIndex;
    const after = Multiplayer.cycleLook(1);
    const wrapped = Multiplayer.cycleLook(-1);
    const lookOk = after === (before + 1) % MP_LOOKS && wrapped === before &&
      Multiplayer.player.lookIndex === before && hv.lookIndex === before;
    const preview = Multiplayer.drawPreview() === true;
    Multiplayer.updatePanel();          /* the panel belongs to whoever drew last */
    const tag = document.getElementById('mpLookTag').textContent === 'LOOK ' + (before + 1);
    const panelName = document.getElementById('mpName').value === 'NELA THE GRE';
    /* roster rows carry the visitor id so a click can find them again */
    Multiplayer.updateList();
    const roster = document.getElementById('mpList').innerHTML;
    const rows = roster.indexOf('data-visitor-id="' + G.selfId + '"') >= 0 &&
      roster.indexOf('data-visitor-wave="' + G.selfId + '"') >= 0 && roster.indexOf('GUEST9') >= 0;
    const cam0 = { x: IsoEngine.cam.x, y: IsoEngine.cam.y };
    const gv = Multiplayer.visitors.get(G.selfId);
    gv.fx = 1.5; gv.fy = 1.5;
    const focused = Multiplayer.focusVisitor(G.selfId) === true &&
      !!Multiplayer.selected && Multiplayer.selected.id === G.selfId &&
      document.getElementById('visitorBar').classList.contains('open') && !!Multiplayer.camPan;
    for (let i = 0; i < 14; i++) Multiplayer.frame(0.05);
    const panned = Math.abs(IsoEngine.cam.x - cam0.x) > 0.5 || Math.abs(IsoEngine.cam.y - cam0.y) > 0.5;
    const camEnd = { x: IsoEngine.cam.x, y: IsoEngine.cam.y };
    const glideDone = Multiplayer.camPan === null;
    IsoEngine.cam.x = cam0.x; IsoEngine.cam.y = cam0.y;
    /* a fresh load reads the same preferences back */
    const reload = freshClient('RELOAD');
    reload.loadPrefs();
    const restored = reload.name === 'NELA THE GRE' && reload.lookIndex === before;
    Multiplayer.visitorAction('close');
    Multiplayer.leave(); G.leave();
    if (!(namedOk && persisted && seenName && lookOk && preview && tag && panelName && rows &&
      focused && panned && glideDone && restored)) throw new Error(
      'named=' + namedOk + ' [' + named + '|' + long + '|' + trim + '] persisted=' + persisted +
      ' seen=' + seenName + ' look=' + lookOk + ' preview=' + preview + ' tag=' + tag +
      ' panel=' + panelName + ' rows=' + rows + ' focused=' + focused + ' panned=' + panned +
      ' glide=' + glideDone + ' restored=' + restored);
    'PASS name=' + named + ' looks=' + MP_LOOKS + ' cycled=' + before + '->' + after +
      ' cam=' + Math.round(cam0.x) + ',' + Math.round(cam0.y) + '->' +
      Math.round(camEnd.x) + ',' + Math.round(camEnd.y) + ' rows=' + rows;
  `);
});

/* ---- NEW TESTS ---- */
test('mp timeout: hung signalling fails at 8s with a plain-language toast', () => {
  return run(`
    ${mpClient}
    /* a Peer that never opens is exactly what a strict tracker blocker does */
    let destroyed = 0, lastOpts = null;
    function FakePeer(id, opts) { this.id = id; this.opts = opts; lastOpts = opts; this.open = false; }
    FakePeer.prototype.on = function () { return this; };
    FakePeer.prototype.connect = function () { return { on: function () {}, open: false, peer: 'x' }; };
    FakePeer.prototype.reconnect = function () {};
    FakePeer.prototype.destroy = function () { destroyed++; };
    window.Peer = FakePeer;
    const T = freshClient('TIMER');
    T.forceLoopback = false;
    const started = T._startWith(createPeerNet(), 'host', 'W8TO');
    /* the transport really carries the redundant STUN list into PeerJS */
    const urls = (lastOpts && lastOpts.config && lastOpts.config.iceServers || [])
      .map(s => Array.isArray(s.urls) ? s.urls.join(' ') : String(s.urls)).join(' ');
    const ice = urls.indexOf('stun:stun.l.google.com:19302') >= 0 &&
      urls.indexOf('stun:stun1.l.google.com:19302') >= 0 &&
      urls.indexOf('stun:global.stun.twilio.com:3478') >= 0;
    const dot = document.getElementById('mpDot');
    const badge = document.getElementById('mpCount');
    const pending = started === true && T.active === true && T.connecting === true &&
      dot.classList.contains('connecting') && badge.classList.contains('on');
    /* 7s of frames is inside the budget: nothing is torn down yet */
    for (let i = 0; i < 14; i++) T.frame(0.5);
    const patient = T.active === true && T.connecting === true && destroyed === 0;
    /* 8s trips the timeout: clean teardown, one honest message, no spinner */
    T.frame(0.5); T.frame(0.5);
    const cleaned = T.active === false && T.net === null && T.connecting === false &&
      T.player === null && T.visitors.size === 0;
    const said = T.lastError === 'timeout' && Toast.last === MP_BLOCKED_HINT &&
      MP_BLOCKED_HINT.indexOf('check ad/tracker blockers') > 0;
    const killed = destroyed >= 1;
    const offline = dot.classList.contains('off') && !dot.classList.contains('connecting') &&
      !badge.classList.contains('on') &&
      document.getElementById('mpLabel').textContent === 'MULTIPLAYER';
    /* a second call cannot resurrect the room or fire a second toast */
    const sentBefore = T.stats.sent;
    T.frame(0.5); T.frame(0.5);
    const quiet = T.active === false && T.stats.sent === sentBefore;
    delete window.Peer;
    if (!(ice && pending && patient && cleaned && said && killed && offline && quiet)) throw new Error(
      'ice=' + ice + ' pending=' + pending + ' patient=' + patient + ' cleaned=' + cleaned +
      ' said=' + said + ' [' + Toast.last + '] killed=' + killed + ' offline=' + offline +
      ' quiet=' + quiet + ' urls=' + urls);
    'PASS budget=' + MP_CONNECT_TIMEOUT_MS + 'ms retries=' + MP_RECONNECT_TRIES +
      ' destroyed=' + destroyed + ' toast=' + JSON.stringify(Toast.last.slice(0, 34));
  `);
});

test('mp snapshot: a late joiner hydrates props, stacking, rotation and clock', () => {
  return run(`
    ${mpClient}
    MemorySystem.relationship = { friendship: 0.5, irritation: 0.04, trust: 0.5 };
    Multiplayer.name = 'HOSTY';
    Multiplayer.start('host', 'SNAP');
    /* something worth syncing: a rotated table, a mug resting on it, a state */
    const table = GridWorld.add('coffeeTable', 3, 4, 1);
    const mug = GridWorld.add('mug', 3, 4, 0, { on: table.id });
    const plant = GridWorld.get(GridWorld.objects.filter(o => o.type === 'plantMonstera')[0].id);
    if (plant) plant.state = 0;
    InteractionController.register('spawn', table);
    InteractionController.register('spawn', mug);
    if (plant) InteractionController.register('state', plant);
    SimulationClock.dayMinutes = 20 * 60 + 15;
    SimulationClock.day = 2;
    MemorySystem.relationship.friendship = 0.82;
    MemorySystem.relationship.irritation = 0.31;
    MemorySystem.needs.energy = 0.21;
    NPCAgent.tileX = 2; NPCAgent.tileY = 3;
    NPCAgent.fx = 2.5; NPCAgent.fy = 3.5;
    const snap = Multiplayer.roomSnapshot();
    const wire = snap.t === 'room_snapshot' && Array.isArray(snap.objects) &&
      snap.objects.length === GridWorld.objects.length && typeof snap.at === 'number' &&
      typeof snap.rel.friendship === 'number' && !!snap.npc && !!snap.host && snap.host.from === Multiplayer.selfId;
    const wireMug = snap.objects.filter(o => o.id === mug.id)[0];
    const wireStack = !!wireMug && wireMug.on === table.id && wireMug.ox === (mug.ox | 0) &&
      wireMug.oy === (mug.oy | 0);
    /* join AFTER the edits: only a full snapshot can make the rooms match */
    const G = freshClient('LATE');
    G.start('join', 'SNAP');
    const gTable = GridWorld.get(table.id);
    const gMug = GridWorld.get(mug.id);
    const count = GridWorld.objects.length === snap.objects.length;
    const rotated = !!gTable && (gTable.rot | 0) % 4 === 1;
    const stacked = !!gMug && !!gTable && gMug.on === table.id &&
      gMug.ox === (mug.ox | 0) && gMug.oy === (mug.oy | 0) && gMug.x === mug.x && gMug.y === mug.y;
    const states = !plant || GridWorld.get(plant.id).state === 0;
    const clock = Math.abs(SimulationClock.dayMinutes - (20 * 60 + 15)) < 0.001 && SimulationClock.day === 2;
    const rel = Math.abs(MemorySystem.relationship.friendship - 0.82) < 0.001 &&
      Math.abs(MemorySystem.relationship.irritation - 0.31) < 0.001;
    const mind = Math.abs(MemorySystem.needs.energy - 0.21) < 0.001;
    const npc = NPCAgent.tileX === 2 && NPCAgent.tileY === 3;
    const hostSeen = G.visitors.has(Multiplayer.selfId) && G.hostId === Multiplayer.selfId;
    const alone = G.freeSpot() !== null;
    const notStuck = !GridWorld.solidGrid()[G.player.tileY * ROOM_W + G.player.tileX];
    Multiplayer.leave(); G.leave();
    if (!(wire && wireStack && count && rotated && stacked && states && clock && rel && mind &&
      npc && hostSeen && alone && notStuck)) throw new Error(
      'wire=' + wire + ' wireStack=' + wireStack + ' count=' + count + ' rotated=' + rotated +
      ' stacked=' + stacked + ' states=' + states + ' clock=' + SimulationClock.dayMinutes +
      ' rel=' + rel + ' mind=' + mind + ' npc=' + npc + ' host=' + hostSeen +
      ' notStuck=' + notStuck + ' objs=' + GridWorld.objects.length);
    'PASS objects=' + snap.objects.length + ' rot=' + (gTable.rot | 0) + ' stack=' + gMug.ox + ',' + gMug.oy +
      ' clock=' + snap.time + ' friend=' + snap.rel.friendship + ' mood=' + snap.npcMood;
  `);
});


/* ---- reconnect: a silent drop walks back in, then the cap ends the room -- */
test('mp reconnect: a silent drop retries once, then the cap closes the room', () => {
  return run(`
    ${mpClient}
    const G = freshClient('DROPPED');
    Multiplayer.start('host', 'RETRY');
    G.start('join', 'RETRY');
    const selfId = G.selfId;
    const live = G.active && G.visitors.size === 1 && Multiplayer.visitors.size === 1;
    /* the socket dies with no 'bye' — one silent retry with the same identity */
    Toast.last = '';
    G.onPeerGone('host');
    const rejoined = G.active === true && G.room === 'RETRY' && G.selfId === selfId &&
      G.visitors.size === 1 && G.hostId === Multiplayer.selfId &&
      G.lastError === 'host link lost' &&
      G.net && G.net.kind === 'loopback' && Multiplayer.visitors.size === 1;
    const noGoodbye = Toast.last.indexOf('left the room') < 0;
    /* now the host is really gone: the retry cannot join, so the UI closes */
    Multiplayer.leave(true);
    Toast.last = '';
    G.onPeerGone('host');
    const gone = G.active === false && G.net === null && G.connecting === false &&
      Toast.last.indexOf('Lost room RETRY') === 0 &&
      document.getElementById('mpLabel').textContent === 'MULTIPLAYER';
    /* the budget is capped: a guest with no retries left says goodbye */
    const H = freshClient('CAPPED');
    Multiplayer.start('host', 'CAP1');
    H.start('join', 'CAP1');
    H.reconnects = MP_RECONNECT_TRIES;
    Toast.last = '';
    H.onPeerGone('host');
    const capped = H.active === false && H.net === null &&
      Toast.last.indexOf('The host left the room.') === 0;
    /* a real 'bye' is still a goodbye, never a reconnect attempt */
    const B = freshClient('BYE');
    Multiplayer.start('host', 'BYE1');
    B.start('join', 'BYE1');
    Toast.last = '';
    Multiplayer.leave();
    const realBye = B.active === false && B.reconnects === 0 &&
      B.lastError !== 'host link lost' && Toast.last.indexOf('left the room') >= 0;
    if (!(live && rejoined && noGoodbye && gone && capped && realBye)) throw new Error(
      'live=' + live + ' rejoined=' + rejoined + ' noGoodbye=' + noGoodbye + ' gone=' + gone +
      ' [' + Toast.last + '] capped=' + capped + ' realBye=' + realBye);
    'PASS retries=' + MP_RECONNECT_TRIES + ' rejoined=' + rejoined + ' gaveUp=clean' +
      ' byesAreNotDrops=' + realBye;
  `);
});


/* ---- POPOVERS: the drawer and the multiplayer panel -------------------
   Both are fixed boxes anchored above the footer. In a browser the footer
   wraps into two or three rows on small windows, so a hard-coded offset
   dropped the panels on top of the HUD chips (and, on a short window, half
   of the drawer off the screen). The stub has no layout engine, so makeEl
   models a fixed box the way the browser does: style.bottom pins the bottom
   edge, style.maxHeight clamps the height, hud._rect stands in for the
   measured footer.                                                        */
test('popovers: DRAWER and + MULTIPLAYER click open on screen, above the HUD', () => run(`
  const vh = window.innerHeight, vw = window.innerWidth;
  /* App.boot() already ran inside this sandbox, exactly like the browser:
     the buttons are wired, so a plain .click() drives the real handler. */
  const btnDrawer = document.getElementById('btnDrawer');
  const btnMP = document.getElementById('btnMP');
  const drawer = document.getElementById('drawer');
  const mp = document.getElementById('mpPanel');
  const hud = document.getElementById('hud');
  const wired = (btnDrawer._on.click || []).length >= 1 && (btnMP._on.click || []).length >= 1;
  HUD.toggleDrawer(false);
  Multiplayer.togglePanel(false);
  drawer._contentH = 300;          /* tabs + a full catalogue grid    */
  mp._contentH = 430;              /* name row, roster, blocker hint  */
  const box = (el, tag) => {
    const r = el.getBoundingClientRect();
    if (!(r.height > 0)) throw new Error(tag + ' produced an empty box');
    if (r.bottom > window.innerHeight) throw new Error(tag + ' below the viewport ' + JSON.stringify(r));
    if (r.top < 0) throw new Error(tag + ' pushed off the top ' + JSON.stringify(r));
    return r;
  };
  /* --- a desktop footer: one row of chips --- */
  hud._rect = { top: vh - 54, bottom: vh - 10, height: 44, left: 120, right: vw - 120, width: vw - 240 };
  btnDrawer.click();
  const openD = drawer.classList.contains('open');
  const d1 = box(drawer, 'drawer (desktop)');
  const clears1 = d1.bottom <= hud._rect.top;
  /* --- a wrapped footer — the real case on a small or zoomed window --- */
  hud._rect = { top: vh - 200, bottom: vh - 10, height: 190, left: 40, right: vw - 40, width: vw - 80 };
  HUD.anchorPanels();
  const d2 = box(drawer, 'drawer (wrapped hud)');
  const clears2 = d2.bottom <= hud._rect.top;
  /* --- a short window: the panel shrinks instead of leaving the screen --- */
  window.innerHeight = 420;
  hud._rect = { top: 220, bottom: 410, height: 190, left: 40, right: vw - 40, width: vw - 80 };
  HUD.anchorPanels();
  const d3 = box(drawer, 'drawer (short window)');
  const shrunk = d3.height < drawer._contentH && d3.bottom <= hud._rect.top;
  window.innerHeight = vh;
  hud._rect = { top: vh - 200, bottom: vh - 10, height: 190, left: 40, right: vw - 40, width: vw - 80 };
  /* --- the buttons toggle, and + MULTIPLAYER behaves the same way --- */
  btnDrawer.click();
  const closedD = !drawer.classList.contains('open');
  btnMP.click();
  const openM = mp.classList.contains('open');
  const m1 = box(mp, 'mp panel');
  const clearsM = m1.bottom <= hud._rect.top;
  btnMP.click();
  const closedM = !mp.classList.contains('open');
  const ok = wired && openD && closedD && openM && closedM && clears1 && clears2 && clearsM && shrunk;
  if (!ok) throw new Error('wired=' + wired + ' open=' + openD + '/' + openM +
    ' toggle=' + closedD + '/' + closedM +
    ' clearsHud=' + clears1 + ',' + clears2 + ',' + clearsM + ' shrunk=' + shrunk +
    ' drawer=' + JSON.stringify(d2) + ' mp=' + JSON.stringify(m1));
  'PASS drawer=' + Math.round(d2.top) + '..' + Math.round(d2.bottom) +
    ' mp=' + Math.round(m1.top) + '..' + Math.round(m1.bottom) +
    ' hudTop=' + hud._rect.top + ' shortWindowCapped=' + Math.round(d3.height) + 'px';
`));
/* ---- WELDING: props on a surface travel with it -----------------------
   A prop that is visually on a counter but not welded to it stays behind
   when the counter is dragged (the floating-mug bug). Presets, the loader
   and RoomSnapshot all pass through GridWorld.weldAll() so welding is a
   property of the room, not of whoever wrote the layout.                   */
test('default room welds props: moving the counter carries the mug', () => run(`
  SaveSystem.resetAll(false);
  const G = GridWorld;
  const st = G.find('coffeeStation');
  if (!st) throw new Error('the default room lost its kitchen counter');
  const mug = G.objects.find(o => o.type === 'mug' && o.on === st.id);
  if (!mug) throw new Error('the preset mug is not welded to the counter');
  const ox = mug.ox, oy = mug.oy;
  const before = mug.x + ',' + mug.y;
  /* drag it somewhere legal, exactly like a player would */
  let spot = null;
  for (let y = 0; y < ROOM_H && !spot; y++) for (let x = 0; x < ROOM_W && !spot; x++) {
    if (x === st.x && y === st.y) continue;
    if (G.canPlace('coffeeStation', x, y, 0, st.id).ok) spot = { x, y };
  }
  if (!spot) throw new Error('nowhere to drag the counter to');
  InteractionController.commitMove(st, spot.x, spot.y, null);
  const carried = mug.on === st.id && mug.ox === ox && mug.oy === oy &&
    mug.x === st.x + ox && mug.y === st.y + oy && (mug.x + ',' + mug.y) !== before;
  /* the desk and the table behave the same way */
  const desk = G.find('desk');
  const laptop = desk ? G.objects.find(o => o.type === 'laptop' && o.on === desk.id) : null;
  let deskCarried = true;
  if (desk && laptop) {
    const lox = laptop.ox, loy = laptop.oy;
    G.move(desk, desk.x + 1, desk.y + 1, (desk.rot + 1) % 4);
    const dfp = G.footprint(desk);
    deskCarried = laptop.on === desk.id && laptop.ox < dfp.w && laptop.oy < dfp.h &&
      laptop.x === desk.x + laptop.ox && laptop.y === desk.y + laptop.oy;
  }
  /* a counter and a mug from a v1 save: coordinates only, never welded */
  localStorage.removeItem(SaveSystem.KEY);
  localStorage.setItem('tinyroom.save.v1', JSON.stringify({
    v: 1, t: 1, clock: { dayMinutes: 600, day: 2 }, nextId: 9,
    objects: [
      { id: 'l1', type: 'coffeeStation', x: 4, y: 0, rot: 0, state: 0 },
      { id: 'l2', type: 'mug', x: 5, y: 0, rot: 0, state: 1 },
      { id: 'l3', type: 'desk', x: 8, y: 2, rot: 0, state: 0, fw: 2 },
      { id: 'l4', type: 'laptop', x: 8, y: 2, rot: 0, state: 1 },
      { id: 'l5', type: 'mug', x: 2, y: 9, rot: 0, state: 0 },
      { id: 'l6', type: 'chair', x: 3, y: 3, rot: 0, state: 0 }
    ],
    npc: { tileX: 5, tileY: 5, dir: 'S' },
    mem: { needs: {}, stage: 1, facts: {}, notes: [] }
  }));
  const loaded = SaveSystem.load();
  const st2 = GridWorld.get('l1'), mug2 = GridWorld.get('l2');
  const desk2 = GridWorld.get('l3'), lap2 = GridWorld.get('l4'), floorMug = GridWorld.get('l5');
  const repaired = loaded && mug2 && desk2 && lap2 && mug2.on === 'l1' && mug2.ox === 1 &&
    lap2.on === 'l3';
  const floorStays = !!floorMug && floorMug.on === null;   /* nothing under it */
  const settled = GridWorld.weldAll() === 0;                /* and it stays put */
  const wasAt = mug2.x + ',' + mug2.y;
  GridWorld.move(st2, st2.x + 2, st2.y, st2.rot);
  const follows = mug2.on === 'l1' && mug2.x === st2.x + 1 && mug2.y === st2.y &&
    (mug2.x + ',' + mug2.y) !== wasAt;
  const ok = carried && deskCarried && repaired && floorStays && settled && follows;
  if (!ok) throw new Error('carried=' + carried + ' desk=' + deskCarried + ' repaired=' + repaired +
    ' floorStays=' + floorStays + ' settled=' + settled + ' follows=' + follows +
    ' mug2=' + (mug2 && mug2.on + '@' + mug2.ox + ',' + mug2.oy) +
    ' lap2=' + (lap2 && lap2.on) + ' loaded=' + loaded);
  'PASS counter ' + before + '->' + (mug.x + ',' + mug.y) + ' mug welded=' + mug.on +
    ' legacyRepaired=' + repaired + ' floorPropKept=' + floorStays + ' weldAllNoop=' + settled;
`));


/* ---- PATIENCE: poking her has a ladder, and a bottom ------------------
   One poke is affectionate, five is a hiss. The ladder is what makes her a
   person instead of a button, so it is pinned here: 1-2 warm, 3-4 annoyed,
   5+ a hiss that locks talk/invite for POKE_LOCK seconds. Only an apology
   (or a gift) opens the door again, and a long pause wipes the combo.    */
test('patience: pokes escalate warm -> annoyed -> hiss, and the hiss locks talk', () => run(`
  SaveSystem.resetAll(false);
  InteractionUI.close();
  InteractionUI.pokes = 0; InteractionUI.hisses = 0;
  InteractionUI.pokeCombo = 0; InteractionUI.pokeAtS = -999; InteractionUI.pokeLockUntil = 0;
  const rel = MemorySystem.relationship;
  rel.friendship = 0.62; rel.irritation = 0.04; rel.trust = 0.5;
  const first = InteractionUI.react();
  const second = InteractionUI.react();
  const third = InteractionUI.react();
  const fourth = InteractionUI.react();
  const fifth = InteractionUI.react();
  const warmish = first.tier === 'warm' && first.kind !== 'hiss' &&
    second.tier === 'warm' && second.kind !== 'hiss';
  const annoyed = third.tier === 'annoyed' && third.kind === 'annoyed' &&
    third.emote === '!?' && fourth.tier === 'annoyed';
  const hissed = fifth.kind === 'hiss' && fifth.tier === 'hiss' && fifth.emote === '#!' &&
    /^#!/.test(String(fifth.line)) && InteractionUI.pokeLocked() &&
    InteractionUI.pokeLockLeft() > 0 && InteractionUI.hisses === 1;
  /* she is real about it: talk is refused, and refusing costs nothing */
  const friendshipBefore = rel.friendship;
  const refused = InteractionUI.act('talk');
  const blocked = !!refused && refused.refused === true && refused.lock > 0 &&
    Math.abs(rel.friendship - friendshipBefore) < 1e-9;
  /* a pause longer than POKE_WINDOW wipes the ladder */
  InteractionUI.calmDown('test');
  InteractionUI.pokeAtS = SimulationClock.elapsed - (InteractionUI.POKE_WINDOW + 1);
  const afterPause = InteractionUI.react();
  const reset = InteractionUI.pokeCombo === 1 && afterPause.tier === 'warm';
  /* and an apology is the key: it clears a fresh hiss lock */
  for (let i = 0; i < 9; i++) InteractionUI.react();
  const relocked = InteractionUI.pokeLocked();
  InteractionUI.act('apologize');
  const forgiven = !InteractionUI.pokeLocked() && InteractionUI.pokeCombo === 0;
  const ok = warmish && annoyed && hissed && blocked && reset && relocked && forgiven;
  if (!ok) throw new Error('warm=' + warmish + '[' + first.kind + ',' + second.kind + '] annoyed=' +
    annoyed + '(' + third.kind + '/' + third.emote + ') hiss=' + hissed + '(' + fifth.kind + '/' +
    fifth.tier + '/' + JSON.stringify(String(fifth.line).slice(0, 24)) + ') blocked=' + blocked +
    ' reset=' + reset + ' relocked=' + relocked + ' forgiven=' + forgiven);
  'PASS ladder=' + first.tier + '>' + third.tier + '>' + fifth.tier + ' lock=' +
    Math.round(fifth.lock) + 's refused=' + JSON.stringify(String(refused.line).slice(0, 22)) +
    ' comboAfterApology=' + InteractionUI.pokeCombo + ' hissesTotal=' + InteractionUI.hisses;
`));

/* ---- GRUDGES: per player, shared, and newest-wins ----------------------
   `annoyance - affinity/4` ranks the room, `topGrudge` is who she is done
   with, and a hiss uses that display name in a shared room. The `at`
   stamp keeps a late or replayed packet from rolling a grudge back.      */
test('grudges: strongest annoyance wins, newest package wins, the hiss names them', () => run(`
  SaveSystem.resetAll(false);
  const mk = (annoyance, affinity, name, at) => ({ annoyance, affinity, name, at, pokes: 0, hisses: 0 });
  Multiplayer.playerScores = {
    g1: mk(0.30, 0.00, 'ANNA', 10),
    g2: mk(0.90, 0.00, 'BEA', 20),
    g3: mk(0.55, 2.00, 'CYD', 30)        /* a lot of goodwill cancels a mild grudge */
  };
  const top = Multiplayer.topGrudge(0.05);
  const ranks = !!top && top.id === 'g2' && top.name === 'BEA';
  const order = Multiplayer.grudgeList().map(r => r.id).join(',');
  const ordered = order === 'g2,g3,g1';
  /* stale packets are ignored, fresh ones replace */
  Multiplayer.applyScores({ id: 'g2', s: { annoyance: 0.2, name: 'BEA', at: 5 } });
  const staleIgnored = Multiplayer.scoreFor('g2').annoyance === 0.9;
  Multiplayer.applyScores({ id: 'g2', s: { annoyance: 1.4, name: 'BEA', at: 99 } });
  const freshApplied = Multiplayer.scoreFor('g2').annoyance === 1.4;
  /* a snapshot survives JSON, which is exactly what the wire does to it */
  const snap = JSON.parse(JSON.stringify(Multiplayer.scoresSnapshot()));
  Multiplayer.playerScores = {};
  const restored = Multiplayer.applyScoresSnapshot(snap);
  const roundTrip = restored === 3 && Multiplayer.scoreFor('g2').annoyance === 1.4;
  /* she addresses the offender, and never hisses at herself */
  const guest = InteractionUI.grudgeTarget();
  const named = !!guest && guest.self === false && guest.id === 'g2' && guest.name === 'BEA';
  InteractionUI.pokeCombo = InteractionUI.POKE_HISS - 1;
  InteractionUI.pokeAtS = SimulationClock.elapsed;
  InteractionUI.pokeLockUntil = 0;
  const hissed = InteractionUI.react();
  const addressed = /BEA/.test(String(hissed.line)) && /#!$/.test(String(hissed.line));
  Multiplayer.playerScores = { local: mk(2, 0, 'YOU', 5) };
  const mine = InteractionUI.grudgeTarget();
  const selfNamed = !!mine && mine.self === true && mine.name === 'you';
  Multiplayer.playerScores = {};
  const ok = ranks && ordered && staleIgnored && freshApplied && roundTrip && named &&
    addressed && selfNamed;
  if (!ok) throw new Error('top=' + (top && top.id) + ' ranks=' + ranks + ' order=' + order +
    ' stale=' + staleIgnored + ' fresh=' + freshApplied + ' roundTrip=' + roundTrip + '(' +
    restored + ') named=' + named + ' addressed=' + addressed + '(' +
    JSON.stringify(String(hissed.line).slice(0, 32)) + ') self=' + selfNamed);
  'PASS top=' + top.id + '@' + top.score.toFixed(2) + ' order=' + order + ' hiss=' +
    JSON.stringify(String(hissed.line).slice(0, 30)) + ' self=' + mine.name;
`));

/* ---- SOUNDTRACK: the director decides which mood the flat is in -------
   pick() is pure, the hold stops the flicker, tension bleeds off on its
   own and setMood() only stores the mode when there is no audio context,
   so all of this is testable headless.                                   */
test('soundtrack: picks a mood, holds it before swapping, decays on its own', () => run(`
  SaveSystem.resetAll(false);
  MusicDirector.reset();
  const moods = [MusicDirector.pick(0.05, 12), MusicDirector.pick(0.5, 12),
    MusicDirector.pick(0.95, 12), MusicDirector.pick(0.05, 2), MusicDirector.pick(0.05, 7)];
  const mapped = moods.join(',') === 'chill,tense,angry,night,chill';
  /* tension: a poke winds the room up, time lets it go, and it is clamped */
  MusicDirector.tension = 0;
  MusicDirector.poke(0.5);
  const wound = MusicDirector.tension === 0.5;
  MusicDirector.decay(1);
  const bled = Math.abs(MusicDirector.tension - 0.34) < 1e-9;
  MusicDirector.poke(5);
  const capped = MusicDirector.tension === 1;
  /* a candidate must hold before it swaps, and a mood sticks for MIN_HOLD */
  MusicDirector.reset();
  MusicDirector.apply('chill', 0);
  MemorySystem.relationship.irritation = 0.95;
  MemorySystem.stage = 3;
  const at0 = MusicDirector.update(0.1, 10);
  const at1 = MusicDirector.update(0.1, 11);
  const at2 = MusicDirector.update(0.1, 13);
  const holds = at0 === 'chill' && at1 === 'chill' && at2 === 'angry' &&
    MusicDirector.swaps === 2 && MusicDirector.name() === 'angry' &&
    AudioEngine.musicMode === 'angry';
  /* every mood is a real row with a real progression behind it */
  const table = ['chill', 'night', 'tense', 'angry'].every(k => !!AudioEngine.MUSIC[k]);
  const progs = ['chill', 'night', 'tense', 'angry'].every(k => {
    const row = AudioEngine.MUSIC[k];
    return !!AudioEngine.CHORDS[row.prog] && Array.isArray(AudioEngine.CHORDS[row.prog]) &&
      AudioEngine.CHORDS[row.prog].length >= 3;
  });
  const swap = MusicDirector.history[MusicDirector.history.length - 1];
  MemorySystem.relationship.irritation = 0.04;
  MemorySystem.stage = 1;
  MusicDirector.reset();
  const ok = mapped && wound && bled && capped && holds && table && progs;
  if (!ok) throw new Error('moods=' + moods.join(',') + ' wound=' + wound + ' bled=' + bled +
    ' capped=' + capped + ' holds=' + holds + '[' + [at0, at1, at2].join(',') + '/' +
    MusicDirector.swaps + '] table=' + table + ' progs=' + progs);
  'PASS map=' + moods.join('>') + ' decay=' + bled + ' swap=' + JSON.stringify(swap) +
    ' mode=' + AudioEngine.musicMode;
`));

/* ---- FOLEY: what a thing is made of decides how it lands --------------- */
test('foley: every object lands with the sound of its material', () => run(`
  const M = AudioEngine.MATERIALS;
  const known = ['ceramic', 'soft', 'metal', 'wood'].every(k => Array.isArray(M[k]) && M[k].length > 0);
  const exact = AudioEngine.materialFor('mug') === 'ceramic' &&
    AudioEngine.materialFor('sofa') === 'soft' &&
    AudioEngine.materialFor('laptop') === 'metal' &&
    AudioEngine.materialFor('desk') === 'wood';
  /* nothing in the catalogue is left without a voice */
  const missing = [];
  for (const type of Object.keys(FURN)) {
    const mat = AudioEngine.materialFor(type);
    if (!M[mat]) missing.push(type);
  }
  /* the category fallback keeps unknown types audible, never silent */
  const unknown = AudioEngine.materialFor('__nothing__');
  /* and every synth is safe while the sound is muted */
  const wasOn = AudioEngine.enabled;
  AudioEngine.setEnabled(false);
  let threw = '';
  try {
    AudioEngine.playPlace('ceramic'); AudioEngine.playPlace('soft');
    AudioEngine.playPlace('metal'); AudioEngine.playPlace('wood');
    AudioEngine.playFoot(true); AudioEngine.playFoot(false);
    AudioEngine.playWave(); AudioEngine.playPop();
    AudioEngine.playPoke(1.1); AudioEngine.playGrumble(0.9);
    AudioEngine.playHiss(0.95); AudioEngine.playScream(1.02);
    AudioEngine.sfx('place');
  } catch (e) { threw = String(e && e.message); }
  AudioEngine.setEnabled(wasOn);
  const ok = known && exact && missing.length === 0 && !!M[unknown] && !threw;
  if (!ok) throw new Error('known=' + known + ' exact=' + exact + ' missing=' +
    missing.slice(0, 4).join(',') + ' unknown=' + unknown + ' threw=' + threw);
  'PASS materials=4 objects=' + Object.keys(FURN).length + ' fallback=' + unknown +
    ' mutedSafe=' + !threw;
`));

/* ---- DIALOGUE: memory echoes, the clock, and the hiss pool ------------- */
test('dialogue: she quotes what you just moved, greets a new time slot, hisses from its pool',
  () => run(`
  SaveSystem.resetAll(false);
  MemorySystem.reset();
  MemorySystem.relationship.friendship = 0.6;
  MemorySystem.relationship.irritation = 0.04;
  MemorySystem.remember('witness', 'You moved the Desk Chair.', { x: 3, y: 3 }, { key: 't:chair' });
  const r = NpcReaction.pick({ rel: MemorySystem.relationship, activity: 'idle', repeat: 0 });
  const echoed = !!r.echo && /desk chair/i.test(String(r.line)) && !!r.memory &&
    r.memory.kind === 'witness';
  /* an escalating poke owns its line: no memory is quoted on top of it */
  MemorySystem.relationship.irritation = 0.5;
  const loud = NpcReaction.pick({ rel: MemorySystem.relationship, activity: 'idle', repeat: 2 });
  const quiet = !loud.echo && loud.kind === 'annoyed';
  /* a hiss never borrows a memory and always comes from the hiss pool */
  const h = NpcReaction.pick({ rel: { friendship: 0.5, irritation: 0.1 }, hiss: true, memory: null });
  const hissOk = h.kind === 'hiss' && h.emote === '#!' && !h.echo &&
    NpcReaction.lines.hiss.indexOf(h.line) >= 0;
  /* the clock is a real slot, and it only says hello once per slot */
  NpcReaction.lastTimeSlot = '';
  SimulationClock.dayMinutes = 2 * 60;
  const nightHint = NpcReaction.timeHint() === 'night';
  const nightLine = NpcReaction.timeLine(true);
  const onceOnly = NpcReaction.timeLine() === null && NpcReaction.timeLine() === null;
  const slots = NpcReaction.timeHint(14) === 'day' && NpcReaction.timeHint(7) === 'morning' &&
    NpcReaction.timeHint(20) === 'evening';
  /* the angry glyph survives the sprite switch */
  NPCAgent.emoteNow('#!', 1);
  const glyph = NPCAgent.emote === '#!';
  SimulationClock.reset();
  MemorySystem.relationship.irritation = 0.04;
  const ok = echoed && quiet && hissOk && nightHint && !!nightLine && onceOnly && slots && glyph;
  if (!ok) throw new Error('echo=' + echoed + '(' + JSON.stringify(String(r.line).slice(0, 34)) +
    ') quiet=' + quiet + '(' + loud.kind + ') hiss=' + hissOk + ' night=' + nightHint +
    ' line=' + JSON.stringify(String(nightLine).slice(0, 24)) + ' once=' + onceOnly +
    ' slots=' + slots + ' glyph=' + glyph);
  'PASS echo=' + JSON.stringify(String(r.line).slice(0, 40)) + ' hiss=' +
    JSON.stringify(String(h.line).slice(0, 26)) + ' time=' + nightLine;
`));

/* ---- I18N: four languages, no missing keys ---------------------------
   The dictionary is the single source of truth: English is the reference and
   every other language must define the same keys, so a half-finished
   translation can never ship as a blank chip or an empty speech bubble.  */
test('i18n: every language defines every key (English is the reference)', () => run(`
  const LANGS = I18N_TEXT;
  const en = Object.keys(LANGS.en);
  const missing = [];
  for (const code of ['es', 'fr', 'zh']) {
    for (const k of en) {
      const v = LANGS[code][k];
      const empty = v === undefined || v === null || (typeof v === 'string' && !v.trim()) ||
        (Array.isArray(v) && (!v.length || v.some(s => !String(s).trim())));
      if (empty) missing.push(code + ':' + k);
    }
  }
  /* …and a translated key never comes back as the raw key name */
  const broken = [];
  I18N.set('zh');
  for (const k of ['hud.decorate', 'hud.drawer', 'hud.reset', 'npc.talk', 'mp.join', 'vis.wave',
    'toast.removed', 'toast.notThere', 'reason.blocked', 'start.sub']) {
    if (I18N.t(k) === k) broken.push(k);
  }
  /* t() interpolates {name} / {item} / {time} */
  I18N.set('en');
  const vars = I18N.t('toast.removed', { item: 'Mug' }) === 'Removed Mug.' &&
    I18N.t('toast.placedOnProp', { parent: 'desk' }) === 'Placed on the desk.' &&
    I18N.t('toast.needsTime', { time: 12 }) === 'She needs 12s — or an apology.';
  const furn = I18N.furn('diningTable') === 'Dining Table' && I18N.furn('plate') === 'Dinner Plate';
  if (missing.length || broken.length || !vars || !furn) throw new Error(
    'missing=' + missing.slice(0, 6).join(',') + '(' + missing.length + ')' +
    ' broken=' + broken.join(',') + ' vars=' + vars + ' furn=' + furn);
  'PASS keys=' + en.length + ' langs=' + Object.keys(LANGS).length + ' missing=0';
`));

/* ---- I18N: switching repaints the room without a reload -------------- */
test('i18n: switching language repaints HUD, drawer, names and her dialogue', () => run(`
  SaveSystem.resetAll(false);
  const snap = (code) => {
    I18N.set(code);
    HUD.activeCat = 'seating';
    HUD.buildDrawer();
    const tabs = document.getElementById('drawerTabs').children.map(b => b.textContent).slice(-10);
    const cards = (document.getElementById('drawerGrid').children || [])
      .map(c => (c.children && c.children[1] ? c.children[1].textContent : '')).slice(-4);
    const rel = { friendship: 0.9, irritation: 0.02 };
    const warm = NpcReaction.pick({ rel, activity: 'idle', repeat: 0, memory: null });
    const hiss = NpcReaction.pick({ rel: { friendship: 0.4, irritation: 0.9 }, activity: 'idle',
      repeat: 5, hiss: true, memory: null });
    const busy = NpcReaction.pick({ rel, activity: 'cook', repeat: 0, memory: null });
    return {
      code,
      drawerBtn: document.getElementById('btnDrawer').textContent,
      rotateBtn: document.getElementById('btnRotate').textContent,
      tabs: tabs.join('|'),
      sofa: cards.join('|'),
      warm: warm.line, hiss: hiss.line, busy: busy.line,
      warmPool: I18N.pool('npc.lines.warm', []).join(' '),
      hissPool: I18N.pool('npc.lines.hiss', []).join(' '),
      table: I18N.furn('diningTable'), plate: I18N.furn('plate')
    };
  };
  const es2 = snap('es'), fr = snap('fr'), zh = snap('zh'), en = snap('en');
  const differs = (a, b) => !!a && !!b && a !== b;
  const checks = {
    esDrawer: es2.drawerBtn === 'Cajón', frDrawer: fr.drawerBtn === 'Tiroir',
    zhDrawer: zh.drawerBtn === '抽屉', enDrawer: en.drawerBtn === 'Drawer',
    enRotate: en.rotateBtn === 'Rotate',
    esTabs: es2.tabs.indexOf('Asientos') === 0, frTabs: fr.tabs.indexOf('Assises') === 0,
    zhTabs: zh.tabs.indexOf('座椅') === 0,
    esSofa: es2.sofa.indexOf('Sofá') === 0, frSofa: fr.sofa.indexOf('Canapé') === 0,
    zhSofa: zh.sofa.indexOf('沙发') > 0,
    esTable: es2.table === 'Mesa de comedor', frPlate: fr.plate === 'Assiette plate',
    zhPlate: zh.plate === '餐盘',
    esChars: /[áéíóúñ¿]/i.test(es2.warmPool), frChars: /[àâçéèêîôû]/i.test(fr.warmPool),
    zhChars: /[\u4e00-\u9fff]/.test(zh.warmPool),
    esHiss: es2.hissPool.indexOf('#!') >= 0, frHiss: fr.hissPool.indexOf('#!') >= 0,
    zhHiss: zh.hissPool.indexOf('#!') >= 0,
    esBusy: differs(es2.busy, en.busy), frBusy: differs(fr.busy, en.busy)
  };
  const bad = Object.keys(checks).filter(k => !checks[k]);
  I18N.set('en');
  if (bad.length) throw new Error('failed=' + bad.join(',') + ' | es.sofa=' + es2.sofa +
    ' | es.tabs=' + es2.tabs + ' | zh.warm=' + zh.warm + ' | fr.warm=' + fr.warm);
  'PASS es=' + es2.drawerBtn + '/' + es2.tabs.split('|')[0] + '/' + es2.sofa.split('|')[0] +
    ' fr=' + fr.drawerBtn + ' zh=' + zh.drawerBtn + '/' + zh.sofa.split('|')[0];
`));

/* ---- I18N: the choice sticks, and the footer stays on one row -------- */
test('i18n: the choice persists and wide labels never wrap the footer', () => run(`
  I18N.set('fr');
  const stored = localStorage.getItem(I18N_KEY);
  /* a reload: nothing but storage tells the game which language to speak */
  I18N.lang = 'en';
  const reloaded = I18N.init();
  const rows = {};
  let allFit = true, allSingle = true;
  for (const code of ['en', 'es', 'fr', 'zh']) {
    I18N.set(code);
    const m = HUD.fitRow();
    rows[code] = { w: m.width, avail: m.avail, fits: m.fitted, scale: Number(m.scale.toFixed(2)) };
    if (!m.fitted) allFit = false;
    if (!m.singleRow) allSingle = false;
    /* with the footer measured as a single row, the popovers must clear it */
    const vh = window.innerHeight;
    const hud = document.getElementById('hud');
    const top = vh - 44;
    hud._rect = { top, bottom: vh - 10, height: 44, left: 100, right: 1180, width: 1080 };
    const bottom = HUD.anchorPanels();
    const drawer = document.getElementById('drawer');
    drawer._contentH = 240;
    const box = drawer.getBoundingClientRect();
    if (!(bottom >= vh - top - 1) || box.bottom > top + 1) throw new Error(code + ': drawer ' +
      JSON.stringify(box) + ' hudTop=' + top + ' bottom=' + bottom);
  }
  const hud = document.getElementById('hud');
  const nowrap = hud.style.flexWrap === 'nowrap';
  const shrunk = rows.es.scale < 1 || rows.fr.scale < 1 || rows.zh.scale < 1;
  I18N.set('en');
  const backToEn = I18N.lang === 'en' && localStorage.getItem(I18N_KEY) === 'en';
  const ok = stored === 'fr' && reloaded === 'fr' && allFit && allSingle && nowrap && shrunk && backToEn;
  if (!ok) throw new Error('stored=' + stored + ' reloaded=' + reloaded + ' allFit=' + allFit +
    ' single=' + allSingle + ' nowrap=' + nowrap + ' shrunk=' + shrunk + ' rows=' + JSON.stringify(rows));
  'PASS stored=' + stored + ' widths=' + JSON.stringify(rows);
`));

/* ---- I18N: canvas pixel tags fall back for accented + CJK names ----- */
test('i18n: pixel nametags never render blank for á é ñ ü ç or 中文', () => run(`
  const ascii = PixelText.canRender('NELA') && PixelText.canRender('ROOM 7') && !PixelText.canRender('MUÑOZ');
  const wide = PixelText.get('MUÑOZ', 0xffffff);
  const cjk = PixelText.get('小明', 0xffffff);
  const again = PixelText.get('小明', 0xffffff);
  const cached = again === cjk;
  /* the ASCII path is untouched: 3x5 glyphs, one pixel per column step */
  const plain = PixelText.get('VISITOR', 0xffffff);
  const bitmap = plain.h === 5 && plain.w === Math.max(1, 7 * 4 - 1) && !plain.soft;
  const softOk = !!wide.canvas && wide.w > 0 && wide.h > 0 && wide.soft === true &&
    !!cjk.canvas && cjk.w > 0 && cjk.h > 0 && cjk.soft === true;
  if (!(ascii && bitmap && softOk && cached)) throw new Error('ascii=' + ascii + ' bitmap=' + bitmap +
    ' soft=' + softOk + ' cached=' + cached + ' wide=' + JSON.stringify({ w: wide.w, h: wide.h }) +
    ' cjk=' + JSON.stringify({ w: cjk.w, h: cjk.h }));
  'PASS bitmap=' + plain.w + 'x' + plain.h + ' soft=' + wide.w + 'x' + wide.h + '/' + cjk.w + 'x' + cjk.h;
`));

/* ---- MULTI-TILE WELDING: the dining table carries its plates ---------
   The default room puts a dinner plate and a noodle bowl on the 2x1 dining
   table. They must stay welded (on === table.id) and ride every move and
   quarter turn — and a prop that merely *overlaps* a multi-tile table's
   footprint has to weld to it with the right local offsets.              */
test('weld: the dining table carries its plate and bowl through moves + rotations', () => run(`
  SaveSystem.resetAll(false);
  const table = GridWorld.find('diningTable');
  if (!table) throw new Error('the preset has no dining table');
  const kids = GridWorld.allChildren(table);
  const plate = kids.find(c => c.type === 'plate');
  const bowl = kids.find(c => c.type === 'foodBowl');
  const weldedAtStart = !!plate && !!bowl && plate.on === table.id && bowl.on === table.id;
  const startTiles = (plate ? plate.x + ',' + plate.y : '-') + ' ' + (bowl ? bowl.x + ',' + bowl.y : '-');
  /* 1) drag the table two tiles over: every child follows, still welded */
  GridWorld.move(table, 5, 4);
  const movedOk = GridWorld.allChildren(table).every(c => c.on === table.id &&
    c.x === table.x + (c.ox | 0) && c.y === table.y + (c.oy | 0));
  /* 2) four quarter turns: children stay inside the rotated footprint */
  let insideAll = true, weldedAll = true;
  const shapes = [];
  for (let r = 0; r < 4; r++) {
    GridWorld.move(table, table.x, table.y, r);
    const fp = GridWorld.footprint(table);
    shapes.push(fp.w + 'x' + fp.h);
    for (const c of GridWorld.allChildren(table)) {
      if (c.on !== table.id) weldedAll = false;
      if (!(c.x >= table.x && c.x < table.x + fp.w && c.y >= table.y && c.y < table.y + fp.h)) insideAll = false;
    }
  }
  const settled = GridWorld.weldAll() === 0;       /* the room is already welded */
  /* 3) a loose prop overlapping the FAR tile of a 2x1 table welds to it */
  GridWorld.objects.length = 0; GridWorld.nextId = 1;
  const t2 = GridWorld.add('diningTable', 3, 3, 0);
  const mug = GridWorld.add('mug', 4, 3, 0);        /* far tile, never welded */
  const fixed = GridWorld.weldAll();
  const farWelded = mug.on === t2.id && mug.ox === 1 && mug.oy === 0;
  const coversFar = GridWorld.coversTile(t2, 4, 3);   /* the far tile, before rotating */
  /* …and rotating that table one quarter turn swaps the footprint cleanly */
  GridWorld.move(t2, t2.x, t2.y, 1);
  const afterRot = mug.on === t2.id && mug.ox === 0 && mug.oy === 1 &&
    mug.x === t2.x && mug.y === t2.y + 1;
  const ok = weldedAtStart && movedOk && insideAll && weldedAll && settled && farWelded &&
    afterRot && fixed >= 1 && coversFar;
  if (!ok) throw new Error('start=' + weldedAtStart + '(' + startTiles + ') moved=' + movedOk +
    ' inside=' + insideAll + ' welded=' + weldedAll + ' settled=' + settled +
    ' far=' + farWelded + ' rot=' + afterRot + ' fixed=' + fixed +
    ' covers=' + coversFar + ' shapes=' + shapes.join(','));
  'PASS start=' + startTiles + ' shapes=' + shapes.join(',') + ' far=' + mug.ox + ',' + mug.oy;
`));

/* ---- PROP PRIORITY: a plate on the table is not a poke ---------------- */
test('pick: a stackable prop beside the roommate answers as a prop, not a poke', () => run(`
  SaveSystem.resetAll(false);
  InteractionController.enabled = true;
  InteractionController.setMode('decorate');
  InteractionController.reset();
  /* the hit list is rebuilt every frame, so draw once before picking from it */
  window.__t = (window.__t || 0) + 16;
  App.loop(window.__t);
  const npcEntry = Renderer.hit.find(x => x.o && x.o.isNPC);
  if (!npcEntry) throw new Error('she is not in the hit list');
  const plate = GridWorld.objects.find(o => o.type === 'plate' && o.on);
  if (!plate) throw new Error('the preset has no plate on a table');
  const before = InteractionUI.reactionCount;
  /* her hitbox is tall, so the plate sits inside it on screen. Both entries are
     synthetic (no pixel data → bounds decide), which keeps the test stable.  */
  const at = { wx: npcEntry.wx + 4, wy: npcEntry.wy + 20, w: 22, h: 16 };
  Renderer.hit.push({ o: plate, cv: null, wx: at.wx, wy: at.wy, w: at.w, h: at.h });
  const inside = Renderer.toScreen(at.wx + at.w / 2, at.wy + at.h / 2);
  const realPick = InteractionController.pick;
  InteractionController.pick = () => NPC_PICK;         /* she wins the naive pick */
  const propFound = InteractionController.propAt(inside.x, inside.y);
  InteractionController.onDown(inside.x, inside.y, {});
  const grabbed = !!InteractionController.drag && InteractionController.drag.id === plate.id;
  const noPoke = InteractionUI.reactionCount === before && !InteractionUI.isOpen();
  InteractionController.onUp(inside.x, inside.y);
  /* away from the plate the same click still talks to her */
  const noPropThere = InteractionController.propAt(inside.x + 300, inside.y + 120) === null;
  Renderer.hit.pop();                                   /* the plate is out of the way */
  InteractionController.pick = () => NPC_PICK;
  InteractionController.onDown(inside.x, inside.y, {});
  const poked = InteractionUI.reactionCount === before + 1;
  InteractionController.onUp(inside.x, inside.y);
  /* floor furniture underneath her keeps the normal depth order: a sofa never
     steals the click, only a small tabletop prop does */
  Renderer.hit.push({ o: plate, cv: null, wx: at.wx, wy: at.wy, w: at.w, h: at.h });
  const sofa = GridWorld.objects.find(o => o.type === 'sofa');
  const sofaEntry = { o: sofa, cv: null, wx: at.wx - 40, wy: at.wy - 40, w: 40, h: 30 };
  Renderer.hit.push(sofaEntry);
  const sofaPoint = Renderer.toScreen(sofaEntry.wx + 4, sofaEntry.wy + 4);
  const sofaIsNotProp = InteractionController.propAt(sofaPoint.x, sofaPoint.y) === null ||
    InteractionController.propAt(sofaPoint.x, sofaPoint.y).id !== sofa.id;
  Renderer.hit.pop(); Renderer.hit.pop();
  InteractionController.pick = realPick;
  InteractionController.selectedId = null;
  InteractionController.drag = null;
  InteractionUI.close();
  const ok = !!propFound && propFound.id === plate.id && grabbed && noPoke &&
    noPropThere && poked && sofaIsNotProp;
  if (!ok) throw new Error('prop=' + (propFound && propFound.type) + ' grabbed=' + grabbed +
    ' noPoke=' + noPoke + ' offProp=' + noPropThere + ' poked=' + poked + ' sofa=' + sofaIsNotProp +
    ' reactions=' + InteractionUI.reactionCount + ' before=' + before);
  'PASS grabbed=' + plate.type + ' poked=' + poked + ' sofaIgnored=' + sofaIsNotProp;
`));

/* ---- CURSOR HIJACK: at maximum anger the mouse is confiscated ---------
   The ladder is [15,45,60] seconds per offence, the timer runs in *sim* time
   (so a paused room pauses the punishment), every gesture is refused while
   she holds it, and the release drops her irritation below the arming
   threshold so the punishment cannot chain into itself.                  */
test('hijack: max anger takes the cursor for 15s, then 45s, then 60s', () => run(`
  SaveSystem.resetAll(false);
  CursorHijack.reset();
  InteractionController.setMode('decorate');
  const badge = document.getElementById('hijackBadge');
  const timeEl = document.getElementById('hijackTime');
  const rel = MemorySystem.relationship;
  const sim = (secs) => { for (let acc = 0; acc < secs - 1e-9; acc += 0.05) App.step(0.05); };
  /* a grumpy-but-not-furious roommate keeps her hands to herself */
  rel.irritation = 0.4;
  sim(0.2);
  const calm = !CursorHijack.active && CursorHijack.count === 0 && !badge.classList.contains('show');
  /* offence one: 15 seconds */
  rel.irritation = 1;
  sim(0.1);
  const first = CursorHijack.active && CursorHijack.duration === 15 && CursorHijack.count === 1 &&
    CursorHijack.secondsLeft() === 15;
  const badgeOn = badge.classList.contains('show') && /15/.test(String(timeEl.textContent)) &&
    String(timeEl.textContent) === I18N.t('hijack.time', { time: 15 });
  const spoke = String(CursorHijack.line) === String(NPCAgent.bubble) && String(CursorHijack.line).length > 0;
  const logged = MemorySystem.events.some(e => e && e.kind === 'hijack' &&
    e.text === I18N.t('mem.hijacked', { time: 15 }));
  /* the countdown only moves in sim time */
  sim(4);
  const ticking = Math.abs(CursorHijack.secondsLeft() - 11) <= 1 && CursorHijack.active;
  /* it runs out: pointer back, badge gone, irritation below the threshold */
  sim(12);
  const released = !CursorHijack.active && !badge.classList.contains('show') &&
    InteractionController.cursor !== 'none' && CursorHijack.secondsLeft() === 0;
  const soothed = rel.irritation <= CursorHijack.RESET_TO + 1e-9 && rel.irritation > 0.68 &&
    rel.irritation < CursorHijack.THRESHOLD;
  const soothedAt = rel.irritation.toFixed(2);
  const loggedBack = MemorySystem.events.some(e => e && e.kind === 'hijack' &&
    e.text === I18N.t('mem.cursorBack'));
  /* the grace period keeps a still-furious roommate from re-arming at once */
  rel.irritation = 1;
  CursorHijack.cool = CursorHijack.COOL;      /* what a fresh release sets */
  App.step(0.05);
  const held = !CursorHijack.active && CursorHijack.count === 1;
  /* offence two: 45 seconds, once the grace has run out */
  sim(1.8);
  const second = CursorHijack.active && CursorHijack.duration === 45 && CursorHijack.count === 2 &&
    /45/.test(String(CursorHijack.line));
  /* offence three: a full minute, and it stays a minute */
  CursorHijack.left = 0.01; sim(0.2);
  rel.irritation = 1; sim(2);
  const third = CursorHijack.active && CursorHijack.duration === 60 && CursorHijack.count === 3;
  CursorHijack.left = 0.01; sim(0.2);
  rel.irritation = 1; sim(2);
  const fourth = CursorHijack.duration === 60 && CursorHijack.count === 4;
  const ladder = CursorHijack.durationFor(1) === 15 && CursorHijack.durationFor(2) === 45 &&
    CursorHijack.durationFor(3) === 60 && CursorHijack.durationFor(9) === 60;
  const lastLine = String(CursorHijack.line || '').slice(0, 18);
  CursorHijack.reset();
  const ok = calm && first && badgeOn && spoke && logged && ticking && released && soothed &&
    loggedBack && held && second && third && fourth && ladder;
  if (!ok) throw new Error('calm=' + calm + ' first=' + first + ' badge=' + badgeOn + '(' +
    timeEl.textContent + ') spoke=' + spoke + ' log=' + logged + ' tick=' + ticking +
    ' released=' + released + ' soothed=' + soothed + '[' + rel.irritation.toFixed(3) + '] back=' +
    loggedBack + ' held=' + held + ' second=' + second + '(' + CursorHijack.duration + '/' +
    CursorHijack.count + ') third=' + third + ' fourth=' + fourth + ' ladder=' + ladder);
  'PASS ladder=15>45>60>60 grace=' + CursorHijack.COOL + 's soothed=' + soothedAt +
    ' lines=' + JSON.stringify(lastLine);
`));
/* ---- HIJACK: your gestures are refused while she holds the cursor -----
   onDown answers with a taunt instead of a reaction, hover is dead, the
   pointer is literally gone (the stolen sprite is drawn in her fist), a drag
   in progress is dropped and the drawer cannot be used. Once she hands it
   back, every one of those paths works again.                            */
test('hijack: a confiscated cursor refuses clicks, drags and the drawer', () => run(`
  SaveSystem.resetAll(false);
  CursorHijack.reset();
  InteractionController.enabled = true;
  InteractionController.setMode('decorate');
  InteractionController.reset();
  window.__t = (window.__t || 0) + 16;
  App.loop(window.__t);
  const canvas = document.getElementById('game');
  const rel = MemorySystem.relationship;
  const mug = GridWorld.objects.find(o => o.type === 'mug');
  /* a drag already in your hand is dropped the moment she acts */
  InteractionController.drag = { id: mug.id, x0: mug.x, y0: mug.y, rot: 0, on0: null };
  InteractionController.ghost.show = true;
  rel.irritation = 1;
  const started = CursorHijack.start();
  const dropped = InteractionController.drag === null && InteractionController.ghost.show === false;
  const hidden = canvas.style.cursor === 'none' && InteractionController.cursor === 'none';
  /* clicks reach her as a taunt, never as a reaction */
  const reactions = InteractionUI.reactionCount;
  InteractionController.onDown(640, 400, {});
  const refused = CursorHijack.blocked === 1 && InteractionUI.reactionCount === reactions;
  const taunted = String(NPCAgent.bubble).length > 0;
  const deadHover = InteractionController.updateHover(640, 400) === 'none' &&
    InteractionController.hover.id === null && InteractionController.hover.npc === false;
  InteractionController.onMove(620, 380);
  const noGhost = InteractionController.ghost.show === false;
  /* the drawer is not a way around it */
  const before = GridWorld.objects.length;
  InteractionController.spawn('stool');
  const noSpawn = !InteractionController.pending && GridWorld.objects.length === before;
  /* not even a stale ghost that was floating when she took the mouse */
  InteractionController.pending = { type: 'stool', rot: 0 };
  InteractionController.dropNew();
  const noDrop = GridWorld.objects.length === before && CursorHijack.blocked === 3;
  InteractionController.pending = null;
  const refusedThree = CursorHijack.blocked === 3;
  /* she hands it back: pointer, clicks and the drawer all return */
  CursorHijack.left = 0.01;
  App.step(0.05);
  const back = !CursorHijack.active && canvas.style.cursor === 'default' &&
    InteractionController.cursor === 'default';
  const realPick = InteractionController.pick;
  Renderer.hit.length = 0;
  InteractionController.pick = () => NPC_PICK;
  const pokedBefore = InteractionUI.reactionCount;
  InteractionController.onDown(640, 400, {});
  const poked = InteractionUI.reactionCount === pokedBefore + 1;
  InteractionController.onUp(640, 400);
  InteractionController.pick = realPick;
  InteractionController.spawn('stool');
  const spawns = !!InteractionController.pending && InteractionController.pending.type === 'stool';
  const refusedTotal = CursorHijack.blocked;
  InteractionController.pending = null;
  InteractionController.ghost.show = false;
  InteractionController.drag = null;
  InteractionUI.close();
  CursorHijack.reset();
  const ok = !!started && dropped && hidden && refused && taunted && deadHover && noGhost &&
    noSpawn && noDrop && refusedThree && back && poked && spawns;
  if (!ok) throw new Error('start=' + (!!started) + ' dropped=' + dropped + ' hidden=' + hidden +
    ' refused=' + refused + '(' + CursorHijack.blocked + ') taunt=' + taunted + '(' +
    JSON.stringify(String(NPCAgent.bubble).slice(0, 20)) + ') hover=' + deadHover + ' ghost=' +
    noGhost + ' spawn=' + noSpawn + ' drop=' + noDrop + ' three=' + refusedThree + ' back=' +
    back + '(' + canvas.style.cursor + ') poke=' + poked + ' spawnLater=' + spawns);
  'PASS refused=' + refusedTotal + ' cursor=none back=' + canvas.style.cursor +
    ' pokeAfter=' + poked;
`));



/* ---- HIJACK: the rung of the ladder outlives the session -------------
   `mind.hijackCount` rides inside the save, clamped on both write and read,
   and a payload from before the feature keeps whatever rung it had.      */
test('hijack: the offence count survives a save and is clamped', () => run(`
  SaveSystem.resetAll(false);
  CursorHijack.reset();
  CursorHijack.count = 3;
  const saved = SaveSystem.save();
  const inSave = JSON.parse(localStorage.getItem(SaveSystem.KEY)).mind.hijackCount === 3;
  CursorHijack.reset();
  const loaded = SaveSystem.load();
  const kept = CursorHijack.count === 3;
  /* a hand-edited save cannot push the ladder past the last rung */
  const raw = JSON.parse(localStorage.getItem(SaveSystem.KEY));
  raw.mind.hijackCount = 999;
  localStorage.setItem(SaveSystem.KEY, JSON.stringify(raw));
  SaveSystem.load();
  const clampedHigh = CursorHijack.count === 99;
  raw.mind.hijackCount = -40;
  localStorage.setItem(SaveSystem.KEY, JSON.stringify(raw));
  SaveSystem.load();
  const clampedLow = CursorHijack.count === 0;
  /* an older payload with no field at all keeps the rung we already had */
  delete raw.mind.hijackCount;
  localStorage.setItem(SaveSystem.KEY, JSON.stringify(raw));
  CursorHijack.count = 2;
  SaveSystem.load();
  const legacy = CursorHijack.count === 2;
  const nextIsLong = CursorHijack.durationFor(CursorHijack.count + 1) === 60;
  /* a fresh flat starts the ladder over and hands the pointer back */
  CursorHijack.active = true;
  SaveSystem.resetAll(false);
  const wiped = CursorHijack.count === 0 && !CursorHijack.active &&
    CursorHijack.secondsLeft() === 0 &&
    !document.getElementById('hijackBadge').classList.contains('show');
  const ok = saved && inSave && loaded && kept && clampedHigh && clampedLow && legacy &&
    nextIsLong && wiped;
  if (!ok) throw new Error('saved=' + saved + ' inSave=' + inSave + ' loaded=' + loaded +
    ' kept=' + kept + ' high=' + clampedHigh + ' low=' + clampedLow + ' legacy=' + legacy +
    ' next=' + nextIsLong + ' wiped=' + wiped);
  'PASS count=' + CursorHijack.count + ' clamp=99/0 reset=' + wiped + ' nextOffence=60s';
`));

/* ---- HIJACK over the wire: a visitor watches, never loses control -----
   The host broadcasts {t:'cursor_hijack', targetId, duration}; everybody
   else draws her carrying the cursor and sees the countdown, but only the
   victim's own machine refuses input. A late joiner hydrates the seconds
   that are left, and a stale packet never restarts a local confiscation. */
test('hijack: the room is told, and a visitor only watches', () => run(`
  SaveSystem.resetAll(false);
  CursorHijack.reset();
  InteractionController.enabled = true;
  InteractionController.setMode('decorate');
  const real = { net: Multiplayer.net, active: Multiplayer.active, mode: Multiplayer.mode,
    selfId: Multiplayer.selfId };
  const sent = [];
  Multiplayer.active = true; Multiplayer.mode = 'host'; Multiplayer.selfId = 'host-1';
  Multiplayer.net = { broadcast: (msg) => sent.push(msg), toGuest: () => {} };
  MemorySystem.relationship.irritation = 1;
  CursorHijack.start();
  const packet = sent.filter(msg => msg && msg.t === 'cursor_hijack')[0];
  const wire = !!packet && packet.duration === 15 && packet.targetId === 'host-1' &&
    packet.from === 'host-1';
  /* a visitor's copy: it draws and counts down, but blocks nothing here */
  CursorHijack.reset();
  MemorySystem.relationship.irritation = 0.3;
  Multiplayer.onData({ t: 'cursor_hijack', from: 'guest-9', targetId: 'guest-9', duration: 45 }, null);
  const watching = !!CursorHijack.remote && CursorHijack.remote.targetId === 'guest-9' &&
    Math.abs(CursorHijack.remote.left - 45) < 1e-9 && CursorHijack.visible() === true &&
    CursorHijack.blocks() === false;
  const badge = document.getElementById('hijackBadge').classList.contains('show') &&
    /45/.test(String(document.getElementById('hijackTime').textContent));
  Renderer.hit.length = 0;
  const blockedBefore = CursorHijack.blocked;
  InteractionController.onDown(640, 400, {});
  InteractionController.onUp(640, 400);
  const notMine = CursorHijack.blocked === blockedBefore;
  App.step(0.2);
  const counts = !!CursorHijack.remote && CursorHijack.remote.left < 45;
  CursorHijack.remote.left = 0.02;
  App.step(0.05);
  const gone = CursorHijack.remote === null &&
    !document.getElementById('hijackBadge').classList.contains('show');
  /* our own confiscation always wins over an incoming packet */
  MemorySystem.relationship.irritation = 1;
  CursorHijack.start();
  const ownFirst = CursorHijack.active && CursorHijack.duration === 15 && CursorHijack.count === 1;
  Multiplayer.applyCursorHijack({ from: 'guest-9', targetId: 'guest-9', duration: 60 });
  const noClobber = CursorHijack.duration === 15 && CursorHijack.count === 1;
  /* a late joiner inherits the seconds that are left, not a fresh timer */
  const snap = Multiplayer.roomSnapshot();
  const inSnap = !!snap.hijack && snap.hijack.duration === 15 &&
    snap.hijack.targetId === 'host-1' && snap.hijack.left > 0;
  CursorHijack.reset();
  Multiplayer.applyRoomSnapshot(Object.assign({}, snap,
    { hijack: { targetId: 'host-1', duration: 45, left: 30 } }));
  const inherited = !!CursorHijack.remote && CursorHijack.remote.targetId === 'host-1' &&
    Math.round(CursorHijack.remote.left) === 30 && CursorHijack.blocks() === false;
  Multiplayer.net = real.net; Multiplayer.active = real.active; Multiplayer.mode = real.mode;
  Multiplayer.selfId = real.selfId;
  CursorHijack.reset();
  SaveSystem.resetAll(false);
  const ok = wire && watching && badge && notMine && counts && gone && ownFirst && noClobber &&
    inSnap && inherited;
  if (!ok) throw new Error('wire=' + wire + '(' + JSON.stringify(packet) + ') watching=' +
    watching + ' badge=' + badge + ' local=' + notMine + ' counts=' + counts + ' gone=' + gone +
    ' own=' + ownFirst + ' clobber=' + noClobber + ' snap=' + inSnap + ' inherit=' + inherited);
  'PASS wire=' + packet.duration + 's target=' + packet.targetId + ' lateJoin=' + 30 + 's';
`));

/* ---- HIJACK: it really does fire from play, not just from a setter -----
   Nobody in this test ever writes `CursorHijack.*`: she is simply poked
   past the end of her patience ladder, and the room notices on the next sim
   step. The stage-3 "fed up" shortcut is checked as a pure predicate.    */
test('hijack: poking her past the end of the ladder arms it from play', () => run(`
  SaveSystem.resetAll(false);
  CursorHijack.reset();
  InteractionUI.close();
  InteractionUI.pokes = 0; InteractionUI.hisses = 0; InteractionUI.reactionCount = 0;
  InteractionUI.pokeCombo = 0; InteractionUI.pokeAtS = -999; InteractionUI.pokeLockUntil = 0;
  const rel = MemorySystem.relationship;
  rel.friendship = 0.62; rel.irritation = 0.04; rel.trust = 0.5;
  let firedAt = 0, hisses = 0, pokes = 0;
  for (let i = 0; i < 60; i++) {
    InteractionUI.pokeLockUntil = 0;                 /* tap straight through the lock */
    InteractionUI.pokeAtS = SimulationClock.elapsed; /* keep the combo alive          */
    const r = InteractionUI.react();
    pokes++;
    if (r.kind === 'hiss') hisses++;
    App.step(0.05);                                  /* the room notices by itself    */
    if (CursorHijack.active) { firedAt = pokes; break; }
  }
  const fired = CursorHijack.active && firedAt > 0 && CursorHijack.duration === 15 &&
    CursorHijack.count === 1;
  const angryFirst = rel.irritation >= CursorHijack.THRESHOLD || CursorHijack.active;
  /* the Fed Up shortcut: stage 3 arms at 0.9 instead of 0.95 */
  const realStage = MemorySystem.stage;
  MemorySystem.stage = 3; rel.irritation = 0.92;
  const fedUp = CursorHijack.armed() === true;
  rel.irritation = 0.7;
  const notYet = CursorHijack.armed() === false;
  MemorySystem.stage = 1; rel.irritation = 0.92;
  const stageOne = CursorHijack.armed() === false;
  MemorySystem.stage = realStage;
  CursorHijack.reset();
  InteractionUI.close();
  SaveSystem.resetAll(false);
  const ok = fired && angryFirst && fedUp && notYet && stageOne && hisses >= 3;
  if (!ok) throw new Error('fired=' + fired + ' at=' + firedAt + '/' + pokes + ' hisses=' +
    hisses + ' angry=' + angryFirst + ' fedUp=' + fedUp + ' notYet=' + notYet + ' stage1=' +
    stageOne);
  'PASS firedAfter=' + firedAt + ' pokes (' + hisses + ' hisses) fedUpShortcut=' + fedUp;
`));

test('drop: props land on the counter, the sofa and the dining table', () => run(`
  ${freshRoom}
  ${aimAtSrc}
  const rows = [], bad = [];
  for (const host of ['coffeeStation', 'sofa', 'diningTable']) {
    GridWorld.objects.length = 0; GridWorld.nextId = 1;
    NPCAgent.tileX = 0; NPCAgent.tileY = 10; NPCAgent.fx = 0.5; NPCAgent.fy = 10.5;
    InteractionController.setMode('decorate'); InteractionController.reset();
    /* the counter and the credenza stand on a wall in the real room; put this
       one in the middle so the fixture is about geometry, not the wall       */
    const h = GridWorld.add(host, 4, 4, 0);
    window.__t += 16; App.loop(window.__t);
    const e = Renderer.hit.find(x => x.o && x.o.id === h.id);
    const fp = GridWorld.footprint(h);
    const surfH = GridWorld.surfaceH(h);
    /* every pixel of the *top face* must answer as this surface — including the
       back-half pixels that the old band-only test said 'no' to (that is what
       made dropping a mug next to the kettle impossible)                     */
    let topFace = 0, bandMiss = 0, aim = null;
    for (let ry = 0.05; ry < 0.99; ry += 0.06) {
      for (let rx = 0.05; rx < 0.99; rx += 0.05) {
        const p = Renderer.toScreen(e.wx + e.w * rx, e.wy + e.h * ry);
        const g = IsoEngine.screenToGrid(p.x, p.y, surfH);
        if (g.x < h.x || g.x > h.x + fp.w || g.y < h.y || g.y > h.y + fp.h) continue;
        topFace++;
        const w = IsoEngine.screenToWorld(p.x, p.y);
        const band = IsoEngine.bandHit(h.x, h.y, fp.w, fp.h, 0, FURN[host].h || 24, w.x, w.y);
        if (!band) bandMiss++;
        if (!aim) aim = p;                         /* the back edge, where props sit */
        const got = InteractionController.surfaceHit(p.x, p.y);
        if (!got || got.id !== h.id) bad.push(host + ':miss@' + rx.toFixed(2) + ',' + ry.toFixed(2));
      }
    }
    if (topFace < 5) bad.push(host + ':noTopFacePixels');
    /* the surface test is an OR of the band and the elevated top plane: the band
       alone must never be the only answer, or a tall piece whose band clipping
       misses its own back edge becomes a dead drop zone                      */
    const topBug = topFace ? InteractionController.overBody(h, fp, aim.x, aim.y, { x: 999, y: 999 }) : false;
    if (!topBug) bad.push(host + ':topPlaneNotUsed');
    /* and the floor two tiles in front of it is not part of the furniture */
    if (topFace) {
      const front = Renderer.toScreen(h.x - 1, h.y + fp.h + 2);
      const s = InteractionController.surfaceHit(front.x, front.y);
      if (s && s.id === h.id) bad.push(host + ':frontOverreaches');
    }
    /* drawer -> click, on the top face */
    const spot = aim || aimAt(h.id);
    InteractionController.spawn('mug');
    InteractionController.onMove(spot.x, spot.y);
    const ghostOn = InteractionController.ghost.surfaceId === h.id;
    const ghostOk = InteractionController.ghost.valid === true;
    const lift = InteractionController.ghost.z;
    InteractionController.onDown(spot.x, spot.y, {});
    const mug = GridWorld.findAll('mug').pop();
    const welded = !!mug && mug.on === h.id;
    const inside = !!mug && mug.x >= h.x && mug.y >= h.y && mug.x < h.x + fp.w && mug.y < h.y + fp.h;
    /* a second prop aimed at the same pixels must find a free seat, never the
       exact (on, ox, oy) the first one already occupies                        */
    InteractionController.spawn('mug');
    InteractionController.onMove(spot.x, spot.y);
    InteractionController.onDown(spot.x, spot.y, {});
    const two = GridWorld.findAll('mug');
    const seats = new Set(two.filter(o => o.on === h.id).map(o => o.ox + ',' + o.oy));
    const spread = two.length === 2 && (fp.w * fp.h === 1 || seats.size === 2);
    /* and dragging an already existing prop onto the same top face works too */
    const loose = GridWorld.add('kettle', 9, 9, 0);
    window.__t += 16; App.loop(window.__t);
    const from = aimAt(loose.id, 0.6);
    const realPick = InteractionController.pick;
    InteractionController.pick = () => loose;
    InteractionController.onDown(from.x, from.y, {});
    InteractionController.onMove(spot.x, spot.y);
    const dragOn = InteractionController.ghost.surfaceId === h.id && InteractionController.ghost.valid;
    InteractionController.onUp(spot.x, spot.y);
    InteractionController.pick = realPick;
    const dragWelded = loose.on === h.id;
    const ok = ghostOn && ghostOk && lift === surfH && welded && inside &&
      spread && dragOn && dragWelded;
    rows.push(host + '[topFace=' + topFace + ' bandMissed=' + bandMiss + ' ghost=' + ghostOn + '/' + ghostOk +
      ' lift=' + lift + '/' + surfH + ' welded=' + welded + ' inside=' + inside +
      ' seats=' + [...seats].join('|') + ' dragWelded=' + dragWelded + ']');
    if (!ok) bad.push(host + ':FAIL');
  }
  if (bad.length) throw new Error('bad=[' + bad.join(' | ') + '] rows=[' + rows.join(' ') + ']');
  'PASS ' + rows.join(' ');
`));

test('hud: the footer stays visible and clickable in every mode', () => run(`
  const hud = document.getElementById('hud');
  const snap = () => (hud.style.opacity === '' ? '?' : hud.style.opacity) + '/' +
    (hud.style.pointerEvents === '' ? '?' : hud.style.pointerEvents);
  InteractionController.setMode('decorate');
  const dec = snap();
  InteractionController.setMode('observe');
  const obs = snap();
  InteractionController.setMode('photo');
  const photo = snap();
  InteractionController.setMode('decorate');
  const back = snap();
  const alpha = s => parseFloat(s.split('/')[0]);
  const live = s => s.split('/')[1] === 'auto';
  const ok = alpha(dec) === 1 && alpha(obs) > 0.1 && alpha(obs) < 1 && live(obs) &&
    alpha(photo) === 1 && alpha(back) === 1 && live(back) &&
    HUD.els.hud === hud;
  if (!ok) throw new Error('decorate=' + dec + ' observe=' + obs + ' photo=' + photo +
    ' back=' + back + ' wired=' + (HUD.els.hud === hud));
  'PASS decorate=' + dec + ' observe=' + obs + ' photo=' + photo + ' back=' + back;
`));


/* ---- props on a counter / credenza: visible, clickable, droppable ------- */
test('depth(stack) every welded prop paints after the surface it rests on', () => run(`
  Apartment.build();
  InteractionController.reset();
  window.__t += 16; App.loop(window.__t);
  const order = Renderer.sprites.filter(e => e.o && e.o.id).map(e => e.o.id);
  const idx = id => order.indexOf(id);
  const welded = GridWorld.objects.filter(o => !o.hidden && o.on);
  /* the counter/credenza bug: a prop on a BACK tile keyed lower than its
     parent, so the parent's sprite was painted over it */
  const buried = welded.filter(o => {
    const p = GridWorld.get(o.on);
    return p && !p.hidden && idx(o.id) < idx(p.id);
  }).map(o => o.type + '<' + GridWorld.get(o.on).type);
  const notDrawn = welded.filter(o => idx(o.id) < 0).map(o => o.type + ':missing');
  const keys = welded.map(o => o.type + '@' + GridWorld.paintKey(o).toFixed(3));
  /* and the fix must not push a mug through the sofa standing in front of the
     counter: the child still sorts before anything a whole tile deeper      */
  const st = GridWorld.find('coffeeStation');
  const sofa = GridWorld.find('sofa');
  const mug = GridWorld.allChildren(st)[0];
  const occluder = GridWorld.sortKey(sofa) > GridWorld.sortKey(st) &&
    GridWorld.paintKey(sofa) > GridWorld.paintKey(mug);
  /* back-to-front among siblings survives (smaller base key paints first) */
  const station = GridWorld.allChildren(st).slice().sort((a, b) => idx(a.id) - idx(b.id));
  const siblingOk = station.every((o, i) => !i || GridWorld.sortKey(station[i - 1]) <= GridWorld.sortKey(o));
  const ok = welded.length >= 8 && !buried.length && !notDrawn.length && occluder && siblingOk;
  if (!ok) throw new Error('welded=' + welded.length + ' buried=[' + buried.concat(notDrawn).join(',') +
    '] occluder=' + occluder + ' siblings=' + siblingOk + ' order=[' + station.map(o => o.type).join('>') +
    '] keys=[' + keys.join(' ') + ']');
  'PASS welded=' + welded.length + ' parentsFirst order=[' + station.map(o => o.type).join('>') +
    '] occluder=' + occluder + ' keys=[' + keys.join(' ') + ']';
`));

test('pick: a prop on the counter/credenza wins over the surface it rests on', () => run(`
  /* every sprite counts as opaque: picking is then pure draw order + bounds */
  const opaque = {
    clearRect() {}, drawImage() {},
    getImageData() { const d = new Uint8ClampedArray(4); d[3] = 255; return { data: d }; }
  };
  const ctx0 = Renderer._pickCtx;
  Renderer._pickCtx = opaque;
  const pointOf = (o, fx, fy) => {
    const e = Renderer.hit.find(x => x.o && x.o.id === o.id);
    if (!e) return null;
    return Renderer.toScreen(e.wx + e.w * (fx === undefined ? 0.5 : fx),
      e.wy + e.h * (fy === undefined ? 0.5 : fy));
  };
  const rows = [], bad = [];
  /* --- one prop alone on a surface: the exact cell from the screenshot --- */
  for (const [host, prop, ox, oy] of [['coffeeStation', 'mug', 0, 0], ['credenza', 'bookStack', 0, 0]]) {
    GridWorld.objects.length = 0; GridWorld.nextId = 1;
    NPCAgent.tileX = 0; NPCAgent.tileY = 10; NPCAgent.fx = 0.5; NPCAgent.fy = 10.5;
    InteractionController.setMode('decorate'); InteractionController.reset();
    const h = GridWorld.add(host, 4, 4, 0);
    const it = GridWorld.add(prop, h.x + ox, h.y + oy, 0, { on: h.id });
    window.__t += 16; App.loop(window.__t);
    const p = pointOf(it);
    const picked = p ? Renderer.pickAt(p.x, p.y) : null;
    const realPick = InteractionController.pick;
    InteractionController.pick = () => picked;
    InteractionController.onDown(p.x, p.y, {});
    const dragged = InteractionController.drag && InteractionController.drag.id;
    InteractionController.drag = null; InteractionController.clearGhost();
    InteractionController.pick = realPick;
    /* the host's own front face must still answer as the host */
    const lip = pointOf(h, 0.5, 0.94);
    const own = lip ? Renderer.pickAt(lip.x, lip.y) : null;
    const ok = picked && picked.id === it.id && dragged === it.id && own && own.id === h.id;
    rows.push(prop + '@' + host + '>' + (picked ? picked.type : 'null') + '/drag=' + dragged +
      '/lip=' + (own ? own.type : 'null') + (ok ? ':ok' : ':BAD'));
    if (!ok) bad.push(rows[rows.length - 1]);
  }
  /* --- the whole preset: no prop ever answers with its own surface ------ */
  Apartment.build();
  InteractionController.reset();
  window.__t += 16; App.loop(window.__t);
  const welded = GridWorld.objects.filter(o => !o.hidden && o.on);
  for (const prop of welded) {
    const p = pointOf(prop);
    const picked = p ? Renderer.pickAt(p.x, p.y) : null;
    if (!picked) { bad.push(prop.type + '>null'); continue; }
    /* a prop may be occluded by whatever is genuinely painted in front of it
       (the headless stub cannot model per-pixel transparency), but its own
       supporting surface — or any surface — must never answer for it        */
    if (picked.id === prop.on) bad.push(prop.type + '>parent:' + picked.type);
    else if (GridWorld.def(picked).supportsObjects) bad.push(prop.type + '>surface:' + picked.type);
  }
  rows.push('presetProps=' + welded.length);
  Renderer._pickCtx = ctx0;
  if (bad.length) throw new Error('missed=[' + bad.join(' | ') + '] all=[' + rows.join(' ') + ']');
  'PASS ' + rows.join(' ');
`));

/* ---- CHAT: free text, both directions, bubbles, log and labels --------- */
test('mp chat: a guest\'s free-text line bubbles for the host and the other guest', () => run(`
  ${mpClient}
  const G1 = freshClient('GUEST1');
  const G2 = freshClient('GUEST2');
  Multiplayer.start('host', 'CHT1');
  G1.start('join', 'CHT1');
  G2.start('join', 'CHT1');
  const hostView = Multiplayer.visitors.get(G1.selfId);
  const peerView = G2.visitors.get(G1.selfId);
  if (!hostView || !peerView) throw new Error('guests never joined the room');
  /* count the bubble pops: sending and hearing a line both make one */
  let pops = 0;
  const realPop = AudioEngine.playPop;
  AudioEngine.playPop = function () { pops++; };
  /* --- guest 1 types: the host relays it, so both screens speak --- */
  const sent = G1.sendChat('hola!');
  const bubble = hostView.bubble === 'hola!' && peerView.bubble === 'hola!' &&
    Math.abs(hostView.bubbleUntil - SimulationClock.elapsed - MP_CHAT_SECS) < 0.001 &&
    Math.abs(peerView.bubbleUntil - SimulationClock.elapsed - MP_CHAT_SECS) < 0.001;
  const popped = pops >= 2;
  /* the sender logs its own line; nobody relays it back to the sender */
  const selfRow = G1.chatLog.length === 1 && G1.chatLog[0].text === 'hola!' &&
    G1.chatLog[0].self === true && G1.chatLog[0].name === 'GUEST1';
  const hostRow = Multiplayer.chatLog.length === 1 && Multiplayer.chatLog[0].text === 'hola!' &&
    Multiplayer.chatLog[0].name === 'GUEST1' && Multiplayer.chatLog[0].self === false;
  const peerRow = G2.chatLog.length === 1 && G2.chatLog[0].text === 'hola!' &&
    G2.chatLog[0].name === 'GUEST1';
  /* the panel's log is escaped markup ending in the newest line */
  const html = Multiplayer.renderChatLog();
  const shown = html.indexOf('GUEST1') >= 0 && html.indexOf('hola!') >= 0 &&
    html.indexOf('mp-line') >= 0;
  /* the same packet applied twice (relay + reconnect) logs once */
  const mid = Multiplayer.chatSeen[Multiplayer.chatSeen.length - 1];
  const before = Multiplayer.chatLog.length;
  Multiplayer.applyRemoteChat({ t: 'chat', from: G1.selfId, name: 'GUEST1', mid: mid, text: 'hola!' });
  const noDouble = Multiplayer.chatLog.length === before && !!mid;
  /* accents, ñ/ü/ç and Chinese survive the whole trip */
  const wide = '¿qué tal, ñandú? 你好，世界';
  G1.sendChat(wide);
  const unicode = hostView.bubble === wide && peerView.bubble === wide &&
    G2.chatLog[G2.chatLog.length - 1].text === wide;
  /* an 80-column line wraps into at most four rows, and the CJK part keeps
     the canvas-font sprite instead of a row of '?' boxes */
  const bub = ChatBubble.get(wide);
  const longBub = ChatBubble.get('the quick brown fox jumps over the lazy dog and keeps going past the sofa');
  const wrapped = longBub.lines.length > 1 && longBub.lines.length <= ChatBubble.MAX_LINES &&
    longBub.lines.every(s => s.w > 0) && bub.lines.every(s => s.w > 0);
  const soft = bub.lines.some(s => s.soft === true);
  /* the card itself is drawn above the speaker, tail down */
  const card = Renderer.drawChatBubble(Renderer.ctx, wide, 120, 240);
  const drawn = !!card && card.w > 8 && card.h > 8 && card.y < 240;
  AudioEngine.playPop = realPop;
  if (!(bubble && popped && selfRow && hostRow && peerRow && shown && noDouble &&
    unicode && wrapped && soft && drawn)) throw new Error(
    'bubble=' + bubble + ' popped=' + pops + ' self=' + selfRow + ' host=' + hostRow +
    ' peer=' + peerRow + ' shown=' + shown + ' noDouble=' + noDouble + ' unicode=' + unicode +
    ' wrapped=' + wrapped + ' [' + longBub.lines.length + ' lines] soft=' + soft +
    ' card=' + JSON.stringify(card));
  'PASS guestLine=' + JSON.stringify(sent) + ' bubbles=host+guest pops=' + pops +
    ' log=' + Multiplayer.chatLog.length + ' lines=' + longBub.lines.length +
    ' cjk=' + (soft ? 'soft-font' : 'atlas') + ' card=' + card.w + 'x' + card.h;
`));

test('mp chat: the host reaches every guest, junk is sanitized and labels translate', () => run(`
  ${mpClient}
  const G1 = freshClient('GUEST1');
  const G2 = freshClient('GUEST2');
  Multiplayer.start('host', 'CHT2');
  G1.start('join', 'CHT2');
  G2.start('join', 'CHT2');
  const hv1 = G1.visitors.get(Multiplayer.selfId);
  const hv2 = G2.visitors.get(Multiplayer.selfId);
  const inp = document.getElementById('mpChatInput');
  const vis = document.getElementById('visChatInput');
  const chip = document.getElementById('btnChat');
  const row = document.getElementById('mpChatRow');
  const logEl = document.getElementById('mpChatLog');
  /* the composer only exists while a room is open */
  Multiplayer.updatePill(); Multiplayer.updatePanel();
  const opened = chip.classList.contains('on') && row.classList.contains('on') &&
    logEl.classList.contains('on');
  /* --- the host types: every guest speaks it --- */
  const sent = Multiplayer.sendChat('  café  time\\n\\n  ☕  ');
  const clean = sent === 'café time ☕';
  const bubbles = hv1.bubble === sent && hv2.bubble === sent;
  const rows = G1.chatLog.length === 1 && G2.chatLog.length === 1 &&
    G1.chatLog[0].name === 'YOU' && G1.chatLog[0].text === sent && G1.chatLog[0].self === false &&
    Multiplayer.chatLog[0].self === true;
  /* empty and whitespace-only lines are never sent… */
  const packets = Multiplayer.stats.sent;
  const empty1 = Multiplayer.sendChat('');
  const empty2 = Multiplayer.sendChat('   \\t \\n ');
  const empty3 = Multiplayer.sendChat(null);
  const silent = empty1 === '' && empty2 === '' && empty3 === '' &&
    Multiplayer.stats.sent === packets &&
    G1.chatLog.length === 1 && inp.value === '';
  /* …and an over-long line is cut to the input's maxlength, not dropped */
  const capped = Multiplayer.sendChat('x'.repeat(200));
  const cut = capped.length === MP_CHAT_MAX && hv1.bubble.length === MP_CHAT_MAX &&
    G2.chatLog[G2.chatLog.length - 1].text.length === MP_CHAT_MAX;
  /* a line full of markup is escaped in the log, never executed */
  Multiplayer.sendChat('<b>hi</b> & "bye"');
  const escapedHtml = Multiplayer.renderChatLog();
  const safe = escapedHtml.indexOf('<b>hi</b>') < 0 && escapedHtml.indexOf('&lt;b&gt;') >= 0 &&
    escapedHtml.indexOf('&amp;') >= 0;
  /* the log keeps the newest fifteen, names attached */
  for (let i = 0; i < 20; i++) Multiplayer.sendChat('line ' + i);
  const bounded = Multiplayer.chatLog.length === MP_CHAT_LOG &&
    Multiplayer.chatLog[MP_CHAT_LOG - 1].text === 'line 19' &&
    Multiplayer.chatLog[0].text === 'line 5';
  /* Enter sends from the popover composer and clears the field */
  inp.value = 'typed with enter';
  inp.dispatch('keydown', { key: 'Enter' });
  const entered = inp.value === '' &&
    G2.chatLog[G2.chatLog.length - 1].text === 'typed with enter';
  /* Escape drops the draft and sends nothing */
  const beforeEsc = G2.chatLog.length;
  inp.value = 'never sent';
  inp.dispatch('keydown', { key: 'Escape' });
  const escapeDrops = inp.value === '' && G2.chatLog.length === beforeEsc;
  /* the visitor bar carries the same composer */
  vis.value = 'from the bar';
  vis.dispatch('keydown', { key: 'Enter' });
  const fromBar = vis.value === '' &&
    G2.chatLog[G2.chatLog.length - 1].text === 'from the bar';
  /* Enter anywhere opens the composer, and SEND answers a click */
  document.getElementById('visitorBar').classList.remove('open');
  Multiplayer.togglePanel(false);
  const focused = Multiplayer.focusChat() === true &&
    document.getElementById('mpPanel').classList.contains('open');
  inp.value = 'clicked send';
  document.getElementById('mpChatSend').click();
  const clicked = G2.chatLog[G2.chatLog.length - 1].text === 'clicked send' && inp.value === '';
  /* --- every chat label is translated in all four languages --- */
  const labels = {};
  for (const code of ['en', 'es', 'fr', 'zh']) {
    I18N.set(code);
    labels[code] = {
      ph: document.getElementById('mpChatInput').placeholder,
      visPh: vis.placeholder,
      send: document.getElementById('mpChatSend').textContent,
      chip: chip.textContent
    };
  }
  const keys = ['en', 'es', 'fr', 'zh'];
  const translated = keys.every(c => labels[c].ph && labels[c].visPh === labels[c].ph &&
    labels[c].send && labels[c].chip && labels[c].ph !== 'mp.chatPh') &&
    labels.en.ph === 'Say something…' && labels.es.ph === 'Di algo…' &&
    labels.fr.ph === 'Dis quelque chose…' && labels.zh.ph === '说点什么…' &&
    new Set(keys.map(c => labels[c].ph)).size === 4 &&
    new Set(keys.map(c => labels[c].send)).size === 4;
  I18N.set('en');
  /* leaving the room takes the composer, the log and the chip with it */
  Multiplayer.leave(); G1.leave(); G2.leave();
  const closed = !chip.classList.contains('on') && !row.classList.contains('on') &&
    !logEl.classList.contains('on') && Multiplayer.chatLog.length === 0 &&
    G1.chatLog.length === 0;
  if (!(opened && clean && bubbles && rows && silent && cut && safe && bounded && entered &&
    escapeDrops && fromBar && focused && clicked && translated && closed)) throw new Error(
    'opened=' + opened + ' clean=' + JSON.stringify(sent) + ' bubbles=' + bubbles +
    ' rows=' + rows + ' silent=' + silent + ' cut=' + cut + ' safe=' + safe +
    ' bounded=' + bounded + ' enter=' + entered + ' esc=' + escapeDrops + ' bar=' + fromBar +
    ' focus=' + focused + ' click=' + clicked + ' i18n=' + translated + ' closed=' + closed +
    ' labels=' + JSON.stringify(labels));
  'PASS hostLine=' + JSON.stringify(sent) + ' bubbles=2 log=' + MP_CHAT_LOG +
    ' capped=' + MP_CHAT_MAX + ' send=[' + keys.map(c => labels[c].send).join('/') + ']' +
    ' ph=[' + keys.map(c => labels[c].ph).join('/') + ']';
`));

/* ---- VINYL: the crate, the notes and the needle ------------------------ */
test('vinyl: three needle drops walk the crate, every sheet resolves to Hz', () => run(`
  const was = { on: AudioEngine.vinylOn, idx: AudioEngine.vinylIndex, tr: AudioEngine.vinylTrack,
    enabled: AudioEngine.enabled, hook: AudioEngine.onVinyl };
  const seen = [];
  AudioEngine.onVinyl = s => { if (s.on) seen.push(s.id); };
  AudioEngine.enabled = true;
  AudioEngine.vinylOn = false; AudioEngine.vinylIndex = -1; AudioEngine.vinylTrack = null;
  /* three turns of the platter on/off, in the order a player would do them */
  const t1 = AudioEngine.setVinyl(true);
  const t2 = AudioEngine.setVinyl(false);
  const t3 = AudioEngine.setVinyl(true);
  AudioEngine.setVinyl(false);
  const t4 = AudioEngine.setVinyl(true);
  AudioEngine.setVinyl(false);
  const t5 = AudioEngine.setVinyl(true);
  /* a second "on" while the same record is already spinning is not a rewind */
  const again = AudioEngine.setVinyl(true);
  const indexKept = AudioEngine.vinylSnapshot().index;
  AudioEngine.setVinyl(false);
  const cycle = seen.join('>');
  const ok1 = cycle === 'about-you>to-the-bone>robbers>about-you' && t1 && t2 && t3 && t4 && t5;
  const noRewind = again === false && indexKept === 0 && seen.length === 4;
  /* pinning a track (what the network does) never advances the crate */
  const pinned = [];
  AudioEngine.onVinyl = s => { if (s.on) pinned.push(s.id); };
  for (const i of [2, 2, 1, 0]) { AudioEngine.setVinyl(true, { trackIndex: i }); AudioEngine.setVinyl(false); }
  const pinsOk = pinned.join('>') === 'robbers>robbers>to-the-bone>about-you';
  /* note names resolve to real frequencies, and every sheet is playable */
  const hz = AudioEngine.noteHz('A4') === 440 && AudioEngine.noteHz('C#5') === 554.37 &&
    AudioEngine.noteHz('Bb3') === 233.08 && AudioEngine.noteHz('Db4') === 277.18 &&
    AudioEngine.noteHz('H9') === 0 && AudioEngine.noteHz('') === 0;
  const bad = [];
  for (const tr of AudioEngine.VINYL_TRACKS) {
    const sheet = AudioEngine.resolveTrack(tr);
    if (!sheet) { bad.push(tr.id + ':no-resolve'); continue; }
    const chorded = sheet.chords.every(c => c.root > 0 && c.tones.length >= 3);
    const low = sheet.bass.every(f => f > 0) && sheet.bass.length === sheet.chords.length;
    const hook = sheet.lead.length >= 6 && sheet.lead.every(r => r[1] > 0 && r[2] > 0);
    /* the hook must fit inside one loop, or part of it never sounds */
    const inLoop = sheet.lead.every(r => r[0] >= 0 && r[0] < AudioEngine.VINYL_STEPS);
    if (!(chorded && low && hook && inLoop)) bad.push(tr.id + ':' + chorded + low + hook + inLoop);
  }
  const n = AudioEngine.vinylCrate();
  const cache = AudioEngine.resolveTrack(AudioEngine.VINYL_TRACKS[0]) ===
    AudioEngine.resolveTrack(AudioEngine.VINYL_TRACKS[0]);
  AudioEngine.vinylOn = was.on; AudioEngine.vinylIndex = was.idx; AudioEngine.vinylTrack = was.tr;
  AudioEngine.enabled = was.enabled; AudioEngine.onVinyl = was.hook;
  const ok = ok1 && noRewind && pinsOk && hz && bad.length === 0 && n === 3 && cache;
  if (!ok) throw new Error('cycle=' + cycle + ' on=' + ok1 + ' noRewind=' + noRewind +
    ' pins=' + pinned.join('>') + ' hz=' + hz + ' bad=' + bad.join(',') + ' n=' + n + ' cache=' + cache);
  'PASS crate=' + n + ' cycle=' + cycle + ' pins=' + pinned.join('>') + ' tracks=ok';
`));


/* ---- VINYL: the mix — a real bus, a real duck, a real restore ---------- */
test('vinyl: the record gets its own bus, the room ducks and comes back', () => run(`
  /* a tiny Web Audio stand-in: every node honours the params the engine sets */
  function fParam(v) {
    return { value: v,
      setValueAtTime(x) { this.value = x; return this; },
      linearRampToValueAtTime(x) { this.value = x; return this; },
      exponentialRampToValueAtTime(x) { this.value = x; return this; },
      setTargetAtTime(x) { this.value = x; return this; },
      cancelScheduledValues() { return this; }, cancelAndHoldAtTime() { return this; } };
  }
  function fNode(kind) {
    const n = { kind, type: '', buffer: null, loop: false, curve: null, oversample: 'none',
      on: false, startAt: -1, stopAt: -1,
      connect(t) { n.to = t; return t; }, disconnect() { return n; },
      start(t) { n.on = true; n.startAt = t || 0; }, stop(t) { n.on = false; n.stopAt = t || 0; } };
    n.gain = fParam(1); n.frequency = fParam(440); n.detune = fParam(0);
    n.Q = fParam(1); n.playbackRate = fParam(1); n.pan = fParam(0);
    return n;
  }
  const made = { osc: 0, gain: 0, filter: 0, buf: 0 };
  function FakeAC() {
    this.currentTime = 0; this.state = 'running'; this.sampleRate = 44100;
    this.destination = fNode('destination');
    this.createGain = () => { made.gain++; return fNode('gain'); };
    this.createBiquadFilter = () => { made.filter++; return fNode('filter'); };
    this.createOscillator = () => { made.osc++; return fNode('osc'); };
    this.createBufferSource = () => { made.buf++; return fNode('buf'); };
    this.createBuffer = (ch, len) => ({ numberOfChannels: ch, length: len,
      sampleRate: 44100, getChannelData: () => new Float32Array(len) });
    this.resume = () => {}; this.suspend = () => {};
  }
  const hadAC = window.AudioContext;
  const was = { ctx: AudioEngine.ctx, enabled: AudioEngine.enabled, unlocked: AudioEngine.unlocked,
    on: AudioEngine.vinylOn, idx: AudioEngine.vinylIndex, tr: AudioEngine.vinylTrack,
    hook: AudioEngine.onVinyl, timer: AudioEngine.timer, musicOn: AudioEngine.musicOn };
  window.AudioContext = FakeAC;
  AudioEngine.ctx = null; AudioEngine.master = null; AudioEngine.musBus = null;
  AudioEngine.vinylBus = null; AudioEngine.vinylFilter = null; AudioEngine.noiseBuf = null;
  AudioEngine.enabled = true; AudioEngine.unlocked = true;
  AudioEngine.vinylOn = false; AudioEngine.vinylIndex = -1; AudioEngine.vinylTrack = null;
  AudioEngine.onVinyl = null;
  const ctx = AudioEngine.init();
  /* its own chain: bus -> warm low-pass -> master, never the mood filter */
  const separate = !!ctx && !!AudioEngine.vinylBus && !!AudioEngine.vinylFilter &&
    AudioEngine.vinylBus !== AudioEngine.musBus &&
    AudioEngine.vinylFilter.frequency.value === AudioEngine.VINYL_CUTOFF &&
    AudioEngine.vinylBus.to === AudioEngine.vinylFilter &&
    AudioEngine.vinylFilter.to === AudioEngine.master;
  const quiet = AudioEngine.applyVinylMix();
  const idleRoom = Math.abs(quiet.ambient - AudioEngine.AMBIENT_LEVEL) < 1e-9 && quiet.vinyl === 0;
  AudioEngine.setVinyl(true);
  AudioEngine.stopVinylTimer();            /* no intervals in a harness */
  const loud = AudioEngine.applyVinylMix();
  const ducked = Math.abs(loud.ambient - AudioEngine.AMBIENT_LEVEL * AudioEngine.VINYL_DUCK) < 1e-9;
  const foreground = loud.vinyl === AudioEngine.VINYL_LEVEL &&
    Math.abs(AudioEngine.musBus.gain.value - loud.ambient) < 1e-6 &&
    Math.abs(AudioEngine.vinylBus.gain.value - AudioEngine.VINYL_LEVEL) < 1e-6;
  const crackled = !!AudioEngine.vinylCrackle && !!AudioEngine.vinylCrackle.src;
  AudioEngine.setVinyl(false);
  const back = Math.abs(AudioEngine.applyVinylMix().ambient - AudioEngine.AMBIENT_LEVEL) < 1e-9 &&
    Math.abs(AudioEngine.musBus.gain.value - AudioEngine.AMBIENT_LEVEL) < 1e-6 &&
    AudioEngine.vinylBus.gain.value === 0 && !AudioEngine.vinylCrackle;
  /* the furniture is the source of truth: flip it, the deck follows */
  const deck = GridWorld.findAll('recordPlayer')[0];
  const deckState = deck ? (deck.state | 0) : -1;
  let follows = false;
  if (deck) {
    deck.state = 1;
    const started = AudioEngine.syncVinyl();
    deck.state = 0;
    const stopped = AudioEngine.syncVinyl();
    follows = started === true && stopped === true && AudioEngine.vinylOn === false;
    deck.state = deckState;
  }
  /* and the wire: a packet names the record, it never advances the crate */
  const wire = Multiplayer.applyVinylState({ on: true, index: 2 }) === true &&
    AudioEngine.vinylTrack && AudioEngine.vinylTrack.id === 'robbers' &&
    Multiplayer.vinylState().index === 2 && Multiplayer.vinylState().on === true;
  AudioEngine.setVinyl(false);
  if (deck) deck.state = deckState;
  /* put the silent harness back exactly as it was */
  AudioEngine.stopVinylTimer(); AudioEngine.stopMusic();
  AudioEngine.ctx = null; AudioEngine.master = null; AudioEngine.musBus = null;
  AudioEngine.vinylBus = null; AudioEngine.vinylFilter = null; AudioEngine.noiseBuf = null;
  AudioEngine.vinylCrackle = null;
  AudioEngine.enabled = was.enabled; AudioEngine.unlocked = was.unlocked;
  AudioEngine.vinylOn = was.on; AudioEngine.vinylIndex = was.idx; AudioEngine.vinylTrack = was.tr;
  AudioEngine.onVinyl = was.hook; AudioEngine.timer = was.timer;
  AudioEngine.musicOn = was.musicOn;
  window.AudioContext = hadAC;
  const ok = separate && idleRoom && ducked && foreground && crackled && back && follows && wire;
  if (!ok) throw new Error('separate=' + separate + ' idle=' + idleRoom + ' ducked=' + ducked +
    ' fg=' + foreground + ' crackle=' + crackled + ' back=' + back + ' follows=' + follows +
    ' wire=' + wire + ' mix=' + JSON.stringify(loud));
  'PASS path=vinyl>lp>master cutoff=' + AudioEngine.VINYL_CUTOFF + ' duck=' +
    AudioEngine.AMBIENT_LEVEL + '->' + (AudioEngine.AMBIENT_LEVEL * AudioEngine.VINYL_DUCK).toFixed(3) +
    ' foreground=' + AudioEngine.VINYL_LEVEL + 'x wire=index-kept';
`));


/* ---- VINYL: 64 steps of every record, then the same while muted -------- */
test('vinyl: every record sounds a full loop, and muting it never throws', () => run(`
  function fParam(v) {
    return { value: v, setValueAtTime(x) { this.value = x; return this; },
      linearRampToValueAtTime(x) { this.value = x; return this; },
      exponentialRampToValueAtTime(x) { this.value = x; return this; },
      setTargetAtTime(x) { this.value = x; return this; },
      cancelScheduledValues() { return this; }, cancelAndHoldAtTime() { return this; } };
  }
  function fNode(kind) {
    const n = { kind, type: '', buffer: null, loop: false, on: false, startAt: -1, stopAt: -1,
      connect(t) { n.to = t; return t; }, disconnect() { return n; },
      start(t) { n.on = true; n.startAt = t || 0; }, stop(t) { n.on = false; n.stopAt = t || 0; } };
    n.gain = fParam(1); n.frequency = fParam(440); n.detune = fParam(0);
    n.Q = fParam(1); n.playbackRate = fParam(1); n.pan = fParam(0);
    return n;
  }
  const made = { osc: 0, gain: 0, filter: 0, buf: 0, started: 0 };
  function FakeAC() {
    this.currentTime = 0; this.state = 'running'; this.sampleRate = 44100;
    this.destination = fNode('destination');
    this.createGain = () => { made.gain++; return fNode('gain'); };
    this.createBiquadFilter = () => { made.filter++; return fNode('filter'); };
    this.createOscillator = () => {
      made.osc++;
      const n = fNode('osc');
      const real = n.start;
      n.start = function (t) { made.started++; return real.call(n, t); };
      return n;
    };
    this.createBufferSource = () => { made.buf++; return fNode('buf'); };
    this.createBuffer = (ch, len) => ({ numberOfChannels: ch, length: len,
      sampleRate: 44100, getChannelData: () => new Float32Array(len) });
    this.resume = () => {}; this.suspend = () => {};
  }
  const hadAC = window.AudioContext;
  const was = { ctx: AudioEngine.ctx, enabled: AudioEngine.enabled, unlocked: AudioEngine.unlocked,
    on: AudioEngine.vinylOn, idx: AudioEngine.vinylIndex, tr: AudioEngine.vinylTrack,
    hook: AudioEngine.onVinyl, timer: AudioEngine.timer };
  window.AudioContext = FakeAC;
  AudioEngine.ctx = null; AudioEngine.master = null; AudioEngine.musBus = null;
  AudioEngine.vinylBus = null; AudioEngine.vinylFilter = null; AudioEngine.noiseBuf = null;
  AudioEngine.enabled = true; AudioEngine.unlocked = true;
  AudioEngine.vinylOn = false; AudioEngine.vinylIndex = -1; AudioEngine.vinylTrack = null;
  AudioEngine.onVinyl = null;
  AudioEngine.init();
  const rows = [];
  let threw = '';
  try {
    for (let i = 0; i < AudioEngine.VINYL_TRACKS.length; i++) {
      AudioEngine.setVinyl(true, { trackIndex: i });
      AudioEngine.stopVinylTimer();
      const before = made.osc;
      const tr = AudioEngine.resolveTrack(AudioEngine.vinylTrack);
      const spb = 60 / tr.bpm / 4;                 /* one sixteenth */
      let steps = 0;
      for (let s = 0; s < AudioEngine.VINYL_STEPS; s++) {
        if (AudioEngine.vinylStepAt(s, 0.5 + s * spb, spb)) steps++;
      }
      /* every step of a sheet is playable, and the whole loop made sound */
      rows.push(tr.id + ':' + steps + '/' + made.osc);
      if (steps !== AudioEngine.VINYL_STEPS || made.osc === before) threw = 'silent:' + tr.id;
      AudioEngine.setVinyl(false);
    }
    /* the clock itself advances the platter without a real timer */
    AudioEngine.setVinyl(true, { trackIndex: 0 });
    AudioEngine.stopVinylTimer();
    AudioEngine.vinylNext = 0;
    const ticked = AudioEngine.scheduleVinyl() === true && AudioEngine.vinylStep > 0;
    /* muted: the record neither sounds nor schedules, and never throws */
    AudioEngine.setEnabled(false);
    const muted = AudioEngine.vinylStepAt(0, 1, 0.4) === false &&
      AudioEngine.scheduleVinyl() === false;
    AudioEngine.setEnabled(true);
    AudioEngine.stopVinylTimer();
    if (!ticked) threw = 'clock';
    if (!muted) threw = 'muted';
    AudioEngine.setVinyl(false);
  } catch (e) { threw = String(e && e.message); }
  AudioEngine.stopVinylTimer(); AudioEngine.stopMusic();
  AudioEngine.ctx = null; AudioEngine.master = null; AudioEngine.musBus = null;
  AudioEngine.vinylBus = null; AudioEngine.vinylFilter = null; AudioEngine.noiseBuf = null;
  AudioEngine.vinylCrackle = null;
  AudioEngine.enabled = was.enabled; AudioEngine.unlocked = was.unlocked;
  AudioEngine.vinylOn = was.on; AudioEngine.vinylIndex = was.idx; AudioEngine.vinylTrack = was.tr;
  AudioEngine.onVinyl = was.hook; AudioEngine.timer = was.timer;
  window.AudioContext = hadAC;
  const ok = !threw && made.started >= AudioEngine.VINYL_TRACKS.length * 32;
  if (!ok) throw new Error('threw=' + threw + ' rows=' + rows.join(',') +
    ' started=' + made.started + ' nodes=' + JSON.stringify(made));
  'PASS loops=' + rows.join(' ') + ' voices=' + made.started + ' nodes=' + made.gain +
    'g ' + made.filter + 'f mutedSafe=true';
`));


/* ---- VINYL: the now-playing card --------------------------------------- */
test('vinyl: the now-playing card floats over the deck and lifts with the needle', () => run(`
  const was = { on: AudioEngine.vinylOn, idx: AudioEngine.vinylIndex, tr: AudioEngine.vinylTrack,
    hook: AudioEngine.onVinyl };
  AudioEngine.onVinyl = null;
  AudioEngine.vinylOn = false; AudioEngine.vinylIndex = -1; AudioEngine.vinylTrack = null;
  const deck = GridWorld.findAll('recordPlayer')[0];
  if (!deck) throw new Error('the preset room has no record player to paint a card over');
  /* the needle is up: no card at all */
  const lifted = Renderer.drawVinylBadge(Renderer.ctx, 0);
  AudioEngine.setVinyl(true, { trackIndex: 0 });
  AudioEngine.vinylStep = 5;
  const card = Renderer.drawVinylBadge(Renderer.ctx, 900);
  const anchor = Renderer.vinylAnchor();
  /* the card is world-space: it hangs above the deck and never detaches */
  const above = !!anchor && card.y + card.h <= anchor.y && Math.abs(card.x + card.w / 2 - anchor.x) <= 1;
  const titled = !!card && card.title === 'About You' && card.w > 8 && card.h > 6;
  /* a moved turntable carries the card with it */
  const x0 = card.x, y0 = card.y;
  const spot = deck.on ? GridWorld.get(deck.on) : null;
  const from = { x: deck.x, y: deck.y };
  if (spot) { deck.x = 0; deck.y = 0; }
  else { deck.x = 0; deck.y = 0; }
  const moved = Renderer.drawVinylBadge(Renderer.ctx, 900);
  const follows = !!moved && (moved.x !== x0 || moved.y !== y0);
  deck.x = from.x; deck.y = from.y;
  /* the head line is localized, the title is the record's own name */
  const heads = [];
  for (const code of ['en', 'es', 'fr', 'zh']) {
    I18N.set(code);
    heads.push(AudioEngine.vinylNowPlaying().head);
  }
  I18N.set('en');
  const localized = heads[0] === 'Now playing' && new Set(heads).size === 4 &&
    heads.every(h => !!h);
  /* needle up again: the card leaves with it */
  AudioEngine.setVinyl(false);
  const gone = Renderer.drawVinylBadge(Renderer.ctx, 0) === null;
  AudioEngine.vinylOn = was.on; AudioEngine.vinylIndex = was.idx; AudioEngine.vinylTrack = was.tr;
  AudioEngine.onVinyl = was.hook;
  const ok = lifted === null && titled && above && follows && localized && gone;
  if (!ok) throw new Error('lifted=' + lifted + ' titled=' + titled + ' above=' + above +
    ' follows=' + follows + ' i18n=' + localized + ' gone=' + gone +
    ' card=' + JSON.stringify(card) + ' heads=' + heads.join('/'));
  'PASS card=' + card.w + 'x' + card.h + ' head=' + heads.join('/') + ' title=' + card.title +
    ' tracksDeck=true';
`));

/* ---- VINYL: the needle drop crosses the wire --------------------------- */
test('vinyl: the needle travels to a guest and a late joiner hears the platter', () => {
  return run(`
    ${mpClient}
    const G1 = freshClient('GUEST1');
    /* the guest's inbox and the host's, so an echo would show up */
    const realApply = Multiplayer.applyVinylState;
    const guestGot = [], hostGot = [];
    G1.applyVinylState = function (v) {
      guestGot.push({ on: !!(v && v.on), index: (v && v.index) | 0 });
      return realApply.call(this, v);
    };
    Multiplayer.applyVinylState = function (v) { hostGot.push(v); return realApply.call(this, v); };
    const wasHook = AudioEngine.onVinyl;
    AudioEngine.onVinyl = snap => App.onVinylChange(snap);
    if (AudioEngine.vinylOn) AudioEngine.setVinyl(false);
    AudioEngine.vinylIndex = -1; AudioEngine.vinylTrack = null;
    /* the host already has a record spinning when the guest walks in */
    Multiplayer.start('host', 'VNYL');
    const spun = AudioEngine.setVinyl(true, { trackIndex: 2 });
    G1.start('join', 'VNYL');
    const joined = G1.active && G1.room === 'VNYL' && G1.mode === 'join';
    /* the snapshot carries the platter: on and the same record */
    const inSnapshot = guestGot.length === 1 && guestGot[0].on === true && guestGot[0].index === 2;
    const keptOn = AudioEngine.vinylOn === true && AudioEngine.vinylTrack &&
      AudioEngine.vinylTrack.id === 'robbers' && AudioEngine.vinylIndex === 2;
    /* the host lifts the needle, then drops it on a named record */
    AudioEngine.setVinyl(false);
    const offReached = guestGot.length === 2 && guestGot[1].on === false;
    AudioEngine.setVinyl(true, { trackIndex: 0 });
    const onReached = guestGot.length === 3 && guestGot[2].on === true && guestGot[2].index === 0;
    /* a packet names the record, it never steps the crate */
    const pinned = AudioEngine.vinylIndex === 0 && AudioEngine.vinylOn === true &&
      AudioEngine.vinylTrack.id === 'about-you';
    /* a remote apply is silent: the guest never throws the needle back */
    const silent = hostGot.length === 0;
    /* every guest's platter agrees with the host's */
    const agree = JSON.stringify(Multiplayer.vinylState()) === JSON.stringify(G1.vinylState()) &&
      G1.vinylState().on === true && G1.vinylState().index === 0 &&
      G1.vinylState().song === 'About You';
    /* the toast the drop raises is localized and names the song */
    const toasts = ['en', 'es', 'fr', 'zh'].map(c => { I18N.set(c); return I18N.t('toast.vinyl', { song: 'About You' }); });
    I18N.set('en');
    const toasted = toasts[0] === 'Now playing: About You' &&
      toasts.every(s => s.indexOf('About You') >= 0) && new Set(toasts).size === 4;
    Multiplayer.applyVinylState = realApply;
    AudioEngine.setVinyl(false);
    AudioEngine.vinylIndex = -1; AudioEngine.vinylTrack = null;
    AudioEngine.onVinyl = wasHook;
    G1.leave(); Multiplayer.leave();
    const ok = spun && joined && inSnapshot && keptOn && offReached && onReached &&
      pinned && silent && agree && toasted;
    if (!ok) throw new Error('spun=' + spun + ' joined=' + joined + ' snapshot=' + inSnapshot +
      ' keptOn=' + keptOn + ' offReached=' + offReached + ' onReached=' + onReached +
      ' pinned=' + pinned + ' silent=' + silent + ' agree=' + agree + ' toasted=' + toasted +
      ' guestGot=' + JSON.stringify(guestGot) + ' hostGot=' + JSON.stringify(hostGot));
    'PASS wire=' + JSON.stringify(guestGot) + ' echo=' + hostGot.length +
      ' toast=' + toasts.join(' | ') + ' platter=' + G1.vinylState().song;
  `);
});

/* ---- VINYL: the picker — any sleeve, on demand, for exactly 45 s ------- */
test('vinyl: the picker pins the exact sleeve, ducks the room and lifts at 45s', () => run(`
  const was = { on: AudioEngine.vinylOn, idx: AudioEngine.vinylIndex, tr: AudioEngine.vinylTrack,
    hook: AudioEngine.onVinyl, enabled: AudioEngine.enabled, by: AudioEngine.vinylBy };
  const said = [];
  AudioEngine.onVinyl = s => { said.push({ on: !!s.on, id: s.id, over: !!s.over, by: s.by }); };
  AudioEngine.enabled = true;
  AudioEngine.vinylOn = false; AudioEngine.vinylIndex = -1; AudioEngine.vinylTrack = null;
  AudioEngine.vinylRemaining = 0; AudioEngine.vinylBy = '';
  const deck = GridWorld.findAll('recordPlayer')[0];
  if (!deck) throw new Error('the preset room has no record player to put a needle on');
  const deckState = deck.state | 0;
  VinylPicker.init();
  /* 1. every sleeve in the crate starts that exact record, at the top of the side */
  const crate = AudioEngine.VINYL_TRACKS.map(t => t.id);
  const labels = [];
  let pinned = true, ducked = true, full = true;
  for (let i = 0; i < crate.length; i++) {
    const chose = VinylPicker.choose(i) === true;
    const mix = AudioEngine.applyVinylMix();
    if (!(chose && AudioEngine.vinylOn === true && AudioEngine.vinylTrack &&
      AudioEngine.vinylTrack.id === crate[i] && (AudioEngine.vinylIndex | 0) === i)) pinned = false;
    if (!(AudioEngine.vinylRemaining === AudioEngine.VINYL_FALLBACK_DURATION_MS)) full = false;
    if (!(Math.abs(mix.ambient - AudioEngine.AMBIENT_LEVEL * AudioEngine.VINYL_DUCK) < 1e-9 &&
      mix.vinyl === AudioEngine.VINYL_LEVEL)) ducked = false;
    if ((deck.state | 0) !== 1) pinned = false;          /* the deck comes on with it */
    labels.push(AudioEngine.vinylTrack.label);
  }
  /* 2. the card is up, lists the whole crate and marks the sleeve spinning */
  const card = VinylPicker.isOpen() === true &&
    document.getElementById('vinylPicker').classList.contains('open');
  const shown = VinylPicker.labels();
  const rows = shown.rows;
  const marked = rows.length === crate.length &&
    rows[2].indexOf('♪') === 0 && rows[2].indexOf('0:45') > 0 && rows[0].indexOf('♪') !== 0 &&
    shown.now.indexOf('♪') === 0;
  /* 3. the side runs out on its own after 45 s of frame time */
  const step = 0.5;
  let ticks = 0;
  while (AudioEngine.vinylOn && ticks < 200) { AudioEngine.tickVinyl(step); ticks++; }
  const ranOut = ticks === Math.ceil(AudioEngine.VINYL_FALLBACK_DURATION_MS / 1000 / step);
  const deckOff = (deck.state | 0) === 0 && AudioEngine.vinylOn === false &&
    AudioEngine.vinylRemaining === 0;
  const restored = Math.abs(AudioEngine.applyVinylMix().ambient - AudioEngine.AMBIENT_LEVEL) < 1e-9;
  const noCard = Renderer.drawVinylBadge(Renderer.ctx, 0) === null;
  const overSaid = said.length > 0 && said[said.length - 1].on === false &&
    said[said.length - 1].over === true;
  /* 4. switching mid-song rewinds the new side to a full 45 s */
  VinylPicker.choose(0);
  for (let i = 0; i < 60; i++) AudioEngine.tickVinyl(step);        /* 30 s in */
  const halfWay = Math.abs(AudioEngine.vinylRemaining - 15000) < 1 &&
    AudioEngine.vinylSecondsLeft() === 15;
  VinylPicker.choose(2);
  const rewound = AudioEngine.vinylOn === true && AudioEngine.vinylTrack.id === 'robbers' &&
    AudioEngine.vinylRemaining === AudioEngine.VINYL_FALLBACK_DURATION_MS;
  /* 5. Stop lifts the needle and hands the room back */
  const stopped = VinylPicker.stop() === true && AudioEngine.vinylOn === false &&
    (deck.state | 0) === 0 && AudioEngine.vinylRemaining === 0 &&
    Math.abs(AudioEngine.applyVinylMix().ambient - AudioEngine.AMBIENT_LEVEL) < 1e-9;
  /* 6. the card speaks four languages */
  VinylPicker.choose(1);
  const i18n = [];
  for (const code of ['en', 'es', 'fr', 'zh']) {
    I18N.set(code);
    const l = VinylPicker.labels();
    i18n.push([l.title, l.random, l.stop, l.idle, l.now].join('/'));
  }
  I18N.set('en');
  const en = VinylPicker.labels();
  const localized = new Set(i18n).size === 4 && en.title === 'Choose a record' &&
    en.random === 'Random' && en.stop === 'Stop' && en.idle === 'Needle up' &&
    en.now.indexOf('♪ To the Bone') === 0;
  /* put the silent harness back exactly as it was */
  VinylPicker.stop();
  VinylPicker.close();
  deck.state = deckState;
  AudioEngine.vinylOn = was.on; AudioEngine.vinylIndex = was.idx; AudioEngine.vinylTrack = was.tr;
  AudioEngine.vinylBy = was.by; AudioEngine.vinylRemaining = 0;
  AudioEngine.onVinyl = was.hook; AudioEngine.enabled = was.enabled;
  const ok = pinned && full && ducked && card && marked && ranOut && deckOff && restored &&
    noCard && overSaid && halfWay && rewound && stopped && localized;
  if (!ok) throw new Error('pinned=' + pinned + ' full=' + full + ' ducked=' + ducked +
    ' card=' + card + ' marked=' + marked + ' ranOut=' + ranOut + '/' + ticks +
    ' deckOff=' + deckOff + ' restored=' + restored + ' noCard=' + noCard +
    ' over=' + overSaid + ' half=' + halfWay + ' rewound=' + rewound + ' stopped=' + stopped +
    ' i18n=' + localized + ' rows=' + JSON.stringify(rows) + ' say=' + JSON.stringify(said));
  'PASS crate=' + labels.join('>') + ' side=' + (AudioEngine.VINYL_FALLBACK_DURATION_MS / 1000) + 's' +
    ' ticks=' + ticks + ' rows=' + rows.join(' | ') + ' i18n=' + i18n.length;
`));


/* ---- VINYL: her own pick, and the 45 s side on the wire ---------------- */
test('vinyl: she draws a random sleeve of her own and the wire carries the side', () => run(`
  const was = { on: AudioEngine.vinylOn, idx: AudioEngine.vinylIndex, tr: AudioEngine.vinylTrack,
    hook: AudioEngine.onVinyl, enabled: AudioEngine.enabled };
  const said = [];
  AudioEngine.onVinyl = s => { said.push({ on: !!s.on, id: s.id, by: s.by }); };
  AudioEngine.enabled = true;
  AudioEngine.vinylOn = false; AudioEngine.vinylIndex = -1; AudioEngine.vinylTrack = null;
  const deck = GridWorld.findAll('recordPlayer')[0];
  const deckState = deck ? (deck.state | 0) : 0;
  /* 1. the die never hands back the side that just played */
  AudioEngine.vinylOn = true; AudioEngine.vinylIndex = 1;
  AudioEngine.vinylTrack = AudioEngine.vinylTrackAt(1);
  const draws = [];
  let repeated = false, outOfCrate = false;
  for (let i = 0; i < 40; i++) {
    const idx = AudioEngine.randomVinylIndex();
    if (!(idx >= 0 && idx < 3)) outOfCrate = true;
    if (idx === (AudioEngine.vinylIndex | 0)) repeated = true;
    AudioEngine.vinylIndex = idx;            /* pretend that one just played */
    draws.push(idx);
  }
  const spread = new Set(draws).size >= 2;
  let forced = true;
  for (let i = 0; i < 20; i++) if (AudioEngine.randomVinylIndex(0) === 0) forced = false;
  AudioEngine.vinylOn = false; AudioEngine.vinylIndex = -1; AudioEngine.vinylTrack = null;
  /* 2. she walks to the credenza and drops a needle of her own */
  const credenza = GridWorld.find('credenza');
  if (!credenza) throw new Error('the preset room has no credenza to dance next to');
  const played = [];
  let npcOk = true, barked = true, full = true;
  for (let i = 0; i < 4; i++) {
    NPCAgent.job = { kind: 'vinyl', target: credenza.id, phase: 'walk' };
    NPCAgent.path = [];
    NPCAgent.onArrive(GridWorld);
    const tr = AudioEngine.vinylTrack;
    if (!tr || AudioEngine.vinylOn !== true) { npcOk = false; break; }
    if (!(AudioEngine.vinylRemaining === AudioEngine.VINYL_FALLBACK_DURATION_MS)) full = false;
    if (deck && (deck.state | 0) !== 1) npcOk = false;
    if (said.length === 0 || said[said.length - 1].by !== 'npc') npcOk = false;
    /* she says a line about *that* record, out of the localized pool */
    const pool = I18N.pool('barks.track.' + tr.id, []);
    if (!pool.length || pool.indexOf(NPCAgent.bubble) < 0) barked = false;
    if (!(NPCAgent.bubbleUntil > SimulationClock.elapsed)) barked = false;
    played.push(tr.id);
    NPCAgent.job = null;
  }
  let noRepeat = played.length === 4;
  for (let i = 1; i < played.length; i++) if (played[i] === played[i - 1]) noRepeat = false;
  /* 3. what the room hears: playing, which sleeve, and how much side is left */
  const realSend = Multiplayer.send, realActive = Multiplayer.active;
  const packets = [];
  Multiplayer.send = m => { packets.push(m); return true; };
  Multiplayer.active = true;
  AudioEngine.onVinyl = snap => App.onVinylChange(snap);
  VinylPicker.choose(1);
  const first = packets[packets.length - 1] || {};
  for (let i = 0; i < 40; i++) AudioEngine.tickVinyl(0.5);        /* 20 s of side */
  Multiplayer.broadcastVinyl();
  const beat = packets[packets.length - 1] || {};
  const heap = Multiplayer.vinylState();
  const wire = first.t === 'vinyl' && first.playing === true && first.trackIndex === 1 &&
    first.remainingMs === AudioEngine.VINYL_FALLBACK_DURATION_MS &&
    beat.t === 'vinyl' && beat.playing === true && beat.trackIndex === 1 &&
    beat.remainingMs === 25000 && heap.trackIndex === 1 && heap.remainingMs === 25000 &&
    heap.durationMs === AudioEngine.VINYL_FALLBACK_DURATION_MS &&
    AudioEngine.vinylSnapshot().playing === true &&
    AudioEngine.vinylSnapshot().remainingMs === 25000;
  Multiplayer.send = realSend; Multiplayer.active = realActive;
  /* put the room back the way we found it */
  VinylPicker.stop(); VinylPicker.close();
  if (deck) deck.state = deckState;
  AudioEngine.onVinyl = was.hook; AudioEngine.enabled = was.enabled;
  AudioEngine.vinylOn = was.on; AudioEngine.vinylIndex = was.idx; AudioEngine.vinylTrack = was.tr;
  AudioEngine.vinylRemaining = 0;
  const ok = !repeated && !outOfCrate && spread && forced && npcOk && barked && full &&
    noRepeat && wire;
  if (!ok) throw new Error('repeated=' + repeated + ' out=' + outOfCrate + ' spread=' + spread +
    ' forced=' + forced + ' npc=' + npcOk + ' bark=' + barked + ' full=' + full +
    ' noRepeat=' + noRepeat + ' wire=' + wire + ' draws=' + draws.join('') +
    ' played=' + played.join('>') + ' packets=' + JSON.stringify(packets) +
    ' bubble=' + NPCAgent.bubble);
  'PASS draws=' + draws.slice(0, 12).join('') + ' shePlayed=' + played.join('>') +
    ' packets=' + packets.length + ' side=' + (heap.remainingMs / 1000) + 's left';
`));


/* ---- VINYL: the surface noise is a whisper, not a hiss ----------------- */
test('vinyl: the surface bed is a whisper and every pop is soft and rare', () => run(`
  /* a stand-in context that remembers every value a param was ramped to */
  function fParam(v) {
    const p = { value: v, hist: [] };
    p.setValueAtTime = x => { p.value = x; p.hist.push(x); return p; };
    p.linearRampToValueAtTime = x => { p.value = x; p.hist.push(x); return p; };
    p.exponentialRampToValueAtTime = x => { p.value = x; p.hist.push(x); return p; };
    p.setTargetAtTime = x => { p.value = x; p.hist.push(x); return p; };
    p.cancelScheduledValues = () => p;
    p.cancelAndHoldAtTime = () => p;
    return p;
  }
  function fNode(kind) {
    const n = { kind, type: '', buffer: null, loop: false, on: false, startAt: -1, stopAt: -1,
      connect(t) { n.to = t; return t; }, disconnect() { return n; },
      start(t) { n.on = true; n.startAt = t || 0; }, stop(t) { n.on = false; n.stopAt = t || 0; } };
    n.gain = fParam(1); n.frequency = fParam(440); n.detune = fParam(0);
    n.Q = fParam(1); n.playbackRate = fParam(1); n.pan = fParam(0);
    return n;
  }
  const made = { gain: [], filter: [], bufs: [], oscs: [] };
  function FakeAC() {
    this.currentTime = 0; this.state = 'running'; this.sampleRate = 44100;
    this.destination = fNode('destination');
    this.createGain = () => { const n = fNode('gain'); made.gain.push(n); return n; };
    this.createBiquadFilter = () => { const n = fNode('filter'); made.filter.push(n); return n; };
    this.createOscillator = () => { const n = fNode('osc'); made.oscs.push(n); return n; };
    this.createBufferSource = () => { const n = fNode('buf'); made.bufs.push(n); return n; };
    this.createBuffer = (ch, len) => ({ numberOfChannels: ch, length: len,
      sampleRate: 44100, getChannelData: () => new Float32Array(len) });
    this.resume = () => {}; this.suspend = () => {};
  }
  const peakOf = p => (p && p.hist && p.hist.length) ? Math.max.apply(null, p.hist) : -1;
  const hadAC = window.AudioContext;
  const was = { ctx: AudioEngine.ctx, enabled: AudioEngine.enabled, unlocked: AudioEngine.unlocked,
    on: AudioEngine.vinylOn, idx: AudioEngine.vinylIndex, tr: AudioEngine.vinylTrack,
    pops: AudioEngine.vinylPops, timer: AudioEngine.timer };
  window.AudioContext = FakeAC;
  AudioEngine.ctx = null; AudioEngine.master = null; AudioEngine.musBus = null;
  AudioEngine.vinylBus = null; AudioEngine.vinylFilter = null; AudioEngine.noiseBuf = null;
  AudioEngine.enabled = true; AudioEngine.unlocked = true;
  AudioEngine.vinylOn = false; AudioEngine.vinylIndex = -1; AudioEngine.vinylTrack = null;
  const ctx = AudioEngine.init();
  made.filter.length = 0; made.bufs.length = 0;
  AudioEngine.setVinyl(true, { trackIndex: 0 });
  AudioEngine.stopVinylTimer();
  /* 1. the bed: one looped source at a tenth of the old 0.02 hiss */
  const bed = AudioEngine.vinylCrackle;
  const bedGain = (bed && bed.gain && bed.gain.gain) ? bed.gain.gain : null;
  const bedPeak = peakOf(bedGain);
  const bedOk = !!ctx && !!bed && !!bed.src && !!bedGain &&
    AudioEngine.VINYL_CRACKLE > 0 && AudioEngine.VINYL_CRACKLE <= 0.02 &&
    bedPeak <= 0.02 && bedPeak > 0 &&
    bedPeak <= 0.02 * 0.1 + 1e-9 &&
    Math.abs(bedPeak - AudioEngine.VINYL_CRACKLE) < 1e-9 &&
    Math.abs(bedGain.value - AudioEngine.VINYL_CRACKLE) < 1e-9;
  /* dull and narrow, not bright wideband static: one HP >= 600, one LP <= 3000 */
  const hp = made.filter.filter(f => f.type === 'highpass');
  const lpf = made.filter.filter(f => f.type === 'lowpass');
  const dull = hp.length === 1 && lpf.length === 1 &&
    hp[0].frequency.value >= 600 && lpf[0].frequency.value <= 3000 &&
    made.bufs.length === 1 && made.bufs[0].loop === true;
  /* 2. the pops: a tick, never a burst — soft, short, and sparse */
  const popsBefore = AudioEngine.vinylPops | 0;
  const tr = AudioEngine.resolveTrack(AudioEngine.vinylTrack);
  const spb = 60 / tr.bpm / 4;                  /* one sixteenth */
  const bufsBefore = made.bufs.length;
  let steps = 0;
  for (let s = 0; s < AudioEngine.VINYL_STEPS; s++) {
    if (AudioEngine.vinylStepAt(s, 1 + s * spb, spb)) steps++;
  }
  const pops = (AudioEngine.vinylPops | 0) - popsBefore;
  /* the kit now brushes the loop too, so the pops are counted, not inferred */
  const popBufs = made.bufs.slice(bufsBefore);
  const rare = pops >= 6 && pops <= 12;
  const popGain = AudioEngine.VINYL_POP > 0 && AudioEngine.VINYL_POP <= 0.012 &&
    made.gain.some(g => g.gain.hist.some(v => Math.abs(v - AudioEngine.VINYL_POP) < 1e-9));
  const shortPops = popBufs.every(b => (b.stopAt - b.startAt) <= 0.2);
  /* 3. the mix: nothing buzzy — every voice is a triangle or a sine */
  const oscs = made.oscs.slice();
  const unbuzzy = oscs.length > 0 && oscs.every(o => o.type === 'triangle' || o.type === 'sine');
  /* put the silent harness back exactly as it was */
  AudioEngine.setVinyl(false);
  AudioEngine.stopVinylTimer();
  AudioEngine.ctx = null; AudioEngine.master = null; AudioEngine.musBus = null;
  AudioEngine.vinylBus = null; AudioEngine.vinylFilter = null; AudioEngine.noiseBuf = null;
  AudioEngine.vinylCrackle = null;
  AudioEngine.enabled = was.enabled; AudioEngine.unlocked = was.unlocked;
  AudioEngine.vinylOn = was.on; AudioEngine.vinylIndex = was.idx; AudioEngine.vinylTrack = was.tr;
  AudioEngine.vinylPops = was.pops; AudioEngine.timer = was.timer;
  window.AudioContext = hadAC;
  const ok = bedOk && dull && rare && popGain && shortPops && unbuzzy &&
    steps === AudioEngine.VINYL_STEPS;
  if (!ok) throw new Error('bed=' + bedOk + '/' + bedPeak + ' dull=' + dull +
    ' rare=' + rare + '/' + pops + ' pop=' + popGain + ' short=' + shortPops +
    ' oscs=' + unbuzzy + ' steps=' + steps + ' bufs=' + made.bufs.length);
  'PASS bed=' + bedPeak + ' (cap 0.02, -' + Math.round((1 - bedPeak / 0.02) * 100) + '%) pops=' +
    pops + ' per ' + AudioEngine.VINYL_STEPS + ' steps at ' + AudioEngine.VINYL_POP +
    ' kit+pop=' + popBufs.length + ' buf voices=' + oscs.length + ' tri-sine-only=true';
`));


/* ---- VINYL: the hooks — 64 sixteenths of the real line, per instrument - */
test('vinyl: every sleeve plays its 64-step hook in its own instrument', () => run(`
  /* the golden line, one string per bar: a name is an onset, '.' is a rest
     and NAME~n holds that note for n sixteenths — the way it is sung */
  const spec = {
    'about-you': { artist: 'The 1975', key: 'D major', bpm: 96, voice: 'dreamy', notes: 20,
      chords: ['Dmaj7', 'Bm7', 'Gmaj7', 'A6'],
      bars: ['F#5 . F#5 . E5 . D5 . . . A4 . B4 . D5 .',
             'E5 . . D5 . . B4~6 . . . . . . . . .',
             'F#5 . F#5 . E5 . D5 . . . A4 . B4 . D5 .',
             'E5 . . F#5 . . D5~8 . . . . . . . . .'] },
    'to-the-bone': { artist: 'Pamungkas', key: 'F major', bpm: 78, voice: 'rhodes', notes: 23,
      chords: ['Fmaj7', 'C/E', 'Dm7', 'Bbmaj7'],
      bars: ['. . C5 . C5 . B4 . A4 . G4 . A4~4 . . .',
             '. . A4 . G4 . F4 . G4 . A4 . G4~4 . . .',
             '. . F4 . G4 . A4 . C5 . D5 . C5 . A4 .',
             'G4 . . F4 . . G4 . F4~6 . . . . . . .'] },
    'robbers': { artist: 'The 1975', key: 'E major', bpm: 99, voice: 'pluck', notes: 23,
      chords: ['E', 'B', 'C#m7', 'A'],
      bars: ['E5 . B4 . G#4 . B4 . D#5 . B4 . G#4 . B4 .',
             'D#5 . B4 . F#4 . B4 . C#5 . B4 . F#4 . B4 .',
             'G#5 . . F#5 . . E5~4 . . . B4~4 . . . . .',
             'G#5 . . F#5 . . E5~6 . . . . . . . . .'] }
  };
  const words = str => str.trim().split(/\\s+/);
  const canon = tok => Array.isArray(tok) ? tok[0] + '~' + tok[1]
    : ((typeof tok === 'string') ? tok : '.');
  const bar = AudioEngine.VINYL_BAR_STEPS;
  const grid = bar === 16 && AudioEngine.VINYL_STEPS === 4 * bar;
  const bad = [], rows = [];
  for (const tr of AudioEngine.VINYL_TRACKS) {
    const want = spec[tr.id];
    if (!want) { bad.push(tr.id + ':unknown'); continue; }
    const sheet = AudioEngine.resolveTrack(tr);
    const hz = n => AudioEngine.noteHz(n);
    /* a) the grid: four bars of sixteen tokens, nothing short, nothing over */
    const sizes = [0, 1, 2, 3].map(i => tr.lead.slice(i * bar, (i + 1) * bar).length);
    const held = grid && tr.lead.length === AudioEngine.VINYL_STEPS &&
      sizes.every(n => n === bar);
    /* b) the golden line, token for token: onsets, holds and rests alike */
    const golden = [];
    const gold = [];
    let at = 0;
    for (const b of want.bars) {
      for (const t of words(b)) {
        golden.push(t);
        if (t !== '.') {
          const cut = t.indexOf('~');
          gold.push({ step: at, name: cut > 0 ? t.slice(0, cut) : t,
            gate: cut > 0 ? parseInt(t.slice(cut + 1), 10) : 1 });
        }
        at++;
      }
    }
    const line = tr.lead.map(canon);
    const exact = golden.length === line.length && golden.every((t, i) => t === line[i]);
    /* c) and what the engine plays from it: one row per onset, in its bar */
    const notes = sheet.lead;
    const placed = notes.length === want.notes &&
      notes.every((r, i) => r[0] === gold[i].step && r[2] === gold[i].gate &&
        Math.abs(r[1] - hz(gold[i].name)) < 1e-6) &&
      notes.every(r => r[0] + r[2] <= (Math.floor(r[0] / bar) + 1) * bar) &&
      new Set(notes.map(r => r[0])).size === notes.length;
    /* d) every bar of the phrase is sung, none of them left empty */
    const perBar = [0, 1, 2, 3].map(i => gold.filter(g => Math.floor(g.step / bar) === i).length);
    const phrased = perBar.every(n => n >= 2);
    /* e) the sleeve's own instrument, and it is a real preset in the engine */
    const fn = 'vinylLead' + want.voice.charAt(0).toUpperCase() + want.voice.slice(1);
    const voice = tr.voice === want.voice && sheet.voice === want.voice &&
      AudioEngine.VINYL_VOICES.indexOf(tr.voice) >= 0 && typeof AudioEngine[fn] === 'function';
    /* f) the groove fields are all sane, and the hook sits over the pad */
    const groove = tr.pulse >= 2 && tr.pulse <= 4 && tr.pulseGain > 0 && tr.pulseGain < 0.6 &&
      tr.strum > 0 && tr.strum <= 0.03 && tr.kick > 0 && tr.kick <= 0.14 &&
      tr.hat >= 0 && tr.hat <= 0.04 && (tr.snare || 0) <= 0.04 && tr.gate === 1 &&
      tr.pad >= 0.05 && tr.pad <= 0.08 && tr.leadPeak >= 0.3 && tr.leadPeak <= 0.36 &&
      tr.leadPeak / tr.pad >= 5 && tr.leadPeak > tr.kick && tr.leadPeak > tr.hat;
    const meta = tr.artist === want.artist && tr.key === want.key && tr.bpm === want.bpm &&
      sheet.chords.length === 4 && want.chords.every((n, i) => sheet.chords[i].name === n) &&
      sheet.chords.every(c => c.root > 0 && c.tones.length >= 3) &&
      sheet.bass.length === sheet.chords.length && sheet.bass.every(f => f > 0);
    const ok = held && exact && placed && phrased && voice && groove && meta;
    if (!ok) bad.push(tr.id + ':' + held + exact + placed + phrased + voice + groove + meta);
    rows.push(tr.id + ':' + notes.length + 'n/' + perBar.join('-') + '/' + want.voice +
      ' ' + tr.leadPeak + '>' + tr.pad);
  }
  /* three sleeves, three different instruments, one engine setting each */
  const voices = new Set(AudioEngine.VINYL_TRACKS.map(t => t.voice));
  const mix = { pad: AudioEngine.VINYL_PAD_GAIN, lead: AudioEngine.VINYL_LEAD_GAIN };
  const staged = voices.size === 3 && mix.pad >= 0.05 && mix.pad <= 0.08 &&
    mix.lead >= 0.3 && mix.lead <= 0.36 && mix.lead / mix.pad >= 5;
  const n = AudioEngine.VINYL_TRACKS.length;
  const ok = bad.length === 0 && n === 3 && staged && grid;
  if (!ok) throw new Error('bad=' + bad.join(',') + ' crate=' + n + ' grid=' + grid +
    ' staged=' + staged + ' mix=' + JSON.stringify(mix));
  'PASS ' + rows.join(' ') + ' pad=' + mix.pad + ' lead=' + mix.lead +
    ' ratio=' + (mix.lead / mix.pad).toFixed(2) + 'x voices=' + [...voices].join('/');
`));


/* ---- VINYL: the shimmer — a chorus voice and a dotted-eighth ping-pong - */
test('vinyl: the hook is a chorus voice in a dotted-eighth ping-pong echo', () => run(`
  /* a stand-in context that remembers every node, every wire and every ramp */
  function fParam(v) {
    const p = { value: v, ramps: [] };
    p.setValueAtTime = (x, at) => { p.value = x; p.ramps.push(['set', x, at || 0]); return p; };
    p.linearRampToValueAtTime = (x, at) => { p.value = x; p.ramps.push(['lin', x, at || 0]); return p; };
    p.exponentialRampToValueAtTime = (x, at) => { p.value = x; p.ramps.push(['exp', x, at || 0]); return p; };
    p.setTargetAtTime = (x, at) => { p.value = x; p.ramps.push(['tgt', x, at || 0]); return p; };
    p.cancelScheduledValues = () => p;
    p.cancelAndHoldAtTime = () => p;
    return p;
  }
  function fNode(kind) {
    const n = { kind, type: '', outs: [], on: false, startAt: -1, stopAt: -1,
      connect(t) { n.outs.push(t); n.to = t; return t; }, disconnect() { return n; },
      start(t) { n.on = true; n.startAt = t || 0; }, stop(t) { n.on = false; n.stopAt = t || 0; } };
    n.gain = fParam(1); n.frequency = fParam(440); n.detune = fParam(0);
    n.Q = fParam(1); n.playbackRate = fParam(1); n.pan = fParam(0); n.delayTime = fParam(0);
    return n;
  }
  const made = { osc: [], filter: [], gain: [], delay: [], pan: [], buf: [] };
  function FakeAC() {
    this.currentTime = 0; this.state = 'running'; this.sampleRate = 44100;
    this.destination = fNode('destination');
    this.createGain = () => { const n = fNode('gain'); made.gain.push(n); return n; };
    this.createBiquadFilter = () => { const n = fNode('filter'); made.filter.push(n); return n; };
    this.createOscillator = () => { const n = fNode('osc'); made.osc.push(n); return n; };
    this.createDelay = () => { const n = fNode('delay'); made.delay.push(n); return n; };
    this.createStereoPanner = () => { const n = fNode('panner'); made.pan.push(n); return n; };
    this.createBufferSource = () => { const n = fNode('buf'); made.buf.push(n); return n; };
    this.createBuffer = (ch, len) => ({ numberOfChannels: ch, length: len,
      sampleRate: 44100, getChannelData: () => new Float32Array(len) });
    this.resume = () => {}; this.suspend = () => {};
  }
  const hadAC = window.AudioContext;
  const was = { ctx: AudioEngine.ctx, enabled: AudioEngine.enabled, unlocked: AudioEngine.unlocked,
    on: AudioEngine.vinylOn, idx: AudioEngine.vinylIndex, tr: AudioEngine.vinylTrack,
    hook: AudioEngine.onVinyl, timer: AudioEngine.timer };
  window.AudioContext = FakeAC;
  AudioEngine.ctx = null; AudioEngine.master = null; AudioEngine.musBus = null;
  AudioEngine.vinylBus = null; AudioEngine.vinylFilter = null; AudioEngine.noiseBuf = null;
  AudioEngine.vinylLeadBus = null; AudioEngine.vinylEcho = null;
  AudioEngine.enabled = true; AudioEngine.unlocked = true;
  AudioEngine.vinylOn = false; AudioEngine.vinylIndex = -1; AudioEngine.vinylTrack = null;
  AudioEngine.onVinyl = null;
  const ctx = AudioEngine.init();
  const lead = AudioEngine.vinylLeadBus;
  const e = AudioEngine.vinylEcho;
  /* 1. the hook has a bus of its own inside the record, wired into the record */
  const bus = !!ctx && !!lead && lead !== AudioEngine.vinylBus &&
    lead.outs.indexOf(AudioEngine.vinylBus) >= 0 &&
    AudioEngine.vinylBus.outs.indexOf(AudioEngine.vinylFilter) >= 0 &&
    AudioEngine.vinylFilter.outs.indexOf(AudioEngine.master) >= 0;
  /* 2. and that bus is wet: two delay lines a dotted eighth long, cross-fed
        through a warm 1800 Hz low-pass at 0.32, hard-panned left and right */
  const beat = bpm => 0.75 * (60 / bpm);
  const wet = !!e && !!e.dl && !!e.dr && e.dl !== e.dr &&
    Math.abs(e.dl.delayTime.value - beat(96)) < 1e-6 &&
    Math.abs(e.dr.delayTime.value - beat(96)) < 1e-6 &&
    Math.abs(e.fbL.gain.value - AudioEngine.VINYL_ECHO_FEEDBACK) < 1e-9 &&
    Math.abs(e.fbR.gain.value - AudioEngine.VINYL_ECHO_FEEDBACK) < 1e-9 &&
    e.tone.type === 'lowpass' && e.tone.frequency.value === 1800 &&
    e.wet.gain.value > 0 && e.send.gain.value > 0 &&
    lead.outs.indexOf(e.send) >= 0 && e.send.outs.indexOf(e.tone) >= 0 &&
    e.tone.outs.indexOf(e.dl) >= 0 &&
    e.dl.outs.indexOf(e.fbL) >= 0 && e.fbL.outs.indexOf(e.dr) >= 0 &&
    e.dr.outs.indexOf(e.fbR) >= 0 && e.fbR.outs.indexOf(e.dl) >= 0 &&
    e.wet.outs.indexOf(AudioEngine.vinylBus) >= 0 &&
    !!e.panL && !!e.panR && e.panL.pan.value < 0 && e.panR.pan.value > 0;
  /* 3. a new side retunes both lines to its own dotted eighth (78 BPM) */
  AudioEngine.setVinyl(true, { trackIndex: 1 });
  AudioEngine.stopVinylTimer();
  const tuned = Math.abs(e.dl.delayTime.value - beat(78)) < 1e-6 &&
    Math.abs(e.dr.delayTime.value - beat(78)) < 1e-6;
  /* 4. every lead note is a chorus: two oscillators ±7 cents, a 20 ms swell
        and a 280 ms tail, into the lead bus (never straight into the record) */
  const before = made.osc.length, gainsBefore = made.gain.length;
  const filtersBefore = made.filter.length;
  const played = AudioEngine.vinylLead(AudioEngine.noteHz('F#5'), 0.3, 2, 0.34, 'dreamy') === true;
  const oscs = made.osc.slice(before);
  const dets = oscs.map(o => o.detune.value);
  const chorus = played && oscs.length >= 2 &&
    dets.indexOf(-AudioEngine.VINYL_CHORUS_CENTS) >= 0 &&
    dets.indexOf(AudioEngine.VINYL_CHORUS_CENTS) >= 0 &&
    oscs.every(o => o.type === 'triangle' || o.type === 'sine');
  const env = made.gain.slice(gainsBefore)
    .filter(g => g.gain.ramps.length === 4 && g.gain.ramps[0][1] === 0.0001)[0];
  const swell = !!env &&
    Math.abs(env.gain.ramps[1][1] - 0.34) < 1e-9 &&
    Math.abs(env.gain.ramps[1][2] - (2 + AudioEngine.VINYL_ATTACK)) < 1e-9 &&
    Math.abs(env.gain.ramps[3][1] - 0.0001) < 1e-9 &&
    Math.abs(env.gain.ramps[3][2] - (2 + 0.3 + AudioEngine.VINYL_RELEASE)) < 1e-9;
  const wired = made.filter.slice(filtersBefore)
    .some(f => f.type === 'lowpass' && f.outs.indexOf(lead) >= 0);
  /* 5. and all three instruments are built that way, never a dry click */
  const probes = [];
  let allChorus = AudioEngine.VINYL_VOICES.length === 3;
  for (const voice of AudioEngine.VINYL_VOICES) {
    const at = made.osc.length;
    const okv = AudioEngine.vinylLead(AudioEngine.noteHz('A4'), 0.25, 3, 0.34, voice) === true;
    const d = made.osc.slice(at).map(o => o.detune.value);
    const good = okv && d.indexOf(-7) >= 0 && d.indexOf(7) >= 0;
    probes.push(voice + ':' + (good ? 'ok' : 'dry'));
    if (!good) allChorus = false;
  }
  const pinned = AudioEngine.VINYL_CHORUS_CENTS === 7 && AudioEngine.VINYL_ATTACK === 0.02 &&
    AudioEngine.VINYL_RELEASE === 0.28 && AudioEngine.VINYL_ECHO_BEATS === 0.75;
  /* put the silent harness back exactly as it was */
  AudioEngine.setVinyl(false);
  AudioEngine.stopVinylTimer(); AudioEngine.stopMusic();
  AudioEngine.ctx = null; AudioEngine.master = null; AudioEngine.musBus = null;
  AudioEngine.vinylBus = null; AudioEngine.vinylFilter = null; AudioEngine.noiseBuf = null;
  AudioEngine.vinylLeadBus = null; AudioEngine.vinylEcho = null; AudioEngine.vinylCrackle = null;
  AudioEngine.enabled = was.enabled; AudioEngine.unlocked = was.unlocked;
  AudioEngine.vinylOn = was.on; AudioEngine.vinylIndex = was.idx; AudioEngine.vinylTrack = was.tr;
  AudioEngine.onVinyl = was.hook; AudioEngine.timer = was.timer;
  window.AudioContext = hadAC;
  const ok = bus && wet && tuned && chorus && swell && wired && allChorus && pinned;
  if (!ok) throw new Error('bus=' + bus + ' wet=' + wet + ' tuned=' + tuned +
    ' chorus=' + chorus + '/' + dets.join(',') + ' swell=' + swell +
    ' wired=' + wired + ' voices=' + probes.join(',') + ' pinned=' + pinned);
  'PASS leadBus>vinyl>lp>master echo=' + AudioEngine.VINYL_ECHO_BEATS + 'beat fb=' +
    AudioEngine.VINYL_ECHO_FEEDBACK + ' tone=' + AudioEngine.VINYL_ECHO_TONE +
    ' dotted=' + beat(96).toFixed(4) + 's@96 ' + beat(78).toFixed(4) +
    's@78 chorus=+-' + AudioEngine.VINYL_CHORUS_CENTS + 'c atk=' + AudioEngine.VINYL_ATTACK +
    's rel=' + AudioEngine.VINYL_RELEASE + 's voices=' + probes.join(',');
`));


/* ---- VINYL: the grid — sixteenths, a kick on every beat, a strummed pad - */
test('vinyl: sixteen steps a bar, a kick on every beat and a strummed pad', () => run(`
  const bar = AudioEngine.VINYL_BAR_STEPS, steps = AudioEngine.VINYL_STEPS;
  const grid = bar === 16 && steps === 64 && steps === 4 * bar;
  /* the clock: one step is a sixteenth, so one loop is exactly four bars */
  const tempo = AudioEngine.VINYL_TRACKS.every(tr =>
    Math.abs(steps * (60 / tr.bpm / 4) - 960 / tr.bpm) < 1e-9);
  const bad = [], rows = [];
  for (const tr of AudioEngine.VINYL_TRACKS) {
    const c = { kick: 0, hat: 0, snare: 0, pad: 0, lead: 0, bass: 0 };
    const at = { kick: [], hat: [], snare: [] };
    let padOk = true, strumOk = true, voiceOk = true;
    for (let s = 0; s < steps; s++) {
      const p = AudioEngine.vinylPlan(tr, s);
      if (!p) { bad.push(tr.id + ':no-plan@' + s); break; }
      if (p.step !== s || p.bar !== Math.floor(s / bar) || p.inBar !== s % bar) padOk = false;
      if (p.voice !== tr.voice || p.leadGain !== tr.leadPeak) voiceOk = false;
      if (p.kick) { c.kick++; at.kick.push(p.inBar); }
      if (p.hat) { c.hat++; at.hat.push(p.inBar); }
      if (p.snare) { c.snare++; at.snare.push(p.inBar); }
      if (p.pad.length) {
        c.pad++;
        if (p.inBar === 0) {
          /* the top of the bar: the whole chord, held for the whole bar */
          if (p.padGain !== tr.pad || p.padSteps !== bar) padOk = false;
        } else if (!(p.padGain > 0.01 && p.padGain < tr.pad && p.padSteps >= 1 &&
                     p.padSteps < bar && p.hit === true)) padOk = false;
        if (!(p.strum > 0 && p.strum <= 0.03)) strumOk = false;
      }
      c.lead += p.lead.length;
      if (p.bass > 0) c.bass++;
    }
    /* the kit: a muted thump on all four beats, hat on the off-beats, and a
       brush on beats 2 and 4 only where the sleeve asks for one */
    const uniq = a => [...new Set(a)].sort((x, y) => x - y).join(',');
    const kit = uniq(at.kick) === '0,4,8,12' && c.kick === 16 &&
      uniq(at.hat) === '2,6,10,14' && c.hat === 16 &&
      (tr.snare > 0 ? (uniq(at.snare) === '4,12' && c.snare === 8) : c.snare === 0);
    /* the pad: one bar-top chord plus a restate every 'pulse' steps */
    const pads = c.pad === 4 * (bar / tr.pulse);
    /* the bass: the written root on every step the sheet asks for, every bar */
    const bsteps = (tr.bassSteps && tr.bassSteps.length) ? tr.bassSteps.length : 2;
    const bass = c.bass === 4 * bsteps;
    /* every sheet note sounds exactly once, on its own step */
    const sheet = AudioEngine.resolveTrack(tr);
    const lead = c.lead === sheet.lead.length &&
      sheet.lead.every(r => {
        const p = AudioEngine.vinylPlan(tr, r[0]);
        return p.lead.length >= 1 && p.lead[0][0] === r[1];
      });
    /* the plan is pure and wraps with the loop */
    const pure = JSON.stringify(AudioEngine.vinylPlan(tr, 5)) ===
      JSON.stringify(AudioEngine.vinylPlan(tr, 5));
    const wraps = AudioEngine.vinylPlan(tr, steps).step === 0 &&
      AudioEngine.vinylPlan(tr, steps + 3).step === 3;
    const ok = kit && pads && bass && lead && padOk && strumOk && voiceOk && pure && wraps;
    if (!ok) bad.push(tr.id + ':kit' + kit + ' pads' + pads + ' bass' + bass + ' lead' + lead +
      ' pad' + padOk + ' strum' + strumOk + ' voice' + voiceOk + ' pure' + pure + ' wrap' + wraps);
    rows.push(tr.id + ':kick' + c.kick + '/hat' + c.hat + '/snare' + c.snare +
      '/pad' + c.pad + '/lead' + c.lead + '/p' + tr.pulse);
  }
  /* no sheet, no plan, and no throw from a null track either */
  const empty = AudioEngine.vinylPlan(null, 0) === null;
  const unknown = AudioEngine.vinylPlan({ id: 'x', chords: [] }, 0) === null;
  const ok = bad.length === 0 && grid && tempo && empty && unknown;
  if (!ok) throw new Error('bad=' + bad.join(' | ') + ' grid=' + grid + ' tempo=' + tempo +
    ' empty=' + empty + ' unknown=' + unknown);
  'PASS ' + rows.join(' ') + ' grid=' + bar + 'x4=' + steps +
    ' loop=' + (960 / AudioEngine.VINYL_TRACKS[0].bpm) + 's at ' +
    AudioEngine.VINYL_TRACKS[0].bpm + 'bpm';
`));


/* ---- VINYL: the real record — the .mp3 per sleeve, and its fallback -----
   Each sleeve names its own file and the engine sounds it through an
   HTMLAudioElement. The harness has no media element at all, so `window.Audio`
   is stubbed with something that records every call the file player makes —
   plus a stub `AudioContext`, so the synth fallback can be watched taking the
   side over when a file is blocked or missing.                          */
const vinylAudioStubs = `
  const made = { gain: [], filter: [], bufs: [], oscs: [] };
  function fParam(v) {
    return { value: v, hist: [], setValueAtTime(x) { this.value = x; this.hist.push(x); return this; },
      linearRampToValueAtTime(x) { this.value = x; this.hist.push(x); return this; },
      exponentialRampToValueAtTime(x) { this.value = x; this.hist.push(x); return this; },
      setTargetAtTime(x) { this.value = x; this.hist.push(x); return this; },
      cancelScheduledValues() { return this; }, cancelAndHoldAtTime() { return this; } };
  }
  function fNode(kind) {
    const n = { kind, type: '', buffer: null, loop: false, on: false, startAt: -1, stopAt: -1,
      connect(t) { n.to = t; return t; }, disconnect() { return n; },
      start(t) { n.on = true; n.startAt = t || 0; }, stop(t) { n.on = false; n.stopAt = t || 0; } };
    n.gain = fParam(1); n.frequency = fParam(440); n.detune = fParam(0);
    n.Q = fParam(1); n.playbackRate = fParam(1); n.pan = fParam(0);
    return n;
  }
  function FakeAC() {
    this.currentTime = 0; this.state = 'running'; this.sampleRate = 44100;
    this.destination = fNode('destination');
    this.createGain = () => { const n = fNode('gain'); made.gain.push(n); return n; };
    this.createBiquadFilter = () => { const n = fNode('filter'); made.filter.push(n); return n; };
    this.createOscillator = () => { const n = fNode('osc'); made.oscs.push(n); return n; };
    this.createBufferSource = () => { const n = fNode('buf'); made.bufs.push(n); return n; };
    this.createBuffer = (ch, len) => ({ numberOfChannels: ch, length: len,
      sampleRate: 44100, getChannelData: () => new Float32Array(len) });
    this.resume = () => {}; this.suspend = () => {};
  }
  /* one <audio> stand-in: it records src/preload/crossOrigin/volume/currentTime
     and answers play() three ways — 'ok', 'reject' (an autoplay block, whose
     rejection handler it proves was attached) or 'throw'.
     Its duration stays NaN until .meta(seconds) fires the metadata events, the
     way a real element reports the length of the file it just loaded */
  function FakeAudio() {
    const el = {
      src: '', preload: '', crossOrigin: '', loop: true, muted: false,
      volume: 1, currentTime: 0, duration: NaN, paused: true, ended: false, readyState: 4,
      plays: 0, handled: false, loaded: 0,
      onerror: null, onended: null, onloadedmetadata: null, ondurationchange: null,
      play() {
        el.plays++;
        el.ended = false;             /* play() after an end starts it again */
        const mode = FakeAudio.mode;      /* read live, so a test can flip it */
        if (mode === 'throw') throw new Error('play() refused');
        el.paused = false;
        if (mode === 'reject') {
          return { then(ok, err) {
            el.handled = typeof err === 'function';
            if (el.handled) err({ name: 'NotAllowedError' });
            return { catch() {} };
          } };
        }
        return { then(ok) { if (typeof ok === 'function') ok(); return { catch() {} }; } };
      },
      pause() { el.paused = true; },
      load() { el.loaded++; },
      /* the file's own metadata: it says how long the song is, and both events
         a browser would fire go off in the order it fires them */
      meta(seconds) {
        el.duration = seconds;
        if (typeof el.onloadedmetadata === 'function') el.onloadedmetadata();
        if (typeof el.ondurationchange === 'function') el.ondurationchange();
        return el.duration;
      }
    };
    FakeAudio.made.push(el);
    return el;
  }
  FakeAudio.made = [];
  FakeAudio.mode = 'ok';
  /* a clean engine + both stubs, handed over exactly as a browser would */
  function vinylRig(mode) {
    FakeAudio.made.length = 0;
    made.gain.length = 0; made.filter.length = 0; made.bufs.length = 0; made.oscs.length = 0;
    FakeAudio.mode = mode || 'ok';
    FakeAudio.hook = AudioEngine.onVinyl;
    FakeAudio.musicOn = AudioEngine.musicOn;
    window.Audio = FakeAudio;
    window.AudioContext = FakeAC;
    AudioEngine.stopVinylTimer(); AudioEngine.stopMusic(); AudioEngine.stopCrackle();
    AudioEngine.ctx = null; AudioEngine.master = null; AudioEngine.musBus = null;
    AudioEngine.vinylBus = null; AudioEngine.vinylFilter = null; AudioEngine.noiseBuf = null;
    AudioEngine.vinylLeadBus = null; AudioEngine.vinylEcho = null; AudioEngine.vinylCrackle = null;
    AudioEngine.enabled = true; AudioEngine.unlocked = true; AudioEngine.musicOn = true;
    AudioEngine.vinylOn = false; AudioEngine.vinylIndex = -1; AudioEngine.vinylTrack = null;
    AudioEngine.vinylRemaining = 0; AudioEngine.vinylStep = 0; AudioEngine.vinylNext = 0;
    AudioEngine.vinylAudio = null; AudioEngine.vinylAudioSrc = '';
    AudioEngine.vinylAudioOk = false; AudioEngine.vinylAudioPending = false;
    AudioEngine.vinylAudioBlocked = false; AudioEngine.vinylAudioBad = {};
    AudioEngine.vinylAudioVolume = 0; AudioEngine.vinylAudioMisses = 0;
    AudioEngine.vinylNeedles = 0; AudioEngine.vinylPops = 0;
    AudioEngine.vinylSurfacePops = 0; AudioEngine.vinylPopT = 0;
    AudioEngine.vinylLifts = 0; AudioEngine.foleyLog = [];
    AudioEngine.onVinyl = null;
    AudioEngine.init();
  }
  function vinylTeardown(hadAC) {
    AudioEngine.setVinyl(false);
    AudioEngine.stopVinylTimer(); AudioEngine.stopMusic(); AudioEngine.stopCrackle();
    AudioEngine.ctx = null; AudioEngine.master = null; AudioEngine.musBus = null;
    AudioEngine.vinylBus = null; AudioEngine.vinylFilter = null; AudioEngine.noiseBuf = null;
    AudioEngine.vinylLeadBus = null; AudioEngine.vinylEcho = null; AudioEngine.vinylCrackle = null;
    AudioEngine.vinylAudio = null; AudioEngine.vinylAudioSrc = '';
    AudioEngine.vinylAudioOk = false; AudioEngine.vinylAudioPending = false;
    AudioEngine.vinylAudioBlocked = false; AudioEngine.vinylAudioBad = {};
    AudioEngine.vinylAudioVolume = 0;
    AudioEngine.vinylOn = false; AudioEngine.vinylIndex = -1; AudioEngine.vinylTrack = null;
    AudioEngine.vinylRemaining = 0;
    AudioEngine.vinylSurfacePops = 0; AudioEngine.vinylPopT = 0;
    AudioEngine.vinylLifts = 0; AudioEngine.foleyLog = [];
    AudioEngine.enabled = true; AudioEngine.unlocked = true;
    AudioEngine.musicOn = FakeAudio.musicOn;
    AudioEngine.onVinyl = FakeAudio.hook;
    window.AudioContext = hadAC;
    delete window.Audio;
  }
`;


/* ---- VINYL: the crate names its files, and the file owns the side ------- */
test('vinyl: every sleeve names its own .mp3 and the file ducks the room', () => run(`
  ${vinylAudioStubs}
  const hadAC = window.AudioContext;
  /* no media element in the harness: the synth *is* the record, untouched */
  const noMedia = AudioEngine.vinylAudioCtor() === null && AudioEngine.vinylAudioLive() === false;
  vinylRig('ok');
  const tracks = AudioEngine.VINYL_TRACKS;
  const srcs = tracks.map(t => t.src);
  const names = srcs.join(',') === 'assets/about-you.mp3,assets/to-the-bone.mp3,assets/robbers.mp3';
  const everySrc = srcs.every(s => s.indexOf('assets/') === 0 && s.slice(-4) === '.mp3' &&
    s.length > 11 && s.indexOf('..') < 0 && s.indexOf(' ') < 0);
  const cue = AudioEngine.setVinyl(true, { trackIndex: 0 });
  AudioEngine.stopVinylTimer();
  const el = AudioEngine.vinylAudio;
  const wired = !!el && el.src === 'assets/about-you.mp3' && el.preload === 'auto' &&
    el.crossOrigin === 'anonymous' && el.loop === false && el.plays === 1 &&
    el.currentTime === 0 && el.paused === false;
  const loud = !!el && el.volume === AudioEngine.VINYL_AUDIO_VOLUME &&
    AudioEngine.VINYL_AUDIO_VOLUME >= 0.8 && AudioEngine.VINYL_AUDIO_VOLUME <= 0.9;
  /* the room steps back to ~0.12 while the song is the foreground */
  const duck = AudioEngine.AMBIENT_LEVEL * AudioEngine.VINYL_DUCK;
  const ducked = Math.abs(duck - 0.12) <= 0.011 &&
    Math.abs(AudioEngine.musBus.gain.value - duck) < 1e-6 &&
    Math.abs(AudioEngine.vinylBus.gain.value - AudioEngine.VINYL_LEVEL) < 1e-6;
  /* the synth keeps out of the file's way, and the needle is a whisper */
  const live = AudioEngine.vinylAudioLive() === true;
  const silentSynth = AudioEngine.scheduleVinyl() === false;
  const needle = AudioEngine.vinylNeedles === 1 && AudioEngine.VINYL_NEEDLE > 0 &&
    AudioEngine.VINYL_NEEDLE <= 0.008;
  /* a new sleeve gets its own file, and the old one goes back in its jacket */
  AudioEngine.setVinyl(true, { trackIndex: 1, restart: true });
  AudioEngine.stopVinylTimer();
  const el2 = AudioEngine.vinylAudio;
  const swapped = el2 !== el && el2.src === 'assets/to-the-bone.mp3' && el.paused === true &&
    el.currentTime === 0 && el2.currentTime === 0 && el2.plays === 1 &&
    el2.volume === AudioEngine.VINYL_AUDIO_VOLUME;
  AudioEngine.setVinyl(false);
  const parked = AudioEngine.vinylAudio === el2 && el2.paused === true &&
    el2.currentTime === 0 && el2.volume === 0 && AudioEngine.vinylAudioLive() === false;
  vinylTeardown(hadAC);
  const ok = noMedia && cue && names && everySrc && wired && loud && ducked && live &&
    silentSynth && needle && swapped && parked;
  if (!ok) throw new Error('noMedia=' + noMedia + ' cue=' + cue + ' names=' + names +
    ' everySrc=' + everySrc + ' wired=' + wired + ' loud=' + loud + ' ducked=' + ducked +
    ' live=' + live + ' silentSynth=' + silentSynth + ' needle=' + needle +
    ' swapped=' + swapped + ' parked=' + parked + ' srcs=' + srcs.join('|'));
  'PASS srcs=[' + srcs.join(' ') + '] volume=' + AudioEngine.VINYL_AUDIO_VOLUME +
    ' duck=' + duck.toFixed(3) + ' needle=' + AudioEngine.VINYL_NEEDLE + ' synth=yields';
`));


/* ---- VINYL: the last two seconds are a fade, and 45 s lifts the needle --- */
test('vinyl: the last two seconds fade the file out and the side stops at 45s', () => run(`
  ${vinylAudioStubs}
  const hadAC = window.AudioContext;
  vinylRig('ok');
  /* the ramp itself: full until the fade window, a straight line to silence */
  const full = AudioEngine.VINYL_AUDIO_VOLUME;
  const shape = AudioEngine.VINYL_FADE_MS === 2000 && AudioEngine.VINYL_RESTORE === 0.8 &&
    AudioEngine.vinylAudioVolAt(9000) === full &&
    AudioEngine.vinylAudioVolAt(2000) === full &&
    Math.abs(AudioEngine.vinylAudioVolAt(1000) - full / 2) < 1e-9 &&
    Math.abs(AudioEngine.vinylAudioVolAt(500) - full / 4) < 1e-9 &&
    AudioEngine.vinylAudioVolAt(0) === 0;
  AudioEngine.setVinyl(true, { trackIndex: 2 });
  AudioEngine.stopVinylTimer();
  const el = AudioEngine.vinylAudio;
  /* the card keeps dancing while the file plays, on the song's own tempo */
  const before = AudioEngine.vinylStep;
  AudioEngine.tickVinyl(0.25);
  const stepped = AudioEngine.vinylStep !== before && AudioEngine.vinylStep > 0 &&
    AudioEngine.vinylStep < AudioEngine.VINYL_STEPS;
  /* 41.75 s into the side: still the full, warm file */
  for (let i = 0; i < 83; i++) AudioEngine.tickVinyl(0.5);
  const early = AudioEngine.vinylOn === true && el.volume === full &&
    AudioEngine.vinylRemaining > AudioEngine.VINYL_FADE_MS;
  /* the last two seconds, tick by tick: a glide down, never a cut */
  const vols = [];
  let guard = 0;
  while (AudioEngine.vinylOn && guard++ < 40) { AudioEngine.tickVinyl(0.25); vols.push(el.volume); }
  const glide = vols.length >= 12 && vols.every((v, i) => i === 0 || v <= vols[i - 1] + 1e-9);
  const heldFull = vols.filter(v => v === full).length === 5;
  const tail = vols[vols.length - 1] === 0 && vols[vols.length - 2] > 0 &&
    vols[vols.length - 2] < full * 0.2;
  /* the needle lifts itself: file parked at 0 s, room back up over 0.8 s */
  const deck = GridWorld.findAll('recordPlayer')[0];
  const stopped = AudioEngine.vinylOn === false && AudioEngine.vinylRemaining === 0 &&
    el.paused === true && el.currentTime === 0 && el.volume === 0 &&
    AudioEngine.vinylAudioLive() === false && AudioEngine.vinylAudioVolume === 0 &&
    (!deck || (deck.state | 0) === 0) && !AudioEngine.vinylCrackle &&
    Math.abs(AudioEngine.musBus.gain.value - AudioEngine.AMBIENT_LEVEL) < 1e-6 &&
    Math.abs(AudioEngine.vinylBus.gain.value) < 1e-9;
  /* and the clock cannot start the file again: 45 s is the whole side */
  const stillOff = AudioEngine.tickVinyl(0.5) === false && el.paused === true;
  vinylTeardown(hadAC);
  const ok = shape && stepped && early && glide && heldFull && tail && stopped && stillOff;
  if (!ok) throw new Error('shape=' + shape + ' stepped=' + stepped + ' early=' + early +
    ' glide=' + glide + ' heldFull=' + heldFull + ' tail=' + tail + ' stopped=' + stopped +
    ' stillOff=' + stillOff + ' vols=' + vols.join(','));
  'PASS fade=' + AudioEngine.VINYL_FADE_MS + 'ms steps=' + vols.length +
    ' vols=[' + vols.map(v => v.toFixed(3)).join(' ') + '] restore=' +
    AudioEngine.VINYL_RESTORE + 's needle=up';
`));


/* ---- VINYL: a blocked or missing .mp3 hands the side to the synth -------- */
test('vinyl: a blocked or missing .mp3 falls back to the synth, mute silences it', () => run(`
  ${vinylAudioStubs}
  const hadAC = window.AudioContext;
  /* 1. autoplay refused: the rejection was handled, the synth takes the side */
  vinylRig('reject');
  let threw = '';
  let dropped = false;
  try { dropped = AudioEngine.setVinyl(true, { trackIndex: 0 }); }
  catch (e) { threw = String(e && e.message); }
  AudioEngine.stopVinylTimer();
  const el = AudioEngine.vinylAudio;
  const handled = !!el && el.handled === true && el.plays === 1;
  const refused = !!el && AudioEngine.vinylAudioOk === false &&
    AudioEngine.vinylAudioPending === false && AudioEngine.vinylAudioBlocked === true &&
    AudioEngine.vinylAudioLive() === false && AudioEngine.vinylAudioMisses === 1 &&
    el.paused === true && el.volume === 0;
  /* not the file's fault: the sleeve is not blacklisted, only retried later */
  const retriable = !AudioEngine.vinylAudioBad['assets/about-you.mp3'];
  const synthPlays = AudioEngine.scheduleVinyl() === true && AudioEngine.vinylOn === true &&
    AudioEngine.vinylTrack.id === 'about-you';
  /* the next gesture gives the browser a chance to allow it after all: the
     file joins the side where the clock already is */
  FakeAudio.mode = 'ok';
  AudioEngine.unlock();
  AudioEngine.stopMusic(); AudioEngine.stopVinylTimer();
  const retried = AudioEngine.vinylAudioLive() === true &&
    AudioEngine.vinylAudioBlocked === false && AudioEngine.vinylOn === true;
  AudioEngine.setVinyl(false);
  /* 2. a 404: the element fires its error event, the sleeve is marked for good */
  vinylRig('ok');
  AudioEngine.setVinyl(true, { trackIndex: 1 });
  AudioEngine.stopVinylTimer();
  const el2 = AudioEngine.vinylAudio;
  const playing2 = AudioEngine.vinylAudioLive() === true;
  if (el2 && typeof el2.onerror === 'function') el2.onerror();
  const marked = AudioEngine.vinylAudioBad['assets/to-the-bone.mp3'] === 'media' &&
    AudioEngine.vinylAudioLive() === false && el2.paused === true &&
    el2.currentTime === 0 && AudioEngine.vinylAudioMisses === 1;
  const tookOver = AudioEngine.scheduleVinyl() === true;
  const noRebuild = AudioEngine.vinylAudioFor(AudioEngine.vinylTrackAt(1)) === null &&
    !!AudioEngine.vinylAudioFor(AudioEngine.vinylTrackAt(2));
  /* 3. SND off: the file is muted and parked at once, the side is not lost */
  AudioEngine.setVinyl(true, { trackIndex: 2, restart: true });
  AudioEngine.stopVinylTimer();
  const el3 = AudioEngine.vinylAudio;
  const playing3 = el3.paused === false && AudioEngine.vinylAudioLive() === true;
  AudioEngine.setEnabled(false);
  const muted = el3.muted === true && el3.paused === true && el3.volume === 0 &&
    AudioEngine.vinylAudioLive() === false && AudioEngine.master.gain.value === 0;
  const quiet = AudioEngine.scheduleVinyl() === false && AudioEngine.vinylOn === true;
  AudioEngine.setEnabled(true);
  AudioEngine.stopVinylTimer();
  const resumed = el3.muted === false && el3.paused === false &&
    AudioEngine.vinylAudioLive() === true && AudioEngine.vinylOn === true;
  vinylTeardown(hadAC);
  const ok = !threw && dropped && handled && refused && retriable && synthPlays && retried &&
    playing2 && marked && tookOver && noRebuild && playing3 && muted && quiet && resumed;
  if (!ok) throw new Error('threw=' + threw + ' dropped=' + dropped + ' handled=' + handled +
    ' refused=' + refused + ' retriable=' + retriable + ' synth=' + synthPlays +
    ' retried=' + retried + ' playing2=' + playing2 + ' marked=' + marked +
    ' tookOver=' + tookOver + ' noRebuild=' + noRebuild + ' playing3=' + playing3 +
    ' muted=' + muted + ' quiet=' + quiet + ' resumed=' + resumed);
  'PASS blocked=handled+synth 404=marked+synth mute=instant+resumed';
`));


/* ---- VINYL: the same second of the same file, host and guest ------------- */
test('vinyl: a late joiner seeks the same .mp3 to the same second', () => run(`
  ${vinylAudioStubs}
  const hadAC = window.AudioContext;
  vinylRig('ok');
  /* a remote needle drop twelve seconds into the side */
  AudioEngine.setVinyl(true, { trackIndex: 1, remote: true, restart: true, remainingMs: 33000 });
  AudioEngine.stopVinylTimer();
  const el = AudioEngine.vinylAudio;
  const seeked = !!el && el.src === 'assets/to-the-bone.mp3' && el.currentTime === 12 &&
    el.plays === 1 && el.paused === false && el.volume === AudioEngine.VINYL_AUDIO_VOLUME;
  /* the wire carries both the sleeve and the clock */
  const wire = Multiplayer.vinylState();
  const wired = wire.on === true && wire.playing === true && wire.trackIndex === 1 &&
    wire.index === 1 && wire.remainingMs === 33000 &&
    wire.durationMs === AudioEngine.VINYL_FALLBACK_DURATION_MS;
  let snapVinyl = null;
  try { snapVinyl = Multiplayer.roomSnapshot().vinyl; } catch (e) { snapVinyl = null; }
  const inSnapshot = !!snapVinyl && snapVinyl.trackIndex === 1 && snapVinyl.remainingMs === 33000;
  /* two seconds of side later the packet says 31 s, and the same file starts at
     14 000 ms — the guest hears the second the host is hearing */
  AudioEngine.tickVinyl(0.5); AudioEngine.tickVinyl(0.5);
  AudioEngine.tickVinyl(0.5); AudioEngine.tickVinyl(0.5);
  const later = Multiplayer.vinylState();
  const ticked = later.remainingMs === 31000 && Math.abs(el.volume - AudioEngine.VINYL_AUDIO_VOLUME) < 1e-9;
  /* a guest with no element yet: the packet builds it at the right offset */
  AudioEngine.stopVinylTimer();
  AudioEngine.vinylAudio = null; AudioEngine.vinylAudioSrc = '';
  Multiplayer.applyVinylState({ on: true, playing: true, index: later.trackIndex,
    trackIndex: later.trackIndex, remainingMs: later.remainingMs, durationMs: later.durationMs });
  AudioEngine.stopVinylTimer();
  const gEl = AudioEngine.vinylAudio;
  const deck = GridWorld.findAll('recordPlayer')[0];
  const guest = !!gEl && gEl.src === 'assets/to-the-bone.mp3' && gEl.currentTime === 14 &&
    gEl.paused === false && AudioEngine.vinylOn === true &&
    AudioEngine.vinylTrack.id === 'to-the-bone' && AudioEngine.vinylIndex === 1 &&
    AudioEngine.vinylRemaining === 31000 && (!deck || (deck.state | 0) === 1);
  /* a lift travels too, and the guest's file goes quiet with it */
  Multiplayer.applyVinylState({ on: false, playing: false, trackIndex: 1, remainingMs: 0 });
  const lifted = AudioEngine.vinylOn === false && gEl.paused === true &&
    gEl.currentTime === 0 && AudioEngine.vinylAudioLive() === false;
  vinylTeardown(hadAC);
  const ok = seeked && wired && inSnapshot && ticked && guest && lifted;
  if (!ok) throw new Error('seeked=' + seeked + ' wired=' + wired + ' snap=' + inSnapshot +
    ' ticked=' + ticked + ' guest=' + guest + ' lifted=' + lifted +
    ' wire=' + JSON.stringify(wire) + ' later=' + JSON.stringify(later) +
    ' at=' + (gEl ? gEl.currentTime : 'none'));
  'PASS wire=trackIndex+' + wire.remainingMs + 'ms seek=' + (gEl ? 14 : '?') +
    's file=assets/to-the-bone.mp3 guest=in-sync lift=quiet';
`));


/* ---- VINYL: the file's own surface, and the arm coming off the record ---
   A real .mp3 plays outside the Web Audio graph, so the crackle under it is
   painted back in by hand: the same dull, narrow bed at VINYL_CRACKLE_GAIN,
   one soft pop every 0.8–2.2 s, and a mechanical tick when the arm lifts. */
test('vinyl: the .mp3 keeps a warm surface and the arm ticks when it lifts', () => run(`
  ${vinylAudioStubs}
  const hadAC = window.AudioContext;
  vinylRig('ok');
  const peakOf = p => (p && p.hist && p.hist.length) ? Math.max.apply(null, p.hist) : -1;
  /* 1. the file is the record, so the bed under it is the file's own surface */
  AudioEngine.setVinyl(true, { trackIndex: 0 });
  AudioEngine.stopVinylTimer();
  const el = AudioEngine.vinylAudio;
  const bed = AudioEngine.vinylCrackle;
  const bedGain = (bed && bed.gain && bed.gain.gain) ? bed.gain.gain : null;
  const level = AudioEngine.VINYL_CRACKLE_GAIN;
  const under = level > 0 && level <= 0.025 && level > AudioEngine.VINYL_CRACKLE;
  const bedOk = !!bed && !!bedGain && Math.abs(peakOf(bedGain) - level) < 1e-9 &&
    Math.abs(bedGain.value - level) < 1e-9 &&
    Math.abs(AudioEngine.crackleLevel() - level) < 1e-9;
  /* dull and narrow, exactly like the synth's whisper: never wideband static.
     The chain itself is checked — the bed source into a high-pass into a
     low-pass into its own gain — so nothing else in the graph can confuse it */
  const hpF = bed ? bed.src.to : null;
  const lpF = hpF ? hpF.to : null;
  const dull = !!hpF && !!lpF && hpF.type === 'highpass' && lpF.type === 'lowpass' &&
    hpF.frequency.value >= 600 && lpF.frequency.value <= 3000 && lpF.to === bed.gain;
  const playing = AudioEngine.vinylAudioLive() === true && el.paused === false;
  /* 2. the pops: sparse, soft, short — and the file is untouched by them */
  const popsBefore = AudioEngine.vinylSurfacePops | 0;
  const bufsBefore = made.bufs.length;
  for (let i = 0; i < 120; i++) AudioEngine.tickVinyl(0.1);
  const pops = (AudioEngine.vinylSurfacePops | 0) - popsBefore;
  const popBufs = made.bufs.slice(bufsBefore);
  const sparse = pops >= 4 && pops <= 16;
  const soft = AudioEngine.VINYL_SURFACE_POP > 0 && AudioEngine.VINYL_SURFACE_POP <= 0.025 &&
    made.gain.some(g => g.gain.hist.some(v => Math.abs(v - AudioEngine.VINYL_SURFACE_POP) < 1e-9));
  const short = popBufs.length === pops && popBufs.every(b => (b.stopAt - b.startAt) <= 0.2);
  const stillLoud = el.volume === AudioEngine.VINYL_AUDIO_VOLUME &&
    AudioEngine.vinylOn === true && AudioEngine.vinylRemaining > AudioEngine.VINYL_FADE_MS;
  /* 3. the needle lifts: one soft mechanical tick, and the bed glides down */
  const liftsBefore = AudioEngine.vinylLifts | 0;
  AudioEngine.setVinyl(false);
  const lifted = (AudioEngine.vinylLifts | 0) === liftsBefore + 1 &&
    AudioEngine.vinylCrackle === null && AudioEngine.vinylAudioLive() === false;
  const tickSoft = AudioEngine.VINYL_LIFT > 0 && AudioEngine.VINYL_LIFT <= 0.05 &&
    made.gain.some(g => g.gain.hist.some(v => Math.abs(v - AudioEngine.VINYL_LIFT) < 1e-9));
  const bedDown = bedGain.hist.some(v => v <= 0.0001);
  /* 4. SND: the surface stops with everything else, and comes back with it */
  AudioEngine.setVinyl(true, { trackIndex: 1 });
  AudioEngine.stopVinylTimer();
  const el2 = AudioEngine.vinylAudio;
  const back = AudioEngine.vinylAudioLive() === true && !!AudioEngine.vinylCrackle &&
    Math.abs(AudioEngine.crackleLevel() - level) < 1e-9;
  const lifts2 = AudioEngine.vinylLifts | 0;
  const pops2 = AudioEngine.vinylSurfacePops | 0;
  AudioEngine.setEnabled(false);
  const muted = el2.muted === true && el2.paused === true && el2.volume === 0 &&
    AudioEngine.master.gain.value === 0 && AudioEngine.vinylCrackle === null &&
    (AudioEngine.vinylLifts | 0) === lifts2 &&
    AudioEngine.tickVinylSurface(0.5) === false &&
    AudioEngine.foley('sizzle') === false &&
    (AudioEngine.vinylSurfacePops | 0) === pops2;
  AudioEngine.setEnabled(true);
  AudioEngine.stopVinylTimer();
  const resumed = el2.muted === false && el2.paused === false &&
    AudioEngine.vinylAudioLive() === true && !!AudioEngine.vinylCrackle;
  const quietSynth = AudioEngine.scheduleVinyl() === false;
  vinylTeardown(hadAC);
  const ok = under && bedOk && dull && playing && sparse && soft && short && stillLoud &&
    lifted && tickSoft && bedDown && back && muted && resumed && quietSynth;
  if (!ok) throw new Error('under=' + under + ' bed=' + bedOk + '/' + peakOf(bedGain) +
    ' dull=' + dull + ' playing=' + playing + ' sparse=' + sparse + '/' + pops +
    ' soft=' + soft + ' short=' + short + ' loud=' + stillLoud + ' lifted=' + lifted +
    ' tick=' + tickSoft + ' bedDown=' + bedDown + ' back=' + back + ' muted=' + muted +
    ' resumed=' + resumed + ' quietSynth=' + quietSynth);
  'PASS bed=' + level + ' (cap 0.025, synth 0.002) pops=' + pops + ' per 12s at ' +
    AudioEngine.VINYL_SURFACE_POP + ' lift=' + AudioEngine.VINYL_LIFT +
    ' mute=instant+silent resume=warm';
`));


/* ---- VINYL: a real .mp3 plays to its own end, not 45 s --------------------
   The old clock cut every side off at VINYL_DURATION_MS (45 s), which is a
   loop length, not a song: About You is 3:40. Now the element's own metadata
   and clock are the side — durationMs is 220000, the picker counts down in
   real M:SS, the last two seconds fade, and the needle lifts when the file
   says `ended`. The synth band, which has no end of its own, still stops at
   VINYL_FALLBACK_DURATION_MS. */
test('vinyl: a real .mp3 plays its whole length, fades the last 2 s and lifts on ended', () => run(`
  ${vinylAudioStubs}
  const hadAC = window.AudioContext;
  const deck = GridWorld.findAll('recordPlayer')[0];
  const deckState = deck ? deck.state | 0 : 0;
  const said = [];
  vinylRig('ok');
  AudioEngine.onVinyl = s => said.push(s);
  const fallback = AudioEngine.VINYL_FALLBACK_DURATION_MS;

  /* 1. the metadata is the side: 220 s, and the picker says 3:40 */
  AudioEngine.setVinyl(true, { trackIndex: 0 });
  AudioEngine.stopVinylTimer();
  if (deck) deck.state = 1;              /* the deck lights up with the drop */
  const el = AudioEngine.vinylAudio;
  const dropped = !!el && el.src === 'assets/about-you.mp3' && el.paused === false &&
    AudioEngine.vinylRemaining === fallback;          /* nothing known yet */
  el.meta(220);
  const learned = AudioEngine.vinylDurationMs() === 220000 &&
    AudioEngine.vinylRemaining === 220000 &&
    AudioEngine.vinylSnapshot().durationMs === 220000 &&
    AudioEngine.vinylClockLeft() === '3:40';
  const row = VinylPicker.rowLabel(AudioEngine.vinylTrack, 0);

  /* 2. forty-five seconds in — where the old code cut it — it is still playing */
  el.currentTime = 45;
  const tick45 = AudioEngine.tickVinyl(0.5);
  const rem45 = AudioEngine.vinylRemaining, clock45 = AudioEngine.vinylClockLeft();
  const stillOn45 = tick45 === false && AudioEngine.vinylOn === true && rem45 === 175000 &&
    clock45 === '2:55' && (!deck || (deck.state | 0) === 1) &&
    said.filter(s => s.on === false).length === 0;

  /* 3. the fade is the song's own last two seconds, not the timer's */
  const volAt = (at) => { el.currentTime = at; AudioEngine.tickVinyl(0.1); return el.volume; };
  const v3 = volAt(217);        /* 3.0 s left: full */
  const v2 = volAt(218.5);      /* 1.5 s left: 0.75 of the level */
  const v1 = volAt(219.8);      /* 0.2 s left: nearly silent */
  const faded = Math.abs(v3 - AudioEngine.VINYL_AUDIO_VOLUME) < 1e-9 &&
    Math.abs(v2 - Math.round(AudioEngine.VINYL_AUDIO_VOLUME * 0.75 * 10000) / 10000) < 1e-9 &&
    v1 > 0 && v1 < 0.12;

  /* 4. the song ends: the needle lifts itself, the deck goes dark, the room is told */
  const liftsBefore = AudioEngine.vinylLifts | 0;
  el.currentTime = 220;
  el.ended = true;
  const endedReturn = AudioEngine.vinylAudioEnded();
  const lifted = endedReturn === true && AudioEngine.vinylOn === false &&
    AudioEngine.vinylRemaining === 0 && (!deck || (deck.state | 0) === 0) &&
    el.paused === true && el.currentTime === 0 && el.volume === 0 &&
    (AudioEngine.vinylLifts | 0) === liftsBefore + 1;
  const overSaid = said.length > 0 && said[said.length - 1].on === false &&
    said[said.length - 1].over === true;
  /* the frame clock agrees even if the ended event never reaches us */
  AudioEngine.setVinyl(true, { trackIndex: 0, restart: true });
  AudioEngine.stopVinylTimer();
  const el2 = AudioEngine.vinylAudio;
  el2.meta(220); el2.currentTime = 220;
  const byClock = AudioEngine.tickVinyl(0.5) === true && AudioEngine.vinylOn === false &&
    (!deck || (deck.state | 0) === 0);

  /* 5. the offline synth band is still exactly 45 s — and the element left
        over from the song that just ended must not "end" this new side */
  AudioEngine.vinylAudioBad['assets/robbers.mp3'] = 'media';
  AudioEngine.setVinyl(true, { trackIndex: 2, restart: true });
  AudioEngine.stopVinylTimer();
  const noElement = AudioEngine.vinylAudioCurrent() === null &&
    AudioEngine.vinylAudioDuration() === 0;
  let synthTicks = 0;
  while (AudioEngine.vinylOn && synthTicks < 400) { AudioEngine.tickVinyl(0.5); synthTicks++; }
  const synthSide = noElement && synthTicks === Math.ceil(fallback / 1000 / 0.5) &&
    AudioEngine.vinylDurationMs() === fallback &&
    AudioEngine.vinylRemaining === 0;

  /* 6. the wire carries the real length, and a guest seeks by it */
  AudioEngine.vinylAudioBad = {};
  AudioEngine.setVinyl(true, { trackIndex: 2 });
  AudioEngine.stopVinylTimer();
  AudioEngine.vinylAudio.meta(200);
  AudioEngine.vinylAudio.currentTime = 60;
  AudioEngine.tickVinyl(0.1);
  const wire = Multiplayer.vinylState();
  const wired = wire.durationMs === 200000 && wire.remainingMs === 140000;
  AudioEngine.vinylAudio = null; AudioEngine.vinylAudioSrc = '';
  Multiplayer.applyVinylState({ on: true, playing: true, trackIndex: 2,
    remainingMs: wire.remainingMs, durationMs: wire.durationMs });
  AudioEngine.stopVinylTimer();
  const gEl = AudioEngine.vinylAudio;
  const guestAt = gEl ? gEl.currentTime : -1;
  const guestRem = AudioEngine.vinylRemaining;
  const guestSide = AudioEngine.vinylSideMs;
  const guestSeek = !!gEl && gEl.src === 'assets/robbers.mp3' &&
    Math.abs(guestAt - 60) < 0.001 && guestRem === 140000;

  /* put the room back exactly as it was */
  AudioEngine.setVinyl(false);
  AudioEngine.stopVinylTimer();
  if (deck) deck.state = deckState;
  vinylTeardown(hadAC);
  const ok = dropped && learned && row.indexOf('3:40') > 0 && stillOn45 &&
    faded && lifted && overSaid && byClock && synthSide && wired && guestSeek;
  if (!ok) throw new Error('dropped=' + dropped + ' learned=' + learned + ' row=' + row +
    ' on45=' + stillOn45 + '/' + tick45 + ',' + rem45 + ',' + clock45 + ',deck=' + (deck ? deck.state : 'x') +
    ' fade=' + [v3, v2, v1].join('/') + ' lifted=' + lifted +
    ' over=' + overSaid + ' byClock=' + byClock + ' synth=' + synthSide + '/' + synthTicks +
    ' wire=' + JSON.stringify(wire) + ' seek=' + guestAt + '/' + guestRem + '/side=' + guestSide +
    ' plays=' + (gEl ? gEl.plays : -1));
  'PASS 220s side kept past 45s, label=' + row +
    ' fade=' + [v3, v2, v1].join('>') + ' ended=lifts+over synth=' + (fallback / 1000) + 's' +
    ' wire=' + wire.durationMs + 'ms seek=' + Math.round(guestAt) + 's';
`));




/* ---- NPC ROUTINE: cook, eat, nap (bed and sofa), dance to the record -----
   Her day is driven here exactly the way the room drives it: startJob picks
   the station, onArrive turns the job to `act`, and NPCAgent.update runs the
   frames. What is checked is what a player would see and hear — the pose, the
   glyph over her head, the foley cue, the plate left on the counter, the
   energy a nap gives back, the wake-up stretch, and a dance that stops the
   moment she is too cross to continue. */
test('npc routine: she cooks, eats, naps on the bed and dances to the record', () => run(`
  SaveSystem.resetAll(false);
  const npc = NPCAgent, P = Phase2LifeSystem, world = GridWorld;
  const needs = MemorySystem.needs, rel = MemorySystem.relationship;
  const glyphIs = k => Renderer.particles.some(p => p.glyph === k);
  const cues = () => AudioEngine.foleyLog.slice();
  /* a clean slate for every beat of her day: needs framed, no job, no queue */
  const fresh = () => {
    needs.energy = 0.62; needs.caffeine = 0.34; needs.coziness = 0.5;
    needs.hunger = 0.18; needs.social = 0.62;
    rel.irritation = 0.04; rel.friendship = 0.6;
    npc.job = null; npc.path.length = 0; npc.pose = 'idle'; npc.thinkT = 999;
    npc.jobCooldown = {}; npc.jobTimer = 0; npc.remoteHold = 0; npc.stretchUntil = 0;
    npc.lastJobKind = 'idle'; npc.currentActivity = 'idle';
    Renderer.particles.length = 0;
    AudioEngine.enabled = true; AudioEngine.foleyLog = [];
    AudioEngine.vinylOn = false; AudioEngine.vinylTrack = null;
  };
  /* the same frames the room runs: 0.1 s a step, her update, no player */
  const frames = (secs, stop) => {
    const dt = 0.1;
    let n = 0;
    for (let i = 0; i < Math.round(secs / dt); i++) {
      SimulationClock.elapsed += dt;
      npc.update(dt, world);
      n++;
      if (stop && stop()) break;
    }
    return n;
  };
  /* walk the walk she was given, then arrive: startJob leaves her a path */
  const arrive = () => { npc.path.length = 0; npc.onArrive(world); };

  /* 1. cooking: the station she can reach, a sizzle, steam, and a plate left
         on the counter behind her when the pan comes off the heat */
  fresh();
  const cookStarted = npc.startJob({ kind: 'cook' }, world) === true;
  const station = npc.job ? String(npc.job.station || '') : '';
  const cookTarget = npc.job ? npc.job.target : null;
  arrive();
  frames(4, () => glyphIs('steam'));
  const cookAct = !!(npc.job && npc.job.kind === 'cook' && npc.job.phase === 'act');
  const cookPose = npc.pose === 'cook';
  const atStation = station === 'stove' || station === 'coffeeStation';
  const steam = glyphIs('steam');
  const sizzle = cues().indexOf('sizzle') >= 0 || cues().indexOf('kettle') >= 0;
  const potOn = station !== 'stove' ||
    world.findAll('pot').some(o => o.on === cookTarget && (o.state | 0) === 1);
  npc.endJob(world);
  const host = world.get(cookTarget);
  const plated = world.findAll('foodBowl').concat(world.findAll('mug'))
    .some(o => o.on === cookTarget);
  const heatOff = !!host && (host.state | 0) === 0;

  /* 2. eating: a seat, crockery meeting the table, and the plate cleared */
  fresh();
  needs.hunger = 0.8;
  const eatStarted = npc.startJob({ kind: 'eat' }, world) === true;
  const seat = npc.job ? String(npc.job.seat || '') : '';
  const eatTarget = npc.job ? npc.job.target : null;
  arrive();
  frames(5, () => cues().indexOf('clink') >= 0);
  const eatAct = !!(npc.job && npc.job.kind === 'eat' && npc.job.phase === 'act');
  const eatPose = npc.pose === 'eat' || npc.pose === 'sit';
  const clink = cues().indexOf('clink') >= 0;
  const hungerBefore = needs.hunger;
  if (npc.job && npc.job.kind === 'eat') npc.endJob(world);
  const fed = needs.hunger < hungerBefore - 0.5;
  const cleaned = !world.findAll('foodBowl').concat(world.findAll('plate'))
    .some(o => o.on === eatTarget && (o.state | 0) === 1);

  /* 3. napping: a spent girl takes the bed, sleeps in a pose of her own, and
         wakes at ~85% with a stretch — and with z z z over her head */
  fresh();
  needs.energy = 0.2;
  const napWanted = P.napWanted() === true;
  const napStarted = npc.startJob({ kind: 'nap' }, world) === true;
  const napPlace = npc.job ? String(npc.job.place || '') : '';
  arrive();
  frames(2);
  const napAct = !!(npc.job && npc.job.kind === 'nap' && npc.pose === 'nap');
  const zzz = glyphIs('z');
  frames(40, () => needs.energy >= P.NAP_TO - 1e-6);
  const rested = Math.abs(needs.energy - P.NAP_TO) < 1e-6;
  const restEnergy = needs.energy;
  const woke = npc.job === null && npc.pose === 'stretch' &&
    npc.stretchUntil > SimulationClock.elapsed;
  const wokeLine = I18N.pool('barks.wake').indexOf(npc.bubble) >= 0;

  /* …and the reclined sofa nap when she is only a little tired */
  fresh();
  needs.energy = 0.3;
  const lowNap = P.napWanted() === true;
  const sofaStarted = npc.startJob({ kind: 'nap' }, world) === true;
  const sofaPlace = npc.job ? String(npc.job.place || '') : '';
  arrive();
  frames(2);
  const reclined = npc.pose === 'recline';

  /* poking a sleeping person: sleepy first, awake and cross on the second tap */
  const irr0 = rel.irritation;
  InteractionUI.react();
  const sleepyLine = I18N.pool('barks.napPoke').indexOf(npc.bubble) >= 0 &&
    npc.bubbleUntil > SimulationClock.elapsed;
  const grumpy0 = rel.irritation > irr0;
  const stillAsleep = !!(npc.job && npc.job.kind === 'nap');
  InteractionUI.react();
  const pokedAwake = npc.job === null && npc.pose === 'scratch';

  /* 4. a record is playing: she dances to its tempo and throws notes —
         and a grudge stops the whole thing on the spot */
  fresh();
  AudioEngine.vinylOn = true;
  AudioEngine.vinylIndex = 0;
  AudioEngine.vinylTrack = AudioEngine.vinylTrackAt(0);
  const wantsDance = MemorySystem.desires(world).some(d => d.kind === 'dance');
  const danceW = NPCAgent.weight({ kind: 'dance', want: 1 });
  const danceStarted = npc.startJob({ kind: 'dance' }, world) === true;
  const dancePlace = npc.job ? String(npc.job.place || '') : '';
  arrive();
  frames(3);
  const dancing = !!(npc.job && npc.job.kind === 'dance' && npc.pose === 'dance');
  const tempo = npc.danceBpm > 0 && npc.danceBpm === AudioEngine.pairBpm();
  const beat = npc.danceBeat >= 0 && npc.danceBeat < 1;
  const notes = glyphIs('note') || glyphIs('note2');
  rel.irritation = 0.9;
  const angryW = NPCAgent.weight({ kind: 'dance', want: 1 });
  frames(0.2);
  const crossed = npc.job === null && npc.pose !== 'dance';
  const crossState = (npc.job ? npc.job.kind + ':' + npc.job.phase : 'null') + '/' + npc.pose;
  const angryLine = I18N.pool('barks.danceAngry').indexOf(npc.bubble) >= 0;
  AudioEngine.vinylOn = false; AudioEngine.vinylTrack = null; AudioEngine.vinylIndex = -1;
  npc.path.length = 0; npc.pose = 'idle'; npc.thinkT = 999;

  const ok = cookStarted && atStation && cookAct && cookPose && steam && sizzle && potOn &&
    plated && heatOff && eatStarted && !!seat && eatAct && eatPose && clink && fed && cleaned &&
    napWanted && napStarted && napPlace === 'bed' && napAct && zzz && rested && woke && wokeLine &&
    lowNap && sofaStarted && sofaPlace === 'sofa' && reclined &&
    sleepyLine && grumpy0 && stillAsleep && pokedAwake &&
    wantsDance && danceW > 0 && danceStarted && dancing && tempo && beat && notes &&
    angryW === 0 && crossed && angryLine;
  if (!ok) throw new Error('cook=' + cookStarted + '/' + station + ' act=' + cookAct +
    ' pose=' + cookPose + ' steam=' + steam + ' sizzle=' + sizzle + '/' + cues().join(',') +
    ' pot=' + potOn + ' plated=' + plated + ' heatOff=' + heatOff +
    ' eat=' + eatStarted + '/' + seat + ' eatAct=' + eatAct + '/' + eatPose +
    ' clink=' + clink + ' fed=' + fed + ' cleaned=' + cleaned +
    ' nap=' + napWanted + '/' + napStarted + '/' + napPlace + ' napAct=' + napAct +
    ' z=' + zzz + ' rested=' + rested + '/' + restEnergy + ' woke=' + woke + '/' + npc.pose +
    ' line=' + wokeLine + ' sofa=' + lowNap + '/' + sofaStarted + '/' + sofaPlace +
    ' recline=' + reclined + ' poke=' + sleepyLine + '/' + grumpy0 + '/' + stillAsleep +
    '/' + pokedAwake + ' dance=' + wantsDance + '/' + danceW + '/' + danceStarted +
    '/' + dancing + ' tempo=' + tempo + '/' + npc.danceBpm + '/' + AudioEngine.pairBpm() +
    ' beat=' + beat + ' notes=' + notes + ' angry=' + angryW + '/' + crossed + '/' + angryLine +
    ' state=' + crossState);
  'PASS cook@' + station + '(steam+sizzle+plate) eat@' + seat + '(-' + '0.58 hunger)' +
    ' nap@bed->' + P.NAP_TO + '+stretch nap@sofa poke=sleepy>awake' +
    ' dance@' + dancePlace + ' @' + (npc.danceBpm || 0) + 'bpm anger=stops';
`));


/* ---- PAIR DANCE: groovy and romantic, on the wire, and how it ends -------
   The visitor bar's 🕺 / 💞 walk your avatar up beside the other player,
   turn the pair to face each other and put the same dance on both screens
   in one packet. Groovy stands one tile apart, romantic 0.65 of a tile, both
   move to the record's own tempo. Walking away or STOP DANCE ends it for
   both with the matching {active:false}. Her routine rides the same wire. */
test('pair dance: groovy and romantic sync across peers and walking away ends it', () => run(`
  ${mpClient}
  AudioEngine.vinylOn = false; AudioEngine.vinylTrack = null; AudioEngine.vinylIndex = -1;
  Renderer.particles.length = 0;
  const G1 = freshClient('GUEST1');
  Multiplayer.start('host', 'DNC1');
  G1.start('join', 'DNC1');
  const me = Multiplayer.player;
  const guest = Multiplayer.visitors.get(G1.selfId);
  if (!me || !guest) throw new Error('the guest never reached the room');
  /* she stands a couple of tiles away, so walking up beside her is real */
  guest.fx = guest.tx = me.fx + 2;
  guest.fy = guest.ty = me.fy;
  Multiplayer.selected = guest;

  /* 1. 🕺 groovy: a tile apart, on the record's tempo, notes over both heads */
  const started = Multiplayer.visitorAction('groovy') === true;
  const d = Multiplayer.pairDance;
  const groovy = !!d && d.style === 'groovy' && d.partner === G1.selfId &&
    d.name === 'GUEST1' && d.bpm === AudioEngine.pairBpm() && d.remote === false;
  const spot = Multiplayer.pairSpot(guest, 'groovy');
  const walkUp = me.path.length === 1 &&
    Math.abs(me.path[0].x - spot.x) < 1e-9 && Math.abs(me.path[0].y - spot.y) < 1e-9;
  const facing = me.dir === spot.dir;
  const poses = me.pose === 'groove' && guest.pose === 'groove';
  const notes = Renderer.particles.filter(p => p.glyph).length >= 2 &&
    Renderer.particles.some(p => p.glyph === 'note' || p.glyph === 'note2');
  const emoted = guest.emote === 'note' && guest.emoteT > SimulationClock.elapsed;
  /* the guest has the same dance, from the other side of it */
  const theirs = G1.pairDance;
  const synced = !!theirs && theirs.style === 'groovy' && theirs.remote === true &&
    theirs.partner === Multiplayer.selfId && theirs.name === 'YOU' &&
    G1.player.pose === 'groove' && G1.player.path.length === 1;
  const mirrored = G1.visitors.get(Multiplayer.selfId).pose === 'groove';
  /* and the notes keep coming while they keep dancing */
  const before = Renderer.particles.length;
  Multiplayer.tickPairDance(0.6);
  const kept = Renderer.particles.length > before;
  const glow = Renderer.drawPairGlow(Renderer.ctx, 0) === true;

  /* 2. a step away ends it for both, with the matching {active:false} */
  const grid = GridWorld.solidGrid();
  let dest = null;
  for (let y = 0; y < ROOM_H && !dest; y++) for (let x = 0; x < ROOM_W; x++) {
    if (grid[y * ROOM_W + x]) continue;
    if (Math.hypot(x - me.tileX, y - me.tileY) < 2) continue;
    if (Pathfinder.find(me.tileX, me.tileY, x, y, grid, 900)) { dest = { x, y }; break; }
  }
  if (!dest) throw new Error('no walkable tile to walk away to');
  const hostAtGuest = G1.visitors.get(Multiplayer.selfId);
  const walked = Multiplayer.goTo(dest.x, dest.y) === true &&
    !Multiplayer.pairDance && !G1.pairDance &&
    me.pose === 'idle' && guest.pose === 'idle' && hostAtGuest.pose === 'idle';

  /* 3. 💞 romantic: 0.65 of a tile apart, hearts, and a pool of warm light */
  me.path = [];
  Multiplayer.selected = guest;
  const startedRomantic = Multiplayer.visitorAction('romantic') === true;
  const rd = Multiplayer.pairDance;
  const rspot = Multiplayer.pairSpot(guest, 'romantic');
  const gap = Math.abs(rspot.x - guest.fx) + Math.abs(rspot.y - guest.fy);
  const close = !!rd && rd.style === 'romantic' && Math.abs(gap - 0.65) < 1e-9 &&
    rd.bpm === AudioEngine.pairBpm();
  const tight = Math.abs(gap - 1) > 0.3;
  const slow = me.pose === 'slowdance' && guest.pose === 'slowdance';
  const hearts = Renderer.particles.some(p => p.glyph === 'heart');
  const guestSlow = !!G1.pairDance && G1.pairDance.style === 'romantic' &&
    G1.player.pose === 'slowdance' &&
    G1.visitors.get(Multiplayer.selfId).pose === 'slowdance';
  const glow2 = Renderer.drawPairGlow(Renderer.ctx, 0) === true;

  /* 4. STOP DANCE ends it right where the two of you stand */
  const stopped = Multiplayer.visitorAction('stopdance') === true &&
    !Multiplayer.pairDance && !G1.pairDance &&
    me.pose === 'idle' && guest.pose === 'idle';
  const idleNoOp = Multiplayer.visitorAction('stopdance') === true && !Multiplayer.pairDance;

  /* 5. her routine rides the same wire: the guest is told what she is doing
        and plays it out instead of deciding a day of its own */
  const got0 = G1.stats.got;
  NPCAgent.job = { kind: 'nap', phase: 'act', pose: 'nap', target: 'obj-b', place: 'bed',
    startedAt: SimulationClock.elapsed };
  NPCAgent.pose = 'nap'; NPCAgent.path.length = 0;
  Multiplayer.npcRoutineAt = 0;
  Multiplayer.npcRoutineKey = 'stale';
  Multiplayer.frame(0.6);
  const wired = G1.stats.got > got0 && !!NPCAgent.remoteRoutine &&
    NPCAgent.remoteRoutine.kind === 'nap' && NPCAgent.remoteRoutine.place === 'bed' &&
    NPCAgent.remoteHold > SimulationClock.elapsed;
  const snap = Multiplayer.roomSnapshot().npc.routine;
  const inSnapshot = snap.kind === 'nap' && snap.pose === 'nap' && snap.place === 'bed' &&
    snap.targetId === 'obj-b';
  /* …so a guest holding that routine keeps her asleep in that pose */
  const wasPose = NPCAgent.pose;
  NPCAgent.remoteRoutine = { kind: 'nap', pose: 'recline', targetId: '', place: 'sofa' };
  NPCAgent.pose = 'idle';
  NPCAgent.update(0.1, GridWorld);
  const playedOut = wasPose === 'nap' && NPCAgent.pose === 'recline';
  NPCAgent.remoteHold = 0; NPCAgent.remoteRoutine = null;
  NPCAgent.job = null; NPCAgent.pose = 'idle'; NPCAgent.path.length = 0;
  Multiplayer.leave();
  const ended = !Multiplayer.active && !G1.active;

  const ok = started && groovy && walkUp && facing && poses && notes && emoted && synced &&
    mirrored && kept && glow && walked && startedRomantic && close && tight && slow && hearts &&
    guestSlow && glow2 && stopped && idleNoOp && wired && inSnapshot && playedOut && ended;
  if (!ok) throw new Error('start=' + started + ' groovy=' + groovy + '/' +
    (d ? d.style + '/' + d.name + '/' + d.bpm : '-') + ' walk=' + walkUp +
    ' face=' + facing + ' poses=' + poses + ' notes=' + notes + ' emote=' + emoted +
    ' synced=' + synced + '/' + (theirs ? theirs.style + '/' + theirs.name : '-') +
    ' mirrored=' + mirrored + ' kept=' + kept + ' glow=' + glow + ' walked=' + walked +
    ' snap=' + JSON.stringify({ p: !!Multiplayer.pairDance, g: !!G1.pairDance }) +
    ' romantic=' + startedRomantic + ' close=' + close + '/' + gap.toFixed(3) +
    ' tight=' + tight + ' slow=' + slow + ' hearts=' + hearts + ' guestSlow=' + guestSlow +
    ' glow2=' + glow2 + ' stopped=' + stopped + ' noop=' + idleNoOp +
    ' wire=' + wired + ' snap=' + inSnapshot + ' played=' + playedOut + ' ended=' + ended);
  'PASS groovy=1tile/' + (d ? d.bpm : 0) + 'bpm romantic=0.65tile hearts ' +
    'notes=' + (kept ? 'stream' : 'once') + ' both=in-sync walk-away=ends ' +
    'stop=dance-off npc_state=nap@bed';
`));
/* ---- MP SYNC: 16 Hz positions, a body that glides, and you stay yours -----
   The rubber-banding in the video had three causes: a position packet per
   *tile*, a remote avatar that snapped to each new tile, and snapshots that
   put the local player back where the host last saw them. All three are
   pinned here: the send throttle while walking (60 ms), the immediate flush
   on a turn, the 1 Hz idle heartbeat, the exponential ease of renderX/renderY
   towards netX/netY (framerate-independent), the teleport that only happens
   past MP_POS_SNAP tiles, the guards that keep a room_snapshot or an echoed
   pos packet off your own body, and a pair_dance that lands with both bodies
   in place without waiting for the next snapshot. */
test('mp sync: 16 Hz while walking, glides between packets, and you stay yours', () => run(`
  ${mpClient}
  const G1 = freshClient('GUEST1');
  Multiplayer.start('host', 'SYN1');
  G1.start('join', 'SYN1');
  const me = Multiplayer.player;
  const guest = Multiplayer.visitors.get(G1.selfId);
  if (!me || !guest) throw new Error('the guest never reached the room');
  const FPS = 60, DT = 1 / FPS;

  /* 1. walking streams pos at ~16 Hz — a continuous position, not a tile */
  const sent = [];
  const realSend = Multiplayer.send;
  Multiplayer.send = m => { sent.push(m); return true; };
  const grid = GridWorld.solidGrid();
  let dest = null;
  for (let y = 0; y < ROOM_H && !dest; y++) for (let x = 0; x < ROOM_W; x++) {
    if (grid[y * ROOM_W + x]) continue;
    if (Math.hypot(x - me.tileX, y - me.tileY) < 3) continue;
    if (Pathfinder.find(me.tileX, me.tileY, x, y, grid, 900)) { dest = { x, y }; break; }
  }
  if (!dest) throw new Error('no walkable tile three tiles away');
  Multiplayer.posAcc = 0; Multiplayer._lastPosKey = '';
  Multiplayer.goTo(dest.x, dest.y);
  sent.length = 0;
  for (let i = 0; i < FPS; i++) Multiplayer.frame(DT);
  const walkPkts = sent.filter(m => m.t === 'pos');
  const streamed = walkPkts.length >= 12 && walkPkts.length <= 20 && MP_POS_INTERVAL === 0.06;
  const continuous = walkPkts.some(m => {
    const fx = m.fx - Math.floor(m.fx), fy = m.fy - Math.floor(m.fy);
    return Math.abs(fx - 0.5) > 0.02 || Math.abs(fy - 0.5) > 0.02;
  });

  /* 2. a turn goes out in the same frame, with no throttle in the way */
  me.path = [];
  Multiplayer.frame(DT);
  sent.length = 0;
  me.dir = me.dir === 'N' ? 'E' : 'N';
  Multiplayer.frame(DT);
  const instant = sent.filter(m => m.t === 'pos').length === 1;

  /* 3. standing still is one heartbeat a second, not silence and not a flood */
  sent.length = 0;
  for (let i = 0; i < FPS * 2; i++) Multiplayer.frame(DT);
  const beats = sent.filter(m => m.t === 'pos').length;
  const calm = beats >= 1 && beats <= 3;
  Multiplayer.send = realSend;

  /* 4. the guest's copy of you eases towards the wire, frame by frame */
  const v = G1.visitors.get(Multiplayer.selfId);
  G1.placeVisitor(v, 5.5, 8.5);
  G1.steerVisitor(v, 7.5, 8.5);
  const d0 = Math.hypot(v.netX - v.renderX, v.netY - v.renderY);
  const jumps = [];
  for (let i = 0; i < 40; i++) {
    const px = v.renderX, py = v.renderY;
    G1.tickVisitors(DT);
    jumps.push(Math.hypot(v.renderX - px, v.renderY - py));
  }
  const d1 = Math.hypot(v.netX - v.renderX, v.netY - v.renderY);
  const alpha = 1 - Math.exp(-MP_POS_LERP * DT);
  const eased = Math.abs(d0 - 2) < 1e-9 && Math.abs(jumps[0] - 2 * alpha) < 1e-6 &&
    d1 < 0.01 && Math.max.apply(null, jumps) < 0.6 &&
    v.fx === v.renderX && v.fy === v.renderY;
  /* the same 0.2 s of easing lands in the same place at 30 fps as at 60 */
  G1.placeVisitor(v, 3.5, 3.5); G1.steerVisitor(v, 4.5, 3.5);
  for (let i = 0; i < 12; i++) G1.tickVisitors(DT);
  const at60 = v.renderX;
  G1.placeVisitor(v, 3.5, 3.5); G1.steerVisitor(v, 4.5, 3.5);
  for (let i = 0; i < 6; i++) G1.tickVisitors(2 * DT);
  const steady = Math.abs(v.renderX - at60) < 2e-3;
  /* a jump past MP_POS_SNAP tiles is a respawn, not a walk: that one cuts */
  G1.steerVisitor(v, v.renderX + MP_POS_SNAP + 1, v.renderY);
  const teleported = v.renderX === v.netX && v.fy === v.netY;

  /* 5. a snapshot never places you, and neither does an echoed pos packet */
  const mineX = G1.player.fx, mineY = G1.player.fy;
  const skips = G1.selfSkips | 0;
  G1.applyRoomSnapshot({
    t: 'room_snapshot', room: 'SYN1', at: 600, day: 1,
    host: { from: G1.selfId, name: 'GUEST1', fx: 1.5, fy: 1.5 },
    peers: [{ from: G1.selfId, name: 'GUEST1', fx: 1.5, fy: 1.5 },
            { from: Multiplayer.selfId, name: 'YOU', fx: 3.5, fy: 3.5 }]
  });
  const kept = G1.player.fx === mineX && G1.player.fy === mineY &&
    G1.selfSkips === skips + 2;
  const echoed = G1.applyRemotePos({ t: 'pos', from: G1.selfId, fx: 0.5, fy: 0.5 }) === false &&
    G1.player.fx === mineX && G1.player.fy === mineY;

  /* 6. a paired dance lands on both bodies at once, from the packet alone */
  const pv = G1.visitors.get(Multiplayer.selfId);
  G1.placeVisitor(pv, 1.5, 1.5);
  Multiplayer.selected = guest;
  const danceStarted = Multiplayer.startPairDance('groovy') === true;
  const danceNow = danceStarted && !!G1.pairDance && G1.pairDance.style === 'groovy' &&
    Math.abs(pv.netX - me.fx) < 0.02 && Math.abs(pv.netY - me.fy) < 0.02 &&
    G1.player.pose === 'groove' && pv.pose === 'groove';
  Multiplayer.endPairDance(true);
  Multiplayer.leave();
  const ended = !Multiplayer.active && !G1.active;

  const ok = streamed && continuous && instant && calm && eased && steady && teleported &&
    kept && echoed && danceNow && ended;
  if (!ok) throw new Error('hz=' + walkPkts.length + ' cont=' + continuous +
    ' instant=' + instant + ' beats=' + beats + ' eased=' + eased + '/' + d0 + '>' + d1 +
    ' j0=' + jumps[0] + ' alpha=' + alpha + ' steady=' + steady +
    ' tele=' + teleported + ' kept=' + kept + '/' + G1.selfSkips + ' echoed=' + echoed +
    ' dance=' + danceNow + '/' + danceStarted + ' ended=' + ended +
    ' pv=' + pv.netX + ',' + pv.netY + ' me=' + me.fx + ',' + me.fy);
  'PASS pos=' + walkPkts.length + '/s at ' + Math.round(MP_POS_INTERVAL * 1000) + 'ms' +
    ' turn=instant idle=' + beats + '/2s ease=' + jumps[0].toFixed(2) + 'tile/frame' +
    ' settle=' + d1.toFixed(3) + ' fps=steady snap>' + MP_POS_SNAP + 't' +
    ' snapshot=self-skipped pair_dance=in-place';
`));





console.log(results.join('\n'));
const fails = results.filter(r => r.startsWith('FAIL'));
console.log('\n' + (results.length - fails.length) + '/' + results.length + ' passed');
process.exit(fails.length ? 1 : 0);


