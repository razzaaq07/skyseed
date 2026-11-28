// Takes Skyseed's screenshots from the real game in headless Chrome, through the DevTools protocol:
// it starts the static server, opens each ?shot= scene, waits for the game to say it has rendered,
// and saves a JPEG of the 1280x720 canvas. No mock-ups, no image editing.
//
//   node tools/shoot.mjs            # writes screenshots/*.jpg
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 9333;
const BASE = 'http://127.0.0.1:8080/';

const SHOTS = [
  { file: 'screenshots/1-title.jpg', query: '?shot=title&seed=4821', quality: 90 },
  { file: 'screenshots/2-play.jpg', query: '?shot=play&seed=4821', quality: 90 },
  { file: 'screenshots/3-crystal.jpg', query: '?shot=crystal&seed=4821', quality: 90 },
  { file: 'screenshots/4-end.jpg', query: '?shot=end&seed=4821', quality: 88 },
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(url, timeout = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    try {
      const res = await fetch(url);
      if (res.ok) return await res.json();
    } catch {
      // not up yet
    }
    await sleep(200);
  }
  throw new Error(`timed out waiting for ${url}`);
}

class Cdp {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.id = 0;
    this.pending = new Map();
    this.events = [];
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve);
      this.ws.addEventListener('error', reject);
    });
    this.ws.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.id && this.pending.has(message.id)) {
        const { resolve, reject } = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) reject(new Error(JSON.stringify(message.error)));
        else resolve(message.result);
      } else if (message.method) {
        this.events.push(message);
      }
    });
  }

  send(method, params = {}) {
    this.id += 1;
    const id = this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    this.ws.close();
  }
}

async function main() {
  mkdirSync('screenshots', { recursive: true });
  const server = spawn(process.execPath, ['serve.ts'], { stdio: 'ignore' });
  const profile = mkdtempSync(join(tmpdir(), 'skyseed-chrome-'));
  const chrome = spawn(CHROME, [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profile}`,
    '--window-size=1280,720',
    '--hide-scrollbars',
    '--force-device-scale-factor=1',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--no-first-run',
    '--no-default-browser-check',
    'about:blank',
  ], { stdio: 'ignore' });

  try {
    await waitFor(`http://127.0.0.1:${PORT}/json/version`);
    await sleep(500);
    const pages = await waitFor(`http://127.0.0.1:${PORT}/json/list`);
    const page = pages.find((p) => p.type === 'page');
    if (!page) throw new Error('no page target in Chrome');
    const cdp = new Cdp(page.webSocketDebuggerUrl);
    await cdp.ready;
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Log.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });

    for (const shot of SHOTS) {
      await cdp.send('Page.navigate', { url: BASE + shot.query });
      const start = Date.now();
      let ready = false;
      while (Date.now() - start < 30000) {
        await sleep(300);
        const { result } = await cdp.send('Runtime.evaluate', {
          expression: 'window.__shotReady === true',
          returnByValue: true,
        });
        if (result.value === true) {
          ready = true;
          break;
        }
      }
      if (!ready) throw new Error(`scene ${shot.query} never became ready`);
      await sleep(400);
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: shot.quality });
      const bytes = Buffer.from(data, 'base64');
      writeFileSync(shot.file, bytes);
      console.log(`${shot.file}: ${(bytes.length / 1024).toFixed(1)} KiB`);
    }

    const errors = cdp.events.filter((event) => {
      if (event.method === 'Runtime.exceptionThrown') return true;
      if (event.method === 'Runtime.consoleAPICalled' && event.params.type === 'error') return true;
      if (event.method === 'Log.entryAdded' && event.params.entry.level === 'error') return true;
      return false;
    });
    if (errors.length) {
      console.log('--- console errors ---');
      for (const error of errors.slice(0, 20)) console.log(JSON.stringify(error.params).slice(0, 600));
    } else {
      console.log('no console errors');
    }
    cdp.close();
  } finally {
    chrome.kill();
    server.kill();
    await sleep(300);
    try {
      rmSync(profile, { recursive: true, force: true });
    } catch {
      // profile cleanup is best effort
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
