'use strict';

const fs = require('node:fs');
const path = require('node:path');

const QUESTION = '过去一年，AI 对你来说更像什么？';

const OPTION_DEFINITIONS = Object.freeze([
  { id: 'a', prefix: 'A', label: '玩具', shortLabel: '玩具' },
  { id: 'b', prefix: 'B', label: '工具', shortLabel: '工具' },
  { id: 'c', prefix: 'C', label: '同事', shortLabel: '同事' },
  { id: 'd', prefix: 'D', label: '我已经有一个 AI 团队', shortLabel: 'AI 团队' },
]);

function createInitialState() {
  return {
    question: QUESTION,
    options: OPTION_DEFINITIONS.map((option) => ({ ...option, votes: 0 })),
    totalClicks: 0,
    revision: 0,
    updatedAt: new Date().toISOString(),
  };
}

function normalizeState(raw) {
  const base = createInitialState();
  if (!raw || typeof raw !== 'object') {
    return base;
  }

  const rawOptions = Array.isArray(raw.options) ? raw.options : [];
  base.options = OPTION_DEFINITIONS.map((definition) => {
    const saved = rawOptions.find((item) => item && item.id === definition.id);
    const votes = saved && Number.isFinite(saved.votes) ? Math.max(0, Math.floor(saved.votes)) : 0;
    return { ...definition, votes };
  });
  base.totalClicks = base.options.reduce((sum, option) => sum + option.votes, 0);
  base.revision = Number.isFinite(raw.revision) ? Math.max(0, Math.floor(raw.revision)) : 0;
  base.updatedAt = typeof raw.updatedAt === 'string' ? raw.updatedAt : base.updatedAt;
  return base;
}

class PollStore {
  constructor(filePath) {
    if (!filePath) {
      throw new Error('PollStore requires a filePath');
    }
    this.filePath = filePath;
    this.state = this._load();
  }

  _load() {
    try {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      return normalizeState(JSON.parse(raw));
    } catch (error) {
      if (error.code !== 'ENOENT') {
        console.warn(`[poll-store] 无法读取数据文件 ${this.filePath}，将使用初始状态：${error.message}`);
      }
      return createInitialState();
    }
  }

  _persist() {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const tempPath = `${this.filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tempPath, JSON.stringify(this.state, null, 2), 'utf8');
    fs.renameSync(tempPath, this.filePath);
  }

  getState() {
    return JSON.parse(JSON.stringify(this.state));
  }

  hasOption(optionId) {
    return this.state.options.some((option) => option.id === optionId);
  }

  vote(optionId) {
    const option = this.state.options.find((item) => item.id === optionId);
    if (!option) {
      return null;
    }
    option.votes += 1;
    this.state.totalClicks += 1;
    this.state.revision += 1;
    this.state.updatedAt = new Date().toISOString();
    this._persist();
    return this.getState();
  }

  reset() {
    this.state = {
      ...this.state,
      options: this.state.options.map((option) => ({ ...option, votes: 0 })),
      totalClicks: 0,
      revision: this.state.revision + 1,
      updatedAt: new Date().toISOString(),
    };
    this._persist();
    return this.getState();
  }
}

module.exports = {
  QUESTION,
  OPTION_DEFINITIONS,
  PollStore,
  createInitialState,
};
