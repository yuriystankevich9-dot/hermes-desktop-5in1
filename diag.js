(() => {
  const v = document.getElementById('v');
  return {
    vid: document.documentElement.dataset.vid,
    cards: Array.from(document.querySelectorAll('#v .k')).map(k => k.className + ' | ' + (k.querySelector('h2') ? k.querySelector('h2').textContent : '')),
    vlen: v ? v.innerHTML.length : 0
  };
})()