// 精读参考插件：免费答题的服务端链路（API/SSE/鉴权）
const fs = require('fs');
const src = fs.readFileSync('C:/Users/huangtao/Desktop/大学搜题酱插件/SideBar.d70b0916.js', 'utf8');
const kws = [
  ['daxuesoutijiang', 6, 500],
  ['api/search', 3, 400],
  ['CreateSSE', 2, 600],
  ['FetchSessionId', 2, 500],
  ['Bound:', 2, 400],
  ['/search', 4, 300]
];
for (const [k, max, win] of kws) {
  let i = -1, n = 0;
  console.log('\n############ ' + k + ' ############');
  while (n < max) {
    i = src.indexOf(k, i + 1);
    if (i === -1) break;
    console.log('\n--- #' + n + ' @' + i + ' ---');
    console.log(src.slice(Math.max(0, i - 120), i + win).replace(/\s+/g, ' '));
    n++;
  }
  if (n === 0) console.log('(not found)');
}
