(() => {
  const card = document.querySelector('#v > .stolbets.vent > .k') || document.querySelector('.k.vent');
  const vk = document.querySelector('.vent-kol');
  const sp = document.querySelector('.vent-kol .spid');
  const cs = card ? getComputedStyle(card) : null;
  const r = el => { const b = el.getBoundingClientRect(); return {l:+b.left.toFixed(1), t:+b.top.toFixed(1), w:+b.width.toFixed(1), h:+b.height.toFixed(1)}; };
  return {
    win: {w: window.innerWidth, h: window.innerHeight},
    card: card ? {rect: r(card), padL: cs.paddingLeft, padB: cs.paddingBottom, border: cs.borderWidth} : null,
    vk: vk ? r(vk) : null,
    spid: sp ? {rect: r(sp), clientW: sp.clientWidth, clientH: sp.clientHeight} : null,
    spidScale: sp ? getComputedStyle(sp).transform : null
  };
})()