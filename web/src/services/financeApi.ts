// Finance (the Faithful Steward) - the web's calls to /api/v1/finance. See FINANCE_CONTRACT.md.
// Kept in its own file on purpose: the shared API client writes every answer into the browser console, and
// money must never be logged. This file logs nothing. Amounts are sent as plain naira text ("15000.50") that
// comes from whole kobo (see pages/finance/money.ts), never as a floating point number.
import { API_BASE_URL } from './api';
import { actingRoleHeaders } from '../utils/actingRole';
import { financeDeviceHeaders } from '../utils/financeDevice';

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
  kind: 'opening' | 'income' | 'expense' | 'transfer_in' | 'transfer_out' | 'reversal' | 'advance' | 'advance_return' | 'count_adjustment';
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
/** A limit's unit. 'naira' limits are stored as kobo but shown and typed as naira (see *_text). */
export type FinUnit = 'naira' | 'days' | 'percent' | 'times' | 'count' | 'hour' | 'day';
export interface FinSettingDetail {
  key: string; label: string; help: string; unit: FinUnit; min: number; max: number; default: number; value: number;
  min_text: string; max_text: string; default_text: string; value_text: string;
}
/** A person in the Finance people picker: nothing private, only what is needed to pick the right one. */
export interface FinPerson { id: number; name: string; role_labels: string[] }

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
export interface FinCloseResult { month: string; status: string; closed_at?: string; note?: string; receipts_missing: number; warnings?: string[] }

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

// ---- Stages 3-6: advances, counts, bank checks, the church report, warnings (see FINANCE_CONTRACT.md "Stages 3-6")
export type FinAdvanceStatus = 'open' | 'retirement_pending' | 'retired' | 'cancelled';
export interface FinRetirementLine {
  id: number; retirement_id?: number; description: string; amount_kobo: number; amount: string; category_id?: number; category_name?: string;
  receipt_url?: string; has_receipt?: boolean; ledger_id?: number; no_receipt?: boolean; unaccounted?: boolean;
}
export interface FinRetirement {
  id: number; created_at: string; advance_id: number; submitted_by_id?: number; submitted_by_name?: string; on_behalf?: boolean;
  spent_kobo: number; spent: string; returned_kobo: number; returned: string; returned_account_id?: number; returned_account_name?: string;
  diff_kobo: number; difference?: string; adds_up: boolean; problem?: string; note?: string;
  status: 'pending' | 'accepted' | 'sent_back'; accept_reason?: string; send_back_note?: string; decided_by_id?: number; decided_at?: string;
  lines: FinRetirementLine[];
}
export interface FinAdvance {
  id: number; created_at: string; updated_at?: string; person_id: number; person_name: string; amount_kobo: number; amount: string;
  account_id: number; account_name?: string; ledger_id?: number; purpose: string; category_id?: number; category_name?: string;
  project_id?: number | null; project_name?: string; operation_id?: number | null; given_on: string; due_on: string; status: FinAdvanceStatus;
  collected_in_person?: boolean; confirmed_at?: string | null; confirm_method?: string; note?: string; send_back_note?: string;
  retired_at?: string | null; created_by_id?: number; overdue?: boolean; days_overdue?: number; retirements?: FinRetirement[];
}
export interface FinHolding { person_id: number; person_name: string; count: number; holding_kobo: number; holding: string; oldest_due_on?: string; overdue_count: number; retirements_waiting: number }
export interface FinReportBody {
  lines: { description: string; amount: string; category_id?: number; receipt?: string }[];
  returned_amount?: string; returned_account_id?: number; note?: string;
}
export interface FinCount {
  id?: number; created_at?: string; account_id: number; account_name?: string; counted_on?: string; expected_kobo: number; expected: string;
  counted_kobo: number; counted: string; diff_kobo: number; difference: string; reason?: string; note?: string; needs_reason?: boolean; dry_run?: boolean;
  created_by_name?: string;
}
export interface FinBankLine { date: string; description: string; amount: string; direction: 'in' | 'out' }
export interface FinBankCheck {
  id: number; created_at: string; account_id: number; account_name: string; statement_date: string; statement_kobo: number; statement: string;
  ledger_kobo: number; ledger: string; diff_kobo: number; difference: string; lines_given: number; unmatched_statement_count: number; unmatched_ledger_count: number;
  summary: string; matched: { statement_index: number; ledger_id: number }[];
  unmatched_statement: { date: string; description: string; direction: string; amount_kobo: number; amount: string }[];
  unmatched_ledger: { id: number; date: string; direction: string; amount_kobo: number; amount: string; kind: string; counterparty?: string }[];
  unexplained_kobo?: number;
}
export interface FinChecklistItem { key: string; label: string; count: number; open: boolean; detail: string }
export interface FinChecklist { month: string; status: string; ended: boolean; open_items: number; items: FinChecklistItem[] }

export interface FinChurchReport {
  period: string; title: string; from_month: string; to_month: string; generated_on: string; status: 'open' | 'closed' | 'partly_closed'; currency: string;
  opening_kobo: number; opening: string; closing_kobo: number; closing: string;
  accounts: FinStatementAccount[];
  allocation: { promised_kobo: number; promised: string; received_kobo: number; received: string; used_kobo: number; used: string; used_percent_of_received: number; received_in_period?: boolean };
  income_by_category: FinCategoryTotal[]; expenses_by_category: FinCategoryTotal[];
  income_kobo: number; income: string; expenses_kobo: number; expenses: string;
  count_adjustments_kobo?: number; count_adjustments?: string;
  budget_vs_actual: { category_id: number; category: string; budget_kobo: number; budget: string; spent_kobo: number; spent: string; left_kobo: number; left: string; percent: number }[];
  advances_outstanding: { person: string; amount_kobo: number; amount: string; given_on: string; due_on: string; status: string }[];
  advances_outstanding_kobo: number; advances_outstanding_total: string;
  receipt_numbers: { count: number; first?: string; last?: string };
  signatures: { name: string; role: string }[];
}

export type FinSeverity = 'info' | 'warning' | 'serious';
export interface FinWarning {
  id: number; created_at?: string; check_key: string; check_label: string; subject_ref?: string; severity: FinSeverity; title: string; why: string;
  data?: Record<string, unknown>; status: 'open' | 'understood' | 'resolved'; understood_note?: string; first_seen?: string; last_seen?: string; resolved_at?: string | null;
}
export interface FinWarningSetting {
  check_key: string; label: string; description?: string; enabled: boolean; default_enabled?: boolean;
  params: { name: string; label: string; help?: string; unit?: FinUnit; min: number; max: number; default: number; value: number; min_text?: string; max_text?: string; default_text?: string; value_text?: string }[];
}
export interface FinSummary {
  warnings: { info: number; warning: number; serious: number; total: number };
  receipts_missing: number; receipts_overdue: number; advances_overdue: number; advance_reports_waiting: number; month_end_items: number;
  things_to_look_at: number; morning_line: string;
}
export interface FinForecast {
  scope: string; category_id?: number; category_name?: string; budget_id?: number; has_budget: boolean; period?: string;
  budget?: string; spent?: string; left?: string; days_passed?: number; days_total?: number; projected?: string; runs_out_on?: string;
  days_early?: number; on_track?: boolean; sentence?: string; daily_pace_kobo?: number;
}
export interface FinCanAfford { ok: boolean; balance_kobo?: number; balance_after?: string; budget_period?: string; budget_left_after?: string; notes: string[] }

const tokenNow = (): string | null => localStorage.getItem('ksf_auth_token') || sessionStorage.getItem('ksf_auth_token');

const qs = (params: Record<string, string | number | undefined | null>): string => {
  const q = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '' && v !== 0) q.set(k, String(v)); });
  const s = q.toString();
  return s ? `?${s}` : '';
};

/** "2026-10" -> ?month=2026-10, "2026-Q4" -> ?quarter=2026-Q4, "2026" -> ?year=2026 */
const churchQs = (period: string): string => {
  if (/^\d{4}-Q[1-4]$/.test(period)) return `?quarter=${period}`;
  if (/^\d{4}$/.test(period)) return `?year=${period}`;
  return `?month=${period}`;
};

// ---- Documents: official receipt, payment voucher, advance slip (see FINANCE_CONTRACT.md "Documents")
export type FinDocKind = 'receipt' | 'voucher' | 'advance';
export type FinDocStatus = 'original' | 'duplicate' | 'cancelled';
/** Where the latest confirm link of a voucher or advance slip stands. The link's address is never part of this. */
export type FinConfirmStatus = 'none' | 'open' | 'confirmed' | 'disputed' | 'withdrawn' | 'expired';
export interface FinPayeeConfirmation {
  status: FinConfirmStatus; created_at?: string; expires_at?: string; responded_at?: string | null; typed_name?: string; dispute_note?: string;
}
/** The answer to making a link. It is the ONLY time the address is shown; keep it in memory only while its box is open. */
export interface FinConfirmLinkMade { url: string; expires_at: string; status: string; number: string; party_name: string; days: number; replaced: boolean }
export interface FinDocPreview {
  kind: FinDocKind; number: string | null; status: FinDocStatus; copy_no: number; copies_issued?: number; subject_id?: number;
  amount: string | number; amount_kobo?: number; amount_words?: string; date: string; party_name: string;
  account_name?: string; category_name?: string; purpose?: string; method?: string; reference?: string; project_name?: string;
  issued_by_names?: string[] | string; department_header?: string;
  reversed: { reason: string; date: string } | null; signature_lines?: string[];
  payee_confirmation?: FinPayeeConfirmation | null;
}
export interface FinDocIssued extends FinDocPreview { issue_id: number; pdf_url?: string }
// One row per DOCUMENT (not per copy): subject_id is the ledger line or advance it is about; first/last_issue_id are its copies.
export interface FinDocRow {
  kind: FinDocKind; subject_id: number; number: string; party_name: string; amount: string | number; amount_kobo?: number; copies: number;
  issued_at: string; last_issued_at?: string; first_issue_id: number; last_issue_id: number; cancelled: boolean; first_issued_by?: string;
  payee_confirmation?: FinPayeeConfirmation | null;
}
export interface FinDocPage { items: FinDocRow[]; total: number; page: number; limit: number }

export const FIN_SEAT_REFUSED_EVENT = 'ksf-finance-seat-refused';
export type FinSeatReason = 'update_app' | 'needs_seat_code' | 'wrong_device';
/** Thrown when Finance is refused because of the protected seat. The layout reads `reason` and shows the right screen. */
export class FinSeatError extends Error {
  reason: FinSeatReason;
  constructor(reason: FinSeatReason, message: string) { super(message); this.name = 'FinSeatError'; this.reason = reason; }
}

// ---- The protected Finance seat (see FINANCE_CONTRACT.md, "The protected Finance seat")
export interface FinSeatReady {
  has_seat_code: boolean; device_registered: boolean; this_device_ok: boolean; ready: boolean;
  reason: '' | FinSeatReason; message: string; locked: boolean; locked_minutes: number;
}
export interface FinSeatHolder { id: number; name: string; is_me: boolean; has_seat_code: boolean }
export interface FinSeatPending {
  id: number; action: 'add' | 'remove'; target_id: number; target_name: string; proposer_name: string; reason?: string; message: string;
  created_at: string; expires_at: string; needed_from: string[]; approved_by: string[]; refused_by: string[];
  my_decision?: string; can_decide: boolean; about_me: boolean;
}
export interface FinSeat {
  ready: FinSeatReady; holders: FinSeatHolder[]; max_holders: number; others: FinSeatHolder[]; can_remove_other: boolean;
  pending: FinSeatPending[]; seat_code_prompt: string;
}
export interface FinSeatDone { message: string; done: boolean }
export interface FinTestEmail { result: string; message: string; addresses: string[] }
/** What the Admin sees: names and a neutral sentence only. Nothing about Finance data. */
export interface AdminSeatItem { id: number; action: 'add' | 'remove'; person: string; created_at: string; expires_at: string; mine: boolean }
export interface AdminSeatWaiting { count: number; message: string; items: AdminSeatItem[] }

/** Sends one request. Resolves with the "data" of the answer; throws an Error whose message is the server's own sentence. */
async function send(method: string, path: string, body: unknown, base: string): Promise<any> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${base}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(tokenNow() ? { Authorization: `Bearer ${tokenNow()}` } : {}), ...actingRoleHeaders(), ...(base === '/finance' ? financeDeviceHeaders() : {}) },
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
    const reason = res.status === 403 ? json?.data?.reason : undefined;
    if (reason === 'update_app' || reason === 'needs_seat_code' || reason === 'wrong_device') {
      // Tell the Finance layout so it can open the right seat screen again.
      try { window.dispatchEvent(new Event(FIN_SEAT_REFUSED_EVENT)); } catch { /* nothing to tell */ }
      throw new FinSeatError(reason, json?.message || 'Finance will not open on this phone.');
    }
    throw new Error(json?.message || 'Something went wrong, please try again.');
  }
  return json;
}

async function call<T>(method: string, path: string, body?: unknown, base = '/finance'): Promise<T> {
  const json = await send(method, path, body, base);
  return (json && 'data' in json ? json.data : json) as T;
}

/** Like call, but resolves with the server's plain sentence (the answer's "message"). */
async function callMessage(method: string, path: string, body?: unknown, base = '/finance'): Promise<string> {
  const json = await send(method, path, body, base);
  return (json && typeof json.message === 'string' && json.message) || 'Done.';
}

/** Fetches a file (a PDF) with the sign-in header. Throws the server's own plain sentence when it is refused. */
async function fileBlob(path: string): Promise<Blob> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      headers: { ...(tokenNow() ? { Authorization: `Bearer ${tokenNow()}` } : {}), ...actingRoleHeaders(), ...financeDeviceHeaders() }, mode: 'cors', credentials: 'omit',
    });
  } catch { throw new Error('Cannot reach the server. Please check the internet and try again.'); }
  if (!res.ok) {
    if (res.status === 401) throw new Error('Please sign in again.');
    let msg = 'Something went wrong, please try again.';
    try { const j = await res.json(); if (j?.message) msg = j.message; } catch { /* keep the plain sentence */ }
    throw new Error(msg);
  }
  const b = await res.blob();
  return new Blob([b], { type: 'application/pdf' });
}

export const financeApi = {
  // ---- The protected seat. The seat code is only ever sent in a request body; it is never logged or kept.
  seat: () => call<FinSeat>('GET', '/seat'),
  setSeatCode: (code: string) => call<FinSeatReady>('POST', '/seat/code', { seat_code: code }),
  changeSeatCode: (oldCode: string, newCode: string) => callMessage('PUT', '/seat/code', { old_code: oldCode, new_code: newCode }),
  registerDevice: (code: string) => call<FinSeatReady>('POST', '/device/register', { seat_code: code }),
  handover: (code: string) => call<FinSeatDone>('POST', '/seat/handover', { seat_code: code }),
  removeOther: (userId: number, code: string, reason: string) => call<FinSeatDone>('POST', '/seat/remove-other', { user_id: userId, seat_code: code, reason }),
  approveProposal: (id: number, code: string) => call<FinSeatDone>('POST', `/seat/proposals/${id}/approve`, { seat_code: code }),
  refuseProposal: (id: number) => call<FinSeatDone>('POST', `/seat/proposals/${id}/refuse`, {}),
  /** Sends one harmless test email to the owner's private addresses. Resolves on success; a problem throws with the server's plain sentence. */
  sendTestEmail: () => call<FinTestEmail>('POST', '/seat/test-alert', {}),

  me: () => call<{ is_steward: boolean; max_holders: number }>('GET', '/me'),
  dashboard: () => call<FinDashboard>('GET', '/dashboard'),
  settings: () => call<FinSettings>('GET', '/settings'),
  settingsDetail: () => call<FinSettingDetail[]>('GET', '/settings/detail'),
  /** Money values are naira text like "20000" or "20,000.50"; days are numbers. The server stores kobo. */
  saveSettings: (b: Record<string, string | number>) => call<FinSettingDetail[]>('PUT', '/settings', b),
  people: (q: string, limit = 20, offset = 0) => call<FinPerson[]>('GET', `/people${qs({ q: q.trim(), limit, offset })}`),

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
        headers: { ...(tokenNow() ? { Authorization: `Bearer ${tokenNow()}` } : {}), ...actingRoleHeaders(), ...financeDeviceHeaders() }, mode: 'cors', credentials: 'omit',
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

  // ---- advances (Steward)
  advances: (p: { status?: string; person?: number; overdue?: boolean } = {}) => call<FinAdvance[]>('GET', `/advances${qs({ status: p.status, person: p.person, overdue: p.overdue ? 'true' : undefined })}`),
  holdings: () => call<FinHolding[]>('GET', '/advances/holdings'),
  advance: (id: number) => call<FinAdvance>('GET', `/advances/${id}`),
  giveAdvance: (b: { person_id: number; amount: string; account_id: number; purpose: string; category_id: number; project_id?: number; due_on: string; note?: string }) => call<FinAdvance>('POST', '/advances', b),
  retireForPerson: (id: number, b: FinReportBody) => call<FinAdvance>('POST', `/advances/${id}/retire`, b),
  acceptReport: (id: number, b: { reason?: string; returned_account_id?: number }) => call<FinAdvance>('POST', `/advances/${id}/accept-retirement`, b),
  sendBack: (id: number, note: string) => call<FinAdvance>('POST', `/advances/${id}/send-back`, { note }),

  // ---- counts and bank checks
  countCash: (b: { account_id: number; counted: string; reason?: string; note?: string; dry_run?: boolean }) => call<FinCount>('POST', '/counts', b),
  counts: (account?: number) => call<FinCount[]>('GET', `/counts${qs({ account })}`),
  bankCheck: (b: { account_id: number; statement_date: string; statement_balance?: string; statement_balance_kobo?: number; lines?: FinBankLine[] }) => call<FinBankCheck>('POST', '/bank-checks', b),
  bankChecks: (account?: number) => call<FinBankCheck[]>('GET', `/bank-checks${qs({ account })}`),
  checklist: (month: string) => call<FinChecklist>('GET', `/months/${month}/checklist`),

  // ---- the report for Koinonia Global
  churchReport: (period: string) => call<FinChurchReport>('GET', `/reports/church${churchQs(period)}`),
  /** The printable page / spreadsheet, fetched with the sign-in header (a plain link could not send it). */
  churchReportFile: async (period: string, format: 'html' | 'csv'): Promise<Blob> => {
    let res: Response;
    try {
      res = await fetch(`${API_BASE_URL}/finance/reports/church${churchQs(period)}&format=${format}`, {
        headers: { ...(tokenNow() ? { Authorization: `Bearer ${tokenNow()}` } : {}), ...actingRoleHeaders(), ...financeDeviceHeaders() }, mode: 'cors', credentials: 'omit',
      });
    } catch { throw new Error('Cannot reach the server. Please check the internet and try again.'); }
    if (!res.ok) {
      let msg = 'Something went wrong, please try again.';
      try { const j = await res.json(); if (j?.message) msg = j.message; } catch { /* keep the plain sentence */ }
      throw new Error(msg);
    }
    return res.blob();
  },

  // ---- private warnings
  warnings: (status: 'open' | 'understood' | 'resolved' | 'all' = 'open') => call<FinWarning[]>('GET', `/warnings${qs({ status })}`),
  understood: (id: number, note: string) => call<FinWarning>('POST', `/warnings/${id}/understood`, { note }),
  runChecks: () => call<{ created: number; updated: number; resolved: number; open: number }>('POST', '/warnings/run', {}),
  warningSettings: () => call<FinWarningSetting[]>('GET', '/warning-settings'),
  saveWarningSetting: (key: string, b: { enabled?: boolean; params?: Record<string, string | number> }) => call<FinWarningSetting>('PUT', `/warning-settings/${key}`, b),
  summary: () => call<FinSummary>('GET', '/summary'),
  forecast: (categoryId: number) => call<FinForecast>('GET', `/forecast${qs({ category_id: categoryId })}`),
  canAfford: (b: { amount: string; category_id: number; account_id: number; project_id?: number }) => call<FinCanAfford>('POST', '/can-afford', b),

  audit: (page = 1, limit = 50) => call<FinAuditPage>('GET', `/audit${qs({ page, limit })}`),

  // ---- documents (PDFs). The PDF needs the sign-in header, so it is fetched here as a file and opened from a local address.
  documentPreview: (kind: FinDocKind, id: number) => call<FinDocPreview>('GET', `/documents/${kind}/${id}`),
  issueDocument: (kind: FinDocKind, id: number) => call<FinDocIssued>('POST', `/documents/${kind}/${id}/issue`, {}),
  documentPdf: (kind: FinDocKind, id: number, issueId: number) => fileBlob(`/finance/documents/${kind}/${id}/pdf${qs({ issue_id: issueId })}`),
  confirmLinkStatus: (kind: FinDocKind, id: number) => call<FinPayeeConfirmation>('GET', `/documents/${kind}/${id}/confirm-link`),
  makeConfirmLink: (kind: FinDocKind, id: number) => call<FinConfirmLinkMade>('POST', `/documents/${kind}/${id}/confirm-link`, {}),
  withdrawConfirmLink: (kind: FinDocKind, id: number) => call<FinPayeeConfirmation>('DELETE', `/documents/${kind}/${id}/confirm-link`),
  documents: (p: { kind?: string; q?: string; from?: string; to?: string; page?: number; limit?: number }) =>
    call<FinDocPage>('GET', `/documents${qs({ kind: p.kind, q: p.q, from: p.from, to: p.to, page: p.page, limit: p.limit })}`),
};

/** The Admin's side of the protected seat: names and plain sentences only. Sends no Finance phone id. */
export const adminSeatApi = {
  adminSeatWaiting: () => call<AdminSeatWaiting>('GET', '/finance-seat/proposals', undefined, '/admin'),
  adminProposeSeat: (userId: number, action: 'add' | 'remove', reason: string) =>
    callMessage('POST', '/finance-seat/proposals', { user_id: userId, action, reason }, '/admin'),
  adminWithdrawProposal: (id: number) => callMessage('POST', `/finance-seat/proposals/${id}/withdraw`, {}, '/admin'),
};
