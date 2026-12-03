// MediVision cloud publisher — Owner 2026-11-30.
// Runs ON GITHUB (Actions), not on the owner's PC: reads content-bank.json,
// posts to the Telegram channel via Bot API, updates publish-log.js, then
// commits + pushes so Railway redeploys the dashboard with the fresh log.
// Usage: node publisher.mjs <morning|noon|evening|on-demand>
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { execSync } from 'node:child_process'
import { createHmac, randomBytes } from 'node:crypto'

// ── X (Twitter) OAuth 1.0a post — no external deps ────────────────────
const enc = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())

async function postToX(tweet, replyToId = null, mediaId = null) {
  const [API_KEY, API_SECRET, TOKEN, TOKEN_SECRET] = [process.env.X_API_KEY, process.env.X_API_SECRET, process.env.X_ACCESS_TOKEN, process.env.X_ACCESS_SECRET]
  if (!API_KEY || !API_SECRET || !TOKEN || !TOKEN_SECRET) return { ok: false, status: 0, body: { error: 'X secrets missing' } }
  const url = 'https://api.x.com/2/tweets'
  const params = {
    oauth_consumer_key: API_KEY,
    oauth_nonce: randomBytes(16).toString('hex'),
    oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: Math.floor(Date.now() / 1000).toString(),
    oauth_token: TOKEN,
    oauth_version: '1.0',
  }
  const paramString = Object.keys(params).sort().map((k) => `${enc(k)}=${enc(params[k])}`).join('&')
  const sigBase = `POST&${enc(url)}&${enc(paramString)}`
  params.oauth_signature = createHmac('sha1', `${enc(API_SECRET)}&${enc(TOKEN_SECRET)}`).update(sigBase).digest('base64')
  const authHeader = 'OAuth ' + Object.entries(params).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${enc(k)}="${enc(v)}"`).join(', ')
  const payload = {}
  if (tweet) payload.text = tweet
  if (replyToId) payload.reply = { in_reply_to_tweet_id: replyToId }
  if (mediaId) payload.media = { media_ids: [mediaId] }
  if (!tweet && !mediaId) return { ok: false, status: 0, body: { error: 'empty tweet' } }
  const r = await fetch(url, { method: 'POST', headers: { Authorization: authHeader, 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
  const body = await r.json().catch(() => ({}))
  return { ok: r.status === 201, status: r.status, id: body?.data?.id, body }
}

// ── X media upload (v1.1, OAuth 1.0a, multipart) — for noon image posts ──
async function uploadXMedia(filePath) {
  const [API_KEY, API_SECRET, TOKEN, TOKEN_SECRET] = [process.env.X_API_KEY, process.env.X_API_SECRET, process.env.X_ACCESS_TOKEN, process.env.X_ACCESS_SECRET]
  if (!API_KEY || !API_SECRET || !TOKEN || !TOKEN_SECRET) return null
  const url = 'https://upload.twitter.com/1.1/media/upload.json'
  const params = {
    oauth_consumer_key: API_KEY,
    oauth_nonce: randomBytes(16).toString('hex'),
    oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: Math.floor(Date.now() / 1000).toString(),
    oauth_token: TOKEN,
    oauth_version: '1.0',
  }
  const paramString = Object.keys(params).sort().map((k) => `${enc(k)}=${enc(params[k])}`).join('&')
  const sigBase = `POST&${enc(url)}&${enc(paramString)}`
  params.oauth_signature = createHmac('sha1', `${enc(API_SECRET)}&${enc(TOKEN_SECRET)}`).update(sigBase).digest('base64')
  const authHeader = 'OAuth ' + Object.entries(params).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${enc(k)}="${enc(v)}"`).join(', ')
  const form = new FormData()
  form.append('media', new Blob([readFileSync(filePath)]), filePath.split('/').pop())
  const r = await fetch(url, { method: 'POST', headers: { Authorization: authHeader }, body: form })
  const body = await r.json().catch(() => ({}))
  if (!r.ok || !body.media_id_string) { console.error('media upload failed:', r.status, JSON.stringify(body).slice(0, 200)); return null }
  return body.media_id_string
}

function fitTweet(text) {
  const LIMIT = 280, URL_W = 23
  if (text.length + URL_W <= LIMIT) return text
  return text.slice(0, LIMIT - URL_W - 1).trimEnd() + '…'
}

const SLOT = process.argv[2] || 'on-demand'
const TOKEN = process.env.TELEGRAM_BOT_TOKEN
const CHAT = '@turdrugmart'
const PLATFORM_URL = 'https://app.medivisionpro.com/'
const LOG_PATH = 'publish-log.js'
const BANK_PATH = 'content-bank.json'

if (!TOKEN) { console.error('TELEGRAM_BOT_TOKEN missing'); process.exit(1) }

// ── Istanbul wall-clock (UTC+3, no DST since 2016) ─────────────────────
const now = new Date(Date.now() + 3 * 3600 * 1000)
const y = now.getUTCFullYear(), m = now.getUTCMonth(), d = now.getUTCDate()
const dateKey = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
const timeKey = `${String(now.getUTCHours()).padStart(2, '0')}:${String(now.getUTCMinutes()).padStart(2, '0')}`
const istanbulNow = new Date(y, m, d)

// ── Slot resolution ────────────────────────────────────────────────────
let slot = SLOT
if (SLOT === 'on-demand') {
  const h = now.getUTCHours()
  slot = h < 13 ? 'morning' : h < 18 ? 'noon' : 'evening'
}

// ── Content pick: 28-day cycle anchored on 2026-11-29 (Saturday) ───────
// FIX (2026-12-01): compare pure calendar dates in UTC to avoid the
// local-midnight-vs-UTC-midnight off-by-one (was shifting the cycle back a day).
const dayIndex = Math.max(0, Math.round((Date.UTC(y, m, d) - Date.UTC(2026, 10, 29)) / 86400000)) % 28
const bank = JSON.parse(readFileSync(BANK_PATH, 'utf8'))
const entry = bank.days[dayIndex]
if (!entry || !entry[slot]) { console.error(`no content for day ${dayIndex} slot ${slot}`); process.exit(1) }

// ── Hard publishing guard (owner rules 2026-12-03) ────────────────────
// English-only captions AND no pricing/payment content AND never name
// underlying AI vendors/models (say "primary + secondary AI models").
function assertPublishable(text) {
  const problems = []
  if (/[\u0600-\u06FF]/.test(text)) problems.push('contains Arabic text')
  if (/\$|usd\b|pricing|\bprice\b|per[- ]report|pay(ment)?[- ]?(method|model|only)|credit[- ]?model/i.test(text))
    problems.push('contains pricing/payment content')
  if (/\b(gemini|medgemma)\b/i.test(text)) problems.push('names an AI vendor/model (owner rule: use generic model naming)')
  if (problems.length) {
    console.error('PUBLISH BLOCKED by content guard:', problems.join('; '), '| text:', text.slice(0, 120))
    process.exit(2)
  }
}
assertPublishable(entry[slot])

// v2 strategy (2026-12-01): main post carries NO link (algorithm suppression);
// the platform link goes in a self-reply. Noon slot posts an image.
const isImageSlot = slot === 'noon' && entry.image !== undefined && bank.posters?.[entry.image]
const posterPath = (isImageSlot && existsSync(bank.posters[entry.image])) ? bank.posters[entry.image] : null
const text = `${entry[slot]}\n\n${PLATFORM_URL}`
const tweet = fitTweet(entry[slot])
console.log(`day=${dayIndex} (${entry.day}) slot=${slot} image=${!!posterPath}`)

// ── Telegram post (photo for noon, text otherwise) ─────────────────────
let msgId
if (posterPath) {
  const form = new FormData()
  form.append('chat_id', CHAT)
  form.append('photo', new Blob([readFileSync(posterPath)]), posterPath.split('/').pop())
  form.append('caption', text)
  const send = await fetch(`https://api.telegram.org/bot${TOKEN}/sendPhoto`, { method: 'POST', body: form })
  const result = await send.json()
  if (!result.ok) { console.error('Telegram sendPhoto failed:', JSON.stringify(result)); process.exit(1) }
  msgId = result.result?.message_id
} else {
  const send = await fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: CHAT, text, disable_web_page_preview: false }),
  })
  const result = await send.json()
  if (!result.ok) { console.error('Telegram send failed:', JSON.stringify(result)); process.exit(1) }
  msgId = result.result?.message_id
}
console.log(`telegram message_id=${msgId}`)

// ── X post: main (image at noon) → self-reply with link (non-fatal) ────
let mediaId = null
if (posterPath) { mediaId = await uploadXMedia(posterPath); if (!mediaId) console.error('continuing without image') }
const x = await postToX(tweet, null, mediaId)
if (x.ok) {
  console.log(`x post id=${x.id}`)
  const linkReply = await postToX(`${PLATFORM_URL}`, x.id)
  console.log(linkReply.ok ? `x link reply id=${linkReply.id}` : `x link reply failed: ${linkReply.status}`)
} else {
  console.error(`x post FAILED status=${x.status} body=${JSON.stringify(x.body).slice(0, 300)}`)
}

// ── publish-log.js update ──────────────────────────────────────────────
let log = readFileSync(LOG_PATH, 'utf8')
const anchorTxt = '];\n\nconst UPCOMING'
const slotSuffix = SLOT === 'on-demand' ? '-on-demand' : ''
const line = `  { date: "${dateKey}", time: "${timeKey}", platform: "Telegram", slot: "${slot}${slotSuffix}", url: "https://t.me/turdrugmart/${msgId}", status: "published", text: ${JSON.stringify(entry[slot].slice(0, 140))} },\n`
const xLine = x.ok
  ? `  { date: "${dateKey}", time: "${timeKey}", platform: "X", slot: "${slot}${slotSuffix}", url: "https://x.com/MedivisionPro/status/${x.id}", status: "published", text: ${JSON.stringify(entry[slot].slice(0, 140))} },\n`
  : `  { date: "${dateKey}", time: "${timeKey}", platform: "X", slot: "${slot}${slotSuffix}", url: "", status: "failed", text: ${JSON.stringify(('X post failed: HTTP ' + x.status + ' ' + JSON.stringify(x.body)).slice(0, 140))} },\n`
// FIX (2026-12-01): tolerate CRLF line endings in publish-log.js
const anchorRe = /\];\r?\n\r?\nconst UPCOMING/
if (!anchorRe.test(log)) { console.error('log anchor missing'); process.exit(1) }
log = log.replace(anchorRe, line + xLine + '];\n\nconst UPCOMING', 1)
writeFileSync(LOG_PATH, log)
console.log('publish-log.js updated')

// ── commit + push (GitHub Actions token via remote override) ───────────
const push = process.env.PUSH !== 'false'
if (push && process.env.GITHUB_ACTIONS === 'true') {
  const repo = process.env.GITHUB_REPOSITORY
  execSync(`git config user.name "mv-publisher[bot]" && git config user.email "41898282+github-actions[bot]@users.noreply.github.com"`)
  execSync(`git remote set-url origin https://x-access-token:${process.env.GITHUB_TOKEN}@github.com/${repo}.git`)
  execSync(`git add ${LOG_PATH}`)
  try { execSync('git commit -m "publish: telegram post via cloud pipeline" -q') } catch { console.log('nothing to commit') }
  try { execSync('git pull --rebase -q origin main && git push origin HEAD:main -q') }
  catch (e) { console.error('push failed:', e.message); process.exit(1) }
  console.log('pushed to main')
}
