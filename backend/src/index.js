'use strict';

const path = require('node:path');
const { PollStore } = require('./pollStore');
const { createVoteServer } = require('./app');

const port = Number(process.env.PORT || 3001);
const host = process.env.HOST || '0.0.0.0';
const dataFile = process.env.POLL_DATA_FILE || path.join(__dirname, '..', 'data', 'poll.json');
const corsOrigin = process.env.CORS_ORIGIN || '*';

const store = new PollStore(dataFile);
const server = createVoteServer({ store, corsOrigin });

server.listen(port, host, () => {
  console.log(`[vote-backend] 数据文件：${dataFile}`);
  console.log(`[vote-backend] 服务已启动：http://localhost:${port}`);
});

function shutdown(signal) {
  console.log(`[vote-backend] 收到 ${signal}，正在关闭服务…`);
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
