<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';

const DEFAULT_QUESTION = '过去一年，AI 对你来说更像什么？';
const DEFAULT_OPTIONS = [
  { id: 'a', prefix: 'A', label: '玩具', shortLabel: '玩具', votes: 0 },
  { id: 'b', prefix: 'B', label: '工具', shortLabel: '工具', votes: 0 },
  { id: 'c', prefix: 'C', label: '同事', shortLabel: '同事', votes: 0 },
  { id: 'd', prefix: 'D', label: '我已经有一个 AI 团队', shortLabel: 'AI 团队', votes: 0 },
];

const query = new URLSearchParams(window.location.search);
const API_BASE = String(query.get('api') || import.meta.env.VITE_API_BASE || '.').replace(/\/+$/, '');

function apiUrl(path) {
  return API_BASE ? API_BASE + path : path;
}

const question = ref(DEFAULT_QUESTION);
const options = ref(DEFAULT_OPTIONS.map((option) => ({ ...option })));
const totalClicks = ref(0);
const revision = ref(-1);
const votingId = ref('');
const bumpedCounts = reactive({});
const toast = reactive({ visible: false, message: '', isError: false });
const modalOpen = ref(false);
const resetting = ref(false);

let eventSource = null;
let toastTimer = null;
let lastConnectionToastAt = 0;
const bumpTimers = {};
let votingTimer = null;

const maxVotes = computed(() =>
  options.value.reduce((max, option) => Math.max(max, Number(option.votes) || 0), 0),
);

const waitingHidden = computed(() => totalClicks.value > 0);

const chartAriaLabel = computed(() => {
  const summary = options.value
    .map((option) => `${option.prefix} ${option.label} ${Number(option.votes) || 0} 票`)
    .join('，');
  return `各选项得票柱状图：${summary}`;
});

function barHeight(option) {
  const votes = Number(option.votes) || 0;
  if (maxVotes.value <= 0) return '0%';
  return `${((votes / maxVotes.value) * 100).toFixed(2)}%`;
}

function showToast(message, isError = false) {
  window.clearTimeout(toastTimer);
  toast.message = message;
  toast.isError = Boolean(isError);
  toast.visible = true;
  toastTimer = window.setTimeout(() => {
    toast.visible = false;
  }, 3200);
}

async function request(path, requestOptions = {}) {
  const response = await fetch(apiUrl(path), {
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
    ...requestOptions,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error((data && (data.message || data.error)) || `请求失败（${response.status}）`);
  }
  return data;
}

function applyState(data, force = false) {
  if (!data || !Array.isArray(data.options)) return;

  const nextRevision = Number.isFinite(data.revision) ? data.revision : revision.value;
  if (!force && nextRevision < revision.value) return;

  const previousVotes = {};
  options.value.forEach((option) => {
    previousVotes[option.id] = Number(option.votes) || 0;
  });

  revision.value = nextRevision;
  question.value = data.question || DEFAULT_QUESTION;
  options.value = data.options.map((option) => ({
    id: option.id,
    prefix: option.prefix,
    label: option.label,
    shortLabel: option.shortLabel || option.label,
    votes: Number(option.votes) || 0,
  }));
  totalClicks.value =
    Number(data.totalClicks) || options.value.reduce((sum, option) => sum + option.votes, 0);

  if (!force) {
    options.value.forEach((option) => {
      if (option.votes > (previousVotes[option.id] || 0)) {
        bumpedCounts[option.id] = false;
        window.clearTimeout(bumpTimers[option.id]);
        window.requestAnimationFrame(() => {
          bumpedCounts[option.id] = true;
          bumpTimers[option.id] = window.setTimeout(() => {
            bumpedCounts[option.id] = false;
          }, 220);
        });
      }
    });
  }
}

async function submitVote(optionId) {
  votingId.value = optionId;
  window.clearTimeout(votingTimer);
  votingTimer = window.setTimeout(() => {
    if (votingId.value === optionId) votingId.value = '';
  }, 180);

  try {
    const state = await request('/api/vote', {
      method: 'POST',
      body: JSON.stringify({ optionId }),
    });
    applyState(state);
  } catch (error) {
    showToast(`投票失败：${error.message}`, true);
  }
}

function openResetModal() {
  modalOpen.value = true;
}

function closeResetModal() {
  if (resetting.value) return;
  modalOpen.value = false;
}

async function confirmReset() {
  if (resetting.value) return;
  resetting.value = true;
  try {
    const state = await request('/api/reset', { method: 'POST' });
    applyState(state);
    modalOpen.value = false;
    showToast('已重置投票');
  } catch (error) {
    showToast(`重置失败：${error.message}`, true);
  } finally {
    resetting.value = false;
  }
}

async function loadInitialState() {
  try {
    const state = await request('/api/poll');
    applyState(state, true);
  } catch (error) {
    showToast(`无法连接后端服务（${API_BASE}）：${error.message}`, true);
  }
}

function connectEvents() {
  if (typeof window.EventSource !== 'function') return;
  if (eventSource) eventSource.close();

  eventSource = new EventSource(apiUrl('/api/events'));
  eventSource.addEventListener('poll', (event) => {
    try {
      applyState(JSON.parse(event.data));
    } catch (error) {
      // 忽略无法解析的推送
    }
  });
  eventSource.onerror = () => {
    const now = Date.now();
    if (now - lastConnectionToastAt > 15000) {
      lastConnectionToastAt = now;
      showToast('实时连接已断开，正在重连…', true);
    }
  };
}

function handleKeydown(event) {
  if (event.key === 'Escape' && modalOpen.value) {
    closeResetModal();
  }
}

onMounted(() => {
  loadInitialState();
  connectEvents();
  document.addEventListener('keydown', handleKeydown);
});

onBeforeUnmount(() => {
  if (eventSource) eventSource.close();
  document.removeEventListener('keydown', handleKeydown);
  window.clearTimeout(toastTimer);
  Object.values(bumpTimers).forEach((timer) => window.clearTimeout(timer));
  window.clearTimeout(votingTimer);
});
</script>

<template>
  <main class="stage">
    <section class="poll-card" aria-labelledby="poll-question">
      <header class="poll-header">
        <h1 id="poll-question" class="question">{{ question }}</h1>
        <div class="click-counter" aria-live="polite">
          已点击 <span id="total-clicks" class="counter-value">{{ totalClicks }}</span> 次
        </div>
      </header>

      <div class="poll-body">
        <div class="vote-panel">
          <ul id="option-list" class="option-list" role="list">
            <li v-for="option in options" :key="option.id" class="option-item">
              <button
                type="button"
                class="option-btn"
                :class="{ voting: votingId === option.id }"
                :data-option-id="option.id"
                :aria-label="`投给 ${option.prefix} ${option.label}`"
                @click="submitVote(option.id)"
              >
                <span class="option-label">
                  <span class="option-prefix">{{ option.prefix }}.</span>
                  <span class="option-text">{{ option.label }}</span>
                </span>
                <span class="option-count" :class="{ bump: bumpedCounts[option.id] }">
                  {{ option.votes }}
                </span>
              </button>
            </li>
          </ul>
          <button id="reset-btn" type="button" class="reset-btn" @click="openResetModal">
            重置投票
          </button>
        </div>

        <div class="divider" aria-hidden="true"></div>

        <div class="result-panel" aria-labelledby="result-title">
          <h2 id="result-title" class="sr-only">实时投票结果</h2>
          <div class="chart-area">
            <div id="waiting" class="waiting" :class="{ 'is-hidden': waitingHidden }">等待投票</div>
            <div id="chart" class="chart" role="img" :aria-label="chartAriaLabel">
              <div
                v-for="option in options"
                :key="option.id"
                class="bar-col"
                :class="{ 'has-votes': Number(option.votes) > 0 }"
                :data-option-id="option.id"
              >
                <div class="bar-area">
                  <div class="bar-stack" :style="{ height: barHeight(option) }">
                    <span class="bar-count">{{ option.votes }}</span>
                    <div class="bar-fill"></div>
                  </div>
                </div>
                <div class="bar-axis"></div>
                <div class="bar-label">
                  <span class="bar-prefix">{{ option.prefix }}</span>
                  <span>{{ option.shortLabel || option.label }}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <div id="toast" class="toast" :class="{ 'is-visible': toast.visible, 'is-error': toast.isError }" role="status" aria-live="polite">
      {{ toast.message }}
    </div>

    <div
      v-if="modalOpen"
      id="reset-modal"
      class="modal-backdrop"
      @click.self="closeResetModal"
    >
      <div
        class="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="reset-modal-title"
        aria-describedby="reset-modal-desc"
      >
        <h3 id="reset-modal-title">重置投票</h3>
        <p id="reset-modal-desc">确定要清空所有选项的票数吗？该操作无法撤销。</p>
        <div class="modal-actions">
          <button id="cancel-reset" type="button" class="btn ghost" :disabled="resetting" @click="closeResetModal">
            取消
          </button>
          <button id="confirm-reset" type="button" class="btn danger" :disabled="resetting" @click="confirmReset">
            {{ resetting ? '重置中…' : '确认重置' }}
          </button>
        </div>
      </div>
    </div>
  </main>
</template>
