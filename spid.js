(() => {
  const sp = [...document.querySelectorAll('.vent-kol .spid')];
  const col = document.querySelector('.stolbets.vent');
  const cards = sp.map(s => {
    const c = s.querySelector('canvas');
    const r = c.getBoundingClientRect();
    return {w: +r.width.toFixed(1), h: +r.height.toFixed(1), diam: +Math.min(r.width, r.height).toFixed(1)};
  });
  const vk = document.querySelector('.vent-kol');
  return {
    vid: document.documentElement.dataset.vid,
    colW: col ? +col.getBoundingClientRect().width.toFixed(1) : null,
    vkCols: vk ? getComputedStyle(vk).gridTemplateColumns : null,
    vkDisplay: vk ? getComputedStyle(vk).display : null,
    n: sp.length, cards
  };
})()