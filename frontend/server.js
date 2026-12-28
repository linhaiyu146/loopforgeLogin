'use strict';

const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const path = require('node:path');

const publicDir = path.join(__dirname, 'public');
const indexTemplatePath = path.join(publicDir, 'index.html');
const port = Number(process.env.PORT || 8080);
const host = process.env.HOST || '0.0.0.0';

let backendBase;
try {
  backendBase = new URL(process.env.BACKEND_URL || 'http://127.0.0.1:3001');
} catch (error) {
  console.error(`[vote-frontend] BACKEND_URL 不是合法地址：${process.env.BACKEND_URL}`);
  process.exit(1);
}
if (backendBase.protocol !== 'http:' && backendBase.protocol !== 'https:') {
  console.error(`[vote-frontend] BACKEND_URL 仅支持 http/https：${backendBase.href}`);
  process.exit(1);
}

// 根据代理目标协议选择内置 http/https 模块
const transport = backendBase.protocol === 'https:' ? https : http;
const backendPort = backendBase.port || (backendBase.protocol === 'https:' ? 443 : 80);

const DEFAULT_QUESTION = '过去一年，AI 对你来说更像什么？';
const DEFAULT_OPTIONS = Object.freeze([
  { id: 'a', prefix: 'A', label: '玩具', shortLabel: '玩具' },
  { id: 'b', prefix: 'B', label: '工具', shortLabel: '工具' },
  { id: 'c', prefix: 'C', label: '同事', shortLabel: '同事' },
  { id: 'd', prefix: 'D', label: '我已经有一个 AI 团队', shortLabel: 'AI 团队' },
]);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => {
    switch (character) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

/**
 * 对后端返回状态做兜底规范化，保证 SSR 始终可以渲染固定题目与四个选项。
 */
function normalizeState(rawState) {
  const rawOptions = rawState && Array.isArray(rawState.options) ? rawState.options : [];
  const options = DEFAULT_OPTIONS.map((definition) => {
    const saved = rawOptions.find((item) => item && typeof item === 'object' && item.id === definition.id);
    const votes = saved && Number.isFinite(saved.votes) ? Math.max(0, Math.floor(saved.votes)) : 0;
    return { ...definition, votes };
  });
  const question =
    rawState && typeof rawState.question === 'string' && rawState.question
      ? rawState.question
      : DEFAULT_QUESTION;
  return {
    question,
    options,
    totalClicks: options.reduce((sum, option) => sum + option.votes, 0),
  };
}

function renderOptionList(state) {
  return state.options
    .map((option) => {
      const id = escapeHtml(option.id);
      const prefix = escapeHtml(option.prefix);
      const label = escapeHtml(option.label);
      return [
        '<li class="option-item">',
        `<button type="button" class="option-btn" data-option-id="${id}" aria-label="投给 ${prefix} ${label}">`,
        `<span class="option-label"><span class="option-prefix">${prefix}.</span><span class="option-text">${label}</span></span>`,
        `<span class="option-count" data-option-id="${id}">${option.votes}</span>`,
        '</button>',
        '</li>',
      ].join('');
    })
    .join('\n            ');
}

function renderChartColumns(state) {
  const maxVotes = state.options.reduce((max, option) => Math.max(max, option.votes), 0);
  return state.options
    .map((option) => {
      const heightPercent = maxVotes > 0 ? (option.votes / maxVotes) * 100 : 0;
      const hasVotesClass = option.votes > 0 ? ' has-votes' : '';
      const id = escapeHtml(option.id);
      const prefix = escapeHtml(option.prefix);
      const shortLabel = escapeHtml(option.shortLabel || option.label);
      return [
        `<div class="bar-col${hasVotesClass}" data-option-id="${id}">`,
        `<div class="bar-area"><div class="bar-stack" style="height: ${heightPercent.toFixed(2)}%"><span class="bar-count">${option.votes}</span><div class="bar-fill"></div></div></div>`,
        '<div class="bar-axis"></div>',
        `<div class="bar-label"><span class="bar-prefix">${prefix}</span><span>${shortLabel}</span></div>`,
        '</div>',
      ].join('');
    })
    .join('\n              ');
}

function renderIndexHtml(template, rawState) {
  const state = normalizeState(rawState);
  const summary = state.options
    .map((option) => `${option.prefix} ${option.label} ${option.votes} 票`)
    .join('，');

  return template
    .replace(
      /<h1 id="poll-question" class="question">[\s\S]*?<\/h1>/,
      `<h1 id="poll-question" class="question">${escapeHtml(state.question)}</h1>`,
    )
    .replace(
      /(<span id="total-clicks" class="counter-value">)\d*(<\/span>)/,
      `$1${state.totalClicks}$2`,
    )
    .replace(
      /<!-- SSR:OPTIONS:START -->[\s\S]*?<!-- SSR:OPTIONS:END -->/,
      `<!-- SSR:OPTIONS:START -->\n            ${renderOptionList(state)}\n            <!-- SSR:OPTIONS:END -->`,
    )
    .replace(
      /<div id="waiting" class="waiting[^"]*">/,
      `<div id="waiting" class="waiting${state.totalClicks > 0 ? ' is-hidden' : ''}">`,
    )
    .replace(
      /(<div id="chart" class="chart" role="img" aria-label=")[^"]*(")/,
      `$1${escapeHtml(`各选项得票柱状图：${summary}`)}$2`,
    )
    .replace(
      /<!-- SSR:CHART:START -->[\s\S]*?<!-- SSR:CHART:END -->/,
      `<!-- SSR:CHART:START -->\n              ${renderChartColumns(state)}\n              <!-- SSR:CHART:END -->`,
    );
}

function fetchBackendPoll() {
  return new Promise((resolve) => {
    let settled = false;
    let body = '';
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };

    const request = transport.get(
      {
        protocol: backendBase.protocol,
        hostname: backendBase.hostname,
        port: backendPort,
        path: '/api/poll',
        timeout: 1200,
      },
      (response) => {
        if (response.statusCode !== 200) {
          response.resume();
          finish(null);
          return;
        }
        response.setEncoding('utf8');
        response.on('data', (chunk) => {
          body += chunk;
          if (body.length > 1024 * 1024) {
            request.destroy();
            finish(null);
          }
        });
        response.on('end', () => {
          try {
            const parsed = JSON.parse(body);
            finish(parsed && Array.isArray(parsed.options) ? parsed : null);
          } catch (error) {
            finish(null);
          }
        });
        response.on('error', () => finish(null));
      },
    );
    request.on('timeout', () => {
      request.destroy();
      finish(null);
    });
    request.on('error', () => finish(null));
  });
}

function serveIndexHtml(req, res) {
  if (res.writableEnded || res.destroyed) return;
  fs.readFile(indexTemplatePath, 'utf8', (readError, template) => {
    if (res.writableEnded || res.destroyed) return;
    if (readError) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Failed to load index.html');
      return;
    }
    fetchBackendPoll()
      .then((state) => {
        if (res.writableEnded || res.destroyed) return;
        const html = renderIndexHtml(template, state);
        const body = Buffer.from(html, 'utf8');
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Length': body.length,
          'Cache-Control': 'no-store',
        });
        res.end(req.method === 'HEAD' ? undefined : body);
      })
      .catch(() => {
        if (res.writableEnded || res.destroyed) return;
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Failed to render index.html');
      });
  });
}

const activeProxyRequests = new Set();

function proxyApiRequest(req, res) {
  const headers = { ...req.headers, host: backendBase.host };
  const proxyReq = transport.request(
    {
      protocol: backendBase.protocol,
      hostname: backendBase.hostname,
      port: backendPort,
      method: req.method,
      path: req.url,
      headers,
    },
    (proxyRes) => {
      if (res.destroyed || res.writableEnded) {
        proxyRes.resume();
        return;
      }
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(res);
      proxyRes.on('error', () => {
        if (!res.writableEnded) {
          res.destroy();
        }
      });
    },
  );

  activeProxyRequests.add(proxyReq);
  const cleanup = () => activeProxyRequests.delete(proxyReq);
  proxyReq.on('close', cleanup);
  proxyReq.on('error', (error) => {
    cleanup();
    if (res.destroyed || res.writableEnded) return;
    if (res.headersSent) {
      res.end();
      return;
    }
    const payload = JSON.stringify({
      error: 'BAD_GATEWAY',
      message: `后端服务不可用（${backendBase.origin}）：${error.message}`,
    });
    res.writeHead(502, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(payload),
      'Cache-Control': 'no-store',
    });
    res.end(payload);
  });

  req.on('aborted', () => proxyReq.destroy());
  res.on('close', () => {
    cleanup();
    if (!res.writableFinished) {
      proxyReq.destroy();
    }
  });
  req.pipe(proxyReq);
}

function sendPlain(res, statusCode, message, extraHeaders = {}) {
  const body = Buffer.from(message, 'utf8');
  res.writeHead(statusCode, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': body.length,
    ...extraHeaders,
  });
  res.end(body);
}

function serveStatic(req, res, pathname) {
  const relativePath = pathname.replace(/^\/+/, '');
  const filePath = path.resolve(publicDir, relativePath);
  if (filePath !== publicDir && !filePath.startsWith(`${publicDir}${path.sep}`)) {
    sendPlain(res, 403, 'Forbidden');
    return;
  }

  fs.stat(filePath, (statError, stats) => {
    if (statError || !stats.isFile()) {
      sendPlain(res, 404, 'Not Found');
      return;
    }
    const contentType = MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': stats.size,
      'Cache-Control': 'no-cache',
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    const stream = fs.createReadStream(filePath);
    stream.on('error', () => {
      if (!res.writableEnded) {
        res.destroy();
      }
    });
    stream.pipe(res);
  });
}

const server = http.createServer((req, res) => {
  const method = req.method || 'GET';

  let pathname;
  try {
    const rawPath = new URL(req.url || '/', 'http://localhost').pathname;
    pathname = decodeURIComponent(rawPath);
  } catch (error) {
    sendPlain(res, 400, 'Bad Request');
    return;
  }
  if (pathname.includes('\0')) {
    sendPlain(res, 400, 'Bad Request');
    return;
  }

  // /api 前缀（含 POST、OPTIONS、SSE）一律转发到独立后端服务
  if (pathname === '/api' || pathname.startsWith('/api/')) {
    proxyApiRequest(req, res);
    return;
  }

  if (method !== 'GET' && method !== 'HEAD') {
    sendPlain(res, 405, 'Method Not Allowed', { Allow: 'GET, HEAD' });
    return;
  }

  if (pathname === '/healthz') {
    const payload = JSON.stringify({ status: 'ok', service: 'ai-impression-vote-frontend' });
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(payload),
    });
    res.end(method === 'HEAD' ? undefined : payload);
    return;
  }

  // 首页每次请求读取模板并向后端拉取当前状态，进行 SSR 注入
  if (pathname === '/' || pathname === '/index.html') {
    serveIndexHtml(req, res);
    return;
  }

  serveStatic(req, res, pathname);
});

server.listen(port, host, () => {
  console.log(`[vote-frontend] 静态页面已启动：http://localhost:${port}`);
  console.log(`[vote-frontend] /api 代理目标：${backendBase.origin}`);
});

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[vote-frontend] 收到 ${signal}，正在关闭服务…`);

  // 中止进行中的代理/SSE 上游请求，避免长连接阻塞退出
  for (const proxyReq of activeProxyRequests) {
    try {
      proxyReq.destroy();
    } catch (error) {
      // 忽略关闭过程中的错误
    }
  }
  activeProxyRequests.clear();

  server.close(() => process.exit(0));
  server.closeIdleConnections?.();
  setTimeout(() => server.closeAllConnections?.(), 100).unref();
  setTimeout(() => process.exit(1), 5000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
