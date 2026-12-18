import * as path from 'node:path'

import { _electron, expect, test } from '@playwright/test'

import { coreAppEnv, createCoreSandbox, launchCoreApp, waitForInteractive, writeProviderHome } from './harness'
import { startScriptedProvider } from './provider'

test('ordinary new and saved sessions append and activate a tab without replacing drafts', async () => {
  const provider = await startScriptedProvider()
  const sandbox = createCoreSandbox('session-tab-append')
  const prompt = 'U1-tabappend Save this conversation'
  const reply = 'Saved conversation reply'
  const draft = 'Keep this unsent draft'
  provider.script('U1-tabappend', [{ text: [reply] }])
  writeProviderHome(sandbox.hermesHome, provider.url)

  const env = coreAppEnv(sandbox, {
    HERMES_INSTALL_STATE_DIR: path.join(sandbox.root, 'install-state'),
    HERMES_DISABLE_LAZY_INSTALLS: '1',
    HERMES_DESKTOP_ISOLATED_BACKEND: '1'
  })
  const executablePath = process.env.HERMES_E2E_TAB_PACKAGE
  const launch = async () => {
    if (!executablePath) {
      return launchCoreApp(env)
    }

    const app = await _electron.launch({ executablePath, env, args: ['--disable-gpu', '--no-sandbox'] })

    return { app, page: await app.firstWindow() }
  }
  const { app, page } = await launch()
  const newSession = page.locator('[data-tour="sidebar-nav-new-session"]')
  const tabs = page.locator('[data-tree-tab="workspace"], [data-tree-tab^="session-tile:"]').filter({ visible: true })
  const composer = page.locator(
    '[data-composer-target]:not([data-pane-hidden] [data-composer-target]) [contenteditable="true"]'
  ).last()
  const order = () => tabs.evaluateAll(items => items.map(item => item.getAttribute('data-tree-tab')))

  try {
    await waitForInteractive(app, page)
    const originalTabs = await order()

    await newSession.click()
    await expect(tabs).toHaveCount(originalTabs.length + 1)
    await expect(tabs.last()).toHaveAttribute('aria-selected', 'true')
    expect((await order()).slice(0, -1)).toEqual(originalTabs)
    await composer.fill(prompt)
    await composer.press('Enter')
    await expect(page.getByText(reply, { exact: true }).filter({ visible: true })).toBeVisible()

    await newSession.click()
    await expect(tabs).toHaveCount(originalTabs.length + 2)
    await expect(tabs.last()).toHaveAttribute('aria-selected', 'true')
    await composer.fill(draft)
    const draftTab = tabs.last()
    const draftId = await draftTab.getAttribute('data-tree-tab')
    const beforeThird = await order()

    await newSession.click()
    await expect(tabs).toHaveCount(originalTabs.length + 3)
    await expect(tabs.last()).toHaveAttribute('aria-selected', 'true')
    expect((await order()).slice(0, -1)).toEqual(beforeThird)

    const row = page.locator('[data-slot="sidebar"] button').filter({ hasText: prompt }).first()
    const beforeFocus = await order()
    await row.click()
    await expect(page.getByText(reply, { exact: true }).filter({ visible: true })).toBeVisible()
    expect(await order()).toEqual(beforeFocus)

    await tabs.and(page.locator('[aria-selected="true"]')).click({ button: 'middle' })
    await expect(tabs).toHaveCount(originalTabs.length + 2)
    const beforeReopen = await order()
    await row.click()
    await row.click()
    await expect(tabs).toHaveCount(originalTabs.length + 3)
    await expect(tabs.last()).toHaveAttribute('aria-selected', 'true')
    expect((await order()).slice(0, -1)).toEqual(beforeReopen)

    await tabs.and(page.locator(`[data-tree-tab="${draftId}"]`)).click()
    await expect(composer).toHaveText(draft)
  } finally {
    await app.close().catch(() => undefined)
    await provider.close()
    sandbox.cleanup()
  }
})
