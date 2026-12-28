# 投票大屏后端

Node.js 原生 `http` 实现，无第三方依赖，默认端口 `3001`。

## 启动

```bash
npm start   # 普通启动
npm run dev # 文件变更自动重启（Node 18+ 支持 --watch）
npm test    # 运行单元测试
```

## 接口

- `GET /api/health` — 健康检查
- `GET /api/poll` — 获取投票状态（题目、选项票数、总点击次数、revision、updatedAt）
- `POST /api/vote` — 投票，Body：`{ "optionId": "a" }`
- `POST /api/reset` — 重置全部票数
- `GET /api/events` — SSE 事件流，事件名 `poll`，连接时先推送当前状态，之后每次投票/重置推送最新状态
- `OPTIONS /api/*` — CORS 预检，返回 204

错误响应统一为 `{ "error": "CODE", "message": "说明" }`，错误码包括
`MISSING_OPTION`、`INVALID_OPTION`、`INVALID_JSON`、`NOT_FOUND`、
`PAYLOAD_TOO_LARGE`、`INTERNAL_ERROR`。

## 持久化

投票状态保存在 `data/poll.json`（可通过 `POLL_DATA_FILE` 修改）。写入采用
「同目录临时文件 + 原子重命名」，并在落盘成功后才提交内存状态；重启后自动恢复票数、
总点击次数与 `revision`。数据文件缺失、损坏或字段异常时会告警并按规范化规则降级，
不会导致服务崩溃。

## 环境变量

- `PORT`：监听端口，默认 `3001`
- `HOST`：监听地址，默认 `0.0.0.0`
- `POLL_DATA_FILE`：数据文件路径，默认 `data/poll.json`
- `CORS_ORIGIN`：CORS 允许来源，默认 `*`
