const path = require('node:path')
const { spawnSync } = require('node:child_process')
const base = '3158e0779add50282a6fa69e16e4eb2a26a9a623'
const args = process.argv.slice(2)
if (process.platform === 'win32' && args[0] !== '--source') {
  const result = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'Install-Five.ps1'), ...args], { stdio: 'inherit' })
  process.exit(result.status ?? 1)
}
if (args.length > 2 || args[0] !== '--source' || !args[1]) {
  console.error('Source-only mode: node apply.cjs --source <clean Hermes v1.0.4 checkout>')
  process.exit(1)
}
const repo = path.resolve(args[1])
const patch = path.join(__dirname, 'five.patch')
const run = (...args) => spawnSync('git', args, { cwd: repo, encoding: 'utf8' })
function requireSuccess(result) {
  if (result.status !== 0) { console.error(result.stderr || result.error || 'git failed'); process.exit(1) }
  return result.stdout.trim()
}
if (requireSuccess(run('rev-parse', 'HEAD')) !== base) {
  console.error('Only exact source tag v1.0.4 is supported; nothing changed.')
  process.exit(1)
}
if (run('apply', '--reverse', '--check', patch).status === 0) {
  console.log('Source already patched.')
} else {
  requireSuccess(run('apply', '--check', patch))
  requireSuccess(run('apply', patch))
  requireSuccess(run('apply', '--reverse', '--check', patch))
  console.log('TeamPulse and tabs applied. Source only; no plugins or executable installed.')
}
