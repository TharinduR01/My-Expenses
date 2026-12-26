# Deployment checklist

## 1. Google Sheet
1. Create a Google Sheet named **Personal Expense Manager DB**.
2. File → Settings → Time zone: (GMT+05:30) Sri Lanka.
3. Extensions → Apps Script. Paste `Code.gs`, set `SECRET_KEY` to a long passphrase, save.
4. In Project Settings, set the script time zone to Asia/Colombo.
5. Select `setupSheet` and click Run, then approve access. This creates the three tabs.
6. In `Accounts`, enter your opening balances. Enter money you owe as a negative number.

## 2. Web App
1. Deploy → New deployment → Web app. Execute as **Me**, access **Anyone**.
2. Copy the URL ending in `/exec` into `API_URL` in `app.js`.
3. After editing `Code.gs` later: Deploy → Manage deployments → Edit → New version.

## 3. GitHub Pages
1. Upload `index.html`, `styles.css` and `app.js` to a repository. Keep `Code.gs` (with your key) out of it.
2. Settings → Pages → Deploy from a branch → `main` / root.
3. Open the site, enter your access key, then on Android use Chrome menu → Add to Home screen.

## Recording loans
- Lend money: Transfer, Cash → Loans to Others. Repaid: Transfer back. Record only interest as income.
- Borrow money: Transfer, Liabilities → Cash. Repay: Transfer, Cash → Liabilities.

## Categories
Add a row in `Categories` or `Accounts`, then press Sync.
