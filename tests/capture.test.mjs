import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const dir = fileURLToPath(new URL('../dist/chrome-mv3', import.meta.url));
const fixture = `<!doctype html>
<link rel="stylesheet" href="https://cdn.test/remote.css">
<style>
  :root { --primary:#f97316; --radius:12px; --tracking-id:123; font-size:24px }
  html > div {display:none !important}
  body {background:#f4f4f5; color:#09090b; font:16px/24px Georgia}
  main {max-width:600px}
  section {display:grid; grid-template-columns:1fr 1fr; gap:16px}
  article {border:2px solid #09090b; border-radius:var(--radius); padding:16px;
    backdrop-filter:blur(7px); background:radial-gradient(#ddd 1px,transparent 1px) 0 0/10px 10px}
  .cta {display:inline-block; padding:12px; background:var(--primary); border-radius:8px;
    color:#fff;box-shadow:3px 3px 0 #09090b}
  .cta::before {content:"+";margin-right:4px}
  .cta:hover {transform:translateY(1px)}
  @media (min-width:700px){.cta:focus {outline:2px solid blue}}
  input {border-radius:4px}
  .tile {position:relative; height:70px}
  .tile > a {position:absolute; inset:0}
  .invisible {opacity:0}
  .invisible div {background:#AA00FF;height:400px}
</style>
<header><nav>Catalog</nav></header>
<main><h1>Products</h1>
<section><article>Design <input type="password" value="not-in-export"></article>
<div><a href="#clicked" role="button" data-track="not-in-export" class="cta">Details
<svg width="12" height="12"><path stroke="black" d="M0 0L8 8"/></svg></a></div></section>
<div class="tile"><a href="#clicked"></a><h2>Watch banner</h2><video muted loop></video></div>
<div class="invisible"><div>Hidden</div></div><div id="widget"></div></main><footer>End</footer>`;

test('MV3 action, DNA, capture, clipboard and cleanup', async t => {
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium', headless: true, viewport: { width: 1120, height: 760 },
    args: [`--disable-extensions-except=${dir}`, `--load-extension=${dir}`, '--enable-unsafe-extension-debugging'],
  });
  t.after(() => context.close());
  const page = context.pages()[0];
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  await page.route('**/*', route => route.request().url().includes('cdn.test')
    ? route.fulfill({ contentType: 'text/css', body: ':root { --remote:#dfdfdf }' })
    : route.fulfill({ contentType: 'text/html', body: fixture, headers: {
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline' https://cdn.test; require-trusted-types-for 'script'",
    } }));
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
  const id = await worker.evaluate(() => chrome.runtime.id);
  const cdp = await context.newCDPSession(page);
  let world;
  cdp.on('Runtime.executionContextCreated', ({ context }) => {
    if (context.origin.includes(id)) world = context.id;
  });
  cdp.on('Runtime.exceptionThrown', ({ exceptionDetails }) => errors.push(exceptionDetails.exception?.description));
  await cdp.send('Runtime.enable');
  await page.goto('https://fixture.test/');
  await page.evaluate(() => {
    const shadow = document.querySelector('#widget').attachShadow({ mode: 'open' });
    const style = new CSSStyleSheet();
    style.replaceSync('button {background:#13e0ac} button:focus-visible {outline:2px solid red}');
    shadow.adoptedStyleSheets = [style];
    const button = document.createElement('button');
    button.textContent = 'In shadow';
    shadow.append(button);
  });
  const browser = await context.browser().newBrowserCDPSession();
  const { targetInfos: [tab] } = await browser.send('Target.getTargets', { filter: [{ type: 'tab' }] });
  const toggle = () => browser.send('Extensions.triggerAction', { id, targetId: tab.targetId });
  const hud = page.locator('aside.hud');
  const preview = hud.locator('textarea');
  await toggle();
  await hud.waitFor().catch(err => { throw new Error(`${err.message} ${errors.join('\n')}`); });
  if (await hud.getAttribute('lang') === 'en') await hud.getByText('EN', { exact: true }).click();
  await page.getByText('Дизайн-система').waitFor();
  await hud.locator('.summary').waitFor();
  const dna = await preview.inputValue();
  for (const expected of ['background-primary: #F4F4F5', 'accent-cta: #F97316', '#13E0AC', '--primary:#f97316',
    'CSSOM unavailable for 1', 'radius/button: 8px', 'radius/input: 4px', 'type/h1',
    'blur(7px)', 'radial-gradient', 'hard shadow:', 'max-width:600px', '2 cols', 'gap:16px']) {
    assert.ok(dna.includes(expected), `Missing ${expected}\n${dna}`);
  }
  assert.doesNotMatch(dna, /#AA00FF|tracking-id|Captured Components|not-in-export|text-muted: #FFFFFF|background-secondary: #F97316/);
  assert.match(dna, /radius\/card: .*12px/);
  assert.equal(await hud.evaluate(el => getComputedStyle(el).display), 'flex');
  await hud.getByRole('button', { name: 'Тёмная тема' }).click();
  assert.equal(await hud.getAttribute('data-theme'), 'dark');
  await hud.getByText('Sniper Mode').click();
  await page.locator('.cta').hover();
  await page.locator('.target-label').waitFor();
  await page.locator('.cta').click({ position: { x: 16, y: 10 } });
  assert.equal(new URL(page.url()).hash, '');
  await page.getByText('In shadow').click();
  await page.locator('.tile > a').click();
  await page.locator('article').click({ position: { x: 5, y: 5 } });
  assert.equal(await hud.locator('li').count(), 4);
  const prompt = await preview.inputValue();
  assert.match(prompt, /## 3\. Captured Components/);
  for (const text of ['<path', '::before', 'content:"+"', '.cta:hover', '.cta:focus', 'button:focus-visible', 'Watch banner', '<video']) {
    assert.ok(prompt.includes(text), `Missing ${text}`);
  }
  assert.doesNotMatch(prompt, /data-track|not-in-export/);
  await hud.locator('li button').first().click();
  assert.equal(await hud.locator('li').count(), 3);
  assert.ok(world);
  // Observe writes in the isolated test world, never replace the user's clipboard.
  const evaluate = async expression => (await cdp.send('Runtime.evaluate', { contextId: world, expression })).result.value;
  await evaluate('navigator.clipboard.writeText = async text => { globalThis.copied = text }; true');
  await hud.getByText('КОПИРОВАТЬ ДЛЯ AI').click();
  await hud.getByText('СКОПИРОВАНО!').waitFor();
  assert.equal(await evaluate('globalThis.copied'), await preview.inputValue());
  await page.keyboard.press('Escape');
  await page.locator('.cta').click();
  assert.equal(new URL(page.url()).hash, '#clicked');
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 375, height: 620 });
  assert.ok(await hud.evaluate(el => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().left >= 0));
  await hud.getByRole('button', { name: 'Закрыть' }).click();
  await hud.waitFor({ state: 'detached' });
  await page.setViewportSize({ width: 1120, height: 760 });
  await page.evaluate(() => { location.hash = '#closed'; });
  await page.locator('.cta').click();
  assert.equal(new URL(page.url()).hash, '#clicked');
  await toggle();
  await hud.waitFor();
  await hud.getByText('RU', { exact: true }).click();
  await hud.getByText('Design system', { exact: true }).waitFor();
  assert.equal(await hud.getAttribute('lang'), 'en');
  await hud.getByText('EN', { exact: true }).waitFor();
  await hud.getByText('Start inspector').click();
  await hud.getByText('Pause selection').click();
  await hud.getByText('Resume selection').waitFor();
  await hud.getByText('COPY FOR AI').waitFor();
  const labels = await hud.locator('button').evaluateAll(buttons =>
    buttons.map(b => [b.textContent, b.title, b.getAttribute('aria-label')].join(' ')).join('\n'));
  assert.doesNotMatch(labels, /\p{Script=Cyrillic}/u);
  await toggle();
  await hud.waitFor({ state: 'detached' });
  assert.deepEqual(errors, []);
});
