(function configurePollApp() {
  var params = new URLSearchParams(window.location.search);
  var apiOverride = params.get('api');
  var defaultBase = '';

  // 默认使用同源 /api（由前端静态服务代理到独立后端），这样通过任意域名/端口转发访问时都能正常工作。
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
