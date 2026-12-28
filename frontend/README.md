# 投票大屏前端（Vue 3 + Vite）

## 启动

```bash
npm install
npm run dev      # http://localhost:8080
npm run build    # 生产构建，产物在 dist/
npm run preview  # 预览构建产物（8080，同样代理 /api）
```

要求 Node.js 18+。

## 后端接口配置

- 开发/预览服务器（`vite.config.js`）默认把 `/api` 代理到 `http://127.0.0.1:3001`
- 可用环境变量 `BACKEND_URL` 覆盖代理目标，例如 `BACKEND_URL=http://127.0.0.1:8081 npm run dev`
- 页面默认使用相对路径 `./api` 请求接口（兼容平台子路径转发访问）；也可通过 URL 参数 `?api=http://host:port` 让前端直连后端（后端已开启 CORS）

## 功能

- 点击任意选项卡片投 1 票，票数与「已点击 N 次」实时更新
- 右侧柱状图按各选项票数实时展示，多页面通过 SSE 自动同步
- 点击「重置投票」弹出确认框，确认后清空全部票数
- 后端不可用时顶部提示条给出错误提示
