(() => new Promise(res => {
  const t0 = Date.now();
  (function poll(){
    if (typeof poslednie !== 'undefined' && poslednie && poslednie.sistema) return res('ready');
    if (Date.now() - t0 > 15000) return res('timeout');
    setTimeout(poll, 250);
  })();
})()()