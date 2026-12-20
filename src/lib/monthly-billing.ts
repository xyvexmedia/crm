import { Client, Payment, Project } from '@/types';

/**
 * Month-wise billing ledger.
 *
 * Retainer clients are billed every month (client.total_budget = monthly retainer),
 * starting from the month the client was created (or the retainer project's start
 * month, whichever is earlier). One-time (non-retainer) projects are billed once,
 * in their start month.
 *
 * Payments are applied oldest-due-first (a payment tagged to a one-time project
 * clears that project first), so a late November payment made in December clears
 * November before December.
 */

export type MonthStatus = 'paid' | 'partial' | 'pending' | 'overdue' | 'upcoming';

export interface LedgerCharge {
  id: string;
  label: string;
  kind: 'retainer' | 'project';
  monthKey: string; // YYYY-MM
  dueDate: string; // YYYY-MM-DD
  amount: number;
  paid: number;
  pending: number;
  projectId?: string;
  /** false for one-time work with no billing date set: never marked overdue */
  hasDueDate?: boolean;
}

export interface LedgerMonth {
  key: string; // YYYY-MM
  label: string; // "December 2026"
  shortLabel: string; // "Dec 2026"
  due: number;
  paid: number; // amount applied to this month's charges
  pending: number;
  received: number; // payments whose payment_date falls in this month
  dueDate: string | null; // earliest due date in the month
  status: MonthStatus;
  charges: LedgerCharge[];
}

export interface ClientLedger {
  isRetainer: boolean;
  monthlyFee: number;
  months: LedgerMonth[]; // oldest -> newest, up to current month
  billedToDate: number;
  totalPending: number;
  currentMonth: LedgerMonth | null;
  currentMonthPending: number;
  oldDues: number; // pending from months before the current month
  oldDueMonths: LedgerMonth[];
  isOverdue: boolean;
  credit: number; // money received beyond everything billed so far
  nextBillingDate: string | null; // retainers: this month's due date if unpaid, else next month's
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const pad = (n: number) => String(n).padStart(2, '0');

export function toMonthKey(dateStr: string | Date): string {
  if (dateStr instanceof Date) return `${dateStr.getFullYear()}-${pad(dateStr.getMonth() + 1)}`;
  return String(dateStr).slice(0, 7);
}

export function monthLabel(key: string, short = false): string {
  const [y, m] = key.split('-').map(Number);
  const name = MONTHS[(m || 1) - 1] || '';
  return `${short ? name.slice(0, 3) : name} ${y}`;
}

function todayStr(now: Date): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function nextMonthKey(key: string): string {
  const [y, m] = key.split('-').map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${pad(m + 1)}`;
}

function dueDateFor(key: string, billingDay?: number | null): string {
  const [y, m] = key.split('-').map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  const day = Math.min(Math.max(1, Number(billingDay) || 1), lastDay);
  return `${key}-${pad(day)}`;
}

const isRetainerProject = (p: Project) => /\(retainer\)/i.test(p.name || '') || /monthly retainer/i.test(p.notes || '');

export function buildClientLedger(
  client: Client,
  clientProjects: Project[],
  clientPayments: Payment[],
  now: Date = new Date()
): ClientLedger {
  const currentKey = toMonthKey(now);
  const today = todayStr(now);
  const isRetainer = client.client_type === 'retainer';
  const monthlyFee = isRetainer ? Number(client.total_budget || 0) : 0;

  const charges: LedgerCharge[] = [];

  if (isRetainer && monthlyFee > 0) {
    const retainerStarts = clientProjects.filter(isRetainerProject).map((p) => p.start_date).filter(Boolean);
    const startCandidates = [client.created_at, ...retainerStarts].filter(Boolean).map((d) => toMonthKey(d as string));
    let key = startCandidates.sort()[0] || currentKey;
    if (key > currentKey) key = currentKey;
    while (key <= currentKey) {
      charges.push({
        id: `ret_${key}`,
        label: `${monthLabel(key)} retainer`,
        kind: 'retainer',
        monthKey: key,
        dueDate: dueDateFor(key, client.billing_day),
        amount: monthlyFee,
        paid: 0,
        pending: monthlyFee,
      });
      key = nextMonthKey(key);
    }
    // One-time projects on a retainer client are billed once in their start month
    clientProjects
      .filter((p) => !isRetainerProject(p) && Number(p.budget || 0) > 0 && p.status !== 'cancelled')
      .forEach((p) => {
        const start = p.start_date || p.created_at || today;
        const key2 = toMonthKey(start) > currentKey ? currentKey : toMonthKey(start);
        charges.push({
          id: `prj_${p.id}`,
          label: p.name,
          kind: 'project',
          monthKey: key2,
          dueDate: String(start).slice(0, 10),
          amount: Number(p.budget),
          paid: 0,
          pending: Number(p.budget),
          projectId: p.id,
        });
      });
  } else {
    // One-time client: keep the original total (max of client budget and projects), billed at start
    const projectsBudget = clientProjects.reduce((s, p) => s + Number(p.budget || 0), 0);
    const total = Math.max(Number(client.total_budget || 0), projectsBudget);
    if (total > 0) {
      const start = clientProjects.map((p) => p.start_date).filter(Boolean).sort()[0] || client.created_at || today;
      const key = toMonthKey(start) > currentKey ? currentKey : toMonthKey(start);
      charges.push({
        id: `one_${client.id}`,
        label: 'Project budget',
        kind: 'project',
        monthKey: key,
        dueDate: client.billing_date || String(start).slice(0, 10),
        amount: total,
        paid: 0,
        pending: total,
        hasDueDate: !!client.billing_date,
      });
    }
  }

  charges.sort((a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : 0));

  // Apply payments oldest-first
  const sortedPayments = [...clientPayments].sort((a, b) => (a.payment_date < b.payment_date ? -1 : 1));
  let credit = 0;
  for (const pmt of sortedPayments) {
    let left = Number(pmt.amount || 0);
    if (pmt.project_id) {
      const target = charges.find((c) => c.projectId === pmt.project_id && c.pending > 0);
      if (target) {
        const use = Math.min(left, target.pending);
        target.paid += use;
        target.pending -= use;
        left -= use;
      }
    }
    for (const c of charges) {
      if (left <= 0) break;
      if (c.pending <= 0) continue;
      const use = Math.min(left, c.pending);
      c.paid += use;
      c.pending -= use;
      left -= use;
    }
    credit += left;
  }

  // Group into months (include months that only have payments)
  const keys = new Set<string>(charges.map((c) => c.monthKey));
  clientPayments.forEach((p) => p.payment_date && keys.add(toMonthKey(p.payment_date)));
  const months: LedgerMonth[] = Array.from(keys)
    .sort()
    .map((key) => {
      const mc = charges.filter((c) => c.monthKey === key);
      const due = mc.reduce((s, c) => s + c.amount, 0);
      const paid = mc.reduce((s, c) => s + c.paid, 0);
      const pending = mc.reduce((s, c) => s + c.pending, 0);
      const received = clientPayments
        .filter((p) => p.payment_date && toMonthKey(p.payment_date) === key)
        .reduce((s, p) => s + Number(p.amount || 0), 0);
      const dueDate = mc.length ? mc.map((c) => c.dueDate).sort()[0] : null;
      const anyOverdue = mc.some((c) => c.pending > 0 && c.hasDueDate !== false && c.dueDate < today);
      let status: MonthStatus;
      if (due === 0 || pending === 0) status = 'paid';
      else if (anyOverdue) status = 'overdue';
      else if (paid > 0) status = 'partial';
      else if (dueDate && dueDate > today) status = 'upcoming';
      else status = 'pending';
      return { key, label: monthLabel(key), shortLabel: monthLabel(key, true), due, paid, pending, received, dueDate, status, charges: mc };
    });

  const currentMonth = months.find((m) => m.key === currentKey) || null;
  const oldDueMonths = isRetainer ? months.filter((m) => m.key < currentKey && m.pending > 0) : [];
  const totalPending = charges.reduce((s, c) => s + c.pending, 0);

  return {
    isRetainer,
    monthlyFee,
    months,
    billedToDate: charges.reduce((s, c) => s + c.amount, 0),
    totalPending,
    currentMonth,
    currentMonthPending: isRetainer && currentMonth ? currentMonth.pending : 0,
    oldDues: oldDueMonths.reduce((s, m) => s + m.pending, 0),
    oldDueMonths,
    isOverdue: charges.some((c) => c.pending > 0 && c.hasDueDate !== false && c.dueDate < today),
    credit,
    nextBillingDate: isRetainer && monthlyFee > 0
      ? (currentMonth && currentMonth.pending > 0 && currentMonth.dueDate
          ? currentMonth.dueDate
          : dueDateFor(nextMonthKey(currentKey), client.billing_day))
      : client.billing_date || null,
  };
}
