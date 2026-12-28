# loopforgeLogin

## AI 印象投票互动大屏（Vue + Spring Boot + MyBatis）

实现「过去一年，AI 对你来说更像什么？」实时投票互动大屏，前后端分离：

- **前端 `frontend/`**：Vue 3 + Vite 单页应用，深色投票大屏界面，点击投票、柱状图实时展示、二次确认重置
- **后端 `backend/`**：Spring Boot 3.2 + MyBatis，对外暴露 REST 接口，通过 SQL 表存储投票数据，并向前端推送 SSE 实时结果

### 功能

- 展示问题与 4 个选项（A. 玩具 / B. 工具 / C. 同事 / D. 我已经有一个 AI 团队）
- 点击选项即投票，对应票数与右上角「已点击 N 次」实时累加
- 右侧实时柱状图展示各选项票数，无票时显示「等待投票」
- 「重置投票」按钮带二次确认，清空全部票数
- 多客户端通过 SSE 实时同步投票结果
- 数据保存在数据库中，重启后不丢失

### 目录结构

```
.
├── frontend/                      # Vue 3 + Vite 前端
│   ├── index.html
│   ├── vite.config.js             # 开发/预览端口 8080，/api 代理到后端 3001
│   ├── package.json
│   └── src/
│       ├── main.js
│       ├── App.vue                # 投票大屏页面与交互逻辑
│       └── styles.css
├── backend/                       # Spring Boot + MyBatis 后端
│   ├── pom.xml
│   └── src/
│       ├── main/java/com/springreport/vote/
│       │   ├── VoteApplication.java
│       │   ├── controller/PollController.java
│       │   ├── service/PollService.java
│       │   ├── service/PollEventBroadcaster.java
│       │   ├── mapper/PollMapper.java
│       │   ├── model/...
│       │   └── config/...
│       ├── main/resources/
│       │   ├── application.yaml          # 默认 H2 文件数据库，端口 3001
│       │   ├── application-mysql.yaml    # MySQL 配置模板
│       │   ├── schema.sql                # 建表脚本
│       │   └── mapper/PollMapper.xml     # MyBatis SQL 映射
│       └── test/...                      # Spring Boot 接口测试
└── usher-demo/                    # 原有 Spring Boot 示例（本次未改动）
```

### 环境要求

- 后端：JDK 17+、Maven 3.9+
- 前端：Node.js 18+、npm

### 快速启动

```bash
# 终端 1：启动后端（http://localhost:3001）
cd backend
mvn spring-boot:run

# 终端 2：启动前端（http://localhost:8080）
cd frontend
npm install
npm run dev
```

打开 http://localhost:8080/ 即可访问投票大屏。前端开发服务器会把 `/api` 请求代理到 `http://127.0.0.1:3001`。

### 数据库

默认使用 **H2 文件数据库**，无需额外安装数据库即可运行：

- 文件位置：`backend/data/vote.mv.db`（随运行自动创建，已加入 .gitignore）
- 表结构（见 `backend/src/main/resources/schema.sql`）：
  - `vote_option`：选项与票数（`id`、`option_prefix`、`option_label`、`short_label`、`votes`、`sort_order`）
  - `poll_meta`：题目、`revision`、`updated_at` 等元数据

切换到 **MySQL**：

```bash
cd backend
MYSQL_URL="jdbc:mysql://127.0.0.1:3306/usher_vote?useSSL=false&serverTimezone=Asia/Shanghai&allowPublicKeyRetrieval=true&createDatabaseIfNotExist=true" \
MYSQL_USERNAME=root MYSQL_PASSWORD=你的密码 \
mvn spring-boot:run -Dspring-boot.run.profiles=mysql
```

在 MySQL 中会自动执行 `schema.sql` 建表，并初始化 4 个选项。

### 后端接口（对外暴露）

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| `GET` | `/api/health` | 健康检查 |
| `GET` | `/api/poll` | 查询当前投票状态（题目、选项票数、总点击次数、revision、updatedAt） |
| `POST` | `/api/vote` | 投票，请求体 `{ "optionId": "a" }`（可选值 `a`/`b`/`c`/`d`） |
| `POST` | `/api/reset` | 重置所有票数与总点击次数 |
| `GET` | `/api/events` | SSE 实时推送（`event: poll`） |

错误响应统一为 `{ "error": "CODE", "message": "说明" }`。

### 测试与构建

```bash
# 后端测试（MockMvc + H2 内存库）
cd backend
mvn test

# 后端打包
mvn -DskipTests package

# 前端生产构建（产物在 frontend/dist）
cd frontend
npm run build
```
