// 挖新版参考插件的选择器模块、robustClick、videoplayrate 全文
const fs = require('fs');
const path = require('path');
const NEW = 'C:/Users/huangtao/Desktop/大学搜题酱插件';

// 1) videoplayrate 全文（旧 2.7K -> 新 4.8K，看加了什么）
console.log('############ videoplayrate 全文 ############');
console.log(fs.readFileSync(path.join(NEW, 'videoplayrate.4e59ba0f.js'), 'utf8'));

// 2) 选择器与 robustClick
const targets = [
  ['SideBar.d70b0916.js', 'SideBar'],
  ['static/background/index.js', 'background']
];
const kws = [
  ['HOMEWORK_SUBMIT:', 3, 800],
  ['robustClick', 4, 700],
  ['MOOC_SEL=', 2, 900],
  ['EXAM_SUBMIT', 2, 400]
];
for (const [f, label] of targets) {
  const src = fs.readFileSync(path.join(NEW, f), 'utf8');
  console.log('\n\n########## ' + label + ' ##########');
  for (const [k, max, win] of kws) {
    let i = -1, n = 0;
    console.log('\n#### ' + k + ' ####');
    while (n < max) {
      i = src.indexOf(k, i + 1);
      if (i === -1) break;
      console.log('--- #' + n + ' @' + i + ' ---');
      console.log(src.slice(Math.max(0, i - 200), i + win).replace(/\s+/g, ' '));
      n++;
    }
    if (n === 0) console.log('(not found)');
  }
}
