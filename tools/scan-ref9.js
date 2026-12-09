// 提取字体映射表 table.js 模块
const fs = require('fs');
const src = fs.readFileSync('C:/Users/huangtao/Desktop/大学搜题酱插件/SideBar.d70b0916.js', 'utf8');
const out = [];

// 找到 decrypt 模块的依赖表里 "./table.js":"<id>"
const dm = src.match(/"\.\/table\.js":"([A-Za-z0-9_]+)"/);
if (!dm) { out.push('table.js module id not found'); }
else {
  const id = dm[1];
  out.push('table.js module id = ' + id);
  const defIdx = src.indexOf('"' + id + '":[function(');
  out.push('def @' + defIdx);
  if (defIdx !== -1) out.push(src.slice(defIdx, defIdx + 5000).replace(/\s+/g, ' '));
}
fs.writeFileSync('C:/Users/huangtao/Desktop/刷课助手/tools/scan-ref9-out.txt', out.join('\n'));
console.log('done');
