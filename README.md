# loopforgeLogin

## AI 印象投票互动大屏

在 `main` 基线之上新增的独立实时投票大屏：固定单题四选项、匿名点击计票、SSE 多端
同步、JSON 文件原子持久化、首页 SSR 与后端不可用兜底。

原有 `usher-demo/`（Spring Boot + MyBatis-Plus 示例）与选票需求无关，保持只读不改动。

## 目录结构

```text
.
├── backend/                 # 独立后端：HTTP API + SSE + 状态持久化（默认 3001）
│   ├── src/
│   │   ├── pollStore.js     # 固定题目/选项、状态规范化、原子持久化与事务式变更
│   │   ├── app.js           # 路由、请求体校验、CORS、SSE 广播与清理
│   │   └── index.js         # 环境变量装配、监听与优雅关闭
│   ├── tests/poll.test.js   # node:test 自动化测试
│   └── README.md
├── frontend/                # 独立前端：SSR + /api 代理 + 静态资源（默认 8080）
│   ├── server.js
│   ├── public/
│   │   ├── index.html
│   │   ├── styles.css
│   │   ├── config.js
│   │   └── app.js
│   └── README.md
├── usher-demo/              # 既有 Spring Boot 示例，保持基线内容不变
└── .gitignore
```

前后端均只使用 Node.js 内置模块（Node.js >= 18），无第三方依赖、无构建步骤。

## 快速启动

```bash
# 终端 1：后端
cd backend
npm start

# 终端 2：前端
cd frontend
npm start
```

访问 http://localhost:8080/ 。后端 API 默认在 http://localhost:3001/ 。

## 功能

- 固定题目「过去一年，AI 对你来说更像什么？」与 4 个选项（A 玩具 / B 工具 /
  C 同事 / D 我已经有一个 AI 团队）
- 点击选项即投 1 票，实时更新票数、总点击次数与归一化柱状图
- `totalClicks = 0` 显示「等待投票」，有票后隐藏
- 「重置投票」弹出二次确认弹窗，取消/遮罩/Escape 均不修改数据
- 多客户端通过 SSE（事件名 `poll`）实时同步，连接建立即推送当前状态
- 投票数据原子写入 `backend/data/poll.json`，重启后恢复票数、总点击与 `revision`
- 首页由前端 SSR 注入当前数据；后端不可用时仍返回 200 默认页面，脚本加载后提示
- 前端内置 `/api` 反向代理（含 SSE 流式转发），静态资源防路径穿越

## 环境变量

| 进程 | 变量 | 默认值 | 说明 |
| --- | --- | --- | --- |
| 后端 | `PORT` | `3001` | 监听端口 |
| 后端 | `HOST` | `0.0.0.0` | 监听地址 |
| 后端 | `POLL_DATA_FILE` | `backend/data/poll.json` | 持久化文件路径 |
| 后端 | `CORS_ORIGIN` | `*` | CORS 允许来源 |
| 前端 | `PORT` | `8080` | 静态/代理服务端口 |
| 前端 | `HOST` | `0.0.0.0` | 监听地址 |
| 前端 | `BACKEND_URL` | `http://127.0.0.1:3001` | `/api` 代理目标 |

页面默认以相对路径 `./api` 请求接口；也可通过 URL 参数 `?api=<地址>` 或
`frontend/public/config.js` 覆盖后端地址（`file:` 协议下回退
`http://localhost:3001`）。

## 接口

后端接口统一返回 JSON（SSE 除外），错误格式为 `{ "error": "CODE", "message": "说明" }`。

| 方法 | 路径 | 说明 | 成功响应 |
| --- | --- | --- | --- |
| `GET` | `/api/health` | 健康检查 | `200` 状态与时间 |
| `GET` | `/api/poll` | 查询当前状态 | `200` 完整状态对象 |
| `POST` | `/api/vote` | 投票，Body `{ "optionId": "a" }` | `200` 最新状态 |
| `POST` | `/api/reset` | 重置全部票数 | `200` 重置后状态 |
| `GET` | `/api/events` | SSE 事件流 | `200` `text/event-stream`，事件名 `poll` |
| `OPTIONS` | `/api/*` | CORS 预检 | `204` + CORS 头 |

错误码：`MISSING_OPTION`、`INVALID_OPTION`（400）、`INVALID_JSON`（400）、
`NOT_FOUND`（404）、`PAYLOAD_TOO_LARGE`（413，请求体上限 16KB）、
`INTERNAL_ERROR`（500）、`BAD_GATEWAY`（502，前端代理无法连接后端）。

前端另提供 `GET /healthz` 健康检查。

## 持久化与一致性

- 状态文件默认 `backend/data/poll.json`，可用 `POLL_DATA_FILE` 覆盖；运行期数据与
  临时文件已在 `.gitignore` 中忽略
- 写入采用「同目录临时文件 + 原子 rename」，落盘成功后才提交内存状态；落盘失败
  时接口返回 500 且内存状态不被污染
- 启动加载时规范化：补全缺失选项、票数取非负整数、`totalClicks` 由票数重算、
  `revision` 规范化；文件缺失或损坏时告警并回退初始状态
- 假设单后端进程访问同一数据文件；多实例共享存储不在本次范围

## 测试与验证

```bash
cd backend
npm test
```

测试使用 `node:test`、临时数据目录与动态端口，覆盖初始状态、投票累加、非法输入、
413、重置、持久化恢复、缺失/损坏规范化、落盘失败事务性、SSE、CORS 与健康检查。

前端无自动化测试脚本，按以下要点做集成验证：

- 后端预置票数后 `curl -s http://127.0.0.1:8080/`（不执行 JS）应看到题目、票数、
  `已点击 N 次`、柱高百分比与图表 `aria-label`
- 停掉后端后访问 `/` 仍应返回 200 与默认 0 票内容
- `curl -N http://127.0.0.1:8080/api/events` 可看到初始 `poll` 事件与后续广播
- 经前端 `/api/poll`、`/api/vote` 代理正常；非 GET/HEAD 静态请求返回 405；
  路径穿越请求返回 403/404

## 范围说明

本次不实现登录、每用户限票、防刷票、多题目管理、数据库、框架/构建工具、容器化
与 CI/CD；视觉按通用响应式大屏实现，不要求逐像素还原。
