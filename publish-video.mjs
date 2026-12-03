// publish-video.mjs — post an MP4 to X (chunked upload) + Telegram, then log.
// Usage: node publish-video.mjs <videoPath> <tweetText> [slotLabel]
// Env: X_API_KEY X_API_SECRET X_ACCESS_TOKEN X_ACCESS_SECRET TELEGRAM_BOT_TOKEN
import { createHmac, randomBytes } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'

const enc = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())
const C = { k: process.env.X_API_KEY, s: process.env.X_API_SECRET, t: process.env.X_ACCESS_TOKEN, ts: process.env.X_ACCESS_SECRET }
const TG = process.env.TELEGRAM_BOT_TOKEN
const CHAT = '@turdrugmart'
const PLATFORM_URL = 'https://app.medivisionpro.com/'

function authHeader(method, baseUrl, extraParams = {}) {
  const params = { oauth_consumer_key: C.k, oauth_nonce: randomBytes(16).toString('hex'), oauth_signature_method: 'HMAC-SHA1', oauth_timestamp: Math.floor(Date.now() / 1000).toString(), oauth_token: C.t, oauth_version: '1.0', ...extraParams }
  const all = Object.keys(params).sort().map((k) => `${enc(k)}=${enc(params[k])}`).join('&')
  params.oauth_signature = createHmac('sha1', `${enc(C.s)}&${enc(C.ts)}`).update(`${method}&${enc(baseUrl)}&${enc(all)}`).digest('base64')
  return 'OAuth ' + Object.entries(params).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${enc(k)}="${enc(v)}"`).join(', ')
}

async function xUploadVideo(filePath) {
  const UP = 'https://upload.twitter.com/1.1/media/upload.json'
  const video = readFileSync(filePath)
  const init = { command: 'INIT', total_bytes: String(video.length), media_type: 'video/mp4', media_category: 'amplify_video' }
  let r = await fetch(`${UP}?${new URLSearchParams(init)}`, { method: 'POST', headers: { Authorization: authHeader('POST', UP, init) } })
  let body = await r.json()
  if (!r.ok || !body.media_id_string) throw new Error('INIT failed: ' + r.status + ' ' + JSON.stringify(body).slice(0, 200))
  const mediaId = body.media_id_string
  const SEG = 4 * 1024 * 1024
  for (let seg = 0; seg * SEG < video.length; seg++) {
    const chunk = video.subarray(seg * SEG, Math.min((seg + 1) * SEG, video.length))
    const form = new FormData()
    form.append('command', 'APPEND'); form.append('media_id', mediaId); form.append('segment_index', String(seg))
    form.append('media', new Blob([chunk]), filePath.split(/[\\/]/).pop())
    r = await fetch(UP, { method: 'POST', headers: { Authorization: authHeader('POST', UP) }, body: form })
    if (r.status !== 204 && r.status !== 200) throw new Error('APPEND seg ' + seg + ' failed: ' + r.status + ' ' + (await r.text()).slice(0, 200))
  }
  const fin = { command: 'FINALIZE', media_id: mediaId }
  r = await fetch(`${UP}?${new URLSearchParams(fin)}`, { method: 'POST', headers: { Authorization: authHeader('POST', UP, fin) } })
  body = await r.json()
  let state = body.processing_info?.state
  while (state === 'pending' || state === 'in_progress') {
    await new Promise((res) => setTimeout(res, (body.processing_info?.check_after_secs || 2) * 1000))
    const st = { command: 'STATUS', media_id: mediaId }
    r = await fetch(`${UP}?${new URLSearchParams(st)}`, { headers: { Authorization: authHeader('GET', UP, st) } })
    body = await r.json(); state = body.processing_info?.state
  }
  if (state && state !== 'succeeded') throw new Error('processing failed: ' + JSON.stringify(body).slice(0, 200))
  return mediaId
}

async function postToX(payload) {
  const API = 'https://api.x.com/2/tweets'
  const r = await fetch(API, { method: 'POST', headers: { Authorization: authHeader('POST', API), 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
  const body = await r.json()
  return { ok: r.status === 201, status: r.status, id: body?.data?.id, body }
}

async function tgSendVideo(filePath, caption) {
  const video = readFileSync(filePath)
  const boundary = '----MV' + randomBytes(6).toString('hex')
  let data = ''
  data += `--${boundary}\r\nContent-Disposition: form-data; name="chat_id"\r\n\r\n${CHAT}\r\n`
  data += `--${boundary}\r\nContent-Disposition: form-data; name="caption"\r\n\r\n${caption}\r\n`
  data += `--${boundary}\r\nContent-Disposition: form-data; name="supports_streaming"\r\n\r\ntrue\r\n`
  data += `--${boundary}\r\nContent-Disposition: form-data; name="video"; filename="video.mp4"\r\nContent-Type: video/mp4\r\n\r\n`
  const tail = `\r\n--${boundary}--\r\n`
  const body = Buffer.concat([Buffer.from(data, 'utf8'), video, Buffer.from(tail, 'utf8')])
  const r = await fetch(`https://api.telegram.org/bot${TG}/sendVideo`, { method: 'POST', headers: { 'Content-Type': `multipart/form-data; boundary=${boundary}` }, body })
  const result = await r.json()
  if (!result.ok) throw new Error('telegram failed: ' + JSON.stringify(result).slice(0, 200))
  return result.result.message_id
}

// ── main ──────────────────────────────────────────────────────────────
const [videoPath, tweetText, slotLabel] = process.argv.slice(2)
if (!videoPath || !tweetText) { console.error('usage: node publish-video.mjs <videoPath> <tweetText> [slot]'); process.exit(1) }
// Hard guard (owner rules 2026-12-03): English-only, no pricing/payment content,
// never name underlying AI vendors/models (generic naming only)
if (/[\u0600-\u06FF]/.test(tweetText) || /\$|usd\b|pricing|\bprice\b|per[- ]report|pay(ment)?[- ]?(method|model|only)|credit[- ]?model/i.test(tweetText) || /\b(gemini|medgemma)\b/i.test(tweetText)) {
  console.error('PUBLISH BLOCKED by content guard:', tweetText.slice(0, 120)); process.exit(2)
}
const slot = slotLabel || 'video'
const now = new Date(Date.now() + 3 * 3600 * 1000)
const dateKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-${String(now.getUTCDate()).padStart(2, '0')}`
const timeKey = `${String(now.getUTCHours()).padStart(2, '0')}:${String(now.getUTCMinutes()).padStart(2, '0')}`

const mediaId = await xUploadVideo(videoPath)
console.log('media ready:', mediaId)
const x = await postToX({ text: tweetText, media: { media_ids: [mediaId] } })
if (!x.ok) { console.error('X post failed:', x.status, JSON.stringify(x.body).slice(0, 300)); process.exit(1) }
console.log('x main:', x.id)
const reply = await postToX({ text: PLATFORM_URL, reply: { in_reply_to_tweet_id: x.id } })
console.log('x link reply:', reply.ok ? reply.id : 'FAILED ' + reply.status)
const tgCap = `${tweetText}\n\n${PLATFORM_URL}`
const msgId = await tgSendVideo(videoPath, tgCap)
console.log('telegram:', msgId)

// update publish-log.js (CRLF-safe)
const LOG = 'publish-log.js'
let log = readFileSync(LOG, 'utf8')
const re = /\];\r?\n\r?\nconst UPCOMING/
const tgs = `  { date: "${dateKey}", time: "${timeKey}", platform: "Telegram", slot: "${slot}", url: "https://t.me/turdrugmart/${msgId}", status: "published", text: ${JSON.stringify(tweetText.slice(0, 140))} },\n`
const xs = `  { date: "${dateKey}", time: "${timeKey}", platform: "X", slot: "${slot}", url: "https://x.com/MedivisionPro/status/${x.id}", status: "published", text: ${JSON.stringify(tweetText.slice(0, 140))} },\n`
if (!re.test(log)) { console.error('log anchor missing'); process.exit(1) }
log = log.replace(re, tgs + xs + '];\n\nconst UPCOMING', 1)
writeFileSync(LOG, log)
console.log('log updated')
console.log('DONE', x.id, msgId)
