// Opens every room of a built site in a headless browser and reports what is broken.
//   npm run build && npm run smoke            (starts "vite preview" itself)
//   npm run smoke -- http://localhost:4173    (uses a server that is running already)
// It needs the assets that are not in Git (public/models, data, art), so it runs on this machine.
import { spawn, spawnSync } from 'node:child_process'
import { createServer } from 'node:net'
import { chromium } from 'playwright'

const ROUTES = [
  '/', '/resonator', '/resonator/hsin', '/resonator/hsin/profile', '/library', '/glossary',
  '/messages', '/documents', '/loading', '/items', '/dialogues', '/cubes', '/armory',
  '/gallery', '/map', '/bestiary', '/echo', '/does-not-exist',
]
// Pages that must show a 3D scene. The redirect from the unknown route lands on the lobby.
const SETTLE = 5000

/** A port nobody listens on, so the script never talks to another project's server. */
const freePort = () =>
  new Promise((resolve) => {
    const probe = createServer().listen(0, () => {
      const { port } = probe.address()
      probe.close(() => resolve(port))
    })
  })

let server
let base = process.argv[2]
if (!base) {
  const port = await freePort()
  server = spawn('npx', ['vite', 'preview', '--port', String(port), '--strictPort', '--bypass-lock'], {
    shell: true,
    stdio: 'ignore',
  })
  base = `http://localhost:${port}`
  // Also on an early exit, so no preview server is left running.
  process.on('exit', () => spawnSync('taskkill', ['/pid', String(server.pid), '/T', '/F'], { stdio: 'ignore' }))
}
for (let i = 0; ; i++) {
  try {
    const html = await (await fetch(base)).text()
    if (html.includes('<title>Solaris Museum</title>')) break
    console.error(`${base} is not Solaris Museum`)
    process.exit(2)
  } catch {
    if (i > 40) {
      console.error(`no server at ${base}`)
      process.exit(2)
    }
    await new Promise((r) => setTimeout(r, 500))
  }
}

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
let failed = 0
for (const route of ROUTES) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  const problems = []
  page.on('pageerror', (e) => problems.push(`exception: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(`console: ${m.text().slice(0, 140)}`)
  })
  page.on('response', (r) => {
    if (r.status() >= 400 && r.url().startsWith(base)) problems.push(`${r.status()} ${r.url().slice(base.length)}`)
  })
  const started = Date.now()
  await page.goto(base + route, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(SETTLE)
  const info = await page.evaluate(() => ({
    h1: document.querySelectorAll('h1').length,
    canvas: document.querySelectorAll('canvas').length,
    noAlt: [...document.images].filter((i) => !i.hasAttribute('alt')).length,
    noName: [...document.querySelectorAll('button')].filter((b) => !(b.textContent.trim() || b.getAttribute('aria-label'))).length,
    path: location.pathname,
  }))
  if (!info.h1) problems.push('no h1')
  if (!info.canvas) problems.push('no canvas')
  if (info.noAlt) problems.push(`${info.noAlt} images without alt`)
  if (info.noName) problems.push(`${info.noName} buttons without a name`)
  const ok = problems.length === 0
  if (!ok) failed++
  const shown = route === '/does-not-exist' ? `${route} -> ${info.path}` : route
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${shown} (${((Date.now() - started) / 1000).toFixed(1)}s)`)
  for (const p of [...new Set(problems)]) console.log(`       ${p}`)
  await page.close()
}
await browser.close()
console.log(failed ? `\n${failed} of ${ROUTES.length} routes have problems` : `\nall ${ROUTES.length} routes ok`)
process.exit(failed ? 1 : 0)
