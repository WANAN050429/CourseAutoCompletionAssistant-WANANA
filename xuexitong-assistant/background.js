// 学习通刷课助手 X1.0 · 后台 service worker（作者：婉安安）
// 职责：
//  1) 调用答题接口（OpenAI 兼容大模型 / 自定义题库），把答案回给内容脚本
//  2) 作为消息枢纽：把各 iframe 的日志/视频状态/答题结果转发给顶层框架（悬浮面板）
//  3) 面板命令（cx-cmd）转发给本标签页全部框架；设置页打开请求（cx-open-options）
//  4) 设置页的"测试连接 / 获取模型列表"
//  5) 内置 OCR 调度：按需创建离屏页（lib/ocr/offscreen.html）跑 Tesseract.js，
//     识别结果回传内容脚本；空闲 10 分钟后自动关闭离屏页释放资源
importScripts('content/cx-core.js');

const RELAY_TO_TOP = new Set(['cx-log', 'cx-video-state', 'cx-work-done']);

function errMsg(e) {
  if (e && e.name && e.name !== 'Error') return e.name + ': ' + (e.message || e);
  return String((e && e.message) || e);
}

async function safeText(resp) {
  try { return await resp.text(); } catch (e) { return ''; }
}

// 去掉复制粘贴可能带入的空格/换行，避免 Key 失效
function cleanProfile(profile) {
  const p = Object.assign({}, profile);
  p.baseUrl = String(p.baseUrl || '').trim();
  p.apiKey = String(p.apiKey || '').trim();
  p.model = String(p.model || '').trim();
  p.bankUrl = String(p.bankUrl || '').trim();
  p.bankAnswerPath = String(p.bankAnswerPath || '').trim();
  return p;
}

// 把常见 HTTP 错误翻译成可操作的提示
function httpHint(status, bodyText) {
  const low = String(bodyText || '').toLowerCase();
  if (status === 400) return '请求被拒绝(400)：确认接口地址完整到 /chat/completions，且模型名正确';
  if (status === 401) return '鉴权失败(401)：API Key 未填或填错，或"接口地址"与"Key"不是同一家服务商';
  if (status === 402) return '余额不足(402)：请到服务商后台充值';
  if (status === 403) return '无权限(403)：Key 被禁用、未开通该模型或有地区限制';
  if (status === 404) return '接口不存在(404)：接口地址应精确到 /chat/completions';
  if (status === 429) return '请求过快或额度超限(429)：可加大设置里的作答间隔';
  if (status >= 500) return '服务商服务器错误(' + status + ')';
  if (low.includes('balance') || low.includes('quota') || low.includes('arrears')) return '额度/余额不足';
  return 'HTTP ' + status;
}

function isLocalUrl(url) {
  return /^https?:\/\/(127\.0\.0\.1|localhost)/i.test(url);
}

// ---------- 大模型（OpenAI 兼容 Chat Completions） ----------

async function askLLMText(profile, settings, promptText) {
  const base = profile.baseUrl;
  if (!base) throw new Error('接口地址为空：请点悬浮面板 ⚙ 打开设置填写');
  if (!profile.model) throw new Error('未填写模型名：请到设置页填写（如 deepseek-chat）');
  // 内置免费通道（Pollinations 匿名线路）与本地服务无需 Key
  if (!profile.apiKey && !profile.builtin && !isLocalUrl(base)) {
    throw new Error('未填写 API Key：请点悬浮面板 ⚙ 打开设置填写（修改后自动保存）');
  }
  const ctrl = new AbortController();
  // 超时下限 15 秒：模型偶尔慢，太短会频繁掐断白白浪费一次请求
  const timeoutSec = Math.min(Math.max(Number(profile.timeout) || 60, 15), 600);
  const timer = setTimeout(() => ctrl.abort(), timeoutSec * 1000);
  try {
    const body = {
      model: profile.model,
      messages: [
        { role: 'system', content: settings.promptTemplate },
        { role: 'user', content: promptText }
      ],
      temperature: Number.isFinite(Number(profile.temperature)) ? Number(profile.temperature) : 0.2,
      // 思考型模型（如 deepseek-flash）会先消耗 token 思考再给答案，
      // 预算太小会导致 content 为空（v1.6.0 的 200 就踩了这个坑），给足余量
      max_tokens: 4000,
      stream: false
    };
    // Pollinations 匿名线路：带上 referrer 标识应用，可获得更友好的限速待遇
    if (profile.builtin) body.referrer = 'xuexitong-assistant';
    // 关闭思考（推理）：按服务商下发对应参数；推理型模型（如 deepseek-reasoner）无法关闭，建议换普通模型
    if (profile.disableThinking !== false) {
      if (/dashscope\.aliyuncs\.com/i.test(base)) body.enable_thinking = false;
      else if (/open\.bigmodel\.cn/i.test(base)) body.thinking = { type: 'disabled' };
    }
    const headers = { 'Content-Type': 'application/json' };
    if (profile.apiKey) headers['Authorization'] = 'Bearer ' + profile.apiKey;
    // 多尝试：DeepSeek 关闭思考参数（400 则降级）；内置通道 404 时自动回退备用路径
    const attempts = [{ url: base, body }];
    if (profile.builtin && /\/openai\/?$/i.test(base)) {
      attempts.push({ url: base.replace(/\/openai\/?$/i, '/openai/chat/completions'), body });
    }
    if (profile.disableThinking !== false && /api\.deepseek\.com/i.test(base)) {
      attempts.unshift({ url: base, body: Object.assign({}, body, { thinking: { type: 'disabled' } }) });
    }
    let resp = null;
    for (let i = 0; i < attempts.length; i++) {
      const attempt = attempts[i];
      try {
        resp = await fetch(attempt.url, {
          method: 'POST',
          headers,
          body: JSON.stringify(attempt.body),
          signal: ctrl.signal
        });
      } catch (e) {
        if (e && (e.name === 'AbortError' || /abort/i.test(String(e && e.message)))) {
          throw new Error('请求超时被中断（' + timeoutSec + ' 秒），可到设置把"超时（秒）"调大');
        }
        throw e;
      }
      if (resp.ok) break;
      const t = await safeText(resp);
      // 还有备选尝试且属于可降级错误（参数不认识 400 / 路径不存在 404）：自动换下一个
      if (i < attempts.length - 1 && (resp.status === 400 || resp.status === 404)) continue;
      throw new Error(httpHint(resp.status, t) + (t ? '｜' + t.slice(0, 180) : ''));
    }
    if (!resp) throw new Error('请求失败');
    if (!resp.ok) {
      const t = (await safeText(resp)).slice(0, 180);
      throw new Error(httpHint(resp.status, t) + (t ? '｜' + t : ''));
    }
    const data = await resp.json();
    const choice = data && data.choices && data.choices[0];
    const msg = choice && choice.message;
    let content = msg ? msg.content : undefined;
    // 兼容分段数组形式的内容
    if (Array.isArray(content)) {
      content = content.map((p) => (p && typeof p === 'object' ? (p.text || '') : String(p))).join('');
    }
    // 思考型模型可能把 content 留空、答案落在思考字段里：兜底取思考文本（解析器能从中提取答案）
    if (typeof content !== 'string' || !content.replace(/<think>[\s\S]*?<\/think>/gi, '').trim()) {
      const reasoning = msg && (msg.reasoning_content || msg.reasoning);
      if (typeof reasoning === 'string' && reasoning.trim()) content = reasoning;
    }
    if (typeof content !== 'string' || !content.replace(/<think>[\s\S]*?<\/think>/gi, '').trim()) {
      const finish = choice && choice.finish_reason ? '，finish_reason=' + choice.finish_reason : '';
      throw new Error('接口未返回答案内容' + finish + '：' + JSON.stringify(msg || data).slice(0, 220));
    }
    // 剥离思考（reasoning）内容，避免干扰答案解析
    content = content
      .replace(/<think>[\s\S]*?<\/think>/gi, '')
      .replace(/<thinking>[\s\S]*?<\/thinking>/gi, '')
      .trim();
    return content;
  } finally {
    clearTimeout(timer);
  }
}

// ---------- 自定义题库接口 ----------

async function askBank(profile, q) {
  const method = (profile.bankMethod || 'GET').toUpperCase();
  const url = profile.bankUrl.replace(/\{question\}/g, encodeURIComponent(q.stem || ''));
  if (!url || !/^https?:/i.test(url)) throw new Error('题库请求地址无效');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), (Number(profile.timeout) || 60) * 1000);
  try {
    let resp;
    if (method === 'GET') {
      resp = await fetch(url, { signal: ctrl.signal });
    } else {
      const tpl = profile.bankBody || '{"question":"{question}"}';
      const body = tpl.replace(/\{question\}/g, q.stem || '');
      const headers = { 'Content-Type': tpl.trim().startsWith('{') ? 'application/json' : 'text/plain' };
      if (profile.apiKey) headers['Authorization'] = 'Bearer ' + profile.apiKey;
      resp = await fetch(url, { method: 'POST', headers, body, signal: ctrl.signal });
    }
    if (!resp.ok) throw new Error(httpHint(resp.status, await safeText(resp)));
    const raw = await resp.text();
    return CX.extractBankAnswer(raw, profile.bankAnswerPath);
  } finally {
    clearTimeout(timer);
  }
}

// ---------- 静态题库索引（挂载 GitHub Raw JSON 等，如 CxKitty questions.json） ----------

const BANKIDX_KEY = 'cx_bankidx';

async function bankLookup(profile, stem) {
  const url = String(profile.bankIndexUrl || '').trim();
  if (!url || !/^https:\/\//i.test(url)) return '';
  let idx = null;
  const data = await chrome.storage.local.get(BANKIDX_KEY);
  const cur = data[BANKIDX_KEY];
  if (cur && cur.u === url && Date.now() - cur.t < 24 * 3600 * 1000) idx = cur;
  if (!idx) {
    const resp = await fetch(url);
    if (!resp.ok) throw new Error('题库索引获取失败 HTTP ' + resp.status);
    const json = await resp.json();
    const map = {};
    const put = (q, a) => {
      const k = CX.normalizeStem(q);
      if (k && a != null && String(a).trim()) map[k] = String(a).trim().slice(0, 200);
    };
    if (Array.isArray(json)) {
      for (const it of json) {
        if (!it || typeof it !== 'object') continue;
        put(it.question || it.title || it.stem || it['题目'], it.answer || it['答案'] || it.correct || it.da);
      }
    } else if (json && typeof json === 'object') {
      for (const k of Object.keys(json)) put(k, json[k]);
    }
    idx = { u: url, t: Date.now(), map };
    await chrome.storage.local.set({ [BANKIDX_KEY]: idx });
  }
  const key = CX.normalizeStem(stem);
  if (!key) return '';
  if (idx.map[key]) return idx.map[key];
  if (key.length >= 10) {
    for (const k of Object.keys(idx.map)) {
      if (k.includes(key) || key.includes(k)) return idx.map[k];
    }
  }
  return '';
}

// ---------- 统一入口 ----------

async function askViaProfile(profile, q, settings, promptText) {
  const text = promptText || CX.formatQuestion(q);
  if (profile.type === 'bank') {
    let ans = '';
    // 静态题库索引优先（本地精确匹配，零成本）
    if (profile.bankIndexUrl) {
      try {
        ans = await bankLookup(profile, q.stem || '');
        if (ans) return ans;
      } catch (e) {
        lastApiError = errMsg(e);
        console.warn('[刷课助手] 题库索引失败：', lastApiError);
      }
    }
    if (!ans) {
      try {
        ans = await askBank(profile, q);
      } catch (e) {
        lastApiError = errMsg(e);
        console.warn('[刷课助手] 题库请求失败：', lastApiError);
      }
    }
    if (!ans && profile.fallbackToLlm) {
      const llm = (settings.profiles || []).find((p) => p.type === 'openai' && p.baseUrl);
      if (llm) ans = await askLLMText(cleanProfile(llm), settings, text);
    }
    if (!ans) throw new Error(lastApiError || '题库未返回答案');
    return ans;
  }
  return askLLMText(profile, settings, text);
}

let lastApiError = '';

async function handleAsk(payload) {
  const settings = await CX.getSettings();
  const q = payload || {};
  // 1) 本地题库（导入的题库文件 + 成绩页自动积累）——零成本优先
  try {
    const hit = await CX.localBankLookup(q.stem || '');
    if (hit) return { ok: true, answer: hit, from: 'bank' };
  } catch (e) { /* 本地题库读取失败不影响后续 */ }
  // 2) 答题接口（自填 API / 题库服务）
  const raw = CX.getActiveProfile(settings);
  if (!raw) return { ok: false, error: '未配置答题接口，请先在扩展设置中添加' };
  lastApiError = '';
  const text = (q.course ? '【课程】' + q.course + '\n' : '') + CX.formatQuestion(q);
  const answer = await askViaProfile(cleanProfile(raw), q, settings, text);
  return { ok: true, answer, from: 'api' };
}

async function testProfile(profile) {
  const settings = await CX.getSettings();
  if (!profile) return { ok: false, error: '配置为空' };
  const p = cleanProfile(profile);
  if (p.type === 'openai') {
    const reply = await askLLMText(p, settings, '请直接回答：1+1=？只回答数字。');
    return { ok: true, reply };
  }
  const reply = await askBank(p, { stem: '中国的首都是哪里', type: 'fill', options: [], blanks: 1 });
  return { ok: true, reply: reply || '（题库返回为空）' };
}

async function listModels(profile) {
  const p = cleanProfile(profile);
  const base = p.baseUrl.replace(/\/chat\/completions\/?$/i, '');
  if (!base) throw new Error('接口地址为空');
  const headers = {};
  if (p.apiKey) headers['Authorization'] = 'Bearer ' + p.apiKey;
  const resp = await fetch(base + '/models', { headers });
  if (!resp.ok) throw new Error(httpHint(resp.status, await safeText(resp)));
  const data = await resp.json();
  const models = ((data && data.data) || []).map((m) => m.id).filter(Boolean);
  return { ok: true, models };
}

// ---------- 内置 OCR（离屏页跑 Tesseract.js，语言包/WASM 全部本地内置） ----------

const OCR_TIMEOUT_MS = 90 * 1000;
const OCR_IDLE_CLOSE_MS = 10 * 60 * 1000;
const ocrPending = new Map(); // id -> { sendResponse, timer }
let ocrIdleTimer = null;
let ocrSeq = 0;

async function hasOffscreen() {
  try {
    const ctxs = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
    return !!(ctxs && ctxs.length);
  } catch (e) {
    try { return await chrome.offscreen.hasDocument(); } catch (e2) { return false; }
  }
}

async function ensureOffscreen() {
  if (await hasOffscreen()) return true;
  try {
    await chrome.offscreen.createDocument({
      url: 'lib/ocr/offscreen.html',
      reasons: ['WORKERS'],
      justification: '运行内置 Tesseract.js OCR 识别题目图片（语言包为扩展本地文件）'
    });
    return true;
  } catch (e) {
    // 并发创建竞态时"仅允许一个离屏文档"错误可视为已就绪
    if (/single offscreen document|already exists/i.test(String((e && e.message) || e))) return true;
    console.warn('[刷课助手] 创建离屏 OCR 页面失败：', e);
    return false;
  }
}

function scheduleOffscreenClose() {
  clearTimeout(ocrIdleTimer);
  ocrIdleTimer = setTimeout(async () => {
    if (ocrPending.size) return; // 还有未完成的请求
    try {
      if (await hasOffscreen()) await chrome.offscreen.closeDocument();
    } catch (e) { /* 已关闭等情况忽略 */ }
  }, OCR_IDLE_CLOSE_MS);
}

async function handleOcrRequest(image, sendResponse) {
  const id = ++ocrSeq;
  ocrPending.set(id, { sendResponse, timer: null });
  ocrPending.get(id).timer = setTimeout(() => {
    const p = ocrPending.get(id);
    if (p) {
      ocrPending.delete(id);
      p.sendResponse({ ok: false, error: 'OCR 识别超时（90s），可在设置关闭"图片题目 OCR 识别"' });
    }
  }, OCR_TIMEOUT_MS);
  scheduleOffscreenClose();
  const ready = (typeof chrome.offscreen === 'object' && chrome.offscreen) ? await ensureOffscreen() : false;
  if (!ready) {
    const p = ocrPending.get(id);
    if (p) {
      clearTimeout(p.timer);
      ocrPending.delete(id);
      p.sendResponse({
        ok: false,
        error: (typeof chrome.offscreen === 'object' && chrome.offscreen)
          ? '离屏 OCR 页面创建失败（浏览器版本需 Chromium 109+）'
          : '当前浏览器不支持离屏 OCR（需 Chromium 109+）'
      });
    }
    return;
  }
  try {
    await chrome.runtime.sendMessage({ type: 'cx-ocr-run', id, image });
  } catch (e) {
    const p = ocrPending.get(id);
    if (p) {
      clearTimeout(p.timer);
      ocrPending.delete(id);
      p.sendResponse({ ok: false, error: '转发 OCR 请求失败：' + errMsg(e) });
    }
  }
}

// ---------- 消息路由 ----------

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg.type !== 'string') return;

  const tabId = sender.tab && sender.tab.id;

  // 各 iframe 产生的事件 -> 转发到顶层框架（面板）
  if (RELAY_TO_TOP.has(msg.type) && tabId != null) {
    chrome.tabs.sendMessage(tabId, msg, { frameId: 0 }).catch(() => {});
    return;
  }

  // 面板/页面命令 -> 转发到本标签页所有框架
  if (msg.type === 'cx-cmd' && tabId != null) {
    chrome.tabs.sendMessage(tabId, msg).catch(() => {});
    return;
  }

  // 从网页内容打开设置页（由后台执行，避免浏览器拦截扩展页跳转）
  if (msg.type === 'cx-open-options') {
    chrome.runtime.openOptionsPage().catch(() => {
      chrome.tabs.create({ url: chrome.runtime.getURL('options/options.html') });
    });
    return;
  }

  if (msg.type === 'cx-ask') {
    handleAsk(msg.payload)
      .then(sendResponse)
      .catch((e) => sendResponse({ ok: false, error: errMsg(e) }));
    return true;
  }
  if (msg.type === 'cx-test') {
    testProfile(msg.profile)
      .then(sendResponse)
      .catch((e) => sendResponse({ ok: false, error: errMsg(e) }));
    return true;
  }
  if (msg.type === 'cx-models') {
    listModels(msg.profile)
      .then(sendResponse)
      .catch((e) => sendResponse({ ok: false, error: errMsg(e) }));
    return true;
  }

  // 内置 OCR：内容脚本 -> 这里 -> 离屏页 -> 回传（cx-ocr-done）
  if (msg.type === 'cx-ocr' && typeof msg.image === 'string') {
    handleOcrRequest(msg.image, sendResponse);
    return true;
  }
  if (msg.type === 'cx-ocr-done' && ocrPending.has(msg.id)) {
    const p = ocrPending.get(msg.id);
    clearTimeout(p.timer);
    ocrPending.delete(msg.id);
    p.sendResponse(msg.err ? { ok: false, error: 'OCR 失败：' + msg.err } : { ok: true, text: String(msg.text || '') });
    scheduleOffscreenClose();
    return;
  }
});
