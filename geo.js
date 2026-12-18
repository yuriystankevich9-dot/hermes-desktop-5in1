(() => {
  const card = document.querySelector('.k.vpn');
  const cr = card.getBoundingClientRect();
  const p = el => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { l: +(r.left - cr.left).toFixed(1), t: +(r.top - cr.top).toFixed(1),
             w: +r.width.toFixed(1), h: +r.height.toFixed(1),
             fromBottom: +(cr.bottom - r.bottom).toFixed(1) };
  };
  const knobs = Array.from(card.querySelectorAll('.ruchka'));
  return {
    cardW: +cr.width.toFixed(1), cardH: +cr.height.toFixed(1),
    pode: card.style.getPropertyValue('--podem-ruchek'),
    knobs: knobs.map(k => ({ cls: k.className, rect: p(k), inlineLeft: k.style.left })),
    stripes: p(card.querySelector('.vpn-stripes')),
    circle: p(card.querySelector('.vpn-stripes b'))
  };
})()