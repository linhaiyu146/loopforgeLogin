(function configurePollApp() {
  var params = new URLSearchParams(window.location.search);
  var apiOverride = params.get('api');
  var defaultBase;

  if (window.location.protocol === 'file:') {
    defaultBase = 'http://localhost:3001';
  } else {
    defaultBase = window.location.protocol + '//' + window.location.hostname + ':3001';
  }

  window.__POLL_CONFIG__ = {
    apiBase: apiOverride || defaultBase,
  };
})();
