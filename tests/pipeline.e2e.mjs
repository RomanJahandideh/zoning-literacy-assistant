// Request-interception tests: the real page runs in Chromium; every call to the Anthropic API is answered with a
// scripted response, so the retrieve -> synthesize -> verify control flow is tested offline and deterministically.
// These tests check the pipeline's logic and rendering, NOT the quality of any real model's answers.
// Run: npm run test:pipeline   (set CHROMIUM_PATH to use an already-installed Chromium)
import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

const PAGE = pathToFileURL(resolve(import.meta.dirname, '..', 'index.html')).href;
const FAKE_KEY = 'sk-ant-test-not-a-real-key';
const ok = (obj) => ({ status: 200, contentType: 'application/json',
  body: JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(obj).slice(1) }] }) }); // page prefills "{"

async function session(t, responses) {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  t.after(() => browser.close());
  const page = await browser.newPage();
  const calls = [];
  const otherHosts = [];
  page.on('request', (r) => {
    const u = new URL(r.url());
    if (u.protocol.startsWith('http') && u.hostname !== 'api.anthropic.com') otherHosts.push(u.hostname);
  });
  await page.route('https://api.anthropic.com/**', async (route) => {
    const req = route.request();
    calls.push({ headers: req.headers(), body: JSON.parse(req.postData()) });
    const next = responses.shift();
    if (!next) return route.fulfill({ status: 500, body: '{}' });
    return route.fulfill(typeof next === 'function' ? next() : next);
  });
  await page.goto(PAGE);
  await page.fill('#key-input', FAKE_KEY);
  return { browser, page, calls, otherHosts };
}

async function ask(page, q) {
  await page.fill('#q-input', q);
  await page.click('#ask-btn');
  await page.waitForFunction(() => !document.querySelector('#chat .a-busy'), null, { timeout: 10_000 });
  return page.locator('#chat .turn').last();
}

test('grounded answer: three calls, quotes rendered, trace shows retrieved clauses and verification', async (t) => {
  const s = await session(t, [
    ok({ clauseIds: [1, 2] }),
    ok({ answer: 'Yes, a duplex is permitted.', grounded: true, quotes: ['A laneway house is permitted as an accessory building.'] }),
    ok({ verified: true, missedClauses: [], note: 'Supported.' }),
  ]);
  const turn = await ask(s.page, 'Can I build a duplex on a 33 foot wide lot?');
  assert.equal(s.calls.length, 3);
  assert.match(await turn.innerText(), /grounded in the excerpt/i);
  assert.match(await turn.innerText(), /Retrieved clauses: #1, #2/);
  assert.match(await turn.innerText(), /checked, no gaps found/);
  // Synthesis sees only retrieved clause text; retrieval sees titles only.
  assert.doesNotMatch(s.calls[0].body.messages[0].content, /one-family dwelling, duplex/);
  assert.match(s.calls[1].body.messages[0].content, /Clause 1 \(Permitted uses\)/);
  assert.doesNotMatch(s.calls[1].body.messages[0].content, /Clause 5 \(/);
  await s.browser.close();
});

test('nothing retrieved: pipeline stops after one call and reports "not covered"', async (t) => {
  const s = await session(t, [ok({ clauseIds: [] })]);
  const turn = await ask(s.page, 'How many storeys can a laneway house have?');
  assert.equal(s.calls.length, 1);
  assert.match(await turn.innerText(), /not covered by this excerpt/i);
  await s.browser.close();
});

test('retrieved clause ids that do not exist are discarded before synthesis', async (t) => {
  const s = await session(t, [
    ok({ clauseIds: [99, 3] }),
    ok({ answer: 'Front 4.9 m.', grounded: true, quotes: ['Setbacks: front yard minimum 4.9 m'] }),
    ok({ verified: true, missedClauses: [], note: 'ok' }),
  ]);
  const turn = await ask(s.page, 'What is the front setback?');
  assert.match(await turn.innerText(), /Retrieved clause: #3/);
  assert.doesNotMatch(s.calls[1].body.messages[0].content, /Clause 99/);
  await s.browser.close();
});

test('verifier flags a missed clause: warning and clause number shown', async (t) => {
  const s = await session(t, [
    ok({ clauseIds: [2] }),
    ok({ answer: 'Up to 4 units.', grounded: true, quotes: ['minimum 10.0 m frontage'] }),
    ok({ verified: false, missedClauses: [5], note: 'FSR also limits floor area.' }),
  ]);
  const turn = await ask(s.page, 'How many units can I build?');
  assert.match(await turn.innerText(), /FSR also limits floor area\. \(see clause #5\)/);
  await s.browser.close();
});

test('verification failure does not hide the synthesized answer', async (t) => {
  const s = await session(t, [
    ok({ clauseIds: [8] }),
    ok({ answer: 'No parking is required.', grounded: true, quotes: ['no vehicle parking is required'] }),
    { status: 529, contentType: 'application/json', body: JSON.stringify({ error: { message: 'Overloaded' } }) },
  ]);
  const turn = await ask(s.page, 'Do I need parking?');
  const text = await turn.innerText();
  assert.match(text, /No parking is required/);
  assert.doesNotMatch(text, /Verification:/);
  await s.browser.close();
});

test('API error and malformed model output are shown as errors, not answers', async (t) => {
  const s = await session(t, [
    { status: 401, contentType: 'application/json', body: JSON.stringify({ error: { message: 'invalid x-api-key' } }) },
    { status: 200, contentType: 'application/json', body: JSON.stringify({ content: [{ type: 'text', text: 'not json at all' }] }) },
  ]);
  assert.match(await (await ask(s.page, 'q1')).innerText(), /error[\s\S]*invalid x-api-key/i);
  assert.match(await (await ask(s.page, 'q2')).innerText(), /Model did not return valid JSON/);
  await s.browser.close();
});

test('site check: model only narrates; deterministic numbers are sent unchanged and shown', async (t) => {
  const s = await session(t, [ok({ summary: 'Your lot qualifies.' }), ok({ summary: 'With the bonus.' })]);
  await s.page.click('#tab-feas');
  await s.page.fill('#feas-width', '10');
  await s.page.fill('#feas-depth', '37');
  await s.page.click('#feas-btn');
  await s.page.waitForSelector('#feas-result .feas-data');
  const body = s.calls[0].body.messages[0].content;
  assert.match(body, /"buildableFootprint": 162\.6/);
  assert.match(body, /"estimatedFloors": 1/);
  assert.match(await s.page.innerText('#feas-result'), /Buildable footprint: 162\.6 m²/);
  await s.page.check('#feas-rental');
  await s.page.click('#feas-btn');
  await s.page.waitForFunction(() => /rental bonus applied/.test(document.querySelector('#feas-result').innerText));
  assert.match(await s.page.innerText('#feas-result'), /FSR used: 1 \(rental bonus applied\)[\s\S]*Estimated floors: 2/);
  await s.browser.close();
});

test('current behaviour: if narration fails, the computed table is not shown (documented limitation)', async (t) => {
  const s = await session(t, [{ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { message: 'down' } }) }]);
  await s.page.click('#tab-feas');
  await s.page.click('#feas-btn');
  await s.page.waitForFunction(() => /error/i.test(document.querySelector('#feas-result').innerText));
  assert.doesNotMatch(await s.page.innerText('#feas-result'), /Buildable footprint/);
  await s.browser.close();
});

test('the key is sent only to api.anthropic.com, with the browser-access opt-in header', async (t) => {
  const s = await session(t, [ok({ clauseIds: [] })]);
  await ask(s.page, 'anything');
  assert.equal(s.calls[0].headers['x-api-key'], FAKE_KEY);
  assert.equal(s.calls[0].headers['anthropic-dangerous-direct-browser-access'], 'true');
  assert.equal(s.calls[0].body.model, 'claude-haiku-4-5-20251001');
  assert.deepEqual(s.otherHosts, []);
  await s.browser.close();
});
