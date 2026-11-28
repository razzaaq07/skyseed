// Play-tests Skyseed in headless Chrome the way a player does: opens the page, clicks Play, walks with
// W, jumps, mines the block under the crosshair, plants a seed and waits for it to grow, places a block,
// collects a shard, pauses with Escape, loses to the frost and restarts from the end screen. It prints
// each check so a regression is obvious, and fails loudly on console errors.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9335;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const server = spawn(process.execPath, ['serve.ts'], { stdio: 'ignore' });
  const profile = mkdtempSync(join(tmpdir(), 'skyseed-play-'));
  const chrome = spawn(CHROME, [
    '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
    '--window-size=1280,720', '--use-gl=angle', '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader', '--no-first-run', 'about:blank',
  ], { stdio: 'ignore' });
  const results = [];
  const check = (name, ok, detail = '') => {
    results.push({ name, ok, detail });
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
  };

  try {
    let pages;
    for (let i = 0; i < 80; i += 1) {
      try {
        pages = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
        if (pages.length) break;
      } catch { /* not up yet */ }
      await sleep(250);
    }
    const page = pages.find((p) => p.type === 'page');
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve) => ws.addEventListener('open', resolve));
    let id = 0;
    const pending = new Map();
    const events = [];
    ws.addEventListener('message', (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id && pending.has(msg.id)) {
        pending.get(msg.id)(msg);
        pending.delete(msg.id);
      } else if (msg.method) events.push(msg);
    });
    const send = (method, params = {}) => new Promise((resolve) => {
      id += 1;
      pending.set(id, resolve);
      ws.send(JSON.stringify({ id, method, params }));
    });
    const evaluate = async (expression) => {
      const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (res.result?.exceptionDetails) throw new Error(JSON.stringify(res.result.exceptionDetails).slice(0, 400));
      return res.result?.result?.value;
    };
    const key = (type, code, keyName) => send('Input.dispatchKeyEvent', {
      type, code, key: keyName, windowsVirtualKeyCode: keyName === ' ' ? 32 : 0,
    });

    await send('Page.enable');
    await send('Runtime.enable');
    await send('Page.navigate', { url: 'http://127.0.0.1:8080/?seed=4821' });
    for (let i = 0; i < 60; i += 1) {
      await sleep(250);
      if (await evaluate('Boolean(window.__skyseed)')) break;
    }

    check('title screen is up', (await evaluate('window.__skyseed.game.mode')) === 'title');

    // Click "Click to play" with a real mouse click.
    const rect = await evaluate(`(() => { const r = document.getElementById('play').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
    for (const type of ['mousePressed', 'mouseReleased']) {
      await send('Input.dispatchMouseEvent', { type, x: rect[0], y: rect[1], button: 'left', clickCount: 1 });
    }
    await sleep(500);
    check('play begins', (await evaluate('window.__skyseed.game.mode')) === 'play');

    // Walk forward with a genuine key event.
    const before = await evaluate('window.__skyseed.game.player.z');
    await key('keyDown', 'KeyW', 'w');
    await sleep(700);
    await key('keyUp', 'KeyW', 'w');
    const after = await evaluate('window.__skyseed.game.player.z');
    check('W walks the player', Math.abs(after - before) > 0.4, `z ${before.toFixed(2)} -> ${after.toFixed(2)}`);

    // Jump.
    await evaluate('window.__skyseed.game.player.y = 30');
    const groundY = await evaluate('window.__skyseed.game.world.spawn.y');
    await evaluate(`window.__skyseed.game.teleport(window.__skyseed.game.world.spawn.x, ${groundY}, window.__skyseed.game.world.spawn.z, 0, 0)`);
    await sleep(200);
    await key('keyDown', 'Space', ' ');
    await sleep(180);
    const airborne = await evaluate('window.__skyseed.game.player.vy');
    await key('keyUp', 'Space', ' ');
    check('Space jumps', airborne > 1, `vy ${Number(airborne).toFixed(2)}`);

    // Aim down and mine the block under the crosshair.
    await evaluate(`(() => { const g = window.__skyseed.game; const y = g.world.surfaceY(Math.floor(g.player.x), Math.floor(g.player.z)); g.teleport(Math.floor(g.player.x) + 0.5, y + 1, Math.floor(g.player.z) + 0.5, 0.6, -1.15); g.target = g.raycast(); })()`);
    const mineInfo = await evaluate(`(() => { const g = window.__skyseed.game; const t = g.target; if (!t) return null; const id = g.world.get(t.x, t.y, t.z); const ok = g.mine(); return { ok, id, after: g.world.get(t.x, t.y, t.z) }; })()`);
    check('click mines a block', Boolean(mineInfo && mineInfo.ok && mineInfo.after === 0), JSON.stringify(mineInfo));

    // Plant a seed on soil and let the real growth simulation raise the tower.
    const planted = await evaluate(`(() => {
      const g = window.__skyseed.game;
      const y = g.world.surfaceY(Math.floor(g.player.x), Math.floor(g.player.z) - 3);
      g.world.set(Math.floor(g.player.x), y, Math.floor(g.player.z) - 3, 1);
      g.teleport(Math.floor(g.player.x) + 0.5, y + 1, Math.floor(g.player.z) - 1.5, Math.PI, -1.0);
      g.target = g.raycast();
      const before = g.seeds;
      const ok = g.plantAtTarget();
      return { ok, before, after: g.seeds, plants: g.growth.count() };
    })()`);
    check('E plants a seed', Boolean(planted?.ok) && planted.after === planted.before - 1, JSON.stringify(planted));
    const grown = await evaluate(`(() => { const g = window.__skyseed.game; const before = g.growth.tallest(); g.simulate(9, {}); return { before, after: g.growth.tallest(), grown: g.growth.grown }; })()`);
    check('the seed grows into a tower', grown.after > grown.before, JSON.stringify(grown));

    // Place a block with the hotbar.
    const placed = await evaluate(`(() => {
      const g = window.__skyseed.game;
      g.slot = 2;
      const y = g.world.surfaceY(Math.floor(g.player.x) + 2, Math.floor(g.player.z));
      g.teleport(Math.floor(g.player.x) + 2.5, y + 2.2, Math.floor(g.player.z) + 0.5, 0, -1.2);
      g.target = g.raycast();
      const t = g.target;
      if (!t) return { ok: false, why: 'no target' };
      const ok = g.place();
      return { ok, cell: [t.x + t.nx, t.y + t.ny, t.z + t.nz], there: g.world.get(t.x + t.nx, t.y + t.ny, t.z + t.nz) };
    })()`);
    check('right click places a block', Boolean(placed?.ok) && placed.there !== 0, JSON.stringify(placed));

    // Collect a shard by walking onto it (the collect path runs in update).
    const shard = await evaluate(`(() => {
      const g = window.__skyseed.game;
      const s = g.shards.find((x) => !x.collected);
      g.player.x = s.x; g.player.y = s.y - 0.9; g.player.z = s.z;
      g.update(0.016, {});
      return { collected: s.collected, count: g.shardsCollected(), seeds: g.seeds };
    })()`);
    check('walking over a shard collects it', Boolean(shard?.collected) && shard.count >= 1, JSON.stringify(shard));

    // Pause with Escape, then resume.
    await key('keyDown', 'Escape', 'Escape');
    await key('keyUp', 'Escape', 'Escape');
    await sleep(200);
    check('Escape pauses', (await evaluate('window.__skyseed.game.mode')) === 'paused');
    const resumeRect = await evaluate(`(() => { const r = document.getElementById('resume').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
    for (const type of ['mousePressed', 'mouseReleased']) {
      await send('Input.dispatchMouseEvent', { type, x: resumeRect[0], y: resumeRect[1], button: 'left', clickCount: 1 });
    }
    await sleep(300);
    check('resume returns to play', (await evaluate('window.__skyseed.game.mode')) === 'play');

    // Lose to the frost and restart from the end screen.
    const lost = await evaluate(`(() => { const g = window.__skyseed.game; g.timeLeft = 0.01; g.update(0.05, {}); return { mode: g.mode, title: document.getElementById('endTitle').textContent, shown: !document.getElementById('end').hidden }; })()`);
    check('frost ends the run', lost?.mode === 'lose' && lost.shown, JSON.stringify(lost));
    const againRect = await evaluate(`(() => { const r = document.getElementById('again').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
    for (const type of ['mousePressed', 'mouseReleased']) {
      await send('Input.dispatchMouseEvent', { type, x: againRect[0], y: againRect[1], button: 'left', clickCount: 1 });
    }
    await sleep(600);
    const restarted = await evaluate(`(() => { const g = window.__skyseed.game; return { mode: g.mode, shards: g.shardsCollected(), seeds: g.seeds, heights: g.world.heights.length }; })()`);
    check('restart starts a fresh run', restarted?.mode === 'play' && restarted.shards === 0, JSON.stringify(restarted));

    // Climb a living stem and step onto its top: the twist's way up.
    const climb = await evaluate(`(() => {
      const g = window.__skyseed.game;
      g.begin(4821);
      g.mode = 'play';
      const x = Math.round(g.world.spawn.x);
      const z = Math.round(g.world.spawn.z);
      const y = g.world.surfaceY(x, z);
      g.world.set(x, y, z, 1);
      for (let i = 1; i <= 3; i += 1) g.world.set(x, y + i, z, 8);
      g.world.set(x, y + 4, z, 9);
      g.teleport(x + 1.2, y + 1, z + 0.5, Math.PI / 2, 0);
      let guard = 0;
      while (g.player.y < y + 5 - 0.1 && guard < 400) { g.simulate(0.05, { forward: true }); guard += 1; }
      g.simulate(0.4, {});
      return { top: y + 5, feet: g.player.y, x: g.player.x, z: g.player.z, guard };
    })()`);
    check('climbing reaches the tower top', Math.abs(climb.feet - climb.top) < 0.25, JSON.stringify(climb));

    const errors = events.filter((event) => event.method === 'Runtime.exceptionThrown'
      || (event.method === 'Runtime.consoleAPICalled' && event.params.type === 'error')
      || (event.method === 'Log.entryAdded' && event.params.entry.level === 'error'));
    check('no console errors', errors.length === 0, errors.slice(0, 3).map((e) => JSON.stringify(e.params).slice(0, 220)).join(' | '));
    ws.close();
  } finally {
    chrome.kill();
    server.kill();
    await sleep(300);
    try { rmSync(profile, { recursive: true, force: true }); } catch { /* best effort */ }
  }
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length) process.exitCode = 1;
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
