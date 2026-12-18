import { useEffect, useState } from 'react'
import { $currentModel, $currentProvider, $sessions } from '@/store/session'
import { $sessionStates } from '@/store/session-states'
import { $sessionDotStateById } from '@/store/session-dot-state'
import { defaults, combine, type Signal } from './pulse-model'
import { useI18n } from '@/i18n'

const labels: Record<string, string> = {
  idle: 'Свободна',
  working: 'Думает',
  loading: 'Загружается',
  loaded: 'Загружена',
  unloaded: 'Выгружена',
  sleep: 'Сон',
  available: 'Доступна',
  failed: 'Ошибка',
  tool: 'Действие',
  background: 'В фоне',
  running: 'Задание',
  stalled: 'Тишина',
  'needs-input': 'Ждёт вас',
  todo: 'В очереди',
  ready: 'На старте',
  blocked: 'Блокировка',
  triage: 'Проверка',
  unknown: 'Нет связи'
}
const labelsEn: Record<string, string> = {
  idle: 'Idle', working: 'Thinking', loading: 'Loading', loaded: 'Loaded', unloaded: 'Unloaded',
  sleep: 'Sleep', available: 'Available', failed: 'Error', tool: 'Tool call', background: 'Background',
  running: 'Task', stalled: 'Silence', 'needs-input': 'Waiting for you', todo: 'Queued',
  ready: 'At start', blocked: 'Blocked', triage: 'Checking', unknown: 'No link'
}
const TXT = {
  ru: { labels, chat: 'Чат', sec: ' с', pin: 'Закрепить', auto: 'Авто', hide: 'Скрыть', models: 'Модели · ',
    done: 'Готово', activity: 'Активность моделей', height: 'Высота индикатора', manage: 'Управление моделями',
    close: 'Закрыть сведения', hint: 'Авто — выбранные, загруженные и активные. Стрелка → означает назначение в настройках.' },
  en: { labels: labelsEn, chat: 'Chat', sec: ' s', pin: 'Pin', auto: 'Auto', hide: 'Hide', models: 'Models · ',
    done: 'Done', activity: 'Model activity', height: 'Indicator height', manage: 'Manage models',
    close: 'Close details', hint: 'Auto — selected, loaded and active. The → arrow marks assignment in settings.' }
}
function tone(s: string) {
  if (['blocked', 'triage', 'unknown', 'failed'].includes(s)) return '#ec6576'
  if (['needs-input', 'stalled'].includes(s)) return '#e59b29'
  if (['working', 'running'].includes(s)) return '#1eb888'
  if (s === 'loading') return '#dca23e'
  if (s === 'loaded') return '#43b7b3'
  if (['available', 'sleep', 'unloaded'].includes(s)) return 'var(--dt-muted-foreground)'
  if (s === 'tool' || s === 'background') return '#459ee8'
  return s === 'idle' ? 'var(--dt-muted-foreground)' : '#a484e8'
}
function snapshot(board: Signal[], chat: string) {
  const dots = $sessionDotStateById.get(),
    seen = new Set<string>(),
    signals: Signal[] = []
  for (const [id, s] of Object.entries($sessionStates.get())) {
    if (!s) continue
    const key = s.storedSessionId || id
    const status = s.needsInput
      ? 'needs-input'
      : dots[key] === 'stalled'
        ? 'stalled'
        : s.busy || s.turnLive || s.awaitingResponse
          ? 'working'
          : dots[key]
    if (!status || ['draft', 'unread', 'idle'].includes(status) || !s.model) continue
    seen.add(key)
    const part = s.messages
      .at(-1)
      ?.parts.findLast(p => p.type === 'tool-call' && !p.completedAt && !p.interrupted && p.result === undefined)
    const tool = part?.type === 'tool-call' ? part.toolName : ''
    signals.push({
      model: s.model,
      provider: s.provider || undefined,
      status: tool && status === 'working' ? 'tool' : status,
      start: s.turnStartedAt || undefined,
      detail: [s.provider, tool].filter(Boolean).join(' · ')
    })
  }
  for (const s of $sessions.get()) {
    const status = dots[s.id]
    if (!seen.has(s.id) && s.model && status && !['idle', 'unread', 'draft'].includes(status))
      signals.push({ model: s.model, status, detail: s.title || chat })
  }
  return combine($currentModel.get(), board.concat(signals), $currentProvider.get())
}
const pref = 'team-pulse.height.3'
const clamp = (n: number) => Math.min(800, Math.max(94, n))
export function TeamPulse() {
  const { locale } = useI18n()
  const T = TXT[locale === 'en' ? 'en' : 'ru']
  const [height, setHeight] = useState(() => clamp(Number(localStorage.getItem(pref)) || 230))
  const [rows, setRows] = useState(() => snapshot([], T.chat)),
    [open, select] = useState('')
  useEffect(() => {
    let off = false,
      timer = 0
    const tick = async () => {
      const api = (window as unknown as { hermesDesktop?: { teamPulse?: () => Promise<Signal[] | null> } })
        .hermesDesktop
      let board: Signal[] | null = []
      try {
        if (api?.teamPulse) board = await api.teamPulse()
      } catch {
        board = null
      }
      if (off) return
      setRows(snapshot(board ?? [{ model: 'Kanban', status: 'unknown' }], T.chat))
      timer = window.setTimeout(tick, 1000)
    }
    void tick()
    return () => {
      off = true
      clearTimeout(timer)
    }
  }, [])
  const resize = (n: number) => {
    setHeight(clamp(n))
    localStorage.setItem(pref, String(clamp(n)))
  }
  type Item = (typeof rows)[number]
  const [manage, setManage] = useState(false)
  type Pref = { mode: string; model: string; provider?: string }
  const [prefs, save] = useState<Record<string, Pref>>(() => {
    try {
      return JSON.parse(localStorage.getItem('pulse.prefs.2') || '{}') ?? {}
    } catch {
      return {}
    }
  })
  const mode = (key: string) => prefs[key]?.mode ?? (defaults.includes(key) ? 'pin' : 'auto')
  const set = (r: Item, value: string) => {
    const next = { ...prefs, [r.key]: { mode: value, model: r.name, provider: r.provider } }
    save(next)
    localStorage.setItem('pulse.prefs.2', JSON.stringify(next))
  }
  const list = [...rows]
  for (const [key, p] of Object.entries(prefs))
    if (p.mode !== 'auto' && !list.some(r => r.key === key))
      list.push({
        key,
        name: p.model,
        model: p.model,
        provider: p.provider,
        status: 'unknown',
        selected: false,
        lines: []
      })
  const shown = list.filter(
    r =>
      mode(r.key) !== 'hide' &&
      (mode(r.key) === 'pin' ||
        r.selected ||
        !['idle', 'unloaded', 'available', 'sleep', 'unknown'].includes(r.status) ||
        r.lines.some(l => !l.local))
  )
  const people = shown.filter(r => defaults.includes(r.key)),
    others = shown
      .filter(r => !defaults.includes(r.key))
      .sort((a, b) => Number(mode(b.key) === 'pin') - Number(mode(a.key) === 'pin'))
  const active = list.find(r => r.key === open)
  const label = (s: Signal) => T.labels[s.status] || s.status
  const time = (s: Signal) => (s.start ? ` · ${Math.max(0, Math.floor((Date.now() - s.start) / 1000))}${T.sec}` : '')
  const options = (r: Item) => (
    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
      {[
        ['pin', T.pin],
        ['auto', T.auto],
        ['hide', T.hide]
      ].map(([value, text]) => (
        <button
          key={value}
          aria-pressed={mode(r.key) === value}
          onClick={() => set(r, value)}
          style={{
            padding: '2px 6px',
            borderRadius: 5,
            fontSize: 11,
            background: mode(r.key) === value ? 'var(--dt-foreground)' : 'transparent',
            color: mode(r.key) === value ? 'var(--dt-background)' : 'inherit',
            border: '1px solid var(--dt-border)'
          }}
        >
          {text}
        </button>
      ))}
    </div>
  )
  const cell = (r: Item) => {
    const color = tone(r.status)
    const meta = [r.provider, r.gpu].filter(Boolean).join(' · ')
    return <button type="button" key={r.key} data-pulse-card={r.name}
      title={[r.model,meta,label(r)].filter(Boolean).join(' · ')} aria-expanded={r.key === open}
      onClick={() => {setManage(false); select(r.key === open ? '' : r.key)}}
      className="flex w-full min-w-0 items-center text-left hover:brightness-95 focus-visible:ring-2"
      style={{gap:12,padding:'9px 10px',minHeight:59,borderRadius:'var(--portal-sidebar-agent-radius,11px)',
        border:'1px solid color-mix(in srgb, var(--portal-raw-blue,#0000f2) 47%, var(--dt-card))', background:'var(--dt-card)',boxShadow:'var(--portal-sidebar-agent-shadow)'}}>
      <span aria-hidden className={['working','running','tool','loading'].includes(r.status)?'motion-safe:animate-pulse':''} style={{display:'grid',placeItems:'center',flexShrink:0,width:32,height:32,borderRadius:'50%',fontSize:14,fontWeight:600,background:color,color:color.startsWith('var')?'var(--dt-background)':['#e59b29','#dca23e'].includes(color)?'#1a1206':'#fff'}}>
        {r.name.slice(0,1).toUpperCase()}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate" style={{fontSize:14,fontWeight:600,lineHeight:'20px'}}>{r.name}</span>
        <span className="block text-muted-foreground" style={{fontSize:12,lineHeight:'17px'}}>{label(r)}{time(r)}</span>
        {meta && !defaults.includes(r.key) && <span className="block truncate text-muted-foreground" style={{fontSize:11}}>{meta}</span>}
      </span>
    </button>
  }
  return (
    <section
      aria-label={T.activity}
      data-team-pulse="3"
      className="shrink-0 text-foreground"
      style={{ alignSelf:'stretch', minWidth:0, minHeight:0, maxHeight:`min(45%, ${height}px)`, overflowY: 'auto', fontSize: 12 }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          position: 'sticky',
          top: 0,
          zIndex: 1,
          background: 'var(--portal-sidebar-background,var(--dt-card))'
        }}
      >
        <div style={{ flex: 1 }}>
          {' '}
          <div
            role="separator"
            aria-label={T.height}
            aria-orientation="horizontal"
            aria-valuenow={height}
            aria-valuemin={94}
            aria-valuemax={800}
            tabIndex={0}
            style={{ height: 9, cursor: 'ns-resize', touchAction: 'none', display: 'grid', placeItems: 'center' }}
            onDoubleClick={() => resize(230)}
            onKeyDown={e => {
              if (['ArrowUp', 'ArrowDown'].includes(e.key)) {
                e.preventDefault()
                resize(height + (e.key === 'ArrowUp' ? 6 : -6))
              }
            }}
            onPointerDown={e => {
              e.currentTarget.setPointerCapture(e.pointerId)
              e.currentTarget.dataset.origin = String(height + e.clientY)
            }}
            onPointerMove={e => {
              if (e.currentTarget.hasPointerCapture(e.pointerId))
                resize(Number(e.currentTarget.dataset.origin) - e.clientY)
            }}
          >
            <span
              style={{ width: 38, height: 3, borderRadius: 4, background: 'var(--dt-muted-foreground)', opacity: 0.46 }}
            />
          </div>
        </div>
        <button
          style={{ padding: '3px 6px' }}
          aria-expanded={manage}
          aria-label={T.manage}
          onClick={() => {
            select('')
            setManage(!manage)
          }}
        >
          {manage ? T.done : T.models + list.length + ' ☰'}
        </button>
      </div>
      {manage && (
        <div className="bg-card rounded-lg border p-2" style={{ maxHeight: 255, overflowY: 'auto' }}>
          <div className="text-muted-foreground">
            {T.hint}
          </div>
          {list.map(r => (
            <div
              key={r.key}
              style={{ padding: '6px 0', borderTop: '1px solid var(--dt-border)', overflowWrap: 'anywhere' }}
            >
              <strong>{r.name}</strong>
              <div style={{ marginBottom: 4 }}>{[r.provider, r.gpu, label(r)].filter(Boolean).join(' · ')}</div>
              {options(r)}
            </div>
          ))}
        </div>
      )}
      {active && (
        <div
          className="bg-card rounded-lg border p-2"
          style={{ overflowWrap: 'anywhere', maxHeight: 165, overflowY: 'auto' }}
        >
          <button aria-label={T.close} style={{ float: 'right', padding: '0 6px' }} onClick={() => select('')}>
            ×
          </button>
          <strong>{active.model}</strong>
          {active.lines.map((s, i) => (
            <div key={i}>
              {label(s)}
              {s.detail ? ' · ' + s.detail : ''}
              {time(s)}
            </div>
          ))}
          {!active.lines.length && <div>{label(active)}</div>}
          {options(active)}
        </div>
      )}
      {shown.length > 0 && <div style={{display:'flex',flexDirection:'column',gap:7,padding:'3px 2px'}}>{[...people,...others].map(cell)}</div>}
    </section>
  )
}
