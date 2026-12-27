// Bill scanning. Uses the helpers defined in app.js.
let bill = null;

window.fillScan = () => {
  const old = $('scanAcc').value;
  $('scanAcc').innerHTML = '<option value="">Choose account</option>' +
    db.accounts.map(a => `<option>${esc(a.Account_Name)}</option>`).join('');
  $('scanAcc').value = old;
  enablePick();
};
const enablePick = () => $('camera').disabled = $('upload').disabled = !$('scanAcc').value;
$('scanAcc').onchange = enablePick;
$('type').addEventListener('click', () => {
  $('scan').hidden = type !== 'Expense';
  $('form').hidden = type === 'Expense' && !!bill;
});

// Shrink photos so they upload quickly. PDFs go as they are.
async function prepare(file) {
  let blob = file;
  if (file.type.startsWith('image/')) {
    const img = await createImageBitmap(file);
    const scale = Math.min(1, 3000 / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = img.width * scale; canvas.height = img.height * scale;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    blob = await new Promise(done => canvas.toBlob(done, 'image/jpeg', 0.85));
  }
  if (blob.size > 8e6) throw new Error('File is over 8 MB');
  const url = await new Promise((done, fail) => {
    const r = new FileReader(); r.onload = () => done(r.result); r.onerror = fail; r.readAsDataURL(blob);
  });
  return {mime:blob.type, data:url.split(',')[1]};
}
const post = body => call({method:'POST', headers:{'Content-Type':'text/plain;charset=utf-8'},
  body:JSON.stringify({key:getKey(), ...body})});

$('camera').onchange = $('upload').onchange = async e => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  $('scanStatus').textContent = 'Reading the bill… this can take up to a minute.';
  $('camera').disabled = $('upload').disabled = $('saveBill').disabled = true;
  try {
    const result = await post({action:'scan', ...await prepare(file)});
    bill = {...result, billId:Date.now() + '-' + Math.random().toString(36).slice(2)};
    showBill();
  } catch (err) { $('scanStatus').textContent = 'Could not read the bill: ' + err.message; }
  finally { enablePick(); $('saveBill').disabled = false; }
};

function showBill() {
  const dated = /^\d{4}-\d\d-\d\d$/.test(bill.date);
  $('billDate').value = dated ? bill.date : ymd(new Date());
  $('scanStatus').innerHTML = `${esc(bill.merchant)} · receipt ${esc(bill.receiptNo || 'not read')}` +
    (bill.duplicate ? '<br><span class="bad">This receipt number was already saved.</span>' : '') +
    (dated ? '' : '<br><span class="bad">Bill date not read. Check the date.</span>');
  $('review').hidden = false; $('form').hidden = type === 'Expense';
  drawItems();
}
function drawItems() {
  const cats = db.categories.filter(c => c.Type === 'Expense');
  const mains = uniq(['Groceries', ...cats.map(c => c.Main_Category)]);
  $('items').innerHTML = bill.items.map((it, n) => `<div class="item" data-n="${n}">
    <input class="name" data-f="name" aria-label="Item name" value="${esc(it.name)}">
    <select data-f="main" aria-label="Category">${uniq([it.main, ...mains]).map(m => `<option${m === it.main ? ' selected' : ''}>${esc(m)}</option>`).join('')}</select>
    <input data-f="sub" aria-label="Subcategory" list="subs${n}" value="${esc(it.sub)}">
    <datalist id="subs${n}">${cats.filter(c => c.Main_Category === it.main).map(c => `<option value="${esc(c.Sub_Category)}">`).join('')}</datalist>
    <input data-f="amount" aria-label="Amount after discount" type="number" step="0.01" inputmode="decimal" value="${Number(it.amount).toFixed(2)}">
    <small>${it.discount ? 'Discount ' + money(it.discount) + ' taken off' : ''}</small>
    <button type="button">Delete</button></div>`).join('');
  checkTotal();
}
const difference = () => Math.round((sum(bill.items.map(i => ({Amount:i.amount}))) - bill.net) * 100) / 100;
function checkTotal() {
  const total = sum(bill.items.map(i => ({Amount:i.amount}))), diff = difference();
  $('check').className = diff ? 'bad' : '';
  $('check').textContent = `${bill.items.length} items · ${money(total)}. ` +
    (!bill.net ? 'Net Amount not read, please check.' : diff ? `Does not match Net Amount ${money(bill.net)} (difference ${money(diff)}).` : 'Matches the Net Amount ✓');
}
$('items').oninput = e => {
  const row = e.target.closest('.item'), it = bill.items[row.dataset.n], f = e.target.dataset.f;
  if (f === 'name' && it.sub === it.name) row.querySelector('[data-f=sub]').value = it.sub = e.target.value;
  it[f] = e.target.value;
  if (f === 'main') drawItems(); else checkTotal();
};
$('items').onclick = e => {
  if (e.target.tagName !== 'BUTTON') return;
  bill.items.splice(e.target.closest('.item').dataset.n, 1); drawItems();
};
function closeBill() {
  bill = null; $('review').hidden = true; $('form').hidden = false; $('scanStatus').textContent = '';
}
$('discard').onclick = () => { if (confirm('Discard this scanned bill?')) closeBill(); };
$('saveBill').onclick = async () => {
  const account = $('scanAcc').value;
  if (!account) return toast('Choose the payment account');
  if (!bill.items.length || bill.items.some(i => !i.name.trim() || !(Number(i.amount) > 0))) return toast('Every item needs a name and an amount above zero');
  if (bill.duplicate && !confirm('This receipt was already saved. Save it again?')) return;
  if (difference() && !confirm('The total does not match the Net Amount. Save anyway?')) return;
  $('saveBill').disabled = true; $('saveBill').textContent = 'Saving…';
  try {
    await post({action:'saveBill', billId:bill.billId, account, date:$('billDate').value,
      receiptNo:bill.receiptNo, merchant:bill.merchant, items:bill.items});
    toast(`${bill.items.length} items saved`);
    closeBill(); sync();
  } catch (err) { toast('Not saved: ' + err.message); }
  finally { $('saveBill').disabled = false; $('saveBill').textContent = 'Save'; }
};
