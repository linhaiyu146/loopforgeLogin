(function configurePollApp() {
  var params = new URLSearchParams(window.location.search);
  var apiOverride = params.get('api');
  var defaultBase = '.';

  // 默认使用相对路径 ./api（由前端静态服务代理到独立后端），
  // 无论页面通过根路径还是子路径转发访问，都能命中同一个前端服务的 /api 代理。
  // 如需让前端直连独立部署的后端，可通过 ?api=http://host:port 或修改此处配置。
  if (apiOverride) {
    defaultBase = apiOverride;
  } else if (window.location.protocol === 'file:') {
    defaultBase = 'http://localhost:3001';
  }

  window.__POLL_CONFIG__ = {
    apiBase: defaultBase,
  };
})();
