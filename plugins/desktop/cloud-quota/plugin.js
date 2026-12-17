import { host, Popover, PopoverContent, PopoverTrigger, usePluginI18n, useQuery, useQueryClient, useValue } from '@hermes/plugin-sdk'
import { useEffect } from 'react'
import { jsx } from 'react/jsx-runtime'

const id = 'cloud-quota'
const names = { 'xai-oauth': 'Grok', 'openai-codex': 'Codex' }
const secondary = 'var(--ui-text-secondary)'
const muted = 'var(--ui-text-tertiary)'
const accent = 'var(--ui-accent)'
const exhausted = 'var(--color-destructive)'
const isWindow = row => row && ['session', 'daily', 'weekly', 'monthly', 'period'].includes(row.kind) &&
  Number.isFinite(row.remaining) && row.remaining >= 0 && row.remaining <= 100 &&
  (!row.resetAt || Date.parse(row.resetAt) > Date.now())

function percent(value) {
  return value > 0 && value < 1 ? '<1%' : value < 100 && value > 99 ? '>99%' : `${Math.round(value)}%`
}

const WINDOW_MS = { session: 5 * 3600e3, daily: 24 * 3600e3, weekly: 7 * 86400e3, monthly: 30 * 86400e3 }
const fmtDate = (ms, loc) => new Intl.DateTimeFormat(loc, { dateStyle: 'medium', timeStyle: 'short' }).format(ms)
const fmtMult = (m, loc) => (m >= 10 ? String(Math.round(m)) : m.toFixed(1)).replace('.', loc === 'ru' ? ',' : '.')
function pace(row) {
  try {
    const len = WINDOW_MS[row.kind]
    if (!len || !row.resetAt) return null
    const toReset = Date.parse(row.resetAt) - Date.now()
    if (!(toReset > 0) || toReset > len * 1.1) return null
    const elapsed = Math.min(1, Math.max(0, 1 - toReset / len))
    const burn = elapsed > 0.005 ? (100 - row.remaining) / elapsed : 0
    const etaMs = burn > 0 && row.remaining > 0 ? row.remaining * len / burn : 0
    return { burn, etaMs, toReset, willBurn: Math.round(burn * toReset / len) }
  } catch { return null }
}

function Details({ rows, name, t }) {
  return jsx('div', { style: { display: 'grid', gap: 12, padding: 6, fontSize: '0.75rem' }, children: [
    jsx('strong', { children: `${name} · ${t('quota')}` }, 'title'),
    ...(rows.length ? rows.map(row => {
      const label = t(row.kind)
      const p = pace(row)
      return jsx('div', { style: { display: 'grid', gap: 4 }, children: [
        jsx('div', { style: { display: 'flex', justifyContent: 'space-between', gap: 8 }, children: [
          jsx('span', { children: label }, 'name'),
          jsx('strong', { style: { color: row.remaining === 0 ? exhausted : undefined }, children: t('remaining', percent(row.remaining)) }, 'remaining')
        ] }, 'head'),
        jsx('div', { role: 'progressbar', 'aria-label': t('remaining', label), 'aria-valuemin': 0,
          'aria-valuemax': 100, 'aria-valuenow': row.remaining,
          style: { height: 5, borderRadius: 4, overflow: 'hidden', background: 'var(--ui-stroke-primary)' },
          children: jsx('div', { style: { height: '100%', width: `${Math.round(row.remaining)}%`, background: `hsl(${Math.round(row.remaining * 1.2)}, 70%, 45%)` } }) }, 'bar'),
        ...(p ? [jsx('span', { style: { color: p.burn > 100 ? exhausted : muted }, children: p.burn > 100 && p.etaMs > 0 && p.etaMs < p.toReset ? `${t('pace', fmtMult(p.burn / 100, t('locale')))} · ${t('endsAt', fmtDate(Date.now() + p.etaMs, t('locale')))}` : `${t('pace', fmtMult(p.burn / 100, t('locale')))} · ${t('unspent', Math.max(0, Math.round(row.remaining - p.willBurn)))}` }, 'pace')] : []),
        jsx('span', { style: { color: muted }, children: row.resetAt
          ? t('reset', fmtDate(Date.parse(row.resetAt), t('locale')))
          : t('resetUnknown') }, 'reset')
      ] }, row.kind)
    }) : [jsx('span', { style: { color: muted }, children: t('unavailable') }, 'unavailable')])
  ] })
}

function Indicator({ ctx }) {
  const t = usePluginI18n(id)
  const client = useQueryClient()
  const sessionId = useValue(host.state.focusedSessionId)
  const owner = useValue(host.state.focusedSessionOwner)
  const connection = useValue(host.state.connectionId) || 'local'
  const profile = useValue(host.state.profile)
  const gateway = useValue(host.state.gateway)
  const enabled = !!(sessionId && owner && owner.connectionId === connection && owner.profile === profile && gateway === 'open')
  const queryKey = [id, connection, profile, sessionId]
  const { data } = useQuery({ queryKey, enabled,
    queryFn: () => host.request('plugin.cloud-quota.read', { session_id: sessionId, profile }, 10000),
    staleTime: 30_000, refetchInterval: 60_000, retry: false, gcTime: 120_000 })
  useEffect(() => {
    if (!enabled) return
    let route
    return ctx.onEvent('session.info', event => {
      if (event.session_id !== sessionId || !event.payload?.provider) return
      const next = `${event.payload.provider}/${event.payload.model || ''}`
      if (route === next) return
      route = next
      client.resetQueries({ queryKey: [id, connection, profile, sessionId], exact: true })
    })
  }, [enabled, connection, profile, sessionId, ctx, client])
  const name = names[data?.provider]
  if (!enabled || !name) return null
  const rows = Array.isArray(data.windows) ? data.windows.filter(isWindow) : []
  const label = `${name} · ${rows.length ? rows.map(row => `${t(row.kind)}: ${percent(row.remaining)}`).join(' · ') : t('unavailable')}`
  const color = !rows.length ? muted : rows.some(row => row.remaining === 0) ? exhausted : secondary
  return jsx(Popover, { children: [
    jsx(PopoverTrigger, { type: 'button', title: t('quota'), className: 'rounded px-1.5 hover:bg-(--chrome-action-hover)',
      'aria-label': `${t('quota')}: ${label}`, 'data-cloud-quota': data.provider,
      style: { color, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums', cursor: 'pointer' }, children: label }, 'trigger'),
    jsx(PopoverContent, { side: 'top', align: 'end', children: jsx(Details, { rows, name, t }) }, 'details')
  ] })
}

export default { id, name: 'Cloud model quotas', register(ctx) {
  ctx.i18n.register({
    en: { locale: 'en', session: '5 h', daily: 'Day', weekly: 'Week', monthly: 'Month', period: 'Period', quota: 'Subscription quota',
      remaining: n => `${n} remaining`, unavailable: 'No data', reset: at => `Resets ${at}`, resetUnknown: 'Reset time unavailable', pace: m => `Burn rate ${m}x`, unspent: n => `${n}% of the limit will be wasted`, endsAt: at => `limit ends ${at}` },
    ru: { locale: 'ru', session: '5 ч', daily: 'День', weekly: 'Неделя', monthly: 'Месяц', period: 'Период', quota: 'Квота подписки',
      remaining: n => `${n} осталось`, unavailable: 'Нет данных', reset: at => `Сброс: ${at}`, resetUnknown: 'Время сброса неизвестно', pace: m => `Скорость траты ${m}х`, unspent: n => `пропадёт ${n}% лимита`, endsAt: at => `лимит закончится ${at}` }
  })
  ctx.register({ id: 'indicator', area: 'statusBar.right', render: () => jsx(Indicator, { ctx }) })
  const orderKey = 'hermes.desktop.statusbarOrder.v1'
  const placedKey = 'cloud-quota.leftOfContext.v1'
  const own = 'cloud-quota:indicator'
  const anchor = 'context-usage'
  const observer = new MutationObserver(placeBeforeContext)
  function placeBeforeContext() {
    try {
      if (localStorage.getItem(placedKey)) { observer.disconnect(); return }
      const chips = Array.from(document.querySelectorAll('[data-slot="portal-status-bar"] [data-status-item]'))
      const ids = chips.map(node => node.getAttribute('data-status-item')).filter(Boolean)
      if (!ids.includes(own) || !ids.includes(anchor)) return
      const saved = JSON.parse(localStorage.getItem(orderKey) || '[]')
      const base = [...new Set([...(Array.isArray(saved) ? saved : []), ...ids])].filter(id => id !== own)
      const at = base.indexOf(anchor)
      if (at < 0) return
      base.splice(at, 0, own)
      const oldValue = localStorage.getItem(orderKey)
      const newValue = JSON.stringify(base)
      localStorage.setItem(orderKey, newValue)
      window.dispatchEvent(new StorageEvent('storage', { key: orderKey, oldValue, newValue, storageArea: localStorage }))
      localStorage.setItem(placedKey, '1')
      observer.disconnect()
    } catch { /* A storage failure must not hide the quota readout. */ }
  }
  observer.observe(document.body, { childList: true, subtree: true })
  placeBeforeContext()
  ctx.onDispose(() => observer.disconnect())
} }
