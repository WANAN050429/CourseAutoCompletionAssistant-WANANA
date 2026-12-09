// 学习通刷课助手 · 视频页防限速（MAIN world，document_start，先于播放器脚本执行）
// 做法与可用的同类扩展一致：让页面无法注册 ratechange/seeked/seeking 监听，
// 播放器因此无法感知/回退倍速。只影响页面主世界；扩展自身在隔离世界，事件监听不受影响。
(function () {
  'use strict';
  try {
    const proto = HTMLMediaElement.prototype;
    const rawAdd = proto.addEventListener;
    proto.addEventListener = function (type, listener, options) {
      if (type === 'ratechange' || type === 'seeked' || type === 'seeking') return;
      return rawAdd.call(this, type, listener, options);
    };
    ['onratechange', 'onseeked', 'onseeking'].forEach((prop) => {
      try {
        Object.defineProperty(proto, prop, {
          configurable: true,
          enumerable: true,
          get() { return null; },
          set() {}
        });
      } catch (e) {}
    });
  } catch (e) {}
})();
