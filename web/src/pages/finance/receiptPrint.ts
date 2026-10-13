import { FinEntry } from '../../services/financeApi';
import { plainDate } from './ui';

const esc = (s: string | undefined): string =>
  String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/**
 * Opens a plain printable receipt for a money-in line in a new window and starts the print dialog.
 * Returns false when the browser blocked the window (the screen then tells the person to allow pop-ups).
 * Nothing is sent anywhere: the page is built here from the line the server returned.
 */
export function printIncomeReceipt(e: FinEntry): boolean {
  const w = window.open('', '_blank', 'width=720,height=900');
  if (!w) return false;
  const rows: [string, string][] = [
    ['Received from', e.counterparty || ''],
    ['Amount', e.amount],
    ['Date', plainDate(e.occurred_on || e.created_at?.slice(0, 10))],
    ['Paid into', e.account_name || ''],
    ['For', e.category_name || ''],
    ['Method', e.method ? e.method.charAt(0).toUpperCase() + e.method.slice(1) : ''],
    ['Reference', e.reference || ''],
    ['Note', e.note || ''],
    ['Received by', e.created_by_name || ''],
  ];
  const body = rows.filter(([, v]) => v).map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join('');
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Receipt ${esc(e.receipt_number)}</title>
<style>
body{font-family:Arial,Helvetica,sans-serif;color:#111;margin:40px;max-width:640px}
h1{font-size:22px;margin:0 0 2px} .sub{color:#555;margin:0 0 24px;font-size:14px}
.no{font-size:30px;font-weight:700;letter-spacing:1px;margin:8px 0 20px}
table{border-collapse:collapse;width:100%} th{text-align:left;width:34%;padding:10px 8px;border-bottom:1px solid #ddd;color:#444;font-weight:600}
td{padding:10px 8px;border-bottom:1px solid #ddd;font-size:16px}
.big{font-size:24px;font-weight:700}
.foot{margin-top:40px;color:#555;font-size:13px}
.sign{margin-top:48px;border-top:1px solid #111;width:260px;padding-top:6px;font-size:13px}
</style></head><body>
<h1>Koinonia Special Forces</h1><p class="sub">A department of Koinonia Global</p>
<div>Receipt number</div><div class="no">${esc(e.receipt_number)}</div>
<table>${body}</table>
<div class="sign">Signed (the Steward)</div>
<p class="foot">Thank you. Keep this receipt for your records.</p>
<script>window.onload=function(){window.focus();window.print();}</script>
</body></html>`);
  w.document.close();
  return true;
}
