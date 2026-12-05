// Text-only post to X + Telegram (owner 2026-12-05).
import { createHmac, randomBytes } from 'node:crypto'
const TEXT = process.argv[2]
const TG_EXTRA = process.argv[3] || ''
if (!TEXT) { console.error('usage: node publish-text.mjs <tweet> [telegram-extra]'); process.exit(1) }

const enc = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())
const [API_KEY, API_SECRET, TOKEN, TOKEN_SECRET] = [process.env.X_API_KEY, process.env.X_API_SECRET, process.env.X_ACCESS_TOKEN, process.env.X_ACCESS_SECRET]

function oauthHeader(url, method) {
  const params = { oauth_consumer_key: API_KEY, oauth_nonce: randomBytes(16).toString('hex'), oauth_signature_method: 'HMAC-SHA1', oauth_timestamp: Math.floor(Date.now() / 1000).toString(), oauth_token: TOKEN, oauth_version: '1.0' }
  const paramString = Object.keys(params).sort().map((k) => `${enc(k)}=${enc(params[k])}`).join('&')
  params.oauth_signature = createHmac('sha1', `${enc(API_SECRET)}&${enc(TOKEN_SECRET)}`).update(`${method}&${enc(url)}&${enc(paramString)}`).digest('base64')
  return 'OAuth ' + Object.entries(params).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${enc(k)}="${enc(v)}"`).join(', ')
}

const x = await (async () => {
  const url = 'https://api.x.com/2/tweets'
  const r = await fetch(url, { method: 'POST', headers: { Authorization: oauthHeader(url, 'POST'), 'Content-Type': 'application/json' }, body: JSON.stringify({ text: TEXT }) })
  const body = await r.json().catch(() => ({}))
  return { ok: r.status === 201, status: r.status, id: body?.data?.id, body }
})()
console.log('X:', x.ok ? `tweet ${x.id}` : `FAILED ${x.status} ${JSON.stringify(x.body).slice(0, 300)}`)

const tg = await (async () => {
  const r = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: '@turdrugmart', text: TG_EXTRA ? `${TEXT}\n\n${TG_EXTRA}` : TEXT }),
  })
  const body = await r.json().catch(() => ({}))
  return { ok: !!body.ok, body }
})()
console.log('TG:', tg.ok ? 'sent' : `FAILED ${JSON.stringify(tg.body).slice(0, 300)}`)
process.exit(x.ok && tg.ok ? 0 : 1)
