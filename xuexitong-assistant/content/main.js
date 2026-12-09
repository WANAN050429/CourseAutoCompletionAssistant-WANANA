// 学习通刷课助手 X1.0 · 顶层控制面板与流程编排（作者：婉安安）
// 仅在顶层框架、课程相关页面运行。主题：浅色（默认）/ 暗夜，可切换并持久化。
(function () {
  'use strict';
  if (window !== window.top) return;
  if (window.__cxMain) return;
  // 只在课程相关页面显示面板（清爽：官网首页/登录页等不再注入）
  if (!/studentstudy|mycourse|knowledge|mooc2|\/work\/|\/exam|doHomeWork/i.test(location.href)) return;
  window.__cxMain = true;
  const CX = window.CX;
  if (!CX) return;

  let settings = null;
  let lastVideo = null;
  let nextScheduled = false;
  let goAttempts = 0;
  let lastGoChapter = '';
  let lastDialogHandled = 0;

  // ---------- 界面 ----------

  const CSS_TEXT = `
  .panel{
    --bg:rgba(255,255,255,.78);--fg:#1d1d1f;--muted:#6e6e73;--line:rgba(0,0,0,.07);
    --field:#f5f5f7;--field-line:rgba(0,0,0,.06);--hover:rgba(0,0,0,.045);
    --logbg:#f5f5f7;--logfg:#3a3a3c;--warn:#c93400;--scroll:#c7c7cc;
    --a1:#0071e3;--on:#34c759;--statusbg:rgba(52,199,89,.10);--statusline:rgba(52,199,89,.28);--statusfg:#248a3d;
    --btnbg:#e9e9eb;--track:#d6d6db;
    --t:.22s;--tf:.15s;--ts:.35s;--ease:cubic-bezier(.25,.1,.25,1);--spring:cubic-bezier(.34,1.3,.64,1);
    position:absolute;width:336px;font:13px/1.6 -apple-system,BlinkMacSystemFont,"SF Pro Text","PingFang SC","Helvetica Neue","Microsoft YaHei",sans-serif;color:var(--fg);
    background:var(--bg);backdrop-filter:blur(28px) saturate(1.6);-webkit-backdrop-filter:blur(28px) saturate(1.6);
    border:1px solid var(--line);border-radius:20px;
    box-shadow:0 12px 40px rgba(0,0,0,.14);
    pointer-events:auto;user-select:none;overflow:hidden;
    transition:background var(--ts) var(--ease),border-color var(--ts) var(--ease);
  }
  .panel[data-theme="dark"]{
    --bg:rgba(28,28,30,.86);--fg:#f5f5f7;--muted:#a1a1a6;--line:rgba(255,255,255,.10);
    --field:#2c2c2e;--field-line:rgba(255,255,255,.08);--hover:rgba(255,255,255,.06);
    --logbg:rgba(0,0,0,.30);--logfg:#b8b8bf;--warn:#ff9f0a;--scroll:#48484a;
    --a1:#0a84ff;--on:#30d158;--statusbg:rgba(48,209,88,.12);--statusline:rgba(48,209,88,.30);--statusfg:#30d158;
    --btnbg:#333336;--track:#48484a;
    --t:.22s;--tf:.15s;--ts:.35s;--ease:cubic-bezier(.25,.1,.25,1);--spring:cubic-bezier(.34,1.3,.64,1);
    box-shadow:0 12px 40px rgba(0,0,0,.5);
  }
  @keyframes cxPanelIn{from{opacity:0;transform:translateY(-8px) scale(.97);}to{opacity:1;transform:none;}}
  .panel{animation:cxPanelIn .35s var(--ease);}
  @keyframes cxFadeIn{from{opacity:0;}to{opacity:1;}}
  .log .ln{animation:cxFadeIn .2s var(--ease);}
  @keyframes cxPulse{0%,100%{opacity:1;}50%{opacity:.5;}}
  .log,.status,.head{transition:background var(--ts) var(--ease),border-color var(--ts) var(--ease);}
  @media (prefers-reduced-motion:reduce){
    .panel,.log .ln{animation:none !important;}
    .status::before{animation:none !important;}
    .btn,.icon,.tbtn,.switch .track::after{transition:none !important;}
  }
  .head{display:flex;align-items:center;gap:8px;padding:12px 16px;cursor:move;border-bottom:1px solid var(--line);}
  .logo{width:9px;height:9px;border-radius:50%;flex:none;background:var(--a1);}
  .ht{display:flex;align-items:baseline;gap:6px;}
  .head b{font-size:13.5px;font-weight:600;color:var(--fg);}
  .ver{font-size:10px;color:var(--muted);}
  .flex1{flex:1;}
  button{cursor:pointer;font-family:inherit;}
  .icon{width:26px;height:26px;display:inline-flex;align-items:center;justify-content:center;
    background:transparent;border:none;border-radius:8px;color:var(--muted);font-size:13px;
    transition:all var(--t) var(--ease);}
  .icon:hover{background:var(--hover);color:var(--fg);}
  .body{padding:12px 16px 14px;}
  .row{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;margin-bottom:12px;}
  .switch{position:relative;display:inline-flex;align-items:center;gap:7px;cursor:pointer;font-size:13px;color:var(--fg);}
  .switch input{position:absolute;opacity:0;width:0;height:0;}
  .switch .track{width:36px;height:20px;border-radius:20px;background:var(--track);transition:background .25s var(--ease);position:relative;flex:none;}
  .switch .track{width:36px;height:20px;border-radius:20px;background:var(--track);transition:background .25s var(--ease);position:relative;flex:none;}
  .switch .track::after{content:'';position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;
    background:#fff;box-shadow:0 2px 4px rgba(0,0,0,.2);transition:all .25s var(--spring);}
  .switch input:checked + .track{background:var(--on);}
  .switch input:checked + .track::after{left:18px;}
  .row.two{align-items:flex-end;}
  .field{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px;}
  .field .cap{font-size:11px;color:var(--muted);font-weight:500;}
  .dd{position:relative;}
  .dd-btn{width:100%;display:flex;align-items:center;justify-content:space-between;gap:6px;
    background:var(--field);border:none;border-radius:9px;padding:6px 10px;font-size:13px;color:var(--fg);
    transition:background var(--t) var(--ease);}
  .dd-btn:hover{background:var(--hover);}
  .dd-val{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500;}
  .dd-chev{width:0;height:0;border-left:4px solid transparent;border-right:4px solid transparent;
    border-top:5px solid var(--muted);flex:none;}
  .dd-menu{position:absolute;top:calc(100% + 6px);left:0;right:0;z-index:70;
    background:var(--bg);backdrop-filter:blur(28px) saturate(1.6);-webkit-backdrop-filter:blur(28px) saturate(1.6);
    border:1px solid var(--line);border-radius:12px;box-shadow:0 12px 32px rgba(0,0,0,.18);
    padding:5px;max-height:230px;overflow-y:auto;
    animation:cxMenuIn .18s var(--ease);}
  @keyframes cxMenuIn{from{opacity:0;transform:translateY(-4px) scale(.98);}to{opacity:1;transform:none;}}
  .dd-item{display:flex;align-items:center;justify-content:space-between;gap:8px;
    padding:7px 10px;border-radius:8px;font-size:13px;color:var(--fg);cursor:pointer;
    transition:background .12s var(--ease);}
  .dd-item:hover{background:var(--a1);color:#fff;}
  .dd-item.sel{color:var(--a1);font-weight:600;}
  .dd-item.sel:hover{color:#fff;}
  .dd-item .ck{visibility:hidden;font-weight:700;}
  .dd-item.sel .ck{visibility:visible;}
  .btns{gap:8px;}
  .btn{flex:1;background:var(--btnbg);border:none;color:var(--fg);
    border-radius:100px;padding:8px 6px;font-size:12.5px;font-weight:500;
    transition:all var(--t) var(--ease);}
  .btn:hover{filter:brightness(.96);}
  .btn:active{transform:scale(.97);filter:brightness(.9);}
  .btn.primary{background:var(--a1);color:#fff;font-weight:600;}
  .btn.primary:hover{filter:brightness(1.1);}
  .btn.primary:active{filter:brightness(.9);transform:scale(.97);}
  .status{display:flex;align-items:center;gap:7px;color:var(--statusfg);font-size:12.5px;margin-bottom:10px;
    background:var(--statusbg);border-radius:10px;padding:6px 10px;font-weight:500;}
  .status::before{content:'';width:7px;height:7px;border-radius:50%;background:var(--on);flex:none;
    animation:cxPulse 2s var(--ease) infinite;}
  .log{height:148px;overflow-y:auto;background:var(--logbg);border-radius:12px;
    padding:8px 10px;font-family:ui-monospace,"SF Mono",Menlo,Consolas,monospace;font-size:12px;color:var(--logfg);line-height:1.7;
    white-space:pre-wrap;word-break:break-all;}
  .log .warn{color:var(--warn);}
  .foot{margin-top:10px;color:var(--muted);font-size:11px;text-align:center;}
  .panel.folded .body{display:none;}
  ::-webkit-scrollbar{width:8px;}
  ::-webkit-scrollbar-thumb{background:var(--scroll);border-radius:4px;border:2px solid transparent;background-clip:content-box;}
  ::-webkit-scrollbar-track{background:transparent;}
  .tour-dim{position:absolute;inset:0;background:rgba(0,0,0,.28);backdrop-filter:blur(2px);z-index:50;}
  .panel[data-theme="dark"] .tour-dim{background:rgba(0,0,0,.55);}
  .tour-hl{position:relative !important;z-index:52;border-radius:10px;
    box-shadow:0 0 0 3px rgba(0,113,227,.9),0 0 18px rgba(0,113,227,.5);}
  .tour{position:absolute;z-index:60;width:286px;}
  .tour-card{background:var(--bg);backdrop-filter:blur(28px) saturate(1.6);-webkit-backdrop-filter:blur(28px) saturate(1.6);
    border:1px solid var(--line);border-radius:16px;
    padding:12px 14px;box-shadow:0 12px 32px rgba(0,0,0,.22);}
  .tour-head{display:flex;align-items:center;gap:8px;margin-bottom:5px;}
  .tour-head b{font-size:13.5px;color:var(--fg);}
  .tour-step{margin-left:auto;font-size:11px;color:var(--muted);}
  .tour-desc{font-size:12.5px;color:var(--muted);line-height:1.65;margin-bottom:10px;}
  .tour-foot{display:flex;align-items:center;gap:7px;}
  .tbtn{background:var(--btnbg);border:none;color:var(--fg);
    border-radius:100px;padding:5px 12px;font-size:12.5px;cursor:pointer;font-family:inherit;font-weight:500;
    transition:all var(--t) var(--ease);}
  .tbtn:hover{filter:brightness(.96);}
  .tbtn.primary{background:var(--a1);color:#fff;font-weight:600;}
  .tbtn.primary:hover{filter:brightness(1.1);background:var(--a1);}
  .tbtn.skip{background:transparent;color:var(--muted);}
  .tbtn.skip:hover{color:var(--fg);background:transparent;}
  `;

  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;z-index:2147483647;';
  (document.body || document.documentElement).appendChild(host);
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `
  <div class="panel" id="panel" data-theme="light">
    <div class="head" id="head">
      <span class="logo"></span>
      <span class="ht"><b>刷课助手</b><span class="ver">X1.0</span></span>
      <span class="flex1"></span>
      <button class="icon" id="btn-copy" title="复制运行日志（反馈问题用）">📋</button>
      <button class="icon" id="btn-help" title="新手引导">?</button>
      <button class="icon" id="btn-theme" title="切换 浅色 / 暗夜 模式">🌙</button>
      <button class="icon" id="btn-set" title="答题接口 / 模型设置">⚙</button>
      <button class="icon" id="btn-fold" title="收起 / 展开">−</button>
    </div>
    <div class="body" id="body">
      <div class="row">
        <label class="switch"><input type="checkbox" id="f-video"><span class="track"></span>刷视频</label>
        <label class="switch"><input type="checkbox" id="f-next"><span class="track"></span>下一节</label>
        <label class="switch"><input type="checkbox" id="f-mute"><span class="track"></span>静音</label>
        <label class="switch"><input type="checkbox" id="f-answer"><span class="track"></span>答题</label>
        <label class="switch"><input type="checkbox" id="f-submit"><span class="track"></span>提交</label>
      </div>
      <div class="row two">
        <div class="field">
          <span class="cap">倍速</span>
          <div class="dd" id="dd-rate"></div>
        </div>
        <div class="field">
          <span class="cap">答题接口 / 模型</span>
          <div class="dd" id="dd-model"></div>
        </div>
      </div>
      <div class="row btns">
        <button class="btn primary" id="b-answer">本页答题</button>
        <button class="btn" id="b-submit">本页提交</button>
        <button class="btn" id="b-next">下一节</button>
      </div>
      <div class="status" id="status">等待视频状态…</div>
      <div class="log" id="log"></div>
      <div class="foot">作者 婉安安 · API 与模型在 ⚙ 设置中配置 · 刷课有风险，请合理使用</div>
    </div>
    <div class="tour-dim" id="tour-dim" hidden></div>
    <div class="tour" id="tour" hidden>
      <div class="tour-card" id="tour-card">
        <div class="tour-head"><b id="tour-title"></b><span class="tour-step" id="tour-step"></span></div>
        <div class="tour-desc" id="tour-desc"></div>
        <div class="tour-foot">
          <button class="tbtn skip" id="tour-skip">跳过引导</button>
          <span class="flex1"></span>
          <button class="tbtn" id="tour-prev">上一步</button>
          <button class="tbtn primary" id="tour-next">下一步</button>
        </div>
      </div>
    </div>
  </div>`;
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(CSS_TEXT);
  shadow.adoptedStyleSheets = [sheet];

  const $id = (id) => shadow.getElementById(id);
  const ui = {
    panel: $id('panel'), head: $id('head'), btnFold: $id('btn-fold'), btnSet: $id('btn-set'),
    btnHelp: $id('btn-help'), btnCopy: $id('btn-copy'), btnTheme: $id('btn-theme'),
    fVideo: $id('f-video'), fNext: $id('f-next'), fMute: $id('f-mute'),
    fAnswer: $id('f-answer'), fSubmit: $id('f-submit'),
    ddRate: $id('dd-rate'), ddModel: $id('dd-model'),
    bAnswer: $id('b-answer'), bSubmit: $id('b-submit'), bNext: $id('b-next'),
    status: $id('status'), log: $id('log'),
    tour: $id('tour'), tourDim: $id('tour-dim'), tourCard: $id('tour-card'),
    tourTitle: $id('tour-title'), tourStep: $id('tour-step'), tourDesc: $id('tour-desc'),
    tourSkip: $id('tour-skip'), tourPrev: $id('tour-prev'), tourNext: $id('tour-next')
  };

  function appendLog(text, level) {
    const line = document.createElement('div');
    line.className = 'ln' + (level === 'warn' ? ' warn' : '');
    const t = new Date();
    const ts = [t.getHours(), t.getMinutes(), t.getSeconds()].map((n) => String(n).padStart(2, '0')).join(':');
    const msg = String(text);
    line.textContent = ts + ' ' + (msg.length > 400 ? msg.slice(0, 400) + '…' : msg);
    ui.log.appendChild(line);
    while (ui.log.children.length > 200) ui.log.removeChild(ui.log.firstChild);
    ui.log.scrollTop = ui.log.scrollHeight;
  }

  function fmt(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
  }

  function updateStatus() {
    if (!lastVideo) return;
    const v = lastVideo;
    const st = v.playing ? '播放中' : (v.ended ? '已结束' : '暂停');
    ui.status.textContent = '视频 ' + fmt(v.currentTime) + '/' + fmt(v.duration) + ' · ' + v.rate + 'x · ' + st;
  }

  // ---------- 自绘下拉（X1.0 起统一由 CX.createDropdown 提供，修复点击菜单项闪退关页的 bug） ----------

  const RATE_ITEMS = [
    { v: '1', t: '1x' }, { v: '1.25', t: '1.25x' }, { v: '1.5', t: '1.5x' }, { v: '2', t: '2x' },
    { v: '4', t: '4x' }, { v: '8', t: '8x' }, { v: '16', t: '16x' }
  ];

  let ddRate = null;
  let ddModel = null;

  function modelItems() {
    return (settings.profiles || []).map((p) => ({
      v: p.id,
      t: (p.name || p.type) + (p.type === 'openai' ? ' · ' + (p.model || '') : ' · 题库')
    }));
  }

  // ---------- 设置同步 ----------

  function syncControls() {
    const f = settings.features;
    ui.fVideo.checked = !!f.autoVideo;
    ui.fNext.checked = !!f.autoNext;
    ui.fMute.checked = !!f.mute;
    ui.fAnswer.checked = !!f.autoAnswer;
    ui.fSubmit.checked = !!f.autoSubmit;
    // 菜单展开中不做重绘（存储回声/其他页面改动会触发 syncControls，
    // 重绘会替换菜单内容导致正在浏览的选项列表闪没）
    if (ddRate && ui.ddRate.querySelector('.dd-menu').hidden) ddRate.render();
    if (ddModel && ui.ddModel.querySelector('.dd-menu').hidden) ddModel.render();
    const dark = settings.theme === 'dark';
    ui.panel.dataset.theme = dark ? 'dark' : 'light';
    ui.btnTheme.textContent = dark ? '☀️' : '🌙';
    ui.panel.classList.toggle('folded', !!settings.panel.folded);
    ui.btnFold.textContent = settings.panel.folded ? '＋' : '−';
  }

  // X1.0：所有设置写入改走"读最新 → 增量修改 → 写回"（CX.updateSettings），
  // 不再用本页快照整包覆盖存储（旧版会覆盖掉设置页刚保存的 API Key 等改动）。
  // 写回成功后用最新值刷新本页 settings 引用，保证 UI 与存储一致。
  async function persist(mutate) {
    const next = await CX.updateSettings(mutate);
    if (next) settings = next;
    return next;
  }

  function applyPos() {
    const p = settings.panel || {};
    const w = ui.panel.offsetWidth || 336;
    let left = p.left != null ? p.left : Math.max(8, window.innerWidth - w - 16);
    let top = p.top != null ? p.top : 14;
    left = Math.min(Math.max(0, left), Math.max(0, window.innerWidth - w));
    top = Math.min(Math.max(0, top), Math.max(0, window.innerHeight - 60));
    ui.panel.style.left = left + 'px';
    ui.panel.style.top = top + 'px';
  }

  // ---------- 事件 ----------

  function bindEvents() {
    ui.fVideo.addEventListener('change', () => { persist((s) => { s.features.autoVideo = ui.fVideo.checked; }); });
    ui.fNext.addEventListener('change', () => { persist((s) => { s.features.autoNext = ui.fNext.checked; }); });
    ui.fMute.addEventListener('change', () => { persist((s) => { s.features.mute = ui.fMute.checked; }); });
    ui.fAnswer.addEventListener('change', () => { persist((s) => { s.features.autoAnswer = ui.fAnswer.checked; }); });
    ui.fSubmit.addEventListener('change', () => {
      persist((s) => { s.features.autoSubmit = ui.fSubmit.checked; });
      appendLog('自动提交已' + (ui.fSubmit.checked ? '开启' : '关闭'));
    });
    ddRate = CX.createDropdown({
      mount: ui.ddRate,
      getItems: () => RATE_ITEMS,
      getVal: () => String(settings.features.rate || 1),
      onPick: (v) => {
        const rate = Number(v) || 1;
        persist((s) => { s.features.rate = rate; });
        CX.sendCmd('rate', rate);
        appendLog('视频倍速已切换为 ' + rate + 'x');
        if (ddRate) ddRate.render(); // 立即刷新按钮上的倍速文字
      }
    });
    ddRate.render();
    ddModel = CX.createDropdown({
      mount: ui.ddModel,
      getItems: modelItems,
      getVal: () => settings.activeProfileId || '',
      onPick: (v) => {
        persist((s) => { s.activeProfileId = v; });
        const p = (settings.profiles || []).find((x) => x.id === v);
        appendLog('已切换答题接口：' + ((p && p.name) || v) +
          (p && p.type === 'openai' ? '（' + (p.model || '') + '）' : ''));
        if (ddModel) ddModel.render();
      }
    });
    ddModel.render();
    ui.bAnswer.addEventListener('click', () => { CX.sendCmd('answer-now'); appendLog('已发送"本页答题"指令'); });
    ui.bSubmit.addEventListener('click', () => { CX.sendCmd('submit-now'); appendLog('已发送"本页提交"指令'); });
    ui.bNext.addEventListener('click', () => nextChapter());
    ui.btnTheme.addEventListener('click', () => {
      const next = settings.theme === 'dark' ? 'light' : 'dark';
      persist((s) => { s.theme = next; });
      settings.theme = next;
      syncControls();
      appendLog(next === 'dark' ? '已切换到暗夜模式' : '已切换到白天模式');
    });
    ui.btnFold.addEventListener('click', () => {
      const next = !settings.panel.folded;
      settings.panel.folded = next;
      persist((s) => { s.panel.folded = next; });
      syncControls();
    });
    ui.btnSet.addEventListener('click', () => {
      CX.sendMsg({ type: 'cx-open-options' });
    });
    ui.btnCopy.addEventListener('click', async () => {
      const lines = [];
      lines.push('学习通刷课助手 ' + CX.VERSION + ' · 作者 ' + CX.AUTHOR);
      try { lines.push('页面: ' + location.href.slice(0, 140)); } catch (e) {}
      try { lines.push('浏览器: ' + navigator.userAgent.slice(0, 140)); } catch (e) {}
      try { lines.push('时间: ' + new Date().toLocaleString()); } catch (e) {}
      lines.push('--- 运行日志 ---');
      [...ui.log.children].forEach((ln) => lines.push(ln.textContent));
      const text = lines.join('\n');
      let ok = false;
      try {
        await navigator.clipboard.writeText(text);
        ok = true;
      } catch (e) {}
      if (!ok) {
        try {
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          ok = document.execCommand('copy');
          document.body.removeChild(ta);
        } catch (e) {}
      }
      appendLog(ok ? '日志已复制到剪贴板 ✅ 可直接粘贴给开发者' : '复制失败，请手动截图日志区域', ok ? 'info' : 'warn');
    });

    // 拖动
    let drag = null;
    ui.head.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      const r = ui.panel.getBoundingClientRect();
      drag = { dx: e.clientX - r.left, dy: e.clientY - r.top };
      try { ui.head.setPointerCapture(e.pointerId); } catch (err) {}
    });
    ui.head.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const left = Math.min(Math.max(0, e.clientX - drag.dx), window.innerWidth - ui.panel.offsetWidth);
      const top = Math.min(Math.max(0, e.clientY - drag.dy), window.innerHeight - 40);
      ui.panel.style.left = left + 'px';
      ui.panel.style.top = top + 'px';
    });
    ui.head.addEventListener('pointerup', () => {
      if (!drag) return;
      drag = null;
      const left = parseFloat(ui.panel.style.left);
      const top = parseFloat(ui.panel.style.top);
      settings.panel.left = left;
      settings.panel.top = top;
      persist((s) => { s.panel.left = left; s.panel.top = top; });
    });
    window.addEventListener('resize', applyPos);
  }

  // ---------- 新手引导 ----------

  const TOUR_STEPS = [
    {
      el: () => ui.panel,
      title: '欢迎使用刷课助手 👋',
      desc: '它能自动刷视频、自动答题、自动提交，答题 API 完全由你自己配置、随时换模型。花 30 秒认识一下界面。'
    },
    {
      el: () => ui.fVideo.closest('.row'),
      title: '功能开关',
      desc: '刷视频 / 下一节 / 静音 / 答题 / 提交，改动立即生效。注意：答题前必须先在 ⚙ 设置里填好 API Key，否则拿不到答案。'
    },
    {
      el: () => ui.ddRate.closest('.field'),
      title: '倍速与答题接口',
      desc: '左边选视频倍速（建议 ≤2x，更安全也更稳）；右边下拉随时切换答题用的 API / 模型，下一题立即生效。'
    },
    {
      el: () => ui.bAnswer.closest('.row'),
      title: '常用操作',
      desc: '"本页答题"：立即作答当前页题目；"本页提交"：答完后自动提交（会先按设置校验）；"下一节"：手动进入下一节。'
    },
    {
      el: () => ui.status,
      title: '状态与日志',
      desc: '这里实时显示视频进度、每题答案来源和报错信息。遇到问题点右上角 📋 复制日志发我即可。'
    },
    {
      el: () => ui.btnSet,
      title: '最后一步：配置 API ✍',
      desc: '点 ⚙ 打开设置 → 用"快速填充"选服务商 → 粘贴对应的 API Key（修改自动保存）。默认已预置 DeepSeek 和内置题库挂载位。右上角 🌙 可切换暗夜模式。',
      final: true
    }
  ];

  let tourIdx = -1;
  let tourTarget = null;

  function startTour() {
    if (tourIdx >= 0) return;
    if (settings.panel.folded) {
      settings.panel.folded = false;
      persist((s) => { s.panel.folded = false; });
      syncControls();
    }
    tourIdx = 0;
    ui.tourDim.hidden = false;
    renderTour();
    // 一开始播放就记住"已看过"，跳过/刷新都不再自动弹出（? 按钮可重播）
    if (!settings.tourDone) {
      settings.tourDone = true;
      persist((s) => { s.tourDone = true; });
    }
  }

  function renderTour() {
    const step = TOUR_STEPS[tourIdx];
    if (tourTarget) tourTarget.classList.remove('tour-hl');
    tourTarget = step.el();
    tourTarget.classList.add('tour-hl');
    ui.tourTitle.textContent = step.title;
    ui.tourStep.textContent = (tourIdx + 1) + ' / ' + TOUR_STEPS.length;
    ui.tourDesc.textContent = step.desc;
    ui.tourPrev.style.visibility = tourIdx === 0 ? 'hidden' : 'visible';
    ui.tourNext.textContent = step.final ? '完成 🎉' : '下一步';
    ui.tour.hidden = false;
    positionTour(tourTarget);
  }

  function positionTour(target) {
    const pr = ui.panel.getBoundingClientRect();
    const tr = target.getBoundingClientRect();
    const cw = ui.tourCard.offsetWidth || 286;
    const ch = ui.tourCard.offsetHeight || 130;
    let left;
    let top;
    if (target === ui.panel) {
      left = (pr.width - cw) / 2;
      top = Math.max(8, pr.height - ch - 18);
    } else {
      const relX = tr.left - pr.left;
      const relY = tr.top - pr.top;
      top = relY + tr.height + 10;
      if (top + ch > pr.height - 8) top = Math.max(8, relY - ch - 10);
      left = Math.min(Math.max(8, relX + tr.width / 2 - cw / 2), pr.width - cw - 8);
    }
    ui.tour.style.left = Math.round(left) + 'px';
    ui.tour.style.top = Math.round(top) + 'px';
  }

  function endTour(done) {
    if (tourTarget) tourTarget.classList.remove('tour-hl');
    tourTarget = null;
    tourIdx = -1;
    ui.tour.hidden = true;
    ui.tourDim.hidden = true;
    settings.tourDone = true;
    persist((s) => { s.tourDone = true; });
    if (done) appendLog('新手引导完成，祝使用愉快 🎉');
  }

  function bindTourEvents() {
    ui.btnHelp.addEventListener('click', () => {
      if (settings.panel.folded) {
        settings.panel.folded = false;
        persist((s) => { s.panel.folded = false; });
        syncControls();
      }
      setTimeout(startTour, 120);
    });
    ui.tourNext.addEventListener('click', () => {
      if (tourIdx >= TOUR_STEPS.length - 1) endTour(true);
      else { tourIdx++; renderTour(); }
    });
    ui.tourPrev.addEventListener('click', () => { if (tourIdx > 0) { tourIdx--; renderTour(); } });
    ui.tourSkip.addEventListener('click', () => endTour(false));
  }

  // ---------- 流程编排 ----------

  function nextChapter() {
    const sels = ['#prevNextFocusNext', '.prev_next li.next a', '.prev_next .next', '[title="下一节"]'];
    for (const s of sels) {
      let el = null;
      try { el = document.querySelector(s); } catch (e) {}
      if (el && CX.isVisible(el)) {
        el.click();
        appendLog('已点击"下一节"');
        setTimeout(handleUnfinishedDialog, 1800);
        return true;
      }
    }
    const byText = CX.findByText(['下一节', '下一个', '下一章']);
    if (byText.length) {
      byText[0].click();
      appendLog('已点击"下一节"');
      setTimeout(handleUnfinishedDialog, 1800);
      return true;
    }
    appendLog('未找到"下一节"按钮', 'warn');
    return false;
  }

  function scheduleNext(delayMs, reason) {
    if (!settings || !settings.features.autoNext || nextScheduled) return;
    nextScheduled = true;
    appendLog(reason);
    setTimeout(() => {
      nextScheduled = false;
      nextChapter();
    }, delayMs);
  }

  // ---------- "任务点未完成"弹窗 ----------

  function chapterKey() {
    const m = location.href.match(/chapterId=(\d+)/i);
    return m ? m[1] : location.href.slice(-40);
  }

  function handleUnfinishedDialog() {
    if (!settings || !settings.features.autoNext) return false;
    if (Date.now() - lastDialogHandled < 2000) return false; // 防重复处理
    const goBtns = CX.findByText(['去学习', '去完成']);
    const skipBtns = CX.findByText(['下一节']);
    if (!goBtns.length || !skipBtns.length) return false;

    let btn;
    let isGo;
    if (settings.features.unfinishedTask === 'skip') {
      btn = skipBtns[0];
      isGo = false;
    } else {
      const key = chapterKey();
      if (lastGoChapter === key && goAttempts >= 2) {
        btn = skipBtns[0];
        isGo = false;
      } else {
        if (lastGoChapter !== key) { lastGoChapter = key; goAttempts = 0; }
        goAttempts++;
        btn = goBtns[0];
        isGo = true;
      }
    }
    appendLog(isGo
      ? '检测到"任务点未完成"弹窗，已点击「去学习」前往作答'
      : '检测到"任务点未完成"弹窗，已点击「下一节」跳过');
    btn.click();
    lastDialogHandled = Date.now();
    return true;
  }

  // ---------- 消息与看门狗 ----------

  chrome.runtime.onMessage.addListener((msg) => {
    if (!msg || !msg.type) return;
    if (msg.type === 'cx-log') {
      appendLog(msg.text, msg.level);
    } else if (msg.type === 'cx-video-state') {
      lastVideo = Object.assign({}, msg.state, { t: Date.now() });
      if (msg.state.ended) {
        scheduleNext(3000 + Math.random() * 3000, '视频结束，稍后自动进入下一节…');
      }
      updateStatus();
    } else if (msg.type === 'cx-work-done') {
      if (!msg.total) return; // 没有实际题目的框架完成事件，不推进流程、不刷日志
      appendLog('本页答题流程结束（作答 ' + msg.answered + '/' + msg.total + ' 题）');
      if (msg.answered > 0) goAttempts = 0; // 答题有产出才重置"去学习"次数，防死循环
      scheduleNext(4500 + Math.random() * 4000, '稍后自动进入下一节…');
    } else if (msg.type === 'cx-submitted') {
      // 提交确认完成（无论谁点的）：据此推进到下一节
      scheduleNext(4000 + Math.random() * 3000, '提交完成，稍后自动进入下一节…');
    }
  });

  setInterval(() => {
    if (!settings) return;
    const f = settings.features;
    if (f.autoVideo && lastVideo && !lastVideo.ended && Date.now() - lastVideo.t > 30000) {
      CX.sendCmd('play');
      lastVideo.t = Date.now();
      CX.logi('看门狗：视频疑似暂停，已尝试继续播放');
    }
  }, 15000);

  setInterval(handleUnfinishedDialog, 2500);

  // ---------- 启动 ----------

  (async function init() {
    CX.installErrorCapture();
    settings = await CX.getSettings();
    if (!settings.panel) settings.panel = { left: null, top: null, folded: false };
    syncControls();
    applyPos();
    bindEvents();
    bindTourEvents();
    // 其他页面（设置页/弹窗/其他标签）改动设置时，本面板实时跟随，
    // 避免本页持有旧快照后续又覆盖回去
    CX.onSettingsChanged((s) => {
      settings = s;
      if (!settings.panel) settings.panel = { left: null, top: null, folded: false };
      syncControls();
      applyPos();
    });
    appendLog('刷课助手 ' + CX.VERSION + ' 已加载 · 作者 ' + CX.AUTHOR + '（仅课程页面显示面板）');
    CX.logi('视频将自动静音播放；答题接口与模型可在 ⚙ 设置中配置');
  })();
})();
