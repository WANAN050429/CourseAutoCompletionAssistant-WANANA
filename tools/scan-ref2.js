// 深挖参考扩展的题型识别与选项点击实现
const fs = require('fs');
const src = fs.readFileSync('C:/Users/huangtao/Desktop/文件/大学搜题酱自动看课答题脚本/chrome-mv3-prod/SideBar.d70b0916.js', 'utf8');
const kws = [
  ['getAnswerType', 6, 900],
  ['singleQuesId', 8, 900],
  ['Zy_ulTop', 8, 700],
  ['ZyBottom', 4, 400],
  ['frame_content', 4, 500],
  ['saveButtonClass', 6, 700],
  ['UeditorSetContent', 4, 400]
];
for (const [k, max, win] of kws) {
  let i = -1, n = 0;
  console.log('\n############ ' + k + ' ############');
  while (n < max) {
    i = src.indexOf(k, i + 1);
    if (i === -1) break;
    console.log('\n--- ' + k + ' #' + n + ' @' + i + ' ---');
    console.log(src.slice(Math.max(0, i - 120), i + win).replace(/\s+/g, ' '));
    n++;
  }
  if (n === 0) console.log('(not found)');
}
