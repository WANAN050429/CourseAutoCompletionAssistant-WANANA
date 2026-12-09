// v5.5 迁移自检：模拟被历史版本污染的存量配置，验证 repairProfiles 自愈
// 模拟用户被污染的存量配置：
//  - 启用指向内置 AI（无 Key，已下线）
//  - 存在重复 ID 的 DeepSeek（一个有 Key、一个无 Key 克隆）
//  - 存在 GLM 无 Key 残留
const POLLUTED = {
  version: 3,
  theme: 'light',
  activeProfileId: 'profile-builtin',
  profiles: [
    { id: 'profile-deepseek', name: 'DeepSeek', type: 'openai', baseUrl: 'https://api.deepseek.com/chat/completions', apiKey: 'sk-REAL-KEY', model: 'deepseek-flash', models: ['deepseek-flash'], bankIndexUrl: '' },
    { id: 'profile-builtin', name: '内置免费 AI（无需 Key）', type: 'openai', baseUrl: 'https://text.pollinations.ai/openai', apiKey: '', model: 'openai' },
    { id: 'profile-deepseek', name: 'DeepSeek克隆（无Key）', type: 'openai', baseUrl: 'https://api.deepseek.com/chat/completions', apiKey: '', model: 'deepseek-flash' },
    { id: 'profile-glm-flash', name: 'GLM-4-Flash（免费 · 智谱）', type: 'openai', baseUrl: 'https://open.bigmodel.cn/api/paas/v4/chat/completions', apiKey: '', model: 'glm-4-flash' }
  ],
  features: {}, promptTemplate: '自定义提示词保持不变', panel: {}, tourDone: true
};

// chrome 存储桩（在加载 cx-core 之前挂好）
global.chrome = {
  storage: {
    local: {
      async get(key) {
        if (key === 'cx_settings') return { cx_settings: POLLUTED };
        return {};
      },
      async set() {},
      async remove() {}
    },
    onChanged: { addListener() {} }
  },
  runtime: {}
};

require('C:/Users/huangtao/Desktop/刷课助手/xuexitong-assistant/content/cx-core.js');
const CX = globalThis.CX;

CX.getSettings().then((s) => {
  const ids = s.profiles.map((p) => p.id + (p.apiKey ? '[有Key]' : '[无Key]'));
  const active = s.profiles.find((p) => p.id === s.activeProfileId);
  console.log('修复后配置列表 :', ids.join(' , '));
  console.log('启用配置       :', s.activeProfileId, active ? ('(' + (active.name || '') + (active.apiKey ? '，有Key' : '，无Key') + ')') : '(缺失!)');
  console.log('提示词保持自定义:', s.promptTemplate === '自定义提示词保持不变');

  const checks = [
    ['重复 ID 已去除（保留有 Key 的）', s.profiles.filter((p) => p.id === 'profile-deepseek').length === 1],
    ['内置 AI 通道已清除', !s.profiles.some((p) => p.id === 'profile-builtin')],
    ['无 Key GLM 已清除', !s.profiles.some((p) => p.id === 'profile-glm-flash' && !p.apiKey)],
    ['启用指向有 Key 配置', !!(active && active.apiKey)],
    ['内置题库挂载位存在', s.profiles.some((p) => p.id === 'profile-builtin-bank')],
    ['自定义提示词未被覆盖', s.promptTemplate === '自定义提示词保持不变']
  ];
  let fail = 0;
  for (const [name, ok] of checks) { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) fail = 1; }
  process.exit(fail);
}).catch((e) => { console.error('SELF-CHECK ERROR', e); process.exit(1); });
