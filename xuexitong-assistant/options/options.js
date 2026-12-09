// 学习通刷课助手 X1.0 · 设置页逻辑（作者：婉安安）
// 配置组（profiles）卡片化编辑：输入即写入内存 settings；
// 任何修改后自动保存（防抖 0.8 秒），"保存全部设置"按钮保留用于手动立即保存。
// 主题：浅色（默认）/ 暗夜，跟随 settings.theme 持久化。
// 下拉组件统一使用 CX.createDropdown（修复旧版点击选项误触 window.close 关闭整个设置页的 bug）；
// 监听存储变更：悬浮面板/弹窗改动设置时本页实时跟随，且不打断正在进行的编辑。
(function () {
  'use strict';

  const $ = (s, r) => (r || document).querySelector(s);
  let settings = null;
  let saveTimer = null;
  let lastOwnSave = 0; // 本页自己写入存储的时间戳（同步刷新时用来忽略自己的回声）

  // 常见服务商快速填充：避免"接口地址与 Key 不是同一家"的 401 问题
  const PRESETS = {
    deepseek: { name: 'DeepSeek', baseUrl: 'https://api.deepseek.com/chat/completions', model: 'deepseek-flash', models: ['deepseek-flash', 'deepseek-v4-pro'] },
    zhipu: { name: '智谱 GLM', baseUrl: 'https://open.bigmodel.cn/api/paas/v4/chat/completions', model: 'glm-4-flash', models: ['glm-4-flash', 'glm-5'] },
    siliconflow: { name: '硅基流动（免费模型）', baseUrl: 'https://api.siliconflow.cn/v1/chat/completions', model: 'Qwen/Qwen2.5-7B-Instruct', models: ['Qwen/Qwen2.5-7B-Instruct', 'deepseek-ai/DeepSeek-V3'] },
    kimi: { name: 'Kimi（月之暗面）', baseUrl: 'https://api.moonshot.cn/v1/chat/completions', model: 'moonshot-v1-8k', models: ['moonshot-v1-8k', 'kimi-k2'] },
    qwen: { name: '通义千问', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions', model: 'qwen-turbo', models: ['qwen-turbo', 'qwen-plus', 'qwen-max'] },
    doubao: { name: '豆包（火山方舟）', baseUrl: 'https://ark.cn-beijing.volces.com/api/v3/chat/completions', model: 'doubao-seed-1.6-lite', models: ['doubao-seed-1.6-lite'] },
    openai: { name: 'OpenAI', baseUrl: 'https://api.openai.com/v1/chat/completions', model: 'gpt-4o-mini', models: ['gpt-4o-mini', 'gpt-5.5'] },
    ollama: { name: 'Ollama 本地', baseUrl: 'http://127.0.0.1:11434/v1/chat/completions', model: '' }
  };

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function newProfile(type) {
    const isBank = type === 'bank';
    return {
      id: 'p' + Date.now(),
      name: isBank ? '题库配置' : 'AI 配置',
      type: isBank ? 'bank' : 'openai',
      baseUrl: '',
      apiKey: '',
      model: '',
      models: [],
      temperature: 0.2,
      timeout: 60,
      disableThinking: true,
      bankUrl: '',
      bankMethod: 'GET',
      bankBody: '',
      bankAnswerPath: '',
      bankIndexUrl: '',
      fallbackToLlm: isBank
    };
  }

  async function doSave() {
    collectGlobal();
    await CX.saveSettings(settings);
    lastOwnSave = Date.now();
    $('#save-tip').textContent = '已自动保存 ✓ ' + new Date().toLocaleTimeString();
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(doSave, 800);
  }

  // ---------- 主题 ----------

  function applyTheme() {
    const dark = settings.theme === 'dark';
    document.body.dataset.theme = dark ? 'dark' : 'light';
    $('#theme-toggle').textContent = dark ? '☀️ 白天模式' : '🌙 暗夜模式';
  }

  // ---------- 配置组卡片 ----------

  function toggleGroups(card, type) {
    card.querySelector('.g-openai').style.display = type === 'openai' ? '' : 'none';
    card.querySelector('.g-bank').style.display = type === 'bank' ? '' : 'none';
    const preset = card.querySelector('[data-dd="preset"]');
    if (preset) preset.style.display = type === 'openai' ? '' : 'none';
  }

  // ---------- 自绘下拉（X1.0 起统一由 CX.createDropdown 提供，样式类保持兼容） ----------

  function applyPreset(card, p, key) {
    const preset = PRESETS[key];
    if (!preset) return;
    p.baseUrl = preset.baseUrl;
    if (preset.model) p.model = preset.model;
    if (preset.models) p.models = preset.models.slice();
    if (!p.name || Object.values(PRESETS).some((x) => x.name === p.name)) p.name = preset.name;
    card.querySelector('[data-field="name"]').value = p.name;
    card.querySelector('[data-field="baseUrl"]').value = p.baseUrl;
    card.querySelector('[data-field="model"]').value = p.model;
    const list = card.querySelector('datalist');
    if (list) list.innerHTML = (p.models || []).map((m) => `<option value="${escapeHtml(m)}">`).join('');
    scheduleSave();
  }

  function profileCard(p) {
    const card = document.createElement('div');
    card.className = 'card' + (settings.activeProfileId === p.id ? ' active-card' : '') + (p.builtin ? ' is-builtin' : '');
    card.innerHTML = `
      <div class="card-head">
        <div class="dd" data-dd="preset"></div>
        <input class="pname" data-field="name" placeholder="配置名称">
        <span class="spacer"></span>
        <button class="btn danger" data-act="del">删除</button>
      </div>
      <div class="card-sub">
        <label class="ios-switch" title="启用此配置"><input type="radio" name="active" data-act="active" ${settings.activeProfileId === p.id ? 'checked' : ''}><span class="knob"></span></label>
        <span class="hint2">启用</span>
        ${settings.activeProfileId === p.id ? '<span class="active-badge">使用中</span>' : ''}
        ${p.builtin ? '<span class="active-badge">内置题库 · 免费</span>' : ''}
        ${p.builtin ? '<span class="hint2">在下方"题库索引 URL"挂载开源题库 JSON 后生效</span>' : ''}
      </div>
      <div class="fgroup g-openai">
        <label>接口地址（完整 Chat Completions URL，必须与 API Key 同一家）
          <input data-field="baseUrl" placeholder="https://api.deepseek.com/chat/completions">
        </label>
        <label class="builtin-hide">API Key
          <input data-field="apiKey" type="password" placeholder="sk-...（本地 Ollama 可留空）">
        </label>
        <div class="grid2">
          <label>模型
            <input data-field="model" placeholder="deepseek-flash / glm-4-flash / gpt-4o-mini …">
          </label>
          <label class="builtin-hide">温度 temperature
            <input data-field="temperature" type="number" step="0.1" min="0" max="2">
          </label>
        </div>
        <datalist class="model-list"></datalist>
        <div class="row">
          <button class="btn" data-act="test">测试连接</button>
          <button class="btn" data-act="models">获取模型列表</button>
          <span class="hint2">模型列表按"低价档 → 旗舰档"排序；"获取模型列表"可拉取实时全量模型</span>
        </div>
        <div class="grid2">
          <label class="builtin-hide">超时（秒）
            <input data-field="timeout" type="number" min="5" max="300">
          </label>
        </div>
        <label class="checkbox-line builtin-hide">
          <input type="checkbox" data-field="disableThinking"> 关闭模型思考（推理过程），出答案更快（智谱/通义自动下发参数）
        </label>
      </div>
      <div class="fgroup g-bank">
        <label>请求地址模板（{question} 会替换为题目）
          <input data-field="bankUrl" placeholder="https://example.com/search?question={question}&token=xxx">
        </label>
        <div class="grid2">
          <label>请求方法
            <div class="dd" data-dd="bankMethod"></div>
          </label>
          <label>答案字段路径（JSON 内的取值路径，留空 = 整个响应）
            <input data-field="bankAnswerPath" placeholder="data.answer">
          </label>
        </div>
        <label>题库索引 URL（可选 · 挂载 GitHub Raw JSON 题库，如 CxKitty 的 questions.json，本地精确匹配零成本）
          <input data-field="bankIndexUrl" placeholder="https://raw.githubusercontent.com/用户名/仓库名/main/questions.json">
        </label>
        <label>POST 请求体模板（GET 留空；{question} 会替换为题目原文）
          <textarea data-field="bankBody" rows="3" placeholder='{"question":"{question}","token":"xxx"}'></textarea>
        </label>
        <label class="checkbox-line">
          <input type="checkbox" data-field="fallbackToLlm"> 题库没有答案时，用另一个大模型配置兜底
        </label>
      </div>
      <div class="test-result"></div>
    `;

    // 回填
    card.querySelectorAll('[data-field]').forEach((el) => {
      const f = el.dataset.field;
      if (f === 'disableThinking') el.checked = p.disableThinking !== false;
      else if (el.type === 'checkbox') el.checked = !!p[f];
      else el.value = p[f] != null ? p[f] : '';
    });
    if (settings.activeProfileId === p.id) card.querySelector('[data-act="active"]').checked = true;
    toggleGroups(card, p.type);

    const list = card.querySelector('datalist');
    list.id = 'dl-' + p.id;
    card.querySelector('input[data-field="model"]').setAttribute('list', list.id);
    list.innerHTML = (p.models || []).map((m) => `<option value="${escapeHtml(m)}">`).join('');
    if (p.builtin) {
      card.querySelector('input[data-field="apiKey"]').placeholder = '题库模式无需 Key';
    }

    // 卡片内自绘下拉：快速填充 + 请求方法
    let presetLabel = '快速填充…';
    CX.createDropdown({
      mount: card.querySelector('[data-dd="preset"]'),
      getItems: () => [{ v: '', t: '快速填充…' }].concat(Object.keys(PRESETS).map((k) => ({ v: k, t: PRESETS[k].name }))),
      getVal: () => presetLabel,
      onPick: (v, it) => {
        if (v) { applyPreset(card, p, v); presetLabel = it ? it.t : PRESETS[v].name; }
        else presetLabel = '快速填充…';
      }
    });
    CX.createDropdown({
      mount: card.querySelector('[data-dd="bankMethod"]'),
      getItems: () => [{ v: 'GET', t: 'GET' }, { v: 'POST', t: 'POST' }],
      getVal: () => p.bankMethod || 'GET',
      onPick: (v) => { p.bankMethod = v; scheduleSave(); }
    });

    const readField = (el) => {
      const f = el.dataset.field;
      if (!f) return;
      if (el.type === 'checkbox') p[f] = el.checked;
      else if (el.type === 'number') p[f] = Number(el.value);
      else p[f] = el.value;
    };
    card.addEventListener('input', (e) => { readField(e.target); scheduleSave(); });
    card.addEventListener('change', (e) => {
      const t = e.target;
      readField(t);
      // 快速填充：选服务商后自动带入接口地址/模型/名称（此前未绑定导致不生效）
      if (t.dataset.act === 'preset' && t.value) { applyPreset(card, p, t.value); return; }
      if (t.dataset.field === 'type') toggleGroups(card, p.type);
      if (t.dataset.act === 'active') {
        settings.activeProfileId = p.id;
        renderProfiles(); // 高亮与"启用"立即联动到新启用的卡片
        scheduleSave();
        return;
      }
      scheduleSave();
    });

    card.addEventListener('click', async (e) => {
      const act = e.target.dataset && e.target.dataset.act;
      if (!act || act === 'active') return;
      const out = card.querySelector('.test-result');

      if (act === 'test') {
        out.className = 'test-result';
        out.textContent = '测试中…';
        const res = await chrome.runtime.sendMessage({ type: 'cx-test', profile: p })
          .catch((err) => ({ ok: false, error: String(err) }));
        if (res && res.ok) {
          out.className = 'test-result ok';
          out.textContent = '✓ 连接成功，返回：' + (res.reply || '').slice(0, 160);
        } else {
          out.className = 'test-result err';
          out.textContent = '✗ 失败：' + ((res && res.error) || '未知错误');
        }
      } else if (act === 'models') {
        out.className = 'test-result';
        out.textContent = '获取模型列表中…';
        const res = await chrome.runtime.sendMessage({ type: 'cx-models', profile: p })
          .catch((err) => ({ ok: false, error: String(err) }));
        if (res && res.ok) {
          p.models = res.models;
          list.innerHTML = res.models.map((m) => `<option value="${escapeHtml(m)}">`).join('');
          out.className = 'test-result ok';
          out.textContent = '✓ 获取到 ' + res.models.length + ' 个模型，已填入"模型"输入框的下拉列表';
        } else {
          out.className = 'test-result err';
          out.textContent = '✗ 获取失败：' + ((res && res.error) || '') + '（部分服务不支持 /models，可手动输入模型名）';
        }
      } else if (act === 'del') {
        if (!confirm('确定删除配置「' + (p.name || '未命名') + '」？')) return;
        if (p.id === 'profile-builtin') settings.builtinDismissed = true; // 用户删过就不再自动恢复
        settings.profiles = settings.profiles.filter((x) => x.id !== p.id);
        if (settings.activeProfileId === p.id) {
          settings.activeProfileId = settings.profiles[0] && settings.profiles[0].id;
        }
        renderProfiles();
        scheduleSave();
      }
    });

    return card;
  }

  function renderProfiles() {
    // 题库与 AI 分开渲染（对应设置页两个分区）
    const bankBox = $('#bank-profiles');
    const aiBox = $('#ai-profiles');
    bankBox.replaceChildren();
    aiBox.replaceChildren();
    let banks = 0;
    let ais = 0;
    (settings.profiles || []).forEach((p) => {
      if (p.type === 'bank') { bankBox.appendChild(profileCard(p)); banks++; }
      else { aiBox.appendChild(profileCard(p)); ais++; }
    });
    if (!banks) {
      bankBox.innerHTML = '<p class="hint">还没有题库配置——点击"新增题库配置"，粘贴 GitHub 题库 JSON 链接即可。</p>';
    }
    if (!ais) {
      aiBox.innerHTML = '<p class="hint">还没有 API 配置——点击"新增 API 配置"，或使用上方免费 Key 方案。</p>';
    }
  }

  // ---------- 全局行为下拉（自绘） ----------
  let ddWhen = null;
  let ddPopup = null;
  let ddTask = null;

  function renderGlobal() {
    $('#minDelay').value = settings.features.minDelay;
    $('#ocr').checked = settings.features.ocr !== false;
    $('#submitOnlyWhenAll').checked = !!settings.features.submitOnlyWhenAll;
    $('#promptTemplate').value = settings.promptTemplate;
    if (ddWhen) ddWhen.render();
    if (ddPopup) ddPopup.render();
    if (ddTask) ddTask.render();
  }

  function collectGlobal() {
    settings.features.minDelay = Number($('#minDelay').value) || 0;
    settings.features.ocr = $('#ocr').checked;
    settings.features.submitOnlyWhenAll = $('#submitOnlyWhenAll').checked;
    settings.promptTemplate = $('#promptTemplate').value;
    // whenNoAnswer / videoPopup / unfinishedTask 由各下拉 onPick 实时写入
  }

  async function showStorageUsage() {
    try {
      const bytes = await chrome.storage.local.getBytesInUse(null);
      $('#storage-usage').textContent = '当前存储占用：' + (bytes / 1024).toFixed(1) + ' KB';
    } catch (e) {}
  }

  (async function init() {
    settings = await CX.getSettings();
    applyTheme();
    renderProfiles();
    renderGlobal();
    showStorageUsage();

    $('#theme-toggle').addEventListener('click', () => {
      settings.theme = settings.theme === 'dark' ? 'light' : 'dark';
      applyTheme();
      scheduleSave();
    });

    // 侧边导航：点击平滑滚动 + 滚动时高亮跟随
    document.querySelectorAll('.nav a[data-target]').forEach((a) => {
      a.addEventListener('click', () => {
        const sec = document.getElementById(a.dataset.target);
        if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
    window.addEventListener('scroll', () => {
      const secs = [...document.querySelectorAll('.content section')];
      let cur = secs[0];
      for (const s of secs) {
        if (s.getBoundingClientRect().top < 160) cur = s;
      }
      document.querySelectorAll('.nav a[data-target]').forEach((a) => {
        a.classList.toggle('active', a.dataset.target === (cur && cur.id));
      });
    }, { passive: true });

    // 免费方案一键填入：找到/创建对应配置 → 应用预设 → 设为启用
    function applyFreePlan(presetKey, findFn) {
      let p = settings.profiles.find(findFn);
      if (!p) {
        p = newProfile();
        settings.profiles.push(p);
      }
      const preset = PRESETS[presetKey];
      p.type = 'openai';
      p.name = preset.name;
      p.baseUrl = preset.baseUrl;
      p.model = preset.model;
      if (!Array.isArray(p.models) || !p.models.includes(preset.model)) {
        p.models = [preset.model].concat((p.models || []).filter((m) => m !== preset.model)).slice(0, 6);
      }
      settings.activeProfileId = p.id;
      renderProfiles();
      scheduleSave();
      const cards = document.querySelectorAll('#ai-profiles .card');
      if (cards.length) cards[cards.length - 1].scrollIntoView({ behavior: 'smooth', block: 'center' });
      alert('已创建并启用「' + preset.name + '」配置 ✓\n下一步：把刚复制的 API Key 粘贴到该配置的 Key 输入框（自动保存）。');
    }
    $('#use-glm').addEventListener('click', () => {
      applyFreePlan('zhipu', (p) => p.id === 'profile-glm-flash' || /bigmodel\.cn/i.test(String(p.baseUrl || '')));
    });
    $('#use-siliconflow').addEventListener('click', () => {
      applyFreePlan('siliconflow', (p) => /siliconflow\.cn/i.test(String(p.baseUrl || '')));
    });
    $('#save').addEventListener('click', doSave);
    $('#add-bank').addEventListener('click', () => {
      settings.profiles.push(newProfile('bank'));
      renderProfiles();
      scheduleSave();
      const cards = document.querySelectorAll('#bank-profiles .card');
      if (cards.length) cards[cards.length - 1].scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    $('#add-ai').addEventListener('click', () => {
      settings.profiles.push(newProfile('openai'));
      renderProfiles();
      scheduleSave();
      const cards = document.querySelectorAll('#ai-profiles .card');
      if (cards.length) cards[cards.length - 1].scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    $('#clear-cache').addEventListener('click', async () => {
      await CX.clearAnswers();
      await showStorageUsage();
      $('#cache-tip').textContent = '已清空 ✓';
      setTimeout(() => { $('#cache-tip').textContent = ''; }, 3000);
    });
    $('#view-logs').addEventListener('click', async () => {
      const pre = $('#internal-log');
      if (!pre.hidden) { pre.hidden = true; return; }
      const logs = await CX.getInternalLogs();
      const fmt = (t) => { const d = new Date(t); return d.toLocaleTimeString('zh-CN', { hour12: false }); };
      pre.textContent = logs.length
        ? logs.map((l) => fmt(l.t) + ' ' + l.m).join('\n')
        : '（内部日志为空）';
      pre.hidden = false;
      pre.scrollTop = pre.scrollHeight;
    });
    $('#clear-logs').addEventListener('click', async () => {
      await CX.clearInternalLogs();
      const pre = $('#internal-log');
      pre.hidden = true;
      pre.textContent = '';
    });

    // ---------- 本地题库：导入 / 导出 / 统计 ----------
    async function refreshBankStats() {
      try {
        const n = await CX.bankStats();
        $('#bank-stats').textContent = '本地题库：' + n + ' 题';
      } catch (e) {}
    }
    $('#import-bank-btn').addEventListener('click', () => $('#import-bank').click());
    $('#import-bank').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const text = await file.text();
      const pairs = [];
      let parsed = false;
      try {
        const json = JSON.parse(text);
        parsed = true;
        if (Array.isArray(json)) {
          for (const it of json) {
            if (it && typeof it === 'object') {
              pairs.push([it.question || it.title || it.stem || it['题目'], it.answer || it['答案'] || it.correct || it.da]);
            }
          }
        } else if (json && typeof json === 'object') {
          for (const k of Object.keys(json)) pairs.push([k, json[k]]);
        }
      } catch (err) { /* 非 JSON：按逐行文本解析 */ }
      if (!parsed) {
        for (const line of text.split(/\r?\n/)) {
          const parts = line.split(/[|｜\t]| {2,}/).map((x) => x.trim()).filter(Boolean);
          if (parts.length >= 2) pairs.push([parts[0], parts.slice(1).join(' ')]);
        }
      }
      const added = await CX.mergeBankEntries(pairs);
      await refreshBankStats();
      $('#cache-tip').textContent = '题库导入完成：新增 ' + added + ' 题 ✓';
      e.target.value = '';
    });
    $('#export-bank').addEventListener('click', async () => {
      const data = await CX.exportBank();
      if (!data.length) { $('#cache-tip').textContent = '本地题库为空'; return; }
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = '我的题库-' + new Date().toISOString().slice(0, 10) + '.json';
      a.click();
      URL.revokeObjectURL(a.href);
    });
    refreshBankStats();

    // 行为下拉（自绘）：直接写 settings 并自动保存
    ddWhen = CX.createDropdown({
      mount: $('#dd-when'),
      getItems: () => [{ v: 'leave', t: '留空不填' }, { v: 'first', t: '选第一项兜底' }],
      getVal: () => settings.features.whenNoAnswer || 'leave',
      onPick: (v) => { settings.features.whenNoAnswer = v; scheduleSave(); }
    });
    ddPopup = CX.createDropdown({
      mount: $('#dd-popup'),
      getItems: () => [{ v: 'ai', t: '用 AI 作答' }, { v: 'first', t: '选第一项并确认' }],
      getVal: () => settings.features.videoPopup || 'ai',
      onPick: (v) => { settings.features.videoPopup = v; scheduleSave(); }
    });
    ddTask = CX.createDropdown({
      mount: $('#dd-task'),
      getItems: () => [{ v: 'go', t: '去学习先作答（推荐）' }, { v: 'skip', t: '下一节直接跳过' }],
      getVal: () => settings.features.unfinishedTask || 'go',
      onPick: (v) => { settings.features.unfinishedTask = v; scheduleSave(); }
    });

    // 其余全局字段同样自动保存
    ['minDelay', 'ocr', 'submitOnlyWhenAll', 'promptTemplate'].forEach((id) => {
      $('#' + id).addEventListener('input', scheduleSave);
      $('#' + id).addEventListener('change', scheduleSave);
    });

    renderGlobal(); // 下拉就绪后回填当前值

    // ---------- 跨页面设置同步 ----------
    // 悬浮面板 / 弹窗 / 其他标签改动设置时，本页实时跟随刷新。
    // 三重防打扰：有待保存的本地修改、刚交互过（多半是自己写入的回声）、
    // 正在输入框里打字 —— 任一成立就不重绘，等下一次自动保存自然收敛。
    let lastInteract = Date.now();
    ['input', 'change', 'click', 'keydown'].forEach((evt) => {
      document.addEventListener(evt, () => { lastInteract = Date.now(); }, { capture: true, passive: true });
    });
    CX.onSettingsChanged((fresh) => {
      if (saveTimer) return;
      if (Date.now() - lastOwnSave < 1500) return;
      if (Date.now() - lastInteract < 2000) return;
      const ae = document.activeElement;
      if (ae && /INPUT|TEXTAREA|SELECT/.test(ae.tagName)) return;
      settings = fresh;
      applyTheme();
      renderProfiles();
      renderGlobal();
    });
  })();
})();
