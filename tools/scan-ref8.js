// 扫描参考插件的字体解密实现
const fs = require('fs');
const src = fs.readFileSync('C:/Users/huangtao/Desktop/大学搜题酱插件/SideBar.d70b0916.js', 'utf8');
const out = [];
const kws = [['cxsecret', 4, 900], ['hasFont', 3, 700], ['Typr', 3, 400]];
for (const [k, max, win] of kws) {
  let i = -1, n = 0;
  out.push('#### ' + k + ' ####');
  while (n < max) {
    i = src.indexOf(k, i + 1);
    if (i === -1) break;
    out.push('-- #' + n + ' @' + i + ' --');
    out.push(src.slice(Math.max(0, i - 100), i + win).replace(/\s+/g, ' '));
    n++;
  }
  if (n === 0) out.push('(not found)');
}
const lib = fs.readFileSync('C:/Users/huangtao/Desktop/大学搜题酱插件/lib/TyprMd5.js', 'utf8');
out.push('#### TyprMd5 头部 800 字 ####');
out.push(lib.slice(0, 800));
fs.writeFileSync('C:/Users/huangtao/Desktop/刷课助手/tools/scan-ref8-out.txt', out.join('\n'));
console.log('written, blocks=' + out.length);
