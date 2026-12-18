(() => {
  const v = document.getElementById('v');
  const cards = [...v.children].map(c => {
    const r = c.getBoundingClientRect();
    return {cls: c.className, t: +r.top.toFixed(1), h: +r.height.toFixed(1)};
  });
  return {
    sh: v.scrollHeight, ch: window.innerHeight,
    vPadB: getComputedStyle(v).paddingBottom,
    lastCardBottom: cards.length ? +(cards[cards.length-1].t + cards[cards.length-1].h).toFixed(1) : null,
    cards
  };
})()