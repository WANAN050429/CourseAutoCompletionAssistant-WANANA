// 提取 kKdou 模块中各动作函数的完整实现
const fs = require('fs');
const src = fs.readFileSync('C:/Users/huangtao/Desktop/大学搜题酱插件/SideBar.d70b0916.js', 'utf8');
const anchor = 'function c(e){for(let r of["pointerdown","mousedown","pointerup","mouseup","click"]';
const i = src.indexOf(anchor);
if (i === -1) { console.log('anchor not found'); process.exit(0); }
// 打印锚点后 6000 字符，覆盖 c/u/T/x/E/w/C/D 等函数体
console.log(src.slice(i, i + 6000).replace(/\s+/g, ' '));
