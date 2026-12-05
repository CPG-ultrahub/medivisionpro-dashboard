// Content-guard check for a candidate post (owner rules 2026-12-03).
const text = process.argv[2]
const problems = []
if (/[\u0600-\u06FF]/.test(text)) problems.push('Arabic text')
if (/\$|usd\b|pricing|\bprice\b|per[- ]report|pay(ment)?[- ]?(method|model|only)|credit[- ]?model/i.test(text)) problems.push('pricing/payment content')
if (/\b(gemini|medgemma)\b/i.test(text)) problems.push('AI vendor/model name')
if (text.length > 280) problems.push(`too long: ${text.length}`)
if (problems.length) { console.error('BLOCKED:', problems.join('; ')); process.exit(2) }
console.log('OK —', text.length, 'chars')
