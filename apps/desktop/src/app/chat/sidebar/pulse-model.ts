export type Signal = {
  model: string
  status: string
  provider?: string
  detail?: string
  start?: number
  gpu?: string
  local?: boolean
}
export const defaults = ['Astra', 'Sol', 'Luna']
const order = [
  'idle',
  'unloaded',
  'available',
  'unknown',
  'sleep',
  'loaded',
  'todo',
  'ready',
  'background',
  'running',
  'working',
  'loading',
  'tool',
  'stalled',
  'needs-input',
  'triage',
  'blocked',
  'failed'
]
export function combine(current: string, signals: Signal[], provider = '') {
  type Row = Signal & { name: string; key: string; lines: Signal[]; selected: boolean }
  const map = new Map<string, Row>()
  const all: Signal[] = [
    ...defaults.map(model => ({ model, status: 'idle' })),
    ...signals,
    { model: current, provider, status: 'idle' }
  ]
  for (const row of all) {
    if (!row.model) continue
    const candidates = signals.filter(s => s.provider && s.model === row.model)
    const providers = new Set(candidates.map(s => s.provider?.toLowerCase()))
    const route =
      row.provider?.toLowerCase() || (providers.size === 1 ? candidates[0]?.provider?.toLowerCase() : '') || ''
    const local = candidates.some(s => s.local && s.provider?.toLowerCase() === route)
    const alias = !local && row.model.match(/^(?:.*\/)?gpt-\d+(?:\.\d+)?-(astra|sol|luna)$/i)?.[1]?.toLowerCase()
    const name = alias ? alias[0].toUpperCase() + alias.slice(1) : row.model
    const key = !local && defaults.includes(name) ? name : JSON.stringify([route, name])
    const prev = map.get(key),
      lines = prev?.lines ?? []
    if (row.status !== 'idle') lines.push(row)
    const top = !prev || order.indexOf(row.status) >= order.indexOf(prev.status) ? row : prev
    map.set(key, {
      ...top,
      key,
      name,
      lines,
      provider: route,
      local: local || !!row.local,
      gpu: row.gpu || prev?.gpu,
      selected: row === all.at(-1)
    })
  }
  return [...map.values()]
}
