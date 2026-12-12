// Clicks through every demo scenario in a headless browser and saves screenshots to
// apps/web/.walkthrough/. Run it after UI changes:  npm run dev  (one terminal), then
// npm run walkthrough  (another). It resets the demo data first.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, sleep } from './browser.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const envFile = path.resolve(here, '../../../.env');
const env = fs.existsSync(envFile) ? fs.readFileSync(envFile, 'utf8') : '';
const URL = (env.match(/^WEB_URL=(.*)$/m)?.[1].trim() || 'http://localhost:5173').replace(/\/$/, '') + '/';
const shotsDir = path.resolve(here, '../.walkthrough');

const reset = await fetch(`${URL}api/demo/reset`, { method: 'POST' }).catch(() => null);
if (!reset?.ok) {
  console.error(`Lumnov is not running at ${URL}. Start it with: npm run dev`);
  process.exit(1);
}

const page = await launch({ shotsDir });
const citizen = '.pane--citizen';
const office = '.pane--officer';
const has = (scope, text) => `[...document.querySelectorAll('${scope} button')].some(b => b.textContent.includes('${text}'))`;

async function step(name, fn) {
  const t = Date.now();
  await fn();
  console.log(`ok  ${name} (${Date.now() - t} ms)`);
}

async function chooseVillage(codes) {
  for (let i = 0; i < codes.length; i += 1) {
    await page.waitFor(`document.querySelectorAll('${citizen} select')[${i}].querySelector('option[value="${codes[i]}"]')`);
    await page.set(`${citizen} .field:nth-of-type(${i + 1}) select`, codes[i]);
  }
}

async function consent() {
  await page.click('I agree', citizen);
  await page.click('Agree and continue', citizen);
}

try {
  await step('open the stage', async () => {
    await page.goto(URL);
    await page.waitFor(`document.querySelector('.choice')`);
    await page.eval('window.confirm = () => true');
    await page.shot('01-stage');
  });

  await step('Sophea signs in and consents; GDI confirms her identity', async () => {
    await page.click('Moves from her parents', citizen);
    await page.waitFor(`document.querySelector('#consent-title')`);
    await page.shot('02-consent');
    await consent();
    await page.waitFor(`document.querySelector('#home-title')`);
    await page.shot('03-current-home');
  });

  await step('she picks the new address and submits', async () => {
    await page.click('Choose new address', citizen);
    await chooseVillage(['12', '1204', '120401', '12040102']);
    await page.set(`${citizen} .field-row .field:nth-of-type(1) input`, '88');
    await page.set(`${citizen} .field-row .field:nth-of-type(2) input`, 'St. 289');
    await page.click('Review my move', citizen);
    await page.waitFor(`document.querySelector('${citizen} .move').textContent.includes('Phum 2')`);
    await page.shot('04-review');
    await page.click('Submit move', citizen);
    await page.waitFor(`document.querySelector('#status-title')`);
  });

  await step('the commune office approves; the registry is updated', async () => {
    await page.waitFor(has(office, 'Approve move'));
    await page.shot('05-submitted');
    await page.click('Approve move', office);
    await page.waitFor(`document.querySelector('${citizen} .outcome--seal')`, 20000);
    await sleep(2000);
    await page.shot('06-completed');
  });

  await step('new commune prints the residence book; she collects it', async () => {
    await page.click('Residence books', office);
    await page.waitFor(has(office, 'Mark printed'));
    await page.click('Mark printed', office);
    await page.waitFor(`document.querySelector('${citizen} .book--ready')`, 10000);
    await page.shot('07-book-ready');
    await page.click('Mark collected', office);
    await page.waitFor(`document.querySelector('${citizen}').textContent.includes('Residence book collected')`, 10000);
  });

  await step('old commune (Prey Veng) updates the family book', async () => {
    await page.set('.desk__who select', 'OFF-141001');
    await page.waitFor(has(office, 'Mark updated'));
    await page.shot('08-old-commune-books');
    await page.click('Mark updated', office);
    await page.waitFor(`document.querySelector('${citizen}').textContent.includes('Done.')`, 10000);
    await page.click('Incoming moves', office);
    await page.set('.desk__who select', 'OFF-120401');
    await page.waitFor(`document.querySelector('${office} .file')`);
  });

  await step('CamDX refuses an unknown system, and access after consent closed', async () => {
    await page.click('Unknown system', '.topbar');
    await page.waitFor(`document.querySelector('.toast__body')?.textContent.includes('421')`);
    await page.click('After consent closed', '.topbar');
    await page.waitFor(`document.querySelector('.toast__body')?.textContent.includes('403')`);
    await sleep(1800);
    await page.shot('09-refused');
  });

  await step('the CamDX log pages', async () => {
    await page.waitFor(`document.querySelector('.ledger .pager')`);
    const first = await page.eval(`document.querySelector('.ledger .crossing').textContent`);
    await page.click('Next', '.ledger .pager');
    await page.waitFor(`document.querySelector('.ledger .pager__status').textContent.includes('Page 2')`);
    const second = await page.eval(`document.querySelector('.ledger .crossing').textContent`);
    if (first === second) throw new Error('Page 2 shows the same rows as page 1');
    await page.click('Previous', '.ledger .pager');
  });

  await step('reset the demo', async () => {
    await page.click('Reset demo', '.topbar');
    await page.waitFor(`document.querySelector('.choice') && !document.querySelector('.inbox__item')`);
  });

  await step('a name typo is stopped at the identity check', async () => {
    await page.click('Name does not match', citizen);
    await consent();
    await page.waitFor(`document.querySelector('${citizen} .outcome--stamp')`);
    await page.shot('10-identity-mismatch');
    await page.click('Done', citizen);
  });

  await step('a household head names the next head; Tonle Basak approves', async () => {
    await page.click('Head of a family', citizen);
    await consent();
    await page.waitFor(`document.querySelector('${citizen} .fieldset')`);
    await page.click('MEAS Sreymom', `${citizen} .fieldset`);
    await page.shot('11-choose-new-head');
    await page.click('Choose new address', citizen);
    await chooseVillage(['12', '1201', '120101', '12010102']);
    await page.click('I own', citizen);
    await page.click('Review my move', citizen);
    await page.waitFor(`document.querySelector('${citizen} .move').textContent.includes('Tonle Basak')`);
    await page.click('Submit move', citizen);
    await page.waitFor(`document.querySelector('#status-title')`);
    await page.set('.desk__who select', 'OFF-120101');
    await page.waitFor(has(office, 'Approve move'));
    await page.click('Approve move', office);
    await page.waitFor(`document.querySelector('${citizen} .outcome--seal')`, 20000);
    await page.shot('12-head-moved');
  });

  await step('mobile: citizen and office views', async () => {
    await page.click('Reset demo', '.topbar');
    await page.waitFor(`document.querySelector('.choice')`);
    await page.size(390, 844, true);
    await page.goto(`${URL}#/citizen`);
    await page.waitFor(`document.querySelector('.choice')`);
    await page.shot('13-mobile-citizen', true);
    await page.goto(`${URL}#/officer`);
    await page.waitFor(`document.querySelector('.desk')`);
    await page.shot('14-mobile-office', true);
  });

  console.log(`\nAll steps passed. Screenshots: ${shotsDir}`);
} catch (err) {
  console.error(`\nFAILED: ${err.message}`);
  const notes = await page.eval(`[...document.querySelectorAll('[role=alert], .toast__body')].map((n) => n.textContent)`).catch(() => []);
  for (const note of notes) console.error(`  on screen: ${note}`);
  await page.shot('failure');
  process.exitCode = 1;
} finally {
  await page.close();
}
