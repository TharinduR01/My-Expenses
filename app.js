const $ = id => document.getElementById(id);
let db = {accounts:[], categories:[], transactions:[]}, type = 'Expense', period = 'Month', charts = {}, picked = null;
const ICONS = {'Food & Meals':'🍛','Groceries':'🛒','Utility Bills':'💡','Insurance':'🛡️','Transport':'🚌','Vehicle expense':'🚗',
  'Household':'🏠','Leisure':'🎬','Clothing':'👕','Medical':'💊','Education':'📚','Gift':'🎁','Salary':'💼'};
const COLORS = ['#0b2a55','#0b5bd3','#4f9df7','#067a6f','#2bb3a3','#5b3f99','#9277d1','#8a2d55','#c4557f','#a65300','#e08a1e','#4b6b2f','#6b7280'];
const SUB_COLORS = ['#ff6f91','#ffc75f','#00c9a7','#845ec2','#4d8fff','#ff9671','#b5e655','#d65db1','#00b8d9','#c9a227'];
const ymd = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const money = n => 'Rs. ' + Number(n).toLocaleString('en-LK', {minimumFractionDigits:2, maximumFractionDigits:2});
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const sum = list => list.reduce((s,t) => s + Number(t.Amount), 0);
const uniq = a => [...new Set(a)];
let toastTimer;
function toast(msg) { $('toast').textContent = msg; clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').textContent = '', 4000); }

function getKey() {
  let k = localStorage.getItem('emKey');
  if (!k) { k = prompt('Enter your access key (APP_PASSCODE)') || ''; localStorage.setItem('emKey', k); }
  return k;
}
async function call(options, query = '') {
  const r = await (await fetch(API_URL + query, options)).json();
  if (!r.ok) throw new Error(r.error);
  return r;
}
async function sync() {
  $('sync').disabled = true; $('sync').classList.add('spin');
  try {
    db = await call({cache:'no-store'}, '?key=' + encodeURIComponent(getKey()));
    fillForm(); renderRecent(); renderDash();
    return true;
  } catch (e) {
    if (e.message === 'Wrong access key') localStorage.removeItem('emKey'); // ask again on next refresh
    toast('Could not load: ' + e.message); return false;
  }
  finally { $('sync').disabled = false; $('sync').classList.remove('spin'); }
}

function options(el, values, label = v => v) {
  const old = el.value;
  el.innerHTML = values.map(v => `<option value="${esc(v)}">${esc(label(v))}</option>`).join('');
  if (values.includes(old)) el.value = old;
}
function fillForm() {
  const names = db.accounts.map(a => a.Account_Name);
  options($('account'), names); options($('to'), names);
  if ($('to').value === $('account').value) $('to').value = names.find(n => n !== $('account').value) || '';
  options($('main'), uniq(db.categories.filter(c => c.Type === type).map(c => c.Main_Category)), m => `${ICONS[m] || '💰'} ${m}`);
  fillSub();
  window.fillScan?.();
}
function fillSub() { options($('sub'), db.categories.filter(c => c.Type === type && c.Main_Category === $('main').value).map(c => c.Sub_Category)); }

function select(group, button) { [...group.children].forEach(b => b.classList.toggle('on', b === button)); }
$('type').onclick = e => {
  if (e.target.tagName !== 'BUTTON') return;
  select($('type'), e.target); type = e.target.textContent;
  const t = type === 'Transfer';
  document.querySelectorAll('.cat').forEach(x => x.hidden = t);
  $('toWrap').hidden = !t; $('form').classList.toggle('transfer', t); $('accLabel').textContent = t ? 'From account' : 'Account';
  fillForm();
};
$('main').onchange = fillSub;

$('form').onsubmit = async e => {
  e.preventDefault();
  const t = type === 'Transfer';
  if (t && $('account').value === $('to').value) return toast('Choose two different accounts');
  $('save').disabled = true; $('save').textContent = 'Saving…';
  try {
    // text/plain keeps this a "simple" request, so the browser sends no preflight
    await call({method:'POST', headers:{'Content-Type':'text/plain;charset=utf-8'}, body:JSON.stringify({
      key:getKey(), Date:$('date').value, Type:type, Account:$('account').value,
      Main_Category:t ? 'Transfer' : $('main').value, Sub_Category:t ? $('to').value : $('sub').value,
      Amount:Number($('amount').value), Payment_Note:$('note').value.trim()})});
    $('amount').value = $('note').value = ''; $('date').value = ymd(new Date());
    toast('Transaction saved');
    await sync();
  } catch (err) { toast('Not confirmed: ' + err.message + '. Sync and check before retrying.'); }
  finally { $('save').disabled = false; $('save').textContent = 'Save transaction'; }
};

function renderRecent() {
  const q = $('search').value.toLowerCase();
  const list = db.transactions.filter(t => Object.values(t).join(' ').toLowerCase().includes(q)).slice(0, 50);
  $('recent').innerHTML = list.map(t => `<tr><td>${esc(t.Date)}</td><td>${esc(t.Main_Category)} / ${esc(t.Sub_Category)}<br><small>${esc(t.Payment_Note)}</small></td><td>${esc(t.Account)}</td><td class="num ${esc(t.Type)}">${money(t.Amount)}</td></tr>`).join('')
    || '<tr><td colspan="4">No transactions found.</td></tr>';
}

function range() {
  const now = new Date(), y = now.getFullYear(), m = now.getMonth(), d = now.getDate(), w = d - (now.getDay() + 6) % 7;
  if (period === 'Custom') return [$('start').value, $('end').value];
  const r = {Day:[now, now], Week:[new Date(y,m,w), new Date(y,m,w+6)], Month:[new Date(y,m,1), new Date(y,m+1,0)], Year:[new Date(y,0,1), new Date(y,11,31)]};
  return r[period].map(ymd);
}
function draw(id, type, labels, datasets, extra = {}) {
  charts[id]?.destroy();
  charts[id] = new Chart($(id), {type, data:{labels, datasets}, options:{maintainAspectRatio:false, ...extra}});
}
function renderDash() {
  renderNet();
  $('tiles').innerHTML = db.accounts.map(a => `<div>${esc(a.Account_Name)}<b class="${a.Balance < 0 ? 'Expense' : ''}">${money(a.Balance)}</b></div>`).join('') || '<div>Sync to load balances.</div>';
  const [from, to] = range();
  const list = db.transactions.filter(t => t.Date >= from && t.Date <= to);
  const inc = list.filter(t => t.Type === 'Income'), exp = list.filter(t => t.Type === 'Expense');
  const i = sum(inc), x = sum(exp);
  $('kpis').innerHTML = [['Total income', money(i), 'Income'], ['Total expenses', money(x), 'Expense'],
    ['Net cash flow', money(i - x), i < x ? 'Expense' : 'Income'], ['Savings rate', i ? ((i - x) / i * 100).toFixed(1) + '%' : '—', '']]
    .map(k => `<div>${k[0]}<b class="${k[2]}">${k[1]}</b></div>`).join('');

  drawFlow(from, to);

  const cats = uniq(exp.map(t => t.Main_Category)).map(name => {
    const l = exp.filter(t => t.Main_Category === name);
    const subs = uniq(l.map(t => t.Sub_Category)).map(s => [s, sum(l.filter(t => t.Sub_Category === s))]).sort((a,b) => b[1] - a[1]);
    return {name, total:sum(l), pct:(sum(l) / x * 100).toFixed(1), sub:subs[0][0]};
  }).sort((a,b) => b.total - a.total);
  draw('donut', 'doughnut', cats.map(c => `${c.name} ${c.pct}%`), [{data:cats.map(c => c.total), backgroundColor:COLORS}],
    {
      onClick:(e, hit) => { if (hit.length) pick(cats[hit[0].index].name); },
      plugins:{legend:{position:'bottom', onClick:(e, item) => pick(cats[item.index].name)}}});
  drawSub(exp);
  drawYear(+(to || ymd(new Date())).slice(0, 4));
  $('top').innerHTML = cats.map((c,n) => `<tr><td>${n+1}. ${esc(c.name)}</td><td class="num">${money(c.total)}</td><td class="num">${c.pct}%</td><td>${esc(c.sub)}</td></tr>`).join('')
    || '<tr><td colspan="4">No expenses in this period.</td></tr>';
}

function pick(name) { picked = name; setTimeout(renderDash); }
// Total held in all accounts at the end of each date. Transfers cancel out.
function drawFlow(from, to) {
  const end = [to, ymd(new Date())].sort()[0];
  const change = {};
  let total = db.accounts.reduce((s,a) => s + (Number(a.Opening_Balance) || 0), 0);
  db.transactions.forEach(t => {
    const v = t.Type === 'Income' ? Number(t.Amount) : t.Type === 'Expense' ? -Number(t.Amount) : 0;
    if (t.Date < from) total += v; else change[t.Date] = (change[t.Date] || 0) + v;
  });
  const days = [], values = [];
  if (from && end) for (let d = new Date(from + 'T00:00'); ymd(d) <= end; d.setDate(d.getDate() + 1)) {
    total += change[ymd(d)] || 0;
    days.push(ymd(d)); values.push(Math.round(total * 100) / 100);
  }
  draw('trend', 'line', days, [{label:'Total money', data:values, borderColor:'#0b5bd3', backgroundColor:'#0b5bd322',
    fill:true, pointRadius:days.length > 31 ? 0 : 3}], {interaction:{mode:'index', intersect:false}, plugins:{legend:{display:false}}});
}
function renderNet() {
  const tile = (name, v, c = '') => `<div>${esc(name)}<b class="${c}">${money(v)}</b></div>`;
  const has = db.accounts.filter(a => a.Balance > 0), owes = db.accounts.filter(a => a.Balance < 0);
  const a = has.reduce((s,x) => s + x.Balance, 0), l = -owes.reduce((s,x) => s + x.Balance, 0);
  $('totals').innerHTML = tile('Total assets', a, 'Income') + tile('Total liabilities', l, 'Expense') + tile('Net worth', a - l);
  $('assets').innerHTML = has.map(x => tile(x.Account_Name, x.Balance)).join('') || '<div>None</div>';
  $('debts').innerHTML = owes.map(x => tile(x.Account_Name, -x.Balance)).join('') || '<div>None</div>';
}
function drawSub(exp) {
  const l = exp.filter(t => t.Main_Category === picked), total = sum(l);
  $('subWrap').hidden = !l.length; $('hint').hidden = !!l.length || !exp.length;
  if (!l.length) return;
  const subs = uniq(l.map(t => t.Sub_Category)).map(s => [s, sum(l.filter(t => t.Sub_Category === s))]).sort((a,b) => b[1] - a[1]);
  $('subTitle').textContent = `${picked} by subcategory`;
  draw('subPie', 'pie', subs.map(s => `${s[0]} ${(s[1] / total * 100).toFixed(1)}%`),
    [{data:subs.map(s => s[1]), backgroundColor:SUB_COLORS}], {plugins:{legend:{position:'bottom'}}});
}
function drawYear(year) {
  const now = new Date();
  const count = year === now.getFullYear() ? now.getMonth() + 1 : 12;
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const series = (kind) => months.map((m, n) => {
    const key = `${year}-${String(n + 1).padStart(2, '0')}`;
    const v = sum(db.transactions.filter(t => t.Type === kind && t.Date.startsWith(key)));
    return n < count || v ? v : null;
  });
  $('yearTitle').textContent = `Income and expenses through ${year}`;
  draw('yearly', 'line', months, [['Income','Income','#2f9e64'], ['Expenses','Expense','#d1495b']]
    .map(([label, kind, c]) => ({label, data:series(kind), borderColor:c, backgroundColor:c, tension:0.25})),
    {scales:{y:{beginAtZero:true}}});
}

// Open the calendar from anywhere in a date box
document.querySelectorAll('input[type=date]').forEach(el => el.onclick = () => { try { el.showPicker(); } catch {} });
// An app left open overnight should still default to today
let today = ymd(new Date());
document.addEventListener('visibilitychange', () => {
  const now = ymd(new Date());
  if ($('date').value === today) $('date').value = now;
  today = now;
});

document.querySelector('nav').onclick = e => {
  const button = e.target.closest('button'); if (!button) return;
  const tab = button.dataset.tab;
  select(e.currentTarget, button);
  $('title').textContent = {add:'Add transaction', dash:'Dashboard', net:'Assets & liabilities'}[tab];
  $('add').hidden = tab !== 'add'; $('dash').hidden = tab !== 'dash'; $('net').hidden = tab !== 'net';
  scrollTo(0, 0);
  if (tab === 'dash') renderDash();
};
$('period').onclick = e => {
  if (e.target.tagName !== 'BUTTON') return;
  select($('period'), e.target); period = e.target.textContent;
  $('custom').hidden = period !== 'Custom'; renderDash();
};
$('start').onchange = $('end').onchange = renderDash;
$('search').oninput = renderRecent;
$('sync').onclick = async () => { if (await sync()) toast('Up to date'); };
$('date').value = $('start').value = $('end').value = ymd(new Date());
sync();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
let installEvent;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvent = e; $('install').hidden = false; });
$('install').onclick = async () => { await installEvent.prompt(); $('install').hidden = true; };
