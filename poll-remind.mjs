// Poll the Telegram bot for an on-demand publish request — Owner 2026-11-30.
// Runs on GitHub Actions every 15 minutes (cloud, PC off). When the owner
// presses the dashboard reminder button from ANY device, the bot receives
// /start remind_publish; this script sees it, runs the publish cycle, and
// replies with a confirmation inside the bot chat.
import { readFileSync, writeFileSync } from 'node:fs'
import { execSync } from 'node:child_process'

const TOKEN = process.env.TELEGRAM_BOT_TOKEN
if (!TOKEN) { console.error('TELEGRAM_BOT_TOKEN missing'); process.exit(1) }
const OFFSET_FILE = 'tg-offset.txt'

let offset = 0
try { offset = parseInt(readFileSync(OFFSET_FILE, 'utf8').trim(), 10) || 0 } catch {}

const res = await fetch(`https://api.telegram.org/bot${TOKEN}/getUpdates?offset=${offset}&timeout=0`)
const data = await res.json()
if (!data.ok) { console.error('getUpdates failed:', JSON.stringify(data)); process.exit(1) }

const updates = data.result || []
let maxId = offset
let requested = false
let requesterChat = null

for (const u of updates) {
  maxId = Math.max(maxId, u.update_id)
  const msg = u.message || {}
  const text = String(msg.text || '')
  if (text.includes('remind_publish') || /انشر الآن|publish now|تذكير بالنشر/i.test(text)) {
    requested = true
    requesterChat = msg.chat?.id ?? null
  }
}

if (!requested) {
  console.log(`no new requests (offset ${offset} -> ${maxId + 1})`)
} else {
  console.log('publish requested via bot — running publisher')
  // A failed post must not stop the offset from being saved, or it would retry forever.
  let published = true
  try { execSync(`node publisher.mjs on-demand`, { stdio: 'inherit' }) } catch { published = false }
  if (requesterChat) {
    await fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: requesterChat,
        text: published
          ? 'تم استلام طلب النشر. منشور الفترة الحالية موجود الآن على إكس، والسجل على اللوحة: https://dashboard.medivisionpro.com'
          : 'تم استلام طلب النشر، لكن النشر على إكس فشل. السبب في اللوحة: https://dashboard.medivisionpro.com',
      }),
    })
    console.log('confirmation sent to requester')
  }
}

writeFileSync(OFFSET_FILE, String(maxId + 1))

if (process.env.GITHUB_ACTIONS === 'true') {
  const repo = process.env.GITHUB_REPOSITORY
  execSync(`git config user.name "mv-publisher[bot]" && git config user.email "41898282+github-actions[bot]@users.noreply.github.com"`)
  execSync(`git remote set-url origin https://x-access-token:${process.env.GITHUB_TOKEN}@github.com/${repo}.git`)
  execSync(`git add ${OFFSET_FILE} publish-log.js`)
  let committed = false
  try { execSync(`git commit -m "poll: offset ${maxId + 1}${requested ? ' + on-demand publish' : ''}" -q`); committed = true } catch { /* nothing new */ }
  if (committed) {
    try { execSync('git pull --rebase -q origin main && git push origin HEAD:main -q') }
    catch { console.log('push deferred (remote moved); next cycle will retry') }
  }
}
