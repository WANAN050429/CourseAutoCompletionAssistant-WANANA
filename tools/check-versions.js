// 核对各文件版本标识
const fs = require('fs');
const main = fs.readFileSync('content/main.js', 'utf8');
const pop = fs.readFileSync('popup/popup.html', 'utf8');
const opt = fs.readFileSync('options/options.html', 'utf8');
const core = fs.readFileSync('content/cx-core.js', 'utf8');
const man = JSON.parse(fs.readFileSync('manifest.json', 'utf8'));
const out = [];
const m1 = main.match(/class="ver">[^<]+</);
out.push('main  badge : ' + (m1 ? m1[0] : '?'));
const m2 = pop.match(/class="ver">[^<]+</);
out.push('popup badge : ' + (m2 ? m2[0] : '?'));
const m3 = opt.match(/v[0-9.]+ · 改动自动保存/);
out.push('options sub : ' + (m3 ? m3[0] : '?'));
const m4 = core.match(/CX\.VERSION = '[^']+';/);
out.push('cx-core     : ' + (m4 ? m4[0] : '?'));
out.push('manifest    : ' + man.version);
fs.writeFileSync('ver-report.txt', out.join('\n'));
console.log('written');
