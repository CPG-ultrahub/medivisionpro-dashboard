// سجل نشر MediVision — يُحدَّث تلقائيًا بعد كل منشور ناجح
// بنية السجل: {date, time, platform, slot, text, url, status}
const PUBLISH_LOG = [
  { date: "2026-11-29", time: "14:56", platform: "X", slot: "thread-1", url: "https://x.com/MedivisionPro/status/2127008756282302669", status: "published", text: "Introducing MediVision: an AI radiology report assistant built for clinician oversight..." },
  { date: "2026-11-29", time: "14:56", platform: "X", slot: "thread-2", url: "https://x.com/MedivisionPro/status/2127010337027244518", status: "published", text: "MediVision does not replace radiologists..." },
  { date: "2026-11-29", time: "15:40", platform: "X", slot: "thread-3", url: "https://x.com/MedivisionPro/status/2127015441700700204", status: "published", text: "Supporters receive an on-chain donation receipt badge..." },
  { date: "2026-11-29", time: "16:20", platform: "X", slot: "thread-4", url: "https://x.com/MedivisionPro/status/2127025560769777854", status: "published", text: "Treasury (multisig): 0xd0a6...9c89 — monthly use-of-funds reports..." },
  { date: "2026-11-29", time: "16:26", platform: "X", slot: "thread-5", url: "https://x.com/MedivisionPro/status/2127026584284483685", status: "published", text: "If you are a radiologist, clinical informaticist, security researcher..." },
  { date: "2026-11-29", time: "21:52", platform: "Telegram", slot: "pinned-welcome", url: "https://t.me/turdrugmart/9", status: "published", text: "Welcome to MediVision + donation boundaries + 5 rules — pinned via bot @DODLOLO_BOT" },
  { date: "2026-11-30", time: "10:18", platform: "X", slot: "morning", url: "https://x.com/MedivisionPro/status/2127303163153908015", status: "published", text: "MediVision workflow: draft, consistency flag, clinician review & approval — drafting support only, final interpretation stays with the radiologist" },
  { date: "2026-11-30", time: "10:20", platform: "Telegram", slot: "morning", url: "https://t.me/turdrugmart/11", status: "published", text: "Same morning workflow post with platform link" },
  { date: "2026-11-30", time: "14:49", platform: "X", slot: "noon", url: "https://x.com/MedivisionPro/status/2127368821791228029", status: "published", text: "Why transparent donations? They fund MediVision's engineering, evaluation, security review, and documentation. Supporter badges are donation receipts only - not equity, yield, or financial promises. Monthly reports will show how funds are used." },
  { date: "2026-11-30", time: "18:43", platform: "Telegram", slot: "noon", url: "https://t.me/turdrugmart/12", status: "published", text: "Our boundaries are explicit: we are not a replacement for the radiologist — a tool that assists, never decides." },
  { date: "2026-11-30", time: "20:41", platform: "Telegram", slot: "evening", url: "https://t.me/turdrugmart/13", status: "published", text: "Call for feedback: radiologists, health IT engineers, medical-record specialists — we want rigorous constructive criticism, not praise." },
  { date: "2026-11-30", time: "20:41", platform: "X", slot: "evening", url: "https://x.com/MedivisionPro/status/2127457977909039151", status: "published", text: "Call for feedback: radiologists, health IT engineers, medical-record specialists — we want rigorous constructive criticism, not praise." },
  { date: "2026-12-01", time: "03:22", platform: "Telegram", slot: "morning-on-demand", url: "https://t.me/turdrugmart/14", status: "published", text: "The workflow: structured draft — consistency check — physician review — final approval. A human is always in the loop." },
  { date: "2026-12-01", time: "03:22", platform: "X", slot: "morning-on-demand", url: "https://x.com/MedivisionPro/status/2127558971481588087", status: "published", text: "The workflow: structured draft — consistency check — physician review — final approval. A human is always in the loop." },
  { date: "2026-12-01", time: "10:49", platform: "Telegram", slot: "morning-on-demand", url: "https://t.me/turdrugmart/15", status: "published", text: "AI in radiology has an evaluation problem: everyone demos on easy cases. We regression-test every prompt version against 8 organ packs befor" },
  { date: "2026-12-01", time: "10:49", platform: "X", slot: "morning-on-demand", url: "https://x.com/MedivisionPro/status/2127671302982975704", status: "published", text: "AI in radiology has an evaluation problem: everyone demos on easy cases. We regression-test every prompt version against 8 organ packs befor" },
  { date: "2026-12-01", time: "16:32", platform: "Telegram", slot: "noon-on-demand", url: "https://t.me/turdrugmart/16", status: "published", text: "DICOM-native ingestion, ROI selection, structured Findings and Impression — the reporting layer that sits downstream of every modality you already use." },
  { date: "2026-12-01", time: "16:32", platform: "X", slot: "noon-on-demand", url: "https://x.com/MedivisionPro/status/2127757976337285277", status: "published", text: "DICOM-native ingestion, ROI selection, structured Findings and Impression — the reporting layer that sits downstream of every modality you already use." },
  { date: "2026-12-01", time: "22:34", platform: "X", slot: "evening-on-demand", url: "https://x.com/MedivisionPro/status/2127849015307825356", status: "published", text: "Teleradiologists reading for multiple sites: what is the worst part of switching between facilities — different templates, different PACS, or different clinical questions? #teleradiology #radiology" },
];

const UPCOMING = [
  { slot: "morning", label: "الصباح — قيمة/تثقيف", time: "10:15" },
  { slot: "noon", label: "الظهر — شفافية/ثقة", time: "14:40" },
  { slot: "evening", label: "المساء — تفاعل/مجتمع", time: "20:25" }
];
