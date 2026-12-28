'use strict';

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const publicDir = path.join(__dirname, 'public');
const indexTemplatePath = path.join(publicDir, 'index.html');
const port = Number(process.env.PORT || 8080);
const host = process.env.HOST || '0.0.0.0';
const backendBase = new URL(process.env.BACKEND_URL || 'http://127.0.0.1:3001');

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
  '.ico': 'image/x-icon',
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

function normalizeState(rawState) {
  const rawOptions = rawState && Array.isArray(rawState.options) ? rawState.options : [];
  const options = DEFAULT_OPTIONS.map((definition) => {
    const saved = rawOptions.find((item) => item && item.id === definition.id);
    const votes = saved && Number.isFinite(saved.votes) ? Math.max(0, Math.floor(saved.votes)) : 0;
    return { ...definition, votes };
  });
  return {
    question: rawState && typeof rawState.question === 'string' ? rawState.question : DEFAULT_QUESTION,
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
    const request = http.get(
      {
        protocol: backendBase.protocol,
        hostname: backendBase.hostname,
        port: backendBase.port || 80,
        path: '/api/poll',
        timeout: 1200,
      },
      (response) => {
        let body = '';
        response.setEncoding('utf8');
        response.on('data', (chunk) => {
          body += chunk;
        });
        response.on('end', () => {
          try {
            const parsed = JSON.parse(body);
            resolve(parsed && Array.isArray(parsed.options) ? parsed : null);
          } catch (error) {
            resolve(null);
          }
        });
      },
    );
    request.on('timeout', () => {
      request.destroy();
      resolve(null);
    });
    request.on('error', () => resolve(null));
  });
}

function serveIndexHtml(req, res) {
  fs.readFile(indexTemplatePath, 'utf8', (readError, template) => {
    if (readError) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Failed to load index.html');
      return;
    }
    fetchBackendPoll()
      .then((state) => {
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
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Failed to render index.html');
      });
  });
}

function proxyApiRequest(req, res) {
  const headers = { ...req.headers, host: backendBase.host };
  const proxyReq = http.request(
    {
      protocol: backendBase.protocol,
      hostname: backendBase.hostname,
      port: backendBase.port || 80,
      method: req.method,
      path: req.url,
      headers,
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(res);
    },
  );

  proxyReq.on('error', (error) => {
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
  req.pipe(proxyReq);
}

const server = http.createServer((req, res) => {
  const method = req.method || 'GET';

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url || '/', 'http://localhost').pathname);
  } catch (error) {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Request');
    return;
  }

  // 将 /api 请求转发到独立部署的后端服务，便于通过单一入口访问与预览
  if (pathname === '/api' || pathname.startsWith('/api/')) {
    proxyApiRequest(req, res);
    return;
  }

  if (method !== 'GET' && method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8', Allow: 'GET, HEAD' });
    res.end('Method Not Allowed');
    return;
  }

  if (pathname === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ status: 'ok', service: 'ai-impression-vote-frontend' }));
    return;
  }

  // 首页由服务端注入后端当前票数，保证即使页面脚本未执行也能看到后端数据
  if (pathname === '/' || pathname === '/index.html') {
    serveIndexHtml(req, res);
    return;
  }

  const relativePath = pathname.replace(/^\/+/, '');
  const filePath = path.resolve(publicDir, relativePath);
  if (filePath !== publicDir && !filePath.startsWith(`${publicDir}${path.sep}`)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  fs.stat(filePath, (statError, stats) => {
    if (statError || !stats.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const contentType = MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': stats.size,
      'Cache-Control': 'no-cache',
    });
    if (method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(filePath).pipe(res);
  });
});

server.listen(port, host, () => {
  console.log(`[vote-frontend] 静态页面已启动：http://localhost:${port}`);
  console.log(`[vote-frontend] /api 代理目标：${backendBase.origin}`);
});

function shutdown(signal) {
  console.log(`[vote-frontend] 收到 ${signal}，正在关闭服务…`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
