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

/**
 * 读取请求体并解析为 JSON。
 * - 超过 limit 时停止累积并排空请求流，之后 reject 413，确保客户端能收到约定错误响应
 * - 空 body 解析为 {}
 * - 非对象 JSON（如字符串/数字/null）按空对象处理，交由字段校验返回 MISSING_OPTION
 */
function readJsonBody(req, limit = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;
    let settled = false;

    const fail = (error) => {
      if (settled) return;
      settled = true;
      reject(error);
    };

    req.on('data', (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (tooLarge) {
        // 已超限：继续消费请求流但不再累积
        return;
      }
      if (size > limit) {
        tooLarge = true;
        chunks.length = 0;
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      if (tooLarge) {
        fail(new HttpError(413, 'PAYLOAD_TOO_LARGE', '请求体过大'));
        return;
      }
      if (chunks.length === 0) {
        settled = true;
        resolve({});
        return;
      }
      let parsed;
      try {
        parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch (error) {
        fail(new HttpError(400, 'INVALID_JSON', '请求体不是合法的 JSON'));
        return;
      }
      settled = true;
      resolve(parsed && typeof parsed === 'object' ? parsed : {});
    });

    req.on('error', (error) => fail(error));
    req.on('aborted', () => fail(new Error('请求已被客户端中止')));
  });
}

function createVoteServer({ store, corsOrigin = '*', logger = console } = {}) {
  if (!store) {
    throw new Error('createVoteServer requires a store');
  }
  const log = logger || console;

  /** @type {Map<import('node:http').ServerResponse, NodeJS.Timeout>} */
  const sseClients = new Map();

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

  function removeSseClient(res) {
    const heartbeat = sseClients.get(res);
    if (heartbeat) {
      clearInterval(heartbeat);
    }
    sseClients.delete(res);
  }

  function closeEventStreams() {
    for (const [res, heartbeat] of sseClients) {
      clearInterval(heartbeat);
      sseClients.delete(res);
      try {
        if (!res.writableEnded) {
          res.end();
        }
      } catch (error) {
        // 忽略关闭过程中的写入错误
      }
    }
  }

  function broadcast(state) {
    const frame = `event: poll\ndata: ${JSON.stringify(state)}\n\n`;
    for (const res of [...sseClients.keys()]) {
      if (res.writableEnded || res.destroyed) {
        removeSseClient(res);
        continue;
      }
      try {
        res.write(frame);
      } catch (error) {
        removeSseClient(res);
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
    if (typeof res.flushHeaders === 'function') {
      res.flushHeaders();
    }
    res.write(': connected\n\n');
    res.write(`event: poll\ndata: ${JSON.stringify(store.getState())}\n\n`);

    const heartbeat = setInterval(() => {
      if (res.writableEnded || res.destroyed) {
        removeSseClient(res);
        return;
      }
      try {
        res.write(': ping\n\n');
      } catch (error) {
        removeSseClient(res);
      }
    }, HEARTBEAT_INTERVAL_MS);
    if (typeof heartbeat.unref === 'function') {
      heartbeat.unref();
    }
    sseClients.set(res, heartbeat);

    const cleanup = () => removeSseClient(res);
    req.on('close', cleanup);
    res.on('close', cleanup);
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
      sendJson(res, 200, {
        status: 'ok',
        service: 'ai-impression-vote-backend',
        time: new Date().toISOString(),
      });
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
      const body = await readJsonBody(req, MAX_BODY_BYTES);
      const optionId = typeof body.optionId === 'string' ? body.optionId.trim() : '';
      if (!optionId) {
        throw new HttpError(400, 'MISSING_OPTION', '缺少 optionId 参数');
      }
      if (!store.hasOption(optionId)) {
        throw new HttpError(400, 'INVALID_OPTION', `无效的选项：${optionId}`);
      }
      const state = store.vote(optionId);
      if (!state) {
        throw new HttpError(400, 'INVALID_OPTION', `无效的选项：${optionId}`);
      }
      broadcast(state);
      sendJson(res, 200, state);
      return;
    }

    if (method === 'POST' && pathname === '/api/reset') {
      // 重置接口不需要请求体，排空以保持连接可复用
      req.resume();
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
          if (!res.writableEnded) {
            res.end();
          }
          return;
        }
        if (error instanceof HttpError) {
          sendError(res, error.statusCode, error.code, error.message);
          return;
        }
        log.error('[vote-server] 请求处理失败：', error);
        sendError(res, 500, 'INTERNAL_ERROR', '服务器内部错误');
      });
  });

  server.closeEventStreams = closeEventStreams;

  server.on('close', () => {
    closeEventStreams();
  });

  return server;
}

module.exports = {
  HttpError,
  createVoteServer,
  readJsonBody,
  MAX_BODY_BYTES,
};
