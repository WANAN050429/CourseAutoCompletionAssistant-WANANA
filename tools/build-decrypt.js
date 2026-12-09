// 合并 TyprMd5（Typr.js + md5.js，MIT）+ 字体映射表 + 主世界解密器 → lib/cx-decrypt.js
const fs = require('fs');
const base = 'C:/Users/huangtao/Desktop/刷课助手/xuexitong-assistant';
const typr = fs.readFileSync(base + '/lib/TyprMd5.js', 'utf8');
const tableSrc = fs.readFileSync(base + '/lib/cx-font-table.js', 'utf8');
const tableJson = tableSrc.match(/globalThis\.CX_FONT_TABLE = (\{[\s\S]*\});/)[1];

const runner = String.raw`
// —— 主世界解密器：学习通 .font-cxsecret 字体还原 ——
(function () {
  if (window.__cxCxSecret) return;
  window.__cxCxSecret = true;
  var TABLE = ${tableJson};
  function decrypt(doc) {
    try {
      if (typeof Typr === 'undefined' || typeof md5 === 'undefined') return false;
      var styles = doc.head ? doc.head.querySelectorAll('style') : [];
      var styleEl = null;
      for (var i = 0; i < styles.length; i++) {
        if ((styles[i].textContent || '').indexOf('font-cxsecret') !== -1) { styleEl = styles[i]; break; }
      }
      if (!styleEl) return false;
      var m = styleEl.textContent.match(/base64,([\w\W]+?)'/);
      if (!m) return false;
      var raw = window.atob(m[1]);
      var bytes = new Uint8Array(raw.length);
      for (var j = 0; j < raw.length; j++) bytes[j] = raw.charCodeAt(j);
      var font = Typr.parse(bytes)[0];
      if (!font) return false;
      var map = {};
      for (var a = 19968; a < 40870; a++) {
        var g = Typr.U.codeToGlyph(font, a);
        if (!g) continue;
        var p = Typr.U.glyphToPath(font, g);
        var h = md5(JSON.stringify(p)).slice(24);
        if (TABLE[h]) map[a] = TABLE[h];
      }
      var n = 0;
      doc.querySelectorAll('.font-cxsecret').forEach(function (el) {
        el.innerHTML = el.innerHTML.replace(/./g, function (ch) {
          var code = ch.charCodeAt(0);
          if (map[code]) { n++; return String.fromCharCode(map[code]); }
          return ch;
        });
        el.classList.remove('font-cxsecret');
      });
      return n > 0;
    } catch (e) { return false; }
  }
  window.__cxDecrypt = function () { return decrypt(document); };
  var tries = 0;
  window.__cxDecrypt();
  var timer = setInterval(function () {
    tries++;
    if (!document.querySelector('.font-cxsecret') || tries > 12) { clearInterval(timer); return; }
    window.__cxDecrypt();
  }, 800);
})();
`;

fs.writeFileSync(base + '/lib/cx-decrypt.js', typr + '\n' + tableSrc + '\n' + runner);
console.log('written lib/cx-decrypt.js, table keys ≈', (tableJson.match(/\d+:/g) || []).length);
