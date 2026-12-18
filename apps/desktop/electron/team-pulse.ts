import { DatabaseSync } from 'node:sqlite'
import { join } from 'node:path'
import { existsSync } from 'node:fs'
export function pulseBoard(home: string) {
  const file = join(home, 'kanban', 'boards', 'photo-team', 'kanban.db')
  if (!existsSync(file)) return []
  const db = new DatabaseSync(file, { readOnly: true, allowExtension: false })
  try {
    return db
      .prepare(
        `SELECT coalesce(nullif(model_override,''),'Kanban') AS model,t.status AS status,
   substr(t.title,1,100) AS detail, r.started_at*1000 AS start FROM tasks t LEFT JOIN task_runs r ON r.id=t.current_run_id
   WHERE t.status IN ('running','ready','todo','blocked','triage') ORDER BY t.status='running' DESC LIMIT 100`
      )
      .all()
  } finally {
    db.close()
  }
}
import { readFileSync, statSync } from 'node:fs'
import { execFile } from 'node:child_process'
import { parse } from 'yaml'
type Source = { provider: string; base: string; port: string }
type Entry = { model: string; provider: string; status: string; local: true; gpu?: string; detail: string }
const last = new Map<string, Entry[]>()
let cache: Promise<Entry[]> | undefined,
  expires = 0,
  hardwareUntil = 0,
  configTime = '',
  sources: Source[] = []
let cards = new Map<string, string>(),
  bindings = new Map<string, string[]>()
function endpoints(home: string) {
  const file = join(home, 'config.yaml'),
    stamp = file + statSync(file).mtimeMs
  if (configTime === stamp) return sources
  const cfg = parse(readFileSync(file, 'utf8'), { logLevel: 'silent' })
  const out: Source[] = []
  for (const [provider, v] of Object.entries<any>(cfg.providers ?? {}))
    try {
      const url = new URL(v.api || v.base_url)
      if (
        url.protocol !== 'http:' ||
        !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
        !url.port ||
        url.username ||
        url.password ||
        url.search ||
        url.hash
      )
        continue
      const path = url.pathname.replace(/\/$/, '') || '/v1'
      if (!path.endsWith('/v1')) continue
      out.push({ provider, base: url.origin + path, port: url.port })
    } catch {
      continue
    }
  configTime = stamp
  sources = out.slice(0, 32)
  last.clear()
  return sources
}
async function readApi(url: string) {
  const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(1400) })
  if (!res.ok || !res.body) throw Error('offline')
  const reader = res.body.getReader(),
    parts: Uint8Array[] = []
  let size = 0
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      if ((size += value.length) > 2097152) throw Error('limit')
      parts.push(value)
    }
  } finally {
    await reader.cancel()
  }
  return JSON.parse(Buffer.concat(parts).toString())
}
function command(file: string, args: string[]): Promise<string> {
  return new Promise(resolve =>
    execFile(
      join(process.env.SystemRoot || 'C:/Windows', 'System32', file),
      args,
      { windowsHide: true, timeout: 4000, maxBuffer: 2097152 },
      (err, out) => resolve(err ? '' : String(out))
    )
  )
}
async function hardware(active: boolean) {
  if (Date.now() < hardwareUntil) return
  hardwareUntil = Date.now() + (active ? 12000 : 30000)
  const query = (what: string) => command('nvidia-smi.exe', ['--query-' + what, '--format=csv,noheader'])
  const [inventory, apps, net, engines] = await Promise.all([
    query('gpu=index,uuid,name'),
    active ? query('compute-apps=pid,gpu_uuid') : '',
    active ? command('netstat.exe', ['-ano', '-p', 'tcp']) : '',
    active
      ? command('WindowsPowerShell/v1.0/powershell.exe', [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          `Get-CimInstance Win32_Process -Filter "Name='basalt.exe'" | ForEach-Object { if($_.CommandLine -match '([^"\\\\/]+[.]basalt)'){ Write-Output ("{0}|{1}" -f $_.ProcessId,$Matches[1]) } }`
        ])
      : ''
  ])
  const names = new Map<string, string>(),
    next = new Map<string, string[]>(),
    owners = new Map<string, string[]>()
  for (const line of inventory.trim().split(/\r?\n/)) {
    const [i, id, n] = line.split(/,\s*/)
    if (n) {
      const name = n.replace(/^NVIDIA (GeForce )?(RTX )?/, '')
      names.set(i, name)
      names.set(id, name)
    }
  }
  for (const line of apps.trim().split(/\r?\n/)) {
    const [pid, id] = line.split(/,\s*/)
    if (names.has(id)) owners.set(pid, [...new Set([...(owners.get(pid) || []), names.get(id)!])])
  }
  for (const line of net.split(/\r?\n/)) {
    const fields = line.trim().split(/\s+/)
    if (fields[3] === 'LISTENING' && owners.has(fields[4]))
      next.set('port:' + fields[1].split(':').pop(), owners.get(fields[4])!)
  }
  const seen = new Set<string>()
  for (const line of engines.split(/\r?\n/)) {
    const [pid, file] = line.split('|')
    if (file && owners.has(pid)) {
      const k = file.toLowerCase()
      if (seen.has(k)) next.delete(k)
      else next.set(k, owners.get(pid)!)
      seen.add(k)
    }
  }
  cards = names
  bindings = next
}
export function stateOf(item: any, stats: any) {
  const value = String(item.status?.value ?? item.status ?? '').toLowerCase()
  if (item.asleep) return 'sleep'
  if (['loading', 'starting', 'initializing'].includes(value)) return 'loading'
  if (['error', 'failed'].includes(value)) return 'failed'
  if (['unloaded', 'stopped'].includes(value)) return 'unloaded'
  if (stats?.model === item.id && stats?.concurrency?.running > 0) return 'working'
  return value === 'loaded' || item.loaded === true ? 'loaded' : 'available'
}
async function discover(home: string) {
  const targets = endpoints(home)
  let preset: any = {}
  try {
    preset = JSON.parse(readFileSync('B:/Basalt/hermes-models.json', 'utf8').replace(/^\uFEFF/, ''))
  } catch {}
  const results = await Promise.all(
    targets.map(async s => {
      try {
        const body = await readApi(s.base + '/models')
        if (!Array.isArray(body.data)) throw Error()
        const data = body.data
          .filter((x: any) => typeof x?.id === 'string' && x.id.length > 0 && x.id.length <= 512)
          .slice(0, 128)
        const basalt = data.some((x: any) => x.owned_by === 'basalt')
        const stats =
          basalt && data.some((x: any) => x.status?.value === 'loaded')
            ? await readApi(s.base + '/status').catch(() => null)
            : null
        return { s, data, stats, basalt }
      } catch {
        return { s, data: null, stats: null, basalt: false }
      }
    })
  )
  const active = results.some(r =>
    r.data?.some((x: any) => !['unloaded', 'failed', 'sleep'].includes(stateOf(x, r.stats)))
  )
  if (active && !wasActive) hardwareUntil = 0
  wasActive = active
  await hardware(active)
  return results.flatMap(({ s, data, stats, basalt }) => {
    if (!data)
      return (last.get(s.provider) ?? []).map(row => ({
        ...row,
        status: 'unknown',
        gpu: undefined,
        detail: s.provider + ' · нет связи'
      }))
    const rows: Entry[] = data.map((x: any) => {
      const status = stateOf(x, stats)
      const spec =
        basalt && String(preset.server?.port ?? 8080) === s.port && Array.isArray(preset.models)
          ? preset.models.find((m: any) => m.alias === x.id)
          : null
      const file = String(spec?.model || '')
        .split(/[\\/]/)
        .pop()!
        .toLowerCase()
      const actual = ['unloaded', 'failed', 'sleep'].includes(status)
        ? null
        : file
          ? bindings.get(file)
          : data.length === 1
            ? bindings.get('port:' + s.port)
            : null
      const planned = String(spec?.gpu ?? '')
        .split(',')
        .filter(Boolean)
        .map(i => cards.get(i.trim()) || 'GPU ' + i)
        .join(' + ')
      const gpu = actual?.join(' + ') || (planned ? '→ ' + planned : '')
      return {
        provider: s.provider,
        model: x.id,
        status,
        local: true,
        gpu,
        detail:
          `${s.provider} :${s.port}` +
          (actual ? ' · GPU процесса: ' + gpu : planned ? ' · По настройкам: ' + planned : ' · GPU не определена')
      }
    })
    last.set(s.provider, rows)
    return rows
  })
}
let wasActive = false
export async function pulseSnapshot(home: string) {
  if (!cache || Date.now() >= expires) {
    expires = Infinity
    cache = discover(home)
      .catch(() => [])
      .finally(() => {
        expires = Date.now() + 2500
      })
  }
  let board: any[] = []
  try {
    board = pulseBoard(home)
  } catch {
    board = [{ model: 'Kanban', status: 'unknown' }]
  }
  return [...(await cache), ...board]
}
