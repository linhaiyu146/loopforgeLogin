# loopforgeLogin

## AI 印象投票互动大屏（前后端分离）

实现「过去一年，AI 对你来说更像什么？」实时投票互动大屏：

- 展示问题与 4 个选项（A. 玩具 / B. 工具 / C. 同事 / D. 我已经有一个 AI 团队）
- 点击选项即投票，对应票数与右上角「已点击 N 次」实时累加
- 右侧实时柱状图展示各选项票数，无票时显示「等待投票」
- 「重置投票」按钮带二次确认，清空全部票数
- 多客户端通过 SSE 实时同步投票结果
- 后端将票数持久化到 JSON 文件，重启后不丢失

### 目录结构

```
.
├── frontend/              # 前端独立工程（原生 HTML / CSS / JS，无构建依赖）
│   ├── server.js          # 静态文件服务（默认端口 8080）
│   └── public/
│       ├── index.html
│       ├── styles.css
│       ├── config.js      # API 地址配置
│       └── app.js
├── backend/               # 后端独立工程（Node.js 原生 http，无第三方依赖）
│   ├── src/
│   │   ├── index.js       # 服务入口（默认端口 3001）
│   │   ├── app.js         # HTTP 路由、CORS、SSE 推送
│   │   └── pollStore.js   # 投票状态与文件持久化
│   ├── tests/             # node:test 自动化测试
│   └── data/poll.json     # 运行后自动生成的数据文件
└── usher-demo/            # 原有 Spring Boot 示例（本次未改动）
```

### 快速启动

要求：Node.js >= 18（无需安装任何第三方依赖）。

```bash
# 终端 1：启动后端（http://localhost:3001）
cd backend
npm start

# 终端 2：启动前端（http://localhost:8080）
cd frontend
npm start
```

打开 http://localhost:8080/ 即可访问投票大屏。

### 环境变量

后端：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `3001` | 后端监听端口 |
| `HOST` | `0.0.0.0` | 后端监听地址 |
| `POLL_DATA_FILE` | `backend/data/poll.json` | 票数持久化文件路径 |
| `CORS_ORIGIN` | `*` | 允许跨域的前端来源 |

前端：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `8080` | 前端静态服务端口 |
| `BACKEND_URL` | `http://127.0.0.1:3001` | 前端服务内置 `/api` 代理指向的后端地址 |

前端页面默认以相对路径 `./api` 请求同源接口（由前端静态服务代理到独立后端），因此无论通过 `localhost:8080` 还是带子路径的平台转发地址访问，都能正常调用接口；首页 HTML 由前端服务先读取后端 `/api/poll` 并注入当前选项与票数（服务端渲染），页面脚本未执行时也能显示后端数据。如需让前端直连独立部署的后端，可在地址后加 `?api=http://host:port`，或修改 `frontend/public/config.js`（直连时后端需允许对应来源的 CORS）。

### 后端接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `GET` | `/api/health` | 健康检查 |
| `GET` | `/api/poll` | 查询当前投票状态 |
| `POST` | `/api/vote` | 投票，请求体 `{ "optionId": "a" }`（可选值 `a`/`b`/`c`/`d`） |
| `POST` | `/api/reset` | 重置所有票数与总点击次数 |
| `GET` | `/api/events` | SSE 实时推送（`event: poll`） |

`GET /api/poll` 响应示例：

```json
{
  "question": "过去一年，AI 对你来说更像什么？",
  "options": [
    { "id": "a", "prefix": "A", "label": "玩具", "shortLabel": "玩具", "votes": 0 },
    { "id": "b", "prefix": "B", "label": "工具", "shortLabel": "工具", "votes": 0 },
    { "id": "c", "prefix": "C", "label": "同事", "shortLabel": "同事", "votes": 0 },
    { "id": "d", "prefix": "D", "label": "我已经有一个 AI 团队", "shortLabel": "AI 团队", "votes": 0 }
  ],
  "totalClicks": 0,
  "revision": 0,
  "updatedAt": "2026-12-28T00:00:00.000Z"
}
```

### 测试

```bash
cd backend
npm test
```

覆盖初始状态查询、投票累加、非法输入校验、重置、重启后持久化恢复、SSE 推送与 CORS 响应头。
