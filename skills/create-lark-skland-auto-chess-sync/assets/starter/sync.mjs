#!/usr/bin/env node
import { createHash, createHmac } from 'node:crypto';
import { readFile, writeFile, rename, open, unlink } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const SKLAND = 'https://zonai.skland.com';
const SLOTS = 'https://l.garyyang.work';
const STATE = resolve(ROOT, '.sync-state.json');

// Matches the web client's signing order, including an empty dId.
export function signedHeaders(path, query, token, timestamp, deviceId = '') {
  const metadata = { platform: '3', timestamp: String(timestamp), dId: deviceId, vName: '1.0.0' };
  const input = path + query + metadata.timestamp + JSON.stringify(metadata);
  const hmac = createHmac('sha256', token).update(input).digest('hex');
  const sign = createHash('md5').update(hmac).digest('hex');
  return { ...metadata, sign };
}

export async function requestJSON(url, options = {}) {
  const response = await fetch(url, {
    ...options, redirect: 'error', signal: AbortSignal.timeout(20_000),
  });
  let body;
  try { body = await response.json(); }
  catch { throw new Error(`${new URL(url).pathname}: HTTP ${response.status}, invalid JSON`); }
  return { status: response.status, ok: response.ok, body };
}

function checkSkland(result, label) {
  if (!result.ok || result.body.code !== 0) {
    throw new Error(`${label}: HTTP ${result.status}, code=${result.body.code ?? 'unknown'}; ${result.body.message || 'request failed'}`);
  }
}

export async function fetchCareer({ cred, uid, activityId, deviceId = '' }, request = requestJSON) {
  if (!cred || !uid || !activityId) throw new Error('Missing SKLAND_CRED / ARKNIGHTSS_UID / SKLAND_ACTIVITY_ID');
  const baseHeaders = { cred, Origin: 'https://act.skland.com', Referer: 'https://act.skland.com/' };
  const refreshPath = '/web/v1/auth/refresh';
  // The web client signs the initial refresh with an empty key, then uses its returned token.
  const refreshed = await request(SKLAND + refreshPath, {
    headers: { ...baseHeaders, ...signedHeaders(refreshPath, '', '', Math.floor(Date.now() / 1000), deviceId) },
  });
  checkSkland(refreshed, 'Skland refresh');
  const token = refreshed.body.data?.token;
  if (typeof token !== 'string' || !token) throw new Error('Skland refresh: missing signing token');
  const serverTime = Number(refreshed.body.timestamp);
  const offset = Number.isFinite(serverTime) && serverTime > 0 ? serverTime - Math.floor(Date.now() / 1000) : 0;
  const path = '/api/ms/game/arknights/garrison/info';
  const query = new URLSearchParams({ uid, activityId }).toString();
  const result = await request(`${SKLAND}${path}?${query}`, {
    headers: {
      ...baseHeaders,
      ...signedHeaders(path, query, token, Math.floor(Date.now() / 1000) + offset, deviceId),
      'x-transformed': 'base64',
    },
  });
  checkSkland(result, 'Skland garrison');
  let data = result.body.data;
  if (typeof data?.content === 'string') {
    try { data = JSON.parse(Buffer.from(data.content, 'base64').toString('utf8')); }
    catch { throw new Error('Skland garrison: invalid base64 JSON'); }
  }
  return data?.career;
}

export function formatCareer(career) {
  const fields = ['totalSingleBattleCnt', 'totalMultiBattleCnt', 'totalTrophyCnt'];
  for (const name of fields) {
    if (!Number.isSafeInteger(career?.[name]) || career[name] < 0) {
      throw new Error(`Skland returned an invalid ${name}; refusing to upload incomplete data`);
    }
  }
  const battles = career.totalSingleBattleCnt + career.totalMultiBattleCnt;
  if (!Number.isSafeInteger(battles)) throw new Error('Battle count overflow');
  return `卫了 ${battles} 把 ${career.totalTrophyCnt} 杯`;
}

async function slotRequest(path, credential, payload, request) {
  const result = await request(SLOTS + path, {
    method: payload ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${credential}`, ...(payload ? { 'Content-Type': 'application/json' } : {}) },
    ...(payload ? { body: JSON.stringify(payload) } : {}),
  });
  if (!result.ok || result.body.error) {
    if (result.status === 429) throw new Error('Slot rate limited: wait at least 60 seconds before retrying');
    throw new Error(`Slots ${path}: HTTP ${result.status}; ${result.body.error || 'request failed'}`);
  }
  return result.body;
}

async function saveState(state) {
  const temp = `${STATE}.${process.pid}.tmp`;
  await writeFile(temp, JSON.stringify(state, null, 2) + '\n', { mode: 0o600 });
  await rename(temp, STATE);
}

export function signatureLinks(slotId, iconKey = '') {
  const template = `{{slot id="${slotId}"}}`;
  const query = `t=${encodeURIComponent(template)}${iconKey ? `&k=${encodeURIComponent(iconKey)}` : ''}`;
  return { template, previewUrl: `${SLOTS}/editor?${query}`, useUrl: `${SLOTS}/?${query}` };
}

export async function syncSlot({ credential, value, state = {}, iconKey = '', dryRun = false, request = requestJSON, save = saveState }) {
  if (!credential) throw new Error('Missing SLOT_CREDENTIAL');
  if (typeof value !== 'string' || !value || [...value].length > 200) throw new Error('Invalid slot value (1–200 characters required)');
  const info = await slotRequest('/api/slot/info', credential, null, request);
  if (!Array.isArray(info.slots)) throw new Error('Slots: invalid slots response');
  const slot = state.slotId
    ? info.slots.find(item => item.id === state.slotId)
    : info.slots.find(item => item.value === '');
  if (!slot) throw new Error(state.slotId ? 'Saved slot no longer belongs to this account' : 'No empty slot available; existing values were not changed');
  if (typeof slot.value !== 'string' || typeof slot.id !== 'string' || !slot.id) throw new Error('Slots: invalid slot record');
  // Do not overwrite a slot manually repurposed since our last successful write.
  if (state.slotId && slot.value !== '' && slot.value !== state.lastValue && slot.value !== state.pendingValue && slot.value !== value) {
    throw new Error('Saved slot was changed externally; refusing to overwrite it');
  }
  const result = {
    status: dryRun ? 'dry-run' : slot.value === value ? 'unchanged' : 'updated',
    slotId: slot.id, value, ...signatureLinks(slot.id, iconKey),
  };
  if (dryRun) return result;
  if (slot.value !== value) {
    // Persist selection before POST so a lost response can be recovered on the next run.
    await save({ ...state, slotId: slot.id, pendingValue: value });
    const updated = await slotRequest('/api/slot/update', credential, { slotId: slot.id, value }, request);
    if (updated.success !== true) throw new Error('Slot update did not report success');
    const verified = await slotRequest('/api/slot/info', credential, null, request);
    if (verified.slots?.find(item => item.id === slot.id)?.value !== value) throw new Error('Slot read-back verification failed');
  }
  await save({ slotId: slot.id, lastValue: value, updatedAt: new Date().toISOString() });
  return result;
}

export async function main(args = process.argv.slice(2)) {
  if (args.includes('--help')) {
    console.log('node sync.mjs [--dry-run]\nFetch Skland career data; select an empty slot once and reuse it. --dry-run never writes a slot or state.');
    return;
  }
  if (args.some(arg => arg !== '--dry-run')) throw new Error('Unknown argument; use --help');
  try { process.loadEnvFile(resolve(ROOT, '.env')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  const lockPath = resolve(ROOT, '.sync.lock');
  let lock;
  try { lock = await open(lockPath, 'wx', 0o600); }
  catch (error) {
    if (error.code === 'EEXIST') throw new Error('Sync lock exists: another sync may be running. If its PID is no longer alive, remove .sync.lock and retry.');
    throw error;
  }
  try {
    await lock.writeFile(String(process.pid));
    let state = {};
    try { state = JSON.parse(await readFile(STATE, 'utf8')); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    if (state === null || typeof state !== 'object' || Array.isArray(state) || (Object.keys(state).length && typeof state.slotId !== 'string')) {
      throw new Error('Invalid .sync-state.json; refusing to select another slot');
    }
    const career = await fetchCareer({
      cred: process.env.SKLAND_CRED,
      uid: process.env.ARKNIGHTSS_UID,
      activityId: process.env.SKLAND_ACTIVITY_ID || 'act3autochess',
      deviceId: process.env.SKLAND_DEVICE_ID || '',
    });
    const value = formatCareer(career);
    const result = await syncSlot({ credential: process.env.SLOT_CREDENTIAL, value, state, iconKey: process.env.SLOT_ICON_KEY || '', dryRun: args.includes('--dry-run') });
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await lock.close();
    await unlink(lockPath);
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main().catch(error => {
    let message = error.message;
    for (const secret of [process.env.SKLAND_CRED, process.env.SLOT_CREDENTIAL]) {
      if (secret) message = message.replaceAll(secret, '[redacted]');
    }
    console.error(`Sync failed: ${message}`);
    process.exitCode = 1;
  });
}
