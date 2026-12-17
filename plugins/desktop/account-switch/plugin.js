import { host, useValue } from '@hermes/plugin-sdk'
import { useEffect, useRef, useState } from 'react'
import { jsx, jsxs } from 'react/jsx-runtime'

const id = 'account-switch'
if (typeof document !== 'undefined' && !document.getElementById('account-switch-rgb')) {
  const kfx = document.createElement('style')
  kfx.id = 'account-switch-rgb'
  kfx.textContent = '@keyframes hermes-rgb { to { filter: hue-rotate(360deg) } }'
  document.head.appendChild(kfx)
}
const states = { cooldown: 'Временно недоступен', dead: 'Требуется вход', unavailable: 'Недоступен' }
const text = value => typeof value === 'string' && value.trim() !== ''
function providersOf(data) {
  const providers = data?.providers
  if (data?.error || !Array.isArray(providers) || !providers.every(p =>
    p && text(p.id) && text(p.label) && text(p.strategy) && Array.isArray(p.accounts) &&
    p.accounts.every(a => a && text(a.id) && text(a.label) && text(a.state)) &&
    new Set(p.accounts.map(a => a.id)).size === p.accounts.length &&
    (p.preferred === null || p.accounts.some(a => a.id === p.preferred))
  ) || new Set(providers.map(p => p.id)).size !== providers.length) throw new Error('Invalid account snapshot')
  return providers.filter(p => p.accounts.length > 1)
}

function Accounts() {
  const connection = useValue(host.state.connectionId)
  const profile = useValue(host.state.profile)
  const status = useValue(host.state.gateway)
  const scope = JSON.stringify([connection, profile, status])
  const [snapshot, setSnapshot] = useState(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const selection = useRef(null)
  const current = useRef(null)
  const [names, setNames] = useState(() => { try { return JSON.parse(localStorage.getItem('account-switch.names') || '{}') } catch { return {} } })
  const [renaming, setRenaming] = useState(null)
  const [draft, setDraft] = useState('')
  const clickTimer = useRef(null)

  useEffect(() => {
    if (status !== 'open') return
    const context = { scope, gateway: host.getGateway() }
    current.current = context
    setError('')
    setPending(false)
    const stillCurrent = () => current.current === context && context.gateway === host.getGateway()
    async function refresh() {
      if (selection.current === context) return
      const revision = context.revision
      try {
        const providers = providersOf(await host.request(`plugin.${id}.read`, {}))
        if (stillCurrent() && context.revision === revision) setSnapshot({ context, providers })
      } catch {
        if (stillCurrent() && context.revision === revision) setSnapshot(null)
      }
    }
    void refresh()
    const timer = setInterval(refresh, 30_000)
    return () => { clearInterval(timer); current.current = null }
  }, [scope, status])

  async function choose(provider, account) {
    const context = snapshot?.context
    if (!context || context !== current.current || selection.current === context) return
    if (context.gateway !== host.getGateway()) {
      setSnapshot(null)
      return
    }
    selection.current = context
    context.revision = (context.revision ?? 0) + 1
    setPending(true)
    setError('')
    try {
      const providers = providersOf(await host.request(`plugin.${id}.choose`, { provider, account }))
      if (context !== current.current || context.gateway !== host.getGateway()) return
      if (!providers.some(p => p.id === provider && p.preferred === account)) throw new Error('Unconfirmed selection')
      setSnapshot({ context, providers })
    } catch {
      if (context === current.current && context.gateway === host.getGateway()) setError('Не удалось сменить приоритет')
    } finally {
      if (selection.current === context) selection.current = null
      if (context === current.current) setPending(false)
    }
  }

  const shown = a => (typeof names[a.id] === 'string' && names[a.id].trim()) || a.label.replace(/^Account (?=[0-9a-f]{8}$)/, '')
  function tapChoose(p, a) {
    if (clickTimer.current) return
    clickTimer.current = setTimeout(() => { clickTimer.current = null; void choose(p.id, a.id) }, 220)
  }
  function tapRename(a) {
    if (clickTimer.current) { clearTimeout(clickTimer.current); clickTimer.current = null }
    setDraft(shown(a)); setRenaming(a.id)
  }
  function saveRename(aId) {
    const v = draft.trim()
    setNames(prev => { const next = { ...prev }; if (v) next[aId] = v; else delete next[aId]; try { localStorage.setItem('account-switch.names', JSON.stringify(next)) } catch {} return next })
    setRenaming(null)
  }

  if (!snapshot?.providers.length || snapshot.context !== current.current || snapshot.context.scope !== scope || snapshot.context.gateway !== host.getGateway()) return null
  return jsxs('section', {
    'aria-label': 'Аккаунты провайдеров', 'data-account-rail': '', 'aria-busy': pending,
    style: { display: 'grid', gap: 6, padding: '4px 2px', flexShrink: 0, maxHeight: 'min(24vh, 200px)', overflowY: 'auto', fontSize: '0.72rem' },
    children: [
      ...snapshot.providers.map(p => jsxs('div', {
        role: 'group', 'aria-label': p.label,
        children: [
          jsx('div', { style: { color: 'var(--ui-text-secondary)', overflowWrap: 'anywhere' }, children: p.label }),
          jsx('div', { style: { display: 'flex', flexDirection: 'column', gap: 4 }, children: p.accounts.map(a => {
            const active = p.preferred === a.id
            const reason = states[a.state] || (p.strategy !== 'fill_first' ? 'Стратегия не поддерживает ручной выбор' : '')
            const choosable = !pending && !active && p.strategy === 'fill_first' && a.state === 'ready'
            const description = [shown(a), active ? 'Приоритет для новых чатов' : reason].filter(Boolean).join(' · ')
            if (renaming === a.id) return jsx('input', {
              key: a.id, autoFocus: true, value: draft, 'aria-label': 'Новое имя аккаунта',
              onChange: e => setDraft(e.target.value), onBlur: () => saveRename(a.id),
              onKeyDown: e => { if (e.key === 'Enter') saveRename(a.id); else if (e.key === 'Escape') setRenaming(null) },
              style: { width: '100%', padding: '2px 6px', borderRadius: 6, border: '1px solid var(--ui-accent)', background: 'var(--dt-card)', color: 'var(--ui-text-primary)', font: 'inherit' }
            })
            return jsx('button', {
              type: 'button', title: `${description} · двойной клик — переименовать`, 'aria-label': description, 'aria-pressed': active, 'aria-disabled': !choosable,
              onClick: () => { if (choosable) tapChoose(p, a) }, onDoubleClick: () => tapRename(a),
              className: 'focus-visible:outline focus-visible:outline-2',
              style: { width: '100%', textAlign: 'left', padding: '3px 8px', minWidth: 0, overflowWrap: 'anywhere', borderRadius: 6, cursor: choosable ? 'pointer' : 'default',
                border: active ? '1px solid transparent' : '1px solid var(--ui-stroke-primary)',
                background: active ? 'linear-gradient(var(--dt-card), var(--dt-card)) padding-box, linear-gradient(90deg, red, yellow, lime, cyan, blue, magenta, red) border-box' : undefined,
                animation: active ? 'hermes-rgb 30s linear infinite' : undefined,
                color: active ? '#000' : `var(${reason ? '--ui-text-tertiary' : '--ui-text-primary'})`, opacity: reason && !active ? 0.55 : 1 },
              children: shown(a)
            }, a.id)
          }) })
        ]
      }, p.id)),
      error && jsx('span', { role: 'alert', children: error })
    ]
  })
}

export default { id, name: 'Аккаунты провайдеров', register(ctx) {
  ctx.register({ id: 'selector', area: 'sidebar.teamPulse.accounts', render: () => jsx(Accounts, {}) })
} }
