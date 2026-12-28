(function pollApp() {
  'use strict';

  var config = window.__POLL_CONFIG__ || {};
  var API_BASE = String(config.apiBase === undefined ? '.' : config.apiBase).replace(/\/+$/, '');
  var BUMP_DURATION_MS = 220;
  var CONNECTION_TOAST_INTERVAL_MS = 15000;

  // 接口返回前先渲染默认内容，避免后端不可用时页面空白
  var FALLBACK_STATE = {
    question: '过去一年，AI 对你来说更像什么？',
    options: [
      { id: 'a', prefix: 'A', label: '玩具', shortLabel: '玩具', votes: 0 },
      { id: 'b', prefix: 'B', label: '工具', shortLabel: '工具', votes: 0 },
      { id: 'c', prefix: 'C', label: '同事', shortLabel: '同事', votes: 0 },
      { id: 'd', prefix: 'D', label: '我已经有一个 AI 团队', shortLabel: 'AI 团队', votes: 0 },
    ],
    totalClicks: 0,
    revision: -1,
    updatedAt: '',
  };

  var els = {
    question: document.getElementById('poll-question'),
    totalClicks: document.getElementById('total-clicks'),
    optionList: document.getElementById('option-list'),
    resetBtn: document.getElementById('reset-btn'),
    chart: document.getElementById('chart'),
    waiting: document.getElementById('waiting'),
    toast: document.getElementById('toast'),
    resetModal: document.getElementById('reset-modal'),
    cancelReset: document.getElementById('cancel-reset'),
    confirmReset: document.getElementById('confirm-reset'),
  };

  var currentState = null;
  var revision = -1;
  var optionsSignature = '';
  var optionButtons = {};
  var barRefs = {};
  var toastTimer = null;
  var lastConnectionToastAt = 0;
  var resetInFlight = false;
  var eventSource = null;

  function apiUrl(path) {
    return API_BASE ? API_BASE + path : path;
  }

  function request(path, options) {
    var requestOptions = Object.assign(
      {
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
      },
      options || {},
    );

    return fetch(apiUrl(path), requestOptions).then(function (response) {
      return response
        .json()
        .catch(function () {
          return null;
        })
        .then(function (data) {
          if (!response.ok) {
            var message = (data && (data.message || data.error)) || '请求失败（' + response.status + '）';
            throw new Error(message);
          }
          return data;
        });
    });
  }

  function showToast(message, isError) {
    window.clearTimeout(toastTimer);
    els.toast.textContent = message;
    els.toast.classList.toggle('is-error', Boolean(isError));
    els.toast.classList.add('is-visible');
    toastTimer = window.setTimeout(function () {
      els.toast.classList.remove('is-visible');
    }, 3200);
  }

  function getOptionsSignature(options) {
    return options
      .map(function (option) {
        return option.id + '|' + option.prefix + '|' + option.label + '|' + (option.shortLabel || '');
      })
      .join(';');
  }

  function buildOptionList(options) {
    els.optionList.textContent = '';
    optionButtons = {};

    options.forEach(function (option) {
      var item = document.createElement('li');
      item.className = 'option-item';

      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'option-btn';
      button.dataset.optionId = option.id;
      button.setAttribute('aria-label', '投给 ' + option.prefix + ' ' + option.label);

      var label = document.createElement('span');
      label.className = 'option-label';

      var prefix = document.createElement('span');
      prefix.className = 'option-prefix';
      prefix.textContent = option.prefix + '.';

      var labelText = document.createElement('span');
      labelText.className = 'option-text';
      labelText.textContent = option.label;

      label.appendChild(prefix);
      label.appendChild(labelText);

      var count = document.createElement('span');
      count.className = 'option-count';
      count.textContent = '0';

      button.appendChild(label);
      button.appendChild(count);
      item.appendChild(button);
      els.optionList.appendChild(item);

      optionButtons[option.id] = { button: button, count: count };
    });
  }

  function buildChart(options) {
    els.chart.textContent = '';
    barRefs = {};

    options.forEach(function (option) {
      var column = document.createElement('div');
      column.className = 'bar-col';
      column.dataset.optionId = option.id;

      var area = document.createElement('div');
      area.className = 'bar-area';

      var stack = document.createElement('div');
      stack.className = 'bar-stack';

      var count = document.createElement('span');
      count.className = 'bar-count';
      count.textContent = '0';

      var fill = document.createElement('div');
      fill.className = 'bar-fill';

      stack.appendChild(count);
      stack.appendChild(fill);
      area.appendChild(stack);

      var axis = document.createElement('div');
      axis.className = 'bar-axis';

      var label = document.createElement('div');
      label.className = 'bar-label';

      var prefix = document.createElement('span');
      prefix.className = 'bar-prefix';
      prefix.textContent = option.prefix;

      var labelText = document.createElement('span');
      labelText.textContent = option.shortLabel || option.label;

      label.appendChild(prefix);
      label.appendChild(labelText);

      column.appendChild(area);
      column.appendChild(axis);
      column.appendChild(label);
      els.chart.appendChild(column);

      barRefs[option.id] = {
        column: column,
        stack: stack,
        count: count,
      };
    });
  }

  function bumpCount(countEl) {
    countEl.classList.remove('bump');
    // 强制重排以重新触发动画
    void countEl.offsetWidth;
    countEl.classList.add('bump');
    window.setTimeout(function () {
      countEl.classList.remove('bump');
    }, BUMP_DURATION_MS);
  }

  function render(state, previousState) {
    var options = state.options;
    var totalClicks = Number(state.totalClicks) || 0;
    var previousVotes = {};

    if (previousState && Array.isArray(previousState.options)) {
      previousState.options.forEach(function (option) {
        previousVotes[option.id] = Number(option.votes) || 0;
      });
    }

    if (state.question && els.question.textContent !== state.question) {
      els.question.textContent = state.question;
    }
    els.totalClicks.textContent = String(totalClicks);

    els.waiting.classList.toggle('is-hidden', totalClicks > 0);

    var maxVotes = 0;
    options.forEach(function (option) {
      maxVotes = Math.max(maxVotes, Number(option.votes) || 0);
    });

    options.forEach(function (option) {
      var votes = Number(option.votes) || 0;
      var buttonRef = optionButtons[option.id];
      var barRef = barRefs[option.id];

      if (buttonRef) {
        buttonRef.count.textContent = String(votes);
        if (previousState && votes > (previousVotes[option.id] || 0)) {
          bumpCount(buttonRef.count);
        }
      }

      if (barRef) {
        barRef.count.textContent = String(votes);
        barRef.column.classList.toggle('has-votes', votes > 0);
        var heightPercent = maxVotes > 0 ? (votes / maxVotes) * 100 : 0;
        barRef.stack.style.height = heightPercent.toFixed(2) + '%';
      }
    });

    var summary = options
      .map(function (option) {
        return option.prefix + ' ' + option.label + ' ' + (Number(option.votes) || 0) + ' 票';
      })
      .join('，');
    els.chart.setAttribute('aria-label', '各选项得票柱状图：' + summary);
  }

  function applyState(data, force) {
    if (!data || !Array.isArray(data.options)) {
      return;
    }

    var nextRevision = Number.isFinite(data.revision) ? data.revision : revision;
    if (!force && nextRevision < revision) {
      return;
    }

    var previousState = currentState;
    revision = nextRevision;
    currentState = data;

    var signature = getOptionsSignature(data.options);
    if (signature !== optionsSignature) {
      optionsSignature = signature;
      buildOptionList(data.options);
      buildChart(data.options);
    }

    render(data, force ? null : previousState);
  }

  function submitVote(optionId) {
    var ref = optionButtons[optionId];
    if (ref) {
      ref.button.classList.add('voting');
      window.setTimeout(function () {
        ref.button.classList.remove('voting');
      }, 180);
    }

    request('/api/vote', {
      method: 'POST',
      body: JSON.stringify({ optionId: optionId }),
    })
      .then(function (state) {
        applyState(state);
      })
      .catch(function (error) {
        showToast('投票失败：' + error.message, true);
      });
  }

  function openResetModal() {
    els.resetModal.hidden = false;
    els.cancelReset.focus();
  }

  function closeResetModal() {
    if (resetInFlight) {
      return;
    }
    els.resetModal.hidden = true;
    els.resetBtn.focus();
  }

  function confirmReset() {
    if (resetInFlight) {
      return;
    }
    resetInFlight = true;
    els.confirmReset.disabled = true;
    els.cancelReset.disabled = true;
    var originalText = els.confirmReset.textContent;
    els.confirmReset.textContent = '重置中…';

    request('/api/reset', { method: 'POST' })
      .then(function (state) {
        applyState(state);
        resetInFlight = false;
        els.confirmReset.disabled = false;
        els.cancelReset.disabled = false;
        els.confirmReset.textContent = originalText;
        els.resetModal.hidden = true;
        els.resetBtn.focus();
        showToast('已重置投票');
      })
      .catch(function (error) {
        resetInFlight = false;
        els.confirmReset.disabled = false;
        els.cancelReset.disabled = false;
        els.confirmReset.textContent = originalText;
        showToast('重置失败：' + error.message, true);
      });
  }

  function connectEvents() {
    if (typeof window.EventSource !== 'function') {
      return;
    }
    if (eventSource) {
      eventSource.close();
    }

    eventSource = new EventSource(apiUrl('/api/events'));
    eventSource.addEventListener('poll', function (event) {
      try {
        applyState(JSON.parse(event.data));
      } catch (error) {
        // 忽略无法解析的推送
      }
    });
    eventSource.onerror = function () {
      var now = Date.now();
      if (now - lastConnectionToastAt > CONNECTION_TOAST_INTERVAL_MS) {
        lastConnectionToastAt = now;
        showToast('实时连接已断开，正在重连…', true);
      }
    };
  }

  function loadInitialState() {
    request('/api/poll')
      .then(function (state) {
        applyState(state, true);
      })
      .catch(function (error) {
        showToast('无法连接后端服务（' + API_BASE + '）：' + error.message, true);
      });
  }

  els.optionList.addEventListener('click', function (event) {
    var button = event.target.closest('button[data-option-id]');
    if (!button || !els.optionList.contains(button)) {
      return;
    }
    submitVote(button.dataset.optionId);
  });

  els.resetBtn.addEventListener('click', openResetModal);
  els.cancelReset.addEventListener('click', closeResetModal);
  els.confirmReset.addEventListener('click', confirmReset);

  els.resetModal.addEventListener('click', function (event) {
    if (event.target === els.resetModal) {
      closeResetModal();
    }
  });

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && !els.resetModal.hidden) {
      closeResetModal();
    }
  });

  window.addEventListener('beforeunload', function () {
    if (eventSource) {
      eventSource.close();
    }
  });

  // 首页已由服务端注入当前票数；仅在未注入任何选项时才用兜底内容渲染，避免接口异常时覆盖已有数据
  if (!els.optionList.children.length) {
    applyState(FALLBACK_STATE, true);
  }
  loadInitialState();
  connectEvents();
})();
