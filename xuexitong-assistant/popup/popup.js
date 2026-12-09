// 学习通刷课助手 X1.0 · 工具栏弹窗：功能总开关 + 快速切换答题接口 + 主题切换
// 作者：婉安安
// 设置写入统一走 CX.updateSettings（读最新 → 增量修改 → 写回），
// 下拉组件统一走 CX.createDropdown（修复旧版点击选项会触发 window.close 关页的 bug）。
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  let settings = null;

  function applyTheme() {
    const dark = settings.theme === 'dark';
    document.body.dataset.theme = dark ? 'dark' : 'light';
    $('btn-theme').textContent = dark ? '☀️' : '🌙';
  }

  async function init() {
    settings = await CX.getSettings();
    applyTheme();

    const f = settings.features;
    $('f-video').checked = !!f.autoVideo;
    $('f-answer').checked = !!f.autoAnswer;
    $('f-submit').checked = !!f.autoSubmit;

    CX.createDropdown({
      mount: $('dd-model'),
      getItems: () => (settings.profiles || []).map((p) => ({
        v: p.id,
        t: (p.name || p.type) + (p.type === 'openai' ? ' · ' + (p.model || '') : ' · 题库')
      })),
      getVal: () => settings.activeProfileId || '',
      onPick: (v) => {
        CX.updateSettings((s) => { s.activeProfileId = v; }).then((next) => {
          if (next) settings = next;
          const p = (settings.profiles || []).find((x) => x.id === v);
          appendTip('已切换答题接口：' + ((p && p.name) || v));
        });
      }
    }).render();

    [['f-video', 'autoVideo'], ['f-answer', 'autoAnswer'], ['f-submit', 'autoSubmit']].forEach(([id, key]) => {
      $(id).addEventListener('change', () => {
        CX.updateSettings((s) => { s.features[key] = $(id).checked; }).then((next) => {
          if (next) settings = next;
        });
      });
    });
    $('btn-theme').addEventListener('click', () => {
      const next = settings.theme === 'dark' ? 'light' : 'dark';
      settings.theme = next;
      CX.updateSettings((s) => { s.theme = next; });
      applyTheme();
    });
    $('open-options').addEventListener('click', () => chrome.runtime.openOptionsPage());
    CX.onSettingsChanged((s) => { settings = s; });

    function appendTip(text) {
      const tip = document.querySelector('.tip');
      if (tip) tip.textContent = text;
      setTimeout(() => {
        if (tip) tip.textContent = '课程页面右上方有悬浮面板：实时日志、倍速调节、本页答题 / 提交、📋 一键复制日志反馈问题。';
      }, 2600);
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
