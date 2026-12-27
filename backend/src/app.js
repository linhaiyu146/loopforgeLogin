'use strict';

const http = require('node:http');

const MAX_BODY_BYTES = 16 * 1024;
const HEARTBEAT_INTERVAL_MS = 15 * 1000;

class HttpError extends Error {
  constructor(statusCode, code, message) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let finished = false;

    const fail = (error) => {
      if (finished) return;
      finished = true;
      reject(error);
    };

    req.on('data', (chunk) => {
      if (finished) return;
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        fail(new HttpError(413, 'PAYLOAD_TOO_LARGE', '请求体过大'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (finished) return;
      finished = true;
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        resolve(parsed && typeof parsed === 'object' ? parsed : {});
      } catch (error) {
        reject(new HttpError(400, 'INVALID_JSON', '请求体不是合法的 JSON'));
      }
    });
    req.on('error', (error) => fail(error));
  });
}

function createVoteServer({ store, corsOrigin = '*', logger = console }) {
  if (!store) {
    throw new Error('createVoteServer requires a store');
  }

  /** @type {Set<import('node:http').ServerResponse>} */
  const sseClients = new Set();

  function corsHeaders() {
    return {
      'Access-Control-Allow-Origin': corsOrigin,
      'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '600',
    };
  }

  function sendJson(res, statusCode, data) {
    const payload = JSON.stringify(data);
    res.writeHead(statusCode, {
      ...corsHeaders(),
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(payload),
      'Cache-Control': 'no-store',
    });
    res.end(payload);
  }

  function sendError(res, statusCode, code, message) {
    sendJson(res, statusCode, { error: code, message });
  }

  function broadcast(state) {
    const frame = `event: poll\ndata: ${JSON.stringify(state)}\n\n`;
    for (const client of sseClients) {
      try {
        client.write(frame);
      } catch (error) {
        sseClients.delete(client);
      }
    }
  }

  function openEventStream(req, res) {
    res.writeHead(200, {
      ...corsHeaders(),
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write(': connected\n\n');
    res.write(`event: poll\ndata: ${JSON.stringify(store.getState())}\n\n`);

    sseClients.add(res);
    const heartbeat = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch (error) {
        clearInterval(heartbeat);
        sseClients.delete(res);
      }
    }, HEARTBEAT_INTERVAL_MS);
    if (typeof heartbeat.unref === 'function') {
      heartbeat.unref();
    }

    const cleanup = () => {
      clearInterval(heartbeat);
      sseClients.delete(res);
    };
    req.on('close', cleanup);
    res.on('error', cleanup);
  }

  async function handleRequest(req, res) {
    const method = req.method || 'GET';
    let url;
    try {
      url = new URL(req.url || '/', 'http://localhost');
    } catch (error) {
      sendError(res, 400, 'BAD_REQUEST', '非法的请求地址');
      return;
    }
    const pathname = url.pathname.replace(/\/+$/, '') || '/';

    if (method === 'OPTIONS') {
      res.writeHead(204, corsHeaders());
      res.end();
      return;
    }

    if (method === 'GET' && pathname === '/api/health') {
      sendJson(res, 200, { status: 'ok', service: 'ai-impression-vote-backend', time: new Date().toISOString() });
      return;
    }

    if (method === 'GET' && pathname === '/api/poll') {
      sendJson(res, 200, store.getState());
      return;
    }

    if (method === 'GET' && pathname === '/api/events') {
      openEventStream(req, res);
      return;
    }

    if (method === 'POST' && pathname === '/api/vote') {
      const body = await readJsonBody(req);
      const optionId = typeof body.optionId === 'string' ? body.optionId.trim() : '';
      if (!optionId) {
        throw new HttpError(400, 'MISSING_OPTION', '缺少 optionId 参数');
      }
      if (!store.hasOption(optionId)) {
        throw new HttpError(400, 'INVALID_OPTION', `无效的选项：${optionId}`);
      }
      const state = store.vote(optionId);
      broadcast(state);
      sendJson(res, 200, state);
      return;
    }

    if (method === 'POST' && pathname === '/api/reset') {
      const state = store.reset();
      broadcast(state);
      sendJson(res, 200, state);
      return;
    }

    sendError(res, 404, 'NOT_FOUND', `未找到接口：${method} ${pathname}`);
  }

  const server = http.createServer((req, res) => {
    Promise.resolve()
      .then(() => handleRequest(req, res))
      .catch((error) => {
        if (res.headersSent) {
          res.end();
          return;
        }
        if (error instanceof HttpError) {
          sendError(res, error.statusCode, error.code, error.message);
          return;
        }
        logger.error('[vote-server] 请求处理失败：', error);
        sendError(res, 500, 'INTERNAL_ERROR', '服务器内部错误');
      });
  });

  server.on('close', () => {
    for (const client of sseClients) {
      try {
        client.end();
      } catch (error) {
        // ignore
      }
    }
    sseClients.clear();
  });

  return server;
}

module.exports = {
  HttpError,
  createVoteServer,
};
