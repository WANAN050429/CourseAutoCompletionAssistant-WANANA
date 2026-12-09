// 学习通刷课助手 X1.0 · 答题页（作业 / 章节测验 / 考试）自动作答（作者：婉安安）
// 三级解析器（按优先级）：
//   A. 新版作业/章节测验：#ZyBottom .singleQuesId，选项 .before-after(-checkbox)（纯 div，点击元素本身）
//   B. 考试页：.questionLi（题型 input[id^=answertype]，选项 .answerBg）
//   C. 经典页：.TiMu + input(radio/checkbox)
//   填空/简答：.blankItemDiv（.InpDIV / textarea / UEditor iframe），多空答案按空分配
(function () {
  'use strict';
  if (window.__cxWorkBot) return;
  window.__cxWorkBot = true;
  const CX = window.CX;
  if (!CX) return;

  let settings = null;
  let running = false;
  let lastApiError = '';
  let apiFailHintShown = false;
  let clickWarned = false;
  let dumpDone = false;
  let lastAuto = null;
  let parserUsed = '无';

  const TYPE_NAME = { single: '单选题', multiple: '多选题', judge: '判断题', fill: '填空/简答' };
  const JUDGE_POS = ['对', '正确', '√', '是', 'T', 'TRUE'];
  const JUDGE_NEG = ['错', '错误', '×', 'X', '否', 'F', 'FALSE'];
  const TEXT_SEL = 'li, div, p, a, span, label';
  const NUM_TYPE = { 0: 'single', 1: 'multiple', 2: 'fill', 3: 'judge', 4: 'fill', 9: 'fill', 10: 'fill', 14: 'fill' };

  function isWorkDoc() {
    if (document.querySelector('#ZyBottom, .singleQuesId, .TiMu, .questionLi')) return true;
    return /(mooc2\/work\/dowork|api\/work|doHomeWorkNew|dohome|work\/selectWork|exam\/ans|reVersionTestStartNew|\/work\/)/i.test(location.href);
  }

  // ---------- 超星字体解密（.font-cxsecret） ----------
  // 占用优化：解密库（Typr+md5+2万条映射表，约 700KB）不再每框架常驻，
  // 仅当本框架检测到加密文字时才向主世界注入 lib/cx-decrypt.js，由其自动还原。
  let decryptInjected = false;
  async function decryptCxSecret() {
    try {
      if (!document.querySelector('.font-cxsecret')) return false;
      if (!decryptInjected) {
        decryptInjected = true;
        CX.logi('检测到字体加密，注入解密模块…');
        const s = document.createElement('script');
        s.src = chrome.runtime.getURL('lib/cx-decrypt.js');
        (document.head || document.documentElement).appendChild(s);
      }
      // 等待主世界解密器还原完成（注入脚本自带 12 次重试，这里再兜底轮询 8 秒）
      for (let i = 0; i < 16; i++) {
        await CX.sleep(500);
        if (!document.querySelector('.font-cxsecret')) {
          CX.logi('字体解密：加密文字已还原');
          return true;
        }
      }
      return false;
    } catch (e) {
      CX.logErr('字体解密异常：', e);
      return false;
    }
  }

  // ---------- OCR（图片题目识别，X1.0 起完整内置） ----------
  // 识别在后台离屏页（lib/ocr/offscreen.html）用扩展内置的 Tesseract.js 完成：
  // 语言包 / WASM 核心全部本地文件，离线可用，也不受页面 CSP 影响。

  async function ocrImage(imgEl) {
    let dataUrl = '';
    try {
      const cv = document.createElement('canvas');
      cv.width = imgEl.naturalWidth || imgEl.width || 300;
      cv.height = imgEl.naturalHeight || imgEl.height || 100;
      cv.getContext('2d').drawImage(imgEl, 0, 0, cv.width, cv.height);
      dataUrl = cv.toDataURL('image/png');
    } catch (e) {
      return ''; // 跨域图片无法导出画布
    }
    const resp = await CX.sendMessageWait({ type: 'cx-ocr', image: dataUrl }, 95000);
    if (resp && resp.ok) return String(resp.text || '');
    if (resp && resp.error) CX.logi('OCR 识别失败：' + resp.error);
    return '';
  }

  // 题干过短且带图片时，OCR 图片文字补充进题干
  async function ocrQuestionImages(q) {
    if (!settings || !settings.features.ocr) return;
    const imgs = [...q.el.querySelectorAll('img')].filter((im) => (im.naturalWidth || im.width || 0) >= 80);
    if (!imgs.length) return;
    for (const im of imgs.slice(0, 4)) {
      if ((q.stem || '').length >= 8) break;
      try {
        if (!CX.isVisible(im)) continue;
        const t = (await ocrImage(im)).replace(/\s+/g, ' ').trim();
        if (t) {
          q.stem = (q.stem ? q.stem + ' ' : '') + '[图片] ' + t;
          CX.logi('OCR 识别图片文字：' + t.slice(0, 80));
        }
      } catch (e) {}
    }
  }

  // ---------- 成绩/答题小结页：抓取正确答案写入缓存（错题自动学习） ----------

  function isReviewDoc() {
    if (document.querySelector('.correctAnswerBx, .newAnswerBx')) return true;
    return /(work\/view|paperMark|reVersionPaperMarkContentNew|selectWorkQuestionYiPiYue|review)/i.test(location.pathname);
  }

  function parseReviewQuestions() {
    const blocks = document.querySelectorAll('.singleQuesId, .TiMu');
    const list = [];
    blocks.forEach((el) => {
      const stemEl = el.querySelector('.Zy_TItle') || el;
      const stem = cleanStem(stemEl.innerText || '');
      if (!stem || stem.length < 5) return;
      // 答错时页面会显示正确答案框
      const c1 = el.querySelector('.newAnswerBx .correctAnswer');
      const c2 = el.querySelector('.correctAnswerBx');
      let correct = ((c1 && c1.innerText) || (c2 && c2.innerText) || '').trim();
      correct = correct.replace(/^正确答案[:：]?\s*/, '').replace(/\s+/g, ' ').trim();
      // 对错标记：答对（marking_dui）时"我的答案"就是正确答案
      const right = !!el.querySelector('.marking_dui');
      const wrong = !!el.querySelector('.marking_cuo');
      const myEl = el.querySelector('.answerCon');
      const myAns = myEl ? (myEl.innerText || '').trim() : '';
      if (right && myAns && !correct) correct = myAns;
      if (!correct && !wrong) return; // 既没有答案框也无法判定对错
      list.push({ stem, correct: correct.slice(0, 30), wrong: wrong && !correct });
    });
    return list;
  }

  async function harvestCorrectAnswers() {
    await decryptCxSecret();
    const qs = parseReviewQuestions();
    if (!qs.length) {
      // 页面上没有任何成绩元素时静默返回（如知识卡片中间层 URL 碰巧匹配）
      const markers = document.querySelectorAll('.newAnswerBx, .correctAnswerBx, .marking_dui, .marking_cuo').length;
      if (!markers) return;
      CX.logi('[诊断]成绩页未解析到正确答案 | singleQuesId:' + document.querySelectorAll('.singleQuesId').length +
        ' newAnswerBx:' + document.querySelectorAll('.newAnswerBx').length +
        ' correctAnswerBx:' + document.querySelectorAll('.correctAnswerBx').length +
        ' marking_dui:' + document.querySelectorAll('.marking_dui').length +
        ' url:' + location.pathname.slice(0, 90));
      return;
    }
    let saved = 0;
    let cleaned = 0;
    for (const q of qs) {
      if (q.wrong) {
        // 答错且页面没给正确答案：清掉可能被污染的缓存，下次重新请求
        await CX.removeAnswer(q.stem);
        cleaned++;
        continue;
      }
      if (q.correct) {
        await CX.putAnswer(q.stem, q.correct);
        saved++;
      }
    }
    let msg = '成绩页解析成功：已入库 ' + saved + ' 题正确答案';
    if (cleaned) msg += '，清除 ' + cleaned + ' 题答错题的旧缓存（下次自动重新请求）';
    CX.log(msg + ' ✅ 重做本章同题自动全对');
    // 成绩页出现 = 本章已提交；开启自动提交时据此推进到下一节
    if (settings && settings.features.autoSubmit) {
      CX.sendMsg({ type: 'cx-submitted' });
    }
  }

  function getCourseName() {
    try {
      const d = window.top.document;
      const el = d.querySelector('.coursename, .courseName, #courseName, .course_name, .nav_title');
      const t = el ? (el.innerText || '').trim() : '';
      return t.slice(0, 40);
    } catch (e) { return ''; }
  }

  // ---------- 解析工具 ----------

  function cleanStem(s) {
    return String(s || '')
      .replace(/\s*[（(][^（）()]*?分[)）]\s*/g, ' ')
      .replace(/^【[^】]*】\s*/, '')
      .replace(/^\s*\d+[\.、,，]?\s*/, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function cxTypeNum(el) {
    const inp = el.querySelector('input[id^="answertype"]');
    const v = inp ? parseInt(inp.value, 10) : NaN;
    return Number.isNaN(v) ? null : v;
  }

  function numToType(n) {
    return (n != null && NUM_TYPE[n]) || null;
  }

  function typeFromText(t) {
    if (/多选/.test(t)) return 'multiple';
    if (/判断/.test(t)) return 'judge';
    if (/单选/.test(t)) return 'single';
    if (/填空|简答|分录|资料|完形|论述|名词解释|计算|其他/.test(t)) return 'fill';
    return null;
  }

  function typeByDom(el) {
    if (el.querySelector('textarea')) return 'fill';
    if (el.querySelector('input[type=checkbox]')) return 'multiple';
    if (el.querySelector('input[type=radio]')) return 'single';
    if (el.querySelector('.before-after-checkbox')) return 'multiple';
    if (el.querySelector('.before-after')) return 'single';
    return null;
  }

  function labelOf(text, i) {
    const m = String(text || '').match(/^([A-Za-z])\s*[\.、．]?\s*(.*)$/);
    if (m && m[1] && m[2]) return { label: m[1].toUpperCase(), text: m[2].trim() };
    return { label: String.fromCharCode(65 + i), text: String(text || '').trim() };
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function snippet(el) {
    try {
      return String((el && (el.outerHTML || '')) || '').replace(/\s+/g, ' ').slice(0, 180);
    } catch (e) { return ''; }
  }

  // ---------- 解析器 A：新版（.singleQuesId） ----------

  function parseCxQuestions() {
    const root = document.getElementById('ZyBottom');
    if (!root) return [];
    const list = [];
    root.querySelectorAll('.singleQuesId').forEach((el, idx) => {
      try {
        const headEl = el.querySelector('.Zy_TItle') || el;
        const type = numToType(cxTypeNum(el)) ||
          typeFromText(headEl.innerText || '') || typeByDom(el);
        if (!type) return;
        const q = {
          idx, el, type,
          stem: cleanStem(headEl.innerText || ''),
          options: [], textareas: [], blanksEls: [],
          blanks: 1, mode: 'cx'
        };
        if (type !== 'fill') {
          const cls = type === 'multiple' ? '.before-after-checkbox' : '.before-after';
          q.options = [...el.querySelectorAll(cls)].map((o, i) => {
            const l = labelOf((o.innerText || '').replace(/\s+/g, ' ').trim(), i);
            return { label: l.label, text: l.text, input: null, li: o, noParent: true };
          }).filter((o) => o.text);
        } else {
          q.blanksEls = [...el.querySelectorAll('.blankItemDiv')];
          if (!q.blanksEls.length) {
            const tk = el.querySelector('.Zy_ulTk li');
            if (tk) q.blanksEls = [tk];
          }
          if (!q.blanksEls.length) q.textareas = [...el.querySelectorAll('textarea')];
          q.blanks = Math.max(1, q.blanksEls.length);
        }
        if (q.stem || q.options.length || q.blanksEls.length || q.textareas.length) list.push(q);
      } catch (e) { /* 单题失败不影响其余 */ }
    });
    return list;
  }

  // ---------- 解析器 B：考试（.questionLi） ----------

  function parseExamQuestions() {
    const els = document.querySelectorAll('.questionLi');
    if (!els.length) return [];
    const list = [];
    els.forEach((el, idx) => {
      try {
        const h3 = el.querySelector('h3');
        const type = numToType(cxTypeNum(el)) ||
          typeFromText(h3 ? h3.innerText : '') || typeByDom(el);
        if (!type) return;
        const q = {
          idx, el, type,
          stem: cleanStem(h3 ? h3.innerText : el.innerText),
          options: [], textareas: [], blanksEls: [],
          blanks: 1, mode: 'exam'
        };
        if (type !== 'fill') {
          q.options = [...el.querySelectorAll('.answerBg')].map((o, i) => {
            const l = labelOf((o.innerText || '').replace(/\s+/g, ' ').trim(), i);
            return { label: l.label, text: l.text, input: null, li: o, noParent: true };
          }).filter((o) => o.text);
        } else {
          q.blanksEls = [...el.querySelectorAll('.stem_answer .sub_que_div_parent')];
          q.textareas = [...el.querySelectorAll('.stem_answer textarea')];
          q.blanks = Math.max(1, q.blanksEls.length || q.textareas.length);
        }
        if (q.stem || q.options.length) list.push(q);
      } catch (e) {}
    });
    return list;
  }

  // ---------- 解析器 C：经典（.TiMu） ----------

  function inputBasedOptions(el) {
    let lis = [...el.querySelectorAll('.Zy_ulTop li, ul li')]
      .filter((li) => li.querySelector('input[type=radio], input[type=checkbox]'));
    if (!lis.length) {
      const inputs = [...el.querySelectorAll('input[type=radio], input[type=checkbox]')];
      lis = inputs.map((i) =>
        i.closest('li, label, .answerBg, .nodeItem, .option, .clearfix') || i.parentElement
      ).filter(Boolean);
    }
    const opts = [];
    const seen = new Set();
    lis.forEach((li) => {
      const input = li.querySelector ? li.querySelector('input[type=radio], input[type=checkbox]') : null;
      if (!input || seen.has(input)) return;
      seen.add(input);
      const l = labelOf((li.innerText || '').replace(/\s+/g, ' ').trim(), opts.length);
      opts.push({ label: l.label, text: l.text, input, li });
    });
    return opts;
  }

  function judgeTextOptions(el) {
    const cands = [];
    el.querySelectorAll(TEXT_SEL).forEach((elm) => {
      const t = (elm.innerText || '').trim();
      if (t.length > 4 || !t) return;
      if (elm.querySelector(TEXT_SEL)) return;
      if (!CX.isVisible(elm)) return;
      const up = t.toUpperCase();
      if (JUDGE_POS.includes(t) || JUDGE_POS.includes(up)) cands.push({ pos: true, text: t, el: elm });
      else if (JUDGE_NEG.includes(t) || JUDGE_NEG.includes(up)) cands.push({ pos: false, text: t, el: elm });
    });
    const pos = cands.find((c) => c.pos);
    const neg = cands.find((c) => !c.pos);
    const opts = [];
    if (pos) opts.push({ label: 'A', text: pos.text, input: null, li: pos.el, noParent: true });
    if (neg) opts.push({ label: 'B', text: neg.text, input: null, li: neg.el, noParent: true });
    return opts;
  }

  function parseClassicQuestions() {
    const list = [];
    document.querySelectorAll('.TiMu').forEach((el, idx) => {
      try {
        const headerEl = el.querySelector('.Zy_TItle') || el;
        const type = typeFromText(el.innerText || '') || typeByDom(el);
        if (!type) return;
        const q = {
          idx, el, type,
          stem: cleanStem(headerEl === el ? el.innerText : headerEl.innerText),
          options: [], textareas: [], blanksEls: [],
          blanks: 1, mode: 'classic'
        };
        if (type !== 'fill') {
          q.options = inputBasedOptions(el);
          if (!q.options.length && type === 'judge') q.options = judgeTextOptions(el);
        } else {
          q.textareas = [...el.querySelectorAll('textarea')];
          q.blanks = Math.max(1, q.textareas.length);
        }
        if (q.stem || q.options.length || q.textareas.length) list.push(q);
      } catch (e) {}
    });
    return list;
  }

  function parseQuestions() {
    let list = parseCxQuestions();
    if (list.length) { parserUsed = 'singleQuesId(新版)'; return list; }
    list = parseExamQuestions();
    if (list.length) { parserUsed = 'questionLi(考试)'; return list; }
    list = parseClassicQuestions();
    parserUsed = list.length ? 'TiMu(经典)' : '无';
    return list;
  }

  function isAnswered(q) {
    if (q.type !== 'fill') {
      return q.options.some((o) => (o.input ? o.input.checked : CX.looksSelected(o.li)));
    }
    if (q.blanksEls && q.blanksEls.length) {
      return q.blanksEls.some((div) => {
        const ta = div.querySelector('textarea');
        if (ta && (ta.value || '').trim()) return true;
        const inp = div.querySelector('.InpDIV');
        if (inp && (inp.innerText || '').trim()) return true;
        try {
          const ue = div.querySelector('iframe');
          if (ue && ue.contentDocument && (ue.contentDocument.body.innerText || '').trim()) return true;
        } catch (e) {}
        return false;
      });
    }
    return q.textareas.some((t) => (t.value || '').trim());
  }

  // ---------- 请求答案 ----------

  async function askQuestion(q) {
    const payload = {
      idx: q.idx,
      type: q.type,
      stem: q.stem,
      course: getCourseName(),
      options: q.options.map((o) => ({ label: o.label, text: o.text })),
      blanks: q.type === 'fill' ? q.blanks : 0
    };
    const prof = CX.getActiveProfile(settings) || {};
    const isBuiltin = !!prof.builtin;
    const maxAttempts = isBuiltin ? 4 : 2; // 内置匿名通道限速严格，多重试几次
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const resp = await CX.ask(payload);
      if (resp && resp.ok && resp.answer) return { raw: resp.answer, from: resp.from || '' };
      const err = (resp && resp.error) || '空回复';
      lastApiError = err;
      const isConfigErr = /未填写|API Key|接口地址/.test(err);
      if (attempt < maxAttempts && !isConfigErr) {
        // 内置匿名通道限流（429 Queue full）时指数退避；其他错误常规重试
        const rateLimited = /429|过快|超限|Queue/i.test(err);
        const wait = isBuiltin && rateLimited ? attempt * 6000 : 1500;
        CX.log('第 ' + (q.idx + 1) + ' 题请求失败（' +
          (rateLimited ? '内置通道限流，退避 ' + Math.round(wait / 1000) + 's 后重试' : err) + '）…', 'warn');
        await CX.sleep(wait);
        continue;
      }
      CX.log('第 ' + (q.idx + 1) + ' 题获取答案失败：' + err, 'warn');
    }
    if (!apiFailHintShown && /401|API Key|未填写|403|402/.test(lastApiError)) {
      apiFailHintShown = true;
      CX.log('⚠ 请点面板 ⚙ 检查配置：接口地址与 API Key 必须是同一家服务商、Key 复制完整（修改后自动保存），然后点"本页答题"重试', 'warn');
    }
    return null;
  }

  // ---------- 填写答案 ----------

  function matchTargets(q, res) {
    if (q.type === 'judge') {
      let targets = [];
      if (res.judge) {
        const dict = res.judge === '对' ? JUDGE_POS : JUDGE_NEG;
        targets = q.options.filter((o) => dict.includes((o.text || '').trim()));
        if (!targets.length) {
          targets = q.options.filter((o) => {
            const t = (o.text || '').trim().toUpperCase();
            return dict.some((w) => t.includes(w));
          });
        }
      }
      if (!targets.length && res.labels.length) {
        targets = q.options.filter((o) => res.labels.includes(o.label));
      }
      return targets;
    }
    let targets = q.options.filter((o) => res.labels.includes(o.label));
    if (!targets.length && res.note) {
      targets = q.options.filter((o) => o.text && (res.note.includes(o.text) || o.text.includes(res.note)));
      if (q.type === 'single' && targets.length > 1) targets = targets.slice(0, 1);
    }
    return targets;
  }

  function fillOneBlank(div, val) {
    const ta = div.querySelector('textarea');
    if (ta) { CX.setTextarea(ta, val); return true; }
    const inp = div.querySelector('.InpDIV');
    if (inp) { inp.innerHTML = '<p>' + escapeHtml(val) + '</p>'; return true; }
    const ue = div.querySelector('iframe');
    try {
      if (ue && ue.contentDocument && ue.contentDocument.body) {
        const p = ue.contentDocument.body.querySelector('p');
        if (p) p.innerHTML = val;
        else ue.contentDocument.body.innerHTML = '<p>' + escapeHtml(val) + '</p>';
        return true;
      }
    } catch (e) {}
    return false;
  }

  function dumpStructure(q) {
    if (dumpDone) return;
    dumpDone = true;
    try {
      const html = String(q.el.outerHTML || '').replace(/\s+/g, ' ');
      for (let i = 0; i < html.length && i < 1500; i += 360) {
        CX.logi('[诊断]' + (i === 0 ? '题目结构：' : '') + html.slice(i, i + 360));
      }
    } catch (e) {}
  }

  async function fillQuestion(q, rawAnswer) {
    const res = CX.parseAnswer(rawAnswer, q);

    if (q.type !== 'fill') {
      const targets = matchTargets(q, res);
      if (!targets.length) {
        dumpStructure(q);
        return { ok: false, reason: '无法匹配选项（AI 回复：' + res.note.slice(0, 30) + '）' };
      }
      let verified = 0;
      for (const o of targets) {
        if (await CX.selectOption(o)) verified++;
      }
      if (!verified && !clickWarned) {
        clickWarned = true;
        const el = targets[0].li || targets[0].input;
        let info = '';
        try {
          info = 'tag=' + (el && el.tagName || '?') +
            ' class=' + String((el && el.className) || '?') +
            ' 内层nameAnswer=' + el.querySelectorAll('[name^=answer]').length;
        } catch (e) {}
        CX.log('⚠ 选项点击未生效（作答可能未保存），详情已记录到内部日志', 'warn');
        CX.logi('[诊断]点击未生效 | ' + info);
        CX.logi('[诊断]元素示例：' + snippet(el));
      }
      const suffix = verified ? '' : '（未确认选中态）';
      return { ok: true, filled: targets.map((o) => o.label + '.' + o.text).join('，').slice(0, 60) + suffix };
    }

    const fills = res.fills.length ? res.fills : (res.note ? [res.note] : []);
    if (!fills.length) return { ok: false, reason: '空答案' };

    if (q.blanksEls && q.blanksEls.length) {
      let done = 0;
      q.blanksEls.forEach((div, i) => {
        if (fillOneBlank(div, fills[i] != null ? fills[i] : fills[0])) done++;
      });
      if (!done) return { ok: false, reason: '未找到可填写的输入区' };
      return { ok: true, filled: fills.slice(0, q.blanksEls.length).join(' | ').slice(0, 60) };
    }

    const tas = q.textareas.length ? q.textareas : [...q.el.querySelectorAll('textarea')];
    if (!tas.length) return { ok: false, reason: '未找到填空输入框' };
    tas.forEach((ta, i) => CX.setTextarea(ta, fills[i] != null ? fills[i] : fills[0]));
    return { ok: true, filled: fills.slice(0, tas.length).join(' | ').slice(0, 60) };
  }

  // ---------- 提交 ----------

  async function trySubmit() {
    const isExam = /exam/i.test(location.href);
    let btns = [...document.querySelectorAll(
      '#submitWork, .btnOk, .submit-btn, a[onclick*="submitWork"], button[onclick*="submit"]'
    )].filter(CX.isVisible);
    if (!btns.length) btns = CX.findByText(isExam ? ['交卷', '提交试卷'] : ['提交', '提交作业']);
    if (!btns.length) {
      // 只在真的有题目的框架里提示，避免空框架刷屏
      if (document.querySelector('.singleQuesId, .TiMu, .questionLi')) {
        CX.log('未找到提交按钮，请手动提交', 'warn');
      }
      return;
    }
    const submitBtn = btns[0];
    CX.fireFullClick(submitBtn);
    CX.log('已点击提交，等待确认弹窗…');
    // 轮询等确认弹窗（最多 7 秒）；确认按钮文案兼容 提交/确定/确认/交卷 等。
    // 确认弹窗可能弹在上层框架：每轮同时广播让所有框架帮忙找
    let confirmed = false;
    for (let i = 0; i < 14; i++) {
      await CX.sleep(500);
      const confirmBtn = CX.findConfirmButton(submitBtn);
      if (confirmBtn) {
        CX.fireFullClick(confirmBtn);
        confirmed = true;
        CX.log('已确认提交 ✅');
        break;
      }
      CX.sendCmd('confirm-submit');
    }
    if (confirmed) {
      // 提交成功的页面特征：出现「查看答题小结 / 继续学习」按钮（与参考实现一致）
      for (let i = 0; i < 12; i++) {
        await CX.sleep(500);
        const done = CX.findByText(['查看答题小结', '继续学习', '答题小结']);
        if (done.length) {
          CX.log('提交成功（页面已显示答题小结）🎉');
          CX.sendMsg({ type: 'cx-submitted' });
          return;
        }
      }
      CX.log('已确认提交，未检测到答题小结（可回课程页确认完成状态）');
      CX.sendMsg({ type: 'cx-submitted' });
    } else {
      CX.log('未检测到确认弹窗（可能需要验证码或已直接提交），请留意页面', 'warn');
    }
  }

  async function maybeAutoSubmit() {
    const questions = parseQuestions();
    const unanswered = questions.filter((q) => !isAnswered(q));
    if (unanswered.length && settings.features.submitOnlyWhenAll) {
      CX.log('还有 ' + unanswered.length + ' 题未作答，跳过自动提交', 'warn');
      return;
    }
    await trySubmit();
  }

  // ---------- 并行预取答案（自填 API 3 路并发；内置免费通道自动串行慢速适配限速） ----------
  async function prefetchAnswers(todo, concurrency) {
    const results = new Array(todo.length);
    let cursor = 0;
    const worker = async () => {
      while (cursor < todo.length) {
        const i = cursor++;
        const q = todo[i];
        const cached = await CX.getAnswer(q.stem);
        if (cached) { results[i] = { raw: cached, src: '缓存', sec: '' }; continue; }
        const t0 = Date.now();
        const r = await askQuestion(q);
        if (r && r.raw) {
          CX.putAnswer(q.stem, r.raw);
          results[i] = { raw: r.raw, src: r.from === 'bank' ? '题库' : '接口', sec: ((Date.now() - t0) / 1000).toFixed(1) + 's' };
        } else {
          results[i] = null;
        }
        await CX.sleep(concurrency === 1 ? 5000 : 200); // 内置通道限速严格，串行慢速
      }
    };
    const n = Math.max(1, Math.min(concurrency, todo.length));
    await Promise.all(Array.from({ length: n }, worker));
    return results;
  }

  // ---------- 主流程 ----------

  async function run(trigger) {
    if (running) return;
    if (isReviewDoc()) {
      // 成绩页：抓正确答案即可，不参与作答/提交
      settings = await CX.getSettings();
      await harvestCorrectAnswers();
      return;
    }
    running = true;
    dumpDone = false;
    let answeredTotal = 0;
    let totalTodo = 0;
    try {
      settings = await CX.getSettings();
      for (let page = 1; page <= 40; page++) {
        await decryptCxSecret(); // 字体加密还原后再解析题干
        const questions = parseQuestions();
        if (!questions.length) {
          if (page === 1 && trigger !== 'auto') {
            CX.logi('[诊断]未识别到题目 | ZyBottom:' + !!document.getElementById('ZyBottom') +
              ' singleQuesId:' + document.querySelectorAll('.singleQuesId').length +
              ' TiMu:' + document.querySelectorAll('.TiMu').length +
              ' questionLi:' + document.querySelectorAll('.questionLi').length +
              ' before-after:' + document.querySelectorAll('.before-after').length +
              ' url:' + location.pathname.slice(0, 90));
          }
          break;
        }
        const todo = questions.filter((q) => !isAnswered(q));
        totalTodo += todo.length;
        if (page === 1) {
          CX.log('识别到 ' + questions.length + ' 题（解析器 ' + parserUsed + '），待作答 ' + todo.length + ' 题');
        } else {
          CX.log('第 ' + page + ' 页：共 ' + questions.length + ' 题，待作答 ' + todo.length + ' 题');
        }

        let stop = false;
        if (todo.length) {
          settings = await CX.getSettings();
          if (trigger === 'auto' && !settings.features.autoAnswer) stop = true;

          if (!stop) {
            // 阶段零：图片题目 OCR 补充题干（实验性，可在设置关闭）
            if (settings.features.ocr) {
              for (const q of todo) {
                if ((q.stem || '').length >= 8) continue;
                try { await ocrQuestionImages(q); } catch (e) {}
              }
            }
            // 阶段一：预取所有答案。自填 API 3 路并发；内置免费通道限速严格自动串行
            const prof = CX.getActiveProfile(settings);
            const conc = (prof && prof.builtin) ? 1 : 3;
            if (prof && prof.builtin) CX.log('内置免费通道为匿名限速线路，将自动串行慢速作答（要提速可换自填 API）');
            const t0All = Date.now();
            const results = await prefetchAnswers(todo, conc);
            CX.log('答案获取完成（' + todo.length + ' 题用时 ' + ((Date.now() - t0All) / 1000).toFixed(1) + 's），开始填写');

            // 阶段二：按顺序填写（页面操作串行、拟人节奏）
            for (let i = 0; i < todo.length; i++) {
              settings = await CX.getSettings();
              if (trigger === 'auto' && !settings.features.autoAnswer) { stop = true; break; }
              const q = todo[i];
              const r0 = results[i];
              if (!r0 || !r0.raw) {
                if (settings.features.whenNoAnswer === 'first' && q.type !== 'fill' && q.options.length) {
                  await CX.selectOption(q.options[0]);
                  answeredTotal++;
                  CX.log('第 ' + (q.idx + 1) + ' 题：无答案，按策略选择 A', 'warn');
                } else {
                  CX.log('第 ' + (q.idx + 1) + ' 题：无答案，留空', 'warn');
                }
              } else {
                const r = await fillQuestion(q, r0.raw);
                if (r.ok) {
                  answeredTotal++;
                  CX.log('第 ' + (q.idx + 1) + ' 题（' + TYPE_NAME[q.type] + '，' + r0.src + (r0.sec ? ' ' + r0.sec : '') + '）：' + r.filled);
                } else {
                  CX.log('第 ' + (q.idx + 1) + ' 题：作答失败（' + r.reason + '）', 'warn');
                }
              }
              await CX.sleep((Number(settings.features.minDelay) || 0) * 1000 + CX.randomBetween(200, 800));
            }
          }
        }
        if (stop) break;

        const nextBtns = CX.findByText(['下一题', '下一页']);
        if (nextBtns.length) {
          nextBtns[0].click();
          CX.log('已翻页，继续作答…');
          await CX.sleep(1600);
          continue;
        }
        break;
      }

      // 只有真正处理过题目的框架才上报完成事件，避免空框架触发提前"下一节"
      if (totalTodo > 0) {
        CX.sendMsg({ type: 'cx-work-done', answered: answeredTotal, total: totalTodo });
        if (answeredTotal === 0 && lastApiError) {
          CX.log('本轮 0 题成功，最后错误：' + lastApiError, 'warn');
        }
      }

      if (trigger === 'submit-now') {
        await trySubmit();
      } else if (settings.features.autoSubmit) {
        await maybeAutoSubmit();
      } else {
        CX.log('作答流程结束（自动提交未开启，请检查后手动提交）');
      }
    } catch (e) {
      CX.logErr('答题流程异常：', e);
    } finally {
      running = false;
    }
  }

  // "确认提交"弹窗特征：可见的确认提交字样
  function hasConfirmDialogText() {
    return [...document.querySelectorAll('div, span, p')].some((el) => {
      const t = (el.innerText || '').trim();
      return t && t.length <= 30 && /确认提交|是否提交|确认要提交/.test(t) && CX.isVisible(el);
    });
  }

  function tryConfirmVisibleDialog() {
    if (!hasConfirmDialogText()) return false;
    const btn = CX.findConfirmButton(null, ['提交', '确定', '确认']);
    if (btn) {
      CX.fireFullClick(btn);
      CX.log('检测到未确认的提交弹窗，已自动确认 ✅');
      CX.sendMsg({ type: 'cx-submitted' });
      return true;
    }
    return false;
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === 'cx-cmd') {
      if (msg.cmd === 'answer-now' || msg.cmd === 'submit-now') {
        // 成绩页不参与作答/提交，改为抓取正确答案
        if (isReviewDoc()) { harvestCorrectAnswers(); return; }
        run(msg.cmd === 'answer-now' ? 'manual' : 'submit-now');
      } else if (msg.cmd === 'confirm-submit') {
        // 广播给所有框架：确认弹窗可能在任意上层框架，谁看到谁点
        tryConfirmVisibleDialog();
      }
    }
  });

  // 模块级提交确认兜底（所有框架，含弹窗所在的上层框架）：
  // 开启自动提交时，任何框架出现残留的"确认提交"弹窗都会被自动确认
  setInterval(async () => {
    if (!window.__cxWSettings) {
      try { window.__cxWSettings = await CX.getSettings(); } catch (e) { return; }
    }
    const s = window.__cxWSettings;
    if (!s || !s.features.autoSubmit || running) return;
    tryConfirmVisibleDialog();
  }, 1500);
  CX.onSettingsChanged((s) => { window.__cxWSettings = s; });

  (async function init() {
    try {
      CX.installErrorCapture();
      // 成绩/答题小结页：抓正确答案入库，不做作答
      if (isReviewDoc()) {
        settings = await CX.getSettings();
        CX.logi('检测到成绩 / 答题小结页，正在抓取正确答案…');
        await CX.sleep(2500); // 等待成绩内容渲染
        await harvestCorrectAnswers();
        return;
      }
      if (!isWorkDoc()) return;
      settings = await CX.getSettings();
      lastAuto = settings.features.autoAnswer;
      CX.onSettingsChanged((s) => {
        settings = s;
        if (lastAuto === false && s.features.autoAnswer && !running) run('auto');
        lastAuto = s.features.autoAnswer;
      });

      const n = document.querySelectorAll('.singleQuesId, .TiMu, .questionLi').length;
      CX.logi('检测到答题页面（识别到 ' + n + ' 题），自动答题' + (settings.features.autoAnswer ? '已开启' : '未开启'));

      let waited = 0;
      while (!document.querySelector('#ZyBottom .singleQuesId, .TiMu, .questionLi') && waited < 20000) {
        await CX.sleep(1500);
        waited += 1500;
      }
      await CX.sleep(2000);
      settings = await CX.getSettings();
      if (settings.features.autoAnswer) run('auto');
    } catch (e) {
      CX.logErr('答题模块初始化异常：', e);
    }
  })();
})();
