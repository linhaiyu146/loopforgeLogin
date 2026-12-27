# 投票大屏后端

Node.js 原生 `http` 实现，无第三方依赖，默认端口 `3001`。

## 启动

```bash
npm start   # 生产/普通启动
npm run dev # 文件变更自动重启（Node 22+）
npm test    # 运行测试
```

## 接口

- `GET /api/health` — 健康检查
- `GET /api/poll` — 获取投票状态（题目、选项票数、总点击次数、revision、updatedAt）
- `POST /api/vote` — 投票，Body：`{ "optionId": "a" }`
- `POST /api/reset` — 重置全部票数
- `GET /api/events` — SSE 事件流，事件名 `poll`，连接时先推送当前状态，之后每次投票/重置推送最新状态

错误响应统一为 `{ "error": "CODE", "message": "说明" }`。

## 持久化

投票状态保存在 `data/poll.json`（可通过 `POLL_DATA_FILE` 修改）。写入采用临时文件 + 原子重命名，重启后自动恢复。

## 环境变量

- `PORT`：监听端口，默认 `3001`
- `HOST`：监听地址，默认 `0.0.0.0`
- `POLL_DATA_FILE`：数据文件路径，默认 `data/poll.json`
- `CORS_ORIGIN`：CORS 允许来源，默认 `*`
