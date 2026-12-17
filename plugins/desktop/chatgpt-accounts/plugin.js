import { host, PALETTE_AREA } from '@hermes/plugin-sdk'

const ID = 'chatgpt-accounts'
const label = 'Аккаунты ChatGPT'
const names = ['Yurio', 'Nataly']
const states = { limited: 'лимит', relogin: 'требуется вход', missing: 'не подключён', ambiguous: 'несколько совпадений' }
const rpc = (method, params = {}) => host.request(`plugin.${ID}.${method}`, params)

function el(tag, attrs = {}, text = '') {
  const node = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v)
  if (text) node.textContent = text
  return node
}

export default {
  id: ID,
  name: label,
  register(ctx) {
    // Native status-bar contribution: never attach to the notifications rail.
    const trigger = el('button', { type: 'button', 'aria-label': label,
      'aria-haspopup': 'dialog', 'aria-expanded': 'false', 'data-chatgpt-accounts': 'trigger', title: label })
    Object.assign(trigger.style, { display: 'inline-flex', alignItems: 'center', gap: '5px',
      whiteSpace: 'nowrap', font: 'inherit', color: 'var(--ui-text-secondary)',
      background: 'transparent', border: 'none', cursor: 'pointer', padding: '0 4px' })
    const icon = el('span', { class: 'portal-nav-row-icon', 'aria-hidden': 'true' })
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    for (const [k, v] of Object.entries({ width: '16', height: '16', viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.3', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) svg.setAttribute(k, v)
    const path = document.createElementNS(svg.namespaceURI, 'path')
    path.setAttribute('d', 'M2.5 5h10m-3-3 3 3-3 3m4 3h-10m3-3-3 3 3 3')
    svg.append(path)
    icon.append(svg)
    const caption = el('span', {}, 'ChatGPT')
    trigger.append(icon, caption)

    const panel = el('section', { popover: 'auto', role: 'dialog', 'aria-label': label, id: `${ID}-menu` })
    trigger.setAttribute('aria-controls', panel.id)
    Object.assign(panel.style, { position: 'fixed', inset: 'auto', margin: 0, width: 'min(292px, calc(100vw - 16px))',
      padding: '12px', border: '1px solid var(--ui-stroke-secondary)', borderRadius: '12px',
      color: 'var(--ui-text-primary)', background: 'var(--ui-bg-elevated)', opacity: '1', boxShadow: 'var(--ui-shadow-lg, var(--shadow-lg))' })
    const title = el('div', {}, label)
    title.style.fontWeight = '600'
    const choices = el('div')
    Object.assign(choices.style, { display: 'grid', gap: '6px', margin: '10px 0' })
    const info = el('div', { role: 'status', 'aria-live': 'polite' })
    Object.assign(info.style, { fontSize: '12px', color: 'var(--ui-text-secondary)' })
    panel.append(title, choices, info)
    const buttons = new Map()
    let busy = false
    let live = true
    for (const name of names) {
      const button = el('button', { type: 'button', 'aria-pressed': 'false', 'data-account': name })
      Object.assign(button.style, { display: 'grid', textAlign: 'left', lineHeight: '1.4', borderRadius: '7px',
        border: '1px solid var(--ui-stroke-secondary)', padding: '6px 9px' })
      const heading = el('strong', {}, name)
      const detail = el('small')
      button.append(heading, detail)
      button.disabled = true
      button.addEventListener('click', () => void run('choose', { name }))
      buttons.set(name, { button, heading, detail })
      choices.append(button)
    }

    function update(data) {
      for (const [name, { button, heading, detail }] of buttons) {
        const account = data?.accounts?.[name]
        const preferred = data?.preferred === name
        button.disabled = !account || !['ready', 'limited'].includes(account.state) || data.strategy !== 'fill_first'
        button.style.opacity = button.disabled ? '0.5' : '1'
        button.style.borderColor = preferred ? 'var(--ui-accent)' : 'var(--ui-stroke-secondary)'
        button.setAttribute('aria-pressed', String(preferred))
        heading.textContent = preferred ? `${name} · приоритет` : name
        detail.textContent = account ? `${account.email}${states[account.state] ? ` · ${states[account.state]}` : ''}` : ''
      }
      const limited = data?.accounts?.[data?.preferred]?.state === 'limited'
      info.textContent = data?.error ?? (data?.strategy && data.strategy !== 'fill_first'
        ? 'Выбор приоритета требует стратегии fill_first.'
        : limited ? 'У приоритетного аккаунта исчерпан лимит. Hermes может использовать второй.'
          : 'Приоритет применяется в новых чатах с ChatGPT. Открытый чат может сохранить прежний аккаунт.')
    }

    async function run(method, params) {
      if (busy) return
      busy = true
      for (const { button } of buttons.values()) button.disabled = true
      info.textContent = method === 'choose' ? 'Сохраняю приоритет…' : 'Проверяю аккаунты…'
      try {
        const data = await rpc(method, params)
        if (live) update(data ?? { error: 'Сервер не вернул статус аккаунтов.' })
      } catch {
        if (live) update({ error: 'Не удалось связаться с плагином аккаунтов на этом шлюзе.' })
      } finally {
        busy = false
      }
    }

    function place() {
      if (!panel.matches(':popover-open')) return
      const { right, top, width, height } = trigger.getBoundingClientRect()
      if (!width || !height || top >= innerHeight || right <= 0) {
        panel.style.left = `${Math.max(8, (innerWidth - panel.offsetWidth) / 2)}px`
        panel.style.top = `${Math.max(8, (innerHeight - panel.offsetHeight) / 3)}px`
        return
      }
      panel.style.left = `${Math.max(8, Math.min(right + 8, innerWidth - panel.offsetWidth - 8))}px`
      panel.style.top = `${Math.max(8, Math.min(top, innerHeight - panel.offsetHeight - 8))}px`
    }
    ctx.addEventListener(panel, 'toggle', () => {
      const opened = panel.matches(':popover-open')
      trigger.setAttribute('aria-expanded', String(opened))
      if (opened) {
        place()
        void run('read').finally(place)
      }
    })
    ctx.addEventListener(window, 'resize', place)
    ctx.register({ id: 'open', area: PALETTE_AREA, data: {
      id: `${ID}.open`, label, keywords: ['ChatGPT', 'Yurio', 'Nataly', 'переключить аккаунт'],
      run: () => ctx.setTimeout(() => {
        if (!panel.isConnected) document.body.append(panel)
        if (!panel.matches(':popover-open')) panel.showPopover()
        place()
      }, 60)
    } })
    document.body.append(panel)
    ctx.onDispose(() => {
      live = false
      trigger.remove()
      panel.remove()
    })
  }
}
