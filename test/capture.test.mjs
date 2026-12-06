import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fakeIndexedDB } from './fake-idb.mjs';
import { i18n } from './i18n.mjs';

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const { mergeHistoryRuns, coverGap, isGapCovered } = createRequire(import.meta.url)('../gaps.js');
const BASE = Date.parse('2026-10-27T12:00:00Z');
const M = 60e3, DAY = 864e5;
const message = (id, at = BASE, channel_id = 'c') => ({ id, channel_id,
  author: { id: 'u', username: 'Reader' }, timestamp: new Date(at).toISOString(), content: 'Message' });
const plain = (value) => JSON.parse(JSON.stringify(value));

async function harness({ consent = true, initial = {}, indexed = fakeIndexedDB(), reader = null } = {}) {
  let now = BASE;
  const data = { schema: 3, rev: 0, collections: [{ id: 'all', all: true, ids: [] }],
    ...(consent ? { consentedAt: BASE - 1 } : {}), ...initial };
  const listeners = {}, alarms = [], tabs = [], errors = [], timers = [];
  const badge = {}, notes = [], cleared = [], focused = [];
  const listen = (name) => ({ addListener(callback) { listeners[name] = callback; } });
  const browser = {
    i18n,
    storage: { onChanged: listen('storage'), local: {
      get: async (keys) => Object.fromEntries((keys == null ? Object.keys(data) : [].concat(keys))
        .filter((key) => key in data).map((key) => [key, structuredClone(data[key])])),
      set: async (values) => Object.assign(data, structuredClone(values)),
      clear: async () => Object.keys(data).forEach((key) => delete data[key]),
      remove: async (keys) => [].concat(keys).forEach((key) => delete data[key]),
    } },
    runtime: { onMessage: listen('message'), onInstalled: listen('installed'), getURL: (path) => `extension://${path}`,
      // An open reader answers a reveal request with its tab; with none open, delivery fails like the real API.
      sendMessage: async (payload) => { if (!reader) throw new Error('Receiving end does not exist'); return reader(payload); } },
    alarms: { create: async (name, options) => alarms.push({ name, ...options }), onAlarm: listen('alarm') },
    tabs: { create: async (options) => tabs.push(options), onRemoved: listen('removed'), update: async (id, options) => focused.push({ tab: id, ...options }) },
    windows: { update: async (id, options) => focused.push({ window: id, ...options }) },
    action: { onClicked: listen('clicked'), setBadgeText: async ({ text }) => { badge.text = text; },
      setBadgeBackgroundColor: async ({ color }) => { badge.color = color; }, setBadgeTextColor: async ({ color }) => { badge.textColor = color; } },
    notifications: { create: async (id, options) => notes.push({ id, ...options }), clear: async (id) => cleared.push(id), onClicked: listen('notification') },
  };
  const Clock = class extends Date { constructor(...args) { super(...(args.length ? args : [now])); } static now() { return now; } };
  const context = vm.createContext({ browser, Date: Clock, ...indexed,
    console: { error: (...args) => errors.push(args), warn: (...args) => errors.push(args) },
    setTimeout: (callback, delay) => { timers.push({ callback, delay }); return timers.length; } });
  for (const file of ['db.js', 'gaps.js', 'mine.js', 'background.js']) vm.runInContext(read(file), context);
  const settle = () => vm.runInContext('queue', context);
  await settle();
  const send = async (kind, payload, id = 1) => {
    let response;
    listeners.message({ kind, data: payload }, id == null ? { url: 'extension://viewer.html' } : { tab: { id } }, (value) => { response = value; });
    await settle();
    assert.equal(response?.error, undefined);
    return response?.value;
  };
  return { data, listeners, alarms, tabs, errors, context, timers, indexed, badge, notes, cleared, focused,
    db: vm.runInContext('feedDB', context), settle, send,
    advance: (ms) => { now += ms; },
    alarm: async (name = 'capture-health') => { listeners.alarm({ name }); await settle(); },
    page: (id = 1, visible = true, online = true) => send('page', { visible, online }, id),
    close: async (id) => { listeners.removed(id); await settle(); },
    change: async (key, value) => { data[key] = value; listeners.storage({ [key]: { newValue: value } }, 'local'); await settle(); },
  };
}

function hook() {
  const sent = [];
  let now = BASE;
  const Clock = class extends Date { static now() { return now; } };
  const context = vm.createContext({ Date: Clock, console, location: { origin: 'https://discord.com' },
    window: { postMessage: (value) => sent.push(plain(value)) } });
  vm.runInContext(read('hook.js'), context);
  return { sent, advance: (ms) => { now += ms; },
    parse: (value) => vm.runInContext(`JSON.parse(${JSON.stringify(JSON.stringify(value))})`, context),
    frame: (t, d, op = 0) => vm.runInContext(`JSON.parse(${JSON.stringify(JSON.stringify({ op, s: 1, t, d }))})`, context) };
}

test('consent blocks every capture record; install opens welcome only on install', async () => {
  const h = await harness({ consent: false });
  assert.equal(h.data.health.state, 'not-consented');
  for (const [kind, payload] of [['ready', null], ['channels', [{ id: 'c', guild_id: 'g' }]],
    ['message', { ...message('before'), guild_id: 'g' }], ['history', [message('history')]], ['resumed', null]]) await h.send(kind, payload);
  assert.deepEqual(plain(await h.db.channels()), []);
  assert.deepEqual(plain(await h.db.events(0)), []);
  assert.equal(await h.db.get('messages', 'before'), undefined);
  assert.equal(h.data.lastSignal, undefined);
  await h.change('consentedAt', BASE);
  await h.page();
  assert.equal(h.data.health.state, 'ok');
  await h.send('channels', [{ id: 'c', guild_id: 'g' }]);
  await h.send('message', { ...message('after'), guild_id: 'g' });
  assert.ok(await h.db.get('messages', 'after'));
  h.listeners.installed({ reason: 'update' });
  assert.equal(h.tabs.length, 0);
  h.listeners.installed({ reason: 'install' });
  assert.deepEqual(plain(h.tabs), [{ url: 'viewer.html#welcome' }]);
  assert.deepEqual(h.errors, []);
});

test('health clock detects missing pages, stalled frames, visibility and offline periods', async () => {
  const h = await harness();
  assert.equal(h.data.health.state, 'no-tab');
  const since = h.data.health.since;
  await h.alarm(); assert.equal(h.data.health.since, since);
  await h.page(); await h.send('alive');
  assert.equal(h.data.health.state, 'ok');
  for (let i = 0; i < 4; i++) { h.advance(M); await h.page(); }
  assert.equal(h.data.health.state, 'ok');
  h.advance(M); await h.page();
  assert.equal(h.data.health.state, 'broken');
  assert.equal(h.data.health.detail.frameMinutes, 5);
  await h.send('alive'); assert.equal(h.data.health.state, 'ok');
  for (let i = 0; i < 6; i++) { h.advance(M); await h.page(1, false); }
  assert.equal(h.data.health.state, 'ok');
  for (let i = 0; i < 6; i++) { h.advance(M); await h.page(1, true, false); }
  assert.equal(h.data.health.state, 'ok');
  await h.page();
  for (let i = 0; i < 5; i++) { h.advance(M); await h.page(); }
  assert.equal(h.data.health.state, 'broken');
  h.advance(3 * M); await h.alarm();
  assert.equal(h.data.health.state, 'no-tab');
  assert.equal(h.data.health.detail.tabs, 0);
  assert.ok(h.alarms.some((alarm) => alarm.name === 'capture-health' && alarm.periodInMinutes === 1));
  // A page with no hook evidence at all must also turn broken after five minutes.
  const silent = await harness();
  await silent.page();
  for (let i = 0; i < 5; i++) { silent.advance(M); await silent.page(); }
  assert.equal(silent.data.health.state, 'broken');
});

test('leader election ignores standby capture and promotes on close or missing pings', async () => {
  const h = await harness();
  await h.page(2); await h.page(1); await h.send('ready', null, 1); await h.send('ready', null, 2);
  assert.equal(h.data.health.state, 'multi-tab');
  assert.equal(h.data.health.detail.tabs, 2);
  assert.equal(h.data.health.detail.leaderTabId, 1);
  await h.send('channels', [{ id: 'ignored', guild_id: 'g' }], 2);
  await h.send('message', { ...message('ignored'), guild_id: 'g' }, 2);
  await h.send('history', [message('history')], 2);
  assert.equal(await h.db.get('channels', 'ignored'), undefined);
  assert.equal(await h.db.get('messages', 'ignored'), undefined);
  assert.deepEqual(plain((await h.db.events(0)).map((event) => event.type)), ['start']);
  await h.close(1);
  assert.equal(h.data.health.detail.leaderTabId, 2);
  assert.equal(h.data.health.state, 'ok');
  assert.equal((await h.db.events(0)).filter((event) => event.type === 'gap').length, 1);
  await h.send('message', { ...message('promoted'), guild_id: 'g' }, 2);
  assert.ok(await h.db.get('messages', 'promoted'));
  await h.page(3); await h.send('alive', null, 3);
  for (let i = 0; i < 3; i++) { h.advance(M); await h.page(3); }
  assert.equal(h.data.health.detail.leaderTabId, 3);
  assert.equal(h.data.health.state, 'ok');
  await h.send('message', { ...message('expired'), guild_id: 'g' }, 2);
  assert.equal(await h.db.get('messages', 'expired'), undefined);
  assert.deepEqual(h.errors, []);
});

test('malformed rolling window is exactly the latest fifty creates and over twenty percent', async () => {
  const page = hook();
  const h = await harness();
  await h.page(); await h.send('ready');
  for (let i = 0; i < 50; i++) page.frame('MESSAGE_CREATE', i < 10 ? { channel_id: 'c' } : message(`valid${i}`));
  for (const observation of page.sent.filter((item) => item.kind === 'validation')) await h.send(observation.kind, observation.data);
  assert.equal(h.data.health.detail.malformed, 10);
  assert.equal(h.data.health.state, 'ok');
  // Evict a valid entry after ten malformed entries roll out, then cross the threshold.
  for (let i = 0; i < 21; i++) page.frame('MESSAGE_CREATE', { id: `bad${i}`, channel_id: 'c' });
  const validation = page.sent.filter((item) => item.kind === 'validation').at(-1);
  await h.send('validation', validation.data);
  assert.equal(h.data.health.detail.messages, 50);
  assert.equal(h.data.health.detail.malformed, 21);
  assert.equal(h.data.health.state, 'broken');
  assert.equal(page.sent.filter((item) => item.kind === 'message').length, 40);
  await h.send('validation', { total: 50, malformed: 10 });
  assert.equal(h.data.health.state, 'ok');
  await h.send('validation', { total: 50, malformed: 11 }, 2);
  assert.equal(h.data.health.state, 'ok');
});

test('hook recognizes only message history arrays, picks thumbnails, and keeps alive gateway-only', () => {
  const page = hook();
  for (const value of [[1, 2], [], [{ id: 'c', name: 'general', type: 0 }], [message('valid'), 2], [{ ...message('missing'), author: null }]]) page.parse(value);
  assert.equal(page.sent.length, 0);
  const attachment = { filename: 'image.png', url: 'https://cdn.example/image.png', proxy_url: 'https://proxy.example/image.png',
    content_type: 'image/png', width: 640, height: 480, size: 1234, secret: 'excluded' };
  page.parse([{ ...message('history'), attachments: [attachment] }]);
  assert.equal(page.sent[0].kind, 'history');
  assert.deepEqual(page.sent[0].data[0].attachments, [Object.fromEntries(Object.entries(attachment).filter(([key]) => key !== 'secret'))]);
  assert.ok(!page.sent.some((item) => item.kind === 'alive'));
  page.frame(null, null, 11);
  assert.equal(page.sent.filter((item) => item.kind === 'alive').length, 1);
  page.frame(null, null, 11);
  assert.equal(page.sent.filter((item) => item.kind === 'alive').length, 1);
  page.advance(15e3 - 1); page.frame(null, null, 11);
  assert.equal(page.sent.filter((item) => item.kind === 'alive').length, 1, 'alive stays throttled for 15 s');
  page.advance(1); page.frame(null, null, 11);
  assert.equal(page.sent.filter((item) => item.kind === 'alive').length, 2);
});

test('relay sends immediate and sixty-second visibility/online pings', async () => {
  const sent = [], callbacks = {}, window = { addEventListener: (name, callback) => { callbacks[name] = callback; } };
  const document = { visibilityState: 'visible', addEventListener: (name, callback) => { callbacks[name] = callback; } };
  const navigator = { onLine: true };
  let interval;
  vm.runInNewContext(read('relay.js'), { window, document, navigator, console,
    browser: { runtime: { sendMessage: async (payload) => sent.push(plain(payload)) } },
    setInterval: (callback, delay) => { assert.equal(delay, M); interval = callback; } });
  assert.deepEqual(sent, [{ kind: 'page', data: { visible: true, online: true } }]);
  document.visibilityState = 'hidden'; navigator.onLine = false; interval();
  assert.deepEqual(sent.at(-1), { kind: 'page', data: { visible: false, online: false } });
  callbacks.message({ source: window, data: { 'discord-feed': true, kind: 'page', data: {} } });
  assert.equal(sent.length, 2);
  callbacks.message({ source: window, data: { 'discord-feed': true, kind: 'alive' } });
  assert.equal(sent.at(-1).kind, 'alive');
});

test('retention prunes captured_at only, keeps cutoff, defaults to fourteen days and always prunes thirty-day coverage', async () => {
  const h = await harness();
  h.advance(-15 * DAY);
  await h.db.writeMessage(message('old'));
  h.advance(DAY);
  await h.db.writeMessage(message('cutoff', BASE - 100 * DAY));
  h.advance(14 * DAY);
  await h.db.writeMessage({ ...message('fresh', BASE - 100 * DAY), captured_at: BASE });
  await h.db.event({ type: 'gap', at: BASE - 31 * DAY });
  await h.db.event({ type: 'gap', at: BASE - 30 * DAY });
  await h.alarm('capture-retention');
  assert.equal(await h.db.get('messages', 'old'), undefined);
  assert.ok(await h.db.get('messages', 'cutoff'));
  assert.ok(await h.db.get('messages', 'fresh'));
  assert.equal((await h.db.events(0)).length, 1);
  await h.change('retentionDays', 0);
  h.advance(-100 * DAY);
  await h.db.writeMessage(message('forever'));
  h.advance(100 * DAY);
  await h.db.event({ type: 'start', at: BASE - 31 * DAY });
  await h.alarm('capture-retention');
  assert.ok(await h.db.get('messages', 'forever'));
  assert.equal((await h.db.events(0)).length, 1);
  assert.ok(h.alarms.some((alarm) => alarm.name === 'capture-retention' && alarm.periodInMinutes === 360));
  // Startup uses the same real DB, preserving records until retention runs again.
  await h.change('retentionDays', 1);
  h.advance(-2 * DAY);
  await h.db.writeMessage(message('startup'));
  h.advance(2 * DAY);
  const restarted = await harness({ indexed: h.indexed, initial: h.data });
  assert.equal(await restarted.db.get('messages', 'startup'), undefined);
});

test('history inherits guilds and collection/thread selection, retains newer edits and old attachment rows', async () => {
  const h = await harness({ initial: { collections: [{ ids: ['parent'] }] } });
  await h.page(); await h.send('ready');
  await h.send('channels', [{ id: 'parent', guild_id: 'g' }, { id: 'c', guild_id: 'g', parent_id: 'parent' }, { id: 'outside', guild_id: 'g' }]);
  await h.send('history', [message('history'), message('outside', BASE, 'outside'), message('dm', BASE, 'dm')]);
  assert.equal((await h.db.get('messages', 'history')).source, 'history');
  assert.equal((await h.db.get('messages', 'history')).guild_id, 'g');
  assert.equal(await h.db.get('messages', 'outside'), undefined);
  assert.equal(await h.db.get('messages', 'dm'), undefined);
  await h.send('message', { ...message('edit'), guild_id: 'g', content: 'Edited', edited_timestamp: new Date(BASE + M).toISOString(), attachments: [{ filename: 'old.png', url: 'https://cdn.example/old.png' }] });
  await h.send('history', [message('edit')]);
  assert.equal((await h.db.get('messages', 'edit')).content, 'Edited');
  assert.equal((await h.db.get('messages', 'edit')).attachments[0].filename, 'old.png');
  await h.send('history', [{ ...message('edit'), content: 'Newest', edited_timestamp: new Date(BASE + 2 * M).toISOString() }]);
  assert.equal((await h.db.get('messages', 'edit')).content, 'Newest');
  const signal = h.data.lastSignal;
  h.advance(M); await h.send('history', [message('later')]);
  assert.equal(h.data.lastSignal, signal, 'history never pretends a gateway frame arrived');
});

test('gap coverage requires one response or overlapping message-ID runs spanning both boundaries', () => {
  const gap = { type: 'gap', from: BASE - 4 * M, to: BASE - 2 * M };
  let runs = mergeHistoryRuns([], [message('before', BASE - 5 * M), message('middle', BASE - 3 * M)]);
  let covered = coverGap(gap, runs);
  assert.equal(isGapCovered(covered, ['c']), false);
  runs = mergeHistoryRuns(runs, [message('unrelated', BASE - M)]);
  assert.equal(isGapCovered(coverGap(gap, runs), ['c']), false, 'disconnected responses do not prove continuity');
  runs = mergeHistoryRuns(runs, [message('middle', BASE - 3 * M), message('after', BASE - M)]);
  covered = coverGap(gap, runs);
  assert.equal(isGapCovered(covered, ['c']), true);
  assert.equal(isGapCovered(covered, ['c', 'other']), false);
  assert.equal(isGapCovered(covered, []), true);
  assert.equal(gap.covered, undefined, 'helpers do not mutate gap input');
  assert.equal(coverGap(gap, mergeHistoryRuns([], [message('left', gap.from), message('right', gap.to)])).covered.c, true);
  assert.equal(coverGap(gap, mergeHistoryRuns([], [message('left', gap.from), message('right', gap.to, 'other')])).covered.c, undefined);
});

test('background script dependencies are ordered and alarm permission ships for both browsers', () => {
  const manifest = JSON.parse(read('manifest.json'));
  assert.ok(manifest.permissions.includes('alarms'));
  assert.ok(manifest.background.scripts.indexOf('gaps.js') < manifest.background.scripts.indexOf('background.js'));
  for (const browser of ['chrome', 'firefox']) {
    const path = `dist/${browser}/manifest.json`;
    if (existsSync(path)) assert.ok(JSON.parse(read(path)).permissions.includes('alarms'));
  }
});

test('coverage updates preserve the existing out-of-line event key and commit once', async () => {
  // The shared fake omits the optional put(value, key) signature. This focused
  // event-store fixture models it without editing the sibling-owned test helper.
  const rows = new Map([[7, { type: 'gap', at: BASE, from: BASE - M, to: BASE, covered: { previous: true } }]]);
  const database = { transaction(names, mode) {
    assert.deepEqual(Array.from(names), ['events']); assert.equal(mode, 'readwrite');
    const tx = { objectStore(name) {
      assert.equal(name, 'events');
      return {
        put(value, key) { assert.equal(key, 7); rows.set(key, plain(value)); },
        openCursor() {
          const request = {}, entries = [...rows.entries()];
          let position = 0;
          const advance = () => queueMicrotask(() => {
            const row = entries[position++];
            request.result = row ? { primaryKey: row[0], value: structuredClone(row[1]), continue: advance } : null;
            request.onsuccess();
            if (!row) queueMicrotask(() => tx.oncomplete());
          });
          advance(); return request;
        },
      };
    }, abort() { throw new Error('Unexpected abort'); } };
    return tx;
  } };
  const context = vm.createContext({ indexedDB: { open() {
    const request = {};
    queueMicrotask(() => { request.result = database; request.onsuccess(); });
    return request;
  } } });
  vm.runInContext(`${read('gaps.js')}\n${read('db.js')}`, context);
  const db = vm.runInContext('feedDB', context);
  assert.equal(await db.coverGaps([{ channelId: 'c', from: BASE - 2 * M, to: BASE + M }]), 1);
  assert.equal(rows.size, 1);
  assert.deepEqual(rows.get(7).covered, { previous: true, c: true });
  assert.equal(await db.coverGaps([{ channelId: 'c', from: BASE - 2 * M, to: BASE + M }]), 0);
});

test('worker restarts preserve leader election, frame age and health since', async () => {
  const first = await harness();
  await first.page(1); await first.send('ready', null, 1);
  await first.page(2); await first.send('ready', null, 2);
  const since = first.data.health.since;
  const restarted = await harness({ indexed: first.indexed, initial: first.data });
  assert.equal(restarted.data.health.state, 'multi-tab');
  assert.equal(restarted.data.health.since, since);
  assert.equal(restarted.data.health.detail.leaderTabId, 1);
  await restarted.close(1);
  assert.equal(restarted.data.health.detail.leaderTabId, 2);
  assert.deepEqual(restarted.errors, []);
});

test('handshake frames before first READY do not invent a coverage gap', async () => {
  const page = hook(), h = await harness();
  page.frame(null, { heartbeat_interval: 41250 }, 10);
  page.frame('READY', { guilds: [] });
  for (const item of page.sent) await h.send(item.kind, item.data);
  assert.deepEqual(plain((await h.db.events(0)).map((event) => event.type)), ['start']);
});

const SELF = '900';
const guildChannels = [{ id: 'c', name: 'general', guild_id: 'g', guild_name: 'Guild' }, { id: 'd', name: 'dev', guild_id: 'g', guild_name: 'Guild' }, { id: '77', name: 'news', guild_id: 'g' }];
const live = (id, extra = {}, at = BASE) => ({ ...message(id, at), guild_id: 'g', author: { id: 'u', name: 'Ana' }, ...extra });

test('READY keeps only the own user id; hook captures reply author and @everyone', async () => {
  const page = hook();
  page.frame('READY', { user: { id: SELF, username: 'me', email: 'private@example.org' }, guilds: [] });
  assert.deepEqual(page.sent.find((item) => item.kind === 'ready').data, { self: SELF }, 'nothing else from READY leaves the page');
  page.frame('MESSAGE_CREATE', { ...message('r'), mention_everyone: true, message_reference: { message_id: 'o' }, referenced_message: { id: 'o', author: { id: SELF, username: 'me' }, content: 'private' } });
  const picked = page.sent.find((item) => item.kind === 'message').data;
  assert.equal(picked.reply_to, 'o');
  assert.equal(picked.reply_to_author, SELF);
  assert.equal(picked.mention_everyone, true);
  assert.ok(!JSON.stringify(picked).includes('private'), 'the referenced message body is not captured');
  const h = await harness();
  await h.page(); await h.send('ready', { self: 'not-an-id' });
  assert.equal(h.data.selfId, undefined);
  await h.send('ready', { self: SELF });
  assert.equal(h.data.selfId, SELF);
  const blocked = await harness({ consent: false });
  await blocked.page(); await blocked.send('ready', { self: SELF });
  assert.equal(blocked.data.selfId, undefined, 'no capture record before consent');
});

test('badge counts unread mine messages under every containing collection, caps at 99+ and follows read state', async () => {
  const h = await harness({ initial: { selfId: SELF, keywords: ['Patch'], collections: [{ id: 'all', all: true, ids: [], readAt: 0 }, { id: 'club', ids: ['c'], readAt: 0 }] } });
  assert.equal(h.badge.text, '', 'empty at startup');
  assert.equal(h.badge.color, '#5946d2', 'the app accent');
  await h.page(); await h.send('ready'); await h.send('channels', guildChannels);
  const rows = [
    live('own', { author: { id: SELF, name: 'Me' }, content: 'patch notes' }),
    live('mention', { mentions: [SELF] }, BASE + M),
    live('keyword', { content: 'Patch notes are up' }, BASE + 2 * M),
    live('word', { content: 'patchwork quilt' }, BASE + 3 * M),
    live('reply-stored', { reply_to: 'own' }, BASE + 4 * M),
    live('reply-author', { reply_to: 'missing', reply_to_author: SELF }, BASE + 5 * M),
    live('everyone', { mention_everyone: true }, BASE + 6 * M),
  ];
  for (const row of rows) await h.send('message', row);
  await h.settle();
  assert.equal(h.badge.text, '4', 'mention, keyword and both replies; own message and partial word excluded');
  await h.change('mineEveryone', true);
  assert.equal(h.badge.text, '5', '@everyone counts only behind its setting');
  // Read in one collection but not the other: unread must be newer than EVERY containing collection's readAt.
  await h.change('collections', [{ id: 'all', all: true, ids: [], readAt: BASE + 2 * M }, { id: 'club', ids: ['c'], readAt: 0 }]);
  assert.equal(h.badge.text, '3');
  await h.change('collections', [{ id: 'all', all: true, ids: [], readAt: BASE + 2 * M }, { id: 'club', ids: ['c'], readAt: BASE + 5 * M }]);
  assert.equal(h.badge.text, '1', 'only the @everyone message is newer than both');
  for (let i = 0; i < 120; i++) await h.db.writeMessage(live(`bulk${i}`, { mentions: [SELF] }, BASE + 10 * M + i));
  await h.change('keywords', ['Patch', 'deploy']);
  assert.equal(h.badge.text, '99+');
  await h.send('wipe', null, null); await h.settle();
  assert.equal(h.badge.text, '', 'wiping messages clears the badge');
  assert.deepEqual(h.errors, []);
});

test('delete everything leaves nothing captured in IndexedDB, storage.local or memory, and asks for consent again', async () => {
  const collections = [{ id: 'all', all: true, ids: [], readAt: 0 }, { id: 'club', name: 'Secret club', ids: ['777001'], seen: ['777001', '777002'], readAt: 0 }];
  const h = await harness({ initial: { collections, selfId: SELF, keywords: ['deploy'], theme: 'dark', retentionDays: 30 } });
  const chans = [{ id: '777001', name: 'private-general', guild_id: '555001', guild_name: 'Hidden Guild' }, { id: '777002', name: 'private-dev', guild_id: '555001', guild_name: 'Hidden Guild' }];
  const mention = (id, at) => ({ ...live(id, { mentions: [SELF], content: 'deploy the secret' }, at), channel_id: '777001', guild_id: '555001' });
  await h.page(); await h.send('ready', { self: SELF }); await h.send('channels', chans);
  await h.send('message', mention('888001', BASE));
  await h.send('message', mention('888002', BASE + 1000)); // rate limited: held in memory for the 30 s summary
  assert.equal((await h.db.recent({ all: true }, {}, 10)).length, 2);
  assert.equal((await h.db.channels()).length, 2);
  assert.ok((await h.db.events(0)).length);
  assert.deepEqual([!!h.data.lastSignal, h.data.selfId, h.badge.text, h.notes.length], [true, SELF, '2', 1], 'fixture holds captured state');

  await h.send('erase', null, null);
  assert.equal((await h.db.recent({ all: true }, {}, 10)).length, 0, 'messages');
  assert.equal((await h.db.channels()).length, 0, 'channel and server names');
  assert.equal((await h.db.events(0)).length, 0, 'coverage events');
  assert.deepEqual(plain(h.data.collections), [{ id: 'all', name: i18n.getMessage('allCollection'), all: true, ids: [], seen: [], readAt: 0 }], 'collections are back to the first-run one');
  for (const key of ['selfId', 'keywords', 'lastSignal', 'consentedAt', 'theme', 'retentionDays']) assert.equal(h.data[key], undefined, key);
  assert.equal(h.data.schema, 3, 'the reset is not a schema mismatch on the next start');
  assert.equal(h.data.health.state, 'not-consented');
  assert.deepEqual(plain(h.data.captureSession.tabs), {}, 'tab telemetry starts over');
  for (const trace of [SELF, '777001', '777002', '555001', '888001', 'Hidden', 'private', 'Secret', 'deploy']) assert.ok(!JSON.stringify(h.data).includes(trace), `storage.local holds no ${trace}`);
  assert.equal(h.badge.text, '');
  h.advance(31e3); await h.alarm('mine-notify');
  assert.equal(h.notes.length, 1, 'the pending summary of a deleted message never shows');
  await h.page(); await h.send('alive'); await h.send('channels', chans); await h.send('message', mention('888003', BASE + 32e3));
  assert.equal((await h.db.recent({ all: true }, {}, 10)).length, 0, 'nothing is captured again before consent');
  assert.equal((await h.db.channels()).length, 0);
  // A Discord page must not be able to trigger it.
  const guarded = await harness({ initial: { selfId: SELF } });
  await guarded.send('erase', null, 1);
  assert.equal(guarded.data.selfId, SELF);
  assert.deepEqual([...h.errors, ...guarded.errors], []);
});

test('notifications: live creates only, plain text, local icon, one per channel per 30 s with a summary', async () => {
  const h = await harness({ initial: { selfId: SELF, keywords: ['deploy'] } });
  await h.page(); await h.send('ready'); await h.send('channels', guildChannels);
  await h.send('message', live('first', { content: `**Hey** <@${SELF}> look at ||this|| \`code\` in <#77> ${'long '.repeat(40)}`, mentions: [SELF] }));
  assert.equal(h.notes.length, 1);
  const [note] = h.notes;
  assert.equal(note.id, 'mine:c:first');
  assert.equal(note.title, 'Ana in #general (Guild)');
  assert.equal(note.iconUrl, 'extension://icons/icon-128.png', 'the packaged icon, never a remote URL');
  assert.match(note.message, /^Hey @mention look at this code in #news long/);
  assert.ok(note.message.length <= 140 && note.message.endsWith('\u2026'), 'trimmed to 140 characters');
  assert.doesNotMatch(note.message, /[*|`<>]/, 'no markdown symbols');
  await h.send('message', live('second', { content: 'deploy now' }, BASE + 1000));
  h.advance(5e3);
  await h.send('message', live('third', { mentions: [SELF], content: 'and again' }, BASE + 5e3));
  assert.equal(h.notes.length, 1, 'the channel is rate limited for 30 s');
  assert.ok(h.alarms.some((alarm) => alarm.name === 'mine-notify' && alarm.when === BASE + 30e3), 'a summary is scheduled at the end of the window');
  await h.send('message', live('other-channel', { channel_id: 'd', mentions: [SELF] }, BASE + 5e3));
  assert.equal(h.notes.length, 2, 'other channels have their own window');
  await h.send('message', live('not-mine', { content: 'nothing here' }, BASE + 6e3));
  h.advance(25e3); await h.alarm('mine-notify');
  assert.equal(h.notes.length, 3);
  assert.equal(h.notes[2].title, '2 new messages for you in #general');
  assert.equal(h.notes[2].id, 'mine:c:third', 'the summary opens the latest message');
  await h.send('message', live('fourth', { mentions: [SELF] }, BASE + 31e3));
  assert.equal(h.notes.length, 3, 'the summary starts a new window');
  // Never history, edits, already stored messages, own messages or with notifications off.
  h.advance(60e3); await h.alarm('mine-notify');
  const count = h.notes.length;
  await h.send('history', [live('history', { mentions: [SELF] }, BASE + 60e3)]);
  await h.send('message', live('edited', { mentions: [SELF], edited_timestamp: new Date(BASE + 90e3).toISOString() }, BASE + 60e3));
  await h.send('message', live('first', { mentions: [SELF], content: 'unfurled' }));
  await h.send('message', live('own', { author: { id: SELF, name: 'Me' }, content: 'deploy' }, BASE + 90e3));
  await h.send('message', live('old', { mentions: [SELF] }, BASE - 3600e3));
  assert.equal(h.notes.length, count);
  await h.change('notify', false);
  await h.send('message', live('quiet', { channel_id: 'd', mentions: [SELF] }, BASE + 90e3));
  assert.equal(h.notes.length, count, 'Notify me off');
  assert.ok(await h.db.get('messages', 'quiet'), 'capture itself is unaffected');
  assert.deepEqual(h.errors, []);
  const blocked = await harness({ consent: false, initial: { selfId: SELF } });
  await blocked.page(); await blocked.send('ready'); await blocked.send('message', live('x', { mentions: [SELF] }));
  assert.equal(blocked.notes.length, 0, 'never without consent');
});

test('clicking a notification focuses an open reader on the message, or opens one there', async () => {
  const closed = await harness();
  closed.listeners.notification('mine:c:42');
  await new Promise((done) => setImmediate(done));
  assert.deepEqual(plain(closed.tabs), [{ url: 'viewer.html?m=42' }]);
  assert.deepEqual(closed.cleared, ['mine:c:42']);
  const requests = [];
  const open = await harness({ reader: (payload) => { requests.push(payload); return { tab: 5, window: 2 }; } });
  open.listeners.notification('mine:c:43');
  await new Promise((done) => setImmediate(done));
  assert.deepEqual(plain(requests), [{ kind: 'reveal', id: '43' }]);
  assert.deepEqual(plain(open.focused), [{ tab: 5, active: true }, { window: 2, focused: true }]);
  assert.equal(open.tabs.length, 0);
});

test('reactions: history keeps counts only, gateway events adjust a stored message, an update without the key keeps them', async () => {
  const THUMBS = '\u{1f44d}', WAVE = '\u{1f44b}';
  const page = hook();
  page.parse([{ ...message('r1'), reactions: [
    { emoji: { id: null, name: THUMBS }, count: 3, me: true, burst_colors: ['#fff'], count_details: { burst: 0, normal: 3 } },
    { emoji: { id: '123', name: 'party', animated: true }, count: 1, me: false },
  ] }]);
  const history = page.sent.find((item) => item.kind === 'history').data;
  assert.deepEqual(history[0].reactions, [{ id: null, name: THUMBS, animated: false, count: 3 }, { id: '123', name: 'party', animated: true, count: 1 }]);
  page.frame('MESSAGE_CREATE', message('plain'));
  assert.equal('reactions' in page.sent.find((item) => item.kind === 'message').data, false, 'a create carries no reactions key');
  page.frame('MESSAGE_REACTION_ADD', { user_id: '555', member: { user: { id: '555', username: 'reactor' } }, message_id: 'r1', channel_id: 'c', guild_id: 'g', emoji: { id: null, name: THUMBS }, burst: false });
  const added = page.sent.filter((item) => item.kind === 'reaction').at(-1).data;
  assert.deepEqual(added, { id: 'r1', channel_id: 'c', guild_id: 'g', op: 'add', emoji: { id: null, name: THUMBS, animated: false } });
  assert.doesNotMatch(JSON.stringify(page.sent), /555|reactor/, 'no reactor identity leaves the page');
  page.frame('MESSAGE_REACTION_REMOVE_ALL', { message_id: 'r1', channel_id: 'c', guild_id: 'g' });
  assert.deepEqual(page.sent.at(-1).data, { id: 'r1', channel_id: 'c', guild_id: 'g', op: 'clear', emoji: null });
  for (const d of [{ message_id: '', channel_id: 'c', emoji: { name: THUMBS } }, { message_id: 'r1', emoji: { name: THUMBS } }, { message_id: 'r1', channel_id: 'c', emoji: {} }]) page.frame('MESSAGE_REACTION_ADD', d);
  assert.equal(page.sent.filter((item) => item.kind === 'reaction').length, 2, 'events without ids or an emoji are dropped');

  const h = await harness();
  await h.page(); await h.send('ready');
  await h.send('channels', [{ id: 'c', guild_id: 'g' }]);
  await h.send('history', history);
  const captured = (await h.db.get('messages', 'r1')).captured_at;
  const react = (op, emoji, id = 'r1', guild_id = 'g') => h.send('reaction', { id, channel_id: 'c', guild_id, op, emoji });
  const reactions = async () => plain((await h.db.get('messages', 'r1')).reactions);
  const thumbs = { id: null, name: THUMBS, animated: false }, party = { id: '123', name: 'party', animated: true }, wave = { id: null, name: WAVE, animated: false };
  let rev = h.data.rev;
  h.advance(M); await react('add', thumbs);
  assert.deepEqual(await reactions(), [{ ...thumbs, count: 4 }, { ...party, count: 1 }]);
  assert.ok(h.data.rev > rev, 'a reaction publishes a revision');
  assert.equal(h.data.lastSignal, BASE + M, 'a reaction is gateway liveness');
  await react('add', wave);
  await react('remove', party);
  assert.deepEqual(await reactions(), [{ ...thumbs, count: 4 }, { ...wave, count: 1 }], 'a count reaching zero drops the chip');
  await react('add', { id: '123', name: 'renamed', animated: true });
  await react('remove', { id: '123', name: 'whatever', animated: true });
  assert.deepEqual(await reactions(), [{ ...thumbs, count: 4 }, { ...wave, count: 1 }], 'custom emoji match by id');
  await react('clear-emoji', thumbs);
  assert.deepEqual(await reactions(), [{ ...wave, count: 1 }]);
  await h.send('message', { ...message('r1'), guild_id: 'g', content: 'Edited', edited_timestamp: new Date(BASE + 2 * M).toISOString() });
  assert.equal((await h.db.get('messages', 'r1')).content, 'Edited');
  assert.deepEqual(await reactions(), [{ ...wave, count: 1 }], 'an update without reactions keeps them');
  await react('clear', null);
  assert.deepEqual(await reactions(), []);
  assert.equal((await h.db.get('messages', 'r1')).captured_at, captured, 'reactions never renew retention');
  rev = h.data.rev;
  await react('add', thumbs, 'ghost');
  assert.equal(await h.db.get('messages', 'ghost'), undefined, 'a reaction never creates a message');
  await react('add', thumbs, 'r1', null);
  assert.deepEqual(await reactions(), [], 'a reaction without a guild (DM) is ignored');
  assert.equal(h.data.rev, rev, 'no-op reactions publish nothing');
});
