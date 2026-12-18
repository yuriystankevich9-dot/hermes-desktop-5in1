(() => {
  const sps = [...document.querySelectorAll('.vent-kol .spid')].map(s => {
    const r = s.querySelector('canvas').getBoundingClientRect();
    return {d: +Math.min(r.width, r.height).toFixed(1), l: +r.left.toFixed(1), t: +r.top.toFixed(1)};
  });
  return {
    vid: document.documentElement.dataset.vid,
    cell: getComputedStyle(document.documentElement).getPropertyValue('--spid-cell').trim(),
    n: sps.length, sps
  };
})()