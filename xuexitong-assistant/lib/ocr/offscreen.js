// 学习通刷课助手 X1.0 · 内置 OCR 离屏识别页（作者：婉安安）
// 运行在 chrome.offscreen 创建的扩展页面里，职责：
//   1) 懒加载 Tesseract worker（chi_sim+eng，语言包/WASM 全部取自扩展本地文件）
//   2) 响应 background 转发的 cx-ocr-run，识别完成后回传 cx-ocr-done
let workerPromise = null;

function getWorker() {
  if (!workerPromise) {
    workerPromise = Tesseract.createWorker(['chi_sim', 'eng'], 1, {
      workerPath: chrome.runtime.getURL('lib/tesseract/worker.min.js'),
      corePath: chrome.runtime.getURL('lib/tesseract/core/'),
      langPath: chrome.runtime.getURL('lib/tesseract/lang/'),
      gzip: false, // 语言包为 tessdata_fast 原始 .traineddata，无需 gzip
      logger: function () {} // 静默进度日志，避免刷屏
    }).catch((e) => {
      workerPromise = null; // 初始化失败允许下次重试
      throw e;
    });
  }
  return workerPromise;
}

chrome.runtime.onMessage.addListener((msg) => {
  if (!msg || msg.type !== 'cx-ocr-run' || typeof msg.image !== 'string') return;
  (async () => {
    try {
      const worker = await getWorker();
      const r = await worker.recognize(msg.image);
      const text = (r && r.data && r.data.text) || '';
      try { chrome.runtime.sendMessage({ type: 'cx-ocr-done', id: msg.id, text }); } catch (e) {}
    } catch (e) {
      try {
        chrome.runtime.sendMessage({
          type: 'cx-ocr-done',
          id: msg.id,
          err: String((e && e.message) || e)
        });
      } catch (e2) {}
    }
  })();
});
