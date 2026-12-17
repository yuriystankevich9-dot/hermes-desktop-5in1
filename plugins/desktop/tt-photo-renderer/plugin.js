import { MessageTextContent, TRANSCRIPT_DIRECTIVE_AREA } from '@hermes/plugin-sdk';
import { jsx, jsxs } from 'react/jsx-runtime';

const output = 'B:/TT foto+video/outputs/';
const order = [['zimage', 'Z-Image Turbo'], ['krea2', 'Krea 2 Turbo'], ['qwen', 'Qwen-Image-2.1 Turbo']];
const image = /^trio_[0-9]{8}_[0-9]{6}_(zimage|krea2|qwen)_[0-9]{5}_\.(?:png|jpg)$/;
const legacy = /^trio_strip_[0-9]{8}_[0-9]{6}\.png$/;

export function renderResult({ attrs }) {
  const files = typeof attrs?.files === 'string'
    ? [...new Set(attrs.files.split(',').filter(f => !/[\r\n]/.test(f)))] : [];
  const photos = files.flatMap(file => {
    const match = image.exec(file);
    return match ? [{ file, model: match[1] }] : [];
  });
  if (!photos.length) {
    const strip = files.find(f => legacy.test(f));
    return strip ? jsx(MessageTextContent, { text: `MEDIA:${output}${strip}` })
      : jsx('p', { children: 'Файлы результата не найдены.' });
  }
  const rows = order.map(([model, label]) => ({label, items: photos.filter(x => x.model === model).slice(0, 3)}));
  const columns = photos.some(x => x.file.endsWith('.jpg')) ? 3 : Math.max(...rows.map(row => row.items.length));
  return jsx('div', {
    role: 'group', 'aria-label': 'Результаты фото-режима',
    style: { display: 'grid', gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap: '10px', width: '100%', minWidth: 0 },
    children: rows.flatMap(({label, items}) => Array.from({length: columns}, (_, i) => {
      const item = items[i];
      const caption = `${label} · ${i + 1}`;
      return jsxs('figure', {
        style: { margin: 0, minWidth: 0, overflowWrap: 'anywhere' },
        children: [
          item ? jsx(MessageTextContent, { text: `MEDIA:${output}${item.file}` })
            : jsx('div', { style: { aspectRatio: '1 / 1', border: '1px solid var(--ui-stroke-secondary)', display: 'grid', placeItems: 'center' }, children: 'Нет файла' }),
          jsx('figcaption', { style: { marginTop: '4px', fontSize: '0.8rem', color: 'var(--ui-text-secondary)' }, children: caption }),
        ],
      }, item?.file ?? caption);
    })),
  });
}

export default {
  id: 'tt-photo-renderer',
  name: 'Результаты фото-режима',
  register(ctx) {
    ctx.register({ id: 'result', area: TRANSCRIPT_DIRECTIVE_AREA,
      data: { name: 'tt-photo-result', render: renderResult } });
  },
};
