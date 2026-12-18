(() => {
  const sps = [...document.querySelectorAll('.vent-kol .spid')].map(s => {
    const r = s.querySelector('canvas').getBoundingClientRect();
    return {d: +Math.min(r.width, r.height).toFixed(2), cx: +(r.left + r.width/2).toFixed(1), cy: +(r.top + r.height/2).toFixed(1)};
  });
  const vk = document.querySelector('.vent-kol');
  const vkr = vk.getBoundingClientRect();
  return {
    vid: document.documentElement.dataset.vid,
    cell: getComputedStyle(document.documentElement).getPropertyValue('--spid-cell').trim(),
    classEkv: document.documentElement.classList.contains('spid-ekivalent'),
    sh: document.getElementById('v').scrollHeight, ch: window.innerHeight,
    vkCx: +(vkr.left + vkr.width/2).toFixed(1),
    n: sps.length, sps
  };
})()