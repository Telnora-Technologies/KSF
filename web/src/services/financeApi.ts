// Finance (the Faithful Steward) - the web's calls to /api/v1/finance. See FINANCE_CONTRACT.md.
// Kept in its own file on purpose: the shared API client writes every answer into the browser console, and
// money must never be logged. This file logs nothing. Amounts are sent as plain naira text ("15000.50") that
// comes from whole kobo (see pages/finance/money.ts), never as a floating point number.
import { API_BASE_URL } from './api';

export type FinAccountType = 'cash' | 'bank' | 'petty' | 'fund';
export type FinMethod = 'cash' | 'transfer' | 'other';

export interface FinAccount {
  id: number; name: string; type: FinAccountType; currency: string; active: boolean;
  created_at?: string; updated_at?: string; balance_kobo: number; balance: string;
}
export interface FinCategory { id: number; name: string; kind: 'income' | 'expense'; active: boolean; created_at?: string }
export interface FinProject { id: number; name: string; start_on?: string; end_on?: string; operation_id?: number; active: boolean; note?: string; created_at?: string }

export interface FinEntry {
  id: number; created_at: string; account_id: number; account_name?: string; direction: 'in' | 'out';
  amount_kobo: number; amount: string; amount_plain?: string; currency?: string;
  kind: 'opening' | 'income' | 'expense' | 'transfer_in' | 'transfer_out' | 'reversal' | 'advance' | 'advance_return';
  category_id?: number; category_name?: string; project_id?: number; project_name?: string; operation_id?: number;
  counterparty?: string; method?: string; reference?: string; note?: string; receipt_number?: string;
  restricted_category_id?: number; restricted_project_id?: number; reverses_id?: number; group_id?: string | number;
  month?: string; occurred_on?: string; created_by_id?: number; created_by_name?: string;
  has_receipt?: boolean; receipt_url?: string; receipt_missing?: boolean; receipt_due_on?: string;
  reversed?: boolean; reversed_by_id?: number; warnings?: string[];
}

export interface FinDashboard {
  accounts: FinAccount[]; total_kobo: number; total: string; month: string;
  month_in: string; month_in_kobo: number; month_out: string; month_out_kobo: number;
  receipts_missing: number; receipts_overdue: number; past_months_still_open: string[];
}
export interface FinSettings { receipt_days_large: number; receipt_days_small: number; receipt_large_threshold_kobo: number }

export interface FinLedgerPage { items: FinEntry[]; total: number; page: number; limit: number }
export interface FinLedgerQuery { account?: number; category?: number; project?: number; month?: string; kind?: string; q?: string; page?: number; limit?: number }

export interface FinStatementAccount { account_id: number; name: string; opening_kobo: number; opening: string; in_kobo: number; in: string; out_kobo: number; out: string; closing_kobo: number; closing: string }
export interface FinCategoryTotal { category_id: number; name: string; total_kobo: number; total: string }
export interface FinStatement {
  month: string; status: 'open' | 'closed'; accounts: FinStatementAccount[];
  income_by_category: FinCategoryTotal[]; expenses_by_category: FinCategoryTotal[];
  income_kobo: number; expenses_kobo: number; opening_kobo: number; closing_kobo: number;
}
export interface FinByCategory { from: string; to: string; income: FinCategoryTotal[]; expenses: FinCategoryTotal[]; income_kobo: number; expenses_kobo: number }
export interface FinAuditPackRow {
  id: number; date: string; account: string; kind: string; direction: string; amount_kobo: number; amount: string;
  category?: string; project?: string; counterparty?: string; method?: string; reference?: string; note?: string;
  receipt_number?: string; has_receipt?: boolean; reverses_id?: number; reversed_by_id?: number; created_by?: string; created_at?: string;
}
export interface FinMonth { month: string; status: 'closed'; closed_at?: string; note?: string }
export interface FinCloseResult { month: string; status: string; closed_at?: string; note?: string; receipts_missing: number }

export interface FinBudget {
  id: number; scope: 'category' | 'project'; period?: string; amount_kobo: number; amount: string;
  category_id?: number; category_name?: string; project_id?: number; project_name?: string;
  committed_kobo: number; spent_kobo: number; spent: string; left_kobo: number; left: string; percent: number;
}
export interface FinBudgetChange { id: number; budget_id: number; old_kobo: number; new_kobo: number; reason: string; by_id?: number; by_name?: string; created_at: string }

export interface FinAllocation { id: number; period: string; amount_kobo: number; amount: string; note?: string; received: boolean; received_on?: string; ledger_id?: number; created_by_id?: number; created_at?: string }
export interface FinAllocationSummaryRow extends FinAllocation { used_kobo: number; used: string }
export interface FinAllocationSummary {
  year: number; promised_kobo: number; received_kobo: number; used_kobo: number; used_percent_of_received: number;
  allocations: FinAllocationSummaryRow[];
  // the contract may also send formatted text for the totals; they are optional here
  promised?: string; received?: string; used?: string;
}
export interface FinAuditLine { id: number; created_at: string; user_id?: number; user_name?: string; action: string; details?: string }
export interface FinAuditPage { items: FinAuditLine[]; total: number; page: number; limit: number }

const tokenNow = (): string | null => localStorage.getItem('ksf_auth_token') || sessionStorage.getItem('ksf_auth_token');

const qs = (params: Record<string, string | number | undefined | null>): string => {
  const q = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '' && v !== 0) q.set(k, String(v)); });
  const s = q.toString();
  return s ? `?${s}` : '';
};

/** Sends one request. Resolves with the "data" of the answer; throws an Error whose message is the server's own sentence. */
async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/finance${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(tokenNow() ? { Authorization: `Bearer ${tokenNow()}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      mode: 'cors',
      credentials: 'omit',
    });
  } catch {
    throw new Error('Cannot reach the server. Please check the internet and try again.');
  }
  const text = await res.text();
  let json: any = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = null; }
  if (!res.ok || (json && json.success === false)) {
    if (res.status === 401) throw new Error('Please sign in again.');
    throw new Error(json?.message || 'Something went wrong, please try again.');
  }
  return (json && 'data' in json ? json.data : json) as T;
}

export const financeApi = {
  me: () => call<{ is_steward: boolean; max_holders: number }>('GET', '/me'),
  dashboard: () => call<FinDashboard>('GET', '/dashboard'),
  settings: () => call<FinSettings>('GET', '/settings'),
  saveSettings: (b: Partial<FinSettings>) => call<FinSettings>('PUT', '/settings', b),

  accounts: (includeInactive = false) => call<FinAccount[]>('GET', `/accounts${qs({ include_inactive: includeInactive ? 'true' : undefined })}`),
  createAccount: (b: { name: string; type: FinAccountType; opening_balance?: string; opening_date?: string }) => call<FinAccount>('POST', '/accounts', b),
  updateAccount: (id: number, b: { name?: string; active?: boolean }) => call<FinAccount>('PATCH', `/accounts/${id}`, b),

  categories: (kind?: 'income' | 'expense', includeInactive = false) => call<FinCategory[]>('GET', `/categories${qs({ kind, include_inactive: includeInactive ? 'true' : undefined })}`),
  createCategory: (b: { name: string; kind: 'income' | 'expense' }) => call<FinCategory>('POST', '/categories', b),
  updateCategory: (id: number, b: { name?: string; active?: boolean }) => call<FinCategory>('PATCH', `/categories/${id}`, b),

  projects: (includeInactive = false) => call<FinProject[]>('GET', `/projects${qs({ include_inactive: includeInactive ? 'true' : undefined })}`),
  createProject: (b: { name: string; start_on?: string; end_on?: string; note?: string }) => call<FinProject>('POST', '/projects', b),
  updateProject: (id: number, b: { name?: string; start_on?: string; end_on?: string; note?: string; active?: boolean }) => call<FinProject>('PATCH', `/projects/${id}`, b),

  addIncome: (b: { source: string; amount: string; date?: string; account_id: number; category_id: number; method?: FinMethod; reference?: string; note?: string; restricted_category_id?: number; restricted_project_id?: number }) => call<FinEntry>('POST', '/income', b),
  addPayment: (b: { payee: string; amount: string; date?: string; account_id: number; category_id: number; project_id?: number; method?: FinMethod; reference?: string; note?: string; receipt?: string }) => call<FinEntry>('POST', '/payments', b),
  addReceipt: (id: number, receipt: string) => call<FinEntry>('POST', `/payments/${id}/receipt`, { receipt }),
  missingReceipts: () => call<FinEntry[]>('GET', '/receipts/missing'),

  transfer: (b: { from_account_id: number; to_account_id: number; amount: string; date?: string; note?: string }) => call<{ group_id: string | number; out: FinEntry; in: FinEntry }>('POST', '/transfers', b),
  reverse: (id: number, reason: string) => call<FinEntry[]>('POST', `/entries/${id}/reverse`, { reason }),
  ledger: (p: FinLedgerQuery) => call<FinLedgerPage>('GET', `/ledger${qs({ account: p.account, category: p.category, project: p.project, month: p.month, kind: p.kind, q: p.q, page: p.page, limit: p.limit })}`),

  statement: (month: string) => call<FinStatement>('GET', `/reports/statement${qs({ month })}`),
  byCategory: (from: string, to: string) => call<FinByCategory>('GET', `/reports/by-category${qs({ from, to })}`),
  auditPack: (from: string, to: string) => call<FinAuditPackRow[]>('GET', `/reports/audit-pack${qs({ from, to })}`),
  /** The audit pack as a spreadsheet file (text/csv). Returns the file so the screen can save it. */
  auditPackCsv: async (from: string, to: string): Promise<Blob> => {
    let res: Response;
    try {
      res = await fetch(`${API_BASE_URL}/finance/reports/audit-pack${qs({ from, to, format: 'csv' })}`, {
        headers: { ...(tokenNow() ? { Authorization: `Bearer ${tokenNow()}` } : {}) }, mode: 'cors', credentials: 'omit',
      });
    } catch { throw new Error('Cannot reach the server. Please check the internet and try again.'); }
    if (!res.ok) {
      let msg = 'Something went wrong, please try again.';
      try { const j = await res.json(); if (j?.message) msg = j.message; } catch { /* keep the plain sentence */ }
      throw new Error(msg);
    }
    return res.blob();
  },

  months: () => call<FinMonth[]>('GET', '/months'),
  closeMonth: (month: string, note = '') => call<FinCloseResult>('POST', `/months/${month}/close`, { note }),

  budgets: (period?: string) => call<FinBudget[]>('GET', `/budgets${qs({ period })}`),
  createBudget: (b: { scope: 'category' | 'project'; period?: string; amount: string; category_id?: number; project_id?: number }) => call<FinBudget>('POST', '/budgets', b),
  changeBudget: (id: number, b: { amount: string; reason: string }) => call<FinBudget>('PATCH', `/budgets/${id}`, b),
  budgetChanges: (id: number) => call<FinBudgetChange[]>('GET', `/budgets/${id}/changes`),

  allocations: () => call<FinAllocation[]>('GET', '/allocations'),
  createAllocation: (b: { period: string; amount: string; note?: string; received?: boolean; account_id?: number; date?: string }) => call<FinAllocation>('POST', '/allocations', b),
  allocationReceived: (id: number, b: { account_id: number; date?: string }) => call<FinAllocation>('POST', `/allocations/${id}/received`, b),
  allocationSummary: (year: number) => call<FinAllocationSummary>('GET', `/allocations/summary${qs({ year })}`),

  audit: (page = 1, limit = 50) => call<FinAuditPage>('GET', `/audit${qs({ page, limit })}`),
};
