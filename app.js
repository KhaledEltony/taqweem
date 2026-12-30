/* تقويم — التقويم الهجري ومواقيت الصلاة (بغداد)
   كل الحساب يجري على الجهاز. لا يُرسل أي شيء إلى أي سيرفر. */

/* ===================== ثوابت ===================== */
const CITY = { name: 'بغداد', lat: 33.3152, lng: 44.3661, tz: 3 }; // Asia/Baghdad، +03 بلا توقيت صيفي
const KAABA = { lat: 21.4225, lng: 39.8262 };

/* طريقة ديوان الوقف السني العراقي:
   الفجر 18° والعشاء 17° تحت الأفق (زاويتا رابطة العالم الإسلامي)، المغرب = غروب الشمس،
   والعصر على قول الجمهور (ظل المثل).
   دقائق الاحتياط: الظهر +5، العصر +3، المغرب +4، الشروق −1.
   المصدر: جدول ديوان الوقف السني المنشور لبغداد (مطابقة 2026) كما فُسِّر في مقارنات
   مستقلة (qurangallery.com/prayer/ar/calculation-methods، calculatorvip.com/prayer-times/iraq/baghdad).
   التقريب: للأعلى في أوقات الصلاة، وللأسفل في الشروق. */
const METHOD = {
  fajrAngle: 18,
  ishaAngle: 17,
  offsetsMin: { fajr: 0, sunrise: -1, dhuhr: 5, asr: 3, maghrib: 4, isha: 0 },
};

const PRAYER_ROWS = [
  { k: 'fajr', name: 'الفجر' },
  { k: 'sunrise', name: 'الشروق', sunrise: true },
  { k: 'dhuhr', name: 'الظهر' },
  { k: 'asr', name: 'العصر' },
  { k: 'maghrib', name: 'المغرب' },
  { k: 'isha', name: 'العشاء' },
];

const HIJRI_MONTHS = ['محرم', 'صفر', 'ربيع الأول', 'ربيع الآخر', 'جمادى الأولى', 'جمادى الآخرة',
  'رجب', 'شعبان', 'رمضان', 'شوال', 'ذو القعدة', 'ذو الحجة'];
const GREG_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const WEEK_ORDER = [6, 0, 1, 2, 3, 4, 5]; // الأسبوع يبدأ بالسبت
const WEEK_SHORT = ['سبت', 'أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة'];

const OCCASIONS = [
  { m: 9, d: 1, name: 'رمضان' },
  { m: 10, d: 1, name: 'عيد الفطر' },
  { m: 12, d: 10, name: 'عيد الأضحى' },
  { m: 12, d: 9, name: 'يوم عرفة' },
  { m: 1, d: 10, name: 'عاشوراء' },
  { m: 3, d: 12, name: 'المولد النبوي' },
  { m: 1, d: 1, name: 'رأس السنة الهجرية' },
];

/* ===================== أدوات ===================== */
const D2R = Math.PI / 180, R2D = 180 / Math.PI;
const pad2 = n => String(n).padStart(2, '0');
const fixAngle = a => a - 360 * Math.floor(a / 360);
const fixHour = h => h - 24 * Math.floor(h / 24);
const DAY_MS = 86400000;

function julianDay(y, m, d) {
  if (m <= 2) { y -= 1; m += 12; }
  const A = Math.floor(y / 100), B = 2 - A + Math.floor(A / 4);
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d + B - 1524.5;
}

function utcDate(y, m, d) { return new Date(Date.UTC(y, m - 1, d)); }
function addDays(date, n) { return new Date(date.getTime() + n * DAY_MS); }
function dayKey(date) { return date.toISOString().slice(0, 10); }
function daysBetween(a, b) { return Math.round((utcDate(b.getUTCFullYear(), b.getUTCMonth() + 1, b.getUTCDate()) - utcDate(a.getUTCFullYear(), a.getUTCMonth() + 1, a.getUTCDate())) / DAY_MS); }

/* ===================== مواقيت الصلاة ===================== */
function sunPos(jd) {
  const D = jd - 2451545.0;
  const g = fixAngle(357.529 + 0.98560028 * D);
  const q = fixAngle(280.459 + 0.98564736 * D);
  const L = fixAngle(q + 1.915 * Math.sin(g * D2R) + 0.020 * Math.sin(2 * g * D2R));
  const e = 23.439 - 0.00000036 * D;
  const RA = fixAngle(Math.atan2(Math.cos(e * D2R) * Math.sin(L * D2R), Math.cos(L * D2R)) * R2D) / 15;
  const decl = Math.asin(Math.sin(e * D2R) * Math.sin(L * D2R)) * R2D;
  const eqt = fixHour(q / 15 - RA + 12) - 12;
  return { decl, eqt };
}

function midDay(jd, t) {
  const s = sunPos(jd + t / 24);
  return fixHour(12 - s.eqt);
}

function sunAngleTime(jd, angle, t, ccw) {
  const decl = sunPos(jd + t / 24).decl;
  const noon = midDay(jd, t);
  const cosT = (-Math.sin(angle * D2R) - Math.sin(decl * D2R) * Math.sin(CITY.lat * D2R)) /
    (Math.cos(decl * D2R) * Math.cos(CITY.lat * D2R));
  if (cosT > 1 || cosT < -1) return NaN;
  const dt = Math.acos(cosT) * R2D / 15;
  return noon + (ccw ? -dt : dt);
}

function asrTime(jd, t, factor) {
  const decl = sunPos(jd + t / 24).decl;
  const angle = -Math.atan(1 / (factor + Math.tan(Math.abs(CITY.lat - decl) * D2R))) * R2D;
  return sunAngleTime(jd, angle, t, false);
}

/* أوقات اليوم بالساعة المحلية (كسر عشري) — قبل دقائق الاحتياط */
function rawTimes(y, m, d) {
  const jd = julianDay(y, m, d);
  const shift = CITY.tz - CITY.lng / 15;
  let t = { fajr: 5, sunrise: 6, dhuhr: 12, asr: 13, maghrib: 18, isha: 19 };
  let out = {};
  for (let pass = 0; pass < 3; pass++) {
    out = {
      fajr: sunAngleTime(jd, METHOD.fajrAngle, t.fajr, true),
      sunrise: sunAngleTime(jd, 0.833, t.sunrise, true),
      dhuhr: midDay(jd, t.dhuhr),
      asr: asrTime(jd, t.asr, 1),
      maghrib: sunAngleTime(jd, 0.833, t.maghrib, false),
      isha: sunAngleTime(jd, METHOD.ishaAngle, t.isha, false),
    };
    t = { ...out };
  }
  const res = {};
  for (const k in out) res[k] = out[k] + shift;
  return res;
}

/* أوقات الصلاة كتواريخ (UTC instants) ليوم ميلادي في بغداد */
function prayerTimesFor(y, m, d) {
  const raw = rawTimes(y, m, d);
  const base = Date.UTC(y, m - 1, d, 0, 0, 0) - CITY.tz * 3600000;
  const out = {};
  for (const k in raw) {
    if (!isFinite(raw[k])) { out[k] = null; continue; }
    const hours = raw[k] + METHOD.offsetsMin[k] / 60;
    const secs = Math.round(hours * 3600 / 60) * 60;
    out[k] = new Date(base + secs * 1000);
  }
  return out;
}

/* أجزاء التاريخ والوقت في بغداد */
const BGD_FMT = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Baghdad', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});
function baghdadParts(date) {
  const p = {};
  for (const part of BGD_FMT.formatToParts(date)) p[part.type] = part.value;
  return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, s: +p.second };
}
function baghdadToday(now) {
  const p = baghdadParts(now || new Date());
  return utcDate(p.y, p.m, p.d);
}

function fmtTime(date) {
  if (!date) return '—';
  const p = baghdadParts(date);
  let h = p.h % 12; if (h === 0) h = 12;
  return `${h}:${pad2(p.mi)} ${p.h < 12 ? 'ص' : 'م'}`;
}

/* ===================== التقويم الهجري ===================== */
let hijriFmt = null;
try {
  hijriFmt = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', {
    day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'UTC',
  });
} catch (e) { hijriFmt = null; }

function civilFromDate(date) { // خوارزمية حسابية احتياطية
  const jd = Math.floor(date.getTime() / DAY_MS) + 2440588;
  const l = jd - 1948440 + 10632;
  const n = Math.floor((l - 1) / 10631);
  let l2 = l - 10631 * n + 354;
  const j = Math.floor((10985 - l2) / 5316) * Math.floor((50 * l2) / 17719) +
    Math.floor(l2 / 5670) * Math.floor((43 * l2) / 15238);
  l2 = l2 - Math.floor((30 - j) / 15) * Math.floor((17719 * j) / 50) -
    Math.floor(j / 16) * Math.floor((15238 * j) / 43) + 29;
  const m = Math.floor((24 * l2) / 709);
  const d = l2 - Math.floor((709 * m) / 24);
  const y = 30 * n + j - 30;
  return { y, m, d };
}

let hijriAdjustDays = 0;
function hijriOf(date) {
  const adj = new Date(date.getTime() + hijriAdjustDays * DAY_MS);
  if (hijriFmt) {
    const parts = hijriFmt.formatToParts(adj);
    const get = t => { const p = parts.find(x => x.type === t); return p ? parseInt(p.value, 10) : NaN; };
    const y = get('year'), m = get('month'), d = get('day');
    if (y && m && d) return { y, m, d };
  }
  return civilFromDate(adj);
}

function hijriToDate(hy, hm, hd) {
  const est = Math.floor((hy - 1) * 354.367 + (hm - 1) * 29.53 + hd) + 1948439;
  let d = utcDate(1970, 1, 1 + (est - 2440588));
  d = addDays(d, -40);
  for (let i = 0; i < 120; i++) {
    const h = hijriOf(d);
    if (h.y === hy && h.m === hm && h.d === hd) return d;
    d = addDays(d, 1);
  }
  return null;
}

function hijriMonthLength(hy, hm) {
  const a = hijriToDate(hy, hm, 1);
  const b = hm === 12 ? hijriToDate(hy + 1, 1, 1) : hijriToDate(hy, hm + 1, 1);
  if (!a || !b) return 30;
  return daysBetween(a, b);
}

function hijriLabel(h) { return `${h.d} ${HIJRI_MONTHS[h.m - 1]} ${h.y} هـ`; }
function gregLabel(date) {
  const y = date.getUTCFullYear(), m = date.getUTCMonth() + 1, d = date.getUTCDate();
  return `${d} ${GREG_MONTHS[m - 1]} ${y}`;
}
function weekdayOf(date) { return WEEKDAYS[date.getUTCDay()]; }

/* ===================== المناسبات ===================== */
function nextOccasion(today) {
  const h = hijriOf(today);
  const candidates = [];
  for (const hy of [h.y, h.y + 1]) {
    for (const o of OCCASIONS) {
      const g = hijriToDate(hy, o.m, o.d);
      if (!g) continue;
      const diff = daysBetween(today, g);
      if (diff >= 0) candidates.push({ ...o, hy, date: g, diff });
    }
  }
  candidates.sort((a, b) => a.diff - b.diff);
  return candidates[0] || null;
}

/* ===================== الصلاة القادمة ===================== */
const PRAYER_KEYS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

function nextPrayer(now) {
  const p = baghdadParts(now);
  const today = prayerTimesFor(p.y, p.m, p.d);
  for (const k of PRAYER_KEYS) {
    if (today[k] && today[k] > now) return { key: k, at: today[k], tomorrow: false };
  }
  const t = addDays(utcDate(p.y, p.m, p.d), 1);
  const tp = baghdadParts(new Date(t.getTime() + 12 * 3600000));
  const tm = prayerTimesFor(tp.y, tp.m, tp.d);
  return { key: 'fajr', at: tm.fajr, tomorrow: true };
}

function currentPrayer(now) {
  const p = baghdadParts(now);
  const t = prayerTimesFor(p.y, p.m, p.d);
  let cur = null;
  for (const k of PRAYER_KEYS) if (t[k] && t[k] <= now) cur = k;
  return cur;
}

/* ===================== نص المدة ===================== */
function arUnit(n, one, two, few, many) {
  if (n === 1) return one;
  if (n === 2) return two;
  if (n >= 3 && n <= 10) return `${n} ${few}`;
  return `${n} ${many}`;
}
function countdownText(ms) {
  if (ms <= 0) return 'الآن';
  const totalMin = Math.ceil(ms / 60000);
  if (totalMin < 1) return 'بعد لحظات';
  const h = Math.floor(totalMin / 60), m = totalMin % 60;
  const parts = [];
  if (h > 0) parts.push(arUnit(h, 'ساعة', 'ساعتين', 'ساعات', 'ساعة'));
  if (m > 0) parts.push(arUnit(m, 'دقيقة', 'دقيقتين', 'دقائق', 'دقيقة'));
  return 'بعد ' + parts.join(' و');
}

/* ===================== القبلة ===================== */
function qiblaBearing(lat, lng) {
  const dL = (KAABA.lng - lng) * D2R;
  const f1 = lat * D2R, f2 = KAABA.lat * D2R;
  const y = Math.sin(dL);
  const x = Math.cos(f1) * Math.tan(f2) - Math.sin(f1) * Math.cos(dL);
  return (Math.atan2(y, x) * R2D + 360) % 360;
}

/* ===================== التشغيل ===================== */
function init() {
  const $ = id => document.getElementById(id);
  const store = {
    get(k, dflt) { try { const v = localStorage.getItem('taqweem.' + k); return v === null ? dflt : v; } catch (e) { return dflt; } },
    set(k, v) { try { localStorage.setItem('taqweem.' + k, v); } catch (e) { } },
  };

  /* ---- المظهر ---- */
  try {
    const qTheme = new URLSearchParams(location.search).get('theme');
    if (qTheme === 'dark' || qTheme === 'light') store.set('theme', qTheme);
  } catch (e) { }
  const themeBtn = $('themeBtn');
  function applyTheme() {
    const t = store.get('theme', 'auto');
    if (t === 'auto') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', t);
    themeBtn.textContent = t === 'dark' ? '☾' : t === 'light' ? '☀' : '◐';
  }
  themeBtn.addEventListener('click', () => {
    const order = ['auto', 'light', 'dark'];
    const cur = store.get('theme', 'auto');
    store.set('theme', order[(order.indexOf(cur) + 1) % 3]);
    applyTheme();
  });
  applyTheme();

  /* ---- تعديل الهجري ---- */
  hijriAdjustDays = parseInt(store.get('hijriAdjust', '0'), 10) || 0;
  const adjSel = $('hijriAdjust');
  adjSel.value = String(hijriAdjustDays);
  adjSel.addEventListener('change', () => {
    hijriAdjustDays = parseInt(adjSel.value, 10) || 0;
    store.set('hijriAdjust', String(hijriAdjustDays));
    renderToday();
    renderCalendar();
    renderConvert();
  });

  /* ---- التنبيه ---- */
  let preAlert = parseInt(store.get('preAlert', '10'), 10) || 0;
  const preSel = $('preAlert');
  preSel.value = String(preAlert);
  preSel.addEventListener('change', () => { preAlert = parseInt(preSel.value, 10) || 0; store.set('preAlert', String(preAlert)); });

  let audioCtx = null;
  function beep() {
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = 'sine'; o.frequency.value = 880;
      g.gain.setValueAtTime(0.0001, audioCtx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.25, audioCtx.currentTime + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 1.1);
      o.connect(g); g.connect(audioCtx.destination);
      o.start(); o.stop(audioCtx.currentTime + 1.2);
    } catch (e) { }
    if (navigator.vibrate) navigator.vibrate([180, 90, 180]);
  }
  document.addEventListener('click', () => { try { if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { } }, { once: true });

  function toast(msg) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 12000);
  }

  const alerted = new Set();
  function checkAlert(now) {
    if (!preAlert) return;
    const np = nextPrayer(now);
    const ms = np.at - now;
    const key = np.key + ':' + np.at.toISOString();
    if (ms > 0 && ms <= preAlert * 60000 && !alerted.has(key)) {
      alerted.add(key);
      const name = PRAYER_ROWS.find(r => r.k === np.key).name;
      toast(`باقي ${Math.ceil(ms / 60000)} دقيقة على ${name} — ${fmtTime(np.at)}`);
      beep();
    }
  }

  /* ---- التنقل ---- */
  const views = ['today', 'cal', 'convert', 'qibla', 'azkar'];
  function showView(v) {
    views.forEach(x => {
      const el = $('view-' + x);
      if (el) el.classList.toggle('on', x === v);
    });
    document.querySelectorAll('#tabbar button').forEach(b => b.classList.toggle('on', b.dataset.view === v));
    if (v === 'azkar') loadAzkar();
    window.scrollTo({ top: 0 });
    if (location.hash !== '#' + v) history.replaceState(null, '', '#' + v);
  }
  document.querySelectorAll('#tabbar button').forEach(b => b.addEventListener('click', () => showView(b.dataset.view)));

  /* ---- اليوم ---- */
  function renderToday() {
    const now = new Date();
    const p = baghdadParts(now);
    const today = utcDate(p.y, p.m, p.d);
    const h = hijriOf(today);

    $('heroWd').textContent = weekdayOf(today);
    $('heroHijri').textContent = `${h.d} ${HIJRI_MONTHS[h.m - 1]} ${h.y} هـ`;
    $('heroGreg').textContent = gregLabel(today);

    const times = prayerTimesFor(p.y, p.m, p.d);
    const np = nextPrayer(now);
    const cur = currentPrayer(now);
    const nameOf = k => (PRAYER_ROWS.find(r => r.k === k) || {}).name || k;
    $('nextName').textContent = nameOf(np.key) + (np.tomorrow ? ' (غدًا)' : '');
    $('nextTime').textContent = fmtTime(np.at);

    const list = $('timesList');
    list.innerHTML = '';
    PRAYER_ROWS.forEach(r => {
      const li = document.createElement('li');
      if (r.sunrise) li.className = 'sunrise';
      if (r.k === cur) li.classList.add('now');
      const a = document.createElement('span'); a.className = 'pname'; a.textContent = r.name;
      const b = document.createElement('span'); b.className = 'ptime'; b.textContent = fmtTime(times[r.k]);
      li.append(a, b);
      list.appendChild(li);
    });

    const occ = nextOccasion(today);
    if (occ) {
      $('occName').textContent = occ.name;
      $('occDays').textContent = occ.diff === 0 ? 'اليوم' :
        (occ.diff === 1 ? 'بكرة' : `بعد ${arUnit(occ.diff, 'يوم', 'يومين', 'أيام', 'يومًا')}`);
      $('occDate').textContent = `${occ.d} ${HIJRI_MONTHS[occ.m - 1]} ${occ.hy} هـ — ${gregLabel(occ.date)}`;
    }
  }

  function tickClock() {
    const now = new Date();
    const p = baghdadParts(now);
    let h = p.h % 12; if (h === 0) h = 12;
    const t = `${h}:${pad2(p.mi)} ${p.h < 12 ? 'ص' : 'م'}`;
    $('heroClock').textContent = `${h}:${pad2(p.mi)}`;
    $('clockMini').textContent = t;
    const np = nextPrayer(now);
    const ms = np.at - now;
    const cd = $('countdown');
    cd.textContent = ms <= 0 ? 'الآن' : countdownText(ms);
    cd.classList.toggle('soon', ms > 0 && ms < 15 * 60000);
    checkAlert(now);
  }

  /* ---- التقويم ---- */
  let calMode = store.get('calMode', 'hijri');
  let selDate = baghdadToday();
  let viewAnchor = null; // {y,m} للشهر المعروض

  document.querySelectorAll('#calMode button').forEach(b => {
    b.classList.toggle('on', b.dataset.mode === calMode);
    b.addEventListener('click', () => {
      calMode = b.dataset.mode;
      store.set('calMode', calMode);
      document.querySelectorAll('#calMode button').forEach(x => x.classList.toggle('on', x === b));
      viewAnchor = null;
      renderCalendar();
    });
  });

  $('calPrev').addEventListener('click', () => { shiftMonth(-1); });
  $('calNext').addEventListener('click', () => { shiftMonth(1); });
  $('calToday').addEventListener('click', () => { selDate = baghdadToday(); viewAnchor = null; renderCalendar(); });

  function shiftMonth(dir) {
    const a = viewAnchor || currentAnchor();
    if (calMode === 'hijri') {
      let m = a.m + dir, y = a.y;
      if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; }
      viewAnchor = { y, m };
    } else {
      let m = a.m + dir, y = a.y;
      if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; }
      viewAnchor = { y, m };
    }
    renderCalendar();
  }

  function currentAnchor() {
    if (calMode === 'hijri') {
      const h = hijriOf(selDate);
      return { y: h.y, m: h.m };
    }
    return { y: selDate.getUTCFullYear(), m: selDate.getUTCMonth() + 1 };
  }

  function renderCalendar() {
    const a = viewAnchor || currentAnchor();
    const grid = $('calGrid');
    const today = baghdadToday();
    grid.innerHTML = '';

    WEEK_SHORT.forEach(w => {
      const el = document.createElement('div');
      el.className = 'wd'; el.textContent = w;
      grid.appendChild(el);
    });

    let first, count;
    if (calMode === 'hijri') {
      first = hijriToDate(a.y, a.m, 1);
      count = hijriMonthLength(a.y, a.m);
      $('calTitle').textContent = `${HIJRI_MONTHS[a.m - 1]} ${a.y} هـ`;
    } else {
      first = utcDate(a.y, a.m, 1);
      count = new Date(Date.UTC(a.y, a.m, 0)).getUTCDate();
      $('calTitle').textContent = `${GREG_MONTHS[a.m - 1]} ${a.y}`;
    }
    if (!first) return;

    const offset = WEEK_ORDER.indexOf(first.getUTCDay());
    for (let i = 0; i < offset; i++) {
      const el = document.createElement('div');
      el.className = 'cell out';
      grid.appendChild(el);
    }
    for (let i = 0; i < count; i++) {
      const date = addDays(first, i);
      const h = hijriOf(date);
      const gd = date.getUTCDate();
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cell';
      if (date.getUTCDay() === 5) btn.classList.add('fri');
      if (dayKey(date) === dayKey(today)) btn.classList.add('today');
      if (dayKey(date) === dayKey(selDate)) btn.classList.add('sel');
      const d1 = document.createElement('span'); d1.className = 'd1';
      const d2 = document.createElement('span'); d2.className = 'd2';
      if (calMode === 'hijri') { d1.textContent = h.d; d2.textContent = gd; }
      else { d1.textContent = gd; d2.textContent = h.d; }
      btn.append(d1, d2);
      btn.addEventListener('click', () => { selDate = date; renderCalendar(); });
      grid.appendChild(btn);
    }

    const h = hijriOf(selDate);
    $('dayTitle').textContent = gregLabel(selDate);
    $('daySub').textContent = `${weekdayOf(selDate)} · ${h.d} ${HIJRI_MONTHS[h.m - 1]} ${h.y} هـ`;
    const times = prayerTimesFor(selDate.getUTCFullYear(), selDate.getUTCMonth() + 1, selDate.getUTCDate());
    const ul = $('dayTimes');
    ul.innerHTML = '';
    PRAYER_ROWS.forEach(r => {
      const li = document.createElement('li');
      if (r.sunrise) li.className = 'sunrise';
      const a1 = document.createElement('span'); a1.className = 'pname'; a1.textContent = r.name;
      const b1 = document.createElement('span'); b1.className = 'ptime'; b1.textContent = fmtTime(times[r.k]);
      li.append(a1, b1);
      ul.appendChild(li);
    });
  }

  /* ---- التحويل ---- */
  function makePicker(container, initial, onChange) {
    const daySel = document.createElement('select');
    const monSel = document.createElement('select');
    const yearSel = document.createElement('select');
    daySel.setAttribute('aria-label', 'اليوم');
    monSel.setAttribute('aria-label', 'الشهر');
    yearSel.setAttribute('aria-label', 'السنة');
    for (let i = 1; i <= 31; i++) daySel.add(new Option(String(i), String(i)));
    GREG_MONTHS.forEach((nm, i) => monSel.add(new Option(nm, String(i + 1))));
    const nowY = baghdadToday().getUTCFullYear();
    for (let y = nowY; y >= nowY - 100; y--) yearSel.add(new Option(String(y), String(y)));
    container.append(daySel, monSel, yearSel);
    const get = () => {
      const y = +yearSel.value, m = +monSel.value;
      let d = +daySel.value;
      const dim = new Date(Date.UTC(y, m, 0)).getUTCDate();
      if (d > dim) d = dim;
      return utcDate(y, m, d);
    };
    const set = date => {
      yearSel.value = String(date.getUTCFullYear());
      monSel.value = String(date.getUTCMonth() + 1);
      daySel.value = String(date.getUTCDate());
    };
    set(initial);
    [daySel, monSel, yearSel].forEach(s2 => s2.addEventListener('change', () => onChange(get())));
    return { get, set };
  }

  function diffYMD(from, to) {
    let y = to.getUTCFullYear() - from.getUTCFullYear();
    let m = to.getUTCMonth() - from.getUTCMonth();
    let d = to.getUTCDate() - from.getUTCDate();
    if (d < 0) {
      m--;
      const pm = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), 0)).getUTCDate();
      d += pm;
    }
    if (m < 0) { y--; m += 12; }
    return { y, m, d };
  }

  function renderG2H(date) {
    const h = hijriOf(date);
    $('g2hResult').innerHTML = `<b>${h.d} ${HIJRI_MONTHS[h.m - 1]} ${h.y} هـ</b>` +
      `<span class="small">${gregLabel(date)} · ${weekdayOf(date)}</span>`;
  }

  function renderAge(birth) {
    const today = baghdadToday();
    if (birth > today) { $('ageResult').textContent = 'التاريخ في المستقبل.'; return; }
    const g = diffYMD(birth, today);

    const hb = hijriOf(birth), ht = hijriOf(today);
    let hy = ht.y - hb.y, hm = ht.m - hb.m, hd = ht.d - hb.d;
    if (hd < 0) {
      hm--;
      const pmMonth = ht.m === 1 ? 12 : ht.m - 1;
      const pmYear = ht.m === 1 ? ht.y - 1 : ht.y;
      hd += hijriMonthLength(pmYear, pmMonth);
    }
    if (hm < 0) { hy--; hm += 12; }

    $('ageResult').innerHTML =
      `<b>${g.y} سنة و${g.m} شهر و${g.d} يوم</b><span class="small">بالميلادي — من ${gregLabel(birth)}</span>` +
      `<b style="display:block;margin-top:10px">${hy} سنة و${hm} شهر و${hd} يوم</b><span class="small">بالهجري — من ${hb.d} ${HIJRI_MONTHS[hb.m - 1]} ${hb.y} هـ</span>`;
  }

  let g2hPicker = null, agePicker = null;

  function renderConvert() {
    if (!g2hPicker) g2hPicker = makePicker($('g2hPicker'), baghdadToday(), d => renderG2H(d));
    if (!agePicker) agePicker = makePicker($('agePicker'), utcDate(1990, 1, 1), d => renderAge(d));

    const gd = g2hPicker.get();
    const h = hijriOf(gd);
    const dSel = $('h2gDay'), mSel = $('h2gMonth'), ySel = $('h2gYear');
    if (!dSel.options.length) {
      for (let i = 1; i <= 30; i++) dSel.add(new Option(String(i), String(i)));
      HIJRI_MONTHS.forEach((nm, i) => mSel.add(new Option(nm, String(i + 1))));
      for (let y = h.y - 60; y <= h.y + 10; y++) ySel.add(new Option(String(y), String(y)));
      dSel.value = String(h.d); mSel.value = String(h.m); ySel.value = String(h.y);
    }
    renderG2H(gd);
    updateH2G();
    renderAge(agePicker.get());
  }

  function updateH2G() {
    const d = +$('h2gDay').value, m = +$('h2gMonth').value, y = +$('h2gYear').value;
    const g = hijriToDate(y, m, d);
    $('h2gResult').innerHTML = g
      ? `<b>${gregLabel(g)}</b><span class="small">${d} ${HIJRI_MONTHS[m - 1]} ${y} هـ · ${weekdayOf(g)}</span>`
      : 'ما قدرتش أحوّل التاريخ ده.';
  }
  ['h2gDay', 'h2gMonth', 'h2gYear'].forEach(id => $(id).addEventListener('change', updateH2G));

  /* ---- القبلة ---- */
  const bearing = qiblaBearing(CITY.lat, CITY.lng);
  const bearingTxt = `${bearing.toFixed(1)}°`;
  $('bearingText').textContent = `${bearingTxt} من الشمال`;
  if ($('bearingInline')) $('bearingInline').textContent = bearingTxt;
  const ticks = $('dialTicks');
  for (let i = 0; i < 72; i++) {
    const el = document.createElement('i');
    el.style.transform = `rotate(${i * 5}deg)`;
    if (i % 6 === 0) el.classList.add('major');
    ticks.appendChild(el);
  }
  const dialEl = $('dial'), kaaba = $('kaaba'), needle = $('needle');
  const statusEl = $('compassStatus'), btnEl = $('compassBtn');
  const readEl = $('compassRead'), crHeading = $('crHeading'), crRel = $('crRel');

  const crAcc = $('crAcc');
  const stateEl = $('cstate');
  const COMPASS = { on: false, heading: null, painted: null, last: null, accuracy: null, absolute: false, relative: false, handler: null, timer: null, lastPaint: 0 };

  function paintStatic() {
    dialEl.style.transform = 'none';
    kaaba.style.transform = `rotate(${bearing}deg)`;
    needle.style.transform = `rotate(${bearing}deg)`;
    readEl.hidden = true;
    stateEl.textContent = 'اتجاه ثابت';
    stateEl.className = 'cstate';
    COMPASS.heading = null;
    COMPASS.painted = null;
    COMPASS.last = null;
  }

  function paintLive() {
    const h = COMPASS.heading;
    const rel = Math.round((bearing - h + 360) % 360) % 360;
    const now = Date.now();
    const moved = COMPASS.painted == null || Math.abs(((h - COMPASS.painted + 540) % 360) - 180) >= 1;
    if (!moved || (now - COMPASS.lastPaint < 60 && COMPASS.painted != null)) return;
    COMPASS.painted = h;
    COMPASS.lastPaint = now;

    dialEl.style.transform = `rotate(${-h}deg)`;
    kaaba.style.transform = `rotate(${bearing}deg)`;
    needle.style.transform = `rotate(${bearing}deg)`;
    readEl.hidden = false;
    stateEl.textContent = 'بوصلة حية';
    stateEl.className = 'cstate live';
    crHeading.textContent = `${h.toFixed(0)}°`;
    crRel.textContent = `${rel.toFixed(0)}°`;
    crAcc.textContent = (COMPASS.accuracy != null && COMPASS.accuracy >= 0) ? `±${Math.round(COMPASS.accuracy)}°` : 'غير معروفة';

    const near = rel <= 8 || rel >= 352;
    statusEl.className = 'status' + (near ? ' ok' : '');
    let msg = near ? 'أنت في اتجاه القبلة — كمّل على كده.' :
      `لف الموبايل ${rel < 180 ? 'يمين' : 'شمال'} بنحو ${Math.round(rel < 180 ? rel : 360 - rel)}°.`;
    if (COMPASS.accuracy != null && COMPASS.accuracy > 15) msg += ' الدقة ضعيفة — حرّك الموبايل على شكل 8 لمعايرة الحساس.';
    statusEl.textContent = msg;
  }

  function smoothHeading(h) {
    if (COMPASS.last == null) { COMPASS.last = h; return h; }
    const d = ((h - COMPASS.last + 540) % 360) - 180;
    if (Math.abs(d) > 45) { COMPASS.last = h; return h; }
    COMPASS.last = (COMPASS.last + d * 0.32 + 360) % 360;
    return COMPASS.last;
  }

  function onOrient(ev) {
    let h = null, abs = false;
    if (typeof ev.webkitCompassHeading === 'number' && isFinite(ev.webkitCompassHeading) && ev.webkitCompassHeading >= 0) {
      h = ev.webkitCompassHeading;
      abs = true;
      if (typeof ev.webkitCompassAccuracy === 'number' && ev.webkitCompassAccuracy >= 0) COMPASS.accuracy = ev.webkitCompassAccuracy;
    } else if (ev.absolute === true && typeof ev.alpha === 'number' && ev.alpha !== null) {
      h = (360 - ev.alpha) % 360;
      abs = true;
    }
    if (!abs) {
      if (typeof ev.alpha === 'number') COMPASS.relative = true;
      return;
    }
    COMPASS.absolute = true;
    COMPASS.heading = smoothHeading(h);
    paintLive();
  }

  function stopCompass(msg, warn) {
    if (COMPASS.handler) {
      window.removeEventListener('deviceorientationabsolute', COMPASS.handler, true);
      window.removeEventListener('deviceorientation', COMPASS.handler, true);
    }
    clearTimeout(COMPASS.timer);
    COMPASS.on = false;
    COMPASS.handler = null;
    btnEl.textContent = 'تشغيل البوصلة';
    btnEl.disabled = false;
    paintStatic();
    if (msg) {
      statusEl.className = 'status' + (warn ? ' warn' : '');
      statusEl.textContent = msg;
    }
  }

  btnEl.addEventListener('click', async () => {
    if (COMPASS.on) { stopCompass('البوصلة الحية متوقفة — الاتجاه الظاهر من الشمال الحقيقي.'); return; }

    if (typeof DeviceOrientationEvent === 'undefined') {
      stopCompass('البوصلة الحية مش متاحة على الموبايل ده — الاتجاه الظاهر ' + bearingTxt + ' من الشمال الحقيقي. وجّه أعلى الشاشة ناحية الشمال، ولو الحساس موجود حرّك الموبايل على شكل 8 وجرّب تاني.', true);
      return;
    }

    btnEl.disabled = true;
    statusEl.className = 'status';
    statusEl.textContent = 'بنجهّز حساسات الموبايل…';
    try {
      if (typeof DeviceOrientationEvent.requestPermission === 'function') {
        const res = await DeviceOrientationEvent.requestPermission();
        if (res !== 'granted') {
          stopCompass('ما تم السماح باستخدام البوصلة. تقدر تسمح بها من إعدادات المتصفح، أو تستعمل الزاوية من الشمال (' + bearingTxt + ').', true);
          return;
        }
      }
    } catch (e) {
      stopCompass('المتصفح رفض طلب البوصلة. استعمل الزاوية من الشمال (' + bearingTxt + ').', true);
      return;
    }

    btnEl.disabled = false;
    COMPASS.absolute = false;
    COMPASS.relative = false;
    COMPASS.handler = onOrient;
    window.addEventListener('deviceorientationabsolute', COMPASS.handler, true);
    window.addEventListener('deviceorientation', COMPASS.handler, true);
    COMPASS.on = true;
    btnEl.textContent = 'إيقاف البوصلة';
    statusEl.className = 'status';
    statusEl.textContent = 'بنستنى قراءة حقيقية من بوصلة الموبايل…';
    COMPASS.timer = setTimeout(() => {
      if (!COMPASS.on || COMPASS.absolute) return;
      if (COMPASS.relative) {
        stopCompass('البوصلة الحية مش متاحة على الموبايل ده — الجهاز بيبعت اتجاه نسبي بس مش قراءة من الشمال. الاتجاه الظاهر ' + bearingTxt + ' من الشمال الحقيقي. حرّك الموبايل على شكل 8 وجرّب تاني، أو وجّه أعلى الشاشة ناحية الشمال.', true);
      } else {
        stopCompass('البوصلة الحية مش متاحة على الموبايل ده — مفيش قراءة من الشمال. الاتجاه الظاهر ' + bearingTxt + ' من الشمال الحقيقي، وجّه أعلى الشاشة ناحية الشمال.', true);
      }
    }, 4000);
  });

  paintStatic();

  /* ---- الأذكار ---- */
  let azkarData = null, azkarMode = 'morning';
  document.querySelectorAll('#azkarMode button').forEach(b => {
    b.addEventListener('click', () => {
      azkarMode = b.dataset.mode;
      document.querySelectorAll('#azkarMode button').forEach(x => x.classList.toggle('on', x === b));
      renderAzkar();
    });
  });

  async function loadAzkar() {
    if (azkarData) { renderAzkar(); return; }
    try {
      const res = await fetch('./azkar.json', { cache: 'no-cache' });
      azkarData = await res.json();
      renderAzkar();
    } catch (e) {
      $('azkarList').textContent = 'ما قدرتش أحمّل الأذكار. جرّب تحديث الصفحة.';
    }
  }

  function renderAzkar() {
    if (!azkarData) return;
    const list = $('azkarList');
    list.innerHTML = '';
    const items = azkarData[azkarMode] || [];
    const today = dayKey(baghdadToday());
    items.forEach((item, i) => {
      const wrap = document.createElement('div');
      wrap.className = 'zk';
      const p = document.createElement('p');
      p.textContent = item.t;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cnt';
      const key = `azkar.${today}.${azkarMode}.${i}`;
      let count = parseInt(store.get(key, '0'), 10) || 0;
      const target = item.n || 1;
      const paint = () => {
        btn.textContent = count >= target ? `تم ✓ (${target})` : `${count} / ${target}`;
        wrap.classList.toggle('done', count >= target);
      };
      btn.addEventListener('click', () => {
        if (count < target) { count++; store.set(key, String(count)); paint(); if (navigator.vibrate) navigator.vibrate(12); }
      });
      paint();
      wrap.append(p, btn);
      list.appendChild(wrap);
    });
  }

  /* ---- بدء ---- */
  const startView = (location.hash || '').replace('#', '');
  showView(views.includes(startView) ? startView : 'today');
  renderToday();
  renderCalendar();
  renderConvert();
  tickClock();
  setInterval(tickClock, 1000);
  setInterval(renderToday, 60000);

  // تحديث اليوم عند تغيّر التاريخ
  let lastDay = dayKey(baghdadToday());
  setInterval(() => {
    const d = dayKey(baghdadToday());
    if (d !== lastDay) { lastDay = d; renderToday(); renderCalendar(); }
  }, 30000);

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => { }));
  }
}

if (typeof document !== 'undefined' && document.getElementById && document.getElementById('app')) {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
}
