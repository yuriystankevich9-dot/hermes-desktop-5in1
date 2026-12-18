(() => {
  const sps = [...document.querySelectorAll('.vent-kol .spid')].map(s => {
    const r = s.querySelector('canvas').getBoundingClientRect();
    return {d: +Math.min(r.width, r.height).toFixed(2), l: +r.left.toFixed(1), t: +r.top.toFixed(1)};
  });
  const vent = document.querySelector('.k.ventilyatory');
  const knobs = vent ? [...vent.querySelectorAll('.ruchka, .tumbler, .razem')].map(k => {
    const r = k.getBoundingClientRect();
    return {cls: k.className, l: +r.left.toFixed(1), t: +r.top.toFixed(1), r: +r.right.toFixed(1), b: +r.bottom.toFixed(1)};
  }) : [];
  const v = document.getElementById('v');
  return {
    vid: document.documentElement.dataset.vid,
    cell: getComputedStyle(document.documentElement).getPropertyValue('--spid-cell').trim(),
    sh: v.scrollHeight, ch: window.innerHeight,
    ventH: vent ? +vent.getBoundingClientRect().height.toFixed(1) : null,
    n: sps.length, sps, knobs
  };
})()