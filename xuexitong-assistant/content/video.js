// 学习通刷课助手 · 视频帧控制
// 运行在所有框架中，仅当本框架是视频播放页（ananas/modules/video 或含 videojs 播放器）时接管：
//   静音 / 倍速 / 自动播放 / 暂停自动恢复 / 播完上报（由顶层点击"下一节"）/ 视频弹题自动处理
(function () {
  'use strict';
  if (window.__cxVideoBot) return;
  window.__cxVideoBot = true;
  const CX = window.CX;
  if (!CX) return;

  let settings = null;
  let vjs = null;   // videojs 播放器（若存在）
  let el = null;    // <video> 元素
  let endedSent = false;
  let popupCount = 0;
  let answeringPopup = false;

  function looksLikeVideoFrame() {
    if (/ananas\/modules\/video/i.test(location.href)) return true;
    if (document.querySelector('#video_area, video.vjs-tech, video.video-js')) return true;
    return false;
  }

  function detect() {
    try {
      const vids = document.querySelectorAll('video');
      if (!vids.length) return false;
      if (window.videojs && typeof window.videojs.getPlayer === 'function') {
        for (const v of vids) {
          if (v.id) {
            const p = window.videojs.getPlayer(v.id);
            if (p) { vjs = p; el = v; return true; }
          }
        }
      }
      el = vids[0];
      return true;
    } catch (e) {
      return false;
    }
  }

  // ---------- 设置应用 ----------

  let lastRateSetAt = 0;

  function applySettings() {
    if (!settings || !el) return;
    const f = settings.features;
    try {
      const wantMute = !!f.mute;
      if (el.muted !== wantMute) el.muted = wantMute;
      if (vjs && typeof vjs.muted === 'function') vjs.muted(wantMute);
    } catch (e) {}
    if (f.autoVideo) {
      const r = Math.min(Number(f.rate) || 1, 16);
      try {
        // 绝不监听 ratechange 立即回写：会与超星播放器自身的限速逻辑互相触发事件，
        // 形成死循环导致页面卡死。这里只做低频纠偏（tick 每 4 秒调一次，1 秒内不重复设置）。
        if (el.playbackRate !== r && Date.now() - lastRateSetAt > 1000) {
          lastRateSetAt = Date.now();
          el.playbackRate = r;
          if (vjs && typeof vjs.playbackRate === 'function') vjs.playbackRate(r);
        }
      } catch (e) {}
    }
  }

  // ---------- 状态上报 ----------

  let lastReport = 0;
  function reportState(force) {
    if (!el) return;
    const now = Date.now();
    if (!force && now - lastReport < 4000) return;
    lastReport = now;
    const isEnded = el.ended || (el.duration > 0 && el.currentTime >= el.duration - 0.4);
    CX.sendMsg({
      type: 'cx-video-state',
      state: {
        playing: !el.paused && !isEnded,
        ended: isEnded,
        rate: el.playbackRate,
        muted: el.muted,
        currentTime: el.currentTime,
        duration: el.duration
      }
    });
    if (isEnded && !endedSent) {
      endedSent = true;
      CX.log('视频播放完成');
    }
  }

  // ---------- 保活 ----------

  function tick() {
    if (!settings || !el) return;
    const f = settings.features;
    if (!f.autoVideo) return;
    applySettings();
    if (el.paused && !el.ended) {
      try {
        const p = el.play();
        if (p && typeof p.catch === 'function') {
          p.catch((e) => {
            logPlayFail(CX.formatErr(e).slice(0, 80));
            const b = document.querySelector('.vjs-big-play-button');
            if (b) b.click();
          });
        }
      } catch (e) {
        logPlayFail(CX.formatErr(e).slice(0, 80));
        const b = document.querySelector('.vjs-big-play-button');
        if (b) b.click();
      }
    }
  }

  // ---------- 视频弹题 ----------

  function findPopup() {
    if (!el || !el.paused) return null;
    const sels = ['#popup_box', '.popups-box', '.popups', '.popup-box', '.video-popups', '.topic-item', '.layui-layer'];
    for (const s of sels) {
      for (const d of document.querySelectorAll(s)) {
        if (!CX.isVisible(d)) continue;
        if (d.querySelector('input[type=radio], input[type=checkbox]')) return d;
        if (CX.findByText(['知道了', '继续学习', '继续播放'], { root: d }).length) return d;
      }
    }
    return null;
  }

  async function checkPopup() {
    if (answeringPopup || !settings || !el || el.ended) return;
    const box = findPopup();
    if (!box) return;
    answeringPopup = true;
    try {
      popupCount++;
      if (popupCount > 40) return;
      CX.log('检测到视频弹题 #' + popupCount + '，开始处理');
      const radios = [...box.querySelectorAll('input[type=radio], input[type=checkbox]')]
        .filter((i) => CX.isVisible(i) || CX.isVisible(i.closest('li,label,div')));
      const stem = (box.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 300);

      if (radios.length && settings.features.videoPopup === 'ai' && settings.features.autoAnswer) {
        const opts = radios.map((inp, i) => {
          const holder = inp.closest('li,label,div') || inp.parentElement;
          let text = holder ? (holder.innerText || '').replace(/\s+/g, ' ').trim() : '';
          text = text.replace(/^[A-Za-z][\.、．]\s*/, '');
          return { label: String.fromCharCode(65 + i), text, input: inp };
        }).filter((o) => o.text);
        const q = {
          type: radios.some((i) => i.type === 'checkbox') ? 'multiple' : 'single',
          stem,
          options: opts.map((o) => ({ label: o.label, text: o.text }))
        };
        const resp = await CX.ask(q);
        if (resp && resp.ok) {
          const res = CX.parseAnswer(resp.answer, q);
          const chosen = opts.filter((o) => res.labels.includes(o.label));
          if (chosen.length) {
            chosen.forEach((o) => clickChoice(o.input));
            CX.log('弹题已作答：' + chosen.map((o) => o.label).join(''));
          }
        } else {
          CX.log('弹题获取答案失败：' + ((resp && resp.error) || '空回复'), 'warn');
        }
      }

      // 仍未选择时兜底选第一项，保证视频能继续
      if (radios.length && !radios.some((i) => i.checked)) clickChoice(radios[0]);
      await CX.sleep(600);
      const btns = CX.findByText(['提交', '确定', '确认', '知道了', '提交答案', '继续学习'], { root: box });
      if (btns.length) {
        btns[0].click();
        CX.log('已确认弹题');
      }
      await CX.sleep(800);
      if (el.paused && !el.ended) {
        try { el.play().catch(() => {}); } catch (e) {}
      }
    } finally {
      answeringPopup = false;
    }
  }

  function observePopups() {
    try {
      // 节流：课程页 DOM 变动频繁，每次变动都排检测会拖慢页面
      let pending = null;
      const mo = new MutationObserver(() => {
        if (pending) return;
        pending = setTimeout(() => { pending = null; checkPopup(); }, 600);
      });
      mo.observe(document.documentElement, { childList: true, subtree: true });
    } catch (e) {}
    // 弹题出现时视频必然被暂停；播放中的弹窗由上面的 DOM 变动回调兜底，
    // 定时扫描在播放中直接跳过，省下大量无效 DOM 查询
    setInterval(() => {
      if (el && !el.paused) return;
      checkPopup();
    }, 3000);
  }

  // ---------- 初始化 ----------

  let lastPlayErrLog = 0;
  function logPlayFail(reason) {
    if (Date.now() - lastPlayErrLog < 30000) return;
    lastPlayErrLog = Date.now();
    CX.logi('视频自动播放失败（' + reason + '），已尝试点击播放按钮');
  }

  // 弹题选项点击：真实事件 + 强制置位
  function clickChoice(inp) {
    CX.fireFullClick(inp);
    try {
      if (inp.type === 'radio' || inp.type === 'checkbox') {
        if (!inp.checked) inp.checked = true;
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        inp.dispatchEvent(new Event('change', { bubbles: true }));
      }
    } catch (e) {}
  }

  function setup() {
    CX.installErrorCapture();
    el.addEventListener('play', () => reportState(true));
    el.addEventListener('pause', () => { reportState(true); setTimeout(checkPopup, 700); });
    el.addEventListener('ended', () => reportState(true));
    el.addEventListener('timeupdate', () => reportState(false));

    CX.getSettings().then((s) => { settings = s; applySettings(); reportState(true); });
    CX.onSettingsChanged((s) => { settings = s; applySettings(); });
    setInterval(tick, 4000);
    observePopups();

    chrome.runtime.onMessage.addListener((msg) => {
      if (msg && msg.type === 'cx-cmd' && el) {
        if (msg.cmd === 'play') { try { el.play().catch(() => {}); } catch (e) {} }
        else if (msg.cmd === 'pause') { try { el.pause(); } catch (e) {} }
        else if (msg.cmd === 'mute') { el.muted = !!msg.value; }
        else if (msg.cmd === 'rate') {
          try {
            lastRateSetAt = Date.now();
            el.playbackRate = Number(msg.value) || 1;
          } catch (e) {}
        }
      }
    });

    CX.logi('已接管视频播放器');
  }

  let tries = 0;
  const timer = setInterval(() => {
    tries++;
    if (detect()) {
      clearInterval(timer);
      setup();
    } else if ((tries > 20 && !looksLikeVideoFrame()) || tries > 60) {
      clearInterval(timer);
    }
  }, 1000);
})();
