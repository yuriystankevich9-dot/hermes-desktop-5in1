(() => {
  const card = document.querySelector('.k.vpn');
  if (!card) return {err: 'no vpn card'};
  const cr = card.getBoundingClientRect();
  const knobs = Array.from(card.querySelectorAll('.ruchka')).map(el => el.getBoundingClientRect());
  const s = card.querySelector('.vpn-stripes').getBoundingClientRect();
  if (knobs.length < 2) return {err: 'knobs<2', n: knobs.length};
  const midKnobX = (knobs[0].left + knobs[0].width/2 + knobs[1].left + knobs[1].width/2) / 2;
  const knobCY = knobs[0].top + knobs[0].height/2;
  const sCY = s.top + s.height/2;
  const sCX = s.left + s.width/2;
  return {
    midKnobX: +midKnobX.toFixed(1), stripesCX: +sCX.toFixed(1), dx: +(sCX-midKnobX).toFixed(2),
    knobCY: +knobCY.toFixed(1), stripesCY: +sCY.toFixed(1), dy: +(sCY-knobCY).toFixed(2),
    gapL: +(s.left - (knobs[0].left+knobs[0].width)).toFixed(1),
    gapR: +(knobs[1].left - s.right).toFixed(1),
    inline: {left: card.querySelector('.vpn-stripes').style.left, bottom: card.querySelector('.vpn-stripes').style.bottom}
  };
})()