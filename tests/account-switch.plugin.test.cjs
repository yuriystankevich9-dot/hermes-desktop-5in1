const { after, before, test } = require('node:test')
const assert = require('node:assert/strict')
const { createServer } = require('node:http')
const { mkdtempSync, rmSync } = require('node:fs')
const { join } = require('node:path')
const { createRequire } = require('node:module')
const app = 'B:/Hermes/hermes-agent/apps/desktop'
const fromApp = createRequire(join(app, 'package.json'))
const { build } = fromApp('esbuild')
const { chromium, expect } = fromApp('@playwright/test')
const fixtures = { providers: [
  { id: 'openai-codex', label: 'ChatGPT', strategy: 'fill_first', preferred: 'first', accounts: [
    { id: 'first', label: 'Основной', state: 'ready' }, { id: 'second', label: 'Резервный', state: 'ready' },
    { id: 'paused', label: 'На паузе', state: 'cooldown' }
  ] },
  { id: 'xai-oauth', label: 'Grok', strategy: 'fill_first', preferred: 'one', accounts: [{ id: 'one', label: 'Команда', state: 'ready' }] }
] }
let dir, server, browser, url, page
before(async () => {
  const sdk = `export const useValue = val => val; export const host = {
    state: {gateway:'open', profile:'default', connectionId:'local'},
    request: (...args) => window.rpc(...args), getGateway: () => window.gateway
  }`
  const { outputFiles: [bundle] } = await build({
    stdin: { contents: `import { createRoot } from 'react-dom/client'; import plugin from './plugin.js';
      plugin.register({ register: item => { window.area = item.area; createRoot(document.querySelector('aside')).render(item.render()); } });`, resolveDir: __dirname },
    bundle: true, write: false, nodePaths: [join(app, 'node_modules')],
    plugins: [{ name: 'fixture-sdk', setup(ctx) {
      ctx.onResolve({ filter: /^@hermes\/plugin-sdk$/ }, () => ({ path: 'sdk', namespace: 'fixture' }))
      ctx.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({ contents: sdk }))
    } }]
  })
  server = createServer((req, res) => req.url === '/test.js'
    ? res.writeHead(200, { 'content-type': 'text/javascript' }).end(bundle.contents)
    : res.writeHead(200, { 'content-type': 'text/html' }).end('<meta charset="utf-8"><aside style="width:150px"></aside><script src="/test.js"></script>'))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  url = `http://127.0.0.1:${server.address().port}/`
  dir = mkdtempSync('B:/Hermes/cache/scratch/account-rail-browser-')
  browser = await chromium.launchPersistentContext(dir, { executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' })
})
after(async () => {
  await browser?.close()
  if (server) await new Promise(resolve => server.close(resolve))
  if (dir) rmSync(dir, { recursive: true, force: true })
})
async function open(mode = 'normal') {
  await page?.close()
  page = await browser.newPage()
  await page.addInitScript(({ data, mode }) => {
    window.calls = []
    window.gateway = {}
    window.rpc = async (method, params) => {
      window.calls.push([method, params])
      if (method.endsWith('.read')) {
        if (mode === 'offline') throw Error('offline')
        if (mode === 'malformed') return { providers: [null] }
        return mode === 'single' ? { providers: data.providers.slice(1) } : data
      }
      const finish = await new Promise(resolve => { window.finish = resolve })
      if (finish) data.providers[0].preferred = params.account
      return data
    }
  }, { data: fixtures, mode })
  await page.goto(url)
}
const chip = name => page.getByRole('button', { name })

test('only multi-account providers render inline, with no status bar button', async () => {
  await open()
  await expect(page.getByRole('group', { name: 'ChatGPT' })).toBeVisible()
  await expect(page.getByRole('group', { name: 'Grok' })).toHaveCount(0)
  await expect(chip('Аккаунты')).toHaveCount(0)
  await expect(chip(/На паузе/)).toBeDisabled()
  assert.equal(await page.evaluate(() => window.area), 'sidebar.teamPulse.accounts')
})
test('single, offline or malformed accounts do not leave an empty panel', async () => {
  for (const mode of ['single','offline','malformed']) {
    await open(mode)
    await page.waitForFunction(() => window.calls.length === 1)
    await expect(page.locator('[data-account-rail]')).toHaveCount(0)
  }
})
test('keyboard selection waits for confirmation and sends exact IDs', async () => {
  await open()
  const next = chip(/Резервный/)
  await next.focus()
  await page.keyboard.press('Enter')
  await expect(next).toBeDisabled()
  await expect(next).toHaveAttribute('aria-pressed','false')
  assert.deepEqual(await page.evaluate(() => window.calls[1]), ['plugin.account-switch.choose', { provider: 'openai-codex', account: 'second' }])
  await page.evaluate(() => window.finish(true))
  await expect(next).toHaveAttribute('aria-pressed','true')
})
test('unconfirmed selection keeps prior highlight and reports error', async () => {
  await open()
  await chip(/Резервный/).click()
  await page.evaluate(() => window.finish(false))
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(chip(/Основной/)).toHaveAttribute('aria-pressed','true')
})
test('stale account chips cannot mutate a different gateway', async () => {
  await open()
  await expect(chip(/Резервный/)).toBeVisible()
  await page.evaluate(() => { window.gateway = {} })
  await chip(/Резервный/).click()
  await expect(page.locator('[data-account-rail]')).toHaveCount(0)
  assert.equal(await page.evaluate(() => window.calls.length), 1)
})
