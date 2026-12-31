/* 克隆站补丁：无 token 直接打开/刷新 #/login 时，源站前端只在路由「变化」时派发 tuce:app-ready，
   路由不变导致启动遮罩（#startup-loader）永不消失（12s 后变成「加载时间较长」+ 重新加载）。
   这里在应用根节点已渲染后直接移除遮罩（只影响遮罩层，不动业务逻辑）。*/
(function () {
  var tries = 0;
  var timer = setInterval(function () {
    tries++; window.__bootfixTries = tries;
    var l = document.getElementById('startup-loader');
    if (!l) { clearInterval(timer); return; }
    var appReady = document.querySelector('.app-theme-root') || document.querySelector('.login-shell');
    if (appReady && tries > 3) {
      window.dispatchEvent(new Event('tuce:app-ready'));
      l.classList.add('leaving');
      setTimeout(function () { try { l.remove(); } catch (e) {} }, 450);
      clearInterval(timer);
    }
    if (tries > 80) clearInterval(timer);
  }, 250);
})();
