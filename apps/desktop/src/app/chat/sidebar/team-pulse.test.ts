import { expect, it } from 'vitest'
import { combine } from './pulse-model'
it('separates local models, queue, background and live turns', () => {
  const rows = combine('Qwen 4', [
    { model: 'gpt-6.3-astra', status: 'background' },
    { model: 'gpt-6.3-astra', status: 'working' },
    { model: 'Qwen 4', status: 'working' },
    { model: 'llama-local', status: 'needs-input' },
    { model: 'gpt-6-luna', status: 'todo' }
  ])
  expect(rows.map(r => [r.name, r.status])).toEqual([
    ['Astra', 'working'],
    ['Sol', 'idle'],
    ['Luna', 'todo'],
    ['Qwen 4', 'working'],
    ['llama-local', 'needs-input']
  ])
  expect(combine('Qwen 4', []).at(-1)?.status).toBe('idle')
})
it('splits identical names by provider and keeps residency separate from turns', () => {
  const rows = combine(
    'Same',
    [
      { model: 'Same', provider: 'a', status: 'loaded', gpu: '5070 Ti' },
      { model: 'Same', provider: 'b', status: 'loaded', gpu: '5090' },
      { model: 'Same', provider: 'b', status: 'tool' }
    ],
    'b'
  )
  expect(rows.slice(3).map(r => [r.provider, r.status, r.gpu])).toEqual([
    ['a', 'loaded', '5070 Ti'],
    ['b', 'tool', '5090']
  ])
})
it('does not infer work from residency, or assign ambiguous turns to a GPU', () => {
  const rows = combine('', [
    { model: 'X', provider: 'a', status: 'loading' },
    { model: 'X', provider: 'b', status: 'unloaded' },
    { model: 'X', status: 'working' }
  ])
  expect(rows.slice(3).map(r => r.status)).toEqual(['loading', 'unloaded', 'working'])
})
