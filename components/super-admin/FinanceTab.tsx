// components/super-admin/FinanceTab.tsx
'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  TrendingUp,
  AlertTriangle,
  Clock,
  Tag,
  Download,
  Check,
  ArrowUpRight,
  Building2,
  User as UserIcon,
  LayoutGrid,
  History,
  RefreshCw,
} from 'lucide-react';
import {
  DTLClub,
  DTLUser,
  DTLBillingInfo,
  DTLPaymentRecord,
  DTLPricingCatalog,
  DTLBillingAuditEntry,
  DTLBillingAuditAction,
  BillingCurrency,
  PaymentStatus,
  SubscriptionLevel,
} from '@/lib/server/data';
import { useUser } from '@/components/UserContext';
import { db } from '@/firebase/config';
import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  GLOBAL_SPACING,
  UI_CLASSES,
  FeedbackMessage,
  tx,
  createDefaultBillingInfo,
  createDefaultPricingCatalog,
  fetchPricingCatalog,
  logBillingAudit,
  getBillingAuditActionBadge,
  parseAnyDateMs,
  calculateCustomerTenure,
  calculateBillingSummary,
  formatCurrency,
  getPaymentStatusBadge,
  getDaysUntilDate,
  advanceBillingDate,
  getFilterBtnStyle,
} from './superAdminConfig';
import PricingCatalogPanel from './PricingCatalogPanel';

interface FinanceTabProps {
  lang: string;
  clubs: DTLClub[];
  standaloneUsers: DTLUser[];
  canEditBilling: boolean;
  onOpenClubBilling: (clubId: string) => void;
  onOpenUserBilling: (user: DTLUser) => void;
  onFeedback: (msg: FeedbackMessage | null) => void;
  onRefreshData: () => Promise<void>;
}

type FinanceSubTab = 'overview' | 'pricing' | 'audit';
type SegmentFilter = 'all' | 'clubs' | 'individuals';
type BillingFilter = 'all' | 'overdue' | 'pending' | 'paid' | 'free' | 'discounted';
type AuditFilter = 'all' | 'payments' | 'billing' | 'modules' | 'pricing';

interface FinanceRow {
  id: string;
  entityType: 'club' | 'user';
  name: string;
  subtitle: string;
  photoUrl?: string;
  isActive: boolean;
  subscriptionLevel: SubscriptionLevel;
  billing: DTLBillingInfo;
  effectiveStatus: PaymentStatus;
  summary: ReturnType<typeof calculateBillingSummary>;
  tenure: ReturnType<typeof calculateCustomerTenure>;
  monthlyDiscountValue: number;
  hasDiscount: boolean;
  createdAt?: any;
  rawClub?: DTLClub;
  rawUser?: DTLUser;
}

interface ActionAlert {
  id: string;
  row: FinanceRow;
  severity: 'high' | 'medium';
  badge: string;
  detail: string;
}

const CURRENCIES: BillingCurrency[] = ['DKK', 'EUR', 'USD'];

const formatCurrencyTotals = (
  totals: Record<BillingCurrency, number>,
  lang: string
): { primary: string; extras: string[] } => {
  const nonZero = CURRENCIES.filter((c) => Math.round(totals[c]) > 0);
  if (nonZero.length === 0) {
    return { primary: formatCurrency(0, 'DKK', lang), extras: [] };
  }
  const [first, ...rest] = nonZero;
  return {
    primary: formatCurrency(totals[first], first, lang),
    extras: rest.map((c) => formatCurrency(totals[c], c, lang)),
  };
};

const escapeCsv = (val: string | number | undefined | null): string => {
  const str = String(val ?? '');
  if (str.includes(';') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

const formatAuditTimestamp = (value: any, lang: string): string => {
  const ms = parseAnyDateMs(value);
  if (!ms) return '—';
  const date = new Date(ms);
  const locale = lang === 'en' ? 'en-GB' : 'da-DK';
  return `${date.toLocaleDateString(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })} · ${date.toLocaleTimeString(locale, {
    hour: '2-digit',
    minute: '2-digit',
  })}`;
};

export default function FinanceTab({
  lang,
  clubs,
  standaloneUsers,
  canEditBilling,
  onOpenClubBilling,
  onOpenUserBilling,
  onFeedback,
  onRefreshData,
}: FinanceTabProps) {
  const { user: currentUser } = useUser();

  const [activeSubTab, setActiveSubTab] = useState<FinanceSubTab>('overview');
  const [segmentFilter, setSegmentFilter] = useState<SegmentFilter>('all');
  const [billingFilter, setBillingFilter] = useState<BillingFilter>('all');
  const [markingPaidId, setMarkingPaidId] = useState<string | null>(null);

  // Central prisliste
  const [pricingCatalog, setPricingCatalog] = useState<DTLPricingCatalog>(() =>
    createDefaultPricingCatalog()
  );

  // Økonomi-auditlog
  const [auditLogs, setAuditLogs] = useState<DTLBillingAuditEntry[]>([]);
  const [isLoadingAudit, setIsLoadingAudit] = useState(false);
  const [auditLoaded, setAuditLoaded] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [auditFilter, setAuditFilter] = useState<AuditFilter>('all');

  useEffect(() => {
    let isMounted = true;
    fetchPricingCatalog().then((loaded) => {
      if (isMounted) setPricingCatalog(loaded);
    });
    return () => {
      isMounted = false;
    };
  }, []);

  const fetchAuditLogs = useCallback(async () => {
    setIsLoadingAudit(true);
    setAuditError(null);
    try {
      const q = query(
        collection(db, 'billingAuditLogs'),
        orderBy('createdAt', 'desc'),
        limit(100)
      );
      const snap = await getDocs(q);
      const entries: DTLBillingAuditEntry[] = [];
      snap.forEach((d) => {
        entries.push({
          id: d.id,
          ...(d.data() as Omit<DTLBillingAuditEntry, 'id'>),
        });
      });
      setAuditLogs(entries);
      setAuditLoaded(true);
    } catch (error) {
      console.warn('Kunne ikke hente billingAuditLogs:', error);
      setAuditError(
        tx(
          lang,
          'Kunne ikke hente auditloggen. Tjek Firestore-rettigheder for "billingAuditLogs".',
          'Could not load audit log. Check Firestore rules for "billingAuditLogs".'
        )
      );
    } finally {
      setIsLoadingAudit(false);
    }
  }, [lang]);

  useEffect(() => {
    if (activeSubTab === 'audit' && !auditLoaded && !isLoadingAudit) {
      fetchAuditLogs();
    }
  }, [activeSubTab, auditLoaded, isLoadingAudit, fetchAuditLogs]);

  // Saml klubber og individuelle brugere i én samlet finansiel liste
  const allRows = useMemo<FinanceRow[]>(() => {
    const clubRows: FinanceRow[] = clubs.map((club) => {
      const defaults = createDefaultBillingInfo(club.createdAt);
      const billing: DTLBillingInfo = club.billing
        ? {
            ...defaults,
            ...club.billing,
            paymentTermsDays:
              typeof club.billing.paymentTermsDays === 'number' &&
              !Number.isNaN(club.billing.paymentTermsDays)
                ? club.billing.paymentTermsDays
                : defaults.paymentTermsDays,
            payments: Array.isArray(club.billing.payments) ? club.billing.payments : [],
          }
        : defaults;

      const summary = calculateBillingSummary(
        billing,
        club.moduleAccess,
        club.subscriptionLevel
      );
      const effectiveStatus: PaymentStatus =
        billing.arrangement === 'free_dtl_test' ? 'free' : billing.paymentStatus;
      const monthlyDiscountValue = summary.isFree
        ? 0
        : billing.billingInterval === 'yearly'
        ? Math.round(summary.discountAmount / 12)
        : summary.discountAmount;

      return {
        id: club.id,
        entityType: 'club',
        name: club.name || tx(lang, 'Unavngivet klub', 'Unnamed club'),
        subtitle: club.country || 'DK',
        photoUrl: club.logoUrl,
        isActive: club.isActive !== false,
        subscriptionLevel: club.subscriptionLevel,
        billing,
        effectiveStatus,
        summary,
        tenure: calculateCustomerTenure(billing.customerSince, club.createdAt, lang),
        monthlyDiscountValue,
        hasDiscount: !summary.isFree && summary.discountAmount > 0,
        createdAt: club.createdAt,
        rawClub: club,
      };
    });

    const userRows: FinanceRow[] = standaloneUsers.map((u) => {
      const defaults = createDefaultBillingInfo(u.createdAt);
      const billing: DTLBillingInfo = u.billing
        ? {
            ...defaults,
            ...u.billing,
            paymentTermsDays:
              typeof u.billing.paymentTermsDays === 'number' &&
              !Number.isNaN(u.billing.paymentTermsDays)
                ? u.billing.paymentTermsDays
                : defaults.paymentTermsDays,
            payments: Array.isArray(u.billing.payments) ? u.billing.payments : [],
          }
        : defaults;

      const summary = calculateBillingSummary(
        billing,
        u.moduleAccess,
        u.subscriptionLevel
      );
      const effectiveStatus: PaymentStatus =
        billing.arrangement === 'free_dtl_test' ? 'free' : billing.paymentStatus;
      const monthlyDiscountValue = summary.isFree
        ? 0
        : billing.billingInterval === 'yearly'
        ? Math.round(summary.discountAmount / 12)
        : summary.discountAmount;

      return {
        id: u.id,
        entityType: 'user',
        name: u.name || u.email || tx(lang, 'Ukendt bruger', 'Unknown user'),
        subtitle: u.email || '',
        photoUrl: u.photoUrl,
        isActive: u.isActive !== false,
        subscriptionLevel: u.subscriptionLevel,
        billing,
        effectiveStatus,
        summary,
        tenure: calculateCustomerTenure(billing.customerSince, u.createdAt, lang),
        monthlyDiscountValue,
        hasDiscount: !summary.isFree && summary.discountAmount > 0,
        createdAt: u.createdAt,
        rawUser: u,
      };
    });

    // Sorter: Forfaldne øverst, derefter Afventer, Betalt, Gratis (og alfabetisk)
    const statusOrder: Record<PaymentStatus, number> = {
      overdue: 0,
      pending: 1,
      paid: 2,
      free: 3,
    };

    return [...clubRows, ...userRows].sort((a, b) => {
      if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
      const sDiff = statusOrder[a.effectiveStatus] - statusOrder[b.effectiveStatus];
      if (sDiff !== 0) return sDiff;
      return a.name.localeCompare(b.name, lang);
    });
  }, [clubs, standaloneUsers, lang]);

  // Executive KPI'er (beregnet på aktive konti, så deaktiverede ikke skævvrider MRR)
  const kpis = useMemo(() => {
    const mrr: Record<BillingCurrency, number> = { DKK: 0, EUR: 0, USD: 0 };
    const arr: Record<BillingCurrency, number> = { DKK: 0, EUR: 0, USD: 0 };
    const overdueAmt: Record<BillingCurrency, number> = { DKK: 0, EUR: 0, USD: 0 };
    const pendingAmt: Record<BillingCurrency, number> = { DKK: 0, EUR: 0, USD: 0 };
    const discountMrr: Record<BillingCurrency, number> = { DKK: 0, EUR: 0, USD: 0 };

    let payingCount = 0;
    let overdueCount = 0;
    let pendingCount = 0;
    let freeTesterCount = 0;
    let discountedCount = 0;

    allRows.forEach((row) => {
      if (!row.isActive) return;
      const cur = row.billing.currency || 'DKK';

      if (row.effectiveStatus === 'free') {
        freeTesterCount += 1;
        return;
      }

      payingCount += 1;
      mrr[cur] += row.summary.monthlyEquivalent;
      arr[cur] += row.summary.annualEquivalent;

      if (row.hasDiscount) {
        discountedCount += 1;
        discountMrr[cur] += row.monthlyDiscountValue;
      }

      if (row.effectiveStatus === 'overdue') {
        overdueCount += 1;
        overdueAmt[cur] += row.summary.netPeriodPrice;
      } else if (row.effectiveStatus === 'pending') {
        pendingCount += 1;
        pendingAmt[cur] += row.summary.netPeriodPrice;
      }
    });

    return {
      mrr: formatCurrencyTotals(mrr, lang),
      arr: formatCurrencyTotals(arr, lang),
      overdueAmt: formatCurrencyTotals(overdueAmt, lang),
      pendingAmt: formatCurrencyTotals(pendingAmt, lang),
      discountMrr: formatCurrencyTotals(discountMrr, lang),
      payingCount,
      overdueCount,
      pendingCount,
      freeTesterCount,
      discountedCount,
    };
  }, [allRows, lang]);

  // "Kræver handling nu"-indbakke
  const actionAlerts = useMemo<ActionAlert[]>(() => {
    const alerts: ActionAlert[] = [];

    allRows.forEach((row) => {
      if (!row.isActive) return;

      // 1. Forfalden betaling
      if (row.effectiveStatus === 'overdue') {
        alerts.push({
          id: `overdue_${row.entityType}_${row.id}`,
          row,
          severity: 'high',
          badge: tx(lang, 'Forfalden', 'Overdue'),
          detail: `${formatCurrency(
            row.summary.netPeriodPrice,
            row.billing.currency,
            lang
          )}${
            row.billing.nextBillingDate
              ? ` · ${tx(lang, 'Forfald:', 'Due:')} ${row.billing.nextBillingDate}`
              : ''
          }`,
        });
        return;
      }

      // 2. Gratis DTL-test der er udløbet eller udløber inden for 30 dage
      if (row.effectiveStatus === 'free' && row.billing.freeUntilDate) {
        const daysLeft = getDaysUntilDate(row.billing.freeUntilDate);
        if (daysLeft !== null && daysLeft <= 30) {
          alerts.push({
            id: `free_exp_${row.entityType}_${row.id}`,
            row,
            severity: daysLeft < 0 ? 'high' : 'medium',
            badge:
              daysLeft < 0
                ? tx(lang, 'DTL-test udløbet', 'DTL Test Expired')
                : tx(lang, 'DTL-test udløber snart', 'DTL Test Ending Soon'),
            detail:
              daysLeft < 0
                ? tx(
                    lang,
                    `Udløb for ${Math.abs(daysLeft)} dage siden (${row.billing.freeUntilDate})`,
                    `Expired ${Math.abs(daysLeft)} days ago (${row.billing.freeUntilDate})`
                  )
                : tx(
                    lang,
                    `Slutter om ${daysLeft} dage (${row.billing.freeUntilDate})`,
                    `Ends in ${daysLeft} days (${row.billing.freeUntilDate})`
                  ),
          });
        }
        return;
      }

      // 3. Betalende kunde hvor næste fornyelse er overskredet eller inden for 14 dage
      if (row.billing.nextBillingDate) {
        const daysToRenewal = getDaysUntilDate(row.billing.nextBillingDate);
        if (daysToRenewal !== null && daysToRenewal <= 14) {
          alerts.push({
            id: `renew_${row.entityType}_${row.id}`,
            row,
            severity: daysToRenewal < 0 ? 'high' : 'medium',
            badge:
              daysToRenewal < 0
                ? tx(lang, 'Fornyelse overskredet', 'Renewal Overdue')
                : tx(lang, 'Fornyelse snart', 'Upcoming Renewal'),
            detail:
              daysToRenewal < 0
                ? tx(
                    lang,
                    `Passeret med ${Math.abs(daysToRenewal)} dage (${row.billing.nextBillingDate})`,
                    `Passed by ${Math.abs(daysToRenewal)} days (${row.billing.nextBillingDate})`
                  )
                : tx(
                    lang,
                    `Om ${daysToRenewal} dage (${row.billing.nextBillingDate}) · ${formatCurrency(
                      row.summary.netPeriodPrice,
                      row.billing.currency,
                      lang
                    )}`,
                    `In ${daysToRenewal} days (${row.billing.nextBillingDate}) · ${formatCurrency(
                      row.summary.netPeriodPrice,
                      row.billing.currency,
                      lang
                    )}`
                  ),
          });
        }
      }

      // 4. Datahul: Aktiv betalende kunde uden pris (0 kr.)
      if (
        row.billing.arrangement === 'paid' &&
        row.summary.basePrice === 0 &&
        row.summary.addonsForInterval === 0
      ) {
        alerts.push({
          id: `noprice_${row.entityType}_${row.id}`,
          row,
          severity: 'medium',
          badge: tx(lang, 'Mangler pris', 'Missing Price'),
          detail: tx(
            lang,
            'Står som betalende kunde, men basispris er 0 — sæt pris eller skift til DTL-test.',
            'Marked as paying customer, but base price is 0 — set price or switch to DTL test.'
          ),
        });
      }
    });

    return alerts.sort((a, b) =>
      a.severity === b.severity ? 0 : a.severity === 'high' ? -1 : 1
    );
  }, [allRows, lang]);

  // Filtrerede rækker til tabellen
  const filteredRows = useMemo(() => {
    return allRows.filter((row) => {
      if (segmentFilter === 'clubs' && row.entityType !== 'club') return false;
      if (segmentFilter === 'individuals' && row.entityType !== 'user') return false;

      if (billingFilter === 'overdue') return row.effectiveStatus === 'overdue';
      if (billingFilter === 'pending') return row.effectiveStatus === 'pending';
      if (billingFilter === 'paid') return row.effectiveStatus === 'paid';
      if (billingFilter === 'free') return row.effectiveStatus === 'free';
      if (billingFilter === 'discounted') return row.hasDiscount;
      return true;
    });
  }, [allRows, segmentFilter, billingFilter]);

  // Filtrerede auditlog-poster
  const filteredAuditLogs = useMemo(() => {
    if (auditFilter === 'all') return auditLogs;
    return auditLogs.filter((entry) => {
      if (auditFilter === 'payments') {
        const payActions: DTLBillingAuditAction[] = [
          'payment_recorded',
          'quick_mark_paid',
          'payment_removed',
        ];
        return payActions.includes(entry.action);
      }
      if (auditFilter === 'billing') return entry.action === 'billing_updated';
      if (auditFilter === 'modules') return entry.action === 'modules_updated';
      if (auditFilter === 'pricing') return entry.action === 'pricing_updated';
      return true;
    });
  }, [auditLogs, auditFilter]);

  const handleOpenRow = (row: FinanceRow) => {
    if (row.entityType === 'club') {
      onOpenClubBilling(row.id);
    } else if (row.rawUser) {
      onOpenUserBilling(row.rawUser);
    }
  };

  const handleOpenAuditEntity = (entry: DTLBillingAuditEntry) => {
    if (entry.entityType === 'pricing_catalog') {
      setActiveSubTab('pricing');
      return;
    }
    if (entry.entityType === 'club') {
      if (clubs.some((c) => c.id === entry.entityId)) {
        onOpenClubBilling(entry.entityId);
      }
      return;
    }
    if (entry.entityType === 'user') {
      const matched = standaloneUsers.find((u) => u.id === entry.entityId);
      if (matched) {
        onOpenUserBilling(matched);
      }
    }
  };

  // 1-klik "Registrer betalt" direkte fra tabellen + auditlog
  const handleQuickMarkPaid = async (row: FinanceRow) => {
    if (!canEditBilling || markingPaidId || row.effectiveStatus === 'free') return;

    setMarkingPaidId(row.id);
    onFeedback(null);

    try {
      const today = new Date().toISOString().slice(0, 10);
      const nextDate = advanceBillingDate(
        row.billing.nextBillingDate || today,
        row.billing.billingInterval
      );

      const newRecord: DTLPaymentRecord = {
        id: `pay_${Date.now()}`,
        date: today,
        amount: row.summary.netPeriodPrice,
        currency: row.billing.currency,
        status: 'paid',
        description: `${row.subscriptionLevel} (${
          row.billing.billingInterval === 'yearly'
            ? tx(lang, 'Årlig', 'Yearly')
            : tx(lang, 'Månedlig', 'Monthly')
        })`,
        invoiceNumber: '',
      };

      const updatedBilling: DTLBillingInfo = {
        ...row.billing,
        paymentStatus: 'paid',
        lastPaymentDate: today,
        nextBillingDate: nextDate,
        payments: [newRecord, ...(row.billing.payments || [])],
      };

      const colName = row.entityType === 'club' ? 'clubs' : 'users';
      await updateDoc(doc(db, colName, row.id), {
        billing: updatedBilling,
        updatedAt: serverTimestamp(),
      });

      await logBillingAudit({
        entityType: row.entityType,
        entityId: row.id,
        entityName: row.name,
        action: 'quick_mark_paid',
        summary: tx(
          lang,
          `Markerede betaling på ${formatCurrency(
            newRecord.amount,
            newRecord.currency,
            lang
          )} som betalt.`,
          `Marked payment of ${formatCurrency(
            newRecord.amount,
            newRecord.currency,
            lang
          )} as paid.`
        ),
        details: `${tx(lang, 'Dato', 'Date')}: ${today} · ${tx(
          lang,
          'Næste fornyelse',
          'Next renewal'
        )}: ${nextDate}`,
        performedBy: currentUser,
      });

      if (auditLoaded) {
        await fetchAuditLogs();
      }

      onFeedback({
        type: 'success',
        text: tx(
          lang,
          `Betaling på ${formatCurrency(
            newRecord.amount,
            newRecord.currency,
            lang
          )} registreret for "${row.name}". Næste fornyelse sat til ${nextDate}.`,
          `Payment of ${formatCurrency(
            newRecord.amount,
            newRecord.currency,
            lang
          )} recorded for "${row.name}". Next renewal set to ${nextDate}.`
        ),
      });
      await onRefreshData();
    } catch (error) {
      console.error('Error quick-marking payment as paid:', error);
      onFeedback({
        type: 'error',
        text: tx(
          lang,
          'Kunne ikke registrere betalingen. Prøv igen.',
          'Could not record payment. Please try again.'
        ),
      });
    } finally {
      setMarkingPaidId(null);
    }
  };

  // CSV-eksport til Excel / Dinero / e-conomic (inkl. B2B-fakturadata)
  const handleExportCsv = () => {
    const headers = [
      tx(lang, 'Type', 'Type'),
      tx(lang, 'Navn', 'Name'),
      tx(lang, 'Juridisk navn', 'Legal Name'),
      tx(lang, 'CVR / VAT', 'CVR / VAT'),
      tx(lang, 'EAN', 'EAN'),
      tx(lang, 'Faktura-email', 'Invoice Email'),
      tx(lang, 'Betalingsfrist (dage)', 'Payment Terms (days)'),
      tx(lang, 'Aktiv', 'Active'),
      tx(lang, 'Abonnement', 'Plan'),
      tx(lang, 'Aftale', 'Agreement'),
      tx(lang, 'Betalingsstatus', 'Payment Status'),
      tx(lang, 'Interval', 'Interval'),
      tx(lang, 'Valuta', 'Currency'),
      tx(lang, 'Nettobeløb', 'Net Period Amount'),
      tx(lang, 'MRR', 'MRR'),
      tx(lang, 'Rabatbeløb', 'Discount Amount'),
      tx(lang, 'Kunde siden', 'Customer Since'),
      tx(lang, 'Næste betaling / Slutdato', 'Next Billing / Free Until'),
      tx(lang, 'Sidste betaling', 'Last Payment'),
    ];

    const lines = filteredRows.map((row) => [
      row.entityType === 'club'
        ? tx(lang, 'Klub', 'Club')
        : tx(lang, 'Individuel', 'Individual'),
      row.name,
      row.billing.companyName || '',
      row.billing.cvrOrVat || '',
      row.billing.eanNumber || '',
      row.billing.invoiceEmail || '',
      typeof row.billing.paymentTermsDays === 'number' &&
      !Number.isNaN(row.billing.paymentTermsDays)
        ? row.billing.paymentTermsDays
        : 14,
      row.isActive ? tx(lang, 'Ja', 'Yes') : tx(lang, 'Nej', 'No'),
      row.subscriptionLevel,
      row.billing.arrangement === 'free_dtl_test'
        ? tx(lang, 'Gratis (DTL-test)', 'Free (DTL Test)')
        : tx(lang, 'Betalende', 'Paying'),
      getPaymentStatusBadge(row.effectiveStatus, lang).label,
      row.billing.billingInterval,
      row.billing.currency,
      row.summary.netPeriodPrice,
      row.summary.monthlyEquivalent,
      row.summary.isFree ? 0 : row.summary.discountAmount,
      row.billing.customerSince || '',
      row.effectiveStatus === 'free'
        ? row.billing.freeUntilDate || ''
        : row.billing.nextBillingDate || '',
      row.billing.lastPaymentDate || '',
    ]);

    const csvContent =
      '\uFEFF' +
      [headers, ...lines]
        .map((line) => line.map(escapeCsv).join(';'))
        .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `dtl-oekonomi-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const subTabs: {
    id: FinanceSubTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
  }[] = [
    {
      id: 'overview',
      label: tx(lang, 'Oversigt', 'Overview'),
      icon: LayoutGrid,
      count: actionAlerts.length > 0 ? actionAlerts.length : undefined,
    },
    {
      id: 'pricing',
      label: tx(lang, 'Prisliste', 'Pricing Catalog'),
      icon: Tag,
    },
    {
      id: 'audit',
      label: tx(lang, 'Auditlog', 'Audit Log'),
      icon: History,
      count: auditLoaded && auditLogs.length > 0 ? auditLogs.length : undefined,
    },
  ];

  return (
    <div className={GLOBAL_SPACING.stack}>
      {/* UNDERFANE-NAVIGATION */}
      <div className="overflow-x-auto no-scrollbar">
        <div className="inline-flex min-w-full sm:min-w-0 bg-neutral-100 rounded-lg p-1 gap-1 border border-neutral-200/80">
          {subTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSubTab(tab.id)}
                className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-[10px] 2xl:text-xs font-bold uppercase tracking-wider transition-all whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-white text-orange-600 shadow-sm ring-1 ring-neutral-200'
                    : 'text-neutral-500 hover:text-neutral-900 hover:bg-neutral-200/50'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
                {typeof tab.count === 'number' && (
                  <span
                    className={`px-1.5 py-0.2 rounded text-[9px] font-black ${
                      isActive
                        ? 'bg-orange-500 text-white'
                        : 'bg-neutral-200/80 text-neutral-600'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* UNDERFANE 1: OVERSIGT */}
      {activeSubTab === 'overview' && (
        <div className={GLOBAL_SPACING.stack}>
          {/* EXECUTIVE KPI-OVERBLIK (4 KORT) */}
          <div
            className={`grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 ${GLOBAL_SPACING.grid}`}
          >
            <div
              className={`bg-white rounded-lg border border-neutral-200 flex flex-col justify-between ${GLOBAL_SPACING.card}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className={UI_CLASSES.label}>
                  {tx(lang, 'MRR (Månedlig omsætning)', 'MRR (Monthly Revenue)')}
                </span>
                <TrendingUp className="w-3.5 h-3.5 text-orange-500 shrink-0" />
              </div>
              <div className="mt-1 text-base 2xl:text-lg font-black text-neutral-900">
                {kpis.mrr.primary}
              </div>
              {kpis.mrr.extras.length > 0 && (
                <div className="text-[11px] font-bold text-neutral-700">
                  + {kpis.mrr.extras.join(' · ')}
                </div>
              )}
              <p className="text-[11px] text-neutral-500 mt-1.5">
                ARR: <span className="font-bold text-neutral-800">{kpis.arr.primary}</span> ·{' '}
                {kpis.payingCount} {tx(lang, 'betalende', 'paying')}
              </p>
            </div>

            <div
              className={`bg-white rounded-lg border flex flex-col justify-between ${GLOBAL_SPACING.card} ${
                kpis.overdueCount > 0 ? 'border-orange-500' : 'border-neutral-200'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className={UI_CLASSES.label}>
                  {tx(lang, 'Forfalden betaling', 'Overdue Payments')}
                </span>
                <AlertTriangle className="w-3.5 h-3.5 text-orange-500 shrink-0" />
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-base 2xl:text-lg font-black text-neutral-900">
                  {kpis.overdueAmt.primary}
                </span>
                {kpis.overdueCount > 0 && (
                  <span className="px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded bg-orange-500 text-white">
                    {kpis.overdueCount} {tx(lang, 'kunder', 'accounts')}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-neutral-500 mt-1.5">
                {kpis.overdueCount > 0
                  ? tx(
                      lang,
                      'Kræver opfølgning hurtigst muligt',
                      'Requires immediate follow-up'
                    )
                  : tx(lang, 'Ingen forfaldne betalinger', 'No overdue payments')}
              </p>
            </div>

            <div
              className={`bg-white rounded-lg border border-neutral-200 flex flex-col justify-between ${GLOBAL_SPACING.card}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className={UI_CLASSES.label}>
                  {tx(lang, 'Afventer betaling', 'Pending Payment')}
                </span>
                <Clock className="w-3.5 h-3.5 text-orange-500 shrink-0" />
              </div>
              <div className="mt-1 text-base 2xl:text-lg font-black text-neutral-900">
                {kpis.pendingAmt.primary}
              </div>
              <p className="text-[11px] text-neutral-500 mt-1.5">
                {kpis.pendingCount}{' '}
                {tx(
                  lang,
                  'aktive kunder afventer indbetaling',
                  'active accounts awaiting payment'
                )}
              </p>
            </div>

            <div
              className={`bg-white rounded-lg border border-neutral-200 flex flex-col justify-between ${GLOBAL_SPACING.card}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className={UI_CLASSES.label}>
                  {tx(lang, 'DTL-testere & Rabatter', 'DTL Testers & Discounts')}
                </span>
                <Tag className="w-3.5 h-3.5 text-orange-500 shrink-0" />
              </div>
              <div className="mt-1 text-base 2xl:text-lg font-black text-neutral-900">
                {kpis.freeTesterCount}{' '}
                <span className="text-xs font-bold text-neutral-500">
                  {tx(lang, 'gratis testere', 'free testers')}
                </span>
              </div>
              <p className="text-[11px] text-neutral-500 mt-1.5">
                {kpis.discountedCount > 0
                  ? `${kpis.discountedCount} ${tx(lang, 'med rabat', 'discounted')} (${
                      kpis.discountMrr.primary
                    }/${tx(lang, 'md.', 'mo')})`
                  : tx(lang, 'Ingen aktive rabataftaler', 'No active discounts')}
              </p>
            </div>
          </div>

          {/* INDBAKKE: KRÆVER HANDLING NU */}
          {actionAlerts.length > 0 && (
            <div className="bg-white rounded-lg border border-neutral-200 overflow-hidden">
              <div
                className={`border-b border-neutral-200 bg-neutral-50 flex items-center justify-between gap-2 ${GLOBAL_SPACING.card}`}
              >
                <div>
                  <span className={UI_CLASSES.label}>
                    {tx(lang, 'Opfølgning & Varsler', 'Follow-up & Alerts')}
                  </span>
                  <h2 className="text-xs 2xl:text-sm font-black uppercase tracking-wider text-neutral-900 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-orange-500" />
                    {tx(lang, 'Kræver handling nu', 'Action Required')} (
                    {actionAlerts.length})
                  </h2>
                </div>
              </div>

              <div className="divide-y divide-neutral-100">
                {actionAlerts.map((alert) => (
                  <div
                    key={alert.id}
                    onClick={() => handleOpenRow(alert.row)}
                    className={`${GLOBAL_SPACING.card} flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-neutral-50 transition-colors cursor-pointer`}
                  >
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span
                        className={`px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded shrink-0 ${
                          alert.severity === 'high'
                            ? 'bg-orange-500 text-white'
                            : 'bg-white text-neutral-900 border border-neutral-900'
                        }`}
                      >
                        {alert.badge}
                      </span>
                      <span className="text-xs font-bold text-neutral-900 truncate">
                        {alert.row.name}
                      </span>
                      <span className="text-[11px] text-neutral-500">
                        {alert.detail}
                      </span>
                    </div>

                    <div
                      className="flex items-center gap-2 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {canEditBilling &&
                        alert.row.effectiveStatus !== 'free' &&
                        alert.row.summary.netPeriodPrice > 0 && (
                          <button
                            type="button"
                            onClick={() => handleQuickMarkPaid(alert.row)}
                            disabled={markingPaidId === alert.row.id}
                            className="h-7 inline-flex items-center gap-1 px-2.5 rounded-md bg-black hover:bg-neutral-900 text-white text-[9px] font-black uppercase tracking-wider transition-colors disabled:opacity-50 cursor-pointer"
                          >
                            <Check className="w-3 h-3 text-orange-500" strokeWidth={3} />
                            <span>
                              {markingPaidId === alert.row.id
                                ? tx(lang, 'Gemmer...', 'Saving...')
                                : tx(lang, 'Marker betalt', 'Mark Paid')}
                            </span>
                          </button>
                        )}
                      <button
                        type="button"
                        onClick={() => handleOpenRow(alert.row)}
                        className="h-7 inline-flex items-center gap-1 px-2.5 rounded-md border border-neutral-900 bg-white hover:bg-neutral-100 text-neutral-900 text-[9px] font-bold uppercase tracking-wider transition-colors cursor-pointer"
                      >
                        <span>{tx(lang, 'Åbn', 'Open')}</span>
                        <ArrowUpRight className="w-3 h-3 text-orange-500" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* SAMLET KUNDETABEL (KLUBBER + INDIVIDUELLE) */}
          <div className="bg-white rounded-lg border border-neutral-200 overflow-hidden">
            <div
              className={`border-b border-neutral-200 bg-neutral-50 flex flex-col xl:flex-row xl:items-center justify-between ${GLOBAL_SPACING.grid} ${GLOBAL_SPACING.card}`}
            >
              <div>
                <span className={UI_CLASSES.label}>
                  {tx(
                    lang,
                    'Samlet Debitor- & Licensoversigt',
                    'Unified Billing & License Ledger'
                  )}
                </span>
                <h2 className="text-xs 2xl:text-sm font-black uppercase tracking-wider text-neutral-900">
                  {tx(lang, 'Alle Kunder', 'All Accounts')} ({filteredRows.length})
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Segment-skift */}
                <div className="inline-flex bg-neutral-200/70 rounded-md p-0.5 gap-0.5">
                  {(
                    [
                      { id: 'all', label: tx(lang, 'Alle', 'All') },
                      { id: 'clubs', label: tx(lang, 'Klubber', 'Clubs') },
                      {
                        id: 'individuals',
                        label: tx(lang, 'Individuelle', 'Individuals'),
                      },
                    ] as const
                  ).map((seg) => (
                    <button
                      key={seg.id}
                      type="button"
                      onClick={() => setSegmentFilter(seg.id)}
                      className={`px-2.5 py-1 rounded text-[9px] font-bold uppercase tracking-wider transition-all cursor-pointer ${
                        segmentFilter === seg.id
                          ? 'bg-white text-orange-600 shadow-sm'
                          : 'text-neutral-600 hover:text-neutral-900'
                      }`}
                    >
                      {seg.label}
                    </button>
                  ))}
                </div>

                {/* CSV-eksport */}
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="h-8 inline-flex items-center gap-1.5 px-3 rounded-md border border-neutral-900 bg-white hover:bg-black hover:text-white text-neutral-900 text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 text-orange-500" />
                  <span>{tx(lang, 'Eksporter CSV', 'Export CSV')}</span>
                </button>
              </div>
            </div>

            {/* Status-filterknapper */}
            <div
              className={`border-b border-neutral-100 bg-white flex flex-wrap items-center gap-1.5 ${GLOBAL_SPACING.card}`}
            >
              {(
                [
                  { id: 'all', label: tx(lang, 'Alle aftaler', 'All agreements') },
                  { id: 'overdue', label: tx(lang, 'Forfaldne', 'Overdue') },
                  {
                    id: 'pending',
                    label: tx(lang, 'Afventer betaling', 'Pending'),
                  },
                  { id: 'paid', label: tx(lang, 'Betalt', 'Paid') },
                  {
                    id: 'free',
                    label: tx(lang, 'Gratis (DTL-test)', 'Free (DTL Test)'),
                  },
                  { id: 'discounted', label: tx(lang, 'Med rabat', 'Discounted') },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setBillingFilter(f.id)}
                  className={getFilterBtnStyle(billingFilter === f.id)}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-neutral-200">
                <thead className="bg-white">
                  <tr>
                    <th
                      className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                    >
                      {tx(lang, 'Kunde', 'Customer')}
                    </th>
                    <th
                      className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                    >
                      {tx(lang, 'Pakke & Aftale', 'Plan & Agreement')}
                    </th>
                    <th
                      className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                    >
                      {tx(lang, 'Pris (Netto)', 'Net Price')}
                    </th>
                    <th
                      className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                    >
                      {tx(lang, 'Kundetid', 'Tenure')}
                    </th>
                    <th
                      className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                    >
                      {tx(lang, 'Næste dato / Slut', 'Next Date / End')}
                    </th>
                    <th
                      className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                    >
                      Status
                    </th>
                    <th
                      className={`${GLOBAL_SPACING.cell} text-right text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                    >
                      {tx(lang, 'Handling', 'Action')}
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-neutral-100">
                  {filteredRows.map((row) => {
                    const statusBadge = getPaymentStatusBadge(
                      row.effectiveStatus,
                      lang
                    );
                    const keyDate =
                      row.effectiveStatus === 'free'
                        ? row.billing.freeUntilDate
                        : row.billing.nextBillingDate;

                    return (
                      <tr
                        key={`${row.entityType}_${row.id}`}
                        onClick={() => handleOpenRow(row)}
                        className={`hover:bg-neutral-50 transition-colors cursor-pointer group ${
                          !row.isActive ? 'opacity-60' : ''
                        }`}
                      >
                        <td className={GLOBAL_SPACING.cell}>
                          <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-md bg-neutral-100 border border-neutral-200 flex items-center justify-center overflow-hidden shrink-0">
                              {row.photoUrl ? (
                                <img
                                  src={row.photoUrl}
                                  alt={row.name}
                                  className={`w-full h-full ${
                                    row.entityType === 'club'
                                      ? 'object-contain p-0.5 bg-white'
                                      : 'object-cover'
                                  }`}
                                />
                              ) : row.entityType === 'club' ? (
                                <Building2 className="w-4 h-4 text-neutral-400" />
                              ) : (
                                <UserIcon className="w-4 h-4 text-neutral-400" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="text-xs font-bold text-neutral-900 group-hover:text-orange-600 transition-colors truncate">
                                  {row.name}
                                </span>
                                {!row.isActive && (
                                  <span className="px-1.5 py-0.2 text-[8px] font-bold uppercase rounded bg-neutral-100 text-neutral-500 border border-neutral-200">
                                    {tx(lang, 'Inaktiv', 'Inactive')}
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-neutral-500 truncate">
                                {row.entityType === 'club'
                                  ? tx(lang, 'Klub', 'Club')
                                  : tx(lang, 'Individuel', 'Individual')}
                                {row.subtitle ? ` · ${row.subtitle}` : ''}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className={`${GLOBAL_SPACING.cell} whitespace-nowrap`}>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded bg-white text-neutral-900 border border-neutral-900">
                              {row.subscriptionLevel}
                            </span>
                            {row.hasDiscount && (
                              <span className="px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider rounded bg-neutral-100 text-neutral-700 border border-neutral-200">
                                {tx(lang, 'Rabat', 'Discount')}
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-neutral-500 mt-0.5">
                            {row.effectiveStatus === 'free'
                              ? row.billing.freeReason ||
                                tx(lang, 'Tester for DTL', 'DTL Tester')
                              : row.billing.billingInterval === 'yearly'
                              ? tx(lang, 'Årlig fakturering', 'Yearly billing')
                              : tx(lang, 'Månedlig fakturering', 'Monthly billing')}
                          </div>
                        </td>

                        <td className={`${GLOBAL_SPACING.cell} whitespace-nowrap`}>
                          <div className="text-xs font-black text-neutral-900">
                            {formatCurrency(
                              row.summary.netPeriodPrice,
                              row.billing.currency,
                              lang
                            )}
                            {!row.summary.isFree && (
                              <span className="text-[10px] font-normal text-neutral-500 ml-1">
                                /
                                {row.billing.billingInterval === 'yearly'
                                  ? tx(lang, 'år', 'yr')
                                  : tx(lang, 'md.', 'mo')}
                              </span>
                            )}
                          </div>
                          {!row.summary.isFree &&
                            row.billing.billingInterval === 'yearly' && (
                              <div className="text-[10px] text-neutral-500">
                                MRR:{' '}
                                {formatCurrency(
                                  row.summary.monthlyEquivalent,
                                  row.billing.currency,
                                  lang
                                )}
                              </div>
                            )}
                        </td>

                        <td className={`${GLOBAL_SPACING.cell} whitespace-nowrap`}>
                          <div className="text-xs font-semibold text-neutral-900">
                            {row.tenure.label}
                          </div>
                          <div className="text-[10px] text-neutral-500">
                            {row.tenure.sinceDateLabel}
                          </div>
                        </td>

                        <td
                          className={`${GLOBAL_SPACING.cell} whitespace-nowrap text-xs text-neutral-700`}
                        >
                          {keyDate || <span className="text-neutral-400">—</span>}
                        </td>

                        <td className={`${GLOBAL_SPACING.cell} whitespace-nowrap`}>
                          <span
                            className={`px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded ${statusBadge.style}`}
                          >
                            {statusBadge.label}
                          </span>
                        </td>

                        <td
                          className={`${GLOBAL_SPACING.cell} text-right whitespace-nowrap`}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1.5">
                            {canEditBilling &&
                              row.isActive &&
                              row.effectiveStatus !== 'free' &&
                              row.effectiveStatus !== 'paid' && (
                                <button
                                  type="button"
                                  onClick={() => handleQuickMarkPaid(row)}
                                  disabled={markingPaidId === row.id}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-black hover:bg-neutral-900 text-white text-[9px] font-black uppercase tracking-wider transition-colors disabled:opacity-50 cursor-pointer"
                                >
                                  <Check
                                    className="w-3 h-3 text-orange-500"
                                    strokeWidth={3}
                                  />
                                  <span>
                                    {markingPaidId === row.id
                                      ? tx(lang, 'Gemmer...', 'Saving...')
                                      : tx(lang, 'Betalt', 'Paid')}
                                  </span>
                                </button>
                              )}
                            <button
                              type="button"
                              onClick={() => handleOpenRow(row)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-neutral-200 bg-white text-[9px] font-bold uppercase tracking-wider text-neutral-900 hover:border-orange-500 hover:text-orange-600 transition-colors cursor-pointer"
                            >
                              <span>{tx(lang, 'Økonomi', 'Billing')}</span>
                              <ArrowUpRight className="w-3 h-3 text-orange-500" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}

                  {filteredRows.length === 0 && (
                    <tr>
                      <td
                        colSpan={7}
                        className={`${GLOBAL_SPACING.cell} text-center text-xs text-neutral-400`}
                      >
                        {tx(
                          lang,
                          'Ingen kunder matcher det valgte økonomi-filter.',
                          'No accounts match the selected finance filter.'
                        )}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* UNDERFANE 2: CENTRAL PRISLISTE */}
      {activeSubTab === 'pricing' && (
        <PricingCatalogPanel
          catalog={pricingCatalog}
          lang={lang}
          canEdit={canEditBilling}
          onSaved={(nextCatalog) => {
            setPricingCatalog(nextCatalog);
            if (auditLoaded) {
              fetchAuditLogs();
            }
          }}
          onFeedback={onFeedback}
        />
      )}

      {/* UNDERFANE 3: ØKONOMI-AUDITLOG */}
      {activeSubTab === 'audit' && (
        <div className="bg-white rounded-lg border border-neutral-200 overflow-hidden">
          <div
            className={`border-b border-neutral-200 bg-neutral-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${GLOBAL_SPACING.card}`}
          >
            <div>
              <span className={UI_CLASSES.label}>
                {tx(lang, 'Sporbarhed & Sikkerhed', 'Traceability & Governance')}
              </span>
              <h2 className="text-xs 2xl:text-sm font-black uppercase tracking-wider text-neutral-900 flex items-center gap-1.5">
                <History className="w-3.5 h-3.5 text-orange-500" />
                {tx(lang, 'Økonomi-auditlog', 'Billing Audit Log')} (
                {filteredAuditLogs.length})
              </h2>
            </div>

            <button
              type="button"
              onClick={fetchAuditLogs}
              disabled={isLoadingAudit}
              className="self-start sm:self-auto h-8 inline-flex items-center gap-1.5 px-3 rounded-md border border-neutral-900 bg-white hover:bg-black hover:text-white text-neutral-900 text-[10px] font-bold uppercase tracking-wider transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-orange-500 ${
                  isLoadingAudit ? 'animate-spin' : ''
                }`}
              />
              <span>{tx(lang, 'Opdater', 'Refresh')}</span>
            </button>
          </div>

          <div
            className={`border-b border-neutral-100 bg-white flex flex-wrap items-center gap-1.5 ${GLOBAL_SPACING.card}`}
          >
            {(
              [
                { id: 'all', label: tx(lang, 'Alle hændelser', 'All events') },
                { id: 'payments', label: tx(lang, 'Betalinger', 'Payments') },
                { id: 'billing', label: tx(lang, 'Aftaler & B2B', 'Agreements & B2B') },
                { id: 'modules', label: tx(lang, 'Moduler', 'Modules') },
                { id: 'pricing', label: tx(lang, 'Prisliste', 'Pricing') },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setAuditFilter(f.id)}
                className={getFilterBtnStyle(auditFilter === f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>

          {auditError && (
            <div
              className={`${GLOBAL_SPACING.card} border-b border-orange-200 bg-orange-50 text-xs font-medium text-neutral-900 flex items-center gap-2`}
            >
              <AlertTriangle className="w-4 h-4 text-orange-500 shrink-0" />
              <span>{auditError}</span>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-neutral-200">
              <thead className="bg-white">
                <tr>
                  <th
                    className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                  >
                    {tx(lang, 'Tidspunkt', 'Timestamp')}
                  </th>
                  <th
                    className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                  >
                    {tx(lang, 'Handling', 'Action')}
                  </th>
                  <th
                    className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                  >
                    {tx(lang, 'Kunde / Område', 'Account / Area')}
                  </th>
                  <th
                    className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                  >
                    {tx(lang, 'Ændring', 'Change')}
                  </th>
                  <th
                    className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                  >
                    {tx(lang, 'Udført af', 'Performed By')}
                  </th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-neutral-100">
                {isLoadingAudit && filteredAuditLogs.length === 0 && (
                  <tr>
                    <td
                      colSpan={5}
                      className={`${GLOBAL_SPACING.cell} text-center text-xs text-neutral-400`}
                    >
                      {tx(lang, 'Henter auditlog...', 'Loading audit log...')}
                    </td>
                  </tr>
                )}

                {!isLoadingAudit &&
                  filteredAuditLogs.map((entry) => {
                    const badge = getBillingAuditActionBadge(entry.action, lang);
                    const isClickable =
                      entry.entityType === 'pricing_catalog' ||
                      (entry.entityType === 'club' &&
                        clubs.some((c) => c.id === entry.entityId)) ||
                      (entry.entityType === 'user' &&
                        standaloneUsers.some((u) => u.id === entry.entityId));

                    return (
                      <tr
                        key={entry.id}
                        className="hover:bg-neutral-50 transition-colors"
                      >
                        <td
                          className={`${GLOBAL_SPACING.cell} text-[11px] font-medium text-neutral-600 whitespace-nowrap`}
                        >
                          {formatAuditTimestamp(entry.createdAt, lang)}
                        </td>

                        <td className={`${GLOBAL_SPACING.cell} whitespace-nowrap`}>
                          <span
                            className={`px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded ${badge.style}`}
                          >
                            {badge.label}
                          </span>
                        </td>

                        <td className={`${GLOBAL_SPACING.cell} whitespace-nowrap`}>
                          {isClickable ? (
                            <button
                              type="button"
                              onClick={() => handleOpenAuditEntity(entry)}
                              className="inline-flex items-center gap-1 text-xs font-bold text-neutral-900 hover:text-orange-600 transition-colors cursor-pointer"
                            >
                              <span>{entry.entityName}</span>
                              <ArrowUpRight className="w-3 h-3 text-orange-500" />
                            </button>
                          ) : (
                            <span className="text-xs font-bold text-neutral-700">
                              {entry.entityName}
                            </span>
                          )}
                          <div className="text-[10px] text-neutral-500">
                            {entry.entityType === 'pricing_catalog'
                              ? tx(lang, 'Systemprisliste', 'System catalog')
                              : entry.entityType === 'club'
                              ? tx(lang, 'Klub', 'Club')
                              : tx(lang, 'Individuel', 'Individual')}
                          </div>
                        </td>

                        <td className={`${GLOBAL_SPACING.cell} min-w-[220px]`}>
                          <div className="text-xs font-semibold text-neutral-900">
                            {entry.summary}
                          </div>
                          {entry.details && (
                            <div className="text-[11px] text-neutral-500 mt-0.5">
                              {entry.details}
                            </div>
                          )}
                        </td>

                        <td
                          className={`${GLOBAL_SPACING.cell} text-xs text-neutral-700 whitespace-nowrap`}
                        >
                          {entry.performedByName || '—'}
                        </td>
                      </tr>
                    );
                  })}

                {!isLoadingAudit &&
                  !auditError &&
                  filteredAuditLogs.length === 0 && (
                    <tr>
                      <td
                        colSpan={5}
                        className={`${GLOBAL_SPACING.cell} text-center text-xs text-neutral-400`}
                      >
                        {tx(
                          lang,
                          'Ingen ændringer registreret i auditloggen endnu.',
                          'No changes recorded in the audit log yet.'
                        )}
                      </td>
                    </tr>
                  )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}