// One-off: publish the investor workflow infographic to X + Telegram.
// Owner 2026-12-04. Reuses the publisher.mjs OAuth1.0a/Telegram approach.
import { readFileSync } from 'node:fs'
import { createHmac, randomBytes } from 'node:crypto'

const IMAGE = process.argv[2]
const TWEET_TEXT = process.argv[3]
const TG_CAPTION = process.argv[4]
if (!IMAGE || !TWEET_TEXT || !TG_CAPTION) { console.error('usage: node publish-infographic.mjs <img> <tweet> <tg-caption>'); process.exit(1) }

const enc = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())
const [API_KEY, API_SECRET, TOKEN, TOKEN_SECRET] = [process.env.X_API_KEY, process.env.X_API_SECRET, process.env.X_ACCESS_TOKEN, process.env.X_ACCESS_SECRET]

function oauthHeader(url, method) {
  const params = {
    oauth_consumer_key: API_KEY, oauth_nonce: randomBytes(16).toString('hex'),
    oauth_signature_method: 'HMAC-SHA1', oauth_timestamp: Math.floor(Date.now() / 1000).toString(),
    oauth_token: TOKEN, oauth_version: '1.0',
  }
  const paramString = Object.keys(params).sort().map((k) => `${enc(k)}=${enc(params[k])}`).join('&')
  params.oauth_signature = createHmac('sha1', `${enc(API_SECRET)}&${enc(TOKEN_SECRET)}`).update(`${method}&${enc(url)}&${enc(paramString)}`).digest('base64')
  return 'OAuth ' + Object.entries(params).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${enc(k)}="${enc(v)}"`).join(', ')
}

async function uploadXMedia(filePath) {
  const url = 'https://upload.twitter.com/1.1/media/upload.json'
  const form = new FormData()
  form.append('media', new Blob([readFileSync(filePath)]), filePath.split(/[\\/]/).pop())
  const r = await fetch(url, { method: 'POST', headers: { Authorization: oauthHeader(url, 'POST') }, body: form })
  const body = await r.json().catch(() => ({}))
  if (!r.ok || !body.media_id_string) { console.error('media upload failed:', r.status, JSON.stringify(body).slice(0, 300)); return null }
  return body.media_id_string
}

async function postToX(tweet, mediaId) {
  const url = 'https://api.x.com/2/tweets'
  const payload = { text: tweet, media: { media_ids: [mediaId] } }
  const r = await fetch(url, { method: 'POST', headers: { Authorization: oauthHeader(url, 'POST'), 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
  const body = await r.json().catch(() => ({}))
  return { ok: r.status === 201, status: r.status, id: body?.data?.id, body }
}

async function postToTelegram(photo, caption) {
  const tgToken = process.env.TELEGRAM_BOT_TOKEN
  const form = new FormData()
  form.append('chat_id', '@turdrugmart')
  form.append('photo', new Blob([readFileSync(photo)]), photo.split(/[\\/]/).pop())
  form.append('caption', caption)
  const r = await fetch(`https://api.telegram.org/bot${tgToken}/sendPhoto`, { method: 'POST', body: form })
  const result = await r.json()
  return { ok: !!result.ok, body: result }
}

// ── Owner content guard (same rules as publisher.mjs) ──
function assertPublishable(text) {
  const problems = []
  if (/[\u0600-\u06FF]/.test(text)) problems.push('Arabic text')
  if (/\$|usd\b|pricing|\bprice\b|per[- ]report|pay(ment)?[- ]?(method|model|only)|credit[- ]?model/i.test(text)) problems.push('pricing/payment content')
  if (/\b(gemini|medgemma)\b/i.test(text)) problems.push('names an AI vendor/model')
  if (problems.length) { console.error('PUBLISH BLOCKED:', problems.join('; ')); process.exit(2) }
}
assertPublishable(TWEET_TEXT); assertPublishable(TG_CAPTION)

const mediaId = await uploadXMedia(IMAGE)
if (!mediaId) process.exit(1)
console.log('media id:', mediaId)
const x = await postToX(TWEET_TEXT, mediaId)
console.log('X:', x.ok ? `tweet ${x.id}` : `FAILED ${x.status} ${JSON.stringify(x.body).slice(0, 300)}`)
const tg = await postToTelegram(IMAGE, TG_CAPTION)
console.log('TG:', tg.ok ? 'sent' : `FAILED ${JSON.stringify(tg.body).slice(0, 300)}`)
process.exit(x.ok && tg.ok ? 0 : 1)
