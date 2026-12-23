/**
 * Opens the built site in a real browser and uses it.
 *   npm run build && npm i --no-save playwright && node tests/browser.mjs
 * Add part of a scenario's name to run only that one.
 */
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../dist', import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
const server = createServer(async (q, r) => {
  // Served from a sub-path, as on GitHub Pages.
  const path = decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/^\/universe-timeline/, '');
  try {
    const f = join(root, path === '/' || path === '' ? 'index.html' : path);
    r.writeHead(200, { 'content-type': types[extname(f)] ?? 'application/octet-stream' }).end(await readFile(f));
  } catch {
    r.writeHead(404).end();
  }
}).listen(0);
await new Promise((f) => server.once('listening', f));
const base = `http://localhost:${server.address().port}/universe-timeline/`;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

// Every page draws in 3D without a graphics card here, so only a couple run at a time.
const check = (name, options, run) => async () => {
  if (process.argv[2] && !name.includes(process.argv[2])) return;
  const context = await browser.newContext({ locale: 'en-GB', viewport: { width: 1280, height: 800 }, ...options });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('response', (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`));
  page.setDefaultTimeout(30000);
  try {
    await run(page, context);
  } catch (e) {
    const seen = await page.evaluate(() => ({ url: location.href, year: document.querySelector('.heading .year')?.textContent, text: document.body.innerText.slice(0, 160) })).catch(() => null);
    throw new Error(`${name}: ${e.message}\nseen: ${JSON.stringify(seen)}\nproblems: ${JSON.stringify(problems)}`, { cause: e });
  }
  assert.deepEqual(problems, [], name);
  await context.close();
  console.log('ok', name);
};
const year = (p) => p.locator('.heading .year').innerText().then(Number);
const at = async (p, y, seed = 'SOL-2200') => {
  await p.goto(`${base}#seed=${seed}&year=${y}`);
  await p.waitForFunction((x) => document.querySelector('.heading .year')?.textContent === String(x), y);
  await p.locator('.stage canvas').waitFor();
};

const jobs = [
  check('opens with a growing galaxy and can be skipped', {}, async (p) => {
    await p.goto(base);
    await p.getByRole('button', { name: 'Skip to now' }).click();
    await p.waitForFunction(() => +document.querySelector('.heading .year').textContent >= 2800);
    assert.equal(await p.getByRole('button', { name: 'Pause', exact: true }).count(), 1);
    assert.ok(await p.locator('.stage canvas').count());
  }),
  check('restores a link and moves through time', {}, async (p) => {
    await at(p, 2650);
    assert.equal(await year(p), 2650);
    await p.keyboard.press('ArrowLeft');
    await p.waitForFunction(() => document.querySelector('.heading .year').textContent === '2640');
    const strip = await p.locator('.strip').boundingBox();
    await p.mouse.click(strip.x + strip.width / 3, strip.y + 60);
    await p.waitForFunction(() => +document.querySelector('.heading .year').textContent < 2400);
    await p.waitForFunction(() => /year=2(2|3)\d\d/.test(location.hash));
  }),
  check('splits history, compares it, and remembers both', {}, async (p) => {
    await at(p, 2700);
    for (let i = 0; i < 20; i++) await p.keyboard.press('ArrowLeft');
    await p.waitForFunction(() => document.querySelector('.heading .year').textContent === '2500');
    await p.getByRole('tab', { name: 'Powers' }).click();
    await p.locator('.power').nth(1).click();
    await p.getByRole('button', { name: /Grant a golden age/ }).click();
    await p.getByText(/You grant/).first().waitFor();
    await p.locator('.back').click();
    await p.getByRole('tab', { name: /Timelines/ }).click();
    assert.equal(await p.locator('.line').count(), 2);
    await p.locator('.latest').click();
    await p.getByText(/things have happened that never happened/).waitFor();
    await p.reload();
    await p.getByRole('tab', { name: /Timelines/ }).click();
    assert.equal(await p.locator('.line').count(), 2);
  }),
  check('traces the causes of an event', {}, async (p) => {
    await at(p, 2700);
    // Find something in the chronicle with a story behind it.
    const rows = p.locator('.chron .row');
    const n = await rows.count();
    let found = false;
    for (let i = n - 1; i >= 0 && !found; i--) {
      await rows.nth(i).click();
      found = (await p.locator('.thread li').count()) > 2;
      if (!found) await p.locator('.back').click();
    }
    assert.ok(found);
    await p.getByRole('button', { name: 'Trace the causes' }).click();
    await p.waitForFunction(() => [...document.querySelectorAll('.node')].filter((x) => x.style.display !== 'none').length > 2);
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => [...document.querySelectorAll('.node')].every((x) => x.style.display === 'none'));
  }),
  check('saves to a file, opens it again, and accepts files from version 1', {}, async (p) => {
    await at(p, 2480, 'file test');
    await p.getByRole('tab', { name: 'Timelines' }).click();
    const [file] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Save to file' }).click()]);
    const saved = await readFile(await file.path());
    await at(p, 2300, 'something else');
    await p.reload();
    await p.getByRole('tab', { name: 'Timelines' }).click();
    const input = p.locator('.lines input[type=file]');
    await input.setInputFiles({ name: 'a.json', mimeType: 'application/json', buffer: saved });
    await p.waitForFunction(() => document.querySelector('.heading .year').textContent === '2480' && /seed=file/.test(location.hash));
    const old = { version: 1, seed: 'SOL-2200', settings: { systemCount: 100, factionCount: 6, temperament: 'calm' }, systems: [{}], factions: [{}] };
    await input.setInputFiles({ name: 'old.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(old)) });
    await p.waitForFunction(() => /stars=100/.test(location.hash) && /mood=calm/.test(location.hash));
    await input.setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') });
    await p.getByText('This is not a timeline file.').waitFor();
  }),
  check('opens the closer details: people, rulers, worlds, wars and faiths', {}, async (p) => {
    await at(p, 2790);
    await p.getByRole('tab', { name: 'Powers' }).click();
    assert.ok((await p.locator('.power .emblem').count()) > 4);
    await p.locator('.power').first().click();
    await p.getByRole('heading', { name: 'The people' }).waitFor();
    assert.ok((await p.locator('.reigns li').count()) > 2);
    await p.locator('.facts button', { hasText: 'Way of' }).click();
    await p.locator('.faith-card blockquote').waitFor();
    await p.locator('.faith-card .facts button').first().click();
    const worlds = p.locator('.world');
    assert.ok((await worlds.count()) >= 3);
    const before = await p.locator('.worlds p').innerText();
    await worlds.first().click();
    assert.notEqual(await p.locator('.worlds p').innerText(), before);
    while (await p.locator('.back').count()) await p.locator('.back').click();
    await p.getByRole('tab', { name: 'Chronicle' }).click();
    await p.locator('.chron .row.k-peace').last().click();
    await p.getByRole('heading', { name: 'How the war went' }).waitFor();
    assert.ok((await p.locator('.front g').count()) > 0);
  }),
  check('goes from a star down to one of its worlds and back out', {}, async (p) => {
    await at(p, 2790);
    const where = () => p.locator('.where').innerText().then((t) => t.split(/\s*\n\s*/).filter(Boolean));
    await p.getByRole('tab', { name: 'Powers' }).click();
    await p.locator('.power').first().click();
    // The capital's card leads into its system.
    await p.locator('dt', { hasText: /^Capital$/ }).locator('xpath=following-sibling::dd//button').click();
    await p.getByRole('button', { name: 'Enter this system' }).click();
    await p.waitForFunction(() => document.querySelectorAll('.where > *').length === 3);
    await p.waitForFunction(() => [...document.querySelectorAll('.tag.system')].filter((x) => x.style.display !== 'none').length >= 2);
    await p.locator('.world').first().click();
    await p.waitForFunction(() => document.querySelectorAll('.where > *').length === 4);
    assert.match((await where()).at(-1), / I$/);
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => document.querySelectorAll('.where > *').length === 3);
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => document.querySelectorAll('.where > *').length === 2);
  }),
  check('visits another galaxy and remembers what was changed there', {}, async (p) => {
    await at(p, 2500);
    await p.getByRole('button', { name: 'Universe', exact: true }).first().click();
    await p.locator('.galaxy').first().waitFor();
    assert.equal(await p.locator('.galaxy').count(), 13);
    await p.waitForFunction(() => [...document.querySelectorAll('.galaxy small')].every((x) => !/written/.test(x.textContent)));
    const name = await p.locator('.galaxy b').nth(2).innerText();
    await p.locator('.galaxy').nth(2).click();
    await p.waitForFunction(() => /seed=SOL-2200%7E2/.test(location.hash));
    assert.match(await p.locator('.where').innerText(), new RegExp(name));
    assert.equal(await year(p), 2500);
    await p.getByRole('tab', { name: 'Powers' }).click();
    await p.locator('.power').first().click();
    await p.getByRole('button', { name: /Grant a golden age/ }).click();
    await p.getByText(/You grant/).first().waitFor();
    await p.locator('.back').click();
    // Home again, then reload: what was done to the other galaxy still holds.
    await p.keyboard.press('u');
    await p.locator('.galaxy').first().waitFor();
    await p.locator('.galaxy').first().click();
    await p.waitForFunction(() => /seed=SOL-2200&/.test(location.hash));
    await p.reload();
    await p.getByRole('button', { name: 'Universe', exact: true }).first().click();
    await p.locator('.galaxy').nth(2).waitFor();
    await p.locator('.galaxy').nth(2).click();
    await p.waitForFunction(() => /seed=SOL-2200%7E2.*acts=\d+\.golden/.test(location.hash));
  }),
  check('draws the wall chart and saves it', {}, async (p) => {
    await at(p, 2600);
    await p.getByRole('button', { name: 'Wall chart' }).click();
    const [file] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Download as image' }).click()]);
    assert.match(file.suggestedFilename(), /SOL-2200-2600\.png/);
  }),
  check('works on a phone, in Turkish, without sideways scrolling', { locale: 'tr-TR', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, async (p) => {
    await at(p, 2600);
    await p.getByRole('tab', { name: 'Güçler' }).tap();
    await p.locator('.power').first().tap();
    await p.getByText('Müdahale et').waitFor();
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.equal(await p.evaluate(() => document.documentElement.lang), 'tr');
  }),
  check('keeps every control in reach on laptops', { locale: 'tr-TR', viewport: { width: 1366, height: 768 } }, async (p) => {
    await at(p, 2600);
    for (const width of [1366, 1280, 1024]) {
      await p.setViewportSize({ width, height: 768 });
      const [bar, last] = [await p.locator('.toolbar').boundingBox(), await p.getByRole('button', { name: 'Duvar haritası' }).boundingBox()];
      assert.ok(last.x >= bar.x && last.x + last.width <= bar.x + bar.width + 1, `the wall chart button is cut off at ${width}`);
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `sideways scrolling at ${width}`);
      if (width >= 1280) assert.ok((await p.locator('.toolbar .pills').last().boundingBox().then((x) => x.x + x.width)) <= last.x, `controls are hidden behind the wall chart button at ${width}`);
    }
  }),
  check('respects reduced motion', { reducedMotion: 'reduce' }, async (p) => {
    await p.goto(base);
    await p.waitForFunction(() => document.querySelector('.heading .year').textContent === '2800');
    assert.equal(await p.getByRole('button', { name: 'Skip to now' }).count(), 0);
    await p.keyboard.press('u');
    await p.waitForFunction(() => document.querySelectorAll('.galaxy').length === 13 && [...document.querySelectorAll('.galaxy small')].every((x) => !/written/.test(x.textContent)));
  }),
];
const results = [];
const next = async () => {
  for (let job = jobs.shift(); job; job = jobs.shift()) results.push(...(await Promise.allSettled([job()])));
};
await Promise.all([next(), next()]);
await browser.close();
server.close();
const failed = results.filter((r) => r.status === 'rejected');
for (const f of failed) console.error(f.reason);
process.exit(failed.length ? 1 : 0);
