import { create } from "zustand";
// Explicit .ts extensions (repo convention for Node-testable modules, see
// report-data.ts): the unit tests run under node --experimental-strip-types,
// whose ESM resolver cannot guess extensionless relative imports.
import { categoryById } from "./categories.ts";
import { monthKey, monthShortLabel } from "./format.ts";
import type {
  AppData,
  CategoryBudget,
  CategoryTotal,
  MonthSummary,
  Transaction,
  TxType,
  YearlySummary,
} from "./types";

type Draft = Omit<Transaction, "id">;

/** API save failure carrying the HTTP status and machine-readable error code. */
export class SaveError extends Error {
  status: number;
  code?: string;
  constructor(status: number, code?: string) {
    super(code ?? `save failed (${status})`);
    this.name = "SaveError";
    this.status = status;
    this.code = code;
  }
}

type BudgetState = {
  transactions: Transaction[];
  monthlyGoal: number;
  selectedMonth: string;
  categoryBudgets: CategoryBudget[];
  loaded: boolean;
  /** UTC date (`YYYY-MM-DD`) the last successful load ran — materialization
   *  is date-driven on the server, so a new day means new due occurrences. */
  loadedAt: string | null;
  addTransaction: (draft: Draft) => Promise<void>;
  updateTransaction: (id: string, draft: Draft) => Promise<void>;
  deleteTransaction: (id: string) => Promise<void>;
  setMonthlyGoal: (goal: number) => Promise<void>;
  setSelectedMonth: (month: string) => void;
  setCategoryBudget: (categoryId: string, limit: number) => Promise<void>;
  removeCategoryBudget: (categoryId: string) => Promise<void>;
  loadFromServer: () => Promise<void>;
  resetData: () => Promise<void>;
};

async function apiFetch(url: string, options?: RequestInit) {
  const res = await fetch(url, {
    ...options,
    headers: { "Content-Type": "application/json", ...options?.headers },
  });
  if (res.status === 401) {
    window.location.href = "/login";
    throw new Error("Unauthorized");
  }
  return res;
}

/** Fetch the full receipt image (data URL) for one transaction, or null. */
export async function fetchReceipt(id: string): Promise<string | null> {
  const res = await apiFetch(`/api/transactions/${id}`);
  if (!res.ok) throw new SaveError(res.status);
  const data = await res.json().catch(() => null);
  return typeof data?.receipt === "string" ? data.receipt : null;
}

/**
 * Build a complete JSON backup, pulling receipt images from the server for
 * rows that have one (list responses only carry the `hasReceipt` flag).
 */
export async function buildBackupData(): Promise<AppData> {
  const s = useBudgetStore.getState();
  const transactions = await Promise.all(
    s.transactions.map(async (t) => {
      if (!t.hasReceipt || t.receipt) return t;
      try {
        return { ...t, receipt: await fetchReceipt(t.id) };
      } catch {
        return t;
      }
    }),
  );
  return {
    version: 1,
    transactions,
    monthlyGoal: s.monthlyGoal,
    categoryBudgets: s.categoryBudgets,
    exportedAt: new Date().toISOString(),
  };
}

// Dedupes concurrent `loadFromServer()` calls (React StrictMode double-mount,
// parallel route loaders) — one in-flight fetch shared by all callers.
let inflightLoad: Promise<void> | null = null;

export const useBudgetStore = create<BudgetState>()((set, get) => ({
  transactions: [],
      monthlyGoal: 0,
  selectedMonth: monthKey(),
  categoryBudgets: [
    { categoryId: "housing", limit: 2000 },
    { categoryId: "food", limit: 500 },
    { categoryId: "transport", limit: 300 },
    { categoryId: "utilities", limit: 200 },
    { categoryId: "health", limit: 150 },
    { categoryId: "entertainment", limit: 200 },
    { categoryId: "shopping", limit: 250 },
  ],
  loaded: false,
  loadedAt: null,

  loadFromServer: async () => {
    // Fresh for TODAY: skip. Navigating away and back (Dashboard remount) or
    // tapping through months must not refetch the world — but a new calendar
    // day must: the server materializes recurring occurrences up to "today",
    // so a tab left open across a month boundary would otherwise keep showing
    // last month's data forever. Sign-out does a full page load, so this
    // never leaks one user's data into another's session.
    const today = new Date().toISOString().slice(0, 10);
    if (get().loaded && get().loadedAt === today) return;
    if (inflightLoad) return inflightLoad;
    inflightLoad = (async () => {
      try {
        const [txRes, budgetRes, settingsRes] = await Promise.all([
          apiFetch("/api/transactions/"),
          apiFetch("/api/budgets/"),
          apiFetch("/api/settings/"),
        ]);

        // Parse everything first, then ONE set() — subscribers render once
        // instead of four times as data trickles in.
        const next: Partial<BudgetState> = {};

        if (txRes.ok) {
          const rows = await txRes.json();
          next.transactions = rows.map((t: any) => ({
            ...t,
            amount: Number(t.amount),
            hasReceipt: t.has_receipt === true,
          }));
        } else {
          console.error("Failed to load transactions:", txRes.status);
        }

        if (budgetRes.ok) {
          const rows = await budgetRes.json();
          const categoryBudgets = rows.map((b: any) => ({
            ...b,
            limit: Number(b.limit),
          }));
          if (categoryBudgets.length > 0) next.categoryBudgets = categoryBudgets;
        } else {
          console.error("Failed to load budgets:", budgetRes.status);
        }

        if (settingsRes.ok) {
          const { monthlyGoal } = await settingsRes.json();
          next.monthlyGoal = Number(monthlyGoal);
        } else {
          console.error("Failed to load settings:", settingsRes.status);
        }

        // Only mark loaded when every endpoint succeeded — a partial failure
        // leaves loaded=false so the next mount retries the whole load.
        const allOk = txRes.ok && budgetRes.ok && settingsRes.ok;
        next.loaded = allOk;
        next.loadedAt = allOk ? today : null;
        set(next);
      } catch (err) {
        console.error("Failed to load data from server:", err);
        // Leave loaded=false: the next mount retries instead of showing an
        // empty app forever after one transient network error.
      } finally {
        inflightLoad = null;
      }
    })();
    return inflightLoad;
  },

  addTransaction: async (draft) => {
    const id = crypto.randomUUID();
    const tempTx = { ...draft, id };
    set((s) => ({ transactions: [tempTx, ...s.transactions] }));
    const rollback = () =>
      set((s) => ({ transactions: s.transactions.filter((t) => t.id !== id) }));

    try {
      const res = await apiFetch("/api/transactions/", {
        method: "POST",
        body: JSON.stringify(draft),
      });
      if (res.ok) {
        const saved = await res.json();
        set((s) => ({
          transactions: s.transactions.map((t) => (t.id === id ? saved : t)),
        }));
        return;
      }
      const body = await res.json().catch(() => null);
      throw new SaveError(res.status, typeof body?.error === "string" ? body.error : undefined);
    } catch (err) {
      rollback();
      throw err;
    }
  },

  updateTransaction: async (id, draft) => {
    const prev = get().transactions;
    set((s) => ({
      transactions: s.transactions.map((t) => {
        if (t.id !== id) return t;
        const next = { ...t, ...draft };
        if (draft.receipt !== undefined) next.hasReceipt = draft.receipt != null;
        return next;
      }),
    }));

    try {
      const res = await apiFetch(`/api/transactions/${id}`, {
        method: "PUT",
        body: JSON.stringify(draft),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new SaveError(res.status, typeof body?.error === "string" ? body.error : undefined);
      }
    } catch (err) {
      set({ transactions: prev });
      throw err;
    }
  },

  deleteTransaction: async (id) => {
    const prev = get().transactions;
    set((s) => ({ transactions: s.transactions.filter((t) => t.id !== id) }));

    try {
      const res = await apiFetch(`/api/transactions/${id}`, { method: "DELETE" });
      if (!res.ok) set({ transactions: prev });
    } catch {
      set({ transactions: prev });
    }
  },

  setMonthlyGoal: async (monthlyGoal) => {
    const prev = get().monthlyGoal;
    set({ monthlyGoal });

    try {
      const res = await apiFetch("/api/settings/", {
        method: "PUT",
        body: JSON.stringify({ monthlyGoal }),
      });
      if (!res.ok) set({ monthlyGoal: prev });
    } catch {
      set({ monthlyGoal: prev });
    }
  },

  setSelectedMonth: (selectedMonth) => set({ selectedMonth }),

  setCategoryBudget: async (categoryId, limit) => {
    const prev = get().categoryBudgets;
    set((s) => {
      const existing = s.categoryBudgets.find((b) => b.categoryId === categoryId);
      if (existing) {
        return {
          categoryBudgets: s.categoryBudgets.map((b) =>
            b.categoryId === categoryId ? { ...b, limit } : b,
          ),
        };
      }
      return { categoryBudgets: [...s.categoryBudgets, { categoryId, limit }] };
    });

    try {
      const res = await apiFetch("/api/budgets/", {
        method: "PUT",
        body: JSON.stringify({ categoryId, limit }),
      });
      if (!res.ok) set({ categoryBudgets: prev });
    } catch {
      set({ categoryBudgets: prev });
    }
  },

  removeCategoryBudget: async (categoryId) => {
    const prev = get().categoryBudgets;
    set((s) => ({
      categoryBudgets: s.categoryBudgets.filter((b) => b.categoryId !== categoryId),
    }));

    try {
      const res = await apiFetch("/api/budgets/", {
        method: "DELETE",
        body: JSON.stringify({ categoryId }),
      });
      if (!res.ok) set({ categoryBudgets: prev });
    } catch {
      set({ categoryBudgets: prev });
    }
  },

  resetData: async () => {
    set({
      transactions: [],
  monthlyGoal: 0,
      selectedMonth: monthKey(),
      categoryBudgets: [
        { categoryId: "housing", limit: 2000 },
        { categoryId: "food", limit: 500 },
        { categoryId: "transport", limit: 300 },
        { categoryId: "utilities", limit: 200 },
        { categoryId: "health", limit: 150 },
        { categoryId: "entertainment", limit: 200 },
        { categoryId: "shopping", limit: 250 },
      ],
    });

    try {
      // Clear everything server-side: transactions, per-category budgets, and
      // the monthly goal — otherwise a reload resurrects them.
      const results = await Promise.all([
        apiFetch("/api/transactions/", { method: "DELETE" }),
        apiFetch("/api/budgets/", { method: "DELETE" }),
        apiFetch("/api/settings/", {
          method: "PUT",
          body: JSON.stringify({ monthlyGoal: 0 }),
        }),
      ]);
      const failed = results.filter((r) => !r.ok);
      if (failed.length > 0) {
        console.error(
          "Clear all data: some server data could not be deleted:",
          failed.map((r) => r.status),
        );
      }
    } catch (err) {
      console.error("Failed to clear data from server:", err);
    }
  },
}));

export function summarizeMonth(
  transactions: Transaction[],
  month: string,
  categoryBudgets: CategoryBudget[] = [],
): MonthSummary {
  const monthStart = `${month}-01`;
  let income = 0;
  let expenses = 0;
  let carried = 0;
  let count = 0;
  const bucket = new Map<string, number>();

  // Single pass: bucket this month's rows AND net out everything dated
  // earlier (ISO YYYY-MM-DD strings sort lexicographically, so a plain
  // string compare against "YYYY-MM-01" is safe). Future-dated rows are
  // ignored by both branches.
  for (const t of transactions) {
    if (t.date.startsWith(month)) {
      count++;
      if (t.type === "income") income += t.amount;
      else {
        expenses += t.amount;
        bucket.set(t.category, (bucket.get(t.category) ?? 0) + t.amount);
      }
    } else if (t.date < monthStart) {
      carried += t.type === "income" ? t.amount : -t.amount;
    }
  }

  const byCategory: CategoryTotal[] = [...bucket.entries()]
    .map(([id, amount]) => {
      const cat = categoryById(id);
      const budget = categoryBudgets.find((b) => b.categoryId === id);
      return {
        id,
        label: cat.label,
        amount,
        percent: expenses > 0 ? (amount / expenses) * 100 : 0,
        color: cat.color,
        limit: budget?.limit,
        overBudget: budget ? amount > budget.limit : false,
      };
    })
    .sort((a, b) => b.amount - a.amount);

  return {
    month,
    income,
    expenses,
    remaining: income - expenses,
    carried,
    available: carried + (income - expenses),
    count,
    byCategory,
  };
}

export function monthTransactions(
  transactions: Transaction[],
  month: string,
  filter: "all" | TxType = "all",
): Transaction[] {
  return transactions
    .filter((t) => t.date.startsWith(month))
    .filter((t) => (filter === "all" ? true : t.type === filter))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.id < b.id ? 1 : -1));
}

export function previewRemaining(
  summary: MonthSummary,
  draft: { type: TxType; amount: number },
  original?: Transaction | null,
): number {
  let remaining = summary.remaining;
  if (original && original.date.startsWith(summary.month)) {
    remaining += original.type === "income" ? -original.amount : original.amount;
  }
  if (draft.amount > 0) {
    remaining += draft.type === "income" ? draft.amount : -draft.amount;
  }
  return remaining;
}

export function summarizeYear(
  transactions: Transaction[],
  year: string,
  categoryBudgets: CategoryBudget[] = [],
): YearlySummary {
  const months = Array.from({ length: 12 }, (_, i) => {
    const m = `${year}-${String(i + 1).padStart(2, "0")}`;
    const summary = summarizeMonth(transactions, m, categoryBudgets);
    return {
      month: m,
      label: monthShortLabel(i),
      income: summary.income,
      expenses: summary.expenses,
      savings: summary.remaining,
    };
  });

  const totalIncome = months.reduce((s, m) => s + m.income, 0);
  const totalExpenses = months.reduce((s, m) => s + m.expenses, 0);

  const catBucket = new Map<string, number>();
  for (const tx of transactions.filter((t) => t.date.startsWith(year) && t.type === "expense")) {
    catBucket.set(tx.category, (catBucket.get(tx.category) ?? 0) + tx.amount);
  }
  const topCategories: CategoryTotal[] = [...catBucket.entries()]
    .map(([id, amount]) => {
      const cat = categoryById(id);
      return {
        id,
        label: cat.label,
        amount,
        percent: totalExpenses > 0 ? (amount / totalExpenses) * 100 : 0,
        color: cat.color,
      };
    })
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 6);

  return {
    year,
    totalIncome,
    totalExpenses,
    netSavings: totalIncome - totalExpenses,
    monthlyBreakdown: months,
    topCategories,
  };
}

/**
 * One CSV cell: neutralize spreadsheet formula injection (`=`, `+`, `-`, `@`
 * at the start) and quote-wrap anything containing quotes/commas/newlines.
 */
export function csvCell(value: string | number): string {
  let s = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\n\r]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function exportToCsv(transactions: Transaction[], month?: string): string {
  const txs = month
    ? transactions.filter((t) => t.date.startsWith(month))
    : transactions;

  const header = "Date,Type,Category,Amount,Note,Recurring";
  const rows = [...txs]
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .map((t) => {
      const cat = categoryById(t.category);
      return [t.date, t.type, cat.label, t.amount, t.note, t.recurring || ""]
        .map(csvCell)
        .join(",");
    });

  return [header, ...rows].join("\n");
}

export function downloadFile(content: string, filename: string, type: string) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
