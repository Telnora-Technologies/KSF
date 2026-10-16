// Finance (the Faithful Steward) - the phone's calls to /api/v1/finance. See FINANCE_CONTRACT.md.
// These calls go straight through the shared axios client and are NOT put in the Redux store or its cache:
// money is read when a screen opens and is gone when it closes. Nothing here logs an answer or an amount.
// Amounts are sent as plain naira text ("15000.50") built from whole kobo (see ./money.ts), never as a float.
import * as FileSystem from 'expo-file-system'
import api, { getStoredAuthToken } from '../../api'

export type FinAccountType = 'cash' | 'bank' | 'petty' | 'fund'
export type FinMethod = 'cash' | 'transfer' | 'other'

export interface FinAccount {
  id: number; name: string; type: FinAccountType; currency: string; active: boolean
  created_at?: string; updated_at?: string; balance_kobo: number; balance: string
}
export interface FinCategory { id: number; name: string; kind: 'income' | 'expense'; active: boolean; created_at?: string }
export interface FinProject { id: number; name: string; start_on?: string; end_on?: string; operation_id?: number; active: boolean; note?: string; created_at?: string }

export interface FinEntry {
  id: number; created_at: string; account_id: number; account_name?: string; direction: 'in' | 'out'
  amount_kobo: number; amount: string; amount_plain?: string; currency?: string
  kind: 'opening' | 'income' | 'expense' | 'transfer_in' | 'transfer_out' | 'reversal' | 'advance' | 'advance_return' | 'count_adjustment'
  category_id?: number; category_name?: string; project_id?: number; project_name?: string; operation_id?: number
  counterparty?: string; method?: string; reference?: string; note?: string; receipt_number?: string
  restricted_category_id?: number; restricted_project_id?: number; reverses_id?: number; group_id?: string | number
  month?: string; occurred_on?: string; created_by_id?: number; created_by_name?: string
  has_receipt?: boolean; receipt_url?: string; receipt_missing?: boolean; receipt_due_on?: string
  reversed?: boolean; reversed_by_id?: number; warnings?: string[]
}

export interface FinDashboard {
  accounts: FinAccount[]; total_kobo: number; total: string; month: string
  month_in: string; month_in_kobo: number; month_out: string; month_out_kobo: number
  receipts_missing: number; receipts_overdue: number; past_months_still_open: string[]
}
export interface FinSettings { receipt_days_large: number; receipt_days_small: number; receipt_large_threshold_kobo: number }
/** A limit's unit. 'naira' limits are stored as kobo but shown and typed as naira (see *_text). */
export type FinUnit = 'naira' | 'days' | 'percent' | 'times' | 'count' | 'hour' | 'day'
export interface FinSettingDetail {
  key: string; label: string; help: string; unit: FinUnit; min: number; max: number; default: number; value: number
  min_text: string; max_text: string; default_text: string; value_text: string
}
/** A person in the Finance people picker: nothing private, only what is needed to pick the right one. */
export interface FinPerson { id: number; name: string; role_labels: string[] }
export interface FinLedgerPage { items: FinEntry[]; total: number; page: number; limit: number }
export interface FinLedgerQuery { account?: number; category?: number; project?: number; month?: string; kind?: string; q?: string; page?: number; limit?: number }

export interface FinStatementAccount { account_id: number; name: string; opening_kobo: number; opening: string; in_kobo: number; in: string; out_kobo: number; out: string; closing_kobo: number; closing: string }
export interface FinCategoryTotal { category_id: number; name: string; total_kobo: number; total: string }
export interface FinStatement {
  month: string; status: 'open' | 'closed'; accounts: FinStatementAccount[]
  income_by_category: FinCategoryTotal[]; expenses_by_category: FinCategoryTotal[]
  income_kobo: number; expenses_kobo: number; opening_kobo: number; closing_kobo: number
}
export interface FinByCategory { from: string; to: string; income: FinCategoryTotal[]; expenses: FinCategoryTotal[]; income_kobo: number; expenses_kobo: number }
export interface FinAuditPackRow {
  id: number; date: string; account: string; kind: string; direction: string; amount_kobo: number; amount: string
  category?: string; project?: string; counterparty?: string; method?: string; reference?: string; note?: string
  receipt_number?: string; has_receipt?: boolean; reverses_id?: number; reversed_by_id?: number; created_by?: string; created_at?: string
}
export interface FinMonth { month: string; status: 'closed'; closed_at?: string; note?: string }
export interface FinCloseResult { month: string; status: string; closed_at?: string; note?: string; receipts_missing: number; warnings?: string[] }
export interface FinBudget {
  id: number; scope: 'category' | 'project'; period?: string; amount_kobo: number; amount: string
  category_id?: number; category_name?: string; project_id?: number; project_name?: string
  committed_kobo: number; spent_kobo: number; spent: string; left_kobo: number; left: string; percent: number
}
export interface FinBudgetChange { id: number; budget_id: number; old_kobo: number; new_kobo: number; reason: string; by_id?: number; by_name?: string; created_at: string }
export interface FinAllocation { id: number; period: string; amount_kobo: number; amount: string; note?: string; received: boolean; received_on?: string; ledger_id?: number; created_by_id?: number; created_at?: string }
export interface FinAllocationSummaryRow extends FinAllocation { used_kobo: number; used: string }
export interface FinAllocationSummary {
  year: number; promised_kobo: number; received_kobo: number; used_kobo: number; used_percent_of_received: number
  allocations: FinAllocationSummaryRow[]
}
export interface FinAuditLine { id: number; created_at: string; user_id?: number; user_name?: string; action: string; details?: string }
export interface FinAuditPage { items: FinAuditLine[]; total: number; page: number; limit: number }

// ---- Stages 3-6: advances, counts, bank checks, the church report, warnings (see FINANCE_CONTRACT.md "Stages 3-6")
export type FinAdvanceStatus = 'open' | 'retirement_pending' | 'retired' | 'cancelled'
export interface FinRetirementLine {
  id: number; retirement_id?: number; description: string; amount_kobo: number; amount: string; category_id?: number; category_name?: string
  receipt_url?: string; has_receipt?: boolean; ledger_id?: number; no_receipt?: boolean; unaccounted?: boolean
}
export interface FinRetirement {
  id: number; created_at: string; advance_id: number; submitted_by_id?: number; submitted_by_name?: string; on_behalf?: boolean
  spent_kobo: number; spent: string; returned_kobo: number; returned: string; returned_account_id?: number; returned_account_name?: string
  diff_kobo: number; difference?: string; adds_up: boolean; problem?: string; note?: string
  status: 'pending' | 'accepted' | 'sent_back'; accept_reason?: string; send_back_note?: string; decided_by_id?: number; decided_at?: string
  lines: FinRetirementLine[]
}
export interface FinAdvance {
  id: number; created_at: string; updated_at?: string; person_id: number; person_name: string; amount_kobo: number; amount: string
  account_id: number; account_name?: string; ledger_id?: number; purpose: string; category_id?: number; category_name?: string
  project_id?: number | null; project_name?: string; operation_id?: number | null; given_on: string; due_on: string; status: FinAdvanceStatus
  collected_in_person?: boolean; confirmed_at?: string | null; confirm_method?: string; note?: string; send_back_note?: string
  retired_at?: string | null; created_by_id?: number; overdue?: boolean; days_overdue?: number; retirements?: FinRetirement[]
}
export interface FinHolding { person_id: number; person_name: string; count: number; holding_kobo: number; holding: string; oldest_due_on?: string; overdue_count: number; retirements_waiting: number }
export interface FinReportBody {
  lines: { description: string; amount: string; category_id?: number; receipt?: string }[]
  returned_amount?: string; returned_account_id?: number; note?: string
}
export interface FinCount {
  id?: number; created_at?: string; account_id: number; account_name?: string; counted_on?: string; expected_kobo: number; expected: string
  counted_kobo: number; counted: string; diff_kobo: number; difference: string; reason?: string; note?: string; needs_reason?: boolean; dry_run?: boolean
  created_by_name?: string
}
export interface FinBankLine { date: string; description: string; amount: string; direction: 'in' | 'out' }
export interface FinBankCheck {
  id: number; created_at: string; account_id: number; account_name: string; statement_date: string; statement_kobo: number; statement: string
  ledger_kobo: number; ledger: string; diff_kobo: number; difference: string; lines_given: number; unmatched_statement_count: number; unmatched_ledger_count: number
  summary: string; matched: { statement_index: number; ledger_id: number }[]
  unmatched_statement: { date: string; description: string; direction: string; amount_kobo: number; amount: string }[]
  unmatched_ledger: { id: number; date: string; direction: string; amount_kobo: number; amount: string; kind: string; counterparty?: string }[]
  unexplained_kobo?: number
}
export interface FinChecklistItem { key: string; label: string; count: number; open: boolean; detail: string }
export interface FinChecklist { month: string; status: string; ended: boolean; open_items: number; items: FinChecklistItem[] }

export interface FinChurchReport {
  period: string; title: string; from_month: string; to_month: string; generated_on: string; status: 'open' | 'closed' | 'partly_closed'; currency: string
  opening_kobo: number; opening: string; closing_kobo: number; closing: string
  accounts: FinStatementAccount[]
  allocation: { promised_kobo: number; promised: string; received_kobo: number; received: string; used_kobo: number; used: string; used_percent_of_received: number; received_in_period?: boolean }
  income_by_category: FinCategoryTotal[]; expenses_by_category: FinCategoryTotal[]
  income_kobo: number; income: string; expenses_kobo: number; expenses: string
  count_adjustments_kobo?: number; count_adjustments?: string
  budget_vs_actual: { category_id: number; category: string; budget_kobo: number; budget: string; spent_kobo: number; spent: string; left_kobo: number; left: string; percent: number }[]
  advances_outstanding: { person: string; amount_kobo: number; amount: string; given_on: string; due_on: string; status: string }[]
  advances_outstanding_kobo: number; advances_outstanding_total: string
  receipt_numbers: { count: number; first?: string; last?: string }
  signatures: { name: string; role: string }[]
}

export type FinSeverity = 'info' | 'warning' | 'serious'
export interface FinWarning {
  id: number; created_at?: string; check_key: string; check_label: string; subject_ref?: string; severity: FinSeverity; title: string; why: string
  data?: Record<string, unknown>; status: 'open' | 'understood' | 'resolved'; understood_note?: string; first_seen?: string; last_seen?: string; resolved_at?: string | null
}
export interface FinWarningSetting {
  check_key: string; label: string; description?: string; enabled: boolean; default_enabled?: boolean
  params: { name: string; label: string; help?: string; unit?: FinUnit; min: number; max: number; default: number; value: number; min_text?: string; max_text?: string; default_text?: string; value_text?: string }[]
}
export interface FinSummary {
  warnings: { info: number; warning: number; serious: number; total: number }
  receipts_missing: number; receipts_overdue: number; advances_overdue: number; advance_reports_waiting: number; month_end_items: number
  things_to_look_at: number; morning_line: string
}
export interface FinForecast {
  scope: string; category_id?: number; category_name?: string; budget_id?: number; has_budget: boolean; period?: string
  budget?: string; spent?: string; left?: string; days_passed?: number; days_total?: number; projected?: string; runs_out_on?: string
  days_early?: number; on_track?: boolean; sentence?: string; daily_pace_kobo?: number
}
export interface FinCanAfford { ok: boolean; balance_kobo?: number; balance_after?: string; budget_period?: string; budget_left_after?: string; notes: string[] }

// ---- Documents: official receipt, payment voucher, advance slip (see FINANCE_CONTRACT.md "Documents")
export type FinDocKind = 'receipt' | 'voucher' | 'advance'
export type FinDocStatus = 'original' | 'duplicate' | 'cancelled'
/** Where the latest confirm link of a voucher or advance slip stands. The link's address is never part of this. */
export type FinConfirmStatus = 'none' | 'open' | 'confirmed' | 'disputed' | 'withdrawn' | 'expired'
export interface FinPayeeConfirmation {
  status: FinConfirmStatus; created_at?: string; expires_at?: string; responded_at?: string | null; typed_name?: string; dispute_note?: string
}
/** The answer to making a link. It is the ONLY time the address is shown; keep it in memory only while its sheet is open. */
export interface FinConfirmLinkMade { url: string; expires_at: string; status: string; number: string; party_name: string; days: number; replaced: boolean }
export interface FinDocPreview {
  kind: FinDocKind; number: string | null; status: FinDocStatus; copy_no: number; copies_issued?: number; subject_id?: number
  amount: string | number; amount_kobo?: number; amount_words?: string; date: string; party_name: string
  account_name?: string; category_name?: string; purpose?: string; method?: string; reference?: string; project_name?: string
  issued_by_names?: string[] | string; department_header?: string
  reversed: { reason: string; date: string } | null; signature_lines?: string[]
  payee_confirmation?: FinPayeeConfirmation | null
}
export interface FinDocIssued extends FinDocPreview { issue_id: number; pdf_url?: string }
// One row per DOCUMENT (not per copy): subject_id is the ledger line or advance it is about; first/last_issue_id are its copies.
export interface FinDocRow {
  kind: FinDocKind; subject_id: number; number: string; party_name: string; amount: string | number; amount_kobo?: number; copies: number
  issued_at: string; last_issued_at?: string; first_issue_id: number; last_issue_id: number; cancelled: boolean; first_issued_by?: string
  payee_confirmation?: FinPayeeConfirmation | null
}
export interface FinDocPage { items: FinDocRow[]; total: number; page: number; limit: number }

/**
 * Downloads a PDF with the sign-in header into the phone's cache folder and returns its path. The file is named after the
 * document number. If the server refuses, its plain sentence is thrown and no file is kept.
 */
async function downloadPdf(path: string, name: string): Promise<string> {
  const base = String(api.defaults.baseURL || '').replace(/\/+$/, '')
  const token = await getStoredAuthToken()
  const dir = FileSystem.cacheDirectory
  if (!dir) throw new Error('This phone has no place to keep the file. Please free some space and try again.')
  const target = `${dir}${name.replace(/[^A-Za-z0-9._-]+/g, '_')}.pdf`
  let res: FileSystem.FileSystemDownloadResult
  try {
    res = await FileSystem.downloadAsync(`${base}${path}`, target, { headers: token ? { Authorization: `Bearer ${token}`, Accept: 'application/pdf' } : { Accept: 'application/pdf' } })
  } catch {
    throw new Error('Cannot reach the server. Please check the internet and try again.')
  }
  if (res.status !== 200) {
    let msg = res.status === 401 ? 'Please sign in again.' : 'Something went wrong, please try again.'
    try {
      const j = JSON.parse(await FileSystem.readAsStringAsync(res.uri))
      if (res.status !== 401 && j?.message) msg = String(j.message)
    } catch { /* keep the plain sentence */ }
    try { await FileSystem.deleteAsync(res.uri, { idempotent: true }) } catch { /* nothing to clean up */ }
    throw new Error(msg)
  }
  return res.uri
}

/** "2026-10" -> month, "2026-Q4" -> quarter, "2026" -> year */
const churchParams = (period: string): Record<string, string> => {
  if (/^\d{4}-Q[1-4]$/.test(period)) return { quarter: period }
  if (/^\d{4}$/.test(period)) return { year: period }
  return { month: period }
}

const clean = (params: Record<string, string | number | undefined | null>) => {
  const out: Record<string, string | number> = {}
  Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '' && v !== 0) out[k] = v })
  return out
}

// ---- The protected Finance seat (FINANCE_CONTRACT.md, "The protected Finance seat")
export type FinGateReason = 'update_app' | 'needs_seat_code' | 'wrong_device'
const GATE_REASONS: string[] = ['update_app', 'needs_seat_code', 'wrong_device']

/** A Finance call the server refused because of the seat rules. Carries the reason and the server's plain sentence. */
export class FinanceGateError extends Error {
  reason: FinGateReason
  constructor(reason: FinGateReason, message: string) {
    super(message)
    this.name = 'FinanceGateError'
    this.reason = reason
  }
}

type GateListener = (reason: FinGateReason, message: string) => void
const gateListeners = new Set<GateListener>()
/** The Finance area listens here, so any refused Finance call opens the same gate screen. Returns the way to stop listening. */
export function onFinanceGate(fn: GateListener): () => void {
  gateListeners.add(fn)
  return () => { gateListeners.delete(fn) }
}

export interface FinSeatReady {
  has_seat_code: boolean; device_registered: boolean; this_device_ok: boolean; ready: boolean
  reason: '' | FinGateReason; message: string; locked: boolean; locked_minutes: number
}
export interface FinSeatPerson { id: number; name: string; is_me: boolean; has_seat_code: boolean }
export interface FinSeatProposal {
  id: number; action: 'add' | 'remove'; target_id: number; target_name: string; proposer_name: string; reason: string; message: string
  created_at: string; expires_at: string; needed_from: string[]; approved_by: string[]; refused_by: string[]
  my_decision: '' | 'approve' | 'refuse' | null; can_decide: boolean; about_me: boolean
}
export interface FinSeat {
  ready: FinSeatReady; holders: FinSeatPerson[]; max_holders: number; others: FinSeatPerson[]; can_remove_other: boolean
  pending: FinSeatProposal[]; seat_code_prompt: string
}
export interface FinSeatDone { message: string; done: boolean }
export interface FinTestEmail { result: string; message: string; addresses: string[] }
export interface AdminSeatItem { id: number; action: 'add' | 'remove'; person: string; created_at: string; expires_at: string; mine: boolean }
export interface AdminSeatWaiting { count: number; message: string; items: AdminSeatItem[] }

/** Sends one request; resolves with the "data" of the answer, throws an Error carrying the server's own sentence. */
async function call<T>(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown, params?: Record<string, string | number | undefined | null>, base = '/finance'): Promise<T> {
  const json = await callRaw(method, path, body, params, base)
  return (json && typeof json === 'object' && 'data' in json ? json.data : json) as T
}

/** Same as call, but resolves with the whole answer so the server's plain sentence (message) can be shown. */
async function callRaw(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown, params?: Record<string, string | number | undefined | null>, base = '/finance'): Promise<any> {
  try {
    const res = await api.request({ url: `${base}${path}`, method, data: body, params: params ? clean(params) : undefined })
    const json = res.data
    if (json && json.success === false) throw new Error(json.message || 'Something went wrong, please try again.')
    return json
  } catch (e: any) {
    if (e?.response) {
      if (e.response.status === 401) throw new Error('Please sign in again.')
      const reason = e.response.data?.data?.reason
      if (e.response.status === 403 && base === '/finance' && typeof reason === 'string' && GATE_REASONS.includes(reason)) {
        const sentence = String(e.response.data?.message || 'Something went wrong, please try again.')
        // The seat routes work from any phone, so they never open the gate; every other Finance call does.
        if (!path.startsWith('/seat') && !path.startsWith('/device')) gateListeners.forEach((fn) => fn(reason as FinGateReason, sentence))
        throw new FinanceGateError(reason as FinGateReason, sentence)
      }
      throw new Error(e.response.data?.message || 'Something went wrong, please try again.')
    }
    if (e?.request || e?.code === 'ERR_NETWORK' || e?.code === 'ECONNABORTED') throw new Error('Cannot reach the server. Please check the internet and try again.')
    throw e instanceof Error ? e : new Error('Something went wrong, please try again.')
  }
}

export const financeApi = {
  // ---- the protected Finance seat (holders only; the seat code goes only in a request body and is never shown or kept)
  seat: () => call<FinSeat>('GET', '/seat'),
  setSeatCode: (seatCode: string) => call<FinSeatReady>('POST', '/seat/code', { seat_code: seatCode }),
  changeSeatCode: (oldCode: string, newCode: string) => call<unknown>('PUT', '/seat/code', { old_code: oldCode, new_code: newCode }),
  registerDevice: (seatCode: string) => call<FinSeatReady>('POST', '/device/register', { seat_code: seatCode }),
  handover: (seatCode: string) => call<FinSeatDone>('POST', '/seat/handover', { seat_code: seatCode }),
  removeOther: (userId: number, seatCode: string, reason: string) => call<FinSeatDone>('POST', '/seat/remove-other', { user_id: userId, seat_code: seatCode, reason }),
  approveProposal: (id: number, seatCode: string) => call<FinSeatDone>('POST', `/seat/proposals/${id}/approve`, { seat_code: seatCode }),
  refuseProposal: (id: number) => call<FinSeatDone>('POST', `/seat/proposals/${id}/refuse`, {}),
  /** Sends one harmless test email to the owner's private addresses. Resolves on success; a problem throws with the server's plain sentence. */
  sendTestEmail: () => call<FinTestEmail>('POST', '/seat/test-alert', {}),
  // ---- the Admin side: names and the neutral sentence only, no Finance data
  adminSeatWaiting: () => call<AdminSeatWaiting>('GET', '/finance-seat/proposals', undefined, undefined, '/admin'),
  /** Resolves with the server's plain sentence (it says if the first holder was seated directly). */
  adminProposeSeat: async (userId: number, action: 'add' | 'remove', reason: string): Promise<string> => {
    const j = await callRaw('POST', '/finance-seat/proposals', { user_id: userId, action, reason }, undefined, '/admin')
    return String(j?.message || 'Your proposal was sent to the Finance holders.')
  },
  adminWithdrawProposal: async (id: number): Promise<string> => {
    const j = await callRaw('POST', `/finance-seat/proposals/${id}/withdraw`, {}, undefined, '/admin')
    return String(j?.message || 'Your proposal was taken back.')
  },

  me: () => call<{ is_steward: boolean; max_holders: number }>('GET', '/me'),
  dashboard: () => call<FinDashboard>('GET', '/dashboard'),
  settings: () => call<FinSettings>('GET', '/settings'),
  settingsDetail: () => call<FinSettingDetail[]>('GET', '/settings/detail'),
  /** Money values are naira text like "20000" or "20,000.50"; days are numbers. The server stores kobo. */
  saveSettings: (b: Record<string, string | number>) => call<FinSettingDetail[]>('PUT', '/settings', b),
  people: (q: string, limit = 20, offset = 0) => call<FinPerson[]>('GET', '/people', undefined, { q: q.trim(), limit, offset }),

  accounts: (includeInactive = false) => call<FinAccount[]>('GET', '/accounts', undefined, { include_inactive: includeInactive ? 'true' : undefined }),
  createAccount: (b: { name: string; type: FinAccountType; opening_balance?: string; opening_date?: string }) => call<FinAccount>('POST', '/accounts', b),
  updateAccount: (id: number, b: { name?: string; active?: boolean }) => call<FinAccount>('PATCH', `/accounts/${id}`, b),

  categories: (kind?: 'income' | 'expense', includeInactive = false) => call<FinCategory[]>('GET', '/categories', undefined, { kind, include_inactive: includeInactive ? 'true' : undefined }),
  createCategory: (b: { name: string; kind: 'income' | 'expense' }) => call<FinCategory>('POST', '/categories', b),
  updateCategory: (id: number, b: { name?: string; active?: boolean }) => call<FinCategory>('PATCH', `/categories/${id}`, b),

  projects: (includeInactive = false) => call<FinProject[]>('GET', '/projects', undefined, { include_inactive: includeInactive ? 'true' : undefined }),
  createProject: (b: { name: string; start_on?: string; end_on?: string; note?: string }) => call<FinProject>('POST', '/projects', b),
  updateProject: (id: number, b: { name?: string; start_on?: string; end_on?: string; note?: string; active?: boolean }) => call<FinProject>('PATCH', `/projects/${id}`, b),

  addIncome: (b: { source: string; amount: string; date?: string; account_id: number; category_id: number; method?: FinMethod; reference?: string; note?: string; restricted_category_id?: number; restricted_project_id?: number }) => call<FinEntry>('POST', '/income', b),
  addPayment: (b: { payee: string; amount: string; date?: string; account_id: number; category_id: number; project_id?: number; method?: FinMethod; reference?: string; note?: string; receipt?: string }) => call<FinEntry>('POST', '/payments', b),
  addReceipt: (id: number, receipt: string) => call<FinEntry>('POST', `/payments/${id}/receipt`, { receipt }),
  missingReceipts: () => call<FinEntry[]>('GET', '/receipts/missing'),

  transfer: (b: { from_account_id: number; to_account_id: number; amount: string; date?: string; note?: string }) => call<{ group_id: string | number; out: FinEntry; in: FinEntry }>('POST', '/transfers', b),
  reverse: (id: number, reason: string) => call<FinEntry[]>('POST', `/entries/${id}/reverse`, { reason }),
  ledger: (p: FinLedgerQuery) => call<FinLedgerPage>('GET', '/ledger', undefined, { account: p.account, category: p.category, project: p.project, month: p.month, kind: p.kind, q: p.q, page: p.page, limit: p.limit }),

  statement: (month: string) => call<FinStatement>('GET', '/reports/statement', undefined, { month }),
  byCategory: (from: string, to: string) => call<FinByCategory>('GET', '/reports/by-category', undefined, { from, to }),
  auditPack: (from: string, to: string) => call<FinAuditPackRow[]>('GET', '/reports/audit-pack', undefined, { from, to }),

  months: () => call<FinMonth[]>('GET', '/months'),
  closeMonth: (month: string, note = '') => call<FinCloseResult>('POST', `/months/${month}/close`, { note }),

  budgets: (period?: string) => call<FinBudget[]>('GET', '/budgets', undefined, { period }),
  createBudget: (b: { scope: 'category' | 'project'; period?: string; amount: string; category_id?: number; project_id?: number }) => call<FinBudget>('POST', '/budgets', b),
  changeBudget: (id: number, b: { amount: string; reason: string }) => call<FinBudget>('PATCH', `/budgets/${id}`, b),
  budgetChanges: (id: number) => call<FinBudgetChange[]>('GET', `/budgets/${id}/changes`),

  allocations: () => call<FinAllocation[]>('GET', '/allocations'),
  createAllocation: (b: { period: string; amount: string; note?: string; received?: boolean; account_id?: number; date?: string }) => call<FinAllocation>('POST', '/allocations', b),
  allocationReceived: (id: number, b: { account_id: number; date?: string }) => call<FinAllocation>('POST', `/allocations/${id}/received`, b),
  allocationSummary: (year: number) => call<FinAllocationSummary>('GET', '/allocations/summary', undefined, { year }),

  // ---- advances (Steward)
  advances: (p: { status?: string; person?: number; overdue?: boolean } = {}) => call<FinAdvance[]>('GET', '/advances', undefined, { status: p.status, person: p.person, overdue: p.overdue ? 'true' : undefined }),
  holdings: () => call<FinHolding[]>('GET', '/advances/holdings'),
  advance: (id: number) => call<FinAdvance>('GET', `/advances/${id}`),
  giveAdvance: (b: { person_id: number; amount: string; account_id: number; purpose: string; category_id: number; project_id?: number; due_on: string; note?: string }) => call<FinAdvance>('POST', '/advances', b),
  retireForPerson: (id: number, b: FinReportBody) => call<FinAdvance>('POST', `/advances/${id}/retire`, b),
  acceptReport: (id: number, b: { reason?: string; returned_account_id?: number }) => call<FinAdvance>('POST', `/advances/${id}/accept-retirement`, b),
  sendBack: (id: number, note: string) => call<FinAdvance>('POST', `/advances/${id}/send-back`, { note }),

  // ---- counts and bank checks
  countCash: (b: { account_id: number; counted: string; reason?: string; note?: string; dry_run?: boolean }) => call<FinCount>('POST', '/counts', b),
  counts: (account?: number) => call<FinCount[]>('GET', '/counts', undefined, { account }),
  bankCheck: (b: { account_id: number; statement_date: string; statement_balance?: string; statement_balance_kobo?: number; lines?: FinBankLine[] }) => call<FinBankCheck>('POST', '/bank-checks', b),
  bankChecks: (account?: number) => call<FinBankCheck[]>('GET', '/bank-checks', undefined, { account }),
  checklist: (month: string) => call<FinChecklist>('GET', `/months/${month}/checklist`),

  // ---- the report for Koinonia Global
  churchReport: (period: string) => call<FinChurchReport>('GET', '/reports/church', undefined, churchParams(period)),
  /** The spreadsheet text of the report, for "Share as text". */
  churchReportCsv: async (period: string): Promise<string> => {
    try {
      const res = await api.request({ url: '/finance/reports/church', method: 'GET', params: { ...churchParams(period), format: 'csv' }, responseType: 'text', transformResponse: (r: any) => r })
      return typeof res.data === 'string' ? res.data : ''
    } catch (e: any) {
      if (e?.response) throw new Error('Something went wrong, please try again.')
      throw new Error('Cannot reach the server. Please check the internet and try again.')
    }
  },

  // ---- private warnings
  warnings: (status: 'open' | 'understood' | 'resolved' | 'all' = 'open') => call<FinWarning[]>('GET', '/warnings', undefined, { status }),
  understood: (id: number, note: string) => call<FinWarning>('POST', `/warnings/${id}/understood`, { note }),
  runChecks: () => call<{ created: number; updated: number; resolved: number; open: number }>('POST', '/warnings/run', {}),
  warningSettings: () => call<FinWarningSetting[]>('GET', '/warning-settings'),
  saveWarningSetting: (key: string, b: { enabled?: boolean; params?: Record<string, string | number> }) => call<FinWarningSetting>('PUT', `/warning-settings/${key}`, b),
  summary: () => call<FinSummary>('GET', '/summary'),
  forecast: (categoryId: number) => call<FinForecast>('GET', '/forecast', undefined, { category_id: categoryId }),
  canAfford: (b: { amount: string; category_id: number; account_id: number; project_id?: number }) => call<FinCanAfford>('POST', '/can-afford', b),

  audit: (page = 1, limit = 50) => call<FinAuditPage>('GET', '/audit', undefined, { page, limit }),

  // ---- documents (PDFs)
  documentPreview: (kind: FinDocKind, id: number) => call<FinDocPreview>('GET', `/documents/${kind}/${id}`),
  issueDocument: (kind: FinDocKind, id: number) => call<FinDocIssued>('POST', `/documents/${kind}/${id}/issue`, {}),
  /** Downloads the PDF of an issue that already exists (never creates an issue). Resolves with the file's path. */
  downloadDocumentPdf: (kind: FinDocKind, id: number, issueId: number, name: string) => downloadPdf(`/finance/documents/${kind}/${id}/pdf?issue_id=${issueId}`, name),
  confirmLinkStatus: (kind: FinDocKind, id: number) => call<FinPayeeConfirmation>('GET', `/documents/${kind}/${id}/confirm-link`),
  makeConfirmLink: (kind: FinDocKind, id: number) => call<FinConfirmLinkMade>('POST', `/documents/${kind}/${id}/confirm-link`, {}),
  withdrawConfirmLink: (kind: FinDocKind, id: number) => call<FinPayeeConfirmation>('DELETE', `/documents/${kind}/${id}/confirm-link`),
  documents: (p: { kind?: string; q?: string; from?: string; to?: string; page?: number; limit?: number }) =>
    call<FinDocPage>('GET', '/documents', undefined, { kind: p.kind, q: p.q, from: p.from, to: p.to, page: p.page, limit: p.limit }),
}
