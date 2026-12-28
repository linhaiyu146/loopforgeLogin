'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { afterEach, test } = require('node:test');

const { PollStore, normalizeState, createInitialState } = require('../src/pollStore');
const { createVoteServer } = require('../src/app');

const cleanupTasks = [];
const silentLogger = {
  warn() {},
  error() {},
};

afterEach(async () => {
  while (cleanupTasks.length > 0) {
    const task = cleanupTasks.pop();
    await task();
  }
});

function createTempDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vote-test-'));
  cleanupTasks.push(async () => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function createTempDataFile() {
  const dir = createTempDir();
  return path.join(dir, 'poll.json');
}

async function startServer(dataFile, options = {}) {
  const store = new PollStore(dataFile, { logger: options.storeLogger || silentLogger });
  const server = createVoteServer({
    store,
    corsOrigin: options.corsOrigin || '*',
    logger: silentLogger,
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  cleanupTasks.push(async () => {
    server.closeEventStreams();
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

function createSseReader(response) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  return {
    async nextPollState(timeoutMs = 3000) {
      const deadline = Date.now() + timeoutMs;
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
        if (done) throw new Error('SSE 流已结束');
        buffer += decoder.decode(value, { stream: true });
      }
      throw new Error('等待 SSE 事件超时');
    },
    async waitDone(timeoutMs = 2000) {
      const timer = new Promise((_, reject) => {
        setTimeout(() => reject(new Error('等待 SSE 结束超时')), timeoutMs).unref();
      });
      while (true) {
        const { done } = await Promise.race([reader.read(), timer]);
        if (done) return;
      }
    },
    async cancel() {
      await reader.cancel().catch(() => {});
    },
  };
}

test('GET /api/poll 返回固定初始状态（AC-1）', async () => {
  const { baseUrl } = await startServer(createTempDataFile());
  const response = await fetch(`${baseUrl}/api/poll`);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /application\/json/);
  const data = await response.json();

  assert.equal(data.question, '过去一年，AI 对你来说更像什么？');
  assert.equal(data.totalClicks, 0);
  assert.equal(data.revision, 0);
  assert.deepEqual(
    data.options.map(({ id, prefix, label, shortLabel, votes }) => ({
      id,
      prefix,
      label,
      shortLabel,
      votes,
    })),
    [
      { id: 'a', prefix: 'A', label: '玩具', shortLabel: '玩具', votes: 0 },
      { id: 'b', prefix: 'B', label: '工具', shortLabel: '工具', votes: 0 },
      { id: 'c', prefix: 'C', label: '同事', shortLabel: '同事', votes: 0 },
      { id: 'd', prefix: 'D', label: '我已经有一个 AI 团队', shortLabel: 'AI 团队', votes: 0 },
    ],
  );
});

test('POST /api/vote 连续投票累加票数、总点击与 revision（AC-2）', async () => {
  const { baseUrl } = await startServer(createTempDataFile());

  const first = await postJson(`${baseUrl}/api/vote`, { optionId: 'b' });
  assert.equal(first.status, 200);
  const afterFirst = await first.json();
  assert.equal(afterFirst.totalClicks, 1);
  assert.equal(afterFirst.revision, 1);
  assert.equal(afterFirst.options.find((option) => option.id === 'b').votes, 1);

  const second = await postJson(`${baseUrl}/api/vote`, { optionId: 'b' });
  const afterSecond = await second.json();
  assert.equal(afterSecond.totalClicks, 2);
  assert.equal(afterSecond.revision, 2);
  assert.equal(afterSecond.options.find((option) => option.id === 'b').votes, 2);

  const third = await postJson(`${baseUrl}/api/vote`, { optionId: 'd' });
  const afterThird = await third.json();
  assert.equal(afterThird.totalClicks, 3);
  assert.equal(afterThird.revision, 3);
  assert.equal(afterThird.options.find((option) => option.id === 'd').votes, 1);
  assert.equal(
    afterThird.totalClicks,
    afterThird.options.reduce((sum, option) => sum + option.votes, 0),
  );
});

test('非法输入与未知路径返回约定错误且状态不变（AC-3）', async () => {
  const { baseUrl } = await startServer(createTempDataFile());

  const invalid = await postJson(`${baseUrl}/api/vote`, { optionId: 'z' });
  assert.equal(invalid.status, 400);
  assert.equal((await invalid.json()).error, 'INVALID_OPTION');

  const missing = await postJson(`${baseUrl}/api/vote`, {});
  assert.equal(missing.status, 400);
  assert.equal((await missing.json()).error, 'MISSING_OPTION');

  const blank = await postJson(`${baseUrl}/api/vote`, { optionId: '   ' });
  assert.equal(blank.status, 400);
  assert.equal((await blank.json()).error, 'MISSING_OPTION');

  const nonString = await postJson(`${baseUrl}/api/vote`, { optionId: 123 });
  assert.equal(nonString.status, 400);
  assert.equal((await nonString.json()).error, 'MISSING_OPTION');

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

  const wrongMethod = await fetch(`${baseUrl}/api/vote`);
  assert.equal(wrongMethod.status, 404);
  assert.equal((await wrongMethod.json()).error, 'NOT_FOUND');

  const state = await (await fetch(`${baseUrl}/api/poll`)).json();
  assert.equal(state.totalClicks, 0);
  assert.equal(state.revision, 0);
  assert.ok(state.options.every((option) => option.votes === 0));
});

test('超过 16KB 的请求体返回 413 且状态不变', async () => {
  const { baseUrl } = await startServer(createTempDataFile());
  const body = JSON.stringify({ optionId: 'a', padding: 'x'.repeat(20 * 1024) });

  const response = await fetch(`${baseUrl}/api/vote`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
  });
  assert.equal(response.status, 413);
  const data = await response.json();
  assert.equal(data.error, 'PAYLOAD_TOO_LARGE');

  const state = await (await fetch(`${baseUrl}/api/poll`)).json();
  assert.equal(state.totalClicks, 0);
  assert.equal(state.revision, 0);
});

test('POST /api/reset 清零票数与总点击并递增 revision（AC-4）', async () => {
  const { baseUrl } = await startServer(createTempDataFile());
  await postJson(`${baseUrl}/api/vote`, { optionId: 'a' });
  await postJson(`${baseUrl}/api/vote`, { optionId: 'c' });

  const response = await fetch(`${baseUrl}/api/reset`, { method: 'POST' });
  assert.equal(response.status, 200);
  const state = await response.json();
  assert.equal(state.totalClicks, 0);
  assert.ok(state.options.every((option) => option.votes === 0));
  assert.equal(state.revision, 3);

  const nextVote = await (await postJson(`${baseUrl}/api/vote`, { optionId: 'c' })).json();
  assert.equal(nextVote.revision, 4);
  assert.equal(nextVote.totalClicks, 1);
  assert.equal(nextVote.options.find((option) => option.id === 'c').votes, 1);
});

test('投票结果落盘并在重启后恢复（AC-5）', async () => {
  const dataFile = createTempDataFile();
  const first = await startServer(dataFile);
  await postJson(`${first.baseUrl}/api/vote`, { optionId: 'a' });
  await postJson(`${first.baseUrl}/api/vote`, { optionId: 'd' });

  const saved = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
  assert.equal(saved.totalClicks, 2);
  assert.equal(saved.revision, 2);
  assert.equal(saved.options.find((option) => option.id === 'a').votes, 1);
  assert.equal(saved.options.find((option) => option.id === 'd').votes, 1);

  const second = await startServer(dataFile);
  const restored = await (await fetch(`${second.baseUrl}/api/poll`)).json();
  assert.equal(restored.totalClicks, 2);
  assert.equal(restored.revision, 2);
  assert.equal(restored.options.find((option) => option.id === 'a').votes, 1);
  assert.equal(restored.options.find((option) => option.id === 'd').votes, 1);
});

test('数据文件缺失、损坏或非对象时回退初始状态（AC-5）', async () => {
  const warnings = [];
  const logger = { warn: (message) => warnings.push(message), error() {} };

  const missingFile = createTempDataFile();
  const missingStore = new PollStore(missingFile, { logger });
  assert.equal(missingStore.getState().totalClicks, 0);
  assert.equal(missingStore.getState().revision, 0);
  assert.equal(warnings.length, 0);

  const corruptFile = createTempDataFile();
  fs.writeFileSync(corruptFile, '{not-json', 'utf8');
  const corruptStore = new PollStore(corruptFile, { logger });
  assert.equal(corruptStore.getState().totalClicks, 0);
  assert.equal(corruptStore.getState().revision, 0);
  assert.equal(warnings.length, 1);

  const arrayFile = createTempDataFile();
  fs.writeFileSync(arrayFile, '[]', 'utf8');
  const arrayStore = new PollStore(arrayFile, { logger });
  assert.equal(arrayStore.getState().totalClicks, 0);
  assert.equal(warnings.length, 2);
});

test('规范化补齐缺失选项、修正非法票数并重算 totalClicks', async () => {
  const dataFile = createTempDataFile();
  fs.writeFileSync(
    dataFile,
    JSON.stringify({
      question: '被手工篡改的题目',
      options: [
        { id: 'a', label: '篡改标签', votes: 2.9 },
        { id: 'b', votes: -3 },
        { id: 'c', votes: '5' },
        { id: 'x', votes: 99 },
      ],
      totalClicks: 999,
      revision: 5.7,
      updatedAt: '2026-01-02T03:04:05.000Z',
    }),
    'utf8',
  );

  const store = new PollStore(dataFile, { logger: silentLogger });
  const state = store.getState();
  assert.equal(state.question, '过去一年，AI 对你来说更像什么？');
  assert.deepEqual(
    state.options.map(({ id, label, votes }) => ({ id, label, votes })),
    [
      { id: 'a', label: '玩具', votes: 2 },
      { id: 'b', label: '工具', votes: 0 },
      { id: 'c', label: '同事', votes: 0 },
      { id: 'd', label: '我已经有一个 AI 团队', votes: 0 },
    ],
  );
  assert.equal(state.totalClicks, 2);
  assert.equal(state.revision, 5);
  assert.equal(state.updatedAt, '2026-01-02T03:04:05.000Z');

  const normalized = normalizeState({ options: null, revision: -2, updatedAt: 123 });
  assert.equal(normalized.totalClicks, 0);
  assert.equal(normalized.revision, 0);
  assert.equal(typeof normalized.updatedAt, 'string');
  assert.equal(createInitialState().totalClicks, 0);
});

test('落盘失败时返回 500 且不污染内存与已落盘状态', async () => {
  const dataFile = createTempDataFile();
  const { baseUrl, store } = await startServer(dataFile);
  await postJson(`${baseUrl}/api/vote`, { optionId: 'a' });

  const originalRenameSync = fs.renameSync;
  fs.renameSync = () => {
    throw new Error('模拟磁盘写入失败');
  };
  try {
    const response = await postJson(`${baseUrl}/api/vote`, { optionId: 'b' });
    assert.equal(response.status, 500);
    assert.equal((await response.json()).error, 'INTERNAL_ERROR');
  } finally {
    fs.renameSync = originalRenameSync;
  }

  const memoryState = store.getState();
  assert.equal(memoryState.totalClicks, 1);
  assert.equal(memoryState.revision, 1);
  assert.equal(memoryState.options.find((option) => option.id === 'a').votes, 1);
  assert.equal(memoryState.options.find((option) => option.id === 'b').votes, 0);

  const diskState = JSON.parse(fs.readFileSync(dataFile, 'utf8'));
  assert.equal(diskState.totalClicks, 1);
  assert.equal(diskState.revision, 1);
  const leftoverTemps = fs.readdirSync(path.dirname(dataFile)).filter((name) => name.endsWith('.tmp'));
  assert.deepEqual(leftoverTemps, []);

  const afterRecovery = await (await postJson(`${baseUrl}/api/vote`, { optionId: 'b' })).json();
  assert.equal(afterRecovery.totalClicks, 2);
  assert.equal(afterRecovery.revision, 2);
});

test('SSE 连接立即推送当前状态，投票与重置后广播最新状态（AC-6）', async () => {
  const { baseUrl } = await startServer(createTempDataFile());
  const controller = new AbortController();
  cleanupTasks.push(async () => controller.abort());

  const response = await fetch(`${baseUrl}/api/events`, { signal: controller.signal });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/event-stream/);
  assert.match(response.headers.get('cache-control'), /no-cache/);

  const sse = createSseReader(response);
  cleanupTasks.push(async () => sse.cancel());

  const initial = await sse.nextPollState();
  assert.equal(initial.totalClicks, 0);
  assert.equal(initial.revision, 0);

  await postJson(`${baseUrl}/api/vote`, { optionId: 'c' });
  const afterVote = await sse.nextPollState();
  assert.equal(afterVote.totalClicks, 1);
  assert.equal(afterVote.revision, 1);
  assert.equal(afterVote.options.find((option) => option.id === 'c').votes, 1);

  await fetch(`${baseUrl}/api/reset`, { method: 'POST' });
  const afterReset = await sse.nextPollState();
  assert.equal(afterReset.totalClicks, 0);
  assert.equal(afterReset.revision, 2);
  assert.ok(afterReset.options.every((option) => option.votes === 0));
});

test('关闭 SSE 流后请求结束且服务可正常关闭', async () => {
  const dataFile = createTempDataFile();
  const store = new PollStore(dataFile, { logger: silentLogger });
  const server = createVoteServer({ store, logger: silentLogger });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  cleanupTasks.push(
    () =>
      new Promise((resolve) => {
        server.closeEventStreams();
        server.closeAllConnections?.();
        server.close(resolve);
      }),
  );

  const controller = new AbortController();
  cleanupTasks.push(async () => controller.abort());
  const response = await fetch(`${baseUrl}/api/events`, { signal: controller.signal });
  const sse = createSseReader(response);
  cleanupTasks.push(async () => sse.cancel());
  const initial = await sse.nextPollState();
  assert.equal(initial.totalClicks, 0);

  server.closeEventStreams();
  await sse.waitDone();
});

test('CORS 默认与自定义来源、OPTIONS 预检与健康检查（AC-10）', async () => {
  const { baseUrl } = await startServer(createTempDataFile());

  const options = await fetch(`${baseUrl}/api/vote`, { method: 'OPTIONS' });
  assert.equal(options.status, 204);
  assert.equal(options.headers.get('access-control-allow-origin'), '*');
  assert.match(options.headers.get('access-control-allow-methods'), /POST/);
  assert.match(options.headers.get('access-control-allow-headers'), /Content-Type/);

  const poll = await fetch(`${baseUrl}/api/poll`);
  assert.equal(poll.headers.get('access-control-allow-origin'), '*');
  assert.match(poll.headers.get('cache-control'), /no-store/);

  const healthResponse = await fetch(`${baseUrl}/api/health`);
  assert.equal(healthResponse.status, 200);
  const health = await healthResponse.json();
  assert.equal(health.status, 'ok');
  assert.equal(health.service, 'ai-impression-vote-backend');
  assert.ok(!Number.isNaN(Date.parse(health.time)));

  const custom = await startServer(createTempDataFile(), { corsOrigin: 'http://example.test' });
  const customPoll = await fetch(`${custom.baseUrl}/api/poll`);
  assert.equal(customPoll.headers.get('access-control-allow-origin'), 'http://example.test');
});
