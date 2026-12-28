# 投票大屏后端（Spring Boot + MyBatis）

- JDK 17+、Maven 3.9+
- 默认端口 `3001`
- 默认 H2 文件数据库；可通过 `mysql` profile 切换 MySQL
- MyBatis XML 映射位于 `src/main/resources/mapper/PollMapper.xml`

## 启动

```bash
mvn spring-boot:run
# 或先打包再运行
mvn -DskipTests package
java -jar target/vote-backend-1.0.0.jar
```

## 测试

```bash
mvn test
```

覆盖：健康检查、初始投票状态、投票累加、非法输入校验、重置与 revision 递增，并直接通过 JdbcTemplate 验证 `vote_option` / `poll_meta` 表写入。

## 接口

- `GET /api/health` — 健康检查
- `GET /api/poll` — 获取投票状态
- `POST /api/vote` — 投票，Body：`{ "optionId": "a" }`
- `POST /api/reset` — 重置全部票数
- `GET /api/events` — SSE 事件流，事件名 `poll`，连接时先推送当前状态，之后每次投票/重置推送最新状态

## 数据库

`src/main/resources/schema.sql` 定义两张表：

- `vote_option`：`id`、`option_prefix`、`option_label`、`short_label`、`votes`、`sort_order`
- `poll_meta`：`meta_key`、`meta_value`（题目、revision、updated_at）

默认配置（`application.yaml`）：

```yaml
spring:
  datasource:
    url: jdbc:h2:file:./data/vote;MODE=MySQL;DATABASE_TO_LOWER=TRUE
    username: sa
```

数据文件位于 `backend/data/vote.mv.db`，投过票后重启后端票数仍保留。

切换 MySQL（`application-mysql.yaml`），支持环境变量覆盖：

| 变量 | 默认值 |
| --- | --- |
| `MYSQL_URL` | `jdbc:mysql://127.0.0.1:3306/usher_vote?...&createDatabaseIfNotExist=true` |
| `MYSQL_USERNAME` | `root` |
| `MYSQL_PASSWORD` | 空 |

启动方式：`mvn spring-boot:run -Dspring-boot.run.profiles=mysql`。
