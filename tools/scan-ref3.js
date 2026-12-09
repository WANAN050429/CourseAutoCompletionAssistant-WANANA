// 对比新旧两版参考插件，提取提交流程相关代码
const fs = require('fs');
const path = require('path');
const NEW = 'C:/Users/huangtao/Desktop/大学搜题酱插件';
const OLD = 'C:/Users/huangtao/Desktop/文件/大学搜题酱自动看课答题脚本/chrome-mv3-prod';

// 1) 文件级差异
const files = ['brushCx.ac53035b.js', 'cx.0d72b60b.js', 'cxExam.4968e635.js', 'enableCopy.b42c53bc.js', 'videoplayrate.4e59ba0f.js', 'static/background/index.js', 'SideBar.d70b0916.js'];
console.log('### 文件大小对比（旧 -> 新）');
for (const f of files) {
  const so = fs.existsSync(path.join(OLD, f)) ? fs.statSync(path.join(OLD, f)).size : -1;
  const sn = fs.existsSync(path.join(NEW, f)) ? fs.statSync(path.join(NEW, f)).size : -1;
  console.log((so === sn ? '=' : 'X') + ' ' + f + '  ' + so + ' -> ' + sn);
}

// 2) 在新版 SideBar 里搜提交流程关键词（中文以 unicode 转义存在）
const src = fs.readFileSync(path.join(NEW, 'SideBar.d70b0916.js'), 'utf8');
const kws = [
  ['\\u63d0\\u4ea4\\u4f5c\\u4e1a', 6, 500],   // 提交作业
  ['\\u786e\\u8ba4\\u63d0\\u4ea4', 4, 500],   // 确认提交
  ['handleSubmitAll', 3, 700],
  ['handleSaveAllExcise', 3, 700],
  ['handleTmpSave', 3, 700],
  ['bluebtn', 3, 400],
  ['layui', 3, 300],
  ['\\u6682\\u5b58', 3, 400]                  // 暂存
];
for (const [k, max, win] of kws) {
  let i = -1, n = 0;
  console.log('\n############ ' + k + ' ############');
  while (n < max) {
    i = src.indexOf(k, i + 1);
    if (i === -1) break;
    console.log('\n--- #' + n + ' @' + i + ' ---');
    console.log(src.slice(Math.max(0, i - 150), i + win).replace(/\s+/g, ' '));
    n++;
  }
  if (n === 0) console.log('(not found)');
}
