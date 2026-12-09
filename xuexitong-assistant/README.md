# 学习通刷课助手（浏览器插件）

> **版本 X1.0 · 作者：婉安安**

超星学习通（chaoxing.com）辅助插件，Chrome / Edge 均可安装（Manifest V3）。

> **每个版本的改动见 [CHANGELOG.md](CHANGELOG.md)（开发日志）**；反馈问题时点面板右上角 **📋** 复制运行日志，连同版本号一起发即可。

- **自动刷视频**：自动播放、静音、倍速（1x ~ 16x）、播完自动"下一节"、暂停自动恢复、视频弹题自动处理
- **自动答题**：识别作业 / 章节测验中的单选、多选、判断、填空题，调用你配置的 API 获取答案并自动填写，支持翻页续答
- **自动提交**：全部作答后自动点击提交并确认（默认关闭，可在面板一键开启）
- **答题 API 自由配置**：支持任意 **OpenAI 兼容接口**（DeepSeek、智谱 GLM、Kimi、通义千问、OpenAI、OneAPI 中转、本地 Ollama 等）和**自定义题库 API**，可添加多个配置、**在悬浮面板中随时切换模型**
- **内置离线 OCR**：题干过短且带图片时自动 OCR 识别图片文字（X1.0 起完整内置 Tesseract.js 与中英文语言包，**离线可用**，不受页面 CSP 限制，可在设置关闭）

> ⚠️ **使用须知**：本工具仅供个人学习辅助（如核对答案、减轻重复操作），自动化刷课与 AI 代答可能违反学校课程规定和平台用户协议，账号可能被警告、成绩作废或封禁。请自行评估风险，谨慎使用高倍速与自动提交。

---

## 一、安装（开发者模式加载）

1. 打开 Chrome 或 Edge，地址栏输入 `chrome://extensions`（Edge 为 `edge://extensions`）
2. 打开右上角（Edge 为左侧）**「开发者模式」**开关
3. 点击 **「加载已解压的扩展程序」**，选择本目录下的 `xuexitong-assistant` 文件夹
4. 安装完成后，建议把插件图标固定到工具栏

> 如果学校的学习通部署在自定义域名（不是 `*.chaoxing.com`），需要编辑 `manifest.json` 里 `content_scripts.matches`，把你的域名加进去，例如 `"*://mooc.xxx.edu.cn/*"`，然后重新加载插件。

## 二、配置答题 API（核心）

点击插件图标 → **「打开设置」**，或在课程页悬浮面板点 **⚙**。

### 方式 1：OpenAI 兼容大模型（推荐）

安装后默认已预置两个配置：

- **DeepSeek**（默认启用）：填上 API Key 即可用（模型 `deepseek-flash`，便宜稳定）
- **内置题库（挂载索引）**：免费零成本——在题库专区的"题库索引 URL"粘贴 GitHub 开源题库 JSON（兼容 CxKitty questions.json 格式），本地精确匹配，不消耗 API；也可直接导入题库文件

想零成本用 AI：注册 [open.bigmodel.cn](https://open.bigmodel.cn) 拿智谱 Key，设置页"免费 Key 方案"一键填入 GLM-4-Flash 配置。

其他服务商参考（用配置卡片顶部的"快速填充"一键填地址和模型）：

| 服务商 | 接口地址 | 模型示例 |
|---|---|---|
| DeepSeek | `https://api.deepseek.com/chat/completions` | `deepseek-flash`（便宜）、`deepseek-v4-pro`；旧名 `deepseek-chat`/`deepseek-reasoner` 已下线 |
| 智谱 GLM | `https://open.bigmodel.cn/api/paas/v4/chat/completions` | `glm-4-flash`（免费）、`glm-4-plus` |
| Kimi（月之暗面） | `https://api.moonshot.cn/v1/chat/completions` | `moonshot-v1-8k` |
| 通义千问 | `https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions` | `qwen-plus`、`qwen-turbo` |
| OpenAI | `https://api.openai.com/v1/chat/completions` | `gpt-4o-mini` |
| OneAPI / new-api 中转 | `https://你的中转域名/v1/chat/completions` | 中转站支持的任意模型 |
| 本地 Ollama | `http://127.0.0.1:11434/v1/chat/completions` | `qwen2.5` 等，Key 留空 |

填好后点 **「测试连接」** 验证；点 **「获取模型列表」** 可自动拉取该账号可用模型（部分服务不支持则手动输入模型名）。

### 方式 2：自定义题库 API

如果你有题库接口（很多第三方题库服务都提供），选择类型「自定义题库接口」：

- **请求地址模板**：用 `{question}` 作为题目占位符，如 `https://api.example.com/search?question={question}&token=xxx`
- **请求方法**：GET 或 POST（POST 用"请求体模板"，`{question}` 会替换为题目原文）
- **答案字段路径**：题库返回 JSON 时答案所在路径，如 `data.answer`；返回纯文本则留空
- **兜底**：可勾选"题库没有答案时用大模型兜底"（会使用配置列表中的第一个大模型配置）

### 模型切换

- 可添加**多个配置**（比如一个 DeepSeek、一个 GLM、一个题库）
- 每个配置都有**「快速填充」下拉**，一键填入服务商接口地址和默认模型，避免接口地址与 Key 不匹配导致的 401
- 设置页**修改后自动保存**，无需手动点保存
- 课程页**悬浮面板右上角的"答题接口"下拉框**可随时切换，下一题立即生效
- 全局行为（每题间隔、无答案策略、弹题策略、提示词）也在设置页调整

## 三、使用方法

1. 打开学习通课程学习页（`mooc1.chaoxing.com/mycourse/studentstudy...`）
2. 页面右上方出现**悬浮面板**（可拖动、可收起）。**首次使用会自动播放 6 步新手引导**，之后可随时点面板右上角 **？** 重新查看
3. 面板控件一览：

| 控件 | 作用 |
|---|---|
| 刷视频 / 下一节 / 静音 / 答题 / 提交 | 功能总开关，实时生效（保存后同页所有 iframe 立即应用） |
| 倍速 | 1x ~ 16x；**倍速越高风控风险越大**，建议 ≤ 2x |
| 答题接口 | 当前使用的 API 配置 / 模型，随时切换 |
| ▶ 本页答题 | 立即对当前页题目执行一遍作答 |
| ✓ 本页提交 | 作答完当前页后自动提交 |
| ⏭ 下一节 | 手动切换下一节 |
| 日志区 | 实时显示：视频进度、每题答案来源与作答结果、提交状态 |

3. 典型流程：打开课程 → 视频自动静音播放 → 播完自动下一节 → 遇到章节测验自动作答 → （开启自动提交后）自动提交

## 四、工作原理

```
顶层页面 (studentstudy)            main.js：悬浮面板 + 编排（点 #prevNextFocusNext 下一节）
  └─ knowledge/cards iframe         （中间层）
       ├─ ananas/modules/video      video-main.js（MAIN world，页面加载前废掉播放器的
       │                            ratechange/seeked 监听注册 → 倍速不被平台回退）
       │                            video.js：静音/倍速/保活/播完上报/弹题处理
       └─ work/dowork → frame_content   work.js：三级解析作答
            A. 新版：#ZyBottom .singleQuesId，选项 .before-after(-checkbox)（点击元素本身，
               选中态 check_answer(_dx)），填空 .blankItemDiv（InpDIV / textarea / UEditor iframe）
            B. 考试：.questionLi（题型 input[id^=answertype]，选项 .answerBg）
            C. 经典：.TiMu + input(radio/checkbox)
                 ↓
          background.js：调用你配置的 API（大模型 / 题库），并在各 iframe 与顶层之间转发消息
```

> 页面结构（题目容器、选项元素、UEditor 填空等）参照了实际可运行的同类扩展实现，并保留旧版结构兼容。

- 视频完成度依赖**真实播放**（倍速播放同样计入进度），不伪造上报接口，风险较低
- 答案有**本地缓存**（按题干哈希），重复作答同一课程不再消耗 API 调用（设置页可清空）
- API Key 保存在本机 `chrome.storage.local`，请求由浏览器直接发往你填写的接口，不经过任何第三方

## 五、省钱与提速

- **模型一定要用非推理型**：DeepSeek 选 `deepseek-chat`（不要 `deepseek-reasoner`，思考型慢 5~10 倍且贵得多）；想零成本就用预置的 `GLM-4-Flash（免费 · 智谱）`
- **输出已限制 max_tokens=200**：答题只需几个字，不会让模型写长文
- **缓存按归一化题干命中**：去掉题号、题型标签、标点空格后比对，跨章节的重复题直接复用答案、不消耗 API
- **每题间隔可在设置调小**（如 1 秒），串行作答整体等待时间随之缩短
- 请求失败（超时/网络抖动）会**自动重试一次**，超时下限 15 秒

## 六、常见问题

**Q：视频不动 / 面板显示"等待视频状态"？**
先确认课程页里确实有视频在播；部分课程视频在 iframe 里加载较慢，等几秒。若仍不行，刷新页面。

**Q：题目没被作答 / 日志显示"无法匹配选项"？**
学习通不同版本 DOM 有差异。本插件按经典 `.TiMu` 结构解析（大多数课程适用）。可打开 F12 查看题目容器结构，按需调整 `content/work.js` 中的 `parseClassic` / `parseOptions` 选择器。

**Q：日志里出现 `HTTP 401: Authentication Fails`？**
这是**答题接口鉴权失败**（题目其实已识别到，是拿答案这一步被 API 拒绝）。依次检查：
1. **接口地址与 API Key 必须是同一家服务商**——最常见的错误是 Key 填了智谱的、接口地址还是默认的 DeepSeek（或反之）。用设置页新增的"快速填充"下拉先选定服务商再填 Key；
2. Key 是否复制完整、前后无空格（插件会自动去除首尾空格）；
3. 服务商后台确认 Key 有效、账户有余额。
修改后设置会**自动保存**，回到课程页点面板"▶ 本页答题"重试即可。

**Q：打开课程页浏览器内存涨到几个 G，是插件的问题吗？**
基本不是。扩展自身（内容脚本 + 面板 + 后台）常驻内存只有几 MB；大头是学习通课程页本身——视频缓冲整段缓存在内存里，且页面里多个 iframe 在 Chrome/Edge 中各自是**独立进程**，每个进程都有独立的基础开销。一分钟定位真正元凶：按 **Shift + Esc** 打开浏览器任务管理器，按内存列排序：
- 最大的是**标签页进程**（学习通页面/视频缓冲）→ 页面本身重，属正常现象；关掉其他课程标签页、或在标签页上右键"使标签页进入休眠"可缓解
- 是 **GPU / 媒体进程** → 硬件加速的视频解码开销，属正常
- 真要是"学习通刷课助手"扩展进程上百 MB → 截图反馈给开发者
v1.3.2 起插件已降低空闲时的定时扫描与状态上报频率，把自身开销压到最低。

**Q：点面板 ⚙ 打开设置被浏览器拦截（ERR_BLOCKED_BY_CLIENT）？**
v1.0 的已知问题：从网页直接跳转扩展页会被 Edge/Chrome 拦截。v1.1 已改为由后台打开，更新插件（重新加载）即可。也可直接点浏览器工具栏的插件图标 →「打开设置」。

**Q：怎么关闭模型的"思考"（推理过程）？**
1. 插件默认已**自动剥离** `<think>…</think>` 思考内容，不会干扰答案解析；
2. 对**智谱 GLM / 通义千问**会自动下发"关闭思考"参数；设置页也可按配置开关"关闭模型思考"；
3. **推理型模型本身关不掉**：DeepSeek 请用 `deepseek-chat`（不要用 `deepseek-reasoner`）、Kimi 用 `moonshot-v1-8k`，出答案速度会快很多。

**Q：日志显示"点击选项未生效"？**
v1.5 起已按实际可用的同类扩展实现重写：新版作业页选项是 `.before-after` 纯 div（无 input），插件直接点击该元素并核对内部 `[name^=answer]` 的 `check_answer(_dx)` 选中态；填空题写入 UEditor（iframe 内文档）。如果仍失败，日志会打印"元素示例"，截图反馈即可精确适配。

**Q：判断题没作答？**
v1.2 已针对性支持：判断题选项（对/错、正确/错误、√/×）很多页面没有 `<input>` 元素，是纯文字点击块，现在会直接点击文字并验证选中状态。

**Q：AI 回复的答案经常解析失败？**
在设置页强化提示词（强调"只输出答案本身"），或在悬浮面板换一个模型试试。日志会显示 AI 原始回复的前 30 字，便于排查。

**Q：点击提交后出现验证码 / 滑块？**
平台风控，插件不会（也不应）绕过验证码，请手动完成后继续。

**Q：后台标签页刷课会中断吗？**
浏览器对后台标签页会降低定时器频率，视频一般继续播放，但弹题处理可能延迟。建议刷课时保持标签页在前台，或至少不要最小化整个浏览器。

**Q：修改了配置但不生效？**
设置页任何修改都会**自动保存**（右上角显示"已自动保存 ✓"）；面板每题作答前都会重新读取设置，下一题立即生效。若正在等待某题的 API 响应，需等该题完成后生效。极端情况刷新课程页。

## 七、文件结构

```
xuexitong-assistant/
├── manifest.json          # MV3 配置（注入域、权限、version_name=X1.0、author=婉安安）
├── background.js          # API 调用 + 消息枢纽 + OCR 离屏调度
├── content/
│   ├── cx-core.js         # 公共核心：设置存储（读改写+跨页同步）、自绘下拉组件、答案解析、DOM 工具
│   ├── video.js           # 视频帧：播放控制 / 弹题
│   ├── video-main.js      # 视频帧 MAIN world：倍速防限速
│   ├── work.js            # 答题帧：解析 / 作答 / 提交 / OCR 接线
│   └── main.js            # 顶层：悬浮面板 / 编排
├── options/               # 设置页（API 配置、模型切换、答题行为）
├── popup/                 # 工具栏弹窗（总开关、快速切模型）
├── lib/
│   ├── cx-decrypt.js      # 超星字体解密（主世界注入）
│   └── ocr/               # 内置 OCR：offscreen 识别页 + Tesseract.js v5 + worker + WASM 核心 + 中英文语言包
└── icons/                 # 图标
```

## 八、开源组件致谢

- **[Tesseract.js](https://github.com/naptha/tesseract.js)**（Apache-2.0）—— 内置 OCR 引擎（v5.1.1，含 worker 与 WASM 核心）
- **[tessdata_fast](https://github.com/tesseract-ocr/tessdata_fast)**（Apache-2.0）—— 中英文识别语言包（chi_sim / eng）

## 九、免责声明

本插件为个人学习用途的开源工具，不收集任何数据、不内置任何付费题库或服务。使用者需自行遵守所在学校及超星平台的相关规定，因使用本工具产生的一切后果由使用者本人承担。

**作者：婉安安**
