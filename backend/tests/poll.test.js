'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { afterEach, test } = require('node:test');

const { PollStore } = require('../src/pollStore');
const { createVoteServer } = require('../src/app');

const cleanupTasks = [];

afterEach(async () => {
  while (cleanupTasks.length > 0) {
    const task = cleanupTasks.pop();
    await task();
  }
});

function createTempDataFile() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vote-test-'));
  const file = path.join(dir, 'poll.json');
  cleanupTasks.push(async () => fs.rmSync(dir, { recursive: true, force: true }));
  return file;
}

async function startServer(dataFile) {
  const store = new PollStore(dataFile);
  const server = createVoteServer({ store, logger: { error() {} } });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  cleanupTasks.push(async () => {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  });
  return { store, server, baseUrl };
}

async function postJson(url, body) {
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

test('GET /api/poll returns the initial poll state', async () => {
  const { baseUrl } = await startServer(createTempDataFile());
  const response = await fetch(`${baseUrl}/api/poll`);
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.question, '过去一年，AI 对你来说更像什么？');
  assert.equal(data.totalClicks, 0);
  assert.equal(data.revision, 0);
  assert.deepEqual(
    data.options.map(({ id, prefix, label, votes }) => ({ id, prefix, label, votes })),
    [
      { id: 'a', prefix: 'A', label: '玩具', votes: 0 },
      { id: 'b', prefix: 'B', label: '工具', votes: 0 },
      { id: 'c', prefix: 'C', label: '同事', votes: 0 },
      { id: 'd', prefix: 'D', label: '我已经有一个 AI 团队', votes: 0 },
    ],
  );
});

test('POST /api/vote increments the selected option and total clicks', async () => {
  const { baseUrl } = await startServer(createTempDataFile());

  const first = await postJson(`${baseUrl}/api/vote`, { optionId: 'b' });
  assert.equal(first.status, 200);
  const afterFirst = await first.json();
  assert.equal(afterFirst.totalClicks, 1);
  assert.equal(afterFirst.revision, 1);
  assert.equal(afterFirst.options.find((o) => o.id === 'b').votes, 1);

  const second = await postJson(`${baseUrl}/api/vote`, { optionId: 'b' });
  assert.equal(second.status, 200);
  const afterSecond = await second.json();
  assert.equal(afterSecond.totalClicks, 2);
  assert.equal(afterSecond.revision, 2);
  assert.equal(afterSecond.options.find((o) => o.id === 'b').votes, 2);

  const third = await postJson(`${baseUrl}/api/vote`, { optionId: 'd' });
  const afterThird = await third.json();
  assert.equal(afterThird.totalClicks, 3);
  assert.equal(afterThird.options.find((o) => o.id === 'd').votes, 1);
});

test('POST /api/vote rejects invalid, missing and malformed input', async () => {
  const { baseUrl } = await startServer(createTempDataFile());

  const invalid = await postJson(`${baseUrl}/api/vote`, { optionId: 'z' });
  assert.equal(invalid.status, 400);
  assert.equal((await invalid.json()).error, 'INVALID_OPTION');

  const missing = await postJson(`${baseUrl}/api/vote`, {});
  assert.equal(missing.status, 400);
  assert.equal((await missing.json()).error, 'MISSING_OPTION');

  const malformed = await fetch(`${baseUrl}/api/vote`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{bad json',
  });
  assert.equal(malformed.status, 400);
  assert.equal((await malformed.json()).error, 'INVALID_JSON');

  const notFound = await fetch(`${baseUrl}/api/unknown`);
  assert.equal(notFound.status, 404);
  assert.equal((await notFound.json()).error, 'NOT_FOUND');

  const state = await (await fetch(`${baseUrl}/api/poll`)).json();
  assert.equal(state.totalClicks, 0);
});

test('POST /api/reset clears every option and total clicks', async () => {
  const { baseUrl } = await startServer(createTempDataFile());
  await postJson(`${baseUrl}/api/vote`, { optionId: 'a' });
  await postJson(`${baseUrl}/api/vote`, { optionId: 'c' });

  const response = await fetch(`${baseUrl}/api/reset`, { method: 'POST' });
  assert.equal(response.status, 200);
  const state = await response.json();
  assert.equal(state.totalClicks, 0);
  assert.ok(state.options.every((option) => option.votes === 0));
  assert.equal(state.revision, 3);
});

test('votes are persisted to disk and restored after restart', async () => {
  const dataFile = createTempDataFile();
  const first = await startServer(dataFile);
  await postJson(`${first.baseUrl}/api/vote`, { optionId: 'a' });
  await postJson(`${first.baseUrl}/api/vote`, { optionId: 'd' });

  const saved = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
  assert.equal(saved.totalClicks, 2);
  assert.equal(saved.options.find((o) => o.id === 'd').votes, 1);

  const second = await startServer(dataFile);
  const restored = await (await fetch(`${second.baseUrl}/api/poll`)).json();
  assert.equal(restored.totalClicks, 2);
  assert.equal(restored.revision, 2);
  assert.equal(restored.options.find((o) => o.id === 'a').votes, 1);
  assert.equal(restored.options.find((o) => o.id === 'd').votes, 1);
});

test('SSE stream pushes updated state after vote and reset', async () => {
  const { baseUrl } = await startServer(createTempDataFile());
  const controller = new AbortController();
  cleanupTasks.push(async () => controller.abort());

  const response = await fetch(`${baseUrl}/api/events`, { signal: controller.signal });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/event-stream/);

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  cleanupTasks.push(async () => {
    await reader.cancel().catch(() => {});
  });

  async function nextPollState() {
    const deadline = Date.now() + 3000;
    while (Date.now() < deadline) {
      const separatorIndex = buffer.indexOf('\n\n');
      if (separatorIndex >= 0) {
        const frame = buffer.slice(0, separatorIndex);
        buffer = buffer.slice(separatorIndex + 2);
        if (frame.includes('event: poll')) {
          const dataLine = frame.split('\n').find((line) => line.startsWith('data: '));
          if (dataLine) return JSON.parse(dataLine.slice(6));
        }
        continue;
      }
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
    }
    throw new Error('等待 SSE 事件超时');
  }

  const initial = await nextPollState();
  assert.equal(initial.totalClicks, 0);

  await postJson(`${baseUrl}/api/vote`, { optionId: 'c' });
  const afterVote = await nextPollState();
  assert.equal(afterVote.totalClicks, 1);
  assert.equal(afterVote.options.find((o) => o.id === 'c').votes, 1);

  await fetch(`${baseUrl}/api/reset`, { method: 'POST' });
  const afterReset = await nextPollState();
  assert.equal(afterReset.totalClicks, 0);
  assert.ok(afterReset.options.every((option) => option.votes === 0));
  assert.equal(afterReset.revision, 2);
});

test('CORS headers are present on API and SSE responses', async () => {
  const { baseUrl } = await startServer(createTempDataFile());

  const options = await fetch(`${baseUrl}/api/vote`, { method: 'OPTIONS' });
  assert.equal(options.status, 204);
  assert.equal(options.headers.get('access-control-allow-origin'), '*');
  assert.match(options.headers.get('access-control-allow-methods'), /POST/);

  const poll = await fetch(`${baseUrl}/api/poll`);
  assert.equal(poll.headers.get('access-control-allow-origin'), '*');
});
