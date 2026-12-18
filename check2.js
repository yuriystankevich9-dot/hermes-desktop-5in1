(() => {
  const card = document.querySelector('.k.vpn');
  const cr = card.getBoundingClientRect();
  const knobs = Array.from(card.querySelectorAll('.ruchka')).map(el => el.getBoundingClientRect());
  const s = card.querySelector('.vpn-stripes').getBoundingClientRect();
  const midKnobX = (knobs[0].left + knobs[0].width/2 + knobs[1].left + knobs[1].width/2) / 2;
  return {
    dx: +((s.left+s.width/2) - midKnobX).toFixed(2),
    dy: +((s.top+s.height/2) - (knobs[0].top+knobs[0].height/2)).toFixed(2),
    gapL: +(s.left - (knobs[0].left+knobs[0].width)).toFixed(1),
    gapR: +(knobs[1].left - s.right).toFixed(1)
  };
})()