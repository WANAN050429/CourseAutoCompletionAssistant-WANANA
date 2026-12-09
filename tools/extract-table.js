// 提取完整字体映射表并生成扩展可用的 lib 文件；同时复制 TyprMd5.js
const fs = require('fs');
const src = fs.readFileSync('C:/Users/huangtao/Desktop/大学搜题酱插件/SideBar.d70b0916.js', 'utf8');
const anchor = '"3ErB5":[function(';
const di = src.indexOf(anchor);
if (di === -1) { console.log('module not found'); process.exit(1); }

// 定位 "let a={" 的对象体并做括号配平
const start = src.indexOf('let a={', di);
if (start === -1) { console.log('table start not found'); process.exit(1); }
const objStart = src.indexOf('{', start);
let depth = 0, end = -1, inStr = false, q = '';
for (let i = objStart; i < src.length; i++) {
  const ch = src[i];
  if (inStr) { if (ch === q && src[i - 1] !== '\\') inStr = false; continue; }
  if (ch === '"' || ch === "'") { inStr = true; q = ch; continue; }
  if (ch === '{') depth++;
  else if (ch === '}') { depth--; if (depth === 0) { end = i + 1; break; } }
}
if (end === -1) { console.log('table end not found'); process.exit(1); }
const tableBody = src.slice(objStart, end);

// 校验是纯数字映射
if (!/^\{\d+:\d+(,\d+:\d+)*\}$/.test(tableBody.replace(/\s/g, ''))) {
  console.log('WARN: table body not pure numeric map, first 120:', tableBody.slice(0, 120));
}

const entries = (tableBody.match(/\d+:\d+/g) || []).length;
console.log('table entries = ' + entries);

const libSrc = `// 学习通加密字体映射表（字形轮廓哈希 -> 真实汉字 Unicode 码点）
// 数据来源：超星字体解密社区通用对照数据（用于解密 .font-cxsecret 加密文本）
globalThis.CX_FONT_TABLE = ${tableBody};
`;
fs.writeFileSync('C:/Users/huangtao/Desktop/刷课助手/xuexitong-assistant/lib/cx-font-table.js', libSrc);
fs.copyFileSync('C:/Users/huangtao/Desktop/大学搜题酱插件/lib/TyprMd5.js', 'C:/Users/huangtao/Desktop/刷课助手/xuexitong-assistant/lib/TyprMd5.js');
console.log('written: lib/cx-font-table.js + lib/TyprMd5.js');
