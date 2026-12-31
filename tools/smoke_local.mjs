import { createRequire } from 'node:module'
import fs from 'node:fs'
const require = createRequire('/root/.npm/_npx/e41f203b7505f1fb/node_modules/')
const { chromium } = require('playwright')
const browser = await chromium.launch({ executablePath: '/root/.cache/ms-playwright/chromium-1260/chrome-linux64/chrome', args: ['--no-sandbox'] })
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
const p = await ctx.newPage()
const errs = [], reqfail = [], bad = []
p.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)) })
p.on('pageerror', e => errs.push('PAGEERR ' + String(e).slice(0, 200)))
p.on('requestfailed', r => reqfail.push(r.url().slice(0, 160) + ' :: ' + (r.failure()?.errorText || '')))
p.on('response', r => { if (r.status() >= 400) bad.push(r.status() + ' ' + r.url().slice(0, 160)) })
await p.goto('http://127.0.0.1:8908/', { waitUntil: 'load', timeout: 60000 })
await p.waitForTimeout(4000)
const info = await p.evaluate(() => ({
  title: document.title,
  hash: location.hash,
  text: document.body.innerText.replace(/\s+/g, ' ').slice(0, 300),
  scripts: document.scripts.length,
  links: document.querySelectorAll('link[rel=stylesheet]').length,
}))
await p.screenshot({ path: '/opt/wczt-clone/audit/smoke_home.png' })
console.log(JSON.stringify({ info, errs: errs.slice(0, 15), errCount: errs.length, reqfail: [...new Set(reqfail)].slice(0, 15), bad: [...new Set(bad)].slice(0, 20) }, null, 1))
await browser.close()
