/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  Expense,
  FinanceAccount,
  FinanceRule,
  FinanceRuleCondition,
  Product,
  Purchase,
  Sale,
} from '../types';
import { getLocalDateKey, getLocalYearMonthKey } from './dateUtils';

export interface ExpenseCategoryMeta {
  name: string;
  color: string;
  shortLabel: string;
}

export const EXPENSE_CATEGORIES: ExpenseCategoryMeta[] = [
  { name: 'Listrik & Utilitas', color: '#0284c7', shortLabel: 'Listrik & Air' },
  { name: 'Sewa Tempat', color: '#7c3aed', shortLabel: 'Sewa Toko' },
  { name: 'Gaji Karyawan', color: '#d97706', shortLabel: 'Gaji & Upah' },
  { name: 'Transportasi & BBM', color: '#0d9488', shortLabel: 'Transportasi' },
  { name: 'Perlengkapan Toko', color: '#db2777', shortLabel: 'Perlengkapan' },
  { name: 'Lain-lain', color: '#64748b', shortLabel: 'Lainnya' },
];

export function getExpenseCategoryColor(category: string): string {
  const found = EXPENSE_CATEGORIES.find(
    (c) => c.name.toLowerCase() === category.toLowerCase()
  );
  if (found) return found.color;
  // Deterministic fallback palette for custom categories imported via CSV/rules
  const palette = ['#2563eb', '#9333ea', '#ea580c', '#059669', '#e11d48', '#4f46e5'];
  let hash = 0;
  for (let i = 0; i < category.length; i++) {
    hash = (hash * 31 + category.charCodeAt(i)) >>> 0;
  }
  return palette[hash % palette.length];
}

// ============================================================================
// 1. CASHFLOW SANKEY ENGINE (Ported from maybe-finance IncomeStatement + Sankey)
// ============================================================================

export interface SankeyNodeDatum {
  id: string;
  name: string;
  value: number;
  column: 0 | 1 | 2;
  color: string;
  kind: 'income' | 'hub' | 'cogs' | 'expense' | 'surplus' | 'deficit';
  subtitle?: string;
}

export interface SankeyLinkDatum {
  id: string;
  source: string;
  target: string;
  value: number;
  color: string;
}

export interface CashflowSankeyData {
  nodes: SankeyNodeDatum[];
  links: SankeyLinkDatum[];
  totalIncome: number;
  totalCOGS: number;
  totalExpenses: number;
  netCashflow: number;
  isSurplus: boolean;
  hasData: boolean;
}

export type CashflowPeriod = 'today' | '7days' | 'month' | 'all';

export function buildCashflowSankeyData(params: {
  sales: Sale[];
  expenses: Expense[];
  period: CashflowPeriod;
  timezone?: string;
}): CashflowSankeyData {
  const { sales, expenses, period, timezone } = params;
  const now = new Date();
  const todayStr = getLocalDateKey(now, timezone);
  const todayYm = getLocalYearMonthKey(now, timezone);

  const inPeriod = (dateLike: string) => {
    const key = getLocalDateKey(dateLike, timezone);
    if (period === 'today') return key === todayStr;
    if (period === '7days') {
      const diffDays = (now.getTime() - new Date(dateLike).getTime()) / (1000 * 3600 * 24);
      return diffDays <= 7;
    }
    if (period === 'month') return key.slice(0, 7) === todayYm;
    return true;
  };

  let cashRev = 0;
  let qrisRev = 0;
  let transferRev = 0;
  let otherRev = 0;
  let totalCOGS = 0;

  sales.forEach((s) => {
    if (s.status !== 'COMPLETED') return;
    if (!inPeriod(s.timestamp)) return;

    const method = (s.paymentMethod || 'CASH').toUpperCase();
    if (method === 'QRIS') qrisRev += s.totalAmount;
    else if (method === 'TRANSFER') transferRev += s.totalAmount;
    else if (method === 'CASH') cashRev += s.totalAmount;
    else otherRev += s.totalAmount;

    s.items.forEach((it) => {
      totalCOGS += it.costSnapshot * it.quantity;
    });
  });

  const expByCat = new Map<string, number>();
  let totalExpenses = 0;
  expenses.forEach((e) => {
    if (!inPeriod(e.date || e.createdAt)) return;
    const cat = e.category || 'Lain-lain';
    expByCat.set(cat, (expByCat.get(cat) || 0) + e.amount);
    totalExpenses += e.amount;
  });

  const totalIncome = cashRev + qrisRev + transferRev + otherRev;
  const totalOutflow = totalCOGS + totalExpenses;
  const netCashflow = totalIncome - totalOutflow;
  const isSurplus = netCashflow >= 0;
  const hasData = totalIncome > 0 || totalOutflow > 0;

  if (!hasData) {
    return {
      nodes: [],
      links: [],
      totalIncome: 0,
      totalCOGS: 0,
      totalExpenses: 0,
      netCashflow: 0,
      isSurplus: true,
      hasData: false,
    };
  }

  const nodes: SankeyNodeDatum[] = [];
  const links: SankeyLinkDatum[] = [];

  // Column 0: Income breakdown (or Deficit bridge if outflow > income)
  const incomeSources: Array<{ id: string; name: string; value: number; color: string }> = [
    { id: 'src-cash', name: 'Kasir Tunai', value: cashRev, color: '#059669' },
    { id: 'src-qris', name: 'Pembayaran QRIS', value: qrisRev, color: '#0284c7' },
    { id: 'src-transfer', name: 'Transfer Bank', value: transferRev, color: '#7c3aed' },
    { id: 'src-other', name: 'Metode Lain', value: otherRev, color: '#0d9488' },
  ].filter((src) => src.value > 0);

  if (incomeSources.length === 0 && totalOutflow > 0) {
    incomeSources.push({
      id: 'src-deficit',
      name: 'Penarikan Kas / Defisit',
      value: totalOutflow,
      color: '#e11d48',
    });
  } else if (!isSurplus && totalIncome > 0) {
    incomeSources.push({
      id: 'src-deficit-gap',
      name: 'Penutup Defisit Kas',
      value: Math.abs(netCashflow),
      color: '#e11d48',
    });
  }

  const hubTotal = Math.max(totalIncome, totalOutflow);

  incomeSources.forEach((src) => {
    nodes.push({
      id: src.id,
      name: src.name,
      value: src.value,
      column: 0,
      color: src.color,
      kind: src.id.includes('deficit') ? 'deficit' : 'income',
    });
    links.push({
      id: `lnk-${src.id}-hub`,
      source: src.id,
      target: 'hub-omzet',
      value: src.value,
      color: src.color,
    });
  });

  // Column 1: Central Hub
  nodes.push({
    id: 'hub-omzet',
    name: isSurplus ? 'Arus Kas Masuk' : 'Total Dana Beredar',
    value: hubTotal,
    column: 1,
    color: '#0f172a',
    kind: 'hub',
  });

  // Column 2: Destinations (COGS, Category Expenses, Surplus Laba Bersih)
  if (totalCOGS > 0) {
    nodes.push({
      id: 'dst-cogs',
      name: 'HPP Modal Barang',
      value: totalCOGS,
      column: 2,
      color: '#f59e0b',
      kind: 'cogs',
    });
    links.push({
      id: 'lnk-hub-cogs',
      source: 'hub-omzet',
      target: 'dst-cogs',
      value: totalCOGS,
      color: '#f59e0b',
    });
  }

  const sortedCategories = Array.from(expByCat.entries()).sort((a, b) => b[1] - a[1]);
  sortedCategories.forEach(([cat, amount], idx) => {
    if (amount <= 0) return;
    const id = `dst-exp-${idx}`;
    const color = getExpenseCategoryColor(cat);
    nodes.push({
      id,
      name: cat,
      value: amount,
      column: 2,
      color,
      kind: 'expense',
    });
    links.push({
      id: `lnk-hub-${id}`,
      source: 'hub-omzet',
      target: id,
      value: amount,
      color,
    });
  });

  if (isSurplus && netCashflow > 0) {
    nodes.push({
      id: 'dst-surplus',
      name: 'Surplus / Laba Bersih',
      value: netCashflow,
      column: 2,
      color: '#10b981',
      kind: 'surplus',
    });
    links.push({
      id: 'lnk-hub-surplus',
      source: 'hub-omzet',
      target: 'dst-surplus',
      value: netCashflow,
      color: '#10b981',
    });
  }

  return {
    nodes,
    links,
    totalIncome,
    totalCOGS,
    totalExpenses,
    netCashflow,
    isSurplus,
    hasData,
  };
}

// ============================================================================
// 2. STORE BALANCE SHEET (Ported from maybe-finance _balance_sheet.html.erb)
// ============================================================================

export interface BalanceSheetItem {
  id: string;
  name: string;
  subtitle?: string;
  balance: number;
  weightPct: number;
  isManual: boolean;
  accountId?: string;
}

export interface BalanceSheetGroup {
  id: string;
  name: string;
  classification: 'asset' | 'liability';
  total: number;
  weightPct: number;
  color: string;
  items: BalanceSheetItem[];
}

export interface StoreBalanceSheetData {
  netWorth: number;
  totalAssets: number;
  totalLiabilities: number;
  assetGroups: BalanceSheetGroup[];
  liabilityGroups: BalanceSheetGroup[];
}

export function buildStoreBalanceSheet(params: {
  products: Product[];
  sales: Sale[];
  purchases: Purchase[];
  expenses: Expense[];
  accounts: FinanceAccount[];
}): StoreBalanceSheetData {
  const { products, sales, purchases, expenses, accounts } = params;

  const activeProducts = products.filter((p) => p.status === 'active');
  const inventoryValue = activeProducts.reduce(
    (sum, p) => sum + Math.max(0, p.currentStock) * Math.max(0, p.costPrice),
    0
  );

  // Live store cash estimation from POS cash/transfer/QRIS minus expenses
  let liveCashSales = 0;
  let liveNonCashSales = 0;
  sales.forEach((s) => {
    if (s.status !== 'COMPLETED') return;
    if ((s.paymentMethod || 'CASH').toUpperCase() === 'CASH') {
      liveCashSales += s.totalAmount;
    } else {
      liveNonCashSales += s.totalAmount;
    }
  });
  const totalExpensesOut = expenses.reduce((sum, e) => sum + e.amount, 0);
  const draftPurchaseLiabilities = purchases
    .filter((p) => p.status === 'DRAFT')
    .reduce((sum, p) => sum + p.totalAmount, 0);

  const manualAssets = accounts.filter((a) => a.classification === 'asset');
  const manualLiabilities = accounts.filter((a) => a.classification === 'liability');

  const manualCashItems: BalanceSheetItem[] = manualAssets
    .filter((a) => a.group === 'cash' || a.group === 'bank' || a.group === 'qris')
    .map((a) => ({
      id: a.id,
      name: a.name,
      subtitle: a.institution || (a.group === 'qris' ? 'Dompet QRIS' : a.group === 'bank' ? 'Rekening Bank' : 'Kas Tunai'),
      balance: a.balance,
      weightPct: 0,
      isManual: true,
      accountId: a.id,
    }));

  const manualReceivableItems: BalanceSheetItem[] = manualAssets
    .filter((a) => a.group === 'receivable' || a.group === 'other')
    .map((a) => ({
      id: a.id,
      name: a.name,
      subtitle: a.institution || 'Piutang / Aset Tetap',
      balance: a.balance,
      weightPct: 0,
      isManual: true,
      accountId: a.id,
    }));

  const estimatedRegisterCash = Math.max(0, liveCashSales - totalExpensesOut);
  const cashItems: BalanceSheetItem[] = [
    {
      id: 'auto-pos-cash',
      name: 'Laci Kasir POS (Estimasi Tunai)',
      subtitle: 'Penjualan Tunai dikurangi Biaya Operasional',
      balance: estimatedRegisterCash,
      weightPct: 0,
      isManual: false,
    },
    ...(liveNonCashSales > 0
      ? [
          {
            id: 'auto-pos-digital',
            name: 'Penerimaan QRIS & Transfer POS',
            subtitle: 'Akumulasi transaksi non-tunai selesai',
            balance: liveNonCashSales,
            weightPct: 0,
            isManual: false,
          },
        ]
      : []),
    ...manualCashItems,
  ];

  const stockTopItems: BalanceSheetItem[] = activeProducts
    .map((p) => ({
      id: `stk-${p.id}`,
      name: p.name,
      subtitle: `${p.currentStock} ${p.unit} × Rp ${p.costPrice.toLocaleString('id-ID')}`,
      balance: Math.max(0, p.currentStock) * Math.max(0, p.costPrice),
      weightPct: 0,
      isManual: false,
    }))
    .filter((i) => i.balance > 0)
    .sort((a, b) => b.balance - a.balance)
    .slice(0, 8);

  const cashGroupTotal = cashItems.reduce((s, i) => s + i.balance, 0);
  const receivableGroupTotal = manualReceivableItems.reduce((s, i) => s + i.balance, 0);
  const totalAssets = inventoryValue + cashGroupTotal + receivableGroupTotal;

  const rawAssetGroups: BalanceSheetGroup[] = [
    {
      id: 'grp-inventory',
      name: 'Persediaan Stok Gudang',
      classification: 'asset' as const,
      total: inventoryValue,
      weightPct: 0,
      color: '#059669',
      items: stockTopItems,
    },
    {
      id: 'grp-cash',
      name: 'Kas, Bank & QRIS',
      classification: 'asset' as const,
      total: cashGroupTotal,
      weightPct: 0,
      color: '#0284c7',
      items: cashItems,
    },
    ...(manualReceivableItems.length > 0
      ? [
          {
            id: 'grp-receivable',
            name: 'Piutang & Aset Lain',
            classification: 'asset' as const,
            total: receivableGroupTotal,
            weightPct: 0,
            color: '#7c3aed',
            items: manualReceivableItems,
          },
        ]
      : []),
  ].filter((g) => g.total > 0 || g.items.length > 0);

  const assetGroups = rawAssetGroups.map((g) => ({
    ...g,
    weightPct: totalAssets > 0 ? (g.total / totalAssets) * 100 : 0,
    items: g.items.map((item) => ({
      ...item,
      weightPct: totalAssets > 0 ? (item.balance / totalAssets) * 100 : 0,
    })),
  }));

  const draftPurchaseItems: BalanceSheetItem[] = purchases
    .filter((p) => p.status === 'DRAFT')
    .map((p) => ({
      id: `po-${p.id}`,
      name: `Faktur Draft ${p.invoiceNumber}`,
      subtitle: p.supplierNameSnapshot,
      balance: p.totalAmount,
      weightPct: 0,
      isManual: false,
    }));

  const manualLiabilityItems: BalanceSheetItem[] = manualLiabilities.map((a) => ({
    id: a.id,
    name: a.name,
    subtitle: a.institution || 'Kewajiban / Hutang Usaha',
    balance: a.balance,
    weightPct: 0,
    isManual: true,
    accountId: a.id,
  }));

  const totalLiabilities = draftPurchaseLiabilities + manualLiabilityItems.reduce((s, i) => s + i.balance, 0);

  const rawLiabilityGroups: BalanceSheetGroup[] = [
    {
      id: 'grp-supplier-debt',
      name: 'Faktur Pembelian Draft',
      classification: 'liability' as const,
      total: draftPurchaseLiabilities,
      weightPct: 0,
      color: '#f59e0b',
      items: draftPurchaseItems,
    },
    {
      id: 'grp-manual-debt',
      name: 'Pinjaman & Kewajiban Lain',
      classification: 'liability' as const,
      total: manualLiabilityItems.reduce((s, i) => s + i.balance, 0),
      weightPct: 0,
      color: '#e11d48',
      items: manualLiabilityItems,
    },
  ].filter((g) => g.total > 0 || g.items.length > 0);

  const liabilityGroups = rawLiabilityGroups.map((g) => ({
    ...g,
    weightPct: totalLiabilities > 0 ? (g.total / totalLiabilities) * 100 : 0,
    items: g.items.map((item) => ({
      ...item,
      weightPct: totalLiabilities > 0 ? (item.balance / totalLiabilities) * 100 : 0,
    })),
  }));

  return {
    netWorth: totalAssets - totalLiabilities,
    totalAssets,
    totalLiabilities,
    assetGroups,
    liabilityGroups,
  };
}

// ============================================================================
// 3. AUTOMATED RULES ENGINE (Ported from maybe-finance Rule & ActionExecutor)
// ============================================================================

export function matchRuleCondition(expense: Pick<Expense, 'description' | 'category' | 'amount' | 'paymentMethod'>, cond: FinanceRuleCondition): boolean {
  const targetStr = cond.value.trim().toLowerCase();
  if (!targetStr) return false;

  if (cond.field === 'amount') {
    const val = Number(cond.value.replace(/[^0-9.-]/g, ''));
    if (Number.isNaN(val)) return false;
    if (cond.operator === 'gt') return expense.amount > val;
    if (cond.operator === 'lt') return expense.amount < val;
    return expense.amount === val;
  }

  const rawField =
    cond.field === 'category'
      ? expense.category
      : cond.field === 'paymentMethod'
      ? expense.paymentMethod || ''
      : expense.description;
  const fieldLower = (rawField || '').toLowerCase();

  if (cond.operator === 'equals') {
    return fieldLower === targetStr;
  }
  return fieldLower.includes(targetStr);
}

export function doesRuleMatchExpense(
  expense: Pick<Expense, 'description' | 'category' | 'amount' | 'paymentMethod'>,
  rule: FinanceRule
): boolean {
  if (!rule.enabled || rule.conditions.length === 0) return false;
  if (rule.matchMode === 'all') {
    return rule.conditions.every((c) => matchRuleCondition(expense, c));
  }
  return rule.conditions.some((c) => matchRuleCondition(expense, c));
}

export interface RuleExecutionResult<T extends Omit<Expense, 'id' | 'createdAt'>> {
  expense: T;
  matchedRuleIds: string[];
  restockHints: string[];
}

export function applyFinanceRulesToExpense<T extends Omit<Expense, 'id' | 'createdAt'>>(
  inputExpense: T,
  rules: FinanceRule[]
): RuleExecutionResult<T> {
  let current: T = { ...inputExpense, tags: inputExpense.tags ? [...inputExpense.tags] : [] };
  const matchedRuleIds: string[] = [];
  const restockHints: string[] = [];

  rules.forEach((rule) => {
    if (!doesRuleMatchExpense(current, rule)) return;
    matchedRuleIds.push(rule.id);

    rule.actions.forEach((action) => {
      const val = action.value.trim();
      if (!val) return;
      if (action.type === 'set_category') {
        current = { ...current, category: val };
      } else if (action.type === 'add_tag') {
        const existingTags = current.tags || [];
        if (!existingTags.includes(val)) {
          current = { ...current, tags: [...existingTags, val] };
        }
      } else if (action.type === 'append_note') {
        if (!current.description.toLowerCase().includes(val.toLowerCase())) {
          current = { ...current, description: `${current.description} · ${val}` };
        }
      } else if (action.type === 'create_restock_task') {
        restockHints.push(val);
      }
    });
  });

  return {
    expense: current,
    matchedRuleIds,
    restockHints,
  };
}

// ============================================================================
// 4. CSV STATEMENT PARSER (Ported from maybe-finance Import workflow)
// ============================================================================

export interface ParsedCsvTable {
  headers: string[];
  rows: string[][];
  delimiter: ',' | ';';
}

function splitCsvLine(line: string, delimiter: ',' | ';'): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  return result;
}

export function parseCsvTransactions(text: string): ParsedCsvTable {
  const lines = text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length === 0) {
    return { headers: [], rows: [], delimiter: ',' };
  }

  const first = lines[0];
  const semicolonCount = (first.match(/;/g) || []).length;
  const commaCount = (first.match(/,/g) || []).length;
  const delimiter: ',' | ';' = semicolonCount > commaCount ? ';' : ',';

  const headers = splitCsvLine(first, delimiter);
  const rows = lines.slice(1).map((line) => splitCsvLine(line, delimiter));
  return { headers, rows, delimiter };
}

export function parseFlexibleAmount(raw: string): number {
  if (!raw) return 0;
  // Handle IDR formatting like "Rp 150.000", "150,000.00", "-75000"
  const cleaned = raw.replace(/rp/gi, '').replace(/\s+/g, '').trim();
  const hasComma = cleaned.includes(',');
  const hasDot = cleaned.includes('.');
  let normalized = cleaned;
  if (hasDot && !hasComma) {
    // If trailing .00 keep decimal, else Indonesian thousand dots
    if (/\.\d{3}$/.test(cleaned)) {
      normalized = cleaned.replace(/\./g, '');
    }
  } else if (hasComma && !hasDot) {
    if (/,\d{3}$/.test(cleaned)) {
      normalized = cleaned.replace(/,/g, '');
    } else {
      normalized = cleaned.replace(/,/g, '.');
    }
  } else if (hasComma && hasDot) {
    const lastDot = cleaned.lastIndexOf('.');
    const lastComma = cleaned.lastIndexOf(',');
    if (lastComma > lastDot) {
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  }
  const num = Math.abs(Number(normalized.replace(/[^0-9.-]/g, '')));
  return Number.isFinite(num) ? Math.round(num) : 0;
}

export function parseFlexibleDate(raw: string, fallbackDate: string): string {
  const s = (raw || '').trim();
  if (!s) return fallbackDate;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const dd = dmy[1].padStart(2, '0');
    const mm = dmy[2].padStart(2, '0');
    return `${dmy[3]}-${mm}-${dd}`;
  }
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return fallbackDate;
}
