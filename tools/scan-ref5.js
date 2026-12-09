// 提取动作工具函数实现（robustClick / clickSubmit / 确认弹窗轮询 / 关闭必要弹窗）
const fs = require('fs');
const src = fs.readFileSync('C:/Users/huangtao/Desktop/大学搜题酱插件/SideBar.d70b0916.js', 'utf8');
const kws = [
  ['robustClick', 8, 700],
  ['clickSubmitConfirmIfVisible', 5, 900],
  ['waitWithSubmitConfirmPolling', 3, 900],
  ['getSubmitButtonText', 3, 600],
  ['closeRequiredDialog', 3, 700],
  ['getSubmitButton', 4, 600]
];
for (const [k, max, win] of kws) {
  let i = -1, n = 0;
  console.log('\n############ ' + k + ' ############');
  while (n < max) {
    i = src.indexOf(k, i + 1);
    if (i === -1) break;
    console.log('\n--- #' + n + ' @' + i + ' ---');
    console.log(src.slice(Math.max(0, i - 100), i + win).replace(/\s+/g, ' '));
    n++;
  }
  if (n === 0) console.log('(not found)');
}
