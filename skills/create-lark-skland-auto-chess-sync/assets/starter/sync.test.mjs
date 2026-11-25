import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchCareer, formatCareer, signatureLinks, signedHeaders, syncSlot } from './sync.mjs';

const career = { totalSingleBattleCnt: 3, totalMultiBattleCnt: 9, totalTrophyCnt: 42 };
const value = '卫了 12 把 42 杯';
const ok = body => ({ ok: true, status: 200, body });

test('uses career counts, accepts zero, rejects missing/string/negative counts', () => {
  assert.equal(formatCareer(career), value);
  assert.equal(formatCareer({ totalSingleBattleCnt: 0, totalMultiBattleCnt: 0, totalTrophyCnt: 0 }), '卫了 0 把 0 杯');
  for (const bad of [undefined, {}, { ...career, totalTrophyCnt: '42' }, { ...career, totalMultiBattleCnt: -1 }]) {
    assert.throws(() => formatCareer(bad), /invalid/);
  }
});

test('refreshes signing token, respects server timestamp, decodes transformed response', async () => {
  const calls = [];
  const timestamp = 1795512822;
  const request = async (url, options) => {
    calls.push({ url, options });
    if (calls.length === 1) return ok({ code: 0, timestamp, data: { token: 'test-key' } });
    return ok({ code: 0, data: { content: Buffer.from(JSON.stringify({ career })).toString('base64') } });
  };
  assert.deepEqual(await fetchCareer({ cred: 'test-cred', uid: '12345678', activityId: 'act3autochess' }, request), career);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, 'https://zonai.skland.com/web/v1/auth/refresh');
  const url = new URL(calls[1].url);
  assert.equal(url.searchParams.get('uid'), '12345678');
  const headers = calls[1].options.headers;
  assert.ok(Math.abs(Number(headers.timestamp) - timestamp) <= 1);
  assert.equal(headers.sign, signedHeaders(url.pathname, url.search.slice(1), 'test-key', headers.timestamp).sign);
  assert.equal(headers.cred, 'test-cred');
});

test('rejects authentication failures without using error payload as data', async () => {
  await assert.rejects(fetchCareer({ cred: 'bad', uid: '1', activityId: 'x' }, async () => ({ ok: false, status: 401, body: { code: 10000 } })), /HTTP 401/);
});

test('requires the configured game UID before sending a request', async () => {
  let requested = false;
  await assert.rejects(fetchCareer({ cred: 'test', activityId: 'act3autochess' }, async () => { requested = true; }), /ARKNIGHTSS_UID/);
  assert.equal(requested, false);
});

test('icon key and dynamic slot template are encoded independently in both URLs', () => {
  const iconKey = 'img_v3_0210r_f62dde2e-e2a6-4edd-be2e-0890978051ag';
  const links = signatureLinks('test-slot', iconKey);
  for (const link of [links.previewUrl, links.useUrl]) {
    const url = new URL(link);
    assert.equal(url.searchParams.get('t'), '{{slot id="test-slot"}}');
    assert.equal(url.searchParams.get('k'), iconKey);
  }
  assert.equal(new URL(signatureLinks('test-slot').useUrl).searchParams.has('k'), false);
});

function slotsFixture(slots, updateStatus = 200) {
  const writes = [], states = [];
  return {
    writes, states,
    save: async state => states.push(state),
    request: async (url, options) => {
      if (url.endsWith('/info')) return ok({ slots: structuredClone(slots) });
      const payload = JSON.parse(options.body);
      writes.push(payload);
      if (updateStatus === 429) return { ok: false, status: 429, body: { error: 'rate_limited' } };
      slots.find(s => s.id === payload.slotId).value = payload.value;
      return ok({ success: true });
    },
  };
}

test('selects an empty slot, preserves ccusage, verifies write, and saves selection', async () => {
  const slots = [{ id: 'usage', value: 'existing usage' }, { id: 'empty', value: '' }];
  const f = slotsFixture(slots);
  const result = await syncSlot({ ...f, credential: 'test', value });
  assert.equal(result.slotId, 'empty');
  assert.equal(slots[0].value, 'existing usage');
  assert.deepEqual(f.writes, [{ slotId: 'empty', value }]);
  assert.equal(f.states[0].pendingValue, value);
  assert.equal(f.states.at(-1).lastValue, value);
});

test('dry run neither writes remotely nor persists state', async () => {
  const f = slotsFixture([{ id: 'empty', value: '' }]);
  assert.equal((await syncSlot({ ...f, credential: 'test', value, dryRun: true })).status, 'dry-run');
  assert.equal(f.writes.length, 0);
  assert.equal(f.states.length, 0);
});

test('no empty slots fails without overwriting', async () => {
  const f = slotsFixture([{ id: 'usage', value: 'existing usage' }]);
  await assert.rejects(syncSlot({ ...f, credential: 'test', value }), /No empty slot/);
  assert.equal(f.writes.length, 0);
});

test('reuses saved slot rather than consuming another empty slot', async () => {
  const f = slotsFixture([{ id: 'next', value: '' }, { id: 'saved', value: 'old' }]);
  await syncSlot({ ...f, credential: 'test', value, state: { slotId: 'saved', lastValue: 'old' } });
  assert.equal(f.writes[0].slotId, 'saved');
});

test('unchanged or previously completed pending write is idempotent', async () => {
  const f = slotsFixture([{ id: 'saved', value }]);
  const result = await syncSlot({ ...f, credential: 'test', value, state: { slotId: 'saved', pendingValue: value } });
  assert.equal(result.status, 'unchanged');
  assert.equal(f.writes.length, 0);
});

test('detects external slot changes', async () => {
  const f = slotsFixture([{ id: 'saved', value: 'unrelated new content' }]);
  await assert.rejects(syncSlot({ ...f, credential: 'test', value, state: { slotId: 'saved', lastValue: 'old' } }), /changed externally/);
  assert.equal(f.writes.length, 0);
});

test('rate limiting fails once and preserves selection for a later retry', async () => {
  const f = slotsFixture([{ id: 'empty', value: '' }], 429);
  await assert.rejects(syncSlot({ ...f, credential: 'test', value }), /60 seconds/);
  assert.equal(f.writes.length, 1);
  assert.equal(f.states.at(-1).slotId, 'empty');
});
