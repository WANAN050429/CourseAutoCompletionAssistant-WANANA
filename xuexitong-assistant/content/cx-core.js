// 学习通刷课助手 X1.0 · 公共核心（底层重写版）
// 作者：婉安安
// 加载于：内容脚本（隔离世界）、后台 service worker（importScripts）、设置页/弹窗页。
// 职责：设置存储（读改写 + 全局同步）/ 上下文失效守卫 / 自绘下拉组件 /
//       运行日志 / 答案缓存 / 答案解析 / DOM 工具。全局暴露 globalThis.CX。
//
// X1.0 底层重写要点（修复历史三大顽疾）：
//   1) 设置写入不再"整对象盲写"：面板/弹窗改用 CX.updateSettings（从存储读最新值
//      → 应用增量 → 写回），面板切开关不会再把设置页刚保存的 API Key 等覆盖回旧值；
//   2) 自绘下拉统一为 CX.createDropdown（旧版各页自带实现里误用未定义的 close()，
//      实际调到了 window.close()，点倍速/模型/行为选项会直接关掉标签页——"闪退"根因）；
//   3) 上下文失效守卫：扩展更新/重载后旧页面的 chrome API 会抛
//      "Extension context invalidated"，此前表现为所有开关"锁死"，现在会检测并
//      提示用户刷新页面。
(function () {
  'use strict';

  const CX = {};

  CX.VERSION = 'X1.0';
  CX.AUTHOR = '婉安安';
  CX.SETTINGS_KEY = 'cx_settings';
  CX.META_KEY = 'cx_meta';
  CX.ANS_PREFIX = 'a_';   // 答案缓存：每题独立 key（v2.0 起废弃 v1 的整包 cx_cache，写放大最小化）
  CX.ANS_CAP = 500;       // 缓存条数上限，超出按时间淘汰

  CX.DEFAULT_SETTINGS = {
    version: 4,
    theme: 'light',                 // light=清爽白天（默认） dark=暗夜
    activeProfileId: 'profile-deepseek',
    builtinBankDismissed: false,    // 用户手动删除内置题库后不再自动恢复
    builtinDismissed: true,         // v4.2 起内置免费 AI 下线，不再恢复
    // 答题接口配置组：openai=OpenAI 兼容大模型 | bank=题库（索引 URL / 请求模板）
    profiles: [
      {
        id: 'profile-deepseek',
        name: 'DeepSeek',
        type: 'openai',
        baseUrl: 'https://api.deepseek.com/chat/completions',
        apiKey: '',
        model: 'deepseek-flash',
        models: ['deepseek-flash'],
        temperature: 0.2,
        timeout: 60,
        disableThinking: true,
        bankUrl: '',
        bankMethod: 'GET',
        bankBody: '',
        bankAnswerPath: '',
        bankIndexUrl: '',
        fallbackToLlm: true
      },
      {
        id: 'profile-builtin-bank',
        name: '内置题库（挂载索引）',
        type: 'bank',
        baseUrl: '',
        apiKey: '',
        model: '',
        models: [],
        temperature: 0.2,
        timeout: 60,
        disableThinking: true,
        builtin: true,
        bankUrl: '',
        bankMethod: 'GET',
        bankBody: '',
        bankAnswerPath: '',
        bankIndexUrl: '',   // 挂载 GitHub Raw JSON 题库（设置页可填，本地精确+模糊匹配）
        fallbackToLlm: false
      }
    ],
    features: {
      autoVideo: true,          // 自动播放视频
      autoNext: true,           // 播完自动下一节
      mute: true,               // 静音
      rate: 1,                  // 倍速（1~16）
      autoAnswer: true,         // 自动答题
      autoSubmit: false,        // 自动提交
      submitOnlyWhenAll: true,  // 全部有作答才自动提交
      minDelay: 3,              // 每题作答间隔（秒）
      whenNoAnswer: 'leave',    // leave=留空 first=选第一项
      videoPopup: 'ai',         // 视频弹题：ai | first
      unfinishedTask: 'go',     // "任务点未完成"弹窗：go=去学习 skip=跳过
      ocr: true                 // 图片题目 OCR 识别（X1.0 起完整内置，离线可用）
    },
    // v5.0 本地题库（导入的题库文件 + 成绩页自动积累，持久化在本地）
    bank: {
      localEnabled: true,
      maxEntries: 20000
    },
    promptTemplate:
      '你是大学网课的答题助手，请依据大学课程与教材的标准知识作答，只输出答案本身，不要解释。\n' +
      '要求：\n' +
      '1. 单选题输出一个字母，如：A\n' +
      '2. 多选题输出多个字母（按顺序、无分隔），如：ABD\n' +
      '3. 判断题输出：对 或 错（注意科学事实：题意表述正确的输出"对"）\n' +
      '4. 填空题每个空的答案用 ||| 分隔，如：光合作用|||呼吸作用\n' +
      '5. 不确定时，选择最符合大学课程标准说法的选项，不要留空',
    panel: { left: null, top: null, folded: false },
    tourDone: false
  };

  // ---------- 控制台签名 ----------

  try {
    if (window === window.top) { // 只在顶层框架打印，避免多 iframe 页面刷屏
      console.log('%c学习通刷课助手 ' + CX.VERSION + ' · 作者：' + CX.AUTHOR,
        'color:#0071e3;font-weight:bold;font-size:13px');
    }
  } catch (e) {}

  // ---------- 上下文失效守卫 ----------

  let ctxBroken = false;

  // chrome API 全部走这里探测；扩展重载后旧页面调用会抛错，统一拦截并提示刷新
  function chromeOk() {
    if (ctxBroken) return false;
    try {
      return typeof chrome !== 'undefined' && !!(chrome.storage && chrome.storage.local);
    } catch (e) {
      return false;
    }
  }

  function markBroken(e) {
    const msg = String((e && e.message) || e || '');
    if (!/Extension context invalidated|Extension context|was reloaded|caught (a )?TypeError/i.test(msg)) return false;
    if (!ctxBroken) {
      ctxBroken = true;
      try { CX.log('⚠ 扩展已更新或重载，本页面的设置读写已失效——请刷新页面（F5）后继续使用', 'warn'); } catch (x) {}
    }
    return true;
  }

  CX.isContextBroken = function () { return ctxBroken; };

  function clone(v) {
    try { return JSON.parse(JSON.stringify(v)); } catch (e) { return v; }
  }

  // ---------- 设置 ----------

  CX.mergeSettings = function (base, patch) {
    const out = JSON.parse(JSON.stringify(base));
    if (!patch || typeof patch !== 'object') return out;
    for (const k of Object.keys(patch)) {
      if (k === 'profiles' && Array.isArray(patch.profiles)) { out.profiles = patch.profiles; continue; }
      if (patch[k] && typeof patch[k] === 'object' && !Array.isArray(patch[k]) &&
          out[k] && typeof out[k] === 'object' && !Array.isArray(out[k])) {
        out[k] = Object.assign({}, out[k], patch[k]);
      } else {
        out[k] = patch[k];
      }
    }
    return out;
  };

  const LEGACY_PROMPT = '你是网课答题助手。请根据题目给出唯一正确答案，只输出答案本身，不要输出任何解释。\n单选题输出字母，如：A\n多选题输出多个字母（按顺序、无分隔），如：ABD\n判断题输出：对 或 错\n填空题每个空的答案用 ||| 分隔（与空数量一致），如：光合作用|||呼吸作用';

  function migrate(s) {
    // 0) v2.3 起提示词升级：仍在用旧默认提示词的用户自动升级（自定义过的不动）
    if (s.promptTemplate === LEGACY_PROMPT) s.promptTemplate = CX.DEFAULT_SETTINGS.promptTemplate;
    // 1) 旧默认配置更名 + v4.2 补内置题库挂载位（用户删过则不再恢复）；下线内置免费 AI 通道
    if (Array.isArray(s.profiles) && s.profiles.length) {
      const old = s.profiles.find((p) => p.id === 'profile-default');
      if (old && old.name === 'DeepSeek（示例）') old.name = 'DeepSeek';
      s.profiles = s.profiles.filter((p) => p.id !== 'profile-builtin'); // Pollinations 匿名通道下线
      if (!s.builtinBankDismissed && !s.profiles.some((p) => p.id === 'profile-builtin-bank')) {
        s.profiles.push(JSON.parse(JSON.stringify(CX.DEFAULT_SETTINGS.profiles[1])));
      }
      // 2) v2.5：移除内置 GLM 预置（用户已填 Key 的保留，不破坏使用中的数据）
      s.profiles = s.profiles.filter((p) => !(p.id === 'profile-glm-flash' && !String(p.apiKey || '').trim()));
      // 3) DeepSeek 2026-09 模型更名迁移
      for (const p of s.profiles) {
        if (!/api\.deepseek\.com/i.test(String(p.baseUrl || ''))) continue;
        if (p.model === 'deepseek-chat' || p.model === 'deepseek-reasoner' || p.model === 'deepseek-v4-pro') {
          p.model = 'deepseek-flash';
        }
        if (Array.isArray(p.models)) {
          p.models = [...new Set(p.models.map((m) =>
            (m === 'deepseek-chat' || m === 'deepseek-reasoner' || m === 'deepseek-v4-pro') ? 'deepseek-flash' : m
          ))];
        }
      }
      // 4) 启用的配置被移除时回退到第一个
      if (!s.profiles.some((p) => p.id === s.activeProfileId)) {
        s.activeProfileId = (s.profiles[0] && s.profiles[0].id) || '';
      }
    }
    // 5) v5.5 配置自愈：修复历史迁移造成的重复 ID / 启用指向漂移
    repairProfiles(s);
    // 6) 主题字段兜底
    if (s.theme !== 'dark') s.theme = 'light';
    return s;
  }

  // 配置自愈：历史版本迁移可能造成 同 ID 重复 / 启用指向无 Key 配置。
  // 规则：同 ID 保留有 Key 的那份；清除无 Key 的内置 AI 通道；启用指向不可用配置时自动切回可用的。
  function repairProfiles(s) {
    if (!Array.isArray(s.profiles)) return s;
    const byId = new Map();
    for (const p of s.profiles) {
      if (!p || !p.id) continue;
      const prev = byId.get(p.id);
      if (!prev) byId.set(p.id, p);
      else if (String(p.apiKey || '').trim() && !String(prev.apiKey || '').trim()) byId.set(p.id, p);
    }
    let profiles = [...byId.values()];
    profiles = profiles.filter((p) => p.id !== 'profile-builtin'); // 内置 AI 通道已下线
    const usable = (p) => p && (
      String(p.apiKey || '').trim() ||
      (p.type === 'bank' && (String(p.bankIndexUrl || '').trim() || String(p.bankUrl || '').trim()))
    );
    let active = profiles.find((p) => p.id === s.activeProfileId);
    if (!usable(active)) {
      active = profiles.find(usable) || null;
      if (active) s.activeProfileId = active.id;
    }
    s.profiles = profiles;
    return s;
  }

  // 运行时设置缓存：本上下文首次 getSettings 时读盘，之后由 onChanged 事件维持同步
  let settingsCache = null;
  let cachePromise = null;

  CX.getSettings = async function () {
    if (!chromeOk()) return clone(CX.DEFAULT_SETTINGS);
    if (settingsCache) return clone(settingsCache);
    if (!cachePromise) {
      cachePromise = (async () => {
        try {
          const data = await chrome.storage.local.get(CX.SETTINGS_KEY);
          settingsCache = migrate(CX.mergeSettings(CX.DEFAULT_SETTINGS, data[CX.SETTINGS_KEY]));
        } catch (e) {
          if (markBroken(e)) { cachePromise = null; return clone(CX.DEFAULT_SETTINGS); }
          settingsCache = clone(CX.DEFAULT_SETTINGS);
        }
        return settingsCache;
      })();
    }
    const s = await cachePromise;
    return clone(s);
  };

  // 整对象写入（保留给"设置页"这一权威编辑器使用；面板/弹窗请用 updateSettings）
  CX.saveSettings = async function (settings) {
    if (!chromeOk()) { markBroken('Extension context invalidated'); return; }
    try {
      await chrome.storage.local.set({ [CX.SETTINGS_KEY]: settings });
      settingsCache = settings;
      cachePromise = Promise.resolve(settings);
    } catch (e) { markBroken(e); }
  };

  // X1.0 新增：读-改-写。从存储取最新值 → mutate 应用增量 → 写回。
  // 面板/弹窗的开关、倍速、接口切换都走这里，避免用旧快照整包覆盖存储
  // （旧版会把设置页刚保存的 API Key / 新配置覆盖回面板加载时的旧值）。
  CX.updateSettings = async function (mutate) {
    if (!chromeOk()) { markBroken('Extension context invalidated'); return null; }
    let fresh;
    try {
      const data = await chrome.storage.local.get(CX.SETTINGS_KEY);
      fresh = migrate(CX.mergeSettings(CX.DEFAULT_SETTINGS, data[CX.SETTINGS_KEY]));
    } catch (e) {
      if (markBroken(e)) return null;
      fresh = clone(CX.DEFAULT_SETTINGS);
    }
    try { if (typeof mutate === 'function') mutate(fresh); } catch (e) { /* 增量应用失败不写盘 */ return clone(fresh); }
    try {
      await chrome.storage.local.set({ [CX.SETTINGS_KEY]: fresh });
      settingsCache = fresh;
      cachePromise = Promise.resolve(fresh);
      return clone(fresh);
    } catch (e) { markBroken(e); return null; }
  };

  // 存储变更监听：核心在加载时即注册内部监听，始终维护本上下文的缓存
  // （包括 background —— 它从不在存储端写设置，但不同步缓存会拿到旧配置）。
  // CX.onSettingsChanged 只是往通知列表里追加业务回调。
  const settingsListeners = [];
  try {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local' || !changes[CX.SETTINGS_KEY]) return;
        try {
          const next = migrate(CX.mergeSettings(CX.DEFAULT_SETTINGS, changes[CX.SETTINGS_KEY].newValue));
          settingsCache = next;
          cachePromise = Promise.resolve(next);
          const snap = clone(next);
          settingsListeners.slice().forEach((fn) => { try { fn(snap); } catch (e) { /* 单个回调异常不影响其他 */ } });
        } catch (e) { /* 迁移失败保留旧缓存 */ }
      });
    }
  } catch (e) { /* 非扩展环境（自检桩等）忽略 */ }

  CX.onSettingsChanged = function (fn) {
    if (typeof fn === 'function') settingsListeners.push(fn);
  };

  CX.getActiveProfile = function (settings) {
    const list = (settings && settings.profiles) || [];
    return list.find((p) => p.id === settings.activeProfileId) || list[0] || null;
  };

  // ---------- 自绘下拉组件（X1.0 起统一实现，各页面共享） ----------

  // 用法：CX.createDropdown({ mount, getItems, getVal, onPick }) => { render, open, close }
  // 修复旧版致命 bug：旧实现菜单项点击回调里写了未定义的 close()，作用域解析到
  // window.close()，点倍速/模型/行为选项会直接关闭整个标签页（"闪退"根因）。
  CX.createDropdown = function (opts) {
    const mount = opts && opts.mount;
    if (!mount) return { render() {}, open() {}, close() {} };
    const getItems = (opts && opts.getItems) || (() => []);
    const getVal = (opts && opts.getVal) || (() => '');
    const onPick = (opts && opts.onPick) || (() => {});

    mount.classList.add('dd');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'dd-btn';
    const val = document.createElement('span');
    val.className = 'dd-val';
    const chev = document.createElement('span');
    chev.className = 'dd-chev';
    btn.append(val, chev);
    const menu = document.createElement('div');
    menu.className = 'dd-menu';
    menu.hidden = true;
    mount.append(btn, menu);

    function render() {
      menu.replaceChildren();
      const items = getItems() || [];
      const cur = getVal();
      for (const it of items) {
        const item = document.createElement('div');
        item.className = 'dd-item' + (it.v === cur ? ' sel' : '');
        const t = document.createElement('span');
        t.textContent = it.t;
        t.style.cssText = 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
        const ck = document.createElement('span');
        ck.className = 'ck';
        ck.textContent = '✓';
        item.append(t, ck);
        item.addEventListener('click', () => {
          closeMenu();
          try { onPick(it.v, it); } catch (e) { CX.logErr('下拉选择处理异常：', e); }
        });
        menu.appendChild(item);
      }
      const c = items.find((x) => x.v === cur);
      val.textContent = c ? c.t : (items[0] ? items[0].t : '');
    }
    function openMenu() { render(); menu.hidden = false; mount.classList.add('open'); }
    function closeMenu() { menu.hidden = true; mount.classList.remove('open'); }

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (menu.hidden) openMenu();
      else closeMenu();
    });
    // 点击组件外部时收起。shadow DOM 内的事件也会以 composed 形式冒泡到 document，
    // 用 composedPath 判断归属，避免对菜单内部点击误关闭
    const onDocClick = (e) => {
      let inside = false;
      try {
        inside = e.composedPath ? e.composedPath().indexOf(mount) !== -1 : mount.contains(e.target);
      } catch (err) { inside = false; }
      if (!inside) closeMenu();
    };
    document.addEventListener('click', onDocClick);

    return { render, open: openMenu, close: closeMenu };
  };

  // ---------- 答案缓存（按题分键，写放大最小；超量按时间淘汰） ----------

  CX.answerKey = function (stem) {
    return CX.ANS_PREFIX + CX.hashText(CX.normalizeStem(stem));
  };

  CX.getAnswer = async function (stem) {
    if (!chromeOk()) return null;
    const key = CX.answerKey(stem);
    try {
      const data = await chrome.storage.local.get(key);
      return (data[key] && data[key].v) || null;
    } catch (e) { markBroken(e); return null; }
  };

  CX.putAnswer = async function (stem, value) {
    if (!chromeOk()) return;
    const key = CX.answerKey(stem);
    try {
      await chrome.storage.local.set({ [key]: { v: String(value), t: Date.now() } });
      if (Math.random() < 0.05) CX.pruneAnswers(); // 低频修剪，避免每次全量读取
    } catch (e) { markBroken(e); }
  };

  CX.removeAnswer = async function (stem) {
    if (!chromeOk()) return;
    try { await chrome.storage.local.remove(CX.answerKey(stem)); } catch (e) { markBroken(e); }
  };

  CX.pruneAnswers = async function () {
    try {
      const all = await chrome.storage.local.get(null);
      const keys = Object.keys(all).filter((k) => k.indexOf(CX.ANS_PREFIX) === 0);
      if (keys.length <= CX.ANS_CAP + 50) return;
      keys.sort((a, b) => (all[a].t || 0) - (all[b].t || 0));
      await chrome.storage.local.remove(keys.slice(0, keys.length - CX.ANS_CAP));
    } catch (e) { /* 修剪失败不影响主流程 */ }
  };

  CX.clearAnswers = async function () {
    if (!chromeOk()) return;
    try {
      const all = await chrome.storage.local.get(null);
      const keys = Object.keys(all).filter((k) => k.indexOf(CX.ANS_PREFIX) === 0);
      if (keys.length) await chrome.storage.local.remove(keys);
    } catch (e) { markBroken(e); }
  };

  // v1 的整包缓存键体量大、写放大严重，v2 首次运行时清理
  CX.cleanupLegacy = async function () {
    try {
      const data = await chrome.storage.local.get([CX.META_KEY, 'cx_cache']);
      if (data && data['cx_cache']) await chrome.storage.local.remove('cx_cache');
      const meta = data && data[CX.META_KEY];
      if (!meta || meta.v2 !== true) {
        await chrome.storage.local.set({ [CX.META_KEY]: Object.assign({}, meta, { v2: true, at: Date.now() }) });
      }
    } catch (e) {}
  };

  // ---------- 消息与运行日志 ----------

  CX.sendMsg = function (msg) {
    try {
      const p = chrome.runtime.sendMessage(msg);
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (e) { markBroken(e); /* 后台未就绪等情况忽略 */ }
  };

  // 带超时与返回值的消息（X1.0 新增，OCR 等需要回传结果的通道使用）
  CX.sendMessageWait = function (msg, timeoutMs) {
    return new Promise((resolve) => {
      let done = false;
      const finish = (v) => { if (!done) { done = true; clearTimeout(timer); resolve(v); } };
      const timer = setTimeout(() => finish({ ok: false, error: '等待响应超时（' + Math.round((timeoutMs || 30000) / 1000) + 's）' }), timeoutMs || 30000);
      try {
        const p = chrome.runtime.sendMessage(msg);
        if (p && typeof p.then === 'function') {
          p.then((r) => finish(r)).catch((e) => { markBroken(e); finish({ ok: false, error: CX.formatErr(e) }); });
        } else {
          finish(null);
        }
      } catch (e) { markBroken(e); finish({ ok: false, error: CX.formatErr(e) }); }
    });
  };

  CX.ask = async function (payload) {
    try {
      return await chrome.runtime.sendMessage({ type: 'cx-ask', payload });
    } catch (e) {
      markBroken(e);
      return { ok: false, error: String((e && e.message) || e) };
    }
  };

  CX.sendCmd = function (cmd, value) {
    CX.sendMsg({ type: 'cx-cmd', cmd, value });
  };

  CX.log = function (text, level) {
    try { console.log('[刷课助手]', text); } catch (e) {}
    CX.sendMsg({ type: 'cx-log', text: String(text), level: level || 'info' });
  };

  CX.formatErr = function (err) {
    try {
      if (!err) return '未知错误';
      const msg = String((err && err.message) || err);
      let at = '';
      if (err && err.stack) {
        const frame = String(err.stack).split('\n').find((l, i) => i > 0 && /at\s/.test(l));
        if (frame) at = ' @ ' + frame.trim().slice(0, 160);
      }
      return msg + at;
    } catch (e) { return String(err); }
  };

  CX.logErr = function (prefix, err) {
    CX.log(prefix + CX.formatErr(err), 'warn');
    try { console.error('[刷课助手]', prefix, err); } catch (e) {}
  };

  // 内部日志：只落盘（设置页可查看），不进悬浮面板
  CX.LOG_KEY = 'cx_logs';
  CX.logi = async function (text) {
    try { console.log('[刷课助手][内]', text); } catch (e) {}
    try {
      if (!chromeOk()) return;
      const data = await chrome.storage.local.get(CX.LOG_KEY);
      const arr = data[CX.LOG_KEY] || [];
      arr.push({ t: Date.now(), m: String(text).slice(0, 300) });
      while (arr.length > 400) arr.shift();
      await chrome.storage.local.set({ [CX.LOG_KEY]: arr });
    } catch (e) { markBroken(e); }
  };

  CX.getInternalLogs = async function () {
    if (!chromeOk()) return [];
    try {
      const data = await chrome.storage.local.get(CX.LOG_KEY);
      return data[CX.LOG_KEY] || [];
    } catch (e) { markBroken(e); return []; }
  };

  CX.clearInternalLogs = async function () {
    if (!chromeOk()) return;
    try { await chrome.storage.local.remove(CX.LOG_KEY); } catch (e) { markBroken(e); }
  };

  // ---------- 本地题库（导入题库 + 成绩页自动积累，持久化） ----------

  CX.BANK_KEY = 'cx_bank_local';

  CX.bankStats = async function () {
    if (!chromeOk()) return 0;
    try {
      const data = await chrome.storage.local.get(CX.BANK_KEY);
      const m = data[CX.BANK_KEY] || {};
      return Object.keys(m).length;
    } catch (e) { markBroken(e); return 0; }
  };

  CX.mergeBankEntries = async function (pairs) {
    if (!chromeOk()) return 0;
    try {
      const data = await chrome.storage.local.get([CX.BANK_KEY, CX.SETTINGS_KEY]);
      const m = data[CX.BANK_KEY] || {};
      const cap = (data[CX.SETTINGS_KEY] && data[CX.SETTINGS_KEY].bank && data[CX.SETTINGS_KEY].bank.maxEntries) || 20000;
      let added = 0;
      for (const pair of pairs || []) {
        const k = CX.normalizeStem(pair && pair.q);
        const a = pair && pair.a;
        if (!k || !a || Object.keys(m).length >= cap) continue;
        const v = String(a).trim().slice(0, 200);
        if (!v) continue;
        if (m[k] !== v) { m[k] = v; added++; }
      }
      if (Object.keys(m).length) await chrome.storage.local.set({ [CX.BANK_KEY]: m });
      return added;
    } catch (e) { markBroken(e); return 0; }
  };

  CX.localBankLookup = async function (stem) {
    if (!chromeOk()) return '';
    try {
      const data = await chrome.storage.local.get(CX.BANK_KEY);
      const m = data[CX.BANK_KEY] || {};
      const key = CX.normalizeStem(stem);
      if (!key) return '';
      if (m[key]) return m[key];
      if (key.length >= 10) {
        for (const k of Object.keys(m)) {
          if (k.includes(key) || key.includes(k)) return m[k];
        }
      }
      return '';
    } catch (e) { markBroken(e); return ''; }
  };

  CX.exportBank = async function () {
    if (!chromeOk()) return [];
    try {
      const data = await chrome.storage.local.get(CX.BANK_KEY);
      const m = data[CX.BANK_KEY] || {};
      return Object.keys(m).map((k) => ({ question: k, answer: m[k] }));
    } catch (e) { markBroken(e); return []; }
  };

  CX.clearBank = async function () {
    if (!chromeOk()) return;
    try { await chrome.storage.local.remove(CX.BANK_KEY); } catch (e) { markBroken(e); }
  };

  CX.installErrorCapture = function () {
    if (window.__cxErrCap) return;
    window.__cxErrCap = true;
    window.addEventListener('error', (e) => {
      try { CX.log('⚡脚本异常: ' + CX.formatErr(e.error || e.message), 'warn'); } catch (x) {}
    });
    window.addEventListener('unhandledrejection', (e) => {
      try { CX.log('⚡未处理的Promise拒绝: ' + CX.formatErr(e.reason), 'warn'); } catch (x) {}
    });
  };

  CX.sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  CX.randomBetween = (a, b) => a + Math.random() * (b - a);

  // ---------- 题干归一化 / 哈希 / 题目格式化 / 答案解析 ----------

  CX.normalizeStem = function (s) {
    return String(s || '')
      .toLowerCase()
      .replace(/[\s\u3000]+/g, '')
      .replace(/[^\p{L}\p{N}]/gu, '');
  };

  CX.hashText = function (str) {
    let h = 5381;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
    return 'h' + h.toString(36) + '_' + s.length;
  };

  CX.formatQuestion = function (q) {
    const names = { single: '单选题', multiple: '多选题', judge: '判断题', fill: '填空题' };
    let s = `【题型】${names[q.type] || '题目'}\n【题干】${q.stem || ''}\n`;
    if (q.options && q.options.length) {
      s += '【选项】\n' + q.options.map((o) => `${o.label}. ${o.text}`).join('\n') + '\n';
    }
    if (q.type === 'fill') s += `【空数量】${q.blanks || 1}\n`;
    return s.trim();
  };

  CX.parseAnswer = function (raw, q) {
    const res = { labels: [], fills: [], judge: '', note: '' };
    let text = String(raw || '')
      .replace(/<think>[\s\S]*?<\/think>/gi, '')
      .replace(/<thinking>[\s\S]*?<\/thinking>/gi, '')
      .replace(/```[a-z]*\n?/gi, '')
      .trim();
    if (!text) return res;
    const m = text.match(/答案\s*[:：]?\s*([^\n]+)/i);
    const core = (m ? m[1] : text).trim().split('\n')[0].trim();
    res.note = core;
    const type = q && q.type;

    const lettersOf = (s) => [...new Set((s.toUpperCase().match(/[A-Z]/g) || []))];
    const mapValid = (ls) => {
      const valid = new Set(((q && q.options) || []).map((o) => o.label));
      const hit = ls.filter((l) => valid.has(l));
      return hit.length ? hit : ls;
    };

    if (type === 'judge') {
      if (/错|×|false|^f$|不对|不正确|否/i.test(core)) res.judge = '错';
      else if (/对|√|true|^t$|正确|是/i.test(core)) res.judge = '对';
      if (!res.judge) res.labels = mapValid(lettersOf(core)).slice(0, 1);
    } else if (type === 'fill') {
      res.fills = core.split(/\|\|\||#|；|;/).map((s) => s.trim()).filter(Boolean);
    } else {
      let ls = mapValid(lettersOf(core));
      if (!ls.length && core && q && q.options && q.options.length) {
        const hit = q.options.find((o) => o.text && core.includes(o.text.slice(0, Math.min(o.text.length, 20))));
        if (hit) ls = [hit.label];
      }
      res.labels = type === 'single' ? ls.slice(0, 1) : ls;
    }
    return res;
  };

  CX.extractBankAnswer = function (raw, path) {
    let data = raw;
    if (typeof data === 'string') {
      try { data = JSON.parse(data); } catch (e) { return data.trim(); }
    }
    const p = String(path || '').trim();
    if (p) {
      for (const part of p.split('.')) {
        if (data == null) break;
        if (typeof data === 'object' && part in data) data = data[part];
      }
    }
    if (data == null) return '';
    if (Array.isArray(data)) data = data.join('|||');
    return typeof data === 'string' ? data.trim() : JSON.stringify(data);
  };

  // ---------- DOM 工具 ----------

  CX.isVisible = function (el) {
    if (!el || !el.getBoundingClientRect) return false;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    const st = getComputedStyle(el);
    return st.visibility !== 'hidden' && st.display !== 'none';
  };

  CX.fireFullClick = function (el) {
    if (!el) return;
    try { if (el.focus) el.focus(); } catch (e) {}
    let x = 0;
    let y = 0;
    try {
      const r = el.getBoundingClientRect();
      x = Math.round(r.left + r.width / 2);
      y = Math.round(r.top + r.height / 2);
    } catch (e) {}
    const base = { bubbles: true, cancelable: true, view: window, clientX: x, clientY: y };
    try {
      el.dispatchEvent(new PointerEvent('pointerdown', Object.assign({ pointerId: 1, isPrimary: true, pointerType: 'mouse' }, base)));
      el.dispatchEvent(new MouseEvent('mousedown', base));
      el.dispatchEvent(new PointerEvent('pointerup', Object.assign({ pointerId: 1, isPrimary: true, pointerType: 'mouse' }, base)));
      el.dispatchEvent(new MouseEvent('mouseup', base));
      el.dispatchEvent(new MouseEvent('click', base));
    } catch (e) {
      try { el.click(); } catch (e2) {}
    }
  };

  CX.looksSelected = function (el) {
    if (!el) return false;
    if (el.type === 'radio' || el.type === 'checkbox') return !!el.checked;
    const nodes = [el];
    try { el.querySelectorAll('[name^=answer]').forEach((x) => nodes.push(x)); } catch (e) {}
    for (const node of nodes) {
      if (node.getAttribute && node.getAttribute('aria-checked') === 'true') return true;
      const cls = String((node.className && node.className.baseVal !== undefined)
        ? node.className.baseVal : (node.className || ''));
      if (/check_answer(_dx)?/.test(cls)) return true;
      if (/(^|\s)(check|selected|chosen)(\s|$)/i.test(cls)) return true;
    }
    const p = el.parentElement ? String(el.parentElement.className || '') : '';
    return /check_answer|(^|\s)(selected|chosen)(\s|$)/i.test(p);
  };

  CX.selectOption = async function (opt) {
    const tries = [];
    if (opt.input) tries.push(opt.input);
    if (opt.input && opt.input.closest) {
      const label = opt.input.closest('label');
      if (label) tries.push(label);
    }
    if (opt.li && tries.indexOf(opt.li) === -1) tries.push(opt.li);
    if (!opt.noParent && opt.li && opt.li.parentElement && (opt.li.innerText || '').length <= 10 &&
        tries.indexOf(opt.li.parentElement) === -1) tries.push(opt.li.parentElement);

    for (const t of tries) {
      CX.fireFullClick(t);
      await CX.sleep(140);
      if (CX.looksSelected(opt.input || t)) return true;
    }

    const extras = [];
    if (opt.li) {
      try {
        [...opt.li.querySelectorAll('div,span,i,b,em,label,p,a,li')]
          .filter((x) => CX.isVisible(x))
          .slice(0, 8)
          .forEach((x) => extras.push(x));
      } catch (e) {}
      if (!opt.noParent && opt.li.parentElement && CX.isVisible(opt.li.parentElement)) {
        extras.push(opt.li.parentElement);
      }
    }
    for (const t of extras) {
      CX.fireFullClick(t);
      await CX.sleep(120);
      if (CX.looksSelected(opt.input || t)) return true;
    }

    if (opt.input) {
      try {
        opt.input.checked = true;
        opt.input.dispatchEvent(new Event('input', { bubbles: true }));
        opt.input.dispatchEvent(new Event('change', { bubbles: true }));
        await CX.sleep(80);
        if (opt.input.checked) return true;
      } catch (e) {}
    }
    return tries.length > 0;
  };

  CX.setTextarea = function (ta, value) {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
    try { setter.call(ta, value == null ? '' : String(value)); } catch (e) { ta.value = value; }
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    ta.dispatchEvent(new Event('change', { bubbles: true }));
  };

  CX.findByText = function (texts, opts) {
    const root = (opts && opts.root) || document;
    const tags = (opts && opts.tags) || ['a', 'button', 'span', 'div', 'li', 'p'];
    const want = texts.map((t) => String(t).trim());
    const out = [];
    try {
      root.querySelectorAll(tags.join(',')).forEach((el) => {
        const t = (el.innerText || el.textContent || '').trim();
        if (!t || t.length > 12) return;
        if (want.includes(t) && CX.isVisible(el)) out.push(el);
      });
    } catch (e) { /* root 可能不是元素 */ }
    return out.filter((el) => !out.some((o) => o !== el && el.contains(o)));
  };

  // 查找提交确认弹窗中的确认按钮（排除 originEl 自身；优先浮层内的按钮）
  // 兼容按钮文案：提交 / 确定 / 确认 / 确定提交 / 确认提交 / 交卷（可自定义）
  CX.findConfirmButton = function (originEl, texts) {
    const list = (texts || ['提交', '确定', '确认', '确定提交', '确认提交', '交卷']).map((t) => String(t).trim());
    let cands = [];
    try {
      cands = [...document.querySelectorAll('a, button, span, div, input[type=button], input[type=submit]')].filter((el) => {
        if (!CX.isVisible(el)) return false;
        const t = String((el.tagName === 'INPUT' ? el.value : el.innerText) || '').trim();
        if (!t || t.length > 6 || list.indexOf(t) === -1) return false;
        if (originEl && (el === originEl || originEl.contains(el) || el.contains(originEl))) return false;
        return true;
      });
    } catch (e) {}
    // 只要最内层（不被其他候选包含的）
    cands = cands.filter((el) => !cands.some((o) => o !== el && el.contains(o)));
    // 优先位于浮层/弹层中的按钮
    const inOverlay = (el) => {
      let n = el;
      while (n && n !== document.body) {
        let st = null;
        try { st = getComputedStyle(n); } catch (e) { return false; }
        if (st.position === 'fixed' || /layer|modal|dialog|popup/i.test(String(n.className || ''))) return true;
        n = n.parentElement;
      }
      return false;
    };
    cands.sort((a, b) => (inOverlay(b) ? 1 : 0) - (inOverlay(a) ? 1 : 0));
    return cands[0] || null;
  };

  globalThis.CX = CX;
})();
