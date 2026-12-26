const API_URL = "https://script.google.com/macros/s/AKfycbyqJ96OapuC8Tqtva4mZVzppY6nV6XmbqpyVTG_y18W0LQ7dWnJMPOwsOfRu4_rxMANcA/exec";

const $ = id => document.getElementById(id);
let db = {accounts:[], categories:[], transactions:[]}, type = 'Expense', period = 'Month', charts = {}, picked = null;
const ICONS = {'Food & Meals':'🍛','Groceries':'🛒','Utility Bills':'💡','Insurance':'🛡️','Transport':'🚌','Vehicle expense':'🚗',
  'Household':'🏠','Leisure':'🎬','Clothing':'👕','Medical':'💊','Education':'📚','Gift':'🎁','Salary':'💼'};
const COLORS = ['#0b6b58','#d1495b','#edae49','#30638e','#8f5da8','#66a182','#e07a2f','#4f6d7a','#b56576','#7a9e3a','#2a9dce','#9c6644','#777'];
const ymd = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const money = n => 'Rs. ' + Number(n).toLocaleString('en-LK', {minimumFractionDigits:2, maximumFractionDigits:2});
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const sum = list => list.reduce((s,t) => s + Number(t.Amount), 0);
const uniq = a => [...new Set(a)];
let toastTimer;
function toast(msg) { $('toast').textContent = msg; clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').textContent = '', 4000); }

function getKey(force) {
  let k = localStorage.getItem('emKey');
  if (!k || force) { k = prompt('Enter your access key (SECRET_KEY in Code.gs)') || k || ''; localStorage.setItem('emKey', k); }
  return k;
}
async function call(options, query = '') {
  const r = await (await fetch(API_URL + query, options)).json();
  if (!r.ok) throw new Error(r.error);
  return r;
}
async function sync() {
  $('sync').disabled = true; $('sync').textContent = 'Syncing…';
  try {
    db = await call({cache:'no-store'}, '?key=' + encodeURIComponent(getKey()));
    fillForm(); renderRecent(); renderDash();
    return true;
  } catch (e) { toast('Could not load: ' + e.message); return false; }
  finally { $('sync').disabled = false; $('sync').textContent = 'Sync'; }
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
  $('tiles').innerHTML = db.accounts.map(a => `<div>${esc(a.Account_Name)}<b class="${a.Balance < 0 ? 'Expense' : ''}">${money(a.Balance)}</b></div>`).join('') || '<div>Sync to load balances.</div>';
  const [from, to] = range();
  const list = db.transactions.filter(t => t.Date >= from && t.Date <= to);
  const inc = list.filter(t => t.Type === 'Income'), exp = list.filter(t => t.Type === 'Expense');
  const i = sum(inc), x = sum(exp);
  $('kpis').innerHTML = [['Total income', money(i), 'Income'], ['Total expenses', money(x), 'Expense'],
    ['Net cash flow', money(i - x), i < x ? 'Expense' : 'Income'], ['Savings rate', i ? ((i - x) / i * 100).toFixed(1) + '%' : '—', '']]
    .map(k => `<div>${k[0]}<b class="${k[2]}">${k[1]}</b></div>`).join('');

  const monthly = (new Date(to) - new Date(from)) / 864e5 > 62;
  const bucket = t => t.Date.slice(0, monthly ? 7 : 10);
  const keys = uniq([...inc, ...exp].map(bucket)).sort();
  draw('trend', 'bar', keys, [['Income', inc, '#2f9e64'], ['Expenses', exp, '#d1495b']]
    .map(([label, l, c]) => ({label, backgroundColor:c, data:keys.map(k => sum(l.filter(t => bucket(t) === k)))})));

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
function drawSub(exp) {
  const l = exp.filter(t => t.Main_Category === picked), total = sum(l);
  $('subWrap').hidden = !l.length; $('hint').hidden = !!l.length || !exp.length;
  if (!l.length) return;
  const subs = uniq(l.map(t => t.Sub_Category)).map(s => [s, sum(l.filter(t => t.Sub_Category === s))]).sort((a,b) => b[1] - a[1]);
  $('subTitle').textContent = `${picked} by subcategory`;
  draw('subPie', 'pie', subs.map(s => `${s[0]} ${(s[1] / total * 100).toFixed(1)}%`),
    [{data:subs.map(s => s[1]), backgroundColor:COLORS}], {plugins:{legend:{position:'bottom'}}});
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
  $('title').textContent = tab === 'add' ? 'Add transaction' : 'Dashboard';
  $('add').hidden = tab !== 'add'; $('dash').hidden = tab !== 'dash';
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
$('settings').onclick = () => { getKey(true); sync(); };
$('date').value = $('start').value = $('end').value = ymd(new Date());
sync();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
let installEvent;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvent = e; $('install').hidden = false; });
$('install').onclick = async () => { await installEvent.prompt(); $('install').hidden = true; };
