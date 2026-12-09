// 在参考扩展代码中提取答题相关关键词的上下文片段
const fs = require('fs');
const path = require('path');
const root = 'C:/Users/huangtao/Desktop/文件/大学搜题酱自动看课答题脚本/chrome-mv3-prod';
const files = [
  'static/background/index.js',
  'main.7ee886d8.js',
  'SideBar.d70b0916.js'
];
const kws = [
  'TiMu', 'Zy_ulTop', 'answerCard', 'checkAnswer', 'prevNextFocus', 'UE.getEditor',
  'saveButton', 'nodeItem', 'dowork', 'doHomeWork', 'BrushExcise', 'WorkExcise',
  'fillBlank', 'Py_TItle', 'singleQ', 'multiQ', 'judgeQ', 'shortAnswer', 'losingWork',
  'uEditor', 'edui', 'getEditor'
];
for (const f of files) {
  let src;
  try { src = fs.readFileSync(path.join(root, f), 'utf8'); } catch (e) { console.log('### skip ' + f); continue; }
  console.log('\n########## ' + f + ' (len=' + src.length + ') ##########');
  for (const k of kws) {
    let i = -1, n = 0;
    let found = false;
    while (n < 2) {
      i = src.indexOf(k, i + 1);
      if (i === -1) break;
      found = true;
      console.log('\n=== ' + k + ' @' + i + ' ===');
      console.log(src.slice(Math.max(0, i - 200), i + 500).replace(/\s+/g, ' '));
      n++;
    }
    if (!found) console.log('\n=== ' + k + ' === (not found)');
  }
}
