'use strict';

const fs = require('node:fs');
const path = require('node:path');

const QUESTION = '过去一年，AI 对你来说更像什么？';

// 题目与选项元数据是固定常量，深冻结避免运行期被意外修改
const OPTION_DEFINITIONS = Object.freeze(
  [
    { id: 'a', prefix: 'A', label: '玩具', shortLabel: '玩具' },
    { id: 'b', prefix: 'B', label: '工具', shortLabel: '工具' },
    { id: 'c', prefix: 'C', label: '同事', shortLabel: '同事' },
    { id: 'd', prefix: 'D', label: '我已经有一个 AI 团队', shortLabel: 'AI 团队' },
  ].map((option) => Object.freeze(option)),
);

function createInitialState() {
  return {
    question: QUESTION,
    options: OPTION_DEFINITIONS.map((option) => ({ ...option, votes: 0 })),
    totalClicks: 0,
    revision: 0,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * 将任意输入规范化为合法状态：
 * - 固定题目与选项元数据始终取常量，只恢复票数、revision、updatedAt
 * - 票数与 revision 非负取整，非法值按 0
 * - totalClicks 由四个选项票数重新求和，保证不变量
 */
function normalizeState(raw) {
  const base = createInitialState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return base;
  }

  const rawOptions = Array.isArray(raw.options) ? raw.options : [];
  base.options = OPTION_DEFINITIONS.map((definition) => {
    const saved = rawOptions.find((item) => item && typeof item === 'object' && item.id === definition.id);
    const votes = saved && Number.isFinite(saved.votes) ? Math.max(0, Math.floor(saved.votes)) : 0;
    return { ...definition, votes };
  });
  base.totalClicks = base.options.reduce((sum, option) => sum + option.votes, 0);
  base.revision = Number.isFinite(raw.revision) ? Math.max(0, Math.floor(raw.revision)) : 0;
  base.updatedAt = typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : base.updatedAt;
  return base;
}

function cloneState(state) {
  return JSON.parse(JSON.stringify(state));
}

class PollStore {
  constructor(filePath, { logger = console } = {}) {
    if (!filePath) {
      throw new Error('PollStore requires a filePath');
    }
    this.filePath = filePath;
    this.logger = logger;
    this.state = this._load();
  }

  _load() {
    let raw;
    try {
      raw = fs.readFileSync(this.filePath, 'utf8');
    } catch (error) {
      // 数据文件尚未创建属于正常情况，不输出告警
      if (error.code !== 'ENOENT') {
        this.logger.warn(`[poll-store] 无法读取数据文件 ${this.filePath}，将使用初始状态：${error.message}`);
      }
      return createInitialState();
    }

    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        this.logger.warn(`[poll-store] 数据文件 ${this.filePath} 根节点不是对象，将使用初始状态`);
        return createInitialState();
      }
      return normalizeState(parsed);
    } catch (error) {
      this.logger.warn(`[poll-store] 数据文件 ${this.filePath} 解析失败，将使用初始状态：${error.message}`);
      return createInitialState();
    }
  }

  /**
   * 将给定状态原子落盘：同目录临时文件 + rename。
   * 写入或 rename 失败时尽力清理临时文件并向上抛出错误。
   */
  _persist(state) {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const tempPath = `${this.filePath}.${process.pid}.tmp`;
    try {
      fs.writeFileSync(tempPath, JSON.stringify(state, null, 2), 'utf8');
      fs.renameSync(tempPath, this.filePath);
    } catch (error) {
      try {
        fs.unlinkSync(tempPath);
      } catch (cleanupError) {
        // 临时文件可能尚未创建或已被清理，忽略清理失败
      }
      throw error;
    }
  }

  getState() {
    return cloneState(this.state);
  }

  hasOption(optionId) {
    return OPTION_DEFINITIONS.some((option) => option.id === optionId);
  }

  /**
   * 事务式投票：先基于副本计算下一状态并落盘，成功后才提交内存状态。
   * 落盘失败时抛出错误，内存状态保持不变。
   */
  vote(optionId) {
    const option = this.state.options.find((item) => item.id === optionId);
    if (!option) {
      return null;
    }

    const next = cloneState(this.state);
    const nextOption = next.options.find((item) => item.id === optionId);
    nextOption.votes += 1;
    next.totalClicks += 1;
    next.revision += 1;
    next.updatedAt = new Date().toISOString();

    this._persist(next);
    this.state = next;
    return this.getState();
  }

  /**
   * 事务式重置：清零票数与总点击、revision 递增，落盘成功后才提交内存状态。
   */
  reset() {
    const next = cloneState(this.state);
    next.options = next.options.map((option) => ({ ...option, votes: 0 }));
    next.totalClicks = 0;
    next.revision += 1;
    next.updatedAt = new Date().toISOString();

    this._persist(next);
    this.state = next;
    return this.getState();
  }
}

module.exports = {
  QUESTION,
  OPTION_DEFINITIONS,
  PollStore,
  createInitialState,
  normalizeState,
};
