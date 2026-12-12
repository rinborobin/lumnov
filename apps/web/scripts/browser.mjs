// Minimal headless-browser driver over the Chrome DevTools Protocol. No dependencies: uses Node's
// built-in fetch and WebSocket (Node 22+) and an installed Edge or Chrome.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CANDIDATES = {
  win32: [
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    `${process.env.LOCALAPPDATA}/Google/Chrome/Application/chrome.exe`,
  ],
  darwin: [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
  ],
  linux: ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge'],
};
const PORT = 9333;
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function launch({ width = 1440, height = 900, shotsDir }) {
  const executable = process.env.BROWSER_PATH ?? (CANDIDATES[process.platform] ?? []).find((p) => fs.existsSync(p));
  if (!executable) throw new Error('No Edge or Chrome found. Set BROWSER_PATH to a Chromium-based browser.');
  const profile = path.join(os.tmpdir(), 'lumnov-walkthrough-profile');
  const proc = spawn(executable, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run', 'about:blank'], {
    stdio: 'ignore',
  });

  let target;
  for (let i = 0; i < 150 && !target; i += 1) {
    await sleep(200);
    try {
      target = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((t) => t.type === 'page');
    } catch {}
  }
  if (!target) throw new Error(`The browser did not start: ${executable}`);

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r, { once: true }));
  let seq = 0;
  const pending = new Map();
  ws.addEventListener('message', (e) => {
    const msg = JSON.parse(e.data);
    pending.get(msg.id)?.(msg);
    pending.delete(msg.id);
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, (msg) => (msg.error ? reject(new Error(`${method}: ${msg.error.message}`)) : resolve(msg.result)));
      ws.send(JSON.stringify({ id, method, params }));
    });

  const page = {
    async size(w, h, mobile = false) {
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
    },
    async goto(url) {
      await send('Page.navigate', { url });
      await page.waitFor('document.readyState === "complete"');
      await sleep(400);
    },
    async eval(expression) {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    },
    async waitFor(expression, timeout = 15000) {
      const end = Date.now() + timeout;
      while (Date.now() < end) {
        try {
          if (await page.eval(`Boolean(${expression})`)) return;
        } catch {}
        await sleep(150);
      }
      throw new Error(`Timed out waiting for: ${expression}`);
    },
    // Click the first enabled button, link or label containing `text`, inside `scope`.
    async click(text, scope = 'body') {
      const ok = await page.eval(`(() => {
        const el = [...document.querySelector(${JSON.stringify(scope)}).querySelectorAll('button, a, label')]
          .find((b) => b.textContent.includes(${JSON.stringify(text)}) && !b.disabled);
        if (!el) return false; el.click(); return true; })()`);
      if (!ok) throw new Error(`No enabled button or link with text: ${text}`);
      await sleep(150);
    },
    // Set a React-controlled <select>, <input> or <textarea>.
    async set(selector, value) {
      const ok = await page.eval(`(() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        if (!el) return false;
        const proto = { SELECT: HTMLSelectElement, TEXTAREA: HTMLTextAreaElement }[el.tagName] ?? HTMLInputElement;
        Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(el, ${JSON.stringify(value)});
        el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
        return true; })()`);
      if (!ok) throw new Error(`No element: ${selector}`);
      await sleep(150);
    },
    async shot(name, fullPage = false) {
      let clip;
      if (fullPage) {
        const { contentSize } = await send('Page.getLayoutMetrics');
        clip = { x: 0, y: 0, width: contentSize.width, height: contentSize.height, scale: 1 };
      }
      const { data } = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: fullPage, clip });
      fs.mkdirSync(shotsDir, { recursive: true });
      fs.writeFileSync(path.join(shotsDir, `${name}.png`), Buffer.from(data, 'base64'));
    },
    async close() {
      ws.close();
      proc.kill();
    },
  };

  await send('Page.enable');
  await page.size(width, height);
  return page;
}
