'use strict';

const STORE_KEY = 'keuangan.v1';          // transaksi
const ACC_KEY = 'keuangan.accounts.v1';   // rekening
const COLORS = ['#7c3aed', '#2563eb', '#ea580c', '#0d9488', '#ca8a04', '#db2777', '#4b5563'];

const CATEGORIES = {
  out: [
    ['makan', '🍜', 'Makan & Minum'],
    ['transport', '🛵', 'Transportasi'],
    ['belanja', '🛒', 'Belanja'],
    ['tagihan', '💡', 'Tagihan'],
    ['pulsa', '📱', 'Pulsa & Internet'],
    ['kesehatan', '💊', 'Kesehatan'],
    ['hiburan', '🎬', 'Hiburan'],
    ['pendidikan', '📚', 'Pendidikan'],
    ['darurat', '🚨', 'Keperluan Darurat'],
    ['cicilan', '💳', 'Cicilan'],
    ['lainnya-out', '📦', 'Lainnya'],
  ],
  // Sumber pemasukan: [id, ikon, nama, rekening tujuan default]. Bisa diubah pengguna.
  in: [
    ['gaji', '💼', 'Gaji', 'payroll'],
    ['sampingan', '💻', 'Kerja Sampingan'],
    ['usaha', '🏪', 'Usaha'],
    ['bonus', '🎁', 'Bonus / Hadiah'],
    ['bunga', '🏦', 'Bunga Bank'],
    ['lainnya-in', '💰', 'Lainnya'],
  ],
};
const SRC_KEY = 'keuangan.sources.v1';
{ const saved = loadJSON(SRC_KEY); if (Array.isArray(saved) && saved.length) CATEGORIES.in = saved; }
let CAT_MAP;
function rebuildCatMap() {
  CAT_MAP = Object.fromEntries(
    [...CATEGORIES.out, ...CATEGORIES.in].map(([id, icon, name, account]) => [id, { icon, name, account }]));
  CAT_MAP.__div = { icon: '🪙', name: 'Dividen Saham' };
}
rebuildCatMap();

const DEFAULT_ACCOUNTS = [
  { id: 'payroll', name: 'Payroll', bank: 'Bank Ganesha', purpose: 'Tempat gaji masuk', payroll: true, color: COLORS[0] },
  { id: 'darurat', name: 'Dana Darurat', bank: 'BCA', purpose: 'Hanya dipakai saat darurat', color: COLORS[1] },
  { id: 'tahunan', name: 'Tabungan 1 Tahun', bank: 'BRI', purpose: 'Untuk kebutuhan 1 tahun ke depan', color: COLORS[2] },
  { id: 'belanja', name: 'Belanja Bulanan', bank: 'BNI', purpose: 'Kebutuhan belanja sebulan', color: COLORS[3] },
  { id: 'bebas', name: 'Serba Guna', bank: 'Bank Mandiri', purpose: 'Untuk apa saja', color: COLORS[4] },
].map((a) => ({ initial: 0, target: 0, monthly: 0, payroll: false, role: a.payroll ? 'payroll' : a.id === 'darurat' ? 'darurat' : a.id === 'belanja' ? 'harian' : '', ...a }));

const $ = (s) => document.querySelector(s);
const rupiah = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
const fmt = (n) => rupiah.format(n).replace(/\s/g, '');
const monthFmt = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' });
const dayFmt = new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long' });
const uid = () => crypto.randomUUID?.() || String(Date.now() + Math.random());
const num = (s) => Number(String(s).replace(/\D/g, '')) || 0;
const money = (n) => (n ? Number(n).toLocaleString('id-ID') : '');

let accounts = loadJSON(ACC_KEY) || structuredClone(DEFAULT_ACCOUNTS);
let txs = loadJSON(STORE_KEY) || [];
const STOCK_KEY = 'keuangan.stocks.v1';           // harga terakhir per kode saham
let stocks = loadJSON(STOCK_KEY) || {};
const PAYDAY_KEY = 'keuangan.payday';
const LOAN_KEY = 'keuangan.loans.v1';             // cicilan
let loans = loadJSON(LOAN_KEY) || [];
const EXISTING = '__existing'; // saham yang sudah dimiliki sebelum pakai aplikasi: tidak memotong saldo kas
migrate();
let view = new Date(); view.setDate(1);
let filterAcc = 'all';
let editingId = null;
let editingAccId = null;

function loadJSON(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
function save() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(txs));
    localStorage.setItem(ACC_KEY, JSON.stringify(accounts));
    localStorage.setItem(SRC_KEY, JSON.stringify(CATEGORIES.in));
    localStorage.setItem(STOCK_KEY, JSON.stringify(stocks));
    localStorage.setItem(LOAN_KEY, JSON.stringify(loans));
  } catch { toast('Gagal menyimpan data'); }
}
// Transaksi dari versi lama belum punya rekening: masukkan ke rekening payroll.
function migrate() {
  if (!accounts.length) accounts = structuredClone(DEFAULT_ACCOUNTS);
  const fallback = payrollAcc().id;
  let changed = false;
  txs.forEach((t) => { if (t.account !== EXISTING && (!t.account || !accById(t.account))) { t.account = fallback; changed = true; } });
  // Versi lama belum punya "fungsi rekening"
  accounts.forEach((a) => {
    if (a.role === undefined) {
      a.role = a.payroll ? 'payroll' : a.id === 'darurat' ? 'darurat' : a.id === 'belanja' ? 'harian' : '';
      changed = true;
    }
  });
  if (changed || !localStorage.getItem(ACC_KEY)) save();
}
function accById(id) { return accounts.find((a) => a.id === id); }
function payrollAcc() { return accounts.find((a) => a.payroll) || accounts[0]; }

function todayISO() {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
function monthKey(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; }
function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2400);
}

// Saldo setiap rekening = saldo awal + masuk − keluar ± transfer
function balances() {
  const bal = Object.fromEntries(accounts.map((a) => [a.id, a.initial || 0]));
  for (const t of txs) {
    if (t.account === EXISTING) continue; // saham lama: saldo kas tidak berubah
    if (t.type === 'in') bal[t.account] += t.amount;
    else if (t.type === 'out') bal[t.account] -= t.amount;
    else if (t.type === 'transfer') { bal[t.account] -= t.amount; bal[t.to] += t.amount; }
    else if (t.type === 'buy') bal[t.account] -= t.amount;              // uang keluar untuk beli saham
    else if (t.type === 'sell' || t.type === 'div') bal[t.account] += t.amount;
  }
  return bal;
}
const isIncome = (t) => t.type === 'in' || t.type === 'div';
const STOCK_TYPES = ['buy', 'sell', 'div'];
const LOT = 100; // 1 lot = 100 lembar (BEI)

// Portofolio dengan metode harga rata-rata. exclude = id transaksi yang sedang diubah.
// Kunci harga: saham pakai kode langsung (kompatibel versi lama), kripto diberi awalan
const priceKey = (kind, code) => (kind === 'kripto' ? `kripto:${code}` : code);
// Kurs USDT → Rupiah (diisi saat transaksi USDT, di "Update harga", atau diambil dari Indodax)
const FX_KEY = 'fx:USDT';
const fxRate = () => stocks[FX_KEY]?.price || 0;
const toIdr = (price, quote) => (quote === 'USDT' ? price * fxRate() : price);
// Jumlah unit transaksi: saham = lot × 100 lembar, kripto = jumlah koin
const txUnits = (t) => (t.kind === 'kripto' ? t.qty : t.lots * LOT);
function fmtDec(n, max = 8) { return Number(n).toLocaleString('id-ID', { maximumFractionDigits: max }); }
function fmtPrice(p) { return p >= 1000 ? Math.round(p).toLocaleString('id-ID') : fmtDec(p, 6); }
// Portofolio dengan metode harga rata-rata. exclude = id transaksi yang sedang diubah.
function portfolio(exclude) {
  const h = {};
  const get = (kind, code) => (h[`${kind}:${code}`] ||= { kind, code, units: 0, cost: 0, costQ: 0, realized: 0, div: 0 });
  txs.filter((t) => STOCK_TYPES.includes(t.type) && t.id !== exclude)
    .sort((a, b) => a.date.localeCompare(b.date) || a.created - b.created)
    .forEach((t) => {
      const s = get(t.kind || 'saham', t.code);
      if (t.type === 'buy') {
        s.units += txUnits(t); s.cost += t.amount;
        // Modal dalam USDT dicatat terpisah supaya harga rata-rata USDT tetap akurat
        if (t.quote === 'USDT') { s.hasUsdt = true; s.costQ += txUnits(t) * t.price + (t.fee || 0) / (t.rate || 1); }
        else s.hasIdr = true;
      } else if (t.type === 'sell') {
        const u = txUnits(t);
        if (u > s.units + 1e-9) s.oversold = true;
        const sold = Math.min(u, s.units);
        const basis = s.units ? (s.cost / s.units) * sold : 0;
        s.costQ -= s.units ? (s.costQ / s.units) * sold : 0;
        s.cost -= basis; s.units -= sold; s.realized += t.amount - basis;
        if (s.units <= 1e-12) { s.units = 0; s.cost = 0; s.costQ = 0; }
      } else s.div += t.amount;
    });
  return Object.values(h).map((s) => {
    s.lots = s.kind === 'saham' ? s.units / LOT : 0;
    s.avg = s.units ? s.cost / s.units : 0;
    // Mata uang harga mengikuti transaksinya. Harga tersimpan dalam mata uang lain (mis. data lama) diabaikan.
    s.quote = s.hasUsdt && !s.hasIdr ? 'USDT' : 'IDR';
    const raw = stocks[priceKey(s.kind, s.code)];
    const stored = raw && (raw.quote || 'IDR') === s.quote ? raw : null;
    // Harga rata-rata ditampilkan dalam mata uang harga aset ini
    s.avgShow = s.quote === 'USDT' ? (s.hasUsdt && !s.hasIdr && s.units ? s.costQ / s.units : (fxRate() ? s.avg / fxRate() : 0)) : s.avg;
    s.price = stored?.price || s.avgShow;
    s.value = s.quote === 'USDT' && !stored?.price ? Math.round(s.cost) : Math.round(s.units * toIdr(s.price, s.quote));
    s.pl = s.value - s.cost;
    s.plPct = s.cost ? (s.pl / s.cost) * 100 : 0;
    return s;
  }).sort((a, b) => b.value - a.value || a.code.localeCompare(b.code));
}
// Rata-rata pengeluaran per bulan (3 bulan terakhir, minimal 1 bulan data)
function avgMonthlyOut() {
  const now = new Date(), keys = [0, 1, 2].map((i) => monthKey(new Date(now.getFullYear(), now.getMonth() - i, 1)));
  const sums = keys.map((k) => txs.filter((t) => t.type === 'out' && t.date.startsWith(k)).reduce((a, t) => a + t.amount, 0));
  const months = Math.max(1, sums.reduce((n, v, i) => (v > 0 ? i + 1 : n), 1));
  return sums.slice(0, months).reduce((a, b) => a + b, 0) / months || 0;
}
function getPayday() { const d = Number(localStorage.getItem(PAYDAY_KEY)); return d >= 1 && d <= 31 ? d : 25; }
// Hari tersisa sampai gajian berikutnya (hari ini dihitung)
function daysToPayday() {
  const now = new Date(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const pd = getPayday();
  const at = (y, m) => new Date(y, m, Math.min(pd, new Date(y, m + 1, 0).getDate()));
  let next = at(today.getFullYear(), today.getMonth());
  if (next <= today) next = at(today.getFullYear(), today.getMonth() + 1);
  return { days: Math.round((next - today) / 864e5), date: next };
}
// Uang yang masuk ke rekening pada bulan tertentu (gaji/transfer masuk)
function depositsInMonth(accId, key) {
  return txs.filter((t) => t.date.startsWith(key) &&
    ((t.type === 'transfer' && t.to === accId) || (isIncome(t) && t.account === accId)))
    .reduce((a, t) => a + t.amount, 0);
}

// ---------- Animasi & efek ----------
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
// Angka "berjalan" dari nilai lama ke nilai baru
function setMoney(el, value) {
  const from = Number(el.dataset.v ?? 0);
  el.dataset.v = value;
  cancelAnimationFrame(el._raf);
  if (reduceMotion || from === value) { el.textContent = fmt(value); return; }
  const start = performance.now(), dur = 800;
  const step = (now) => {
    const k = Math.min(1, (now - start) / dur), e = 1 - Math.pow(1 - k, 4);
    el.textContent = fmt(Math.round(from + (value - from) * e));
    if (k < 1) el._raf = requestAnimationFrame(step);
  };
  el._raf = requestAnimationFrame(step);
}
function confetti(n = 70) {
  if (reduceMotion) return;
  const box = document.createElement('div'); box.className = 'confetti';
  const colors = ['#c9a24a', '#e2c171', '#1a7a64', '#3cc7a6', '#fb8a5c', '#7c3aed', '#2563eb'];
  for (let i = 0; i < n; i++) {
    const p = document.createElement('i');
    p.style.left = Math.random() * 100 + 'vw';
    p.style.background = colors[i % colors.length];
    p.style.setProperty('--x', (Math.random() * 160 - 80) + 'px');
    p.style.setProperty('--r', (Math.random() * 900 - 450) + 'deg');
    p.style.setProperty('--d', (1.4 + Math.random() * 1.4) + 's');
    p.style.animationDelay = Math.random() * .25 + 's';
    if (i % 3 === 0) { p.style.borderRadius = '50%'; p.style.width = p.style.height = '8px'; }
    box.appendChild(p);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 3200);
}
const buzz = () => navigator.vibrate?.(12);
// Singkatan: 1.500.000 -> "1,5 jt"
function fmtShort(n) {
  const a = Math.abs(n), s = n < 0 ? '−' : '';
  const f = (v) => v.toLocaleString('id-ID', { maximumFractionDigits: 1 });
  if (a >= 1e9) return `${s}${f(a / 1e9)} M`;
  if (a >= 1e6) return `${s}${f(a / 1e6)} jt`;
  if (a >= 1e3) return `${s}${f(a / 1e3)} rb`;
  return `${s}${a}`;
}
function initials(a) {
  // Pakai kata pertama yang "utama" saja (abaikan keterangan dalam kurung)
  const words = (a.bank || a.name).replace(/\(.*?\)/g, '').replace(/^bank\s+/i, '').replace(/[^\p{L}\p{N}\s]/gu, '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '•';
  if (words[0].length <= 4 && words.length === 1) return words[0].toUpperCase();
  return (words.length > 1 ? words.map((w) => w[0]).join('') : words[0].slice(0, 3)).slice(0, 3).toUpperCase();
}

// ---------- Render ----------
let animateList = true, freshId = null, reached = null;

function render() { renderSummary(); renderList(); renderLoans(); renderProfile(); }

function renderSummary() {
  const key = monthKey(view);
  const bal = balances();

  // Kekayaan = kas + saham
  const cash = Object.values(bal).reduce((a, b) => a + b, 0);
  const port = portfolio();
  const open = port.filter((s) => s.units > 0);
  const sum = (arr, k) => arr.reduce((a, s) => a + s[k], 0);
  const stockValue = sum(open, 'value'), stockCost = sum(open, 'cost');
  const stockPl = stockValue - stockCost;
  const ofKind = (k) => open.filter((s) => s.kind === k);
  const sahamV = sum(ofKind('saham'), 'value'), sahamC = sum(ofKind('saham'), 'cost');
  const kriptoV = sum(ofKind('kripto'), 'value'), kriptoC = sum(ofKind('kripto'), 'cost');
  setMoney($('#netWorth'), cash + stockValue);
  setMoney($('#totalBalance'), cash);
  setMoney($('#heroStock'), sahamV);
  setMoney($('#heroCrypto'), kriptoV);
  const plTxt = (v, pct) => `${v >= 0 ? '+' : '−'}${fmtShort(Math.abs(Math.round(v)))}${pct !== undefined ? ` (${v >= 0 ? '+' : '−'}${Math.abs(pct).toLocaleString('id-ID', { maximumFractionDigits: 1 })}%)` : ''}`;
  const setPl = (el, v, c) => { el.textContent = c ? plTxt(v, (v / c) * 100) : ''; el.dataset.sign = v >= 0 ? 'up' : 'down'; };
  setPl($('#heroStockPl'), sahamV - sahamC, sahamC);
  setPl($('#heroCryptoPl'), kriptoV - kriptoC, kriptoC);
  $('#heroCryptoRow').hidden = !port.some((s) => s.kind === 'kripto');
  const total = Math.max(1, Math.max(0, cash) + stockValue);
  $('#splitCash').style.width = `${(Math.max(0, cash) / total) * 100}%`;
  $('#splitStock').style.width = `${(sahamV / total) * 100}%`;
  $('#splitCrypto').style.width = `${(kriptoV / total) * 100}%`;

  // Portofolio saham
  setMoney($('#stockValue'), stockValue);
  setMoney($('#stockCost'), stockCost);
  $('#stockPl').textContent = stockCost ? plTxt(stockPl, (stockPl / stockCost) * 100) : 'Rp0';
  $('#stockPl').dataset.sign = stockPl >= 0 ? 'up' : 'down';
  const realized = port.reduce((a, s) => a + s.realized, 0);
  $('#stockRealized').textContent = realized ? plTxt(realized) : 'Rp0';
  $('#stockRealized').dataset.sign = realized >= 0 ? 'up' : 'down';
  setMoney($('#stockDiv'), port.reduce((a, s) => a + s.div, 0));
  $('#investSplit').innerHTML = open.length ? `<span><i class="dot-stock"></i>Saham ${fmt(sahamV)}</span><span><i class="dot-crypto"></i>Kripto ${fmt(kriptoV)}</span>` : '';
  const group = (kind) => ofKind(kind).map((s) => `
    <button class="hold" data-key="${s.kind}:${esc(s.code)}">
      <span class="stock-chip" data-kind="${s.kind}">${esc(s.code)}</span>
      <span class="hold-info"><b>${s.kind === 'kripto' ? `${fmtDec(s.units)} ${esc(s.code)}` : `${fmtDec(s.lots)} lot`}</b><small>${fmtPrice(s.avgShow)} → ${fmtPrice(s.price)}${s.quote === 'USDT' ? ' USDT' : ''}</small></span>
      <span class="hold-val"><b class="money-val">${fmt(s.value)}</b><small class="pl" data-sign="${s.pl >= 0 ? 'up' : 'down'}">${plTxt(s.pl, s.plPct)}</small></span>
    </button>`).join('');
  const groups = ['saham', 'kripto'].filter((k) => ofKind(k).length)
    .map((k) => `<div class="hold-group"><small class="hold-label">${KIND[k].label}</small>${group(k)}</div>`).join('');
  $('#holdings').innerHTML = groups ||
    `<div class="hold-empty"><p class="muted small">Belum ada investasi di sini.</p>
      <div class="row"><button class="btn-primary small-btn" data-existing="saham">📥 Saham yang sudah dimiliki</button>
      <button class="btn-ghost small-btn" data-existing="kripto">🪙 Kripto (mis. Indodax)</button></div>
      <p class="muted small">Aset lama dicatat tanpa memotong saldo bank. Untuk pembelian baru, pakai tombol <b>Beli</b>.</p></div>`;

  // Jatah aman dibelanjakan hari ini (dari rekening belanja harian)
  const daily = accounts.filter((a) => a.role === 'harian');
  $('#safeCard').hidden = !daily.length;
  if (daily.length) {
    const today = todayISO();
    const spentToday = txs.filter((t) => t.type === 'out' && t.date === today && daily.some((a) => a.id === t.account))
      .reduce((a, t) => a + t.amount, 0);
    const now = daily.reduce((a, d) => a + bal[d.id], 0);
    const { days, date } = daysToPayday();
    // Cicilan dari rekening harian yang jatuh tempo sebelum gajian disisihkan dulu
    const reserve = loans.map((l) => [l, loanStatus(l)])
      .filter(([l, st]) => !st.done && !st.paidThisMonth && daily.some((d) => d.id === l.account) && st.due < date)
      .reduce((a, [, st]) => a + st.next, 0);
    const allowance = Math.max(0, (now + spentToday - reserve) / days);
    const left = allowance - spentToday;
    setMoney($('#safeToday'), Math.max(0, Math.round(left)));
    $('#safeToday').classList.toggle('over', left < 0);
    $('#safeBar').style.width = `${allowance ? Math.min(100, (spentToday / allowance) * 100) : 0}%`;
    $('#safeBar').classList.toggle('over', left < 0);
    $('#safeDays').textContent = `${days} hari lagi gajian`;
    const dfmt = date.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
    $('#safeInfo').innerHTML = left < 0
      ? `Hari ini sudah lewat <b>${fmt(Math.round(-left))}</b> dari jatah ${fmt(Math.round(allowance))}. Besok jatahnya menyesuaikan.`
      : `Jatah ${fmt(Math.round(allowance))}/hari dari saldo ${esc(daily.map((d) => d.name).join(' + '))} ${fmt(now)} sampai gajian ${dfmt}${reserve ? ` · sudah disisihkan cicilan ${fmt(reserve)}` : ''}${spentToday ? ` · terpakai hari ini ${fmt(spentToday)}` : ''}.`;
  }
  // Ringkasan bulan berjalan di beranda
  const nowKey = monthKey(new Date());
  setMoney($('#homeIn'), txs.filter((t) => isIncome(t) && t.date.startsWith(nowKey)).reduce((a, t) => a + t.amount, 0));
  setMoney($('#homeOut'), txs.filter((t) => t.type === 'out' && t.date.startsWith(nowKey)).reduce((a, t) => a + t.amount, 0));
  const avgOut = avgMonthlyOut();

  // Rekening
  const nowReached = new Set(accounts.filter((a) => a.target && bal[a.id] >= a.target).map((a) => a.id));
  if (reached) {
    const hit = accounts.find((a) => nowReached.has(a.id) && !reached.has(a.id));
    if (hit) { confetti(110); setTimeout(() => toast(`🎉 Target "${hit.name}" tercapai!`), 300); }
  }
  reached = nowReached;

  const narrow = accounts.filter((a) => !a.payroll).length;
  $('#accounts').innerHTML = accounts.map((a, i) => {
    const b = bal[a.id];
    const pct = a.target ? Math.min(100, Math.max(0, Math.round((b / a.target) * 100))) : 0;
    const dep = depositsInMonth(a.id, key);
    const isLastOdd = !a.payroll && narrow % 2 === 1 && i === accounts.length - 1;
    const wide = a.payroll || isLastOdd;
    return `<button class="acc ${wide ? 'wide' : ''}" data-acc="${a.id}" style="--c:${a.color}">
      <div class="acc-head">
        <span class="acc-chip">${esc(initials(a))}</span>
        <span class="acc-title"><span class="acc-name">${esc(a.name)}</span><span class="acc-bank">${esc(a.bank || '—')}${a.role === 'harian' ? ' · Harian' : a.role === 'darurat' ? ' · Darurat' : ''}</span></span>
        ${a.payroll ? '<span class="badge">Payroll</span>' : ''}
      </div>
      <span class="acc-bal ${b < 0 ? 'neg' : ''}">${fmt(b)}</span>
      ${wide && a.purpose ? `<div class="acc-purpose">${esc(a.purpose)}</div>` : ''}
      ${a.target ? `<div class="bar"><i style="width:${pct}%"></i></div>
        <div class="acc-meta"><span class="${pct >= 100 ? 'ok' : ''}">${pct >= 100 ? 'Tercapai 🎉' : `${pct}% target`}</span><span>${fmtShort(a.target)}</span></div>` : ''}
      ${a.role === 'darurat' && avgOut > 0 ? `<div class="acc-meta"><span>🛡️ Cukup untuk</span><span class="${b / avgOut >= 6 ? 'ok' : ''}">${(Math.max(0, b) / avgOut).toLocaleString('id-ID', { maximumFractionDigits: 1 })} bln</span></div>` : ''}
      ${a.monthly ? `<div class="acc-meta"><span>Setoran</span><span class="${dep >= a.monthly ? 'ok' : ''}">${fmtShort(dep)} / ${fmtShort(a.monthly)}${dep >= a.monthly ? ' ✓' : ''}</span></div>` : ''}
    </button>`;
  }).join('');

  // Ringkasan bulan (transfer tidak dihitung)
  $('#monthLabel').textContent = monthFmt.format(view);
  const monthTx = txs.filter((t) => t.date.startsWith(key));
  const totalIn = monthTx.filter(isIncome).reduce((a, t) => a + t.amount, 0);
  const totalOut = monthTx.filter((t) => t.type === 'out').reduce((a, t) => a + t.amount, 0);
  setMoney($('#totalIn'), totalIn);
  setMoney($('#totalOut'), totalOut);
  setMoney($('#net'), totalIn - totalOut);
  $('#net').style.color = totalIn - totalOut < 0 ? 'var(--out)' : '';

  const byCat = {};
  monthTx.filter((t) => t.type === 'out').forEach((t) => { byCat[t.category] = (byCat[t.category] || 0) + t.amount; });
  const rows = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  $('#breakdown').innerHTML = rows.length
    ? rows.map(([c, v]) => {
        const cat = CAT_MAP[c] || { icon: '•', name: c };
        const pct = Math.round((v / totalOut) * 100);
        return `<div class="bar-row">
          <div class="bar-label"><span><span class="emo">${cat.icon}</span>${esc(cat.name)}</span><span>${fmt(v)} · ${pct}%</span></div>
          <div class="bar"><i style="width:${pct}%"></i></div></div>`;
      }).join('')
    : '<p class="muted small" style="margin:0">Belum ada pengeluaran bulan ini.</p>';

  // Pemasukan per sumber (semua sumber ditampilkan, ketuk untuk mengubah)
  const bySrc = {};
  monthTx.filter(isIncome).forEach((t) => { const k = t.type === 'div' ? '__div' : t.category; bySrc[k] = (bySrc[k] || 0) + t.amount; });
  const srcIds = [...CATEGORIES.in.map((c) => c[0]), ...Object.keys(bySrc).filter((id) => !CATEGORIES.in.some((c) => c[0] === id))];
  srcIds.sort((a, b) => (bySrc[b] || 0) - (bySrc[a] || 0));
  $('#sources').innerHTML = srcIds.map((id) => {
    const cat = CAT_MAP[id] || { icon: '•', name: id };
    const v = bySrc[id] || 0;
    const pct = totalIn ? Math.round((v / totalIn) * 100) : 0;
    const acc = cat.account && accById(cat.account);
    return `<button class="src ${v ? '' : 'idle'}" data-src="${esc(id)}">
      <div class="bar-label"><span><span class="emo">${cat.icon}</span>${esc(cat.name)}${acc ? ` <small class="muted">→ ${esc(acc.name)}</small>` : ''}</span>
      <span>${v ? `${fmt(v)} · ${pct}%` : '–'}</span></div>
      <div class="bar in"><i style="width:${pct}%"></i></div></button>`;
  }).join('');
}

function renderList() {
  const key = monthKey(view);
  if (filterAcc !== 'all' && !accById(filterAcc)) filterAcc = 'all';
  $('#chips').innerHTML = [['all', 'Semua'], ...accounts.map((a) => [a.id, a.name])]
    .map(([id, name]) => `<button role="tab" data-filter="${id}" aria-selected="${id === filterAcc}">${esc(name)}</button>`).join('');

  const q = $('#search').value.trim().toLowerCase();
  const shown = txs.filter((t) => t.date.startsWith(key))
    .filter((t) => filterAcc === 'all' || t.account === filterAcc || t.to === filterAcc)
    .filter((t) => !q || txText(t).toLowerCase().includes(q))
    .sort((a, b) => b.date.localeCompare(a.date) || b.created - a.created);

  let html = '', lastDay = '', i = 0;
  for (const t of shown) {
    if (t.date !== lastDay) {
      lastDay = t.date;
      html += `<li class="day" style="--i:${i++}">${dayFmt.format(new Date(t.date + 'T00:00'))}</li>`;
    }
    html += txRow(t).replace('<li class="tx', `<li style="--i:${i++}" class="tx${t.id === freshId ? ' fresh' : ''}`);
  }
  const list = $('#list');
  list.classList.toggle('stagger', animateList);
  list.innerHTML = html;
  animateList = false; freshId = null;
  $('#empty').hidden = shown.length > 0;
  const recent = [...txs].sort((a, b) => b.date.localeCompare(a.date) || b.created - a.created).slice(0, 5);
  $('#recentList').innerHTML = recent.map((t) => txRow(t)).join('');
  $('#recentEmpty').hidden = recent.length > 0;
  $('#emptyText').textContent = q ? 'Tidak ada yang cocok.' : 'Belum ada transaksi bulan ini.';
}

function txText(t) {
  const acc = accById(t.account)?.name || '';
  if (STOCK_TYPES.includes(t.type)) return `${{ buy: 'Beli', sell: 'Jual', div: 'Dividen' }[t.type]} ${t.kind === 'kripto' ? 'kripto' : 'saham'} ${t.code} ${acc} ${t.note}`;
  if (t.type === 'transfer') return `Transfer ${acc} ${accById(t.to)?.name || ''} ${t.note}`;
  return `${CAT_MAP[t.category]?.name || ''} ${acc} ${t.note}`;
}
function txRow(t) {
  const acc = accById(t.account) || { name: '?', color: '#999' };
  const tag = (a) => `<span class="acc-tag"><i class="dot" style="--c:${a.color}"></i>${esc(a.name)}</span>`;
  let icon, title, sub, sign, cls = t.type;
  if (STOCK_TYPES.includes(t.type)) {
    const kr = t.kind === 'kripto';
    icon = kr ? '🪙' : { buy: '📈', sell: '💹', div: '💸' }[t.type];
    const qtyTxt = kr ? `${fmtDec(t.qty)} ${esc(t.code)} @ ${fmtPrice(t.price)}${t.quote === 'USDT' ? ' USDT' : ''}` : `${fmtDec(t.lots)} lot @ ${fmtPrice(t.price)}`;
    title = t.account === EXISTING ? `${kr ? 'Kripto' : 'Saham'} lama ${esc(t.code)}` : `${{ buy: 'Beli', sell: 'Jual', div: 'Dividen' }[t.type]} ${esc(t.code)}`;
    sub = t.account === EXISTING ? `${qtyTxt} · tidak memotong saldo` : t.type === 'div' ? `ke ${tag(acc)}` : `${qtyTxt} · ${t.type === 'buy' ? 'dari' : 'ke'} ${tag(acc)}`;
    sign = t.account === EXISTING ? '' : t.type === 'buy' ? '−' : '+';
    cls = t.type === 'div' ? 'in' : 'transfer';
    if (t.account === EXISTING) icon = '📥';
  } else if (t.type === 'transfer') {
    const to = accById(t.to) || { name: '?', color: '#999' };
    icon = '🔁'; title = `Ke ${esc(to.name)}`;
    sub = `dari ${tag(acc)}`;
    // Saat difilter per rekening, tunjukkan arah uangnya
    if (filterAcc === t.to) { sign = '+'; cls = 'in'; }
    else if (filterAcc === t.account) { sign = '−'; cls = 'out'; }
    else sign = '';
  } else {
    const cat = CAT_MAP[t.category] || { icon: '•', name: t.category };
    icon = cat.icon; title = esc(cat.name); sub = tag(acc);
    sign = t.type === 'in' ? '+' : '−';
  }
  if (t.note) sub += ` · ${esc(t.note)}`;
  return `<li class="tx" data-id="${t.id}" tabindex="0">
    <span class="ico">${icon}</span>
    <span class="info"><b>${title}</b><small>${sub}</small></span>
    <span class="amt ${cls}">${sign}${fmt(t.amount)}</span></li>`;
}

// ---------- Form transaksi ----------
function accOptions(sel, selected, exclude) {
  sel.innerHTML = accounts.filter((a) => a.id !== exclude)
    .map((a) => `<option value="${a.id}" ${a.id === selected ? 'selected' : ''}>${esc(a.name)}${a.bank ? ` (${esc(a.bank)})` : ''}</option>`).join('');
}
function currentType() { return document.querySelector('input[name="type"]:checked').value; }
function applyType(type, tx) {
  const isTr = type === 'transfer';
  $('#categoryWrap').hidden = isTr;
  $('#toWrap').hidden = !isTr;
  $('#accountLabel').textContent = type === 'in' ? 'Masuk ke rekening' : 'Dari rekening';
  $('#categoryLabel').textContent = type === 'in' ? 'Sumber pemasukan' : 'Kategori';
  if (!isTr) fillCategory(type, tx?.category);
  const last = loadJSON('keuangan.last') || {};
  const srcAcc = type === 'in' && !tx ? CAT_MAP[$('#category').value]?.account : null;
  const from = tx?.account || (srcAcc && accById(srcAcc) ? srcAcc : null) || (filterAcc !== 'all' ? filterAcc : null) ||
    last[type] || (type === 'out' ? (accById('belanja') || accounts[0]).id : payrollAcc().id);
  accOptions($('#account'), accById(from) ? from : accounts[0].id);
  if (isTr) {
    const to = tx?.to || accounts.find((a) => a.id !== $('#account').value)?.id;
    accOptions($('#toAccount'), to);
  }
}
function fillCategory(type, selected) {
  $('#category').innerHTML = CATEGORIES[type]
    .map(([id, icon, name]) => `<option value="${id}" ${id === selected ? 'selected' : ''}>${icon} ${esc(name)}</option>`).join('') +
    (type === 'in' ? '<option value="__new">➕ Tambah sumber baru…</option>' : '');
}
let lastCategory = null;
$('#category').addEventListener('focus', () => { lastCategory = $('#category').value; });
$('#category').addEventListener('change', () => {
  const v = $('#category').value;
  if (v === '__new') { $('#category').value = lastCategory || CATEGORIES.in[0][0]; openSrcForm(null, true); return; }
  lastCategory = v;
  // Sumber punya rekening tujuan default -> pilih otomatis
  const acc = CAT_MAP[v]?.account;
  if (currentType() === 'in' && acc && accById(acc)) $('#account').value = acc;
});

function openForm(tx, preset) {
  editingId = tx ? tx.id : null;
  const type = tx ? tx.type : (preset || 'out');
  $('#formTitle').textContent = tx ? 'Ubah transaksi' : 'Tambah transaksi';
  document.querySelector(`input[name="type"][value="${type}"]`).checked = true;
  applyType(type, tx);
  $('#amount').value = tx ? money(tx.amount) : '';
  $('#date').value = tx ? tx.date : (monthKey(view) === monthKey(new Date()) ? todayISO() : `${monthKey(view)}-01`);
  $('#note').value = tx ? tx.note : '';
  $('#deleteBtn').hidden = !tx;
  $('#dialog').showModal();
  if (!tx) setTimeout(() => $('#amount').focus(), 50);
}

document.querySelectorAll('input[name="type"]').forEach((r) =>
  r.addEventListener('change', () => applyType(r.value)));

// Format angka ribuan otomatis di semua kolom uang
document.addEventListener('input', (e) => {
  if (e.target.id === 'amount' || e.target.classList.contains('money')) {
    e.target.value = money(num(e.target.value));
    if (e.target.closest('#splitRows')) updateSplitTotal();
  }
});

$('#form').addEventListener('submit', (e) => {
  const amount = num($('#amount').value);
  const type = currentType();
  if (!amount) { e.preventDefault(); toast('Isi jumlahnya dulu'); $('#amount').focus(); return; }
  if (type === 'transfer' && $('#account').value === $('#toAccount').value) {
    e.preventDefault(); toast('Rekening asal dan tujuan harus berbeda'); return;
  }
  const data = {
    type, amount,
    account: $('#account').value,
    date: $('#date').value,
    note: $('#note').value.trim(),
  };
  if (type === 'transfer') { data.to = $('#toAccount').value; data.category = null; }
  else { data.category = $('#category').value; delete data.to; }

  if (editingId) {
    const t = txs.find((x) => x.id === editingId);
    delete t.to; Object.assign(t, data);
    toast('Transaksi diperbarui');
  } else {
    const id = uid(); freshId = id;
    txs.push({ id, created: Date.now(), ...data });
    toast(type === 'in' ? '💰 Pemasukan dicatat' : type === 'transfer' ? '🔁 Transfer dicatat' : 'Pengeluaran dicatat');
    if (type === 'in') confetti(40);
    buzz();
  }
  const last = loadJSON('keuangan.last') || {}; last[type] = data.account;
  try { localStorage.setItem('keuangan.last', JSON.stringify(last)); } catch {}
  save();
  const d = new Date(data.date + 'T00:00'); view = new Date(d.getFullYear(), d.getMonth(), 1);
  render();
});

$('#deleteBtn').addEventListener('click', () => {
  if (!confirm('Hapus transaksi ini?')) return;
  txs = txs.filter((t) => t.id !== editingId);
  save(); render(); $('#dialog').close(); toast('Transaksi dihapus');
});
document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));

// Tombol + mengikuti halaman yang sedang dibuka
$('#addBtn').addEventListener('click', () => {
  if (page === 'investasi') openTrade('buy');
  else if (page === 'cicilan') openLoanForm();
  else openForm();
});
function onTxClick(e) {
  const li = e.target.closest('.tx'); if (!li) return;
  const t = txs.find((x) => x.id === li.dataset.id);
  if (STOCK_TYPES.includes(t.type)) openTrade(t.type, t); else openForm(t);
}
$('#list').addEventListener('click', onTxClick);
$('#recentList').addEventListener('click', onTxClick);
$('#list').addEventListener('keydown', (e) => { if (e.key === 'Enter') e.target.closest('.tx')?.click(); });
$('#chips').addEventListener('click', (e) => {
  const b = e.target.closest('[data-filter]'); if (b) { filterAcc = b.dataset.filter; animateList = true; renderList(); }
});

$('#prevMonth').addEventListener('click', () => { view.setMonth(view.getMonth() - 1); animateList = true; render(); });
$('#nextMonth').addEventListener('click', () => { view.setMonth(view.getMonth() + 1); animateList = true; render(); });
$('#search').addEventListener('input', renderList);
document.querySelectorAll('[data-quick]').forEach((b) => b.addEventListener('click', () => openForm(null, b.dataset.quick)));

// Sapaan sesuai waktu
{ const h = new Date().getHours();
  $('#greeting').textContent = h < 11 ? 'Selamat pagi ☀️' : h < 15 ? 'Selamat siang 🌤️' : h < 19 ? 'Selamat sore 🌇' : 'Selamat malam 🌙'; }
// Nama pengguna: ditanya sekali saat pertama buka, bisa diubah dengan mengetuk nama
const NAME_KEY = 'keuangan.name';
function getName() { try { return localStorage.getItem(NAME_KEY); } catch { return null; } }
function renderProfile() {
  $('#profileName').textContent = getName() || 'Belum diisi — ketuk untuk mengisi';
  $('#profilePayday').textContent = `Gajian tanggal ${getPayday()} · ketuk untuk mengubah`;
}
$('#profileBtn').addEventListener('click', () => openNameForm(false));
function showName() {
  const n = getName();
  $('#userName').textContent = n || 'Keuangan';
  document.title = n ? `Keuangan ${n}` : 'Catatan Keuangan';
}
function openNameForm(first) {
  const n = getName();
  $('#nameTitle').textContent = first ? 'Selamat datang!' : 'Profil';
  $('#nameHint').hidden = !first;
  $('.welcome-art').hidden = !first;
  $('#nameSubmit').textContent = first ? 'Mulai' : 'Simpan';
  $('#nameSkip').textContent = first ? 'Lewati' : 'Batal';
  $('#nameInput').value = n || '';
  $('#paydayInput').innerHTML = Array.from({ length: 31 }, (_, i) => i + 1)
    .map((d) => `<option value="${d}" ${d === getPayday() ? 'selected' : ''}>Tanggal ${d}</option>`).join('');
  $('#nameDialog').showModal();
  setTimeout(() => $('#nameInput').focus(), 300);
}
$('#nameBtn').addEventListener('click', () => openNameForm(false));
$('#nameSkip').addEventListener('click', () => {
  // "Lewati" tetap dicatat supaya tidak ditanya lagi; nama bisa diisi nanti dengan mengetuk judul
  if (getName() === null) { try { localStorage.setItem(NAME_KEY, ''); } catch {} }
  $('#nameDialog').close();
});
$('#nameForm').addEventListener('submit', () => {
  const n = $('#nameInput').value.trim().replace(/\s+/g, ' ');
  try { localStorage.setItem(NAME_KEY, n); localStorage.setItem(PAYDAY_KEY, $('#paydayInput').value); } catch {}
  showName(); render();
  if (n) { toast(`Hai, ${n}! 👋`); confetti(40); }
});
showName();
if (getName() === null) setTimeout(() => openNameForm(true), 700);

// Garis bawah header saat halaman digulir
addEventListener('scroll', () => $('.topbar').classList.toggle('scrolled', scrollY > 8), { passive: true });
// Mode privasi: sembunyikan semua nominal
function applyPrivacy(on) {
  document.body.classList.toggle('private', on);
  $('#privacyBtn').setAttribute('aria-pressed', on);
  $('#privacyBtn').setAttribute('aria-label', on ? 'Tampilkan nominal' : 'Sembunyikan nominal');
  $('#privacyBtn use').setAttribute('href', on ? '#i-eye-off' : '#i-eye');
}
applyPrivacy(localStorage.getItem('keuangan.private') === '1');
function togglePrivacy() {
  const on = !document.body.classList.contains('private');
  applyPrivacy(on); buzz();
  try { localStorage.setItem('keuangan.private', on ? '1' : '0'); } catch {}
}
$('#privacyBtn').addEventListener('click', togglePrivacy);
$('#privacyRow').addEventListener('click', togglePrivacy);

// ---------- Navigasi menu ----------
const PAGES = ['home', 'transaksi', 'investasi', 'cicilan', 'lainnya'];
let page = 'home';
function showPage(p) {
  if (!PAGES.includes(p)) p = 'home';
  const changed = p !== page; page = p;
  document.querySelectorAll('.page').forEach((s) => { s.hidden = s.dataset.page !== p; });
  document.querySelectorAll('[data-tab]').forEach((b) => (b.dataset.tab === p ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  $('#addBtn').hidden = p === 'lainnya';
  $('#addBtn').setAttribute('aria-label', { investasi: 'Transaksi investasi', cicilan: 'Tambah cicilan' }[p] || 'Tambah transaksi');
  if (changed) { scrollTo({ top: 0 }); if (p === 'transaksi') { animateList = true; renderList(); } }
  if (location.hash.slice(1) !== p) history.replaceState(null, '', p === 'home' ? location.pathname : `#${p}`);
}
document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { showPage(b.dataset.tab); buzz(); }));
document.addEventListener('click', (e) => { const g = e.target.closest('[data-goto]'); if (g) showPage(g.dataset.goto); });
addEventListener('hashchange', () => showPage(location.hash.slice(1)));
// Sub-menu Riwayat / Analisis di halaman Transaksi
document.querySelectorAll('[data-sub]').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('[data-sub]').forEach((x) => x.setAttribute('aria-selected', x === b));
  document.querySelectorAll('[data-subpage]').forEach((x) => { x.hidden = x.dataset.subpage !== b.dataset.sub; });
}));
// Ketuk area gelap di luar sheet untuk menutup
document.querySelectorAll('dialog.sheet').forEach((d) => d.addEventListener('click', (e) => { if (e.target === d) d.close(); }));

// ---------- Form rekening ----------
let pickedColor = COLORS[0];
function renderColors() {
  $('#accColors').innerHTML = COLORS.map((c) =>
    `<button type="button" style="--c:${c}" data-color="${c}" aria-label="Warna ${c}" aria-pressed="${c === pickedColor}"></button>`).join('');
}
$('#accColors').addEventListener('click', (e) => {
  const b = e.target.closest('[data-color]'); if (b) { pickedColor = b.dataset.color; renderColors(); }
});
function openAccForm(acc) {
  editingAccId = acc ? acc.id : null;
  $('#accTitle').textContent = acc ? 'Ubah rekening' : 'Tambah rekening';
  $('#accName').value = acc?.name || '';
  $('#accBank').value = acc?.bank || '';
  $('#accPurpose').value = acc?.purpose || '';
  $('#accInitial').value = money(acc?.initial);
  $('#accTarget').value = money(acc?.target);
  $('#accMonthly').value = money(acc?.monthly);
  $('#accRole').value = acc?.role || '';
  pickedColor = acc?.color || COLORS[accounts.length % COLORS.length];
  renderColors();
  $('#accDeleteBtn').hidden = !acc || accounts.length <= 1;
  $('#accDialog').showModal();
}
$('#addAccountBtn').addEventListener('click', () => openAccForm());
$('#accounts').addEventListener('click', (e) => {
  const b = e.target.closest('[data-acc]'); if (b) openAccForm(accById(b.dataset.acc));
});
$('#accForm').addEventListener('submit', (e) => {
  const name = $('#accName').value.trim();
  if (!name) { e.preventDefault(); toast('Isi nama rekening'); return; }
  const data = {
    name, bank: $('#accBank').value.trim(), purpose: $('#accPurpose').value.trim(),
    initial: num($('#accInitial').value), target: num($('#accTarget').value),
    monthly: num($('#accMonthly').value), role: $('#accRole').value, payroll: $('#accRole').value === 'payroll', color: pickedColor,
  };
  if (data.payroll) accounts.forEach((a) => { a.payroll = false; if (a.role === 'payroll') a.role = ''; });
  if (editingAccId) Object.assign(accById(editingAccId), data);
  else accounts.push({ id: uid(), ...data });
  save(); render(); toast('Rekening disimpan');
});
$('#accDeleteBtn').addEventListener('click', () => {
  const used = txs.filter((t) => t.account === editingAccId || t.to === editingAccId).length;
  if (used) { alert(`Rekening ini masih dipakai di ${used} transaksi. Hapus atau pindahkan transaksinya dulu.`); return; }
  if (!confirm('Hapus rekening ini?')) return;
  accounts = accounts.filter((a) => a.id !== editingAccId);
  if (!accounts.some((a) => a.payroll)) { accounts[0].payroll = true; accounts[0].role = 'payroll'; }
  save(); render(); $('#accDialog').close(); toast('Rekening dihapus');
});

// ---------- Sumber pemasukan ----------
let editingSrcId = null, srcFromTxForm = false;
function openSrcForm(id, fromTx = false) {
  editingSrcId = id; srcFromTxForm = fromTx;
  const src = id && CATEGORIES.in.find((c) => c[0] === id);
  $('#srcTitle').textContent = src ? 'Ubah sumber pemasukan' : 'Tambah sumber pemasukan';
  $('#srcName').value = src ? src[2] : '';
  $('#srcIcon').value = src ? src[1] : '💵';
  $('#srcAccount').innerHTML = '<option value="">— tidak ada —</option>' + accounts
    .map((a) => `<option value="${a.id}" ${src && src[3] === a.id ? 'selected' : ''}>${esc(a.name)}${a.bank ? ` (${esc(a.bank)})` : ''}</option>`).join('');
  $('#srcDeleteBtn').hidden = !src || CATEGORIES.in.length <= 1;
  $('#srcDialog').showModal();
  $('#srcName').focus();
}
$('#addSourceBtn').addEventListener('click', () => openSrcForm(null));
$('#sources').addEventListener('click', (e) => {
  const b = e.target.closest('[data-src]');
  if (b && CATEGORIES.in.some((c) => c[0] === b.dataset.src)) openSrcForm(b.dataset.src);
});
$('#srcIcons').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (b) $('#srcIcon').value = b.textContent;
});
$('#srcForm').addEventListener('submit', (e) => {
  const name = $('#srcName').value.trim();
  if (!name) { e.preventDefault(); toast('Isi nama sumber'); return; }
  const icon = [...($('#srcIcon').value.trim() || '💵')].slice(0, 2).join('');
  const account = $('#srcAccount').value || undefined;
  let id = editingSrcId, moved = 0;
  if (id) {
    const i = CATEGORIES.in.findIndex((c) => c[0] === id);
    const oldAccount = CATEGORIES.in[i][3];
    CATEGORIES.in[i] = [id, icon, name, account];
    // Rekening default diganti: tawarkan memindahkan pemasukan lama dari sumber ini juga
    const past = txs.filter((t) => t.type === 'in' && t.category === id && account && t.account !== account);
    if (account !== oldAccount && past.length && accById(account) &&
        confirm(`Pindahkan juga ${past.length} pemasukan "${name}" yang sudah tercatat ke rekening ${accById(account).name}?\n\nPilih "Batal" kalau hanya pemasukan berikutnya yang masuk ke rekening ini.`)) {
      past.forEach((t) => { t.account = account; });
      moved = past.length;
    }
  } else {
    id = uid();
    // Sisipkan sebelum "Lainnya" supaya "Lainnya" tetap di bawah
    const i = CATEGORIES.in.findIndex((c) => c[0] === 'lainnya-in');
    CATEGORIES.in.splice(i < 0 ? CATEGORIES.in.length : i, 0, [id, icon, name, account]);
  }
  CATEGORIES.in = CATEGORIES.in.map((c) => (c[3] ? c : c.slice(0, 3)));
  rebuildCatMap(); save(); render();
  toast(moved ? `Sumber disimpan, ${moved} pemasukan dipindahkan` : 'Sumber pemasukan disimpan');
  if (srcFromTxForm && $('#dialog').open) {
    fillCategory('in', id);
    if (account && accById(account)) $('#account').value = account;
  }
});
$('#srcDeleteBtn').addEventListener('click', () => {
  const used = txs.filter((t) => t.type === 'in' && t.category === editingSrcId);
  const rest = CATEGORIES.in.filter((c) => c[0] !== editingSrcId);
  // Transaksi yang memakai sumber ini dipindah ke "Lainnya" (atau sumber pertama yang tersisa)
  const target = rest.find((c) => c[0] === 'lainnya-in') || rest[0];
  const msg = used.length
    ? `Sumber ini dipakai di ${used.length} pemasukan.\n\nPemasukan tersebut TIDAK ikut terhapus, tapi dipindahkan ke sumber "${target[2]}". Saldo tidak berubah.\n\nLanjut hapus?`
    : 'Hapus sumber pemasukan ini?';
  if (!confirm(msg)) return;
  used.forEach((t) => { t.category = target[0]; });
  CATEGORIES.in = rest;
  rebuildCatMap(); save(); render(); $('#srcDialog').close();
  toast(used.length ? `Sumber dihapus, ${used.length} pemasukan dipindah ke "${target[2]}"` : 'Sumber dihapus');
});

// ---------- Investasi: saham & kripto ----------
// Biaya perkiraan (bisa diubah per transaksi). Saham: broker + pajak jual 0,1%. Kripto: perkiraan biaya bursa, cek di Indodax.
const FEE = { saham: { buy: 0.0015, sell: 0.0025 }, kripto: { buy: 0.003, sell: 0.003 } };
const KIND = { saham: { unit: 'lot', label: 'Saham', ph: 'mis. BBCA' }, kripto: { unit: 'koin', label: 'Kripto', ph: 'mis. BTC' } };
let editingTradeId = null, feeTouched = false, quoteTouched = false;
const tType = () => document.querySelector('input[name="ttype"]:checked').value;
const tKind = () => document.querySelector('input[name="tkind"]:checked').value;
// Angka desimal ala Indonesia: "0,0015" / "1.250.000,5" / "0.0015"
function parseDec(s) {
  s = String(s).trim().replace(/[^\d.,]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if ((s.match(/\./g) || []).length > 1) s = s.replace(/\./g, '');
  return Number(s) || 0;
}
const decInput = (n) => (n ? Number(n).toLocaleString('id-ID', { maximumFractionDigits: 10, useGrouping: false }) : '');
const qtyOf = () => (tKind() === 'kripto' ? parseDec($('#tLots').value) : num($('#tLots').value));
// Kolom harga bisa diisi "harga per koin/lembar" atau "total yang dibayar" (seperti di struk)
let priceMode = 'unit';
const rawPrice = () => (tKind() === 'kripto' ? parseDec($('#tPrice').value) : num($('#tPrice').value));
const priceOf = () => {
  if (priceMode !== 'total') return rawPrice();
  const u = unitsOf(tKind(), qtyOf());
  return u ? rawPrice() / u : 0;
};
const quoteOf = () => (tKind() === 'kripto' && tType() !== 'div' ? $('#tQuote').value : 'IDR');
const rateOf = () => (quoteOf() === 'USDT' ? num($('#tRate').value) : 1);
// Nilai transaksi dalam Rupiah
const grossOf = () => Math.round(unitsOf(tKind(), qtyOf()) * priceOf() * rateOf());
const unitsOf = (kind, q) => (kind === 'kripto' ? q : q * LOT);
function ownedQty(kind, code) {
  const s = portfolio(editingTradeId).find((x) => x.kind === kind && x.code === code);
  return s ? (kind === 'kripto' ? s.units : s.lots) : 0;
}
function applyTradeType() {
  const kind = tKind();
  // Kripto tidak punya dividen
  $('#tDivKind').disabled = kind === 'kripto';
  if (kind === 'kripto' && tType() === 'div') document.querySelector('input[name="ttype"][value="buy"]').checked = true;
  const type = tType(), isDiv = type === 'div';
  const cur = $('#tAccount').value;
  tradeAccOptions(type, cur === EXISTING && type !== 'buy' ? payrollAcc().id : cur || payrollAcc().id);
  const isExisting = $('#tAccount').value === EXISTING;
  $('#tLotsWrap').hidden = isDiv; $('#tPriceRow').hidden = isDiv; $('#tDivWrap').hidden = !isDiv;
  $('#tAccLabel').textContent = type === 'buy' ? 'Sumber dana' : 'Uang masuk ke rekening';
  $('#tCode').placeholder = KIND[kind].ph;
  $('#tLotsLabel').textContent = kind === 'kripto' ? 'Jumlah koin' : 'Jumlah lot';
  $('#tQuoteRow').hidden = kind !== 'kripto' || isDiv;
  $('#tRateWrap').hidden = quoteOf() !== 'USDT';
  $('#tPriceLabel').textContent = `${isExisting ? 'Harga rata-rata' : 'Harga'} / ${kind === 'kripto' ? `koin (${quoteOf() === 'USDT' ? 'USDT' : 'Rp'})` : 'lembar'}`;
  $('#tFeeLabel').textContent = kind === 'kripto' ? 'Biaya trading' : 'Biaya broker';
  // Kripto boleh desimal, jadi tanpa format ribuan otomatis
  ['#tLots', '#tPrice'].forEach((sel) => {
    $(sel).classList.toggle('money', kind === 'saham');
    $(sel).inputMode = kind === 'kripto' ? 'decimal' : 'numeric';
  });
  $('#tFeeHint').textContent = isDiv || isExisting ? '' : `≈${(FEE[kind][type] * 100).toLocaleString('id-ID')}%`;
  if (!feeTouched) autoFee();
  updateTradeSummary();
}
function autoFee() {
  const type = tType(); if (type === 'div') return;
  // Aset lama & mode total: biaya sudah termasuk di angka yang diisi
  if ($('#tAccount').value === EXISTING || priceMode === 'total') { $('#tFee').value = ''; return; }
  $('#tFee').value = money(Math.round(grossOf() * FEE[tKind()][type]));
}
function syncQuoteUI() {
  const kind = tKind(), isDiv = tType() === 'div', isExisting = $('#tAccount').value === EXISTING;
  $('#tQuoteRow').hidden = kind !== 'kripto' || isDiv;
  $('#tRateWrap').hidden = quoteOf() !== 'USDT';
  const cur = kind === 'kripto' && quoteOf() === 'USDT' ? 'USDT' : 'Rp';
  $('#tPriceLabel').textContent = priceMode === 'total'
    ? `Total ${tType() === 'sell' ? 'diterima' : 'dibayar'} (${cur})`
    : `${isExisting ? 'Harga rata-rata' : 'Harga'} / ${kind === 'kripto' ? `koin (${cur})` : 'lembar'}`;
  $('#tModeBtn').hidden = isDiv;
  const modeHtml = priceMode === 'total'
    ? '↩︎ Isi <b>harga per ' + (kind === 'kripto' ? 'koin' : 'lembar') + '</b> saja'
    : `🧾 Lihat struk? Isi <b>total yang ${tType() === 'sell' ? 'diterima' : 'dibayar'}</b> saja`;
  // Hanya ganti isi tombol kalau berubah: mengganti isinya saat sedang diketuk membuat ketukan hilang
  if ($('#tModeBtn').innerHTML !== modeHtml) $('#tModeBtn').innerHTML = modeHtml;
  if (quoteOf() === 'USDT' && !$('#tRate').value && fxRate()) $('#tRate').value = money(fxRate());
}
function updateTradeSummary() {
  syncQuoteUI();
  const type = tType(), kind = tKind(), code = $('#tCode').value.trim().toUpperCase();
  const owned = code ? ownedQty(kind, code) : 0;
  $('#tOwned').textContent = type === 'sell' && code ? `(punya ${fmtDec(owned)})` : '';
  if (type === 'div') { $('#tSummary').innerHTML = num($('#tDiv').value) ? `Dividen <b>${fmt(num($('#tDiv').value))}</b> masuk ke saldo kas` : ''; return; }
  const q = qtyOf(), price = priceOf(), fee = num($('#tFee').value);
  if (!q || !price) { $('#tSummary').innerHTML = ''; return; }
  const usdt = quoteOf() === 'USDT', rate = rateOf();
  if (usdt && !rate) { $('#tSummary').innerHTML = 'Isi <b>kurs 1 USDT</b> dalam Rupiah supaya nilainya bisa dihitung.'; return; }
  const gross = grossOf();
  const calc = (priceMode === 'total' ? `Harga per ${kind === 'kripto' ? 'koin' : 'lembar'} jadi <b>${fmtPrice(price)}${usdt ? ' USDT' : ''}</b><br>` : '') + (kind === 'kripto'
    ? `${fmtDec(q)} ${esc(code || 'koin')} × ${fmtPrice(price)}${usdt ? ` USDT × Rp${rate.toLocaleString('id-ID')}` : ''}`
    : `${fmtDec(q)} lot × 100 × ${fmtPrice(price)}`);
  const usdHint = kind === 'kripto' && !usdt && gross < 10000 && price < 1000000
    ? `<span class="warn">⚠️ Modalnya cuma ${fmt(gross)}. Kalau harga ini dalam USDT/dolar, ubah <b>Dibeli pakai</b> ke <b>USDT</b>.</span>` : '';
  if (type === 'buy' && $('#tAccount').value === EXISTING) {
    $('#tSummary').innerHTML = `Modal ${calc} = <b>${fmt(gross + fee)}</b><br>📥 Dicatat sebagai aset yang sudah kamu punya. <b>Saldo bank tidak berubah.</b>${usdHint}`;
  } else if (type === 'buy') {
    $('#tSummary').innerHTML = `${calc} = ${fmt(gross)}<br>Total dibayar <b>${fmt(gross + fee)}</b> dari saldo rekening${usdHint}`;
  } else {
    const s = portfolio(editingTradeId).find((x) => x.kind === kind && x.code === code);
    const u = unitsOf(kind, q);
    const basis = s && s.units ? (s.cost / s.units) * Math.min(u, s.units) : 0;
    const pl = gross - fee - basis;
    $('#tSummary').innerHTML = `${calc} = ${fmt(gross)}<br>Diterima <b>${fmt(gross - fee)}</b>` +
      (basis ? `<br>Perkiraan ${pl >= 0 ? 'untung' : 'rugi'} <b class="pl" data-sign="${pl >= 0 ? 'up' : 'down'}">${fmt(Math.abs(Math.round(pl)))}</b>` : '');
  }
}
function tradeAccOptions(type, selected) {
  accOptions($('#tAccount'), selected);
  if (type === 'buy') {
    $('#tAccount').insertAdjacentHTML('afterbegin',
      `<option value="${EXISTING}" ${selected === EXISTING ? 'selected' : ''}>📥 Aset lama (saldo tidak dipotong)</option>`);
  }
}
function openTrade(type = 'buy', tx = null, code = '', existing = false, kind = 'saham') {
  kind = tx?.kind || kind;
  editingTradeId = tx?.id || null; feeTouched = !!tx; quoteTouched = !!tx; priceMode = 'unit';
  document.querySelector(`input[name="tkind"][value="${kind}"]`).checked = true;
  document.querySelector(`input[name="ttype"][value="${type}"]`).checked = true;
  $('#tradeTitle').textContent = tx ? 'Ubah transaksi investasi' : existing ? 'Masukkan aset lama' : 'Transaksi investasi';
  $('#codeList').innerHTML = portfolio().filter((s) => s.kind === kind).map((s) => `<option value="${esc(s.code)}">`).join('');
  $('#tCode').value = tx?.code || code;
  const fmtIn = kind === 'kripto' ? decInput : money;
  $('#tLots').value = fmtIn(tx ? (kind === 'kripto' ? tx.qty : tx.lots) : '');
  const stored = code ? stocks[priceKey(kind, code)] : null;
  $('#tQuote').value = tx?.quote || stored?.quote || 'IDR';
  $('#tRate').value = money(tx?.rate || fxRate());
  $('#tPrice').value = fmtIn(tx?.price || stored?.price || '');
  $('#tFee').value = money(tx?.fee);
  $('#tDiv').value = money(tx?.type === 'div' ? tx.amount : '');
  // Rekening default: terakhir dipakai untuk investasi, kalau belum ada pakai rekening payroll
  const last = loadJSON('keuangan.last') || {};
  tradeAccOptions(type, tx?.account || (existing ? EXISTING : accById(last.stock) ? last.stock : payrollAcc().id));
  $('#tDate').value = tx?.date || todayISO();
  $('#tNote').value = tx?.note || '';
  $('#tDeleteBtn').hidden = !tx;
  $('#tKindRow').hidden = !!tx; // jenis aset transaksi lama tidak diubah
  applyTradeType();
  $('#tradeDialog').showModal();
}
document.querySelectorAll('input[name="ttype"]').forEach((r) => r.addEventListener('change', applyTradeType));
document.querySelectorAll('input[name="tkind"]').forEach((r) => r.addEventListener('change', () => {
  $('#tLots').value = ''; $('#tPrice').value = ''; $('#tQuote').value = 'IDR'; feeTouched = false; quoteTouched = false;
  $('#codeList').innerHTML = portfolio().filter((s) => s.kind === tKind()).map((s) => `<option value="${esc(s.code)}">`).join('');
  applyTradeType();
}));
$('#tAccount').addEventListener('change', () => {
  // Aset lama: yang diisi harga rata-rata, jadi tanpa biaya
  if ($('#tAccount').value === EXISTING) { feeTouched = false; $('#tFee').value = ''; }
  if (!feeTouched) autoFee(); applyTradeType();
});
$('#holdings').addEventListener('click', (e) => {
  const b = e.target.closest('[data-existing]'); if (b) openTrade('buy', null, '', true, b.dataset.existing || 'saham');
});
$('#existingBtn').addEventListener('click', () => openTrade('buy', null, '', true));
['#tLots', '#tPrice', '#tRate'].forEach((sel) => $(sel).addEventListener('input', () => { if (!feeTouched) autoFee(); updateTradeSummary(); }));
$('#tModeBtn').addEventListener('click', () => {
  const u = unitsOf(tKind(), qtyOf()), v = rawPrice();
  const fmtIn = (n) => (tKind() === 'kripto' ? decInput(Math.round(n * 1e8) / 1e8) : money(Math.round(n)));
  if (priceMode === 'unit') { priceMode = 'total'; if (v && u) $('#tPrice').value = fmtIn(v * u); }
  else { priceMode = 'unit'; if (v && u) $('#tPrice').value = fmtIn(v / u); }
  if (!feeTouched || priceMode === 'total') { feeTouched = false; autoFee(); }
  updateTradeSummary(); $('#tPrice').focus();
});
['change', 'input'].forEach((ev) => $('#tQuote').addEventListener(ev, () => { quoteTouched = true; if (!feeTouched) autoFee(); updateTradeSummary(); }));
// Pengaman untuk iPhone: sinkronkan juga saat pilihan ditutup atau saat mengetuk bagian lain form
['blur', 'focusout'].forEach((ev) => $('#tQuote').addEventListener(ev, () => { if (!feeTouched) autoFee(); updateTradeSummary(); }));
['click', 'focusin'].forEach((ev) => $('#tradeForm').addEventListener(ev, syncQuoteUI));
$('#tFee').addEventListener('input', () => { feeTouched = true; updateTradeSummary(); });
$('#tDiv').addEventListener('input', updateTradeSummary);
$('#tCode').addEventListener('input', () => {
  const v = $('#tCode').value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (v !== $('#tCode').value) $('#tCode').value = v;
  // Kripto yang sudah dimiliki: ikuti mata uang aset itu, kecuali pengguna sudah memilih sendiri
  const held = tKind() === 'kripto' && portfolio().find((x) => x.kind === 'kripto' && x.code === v);
  if (held && !quoteTouched) $('#tQuote').value = held.quote;
  const st = stocks[priceKey(tKind(), v)];
  const sameQuote = tKind() !== 'kripto' || (st?.quote || 'IDR') === quoteOf();
  // Aset lama diisi harga rata-rata beli, jadi harga terakhir tidak diisikan otomatis
  if (!$('#tPrice').value && st?.price && sameQuote && $('#tAccount').value !== EXISTING) {
    $('#tPrice').value = tKind() === 'kripto' ? decInput(st.price) : money(st.price);
  }
  updateTradeSummary();
});
document.querySelectorAll('[data-trade]').forEach((b) => b.addEventListener('click', () => openTrade(b.dataset.trade)));
$('#tradeForm').addEventListener('submit', (e) => {
  const type = tType(), kind = tKind(), code = $('#tCode').value.trim().toUpperCase();
  const fail = (msg, sel) => { e.preventDefault(); toast(msg); if (sel) $(sel).focus(); };
  if (!/^[A-Z0-9]{2,10}$/.test(code)) return fail(`Isi kode ${kind}, ${KIND[kind].ph}`, '#tCode');
  const data = { type, kind, code, account: $('#tAccount').value, date: $('#tDate').value, note: $('#tNote').value.trim(), category: null };
  if (type === 'div') {
    data.amount = num($('#tDiv').value); data.lots = 0; data.qty = 0; data.price = 0; data.fee = 0;
    if (!data.amount) return fail('Isi jumlah dividen', '#tDiv');
  } else {
    const q = qtyOf(); data.price = priceOf(); data.fee = num($('#tFee').value);
    if (!q) return fail(kind === 'kripto' ? 'Isi jumlah koin' : 'Isi jumlah lot', '#tLots');
    if (!data.price) return fail('Isi harga', '#tPrice');
    if (kind === 'kripto') { data.qty = q; data.lots = 0; } else { data.lots = q; data.qty = 0; }
    data.quote = quoteOf(); data.rate = rateOf();
    if (data.quote === 'USDT' && !data.rate) return fail('Isi kurs 1 USDT dalam Rupiah', '#tRate');
    const gross = grossOf();
    if (type === 'sell') {
      const owned = ownedQty(kind, code);
      if (q > owned + 1e-12) return fail(owned ? `Kamu hanya punya ${fmtDec(owned)} ${kind === 'kripto' ? code : `lot ${code}`}` : `Belum ada ${code} untuk dijual`, '#tLots');
      data.amount = gross - data.fee;
    } else data.amount = gross + data.fee;
    // Harga transaksi terbaru dipakai sebagai harga terakhir
    const k = priceKey(kind, code);
    if (!stocks[k] || (stocks[k].quote || 'IDR') !== data.quote || (stocks[k].date || '') <= data.date) stocks[k] = { price: data.price, date: data.date, quote: data.quote };
    if (data.quote === 'USDT' && (!stocks[FX_KEY] || (stocks[FX_KEY].date || '') <= data.date)) stocks[FX_KEY] = { price: data.rate, date: data.date };
  }
  let id = editingTradeId;
  if (id) Object.assign(txs.find((t) => t.id === id), data);
  else { id = uid(); txs.push({ id, created: Date.now(), ...data }); }
  freshId = id;
  const last = loadJSON('keuangan.last') || {}; if (data.account !== EXISTING) last.stock = data.account;
  try { localStorage.setItem('keuangan.last', JSON.stringify(last)); } catch {}
  save();
  // Pindah ke bulan transaksi, kecuali aset lama (tanggalnya bisa bertahun-tahun lalu)
  if (data.account !== EXISTING) { const d = new Date(data.date + 'T00:00'); view = new Date(d.getFullYear(), d.getMonth(), 1); }
  render(); buzz();
  if (type === 'div') confetti(40);
  toast(data.account === EXISTING ? `📥 ${code} ditambahkan (saldo tidak berubah)` : { buy: `📈 Beli ${code} dicatat`, sell: `💹 Jual ${code} dicatat`, div: `💸 Dividen ${code} dicatat` }[type]);
});
$('#tDeleteBtn').addEventListener('click', () => {
  const t = txs.find((x) => x.id === editingTradeId);
  if (t.type === 'buy' && portfolio(t.id).find((s) => s.kind === (t.kind || 'saham') && s.code === t.code)?.oversold) {
    alert('Aset dari pembelian ini sudah dijual. Hapus transaksi jualnya dulu.'); return;
  }
  if (!confirm('Hapus transaksi investasi ini?')) return;
  txs = txs.filter((x) => x.id !== editingTradeId);
  save(); render(); $('#tradeDialog').close(); toast('Transaksi investasi dihapus');
});

// Detail satu aset
let holdKey = null;
const findHold = (key) => portfolio().find((x) => `${x.kind}:${x.code}` === key);
$('#holdings').addEventListener('click', (e) => {
  const b = e.target.closest('[data-key]'); if (!b) return;
  holdKey = b.dataset.key;
  const s = findHold(holdKey), kr = s.kind === 'kripto';
  $('#hCode').textContent = s.code; $('#hCode').dataset.kind = s.kind;
  $('#hValue').textContent = fmt(s.value);
  $('#hPl').textContent = `${s.pl >= 0 ? 'Untung' : 'Rugi'} ${fmt(Math.abs(Math.round(s.pl)))} (${s.plPct >= 0 ? '+' : '−'}${Math.abs(s.plPct).toLocaleString('id-ID', { maximumFractionDigits: 1 })}%)`;
  $('#hPl').dataset.sign = s.pl >= 0 ? 'up' : 'down';
  const cell = (k, v) => `<div><small>${k}</small><b>${v}</b></div>`;
  $('#hGrid').innerHTML = cell('Jumlah', kr ? `${fmtDec(s.units)} ${esc(s.code)}` : `${fmtDec(s.lots)} lot (${fmtDec(s.units)} lbr)`) +
    cell('Harga rata-rata', `${fmtPrice(s.avgShow)}${s.quote === 'USDT' ? ' USDT' : ''}`) + cell('Modal', fmt(Math.round(s.cost))) +
    (kr ? (s.quote === 'USDT' ? cell('Kurs USDT', fmt(fxRate())) : cell('Jenis', 'Kripto')) : cell('Dividen diterima', fmt(s.div))) +
    (s.realized ? cell('Untung/rugi terealisasi', fmt(Math.round(s.realized))) : '');
  $('#hPriceLabel').textContent = kr ? `Harga terakhir / koin (${s.quote === 'USDT' ? 'USDT' : 'Rp'})` : 'Harga terakhir / lembar';
  $('#hPrice').classList.toggle('money', !kr);
  $('#hPrice').inputMode = kr ? 'decimal' : 'numeric';
  $('#hPrice').value = kr ? decInput(s.price) : money(s.price);
  holdPreview();
  $('#hDivBtn').hidden = kr;
  // Semua transaksi aset ini (dari tanggal berapa pun), bisa diketuk untuk diubah
  const mine = txs.filter((t) => STOCK_TYPES.includes(t.type) && (t.kind || 'saham') === s.kind && t.code === s.code)
    .sort((a, b) => b.date.localeCompare(a.date) || b.created - a.created);
  $('#hTxs').innerHTML = mine.map((t) => `<button type="button" class="hold-tx" data-tx="${t.id}">
      <span><b>${t.account === EXISTING ? 'Aset lama' : { buy: 'Beli', sell: 'Jual', div: 'Dividen' }[t.type]}</b>
      <small>${new Date(t.date + 'T00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}${t.type !== 'div' ? ` · ${kr ? fmtDec(t.qty) : `${fmtDec(t.lots)} lot`} @ ${fmtPrice(t.price)}${t.quote === 'USDT' ? ' USDT' : ''}` : ''}</small></span>
      <b class="money-val">${fmt(t.amount)}</b></button>`).join('');
  $('#holdDialog').showModal();
});
// Harga baru yang jauh dari harga rata-rata (≤ 1/5 atau ≥ 5×) kemungkinan salah ketik / salah mata uang
const suspicious = (p, avg) => avg > 0 && p > 0 && (p / avg < 0.2 || p / avg > 5);
const warnText = (s) => s.quote === 'USDT'
  ? `⚠️ Jauh dari harga rata-rata ${fmtPrice(s.avgShow)} USDT. Pastikan harga dalam <b>USDT per 1 koin</b>. Koma dibaca sebagai desimal.`
  : `⚠️ Jauh dari harga rata-rata ${fmtPrice(s.avg)}. Pastikan harga dalam <b>Rupiah per 1 ${s.kind === 'kripto' ? 'koin' : 'lembar'}</b>${s.kind === 'kripto' ? ' (bukan USD/USDT)' : ''}. Koma dibaca sebagai desimal.`;
function holdPreview() {
  const s = findHold(holdKey); if (!s) return;
  const p = s.kind === 'kripto' ? parseDec($('#hPrice').value) : num($('#hPrice').value);
  if (!p) { $('#hPreview').innerHTML = ''; return; }
  const v = Math.round(s.units * toIdr(p, s.quote)), pl = v - s.cost;
  $('#hPreview').innerHTML = `Nilai jadi <b>${fmt(v)}</b> · <span class="pl" data-sign="${pl >= 0 ? 'up' : 'down'}">${pl >= 0 ? 'untung' : 'rugi'} ${fmt(Math.abs(Math.round(pl)))}</span>` +
    (s.quote === 'USDT' ? ` <small>(kurs Rp${fxRate().toLocaleString('id-ID')})</small>` : '') +
    (suspicious(p, s.avgShow) ? `<span class="warn">${warnText(s)}</span>` : '');
}
$('#hPrice').addEventListener('input', holdPreview);
$('#holdForm').addEventListener('submit', (e) => {
  const s = findHold(holdKey);
  const p = s.kind === 'kripto' ? parseDec($('#hPrice').value) : num($('#hPrice').value);
  if (!p) return;
  if (suspicious(p, s.avgShow) && !confirm(`Harga ${s.code} ${fmtPrice(p)} jauh berbeda dari harga rata-rata ${fmtPrice(s.avgShow)}${s.quote === 'USDT' ? ' USDT' : ''}.\n\nPastikan mata uangnya benar. Tetap simpan?`)) {
    e.preventDefault(); $('#hPrice').focus(); return;
  }
  stocks[priceKey(s.kind, s.code)] = { price: p, date: todayISO(), quote: s.quote }; save(); render(); toast(`Harga ${s.code} diperbarui`);
});
$('#hTxs').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tx]'); if (!b) return;
  const t = txs.find((x) => x.id === b.dataset.tx);
  $('#holdDialog').close(); openTrade(t.type, t);
});
document.querySelectorAll('[data-hold]').forEach((b) => b.addEventListener('click', () => {
  const s = findHold(holdKey);
  $('#holdDialog').close(); openTrade(b.dataset.hold, null, s.code, false, s.kind);
}));

// Perbarui harga semua aset sekaligus
$('#priceBtn').addEventListener('click', () => {
  const open = portfolio().filter((s) => s.units > 0);
  if (!open.length) { toast('Belum ada aset untuk diperbarui'); return; }
  $('#priceRows').innerHTML = open.map((s) => `<label class="split-row"><span><span class="stock-chip" data-kind="${s.kind}">${esc(s.code)}</span>
    <small>${s.kind === 'kripto' ? `${fmtDec(s.units)} koin` : `${fmtDec(s.lots)} lot`} · rata-rata ${fmtPrice(s.avgShow)}${s.quote === 'USDT' ? ' USDT' : ''}</small></span>
    <input ${s.kind === 'kripto' ? 'inputmode="decimal"' : 'class="money" inputmode="numeric"'} data-key="${s.kind}:${esc(s.code)}"
      value="${s.kind === 'kripto' ? decInput(s.price) : money(s.price)}"><small class="row-warn"></small></label>`).join('') +
    (open.some((s) => s.quote === 'USDT') ? `<label class="split-row fx-row"><span>💱 Kurs 1 USDT<small>dipakai untuk aset yang harganya dalam USDT</small></span>
      <input class="money" inputmode="numeric" data-key="${FX_KEY}" value="${money(fxRate())}"></label>` : '');
  $('#indodaxBtn').hidden = !open.some((s) => s.kind === 'kripto');
  $('#priceDialog').showModal();
});
$('#priceRows').addEventListener('input', (e) => {
  const i = e.target; if (!i.dataset.key || i.dataset.key === FX_KEY) return;
  const s = findHold(i.dataset.key), p = s.kind === 'kripto' ? parseDec(i.value) : num(i.value);
  i.classList.toggle('warn', suspicious(p, s.avgShow));
  i.closest('.split-row').querySelector('.row-warn').innerHTML = suspicious(p, s.avgShow) ? warnText(s) : '';
});
$('#priceForm').addEventListener('submit', (e) => {
  const odd = [...document.querySelectorAll('#priceRows input')].filter((i) => {
    if (i.dataset.key === FX_KEY) return false;
    const s = findHold(i.dataset.key); return suspicious(i.dataset.key.startsWith('kripto:') ? parseDec(i.value) : num(i.value), s.avgShow);
  }).map((i) => i.dataset.key.split(':')[1]);
  if (odd.length && !confirm(`Harga ${odd.join(', ')} jauh berbeda dari harga rata-ratanya.\n\nPastikan dalam Rupiah per 1 koin/lembar (bukan dolar AS). Tetap simpan?`)) { e.preventDefault(); return; }
  const fx = document.querySelector(`#priceRows input[data-key="${FX_KEY}"]`);
  if (fx && num(fx.value)) stocks[FX_KEY] = { price: num(fx.value), date: todayISO() };
  document.querySelectorAll('#priceRows input').forEach((i) => {
    if (i.dataset.key === FX_KEY) return;
    const [kind, code] = i.dataset.key.split(':');
    const p = kind === 'kripto' ? parseDec(i.value) : num(i.value);
    if (p) stocks[priceKey(kind, code)] = { price: p, date: todayISO(), quote: findHold(i.dataset.key)?.quote || 'IDR' };
  });
  save(); render(); toast('Harga diperbarui');
});
// Ambil harga kripto terakhir dari API publik Indodax (tanpa login, tanpa kunci API).
// Hanya dijalankan saat tombol ditekan; kalau gagal, harga tetap bisa diisi manual.
$('#indodaxBtn').addEventListener('click', async () => {
  const inputs = [...document.querySelectorAll('#priceRows input')].filter((i) => i.dataset.key.startsWith('kripto:'));
  if (!navigator.onLine) { toast('Tidak ada internet'); return; }
  $('#indodaxBtn').disabled = true; $('#indodaxBtn').textContent = 'Mengambil harga…';
  const last = async (pair) => {
    try {
      const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 8000);
      const r = await fetch(`https://indodax.com/api/ticker/${pair}`, { signal: ctrl.signal, cache: 'no-store' });
      clearTimeout(t);
      const v = Number((await r.json())?.ticker?.last);
      return v > 0 ? v : 0;
    } catch { return 0; }
  };
  // Kurs USDT dulu, dipakai untuk aset yang harganya dalam USDT
  const fxInput = document.querySelector(`#priceRows input[data-key="${FX_KEY}"]`);
  const usdt = fxInput ? await last('usdtidr') : 0;
  if (fxInput && usdt) { fxInput.value = money(Math.round(usdt)); fxInput.classList.add('fetched'); }
  let ok = 0;
  await Promise.all(inputs.map(async (i) => {
    const s = findHold(i.dataset.key);
    const idr = await last(`${s.code.toLowerCase()}idr`);
    if (!idr) return;
    if (s.quote === 'USDT') { if (!usdt) return; i.value = decInput(Math.round((idr / usdt) * 100) / 100); }
    else i.value = decInput(idr);
    i.classList.add('fetched'); ok++;
  }));
  $('#indodaxBtn').disabled = false; $('#indodaxBtn').textContent = '⚡ Ambil harga kripto dari Indodax';
  toast(ok ? `${ok} harga kripto diambil dari Indodax — ketuk Simpan` : 'Gagal mengambil harga dari Indodax. Isi manual saja.');
});

// ---------- Cicilan ----------
// Jenis bunga:
//  flat    : bunga dihitung dari pokok awal → cicilan = pokok/tenor + pokok × bunga
//  anuitas : cicilan tetap, porsi bunga dari sisa pokok (menurun), porsi pokok naik (umumnya KPR)
//  menurun : pokok dibayar rata, bunga dari sisa pokok → cicilan turun tiap bulan (umumnya koperasi)
//  none    : tanpa bunga / tidak tahu → pakai cicilan yang diisi
const RATE_LABEL = { flat: 'Flat', anuitas: 'Anuitas', menurun: 'Bunga menurun', none: '' };
const monthlyRate = (l) => (l.rate ? l.rate / 100 / (l.rateUnit === 'tahun' ? 12 : 1) : 0);
function calcInstallment(P, n, r, type) {
  if (!P || !n) return 0;
  if (type === 'flat') return P / n + P * r;
  if (type === 'anuitas') return r ? (P * r) / (1 - Math.pow(1 + r, -n)) : P / n;
  if (type === 'menurun') return P / n + P * r; // bulan pertama
  return 0;
}
// Cicilan ke-k (1 … tenor)
function installment(l, k) {
  if (l.rateType === 'menurun' && l.principal) {
    const pk = l.principal / l.tenor;
    return Math.round(pk + (l.principal - (k - 1) * pk) * monthlyRate(l));
  }
  return l.amount;
}
// Sisa pokok setelah k kali bayar (null kalau pokok tidak diisi)
function principalLeft(l, k) {
  const P = l.principal; if (!P) return null;
  const r = monthlyRate(l), n = l.tenor;
  if (l.rateType === 'anuitas' && r) return Math.max(0, P * Math.pow(1 + r, k) - l.amount * ((Math.pow(1 + r, k) - 1) / r));
  return Math.max(0, P - (P / n) * k);
}
// Rincian cicilan ke-k: berapa yang pokok, berapa yang bunga
function splitOf(l, k) {
  const P = l.principal, r = monthlyRate(l); if (!P || !r || l.rateType === 'none') return null;
  const total = installment(l, k);
  const bunga = l.rateType === 'flat' ? P * r : principalLeft(l, k - 1) * r;
  return { pokok: Math.round(total - bunga), bunga: Math.round(bunga) };
}
// Bunga sebenarnya dari pokok, cicilan tetap, dan tenor (kalau bunga tidak diketahui)
function impliedRates(P, M, n) {
  if (!P || !M || !n || M * n <= P) return null;
  const flat = (M * n - P) / (P * n);
  let lo = 0, hi = 1; // cari bunga efektif per bulan (anuitas) dengan bisection
  for (let i = 0; i < 80; i++) { const mid = (lo + hi) / 2; ((P * mid) / (1 - Math.pow(1 + mid, -n)) > M ? (hi = mid) : (lo = mid)); }
  return { flatMonth: flat * 100, effYear: (Math.pow(1 + lo, 12) - 1) * 100 };
}
const pct = (v) => `${v.toLocaleString('id-ID', { maximumFractionDigits: 2 })}%`;

const loanPayments = (l) => txs.filter((t) => t.loan === l.id);
// Status cicilan: berapa yang sudah dibayar, jatuh tempo berikutnya, terlambat atau tidak
function loanStatus(l) {
  const pays = loanPayments(l);
  const paid = (l.paidBefore || 0) + pays.length;
  const done = paid >= l.tenor;
  const now = new Date(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const key = monthKey(today);
  const paidThisMonth = l.paidMonth === key || pays.some((t) => t.date.startsWith(key));
  const at = (y, m) => new Date(y, m, Math.min(l.due, new Date(y, m + 1, 0).getDate()));
  const due = paidThisMonth ? at(today.getFullYear(), today.getMonth() + 1) : at(today.getFullYear(), today.getMonth());
  const days = Math.round((due - today) / 864e5);
  const left = Math.max(0, l.tenor - paid);
  let remaining = 0; for (let k = paid + 1; k <= l.tenor; k++) remaining += installment(l, k);
  const next = done ? 0 : installment(l, paid + 1);
  // Perkiraan bulan lunas: sisa pembayaran dihitung mulai jatuh tempo berikutnya
  const end = left ? new Date(due.getFullYear(), due.getMonth() + left - 1, 1) : null;
  return { paid, done, left, remaining, next, pokokLeft: principalLeft(l, paid), paidThisMonth, due, days, end,
    overdue: !done && !paidThisMonth && days < 0 };
}
const dFmt = (d, opt = { day: 'numeric', month: 'short' }) => d.toLocaleDateString('id-ID', opt);
function loanLabel(st) {
  if (st.done) return ['done', '🎉 Lunas'];
  if (st.overdue) return ['late', `Terlambat ${-st.days} hari`];
  if (st.paidThisMonth) return ['ok', `✓ Dibayar · lanjut ${dFmt(st.due)}`];
  if (st.days === 0) return ['soon', 'Jatuh tempo hari ini'];
  if (st.days <= 7) return ['soon', `Jatuh tempo ${st.days} hari lagi`];
  return ['', `Jatuh tempo ${dFmt(st.due)}`];
}
const loanOrder = (a, b) => (a.st.done - b.st.done) || (b.st.overdue - a.st.overdue) || (a.st.paidThisMonth - b.st.paidThisMonth) || (a.st.due - b.st.due);
function loanCard(l, st, compact = false) {
  const [cls, label] = loanLabel(st);
  const pctPaid = Math.min(100, Math.round((st.paid / l.tenor) * 100));
  const canPay = !st.done && !st.paidThisMonth;
  const shown = st.done ? installment(l, l.tenor) : st.next;
  const info = [l.lender, `${fmt(shown)}/bln`, RATE_LABEL[l.rateType] && l.rate ? `${RATE_LABEL[l.rateType]} ${pct(l.rate)}/${l.rateUnit === 'tahun' ? 'thn' : 'bln'}` : ''].filter(Boolean).join(' · ');
  return `<div class="loan ${st.done ? 'is-done' : ''} ${compact ? 'compact' : ''}" data-loan="${l.id}" tabindex="0">
    <div class="loan-top">
      <span class="loan-ico">${esc(l.icon || '💳')}</span>
      <span class="loan-info"><b>${esc(l.name)}</b><small>${esc(info)}</small></span>
      <span class="loan-status ${cls}">${label}</span>
    </div>
    ${compact ? '' : `<div class="bar"><i style="width:${pctPaid}%"></i></div>
    <div class="loan-meta"><span>${st.paid} dari ${l.tenor} bulan</span><span>${st.done ? 'Selesai' : `Sisa <b class="money-val">${fmt(st.remaining)}</b>`}</span></div>
    ${st.pokokLeft !== null && !st.done ? `<div class="loan-meta muted-line"><span>Sisa pokok</span><span class="money-val">${fmt(Math.round(st.pokokLeft))}</span></div>` : ''}
    ${st.end && !st.done ? `<div class="loan-meta muted-line"><span>Perkiraan lunas</span><span>${dFmt(st.end, { month: 'long', year: 'numeric' })}</span></div>` : ''}`}
    ${canPay ? `<button class="btn-primary pay-btn" data-pay="${l.id}">Bayar ${fmt(st.next)}</button>` : ''}
  </div>`;
}
function renderLoans() {
  const items = loans.map((l) => ({ l, st: loanStatus(l) })).sort(loanOrder);
  const active = items.filter((x) => !x.st.done);
  setMoney($('#loanMonthly'), active.reduce((a, x) => a + x.st.next, 0));
  setMoney($('#loanLeft'), active.reduce((a, x) => a + x.st.remaining, 0));
  const next = active.find((x) => !x.st.paidThisMonth);
  $('#loanSumFoot').innerHTML = items.length
    ? `<span>${active.length} aktif${items.length - active.length ? ` · ${items.length - active.length} lunas` : ''}</span>` +
      (next ? `<span>Berikutnya: <b>${esc(next.l.name)}</b> ${dFmt(next.st.due)}</span>` : '<span>Semua cicilan bulan ini sudah dibayar ✓</span>')
    : '<span>Catat cicilanmu supaya tidak ada yang terlewat.</span>';
  $('#loans').innerHTML = items.length ? items.map((x) => loanCard(x.l, x.st)).join('')
    : `<div class="empty"><div class="empty-art" aria-hidden="true">💳</div><p>Belum ada cicilan.</p>
       <button class="btn-primary small-btn" id="emptyLoanBtn" type="button">+ Tambah cicilan pertama</button></div>`;
  // Beranda: 2 cicilan terdekat yang belum dibayar bulan ini
  const upcoming = active.filter((x) => !x.st.paidThisMonth).slice(0, 2);
  $('#homeLoansBlock').hidden = !upcoming.length;
  $('#homeLoans').innerHTML = upcoming.map((x) => loanCard(x.l, x.st, true)).join('');
  // Titik merah di menu: ada yang terlambat / jatuh tempo ≤ 3 hari
  $('#loanDot').hidden = !active.some((x) => !x.st.paidThisMonth && x.st.days <= 3);
}
function payLoan(id) {
  const l = loans.find((x) => x.id === id); if (!l) return;
  const st = loanStatus(l);
  const acc = accById(l.account) ? l.account : payrollAcc().id;
  const tid = uid(); freshId = tid;
  txs.push({ id: tid, created: Date.now(), type: 'out', category: 'cicilan', loan: l.id, amount: st.next, account: acc,
    date: todayISO(), note: `${l.name} · ke-${st.paid + 1}/${l.tenor}` });
  save(); render(); buzz();
  if (st.paid + 1 >= l.tenor) { confetti(140); setTimeout(() => toast(`🎉 ${l.name} LUNAS! Selamat!`), 300); }
  else { confetti(30); toast(`✓ Cicilan ${l.name} ke-${st.paid + 1} dibayar dari ${accById(acc).name}`); }
}
function onLoanClick(e) {
  const pay = e.target.closest('[data-pay]');
  if (pay) { e.stopPropagation(); payLoan(pay.dataset.pay); return; }
  if (e.target.closest('#emptyLoanBtn')) { openLoanForm(); return; }
  const card = e.target.closest('[data-loan]');
  if (card) openLoanForm(loans.find((x) => x.id === card.dataset.loan));
}
$('#loans').addEventListener('click', onLoanClick);
$('#homeLoans').addEventListener('click', onLoanClick);
$('#addLoanBtn').addEventListener('click', () => openLoanForm());

// ---------- Form cicilan ----------
let editingLoanId = null, amountManual = false;
// Data form sebagai objek cicilan sementara (untuk dihitung)
function loanDraft() {
  return {
    principal: num($('#loanPrincipal').value), tenor: num($('#loanTenor').value),
    rateType: $('#loanRateType').value, rate: parseDec($('#loanRate').value), rateUnit: $('#loanRateUnit').value,
    amount: num($('#loanAmount').value), paidBefore: num($('#loanPaidBefore').value),
  };
}
function loanFormUpdate() {
  const d = loanDraft(), r = monthlyRate(d), type = d.rateType;
  $('#loanRateRow').hidden = type === 'none';
  $('#loanRateHint').textContent = {
    none: 'Isi cicilan per bulan saja. Kalau jumlah pinjaman diisi, aplikasi menghitung bunga sebenarnya.',
    flat: 'Bunga dihitung dari pinjaman awal setiap bulan. Cicilan sama terus. Umum di leasing motor/mobil & KTA.',
    anuitas: 'Cicilan sama terus, tapi porsi bunganya makin kecil dan porsi pokok makin besar. Umum di KPR.',
    menurun: 'Pokok dibayar rata, bunga dari sisa pinjaman — cicilan makin kecil tiap bulan. Umum di koperasi.',
  }[type];
  const auto = type !== 'none' && d.principal && d.tenor && (r || type !== 'flat');
  // Bunga menurun: cicilan beda tiap bulan, jadi selalu dihitung
  $('#loanAmount').readOnly = type === 'menurun';
  $('#loanAmountLabel').textContent = type === 'menurun' ? 'Cicilan bulan pertama (Rp)' : 'Cicilan per bulan (Rp)';
  const calc = auto ? Math.round(calcInstallment(d.principal, d.tenor, r, type)) : 0;
  if (calc && (!amountManual || type === 'menurun')) { $('#loanAmount').value = money(calc); d.amount = calc; }
  $('#loanAmountHint').innerHTML = type === 'menurun' ? 'Dihitung otomatis, turun setiap bulan.'
    : calc ? (amountManual && d.amount !== calc
      ? `Hitungan: ${fmt(calc)} · <button type="button" class="link-btn inline" id="useCalc">pakai hitungan</button> (beda biasanya karena biaya admin/asuransi)`
      : 'Dihitung otomatis — boleh diubah kalau tagihanmu beda.') : '';

  if (!d.tenor || (!d.amount && type !== 'menurun')) { $('#loanSummary').innerHTML = ''; return; }
  const l = { ...d, rate: d.rate || 0 };
  const extra = editingLoanId ? loanPayments(loans.find((x) => x.id === editingLoanId)).length : 0;
  const paid = d.paidBefore + extra;
  let total = 0, rest = 0;
  for (let k = 1; k <= d.tenor; k++) { const v = installment(l, k); total += v; if (k > paid) rest += v; }
  const lines = [`Total bayar <b>${fmt(total)}</b> dalam ${d.tenor} bulan`];
  if (d.principal) lines.push(`Total bunga & biaya <b>${fmt(Math.max(0, total - d.principal))}</b>${total > d.principal ? ` (${pct(((total - d.principal) / d.principal) * 100)} dari pinjaman)` : ''}`);
  if (type === 'menurun') lines.push(`Cicilan ke-1 ${fmt(installment(l, 1))} → terakhir ${fmt(installment(l, d.tenor))}`);
  if (paid < d.tenor) {
    lines.push(`Sisa <b>${d.tenor - paid} bulan · ${fmt(rest)}</b>`);
    const sp = splitOf(l, paid + 1);
    if (sp) lines.push(`Cicilan berikutnya: pokok ${fmt(sp.pokok)} + bunga ${fmt(sp.bunga)}`);
  }
  // Bunga sebenarnya kalau bunga tidak diisi
  if (d.principal && type !== 'menurun' && !d.rate) {
    const im = impliedRates(d.principal, d.amount, d.tenor);
    if (im) lines.push(`<span class="insight">💡 Bunga sebenarnya ≈ <b>${pct(im.flatMonth)}/bulan flat</b> atau <b>${pct(im.effYear)}/tahun efektif</b></span>`);
  }
  if (paid > d.tenor) lines.push('<span class="warn">⚠️ Sudah dibayar melebihi tenor.</span>');
  $('#loanSummary').innerHTML = lines.join('<br>');
}
function openLoanForm(l = null) {
  editingLoanId = l?.id || null;
  // Cicilan lama (sebelum ada hitungan bunga) dianggap diisi manual
  amountManual = !!l && (l.amountManual ?? true);
  $('#loanTitle').textContent = l ? 'Ubah cicilan' : 'Tambah cicilan';
  $('#loanIcon').value = l?.icon || '💳';
  $('#loanName').value = l?.name || '';
  $('#loanLender').value = l?.lender || '';
  $('#loanPrincipal').value = money(l?.principal);
  $('#loanTenor').value = money(l?.tenor);
  $('#loanRateType').value = l?.rateType || 'none';
  $('#loanRate').value = l?.rate ? decInput(l.rate) : '';
  $('#loanRateUnit').value = l?.rateUnit || 'bulan';
  $('#loanAmount').value = money(l?.amount);
  $('#loanPaidBefore').value = money(l?.paidBefore);
  const due = l?.due || new Date().getDate();
  $('#loanDue').innerHTML = Array.from({ length: 31 }, (_, i) => i + 1).map((d) => `<option value="${d}" ${d === due ? 'selected' : ''}>Tanggal ${d}</option>`).join('');
  accOptions($('#loanAccount'), l?.account && accById(l.account) ? l.account : payrollAcc().id);
  $('#loanPaidThisMonth').checked = l?.paidMonth === monthKey(new Date());
  $('#loanPaidThisMonth').closest('label').hidden = !!(l && loanPayments(l).some((t) => t.date.startsWith(monthKey(new Date()))));
  $('#loanDeleteBtn').hidden = !l;
  loanFormUpdate();
  $('#loanDialog').showModal();
  if (!l) setTimeout(() => $('#loanName').focus(), 300);
}
['#loanPrincipal', '#loanTenor', '#loanRate', '#loanPaidBefore'].forEach((s) => $(s).addEventListener('input', loanFormUpdate));
['#loanRateType', '#loanRateUnit'].forEach((s) => ['change', 'input'].forEach((ev) => $(s).addEventListener(ev, loanFormUpdate)));
$('#loanAmount').addEventListener('input', () => { amountManual = true; loanFormUpdate(); });
$('#loanAmountHint').addEventListener('click', (e) => { if (e.target.id === 'useCalc') { amountManual = false; loanFormUpdate(); } });
$('#loanIcons').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) $('#loanIcon').value = b.textContent; });
$('#loanForm').addEventListener('submit', (e) => {
  const fail = (msg, sel) => { e.preventDefault(); toast(msg); $(sel).focus(); };
  loanFormUpdate();
  const name = $('#loanName').value.trim();
  const d = loanDraft();
  if (!name) return fail('Isi nama cicilan', '#loanName');
  if (!d.tenor) return fail('Isi tenor (berapa bulan)', '#loanTenor');
  if (d.rateType === 'menurun' && (!d.principal || !d.rate)) return fail('Bunga menurun butuh jumlah pinjaman dan bunga', d.principal ? '#loanRate' : '#loanPrincipal');
  if (!d.amount) return fail('Isi cicilan per bulan, atau isi jumlah pinjaman + bunga', '#loanAmount');
  if (d.paidBefore > d.tenor) return fail('"Sudah dibayar" tidak boleh melebihi tenor', '#loanPaidBefore');
  const key = monthKey(new Date());
  const old = editingLoanId && loans.find((x) => x.id === editingLoanId);
  const data = {
    name, icon: [...($('#loanIcon').value.trim() || '💳')].slice(0, 2).join(''), lender: $('#loanLender').value.trim(),
    principal: d.principal || 0, tenor: d.tenor, rateType: d.rateType, rate: d.rateType === 'none' ? 0 : d.rate || 0, rateUnit: d.rateUnit,
    amount: d.amount, amountManual, paidBefore: d.paidBefore, due: Number($('#loanDue').value), account: $('#loanAccount').value,
    paidMonth: $('#loanPaidThisMonth').checked ? key : (old?.paidMonth === key ? null : old?.paidMonth || null),
  };
  if (old) Object.assign(old, data); else loans.push({ id: uid(), created: Date.now(), ...data });
  save(); render(); toast(old ? 'Cicilan diperbarui' : `💳 Cicilan ${name} ditambahkan`);
});
$('#loanDeleteBtn').addEventListener('click', () => {
  const l = loans.find((x) => x.id === editingLoanId);
  const n = loanPayments(l).length;
  if (!confirm(n ? `Hapus cicilan "${l.name}"?\n\n${n} pembayaran yang sudah tercatat tetap ada di riwayat sebagai pengeluaran.` : `Hapus cicilan "${l.name}"?`)) return;
  loans = loans.filter((x) => x.id !== l.id);
  save(); render(); $('#loanDialog').close(); toast('Cicilan dihapus');
});

// ---------- Bagi gaji ----------
function renderSplit() {
  const from = $('#splitFrom').value;
  const key = monthKey(new Date($('#splitDate').value + 'T00:00'));
  $('#splitAvail').textContent = `Saldo saat ini: ${fmt(balances()[from])}`;
  $('#splitRows').innerHTML = accounts.filter((a) => a.id !== from).map((a) => {
    // Kurangi setoran yang sudah masuk bulan ini supaya tidak dobel
    const left = Math.max(0, (a.monthly || 0) - depositsInMonth(a.id, key));
    return `<label class="split-row"><span>${esc(a.name)}<small>${esc(a.bank || '')}${a.monthly ? ` · rutin ${fmt(a.monthly)}` : ''}</small></span>
      <input class="money" inputmode="numeric" data-to="${a.id}" value="${money(left)}" placeholder="0"></label>`;
  }).join('');
  updateSplitTotal();
}
function updateSplitTotal() {
  const total = [...document.querySelectorAll('#splitRows input')].reduce((s, i) => s + num(i.value), 0);
  $('#splitTotal').textContent = fmt(total);
}
$('#splitBtn').addEventListener('click', () => {
  accOptions($('#splitFrom'), payrollAcc().id);
  $('#splitDate').value = todayISO();
  renderSplit();
  $('#splitDialog').showModal();
});
$('#splitFrom').addEventListener('change', renderSplit);
$('#splitDate').addEventListener('change', renderSplit);
$('#splitForm').addEventListener('submit', (e) => {
  const from = $('#splitFrom').value, date = $('#splitDate').value;
  const items = [...document.querySelectorAll('#splitRows input')]
    .map((i) => ({ to: i.dataset.to, amount: num(i.value) })).filter((x) => x.amount > 0);
  if (!items.length) { e.preventDefault(); toast('Isi minimal satu jumlah'); return; }
  const total = items.reduce((s, x) => s + x.amount, 0);
  if (total > balances()[from] && !confirm(`Total ${fmt(total)} lebih besar dari saldo rekening asal. Tetap simpan?`)) {
    e.preventDefault(); return;
  }
  const now = Date.now();
  items.forEach((x, i) => txs.push({
    id: uid(), created: now + i, type: 'transfer', account: from, to: x.to,
    amount: x.amount, category: null, date, note: 'Bagi gaji',
  }));
  save();
  const d = new Date(date + 'T00:00'); view = new Date(d.getFullYear(), d.getMonth(), 1);
  render(); confetti(60); buzz(); toast(`✨ ${items.length} transfer dicatat`);
});

// ---------- Ekspor / Impor ----------
function download(name, content, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
$('#exportBtn').addEventListener('click', () =>
  download(`keuangan-${todayISO()}.json`, JSON.stringify({ version: 5, accounts, sources: CATEGORIES.in, stocks, loans, txs }, null, 2), 'application/json'));
$('#exportCsvBtn').addEventListener('click', () => {
  const q = (s) => `"${String(s ?? '').replace(/"/g, '""')}"`;
  const JENIS = { in: 'Pemasukan', out: 'Pengeluaran', transfer: 'Transfer', buy: 'Beli', sell: 'Jual', div: 'Dividen saham' };
  const lines = [['Tanggal', 'Jenis', 'Rekening', 'Ke Rekening', 'Kategori', 'Jumlah', 'Catatan'].join(',')];
  [...txs].sort((a, b) => a.date.localeCompare(b.date)).forEach((t) => lines.push([
    t.date, JENIS[t.type], q(accById(t.account)?.name), q(t.to ? accById(t.to)?.name : ''),
    q(t.code ? `${t.kind === 'kripto' ? 'Kripto' : 'Saham'} ${t.code}${t.type !== 'div' ? ` ${t.kind === 'kripto' ? `${t.qty} koin` : `${t.lots} lot`} @ ${t.price}${t.quote === 'USDT' ? ` USDT (kurs ${t.rate})` : ''}` : ''}` : t.category ? CAT_MAP[t.category]?.name || t.category : ''), t.amount, q(t.note),
  ].join(',')));
  download(`keuangan-${todayISO()}.csv`, '﻿' + lines.join('\n'), 'text/csv');
});
$('#importFile').addEventListener('change', async (e) => {
  const file = e.target.files[0]; if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const inTx = Array.isArray(data) ? data : data.txs;        // format lama = array
    if (!Array.isArray(inTx)) throw 0;
    let accAdded = 0;
    if (Array.isArray(data.accounts)) {
      data.accounts.filter((a) => a && a.id && a.name && !accById(a.id)).forEach((a) => {
        accounts.push({ initial: 0, target: 0, monthly: 0, color: COLORS[0], ...a, payroll: false }); accAdded++;
      });
    }
    if (Array.isArray(data.sources)) {
      data.sources.filter((c) => Array.isArray(c) && c[0] && c[2] && !CATEGORIES.in.some((x) => x[0] === c[0]))
        .forEach((c) => CATEGORIES.in.push(c.slice(0, 4)));
      rebuildCatMap();
    }
    if (Array.isArray(data.loans)) {
      data.loans.filter((l) => l && l.id && l.name && Number.isFinite(l.amount) && !loans.some((x) => x.id === l.id)).forEach((l) => loans.push(l));
    }
    if (data.stocks && typeof data.stocks === 'object') {
      for (const [c, v] of Object.entries(data.stocks)) if (!stocks[c] && v && Number.isFinite(v.price)) stocks[c] = v;
    }
    const valid = inTx.filter((t) => t && t.id && ['in', 'out', 'transfer', ...STOCK_TYPES].includes(t.type) &&
      (!STOCK_TYPES.includes(t.type) || (typeof t.code === 'string' && t.code && (t.kind !== 'kripto' || Number.isFinite(t.qty)))) &&
      Number.isFinite(t.amount) && /^\d{4}-\d{2}-\d{2}$/.test(t.date) && (t.type !== 'transfer' || accById(t.to)));
    const ids = new Set(txs.map((t) => t.id));
    const added = valid.filter((t) => !ids.has(t.id)).map((t) => ({ note: '', created: Date.now(), ...t }));
    txs.push(...added); migrate(); save(); render();
    toast(`${added.length} transaksi${accAdded ? ` & ${accAdded} rekening` : ''} diimpor`);
  } catch { toast('File tidak valid'); }
  e.target.value = '';
});

// ---------- PWA ----------
const APP_VERSION = '17 · 1 Des 2026';
$('#appVersion').textContent = APP_VERSION;
let swReg = null;
if ('serviceWorker' in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  const checkUpdate = () => swReg?.update().catch(() => {});
  // updateViaCache 'none': saat cek versi baru, sw.js selalu diambil dari server
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
    swReg = reg;
    checkUpdate();
  }).catch(() => {});
  // iOS sering "menidurkan" aplikasi: cek lagi setiap kali aplikasi kembali dibuka,
  // saat internet tersambung lagi, dan tiap 30 menit selama aplikasi terbuka.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkUpdate(); });
  addEventListener('online', checkUpdate);
  setInterval(checkUpdate, 30 * 60 * 1000);
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) $('#updateBar').hidden = false; });
}
$('#updateBtn').addEventListener('click', () => location.reload());
// Tombol manual: paksa cek dan muat ulang
$('#checkUpdateBtn').addEventListener('click', async () => {
  if (!navigator.onLine) { toast('Tidak ada internet'); return; }
  toast('Memeriksa pembaruan…');
  try { await swReg?.update(); } catch {}
  setTimeout(() => location.reload(), 800);
});
let installPrompt;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); installPrompt = e; $('#installBtn').hidden = false;
});
$('#installBtn').addEventListener('click', async () => {
  if (!installPrompt) return;
  installPrompt.prompt(); await installPrompt.userChoice;
  installPrompt = null; $('#installBtn').hidden = true;
});
window.addEventListener('appinstalled', () => { $('#installBtn').hidden = true; toast('Aplikasi terpasang'); });

render();
showPage(location.hash.slice(1) || 'home');
