// components/super-admin/BillingAndModulesPanel.tsx
'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  CreditCard,
  Calendar,
  Layers,
  Receipt,
  FileText,
  Tag,
  Pencil,
  Save,
  X,
  Plus,
  Trash2,
  Check,
  RotateCcw,
  ExternalLink,
} from 'lucide-react';
import {
  SubscriptionLevel,
  DTLModuleKey,
  DTLModuleAccessMap,
  DTLBillingInfo,
  DTLPaymentRecord,
  DTLPricingCatalog,
  BillingArrangement,
  PaymentStatus,
  BillingInterval,
  BillingCurrency,
  DiscountType,
} from '@/lib/server/data';
import { useUser } from '@/components/UserContext';
import { auth, db } from '@/firebase/config';
import { doc, updateDoc, serverTimestamp } from 'firebase/firestore';
import {
  GLOBAL_SPACING,
  UI_CLASSES,
  DTL_MODULES_CATALOG,
  PAYMENT_TERMS_OPTIONS,
  FeedbackMessage,
  tx,
  isModuleIncludedInPlan,
  createDefaultBillingInfo,
  createDefaultPricingCatalog,
  fetchPricingCatalog,
  logBillingAudit,
  calculateCustomerTenure,
  calculateBillingSummary,
  formatCurrency,
  getPaymentStatusBadge,
} from './superAdminConfig';

interface BillingAndModulesPanelProps {
  entityType: 'club' | 'user';
  entityId: string;
  entityName: string;
  subscriptionLevel: SubscriptionLevel;
  billing?: DTLBillingInfo;
  moduleAccess?: DTLModuleAccessMap;
  createdAt?: any;
  lang: string;
  canEdit: boolean;
  onFeedback?: (msg: FeedbackMessage | null) => void;
  onSaved?: (data: {
    billing: DTLBillingInfo;
    moduleAccess: DTLModuleAccessMap;
  }) => void;
  onRefreshData?: () => Promise<void>;
}

const buildInitialBilling = (
  billing: DTLBillingInfo | undefined,
  createdAt?: any
): DTLBillingInfo => {
  const defaults = createDefaultBillingInfo(createdAt);
  if (!billing) return defaults;
  return {
    ...defaults,
    ...billing,
    paymentTermsDays:
      typeof billing.paymentTermsDays === 'number' &&
      !Number.isNaN(billing.paymentTermsDays)
        ? billing.paymentTermsDays
        : defaults.paymentTermsDays,
    payments: Array.isArray(billing.payments) ? billing.payments : [],
  };
};

const buildInitialModules = (
  moduleAccess: DTLModuleAccessMap | undefined,
  subscriptionLevel: SubscriptionLevel
): DTLModuleAccessMap => {
  const result: DTLModuleAccessMap = {};
  DTL_MODULES_CATALOG.forEach((mod) => {
    const existing = moduleAccess?.[mod.key];
    const included = isModuleIncludedInPlan(subscriptionLevel, mod.key);
    if (existing) {
      result[mod.key] = {
        enabled: !!existing.enabled,
        isAddon: !included && !!existing.enabled,
        addonPrice: Number(existing.addonPrice) || 0,
      };
    } else {
      result[mod.key] = {
        enabled: included,
        isAddon: false,
        addonPrice: 0,
      };
    }
  });
  return result;
};

const getPaymentTermsLabel = (days: number | undefined, lang: string): string => {
  const safeDays =
    typeof days === 'number' && !Number.isNaN(days) ? days : 14;
  const match = PAYMENT_TERMS_OPTIONS.find((opt) => opt.days === safeDays);
  if (match) return lang === 'en' ? match.labelEn : match.labelDa;
  return tx(lang, `Netto ${safeDays} dage`, `Net ${safeDays} days`);
};

export default function BillingAndModulesPanel({
  entityType,
  entityId,
  entityName,
  subscriptionLevel,
  billing,
  moduleAccess,
  createdAt,
  lang,
  canEdit,
  onFeedback,
  onSaved,
  onRefreshData,
}: BillingAndModulesPanelProps) {
  const isEn = lang === 'en';
  const { user: currentUser } = useUser();
  const collectionName = entityType === 'club' ? 'clubs' : 'users';

  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [stripeAction, setStripeAction] = useState<'checkout' | 'portal' | null>(null);

  const [pricingCatalog, setPricingCatalog] = useState<DTLPricingCatalog>(() =>
    createDefaultPricingCatalog()
  );

  const [billingForm, setBillingForm] = useState<DTLBillingInfo>(() =>
    buildInitialBilling(billing, createdAt)
  );
  const [modulesForm, setModulesForm] = useState<DTLModuleAccessMap>(() =>
    buildInitialModules(moduleAccess, subscriptionLevel)
  );

  // Faktura / betalingsregistrering
  const [isAddPaymentOpen, setIsAddPaymentOpen] = useState(false);
  const [isSavingPayment, setIsSavingPayment] = useState(false);
  const [newPayment, setNewPayment] = useState({
    date: new Date().toISOString().slice(0, 10),
    amount: '',
    status: 'paid' as 'paid' | 'pending' | 'overdue',
    invoiceNumber: '',
    description: '',
  });

  useEffect(() => {
    let isMounted = true;
    fetchPricingCatalog().then((loaded) => {
      if (isMounted) setPricingCatalog(loaded);
    });
    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    setIsEditing(false);
    setBillingForm(buildInitialBilling(billing, createdAt));
    setModulesForm(buildInitialModules(moduleAccess, subscriptionLevel));
  }, [entityId, billing, moduleAccess, subscriptionLevel, createdAt]);

  const tenure = useMemo(
    () => calculateCustomerTenure(billingForm.customerSince, createdAt, lang),
    [billingForm.customerSince, createdAt, lang]
  );

  const summary = useMemo(
    () => calculateBillingSummary(billingForm, modulesForm, subscriptionLevel),
    [billingForm, modulesForm, subscriptionLevel]
  );

  const activeModulesCount = useMemo(
    () => DTL_MODULES_CATALOG.filter((m) => modulesForm[m.key]?.enabled).length,
    [modulesForm]
  );

  const addonModulesCount = useMemo(
    () =>
      DTL_MODULES_CATALOG.filter(
        (m) =>
          modulesForm[m.key]?.enabled &&
          !isModuleIncludedInPlan(subscriptionLevel, m.key)
      ).length,
    [modulesForm, subscriptionLevel]
  );

  const currentListPrice = useMemo(() => {
    const planEntry = pricingCatalog.plans?.[subscriptionLevel];
    if (!planEntry) return 0;
    return billingForm.billingInterval === 'yearly'
      ? Math.max(0, Number(planEntry.yearly) || 0)
      : Math.max(0, Number(planEntry.monthly) || 0);
  }, [pricingCatalog, subscriptionLevel, billingForm.billingInterval]);

  const handleStripeSession = async (endpoint: 'checkout' | 'portal') => {
    if (!canEdit || stripeAction) return;
    setStripeAction(endpoint);
    onFeedback?.(null);

    try {
      const fbUser = auth.currentUser;
      if (!fbUser) {
        onFeedback?.({
          type: 'error',
          text: tx(
            lang,
            'Du skal være logget ind med Firebase Auth for at bruge Stripe-handlinger.',
            'You must be signed in with Firebase Auth to use Stripe actions.'
          ),
        });
        return;
      }

      const idToken = await fbUser.getIdToken();
      const res = await fetch(`/api/stripe/${endpoint}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-firebase-token': idToken,
        },
        body: JSON.stringify({
          entityType,
          entityId,
          lang,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data?.url) {
        throw new Error(
          data?.error ||
            tx(
              lang,
              'Kunne ikke oprette Stripe-session.',
              'Could not create Stripe session.'
            )
        );
      }

      window.open(data.url, '_blank', 'noopener,noreferrer');
      onFeedback?.({
        type: 'success',
        text:
          endpoint === 'checkout'
            ? tx(
                lang,
                'Stripe Checkout blev åbnet i et nyt faneblad.',
                'Stripe Checkout opened in a new tab.'
              )
            : tx(
                lang,
                'Stripe Customer Portal blev åbnet i et nyt faneblad.',
                'Stripe Customer Portal opened in a new tab.'
              ),
      });
      await onRefreshData?.();
    } catch (error: any) {
      onFeedback?.({
        type: 'error',
        text:
          error?.message ||
          tx(lang, 'Stripe-handlingen fejlede.', 'Stripe action failed.'),
      });
    } finally {
      setStripeAction(null);
    }
  };

  const handleCancelEdit = () => {
    setIsEditing(false);
    setBillingForm(buildInitialBilling(billing, createdAt));
    setModulesForm(buildInitialModules(moduleAccess, subscriptionLevel));
  };

  const handleArrangementChange = (arrangement: BillingArrangement) => {
    setBillingForm((prev) => ({
      ...prev,
      arrangement,
      paymentStatus:
        arrangement === 'free_dtl_test'
          ? 'free'
          : prev.paymentStatus === 'free'
          ? 'pending'
          : prev.paymentStatus,
    }));
  };

  const handleApplyListPrice = () => {
    if (!isEditing || !canEdit || currentListPrice <= 0) return;
    setBillingForm((prev) => ({
      ...prev,
      currency: pricingCatalog.currency || prev.currency,
      basePrice: currentListPrice,
    }));
  };

  const handleToggleModule = (key: DTLModuleKey) => {
    if (!isEditing || !canEdit) return;
    const included = isModuleIncludedInPlan(subscriptionLevel, key);
    const catalogAddonPrice =
      pricingCatalog.currency === billingForm.currency
        ? Math.max(0, Number(pricingCatalog.moduleAddonsMonthly?.[key]) || 0)
        : 0;

    setModulesForm((prev) => {
      const current = prev[key];
      const nextEnabled = !(current?.enabled ?? included);
      const existingPrice = Number(current?.addonPrice) || 0;
      return {
        ...prev,
        [key]: {
          enabled: nextEnabled,
          isAddon: !included && nextEnabled,
          addonPrice:
            !included && nextEnabled
              ? existingPrice > 0
                ? existingPrice
                : catalogAddonPrice
              : existingPrice,
        },
      };
    });
  };

  const handleModuleAddonPriceChange = (key: DTLModuleKey, rawVal: string) => {
    if (!isEditing || !canEdit) return;
    const num = Math.max(0, Number(rawVal) || 0);
    setModulesForm((prev) => ({
      ...prev,
      [key]: {
        enabled: prev[key]?.enabled ?? true,
        isAddon: true,
        addonPrice: num,
      },
    }));
  };

  const handleResetModulesToPlan = () => {
    if (!isEditing || !canEdit) return;
    setModulesForm(buildInitialModules(undefined, subscriptionLevel));
  };

  const buildCleanBillingPayload = (source: DTLBillingInfo): DTLBillingInfo => ({
    arrangement: source.arrangement,
    paymentStatus:
      source.arrangement === 'free_dtl_test' ? 'free' : source.paymentStatus,
    currency: source.currency,
    billingInterval: source.billingInterval,
    basePrice: Math.max(0, Number(source.basePrice) || 0),
    discountType: source.discountType,
    discountValue:
      source.discountType === 'none'
        ? 0
        : Math.max(0, Number(source.discountValue) || 0),
    discountReason: (source.discountReason || '').trim(),
    freeReason: (source.freeReason || '').trim(),
    freeUntilDate: source.freeUntilDate || '',
    customerSince: source.customerSince || '',
    nextBillingDate: source.nextBillingDate || '',
    lastPaymentDate: source.lastPaymentDate || '',
    billingNotes: (source.billingNotes || '').trim(),
    payments: Array.isArray(source.payments) ? source.payments : [],
    companyName: (source.companyName || '').trim(),
    cvrOrVat: (source.cvrOrVat || '').trim(),
    eanNumber: (source.eanNumber || '').trim(),
    invoiceEmail: (source.invoiceEmail || '').trim(),
    invoiceAddress: (source.invoiceAddress || '').trim(),
    poReference: (source.poReference || '').trim(),
    paymentTermsDays:
      typeof source.paymentTermsDays === 'number' &&
      !Number.isNaN(source.paymentTermsDays)
        ? source.paymentTermsDays
        : 14,
    stripeCustomerId: (source.stripeCustomerId || '').trim(),
    stripeSubscriptionId: (source.stripeSubscriptionId || '').trim(),
  });

  const buildCleanModulesPayload = (
    source: DTLModuleAccessMap
  ): DTLModuleAccessMap => {
    const clean: DTLModuleAccessMap = {};
    DTL_MODULES_CATALOG.forEach((mod) => {
      const included = isModuleIncludedInPlan(subscriptionLevel, mod.key);
      const entry = source[mod.key];
      const enabled = entry ? !!entry.enabled : included;
      clean[mod.key] = {
        enabled,
        isAddon: !included && enabled,
        addonPrice:
          !included && enabled ? Math.max(0, Number(entry?.addonPrice) || 0) : 0,
      };
    });
    return clean;
  };

  const collectBillingChanges = (
    prev: DTLBillingInfo,
    next: DTLBillingInfo
  ): string[] => {
    const changes: string[] = [];
    if (prev.arrangement !== next.arrangement) {
      changes.push(
        `${tx(lang, 'Aftale', 'Agreement')}: ${prev.arrangement} → ${next.arrangement}`
      );
    }
    if (prev.paymentStatus !== next.paymentStatus) {
      changes.push(
        `${tx(lang, 'Status', 'Status')}: ${prev.paymentStatus} → ${next.paymentStatus}`
      );
    }
    if (prev.billingInterval !== next.billingInterval) {
      changes.push(
        `${tx(lang, 'Interval', 'Interval')}: ${prev.billingInterval} → ${next.billingInterval}`
      );
    }
    if (prev.currency !== next.currency) {
      changes.push(
        `${tx(lang, 'Valuta', 'Currency')}: ${prev.currency} → ${next.currency}`
      );
    }
    if (prev.basePrice !== next.basePrice) {
      changes.push(
        `${tx(lang, 'Basispris', 'Base price')}: ${prev.basePrice} → ${next.basePrice} ${next.currency}`
      );
    }
    if (
      prev.discountType !== next.discountType ||
      prev.discountValue !== next.discountValue
    ) {
      changes.push(
        `${tx(lang, 'Rabat', 'Discount')}: ${next.discountType} (${next.discountValue})`
      );
    }
    if (prev.customerSince !== next.customerSince) {
      changes.push(
        `${tx(lang, 'Kunde siden', 'Customer since')}: ${next.customerSince || '—'}`
      );
    }
    if (prev.nextBillingDate !== next.nextBillingDate) {
      changes.push(
        `${tx(lang, 'Næste betaling', 'Next billing')}: ${next.nextBillingDate || '—'}`
      );
    }
    if (prev.freeUntilDate !== next.freeUntilDate) {
      changes.push(
        `${tx(lang, 'Gratis til', 'Free until')}: ${next.freeUntilDate || '—'}`
      );
    }
    if (
      prev.companyName !== next.companyName ||
      prev.cvrOrVat !== next.cvrOrVat ||
      prev.eanNumber !== next.eanNumber ||
      prev.invoiceEmail !== next.invoiceEmail ||
      prev.invoiceAddress !== next.invoiceAddress ||
      prev.poReference !== next.poReference ||
      prev.paymentTermsDays !== next.paymentTermsDays
    ) {
      changes.push(tx(lang, 'B2B-fakturadata opdateret', 'B2B invoice details updated'));
    }
    if (
      prev.discountReason !== next.discountReason ||
      prev.freeReason !== next.freeReason ||
      prev.billingNotes !== next.billingNotes
    ) {
      changes.push(tx(lang, 'Noter/begrundelse opdateret', 'Notes/reason updated'));
    }
    return changes;
  };

  const collectModuleChanges = (
    prev: DTLModuleAccessMap,
    next: DTLModuleAccessMap
  ): string[] => {
    const changes: string[] = [];
    DTL_MODULES_CATALOG.forEach((mod) => {
      const p = prev[mod.key];
      const n = next[mod.key];
      const label = isEn ? mod.labelEn : mod.labelDa;
      if (!!p?.enabled !== !!n?.enabled) {
        changes.push(
          `${label}: ${
            n?.enabled ? tx(lang, 'Slået til', 'Enabled') : tx(lang, 'Slået fra', 'Disabled')
          }`
        );
      } else if (
        !!n?.enabled &&
        (Number(p?.addonPrice) || 0) !== (Number(n?.addonPrice) || 0)
      ) {
        changes.push(
          `${label}: +${Number(p?.addonPrice) || 0} → +${Number(n?.addonPrice) || 0}`
        );
      }
    });
    return changes;
  };

  const handleSaveAll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || !isEditing || isSaving) return;

    setIsSaving(true);
    onFeedback?.(null);

    try {
      const previousBilling = buildCleanBillingPayload(
        buildInitialBilling(billing, createdAt)
      );
      const previousModules = buildCleanModulesPayload(
        buildInitialModules(moduleAccess, subscriptionLevel)
      );

      const cleanBilling = buildCleanBillingPayload(billingForm);
      const cleanModules = buildCleanModulesPayload(modulesForm);

      await updateDoc(doc(db, collectionName, entityId), {
        billing: cleanBilling,
        moduleAccess: cleanModules,
        updatedAt: serverTimestamp(),
      });

      const billingChanges = collectBillingChanges(previousBilling, cleanBilling);
      const moduleChanges = collectModuleChanges(previousModules, cleanModules);

      if (billingChanges.length > 0) {
        await logBillingAudit({
          entityType,
          entityId,
          entityName,
          action: 'billing_updated',
          summary: tx(
            lang,
            `Opdaterede aftale og fakturadata (${billingChanges.length} ændring${
              billingChanges.length === 1 ? '' : 'er'
            }).`,
            `Updated billing agreement and invoice details (${billingChanges.length} change${
              billingChanges.length === 1 ? '' : 's'
            }).`
          ),
          details: billingChanges.join(' · '),
          performedBy: currentUser,
        });
      }

      if (moduleChanges.length > 0) {
        await logBillingAudit({
          entityType,
          entityId,
          entityName,
          action: 'modules_updated',
          summary: tx(
            lang,
            `Ændrede modul-adgang (${moduleChanges.length} modul${
              moduleChanges.length === 1 ? '' : 'er'
            }).`,
            `Updated module access (${moduleChanges.length} module${
              moduleChanges.length === 1 ? '' : 's'
            }).`
          ),
          details: moduleChanges.join(' · '),
          performedBy: currentUser,
        });
      }

      setBillingForm(cleanBilling);
      setModulesForm(cleanModules);
      setIsEditing(false);
      onSaved?.({ billing: cleanBilling, moduleAccess: cleanModules });
      onFeedback?.({
        type: 'success',
        text: tx(
          lang,
          `Økonomi og moduler for "${entityName}" blev gemt.`,
          `Billing and modules for "${entityName}" were saved.`
        ),
      });
      await onRefreshData?.();
    } catch (error) {
      console.error('Error saving billing & modules:', error);
      onFeedback?.({
        type: 'error',
        text: tx(
          lang,
          'Kunne ikke gemme økonomi- og modulindstillinger. Prøv igen.',
          'Could not save billing and module settings. Please try again.'
        ),
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddPayment = async () => {
    if (!canEdit || isSavingPayment) return;

    const amountNum = Number(newPayment.amount);
    if (!newPayment.date || Number.isNaN(amountNum) || amountNum < 0) {
      onFeedback?.({
        type: 'error',
        text: tx(
          lang,
          'Angiv venligst dato og et gyldigt beløb.',
          'Please enter a valid date and amount.'
        ),
      });
      return;
    }

    setIsSavingPayment(true);
    onFeedback?.(null);

    try {
      const record: DTLPaymentRecord = {
        id: `pay_${Date.now()}`,
        date: newPayment.date,
        amount: amountNum,
        currency: billingForm.currency,
        status: newPayment.status,
        description:
          newPayment.description.trim() ||
          `${subscriptionLevel} (${
            billingForm.billingInterval === 'yearly'
              ? tx(lang, 'Årlig', 'Yearly')
              : tx(lang, 'Månedlig', 'Monthly')
          })`,
        invoiceNumber: newPayment.invoiceNumber.trim(),
      };

      const nextPayments = [record, ...(billingForm.payments || [])];
      const nextBilling: DTLBillingInfo = buildCleanBillingPayload({
        ...billingForm,
        payments: nextPayments,
        lastPaymentDate:
          record.status === 'paid' ? record.date : billingForm.lastPaymentDate,
        paymentStatus:
          billingForm.arrangement === 'free_dtl_test'
            ? 'free'
            : record.status === 'paid'
            ? 'paid'
            : billingForm.paymentStatus,
      });

      await updateDoc(doc(db, collectionName, entityId), {
        billing: nextBilling,
        updatedAt: serverTimestamp(),
      });

      await logBillingAudit({
        entityType,
        entityId,
        entityName,
        action: 'payment_recorded',
        summary: tx(
          lang,
          `Registrerede ${formatCurrency(record.amount, record.currency, lang)} (${
            getPaymentStatusBadge(record.status, lang).label
          }).`,
          `Recorded ${formatCurrency(record.amount, record.currency, lang)} (${
            getPaymentStatusBadge(record.status, lang).label
          }).`
        ),
        details: [
          record.date,
          record.invoiceNumber
            ? `${tx(lang, 'Faktura', 'Invoice')}: ${record.invoiceNumber}`
            : null,
          record.description || null,
        ]
          .filter(Boolean)
          .join(' · '),
        performedBy: currentUser,
      });

      setBillingForm(nextBilling);
      setNewPayment({
        date: new Date().toISOString().slice(0, 10),
        amount: String(summary.netPeriodPrice || ''),
        status: 'paid',
        invoiceNumber: '',
        description: '',
      });
      setIsAddPaymentOpen(false);
      onSaved?.({ billing: nextBilling, moduleAccess: modulesForm });
      onFeedback?.({
        type: 'success',
        text: tx(lang, 'Betaling/faktura blev registreret.', 'Payment/invoice recorded.'),
      });
      await onRefreshData?.();
    } catch (error) {
      console.error('Error recording payment:', error);
      onFeedback?.({
        type: 'error',
        text: tx(
          lang,
          'Kunne ikke registrere betalingen. Prøv igen.',
          'Could not record payment. Please try again.'
        ),
      });
    } finally {
      setIsSavingPayment(false);
    }
  };

  const handleRemovePayment = async (paymentId: string) => {
    if (!canEdit || isSavingPayment) return;
    setIsSavingPayment(true);
    onFeedback?.(null);

    try {
      const removed = (billingForm.payments || []).find((p) => p.id === paymentId);
      const nextPayments = (billingForm.payments || []).filter(
        (p) => p.id !== paymentId
      );
      const nextBilling = buildCleanBillingPayload({
        ...billingForm,
        payments: nextPayments,
      });

      await updateDoc(doc(db, collectionName, entityId), {
        billing: nextBilling,
        updatedAt: serverTimestamp(),
      });

      await logBillingAudit({
        entityType,
        entityId,
        entityName,
        action: 'payment_removed',
        summary: removed
          ? tx(
              lang,
              `Fjernede postering på ${formatCurrency(
                removed.amount,
                removed.currency || billingForm.currency,
                lang
              )}.`,
              `Removed entry of ${formatCurrency(
                removed.amount,
                removed.currency || billingForm.currency,
                lang
              )}.`
            )
          : tx(lang, 'Fjernede en betalingspostering.', 'Removed a payment entry.'),
        details: removed
          ? [
              removed.date,
              removed.invoiceNumber
                ? `${tx(lang, 'Faktura', 'Invoice')}: ${removed.invoiceNumber}`
                : null,
              removed.description || null,
            ]
              .filter(Boolean)
              .join(' · ')
          : '',
        performedBy: currentUser,
      });

      setBillingForm(nextBilling);
      onSaved?.({ billing: nextBilling, moduleAccess: modulesForm });
      onFeedback?.({
        type: 'success',
        text: tx(lang, 'Postering blev fjernet.', 'Payment entry removed.'),
      });
      await onRefreshData?.();
    } catch (error) {
      console.error('Error removing payment:', error);
      onFeedback?.({
        type: 'error',
        text: tx(
          lang,
          'Kunne ikke fjerne posteringen.',
          'Could not remove payment entry.'
        ),
      });
    } finally {
      setIsSavingPayment(false);
    }
  };

  const renderField = (
    label: React.ReactNode,
    displayValue: string | undefined | null,
    control: React.ReactNode,
    colSpanClass = ''
  ) => (
    <div className={colSpanClass}>
      <label className={UI_CLASSES.label}>{label}</label>
      {isEditing && canEdit ? (
        control
      ) : (
        <div className="min-h-[34px] px-3 py-1.5 rounded-md bg-neutral-50 border border-neutral-200/80 text-xs font-semibold text-neutral-900 flex items-center">
          {displayValue && displayValue.trim() ? (
            displayValue
          ) : (
            <span className="text-neutral-400 font-normal">—</span>
          )}
        </div>
      )}
    </div>
  );

  const statusBadge = getPaymentStatusBadge(
    billingForm.arrangement === 'free_dtl_test'
      ? 'free'
      : billingForm.paymentStatus,
    lang
  );

  const intervalLabel =
    billingForm.billingInterval === 'yearly'
      ? tx(lang, 'Årlig', 'Yearly')
      : tx(lang, 'Månedlig', 'Monthly');

  const discountSummaryLabel =
    billingForm.arrangement === 'free_dtl_test'
      ? tx(lang, '100% (Gratis DTL-test)', '100% (Free DTL Test)')
      : billingForm.discountType === 'percent' && billingForm.discountValue > 0
      ? `${billingForm.discountValue}%`
      : billingForm.discountType === 'fixed' && billingForm.discountValue > 0
      ? formatCurrency(billingForm.discountValue, billingForm.currency, lang)
      : tx(lang, 'Ingen rabat', 'No discount');

  const sortedPayments = [...(billingForm.payments || [])].sort((a, b) =>
    (b.date || '').localeCompare(a.date || '')
  );

  const showListPriceHint =
    currentListPrice > 0 &&
    billingForm.arrangement === 'paid' &&
    billingForm.currency === pricingCatalog.currency &&
    billingForm.basePrice !== currentListPrice;

  return (
    <div className={GLOBAL_SPACING.stack}>
      {/* TOP-NØGLETAL (4 KORT) */}
      <div
        className={`grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 ${GLOBAL_SPACING.grid}`}
      >
        <div
          className={`bg-white rounded-lg border border-neutral-200 flex flex-col justify-between ${GLOBAL_SPACING.card}`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className={UI_CLASSES.label}>
              {tx(lang, 'Aftale & Status', 'Agreement & Status')}
            </span>
            <CreditCard className="w-3.5 h-3.5 text-orange-500 shrink-0" />
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <span
              className={`px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded ${statusBadge.style}`}
            >
              {statusBadge.label}
            </span>
            <span className="px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded bg-white text-neutral-900 border border-neutral-900">
              {subscriptionLevel}
            </span>
          </div>
          <p className="text-[11px] text-neutral-500 mt-2">
            {billingForm.arrangement === 'free_dtl_test'
              ? billingForm.freeUntilDate
                ? `${tx(lang, 'Gratis frem til', 'Free until')} ${billingForm.freeUntilDate}`
                : tx(lang, 'Gratis uden fast slutdato', 'Free with no end date')
              : `${tx(lang, 'Fakturering:', 'Billing:')} ${intervalLabel}`}
          </p>
        </div>

        <div
          className={`bg-white rounded-lg border border-neutral-200 flex flex-col justify-between ${GLOBAL_SPACING.card}`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className={UI_CLASSES.label}>
              {tx(lang, 'Netto-pris', 'Net Price')}
            </span>
            <Receipt className="w-3.5 h-3.5 text-orange-500 shrink-0" />
          </div>
          <div className="mt-1 text-base font-black text-neutral-900">
            {summary.isFree
              ? formatCurrency(0, billingForm.currency, lang)
              : `${formatCurrency(summary.netPeriodPrice, billingForm.currency, lang)}`}
            <span className="text-[10px] font-bold text-neutral-500 ml-1">
              /{' '}
              {billingForm.billingInterval === 'yearly'
                ? tx(lang, 'år', 'yr')
                : tx(lang, 'md.', 'mo')}
            </span>
          </div>
          <p className="text-[11px] text-neutral-500 mt-1.5">
            {summary.isFree
              ? tx(lang, 'DTL-testaftale (0 kr.)', 'DTL test agreement (0)')
              : `${tx(lang, 'Svarer til', 'Equivalent to')} ${formatCurrency(
                  summary.monthlyEquivalent,
                  billingForm.currency,
                  lang
                )} / ${tx(lang, 'md.', 'mo')}`}
          </p>
        </div>

        <div
          className={`bg-white rounded-lg border border-neutral-200 flex flex-col justify-between ${GLOBAL_SPACING.card}`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className={UI_CLASSES.label}>
              {tx(lang, 'Kundetid', 'Customer Tenure')}
            </span>
            <Calendar className="w-3.5 h-3.5 text-orange-500 shrink-0" />
          </div>
          <div className="mt-1 text-base font-black text-neutral-900">
            {tenure.label}
          </div>
          <p className="text-[11px] text-neutral-500 mt-1.5">
            {tx(lang, 'Kunde siden:', 'Customer since:')} {tenure.sinceDateLabel}
          </p>
        </div>

        <div
          className={`bg-white rounded-lg border border-neutral-200 flex flex-col justify-between ${GLOBAL_SPACING.card}`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className={UI_CLASSES.label}>
              {tx(lang, 'Aktive Moduler', 'Active Modules')}
            </span>
            <Layers className="w-3.5 h-3.5 text-orange-500 shrink-0" />
          </div>
          <div className="mt-1 text-base font-black text-neutral-900">
            {activeModulesCount} / {DTL_MODULES_CATALOG.length}
          </div>
          <p className="text-[11px] text-neutral-500 mt-1.5">
            {addonModulesCount > 0
              ? `${addonModulesCount} ${tx(lang, 'ekstra tilkøb', 'add-on modules')}`
              : tx(lang, 'Kun standardpakke', 'Standard plan only')}
          </p>
        </div>
      </div>

      {/* FORMULAR: AFTALE & BETALING + B2B-FAKTURADATA + MODUL-MATRIX */}
      <form onSubmit={handleSaveAll} className={GLOBAL_SPACING.stack}>
        {/* KORT 1: AFTALE, PRIS & RABAT */}
        <div className="bg-white rounded-lg border border-neutral-200 overflow-hidden">
          <div
            className={`border-b border-neutral-200 bg-neutral-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${GLOBAL_SPACING.card}`}
          >
            <div>
              <span className={UI_CLASSES.label}>
                {tx(lang, 'Licensaftale & Betaling', 'License Agreement & Billing')}
              </span>
              <h3 className="text-xs font-black uppercase tracking-wider text-neutral-900">
                {tx(
                  lang,
                  'Betalingsvilkår, Rabat & Kundetid',
                  'Payment Terms, Discounts & Tenure'
                )}
              </h3>
            </div>

            {canEdit && (
              <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                {!isEditing && billingForm.arrangement === 'paid' && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleStripeSession('checkout')}
                      disabled={stripeAction !== null}
                      className="h-8 inline-flex items-center gap-1.5 px-3 rounded-md border border-neutral-900 bg-white hover:bg-neutral-100 text-neutral-900 text-[10px] font-bold uppercase tracking-wider transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-orange-500" />
                      <span>
                        {stripeAction === 'checkout'
                          ? tx(lang, 'Åbner...', 'Opening...')
                          : tx(lang, 'Stripe Checkout', 'Stripe Checkout')}
                      </span>
                    </button>
                    {billingForm.stripeCustomerId && (
                      <button
                        type="button"
                        onClick={() => handleStripeSession('portal')}
                        disabled={stripeAction !== null}
                        className="h-8 inline-flex items-center gap-1.5 px-3 rounded-md border border-neutral-200 bg-white hover:border-neutral-900 text-neutral-700 text-[10px] font-bold uppercase tracking-wider transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-neutral-500" />
                        <span>
                          {stripeAction === 'portal'
                            ? tx(lang, 'Åbner...', 'Opening...')
                            : tx(lang, 'Stripe Portal', 'Stripe Portal')}
                        </span>
                      </button>
                    )}
                  </>
                )}

                {isEditing &&
                  billingForm.arrangement === 'paid' &&
                  currentListPrice > 0 && (
                    <button
                      type="button"
                      onClick={handleApplyListPrice}
                      className="h-8 inline-flex items-center gap-1.5 px-3 rounded-md border border-neutral-900 bg-white hover:bg-neutral-100 text-neutral-900 text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Tag className="w-3.5 h-3.5 text-orange-500" />
                      <span>
                        {tx(lang, 'Anvend listepris', 'Apply list price')} (
                        {formatCurrency(
                          currentListPrice,
                          pricingCatalog.currency,
                          lang
                        )}
                        )
                      </span>
                    </button>
                  )}

                {!isEditing ? (
                  <button
                    type="button"
                    onClick={() => setIsEditing(true)}
                    className="h-8 inline-flex items-center gap-1.5 px-3.5 rounded-md bg-black hover:bg-neutral-900 text-white text-[10px] font-black uppercase tracking-wider transition-colors cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5 text-orange-500" />
                    <span>{tx(lang, 'Rediger', 'Edit')}</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleCancelEdit}
                      disabled={isSaving}
                      className="h-8 inline-flex items-center gap-1 px-3 rounded-md border border-neutral-900 bg-white hover:bg-neutral-100 text-neutral-900 text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>{tx(lang, 'Annuller', 'Cancel')}</span>
                    </button>
                    <button
                      type="submit"
                      disabled={isSaving}
                      className="h-8 inline-flex items-center gap-1.5 px-3.5 rounded-md bg-orange-500 hover:bg-orange-600 text-white text-[10px] font-black uppercase tracking-wider transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>
                        {isSaving
                          ? tx(lang, 'Gemmer...', 'Saving...')
                          : tx(lang, 'Gem', 'Save')}
                      </span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          <div className={`${GLOBAL_SPACING.card} ${GLOBAL_SPACING.stack}`}>
            {/* RÆKKE 1: Aftaletype, Status, Kunde siden, Næste betaling */}
            <div
              className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 ${GLOBAL_SPACING.grid}`}
            >
              {renderField(
                tx(lang, 'Aftaletype', 'Agreement Type'),
                billingForm.arrangement === 'free_dtl_test'
                  ? tx(lang, 'Gratis (Tester for DTL)', 'Free (DTL Tester)')
                  : tx(lang, 'Betalende kunde', 'Paying Customer'),
                <select
                  className={UI_CLASSES.select}
                  value={billingForm.arrangement}
                  onChange={(e) =>
                    handleArrangementChange(e.target.value as BillingArrangement)
                  }
                >
                  <option value="paid">
                    {tx(lang, 'Betalende kunde', 'Paying Customer')}
                  </option>
                  <option value="free_dtl_test">
                    {tx(lang, 'Gratis (Tester for DTL)', 'Free (DTL Tester)')}
                  </option>
                </select>
              )}

              {renderField(
                tx(lang, 'Betalingsstatus', 'Payment Status'),
                statusBadge.label,
                billingForm.arrangement === 'free_dtl_test' ? (
                  <div className="min-h-[34px] px-3 py-1.5 rounded-md bg-neutral-100 border border-neutral-200 text-xs font-bold text-neutral-600 flex items-center">
                    {tx(lang, 'Gratis (DTL-test)', 'Free (DTL Test)')}
                  </div>
                ) : (
                  <select
                    className={UI_CLASSES.select}
                    value={billingForm.paymentStatus}
                    onChange={(e) =>
                      setBillingForm({
                        ...billingForm,
                        paymentStatus: e.target.value as PaymentStatus,
                      })
                    }
                  >
                    <option value="paid">{tx(lang, 'Betalt', 'Paid')}</option>
                    <option value="pending">
                      {tx(lang, 'Afventer betaling', 'Pending payment')}
                    </option>
                    <option value="overdue">{tx(lang, 'Forfalden', 'Overdue')}</option>
                  </select>
                )
              )}

              {renderField(
                tx(lang, 'Kunde siden', 'Customer Since'),
                billingForm.customerSince || tenure.sinceDateLabel,
                <input
                  type="date"
                  className={UI_CLASSES.input}
                  value={billingForm.customerSince || ''}
                  onChange={(e) =>
                    setBillingForm({ ...billingForm, customerSince: e.target.value })
                  }
                />
              )}

              {billingForm.arrangement === 'free_dtl_test'
                ? renderField(
                    tx(lang, 'Gratis testperiode til (valgfri)', 'Free Until (Optional)'),
                    billingForm.freeUntilDate,
                    <input
                      type="date"
                      className={UI_CLASSES.input}
                      value={billingForm.freeUntilDate || ''}
                      onChange={(e) =>
                        setBillingForm({
                          ...billingForm,
                          freeUntilDate: e.target.value,
                        })
                      }
                    />
                  )
                : renderField(
                    tx(lang, 'Næste fornyelse / betaling', 'Next Billing Date'),
                    billingForm.nextBillingDate,
                    <input
                      type="date"
                      className={UI_CLASSES.input}
                      value={billingForm.nextBillingDate || ''}
                      onChange={(e) =>
                        setBillingForm({
                          ...billingForm,
                          nextBillingDate: e.target.value,
                        })
                      }
                    />
                  )}
            </div>

            {/* RÆKKE 2: Betaling & Rabat ELLER Gratis-årsag */}
            {billingForm.arrangement === 'free_dtl_test' ? (
              <div
                className={`grid grid-cols-1 lg:grid-cols-2 pt-2 border-t border-neutral-100 ${GLOBAL_SPACING.grid}`}
              >
                {renderField(
                  tx(lang, 'Årsag til gratis adgang', 'Reason for Free Access'),
                  billingForm.freeReason,
                  <input
                    type="text"
                    placeholder={tx(
                      lang,
                      'F.eks. Pilotklub / Tester nye moduler for DTL',
                      'e.g. Pilot club / Testing new modules for DTL'
                    )}
                    className={UI_CLASSES.input}
                    value={billingForm.freeReason || ''}
                    onChange={(e) =>
                      setBillingForm({ ...billingForm, freeReason: e.target.value })
                    }
                  />
                )}

                {renderField(
                  tx(lang, 'Interne faktureringsnoter', 'Internal Billing Notes'),
                  billingForm.billingNotes,
                  <input
                    type="text"
                    placeholder={tx(
                      lang,
                      'F.eks. Aftalt overgang til betaling efter sæsonen',
                      'e.g. Agreed transition to paid plan after season'
                    )}
                    className={UI_CLASSES.input}
                    value={billingForm.billingNotes || ''}
                    onChange={(e) =>
                      setBillingForm({ ...billingForm, billingNotes: e.target.value })
                    }
                  />
                )}
              </div>
            ) : (
              <>
                <div
                  className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 pt-2 border-t border-neutral-100 ${GLOBAL_SPACING.grid}`}
                >
                  {renderField(
                    tx(lang, 'Faktureringsinterval', 'Billing Interval'),
                    intervalLabel,
                    <select
                      className={UI_CLASSES.select}
                      value={billingForm.billingInterval}
                      onChange={(e) =>
                        setBillingForm({
                          ...billingForm,
                          billingInterval: e.target.value as BillingInterval,
                        })
                      }
                    >
                      <option value="monthly">{tx(lang, 'Månedlig', 'Monthly')}</option>
                      <option value="yearly">{tx(lang, 'Årlig', 'Yearly')}</option>
                    </select>
                  )}

                  {renderField(
                    tx(lang, 'Valuta', 'Currency'),
                    billingForm.currency,
                    <select
                      className={UI_CLASSES.select}
                      value={billingForm.currency}
                      onChange={(e) =>
                        setBillingForm({
                          ...billingForm,
                          currency: e.target.value as BillingCurrency,
                        })
                      }
                    >
                      <option value="DKK">DKK</option>
                      <option value="EUR">EUR</option>
                      <option value="USD">USD</option>
                    </select>
                  )}

                  {renderField(
                    `${tx(lang, 'Basispris', 'Base Price')} (${billingForm.currency})`,
                    showListPriceHint
                      ? `${formatCurrency(
                          billingForm.basePrice,
                          billingForm.currency,
                          lang
                        )} (${tx(lang, 'Liste:', 'List:')} ${formatCurrency(
                          currentListPrice,
                          pricingCatalog.currency,
                          lang
                        )})`
                      : formatCurrency(
                          billingForm.basePrice,
                          billingForm.currency,
                          lang
                        ),
                    <input
                      type="number"
                      min={0}
                      step="1"
                      placeholder="0"
                      className={UI_CLASSES.input}
                      value={billingForm.basePrice || ''}
                      onChange={(e) =>
                        setBillingForm({
                          ...billingForm,
                          basePrice: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                    />
                  )}

                  {renderField(
                    tx(lang, 'Sidste betaling', 'Last Payment Date'),
                    billingForm.lastPaymentDate,
                    <input
                      type="date"
                      className={UI_CLASSES.input}
                      value={billingForm.lastPaymentDate || ''}
                      onChange={(e) =>
                        setBillingForm({
                          ...billingForm,
                          lastPaymentDate: e.target.value,
                        })
                      }
                    />
                  )}
                </div>

                <div
                  className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 pt-2 border-t border-neutral-100 ${GLOBAL_SPACING.grid}`}
                >
                  {renderField(
                    tx(lang, 'Rabattype', 'Discount Type'),
                    discountSummaryLabel,
                    <select
                      className={UI_CLASSES.select}
                      value={billingForm.discountType}
                      onChange={(e) =>
                        setBillingForm({
                          ...billingForm,
                          discountType: e.target.value as DiscountType,
                          discountValue:
                            e.target.value === 'none' ? 0 : billingForm.discountValue,
                        })
                      }
                    >
                      <option value="none">{tx(lang, 'Ingen rabat', 'No discount')}</option>
                      <option value="percent">{tx(lang, 'Procent (%)', 'Percentage (%)')}</option>
                      <option value="fixed">
                        {tx(lang, 'Fast beløb', 'Fixed amount')} ({billingForm.currency})
                      </option>
                    </select>
                  )}

                  {billingForm.discountType !== 'none' &&
                    renderField(
                      billingForm.discountType === 'percent'
                        ? tx(lang, 'Rabat (%)', 'Discount (%)')
                        : `${tx(lang, 'Rabatbeløb', 'Discount Amount')} (${billingForm.currency})`,
                      billingForm.discountType === 'percent'
                        ? `${billingForm.discountValue}%`
                        : formatCurrency(
                            billingForm.discountValue,
                            billingForm.currency,
                            lang
                          ),
                      <input
                        type="number"
                        min={0}
                        max={billingForm.discountType === 'percent' ? 100 : undefined}
                        step="1"
                        className={UI_CLASSES.input}
                        value={billingForm.discountValue || ''}
                        onChange={(e) =>
                          setBillingForm({
                            ...billingForm,
                            discountValue: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                      />
                    )}

                  {renderField(
                    tx(lang, 'Rabat- / aftalebegrundelse', 'Discount / Deal Reason'),
                    billingForm.discountReason,
                    <input
                      type="text"
                      placeholder={tx(
                        lang,
                        'F.eks. Partnerklub / Flerårig aftale',
                        'e.g. Partner club / Multi-year deal'
                      )}
                      className={UI_CLASSES.input}
                      value={billingForm.discountReason || ''}
                      onChange={(e) =>
                        setBillingForm({ ...billingForm, discountReason: e.target.value })
                      }
                    />,
                    billingForm.discountType === 'none' ? 'lg:col-span-2' : ''
                  )}

                  {renderField(
                    tx(lang, 'Faktureringsnoter', 'Billing Notes'),
                    billingForm.billingNotes,
                    <input
                      type="text"
                      placeholder={tx(
                        lang,
                        'Særlige aftaler eller bemærkninger...',
                        'Special terms or remarks...'
                      )}
                      className={UI_CLASSES.input}
                      value={billingForm.billingNotes || ''}
                      onChange={(e) =>
                        setBillingForm({ ...billingForm, billingNotes: e.target.value })
                      }
                    />
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {/* KORT 2: B2B-FAKTURADATA (CVR / EAN / FAKTURA-EMAIL / BETALINGSFRIST) */}
        <div className="bg-white rounded-lg border border-neutral-200 overflow-hidden">
          <div
            className={`border-b border-neutral-200 bg-neutral-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${GLOBAL_SPACING.card}`}
          >
            <div>
              <span className={UI_CLASSES.label}>
                {entityType === 'club'
                  ? tx(
                      lang,
                      'Fakturering & Juridiske Oplysninger',
                      'Billing & Legal Details'
                    )
                  : tx(
                      lang,
                      'Valgfri fakturering (klub / virksomhed)',
                      'Optional B2B billing (club / company)'
                    )}
              </span>
              <h3 className="text-xs font-black uppercase tracking-wider text-neutral-900 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-orange-500" />
                {tx(
                  lang,
                  'Fakturaoplysninger (B2B / CVR / EAN)',
                  'Invoice Details (B2B / VAT / EAN)'
                )}
              </h3>
            </div>
          </div>

          <div
            className={`${GLOBAL_SPACING.card} grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 ${GLOBAL_SPACING.grid}`}
          >
            {renderField(
              tx(lang, 'Juridisk navn / Virksomhed', 'Legal Name / Company'),
              billingForm.companyName,
              <input
                type="text"
                placeholder={
                  entityType === 'club'
                    ? tx(lang, 'F.eks. Esbjerg fB A/S', 'e.g. Club Name Ltd.')
                    : tx(lang, 'Valgfri klub eller firma', 'Optional club or company')
                }
                className={UI_CLASSES.input}
                value={billingForm.companyName || ''}
                onChange={(e) =>
                  setBillingForm({ ...billingForm, companyName: e.target.value })
                }
              />
            )}

            {renderField(
              tx(lang, 'CVR / VAT-nummer', 'CVR / VAT Number'),
              billingForm.cvrOrVat,
              <input
                type="text"
                placeholder="DK12345678"
                className={UI_CLASSES.input}
                value={billingForm.cvrOrVat || ''}
                onChange={(e) =>
                  setBillingForm({ ...billingForm, cvrOrVat: e.target.value })
                }
              />
            )}

            {renderField(
              tx(lang, 'EAN-nummer', 'EAN Number'),
              billingForm.eanNumber,
              <input
                type="text"
                placeholder="5798000000000"
                className={UI_CLASSES.input}
                value={billingForm.eanNumber || ''}
                onChange={(e) =>
                  setBillingForm({ ...billingForm, eanNumber: e.target.value })
                }
              />
            )}

            {renderField(
              tx(lang, 'Betalingsfrist', 'Payment Terms'),
              getPaymentTermsLabel(billingForm.paymentTermsDays, lang),
              <select
                className={UI_CLASSES.select}
                value={
                  typeof billingForm.paymentTermsDays === 'number' &&
                  !Number.isNaN(billingForm.paymentTermsDays)
                    ? billingForm.paymentTermsDays
                    : 14
                }
                onChange={(e) =>
                  setBillingForm({
                    ...billingForm,
                    paymentTermsDays: Number(e.target.value),
                  })
                }
              >
                {PAYMENT_TERMS_OPTIONS.map((opt) => (
                  <option key={opt.days} value={opt.days}>
                    {isEn ? opt.labelEn : opt.labelDa}
                  </option>
                ))}
              </select>
            )}

            {renderField(
              tx(lang, 'Faktura-email', 'Invoice Email'),
              billingForm.invoiceEmail,
              <input
                type="email"
                placeholder="faktura@klub.dk"
                className={UI_CLASSES.input}
                value={billingForm.invoiceEmail || ''}
                onChange={(e) =>
                  setBillingForm({ ...billingForm, invoiceEmail: e.target.value })
                }
              />
            )}

            {renderField(
              tx(lang, 'PO-nr. / Reference', 'PO / Reference'),
              billingForm.poReference,
              <input
                type="text"
                placeholder={tx(lang, 'F.eks. PO-2026-14', 'e.g. PO-2026-14')}
                className={UI_CLASSES.input}
                value={billingForm.poReference || ''}
                onChange={(e) =>
                  setBillingForm({ ...billingForm, poReference: e.target.value })
                }
              />
            )}

            {renderField(
              tx(lang, 'Fakturaadresse', 'Invoice Address'),
              billingForm.invoiceAddress,
              <input
                type="text"
                placeholder={tx(
                  lang,
                  'Vejnavn, postnr. og by',
                  'Street, postal code, and city'
                )}
                className={UI_CLASSES.input}
                value={billingForm.invoiceAddress || ''}
                onChange={(e) =>
                  setBillingForm({ ...billingForm, invoiceAddress: e.target.value })
                }
              />,
              'sm:col-span-2'
            )}
          </div>

          {(billingForm.stripeCustomerId || billingForm.stripeSubscriptionId) && (
            <div
              className={`border-t border-neutral-100 bg-neutral-50/70 flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] font-mono text-neutral-500 ${GLOBAL_SPACING.card}`}
            >
              {billingForm.stripeCustomerId && (
                <span>Stripe Customer: {billingForm.stripeCustomerId}</span>
              )}
              {billingForm.stripeSubscriptionId && (
                <span>Stripe Subscription: {billingForm.stripeSubscriptionId}</span>
              )}
            </div>
          )}
        </div>

        {/* KORT 3: MODUL-MATRIX & TILKØB */}
        <div className="bg-white rounded-lg border border-neutral-200 overflow-hidden">
          <div
            className={`border-b border-neutral-200 bg-neutral-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${GLOBAL_SPACING.card}`}
          >
            <div>
              <span className={UI_CLASSES.label}>
                {tx(lang, 'Funktionsadgang & Tilkøb', 'Feature Access & Add-ons')}
              </span>
              <h3 className="text-xs font-black uppercase tracking-wider text-neutral-900">
                {tx(lang, 'Aktive Moduler', 'Active Modules')} ({activeModulesCount}/
                {DTL_MODULES_CATALOG.length})
              </h3>
            </div>

            {isEditing && canEdit && (
              <button
                type="button"
                onClick={handleResetModulesToPlan}
                className="self-start sm:self-auto inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-neutral-900 bg-white hover:bg-neutral-100 text-[10px] font-bold uppercase tracking-wider text-neutral-900 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3 text-orange-500" />
                <span>
                  {tx(
                    lang,
                    `Nulstil til ${subscriptionLevel}`,
                    `Reset to ${subscriptionLevel}`
                  )}
                </span>
              </button>
            )}
          </div>

          <div
            className={`${GLOBAL_SPACING.card} grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 ${GLOBAL_SPACING.grid}`}
          >
            {DTL_MODULES_CATALOG.map((mod) => {
              const included = isModuleIncludedInPlan(subscriptionLevel, mod.key);
              const cfg = modulesForm[mod.key];
              const isEnabled = cfg ? !!cfg.enabled : included;
              const isAddon = isEnabled && !included;
              const isExcludedOverride = !isEnabled && included;

              return (
                <div
                  key={mod.key}
                  className={`rounded-lg border flex flex-col justify-between gap-2.5 transition-colors ${GLOBAL_SPACING.card} ${
                    isEnabled
                      ? 'bg-white border-neutral-900'
                      : 'bg-neutral-50 border-neutral-200 opacity-75'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-black text-neutral-900">
                        {isEn ? mod.labelEn : mod.labelDa}
                      </div>
                      <p className="text-[11px] text-neutral-500 mt-0.5 leading-snug">
                        {isEn ? mod.descEn : mod.descDa}
                      </p>
                    </div>

                    {isEditing && canEdit ? (
                      <button
                        type="button"
                        onClick={() => handleToggleModule(mod.key)}
                        aria-label={isEn ? mod.labelEn : mod.labelDa}
                        className={`w-5 h-5 rounded border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                          isEnabled
                            ? 'bg-orange-500 border-orange-500 text-white'
                            : 'bg-white border-neutral-300 text-transparent hover:border-orange-500'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" strokeWidth={3} />
                      </button>
                    ) : (
                      <span
                        className={`w-5 h-5 rounded flex items-center justify-center shrink-0 ${
                          isEnabled
                            ? 'bg-neutral-900 text-white'
                            : 'bg-neutral-200 text-neutral-400'
                        }`}
                      >
                        {isEnabled ? (
                          <Check className="w-3 h-3" strokeWidth={3} />
                        ) : (
                          <X className="w-3 h-3" strokeWidth={2.5} />
                        )}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-neutral-100">
                    {included && isEnabled && (
                      <span className="px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider rounded bg-neutral-100 text-neutral-700 border border-neutral-200">
                        {tx(
                          lang,
                          `Inkl. i ${subscriptionLevel}`,
                          `Incl. in ${subscriptionLevel}`
                        )}
                      </span>
                    )}
                    {isAddon && (
                      <span className="px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded bg-orange-500 text-white">
                        {tx(lang, 'Tilkøb', 'Add-on')}
                      </span>
                    )}
                    {isExcludedOverride && (
                      <span className="px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider rounded bg-white text-neutral-500 border border-neutral-300">
                        {tx(lang, 'Slået fra manuelt', 'Disabled manually')}
                      </span>
                    )}
                    {!included && !isEnabled && (
                      <span className="text-[10px] text-neutral-400">
                        {tx(lang, 'Ikke aktivt', 'Inactive')}
                      </span>
                    )}

                    {/* Tilkøbspris pr. måned når modulet er slået til uden for pakken */}
                    {isAddon &&
                      (isEditing && canEdit ? (
                        <div className="inline-flex items-center gap-1">
                          <span className="text-[9px] font-bold uppercase text-neutral-500">
                            +{billingForm.currency}/{tx(lang, 'md.', 'mo')}
                          </span>
                          <input
                            type="number"
                            min={0}
                            step="1"
                            value={cfg?.addonPrice || ''}
                            onChange={(e) =>
                              handleModuleAddonPriceChange(mod.key, e.target.value)
                            }
                            placeholder="0"
                            className="w-20 bg-neutral-50 border border-neutral-200 rounded px-2 py-0.5 text-xs font-bold text-neutral-900 focus:outline-none focus:border-orange-500"
                          />
                        </div>
                      ) : (
                        <span className="text-[10px] font-black text-neutral-900">
                          +
                          {formatCurrency(
                            cfg?.addonPrice || 0,
                            billingForm.currency,
                            lang
                          )}
                          /{tx(lang, 'md.', 'mo')}
                        </span>
                      ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </form>

      {/* KORT 4: BETALINGS- & FAKTURAHISTORIK */}
      <div className="bg-white rounded-lg border border-neutral-200 overflow-hidden">
        <div
          className={`border-b border-neutral-200 bg-neutral-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${GLOBAL_SPACING.card}`}
        >
          <div>
            <span className={UI_CLASSES.label}>
              {tx(lang, 'Regnskab & Historik', 'Accounting & History')}
            </span>
            <h3 className="text-xs font-black uppercase tracking-wider text-neutral-900">
              {tx(lang, 'Betalinger & Fakturaer', 'Payments & Invoices')} (
              {sortedPayments.length})
            </h3>
          </div>

          {canEdit && (
            <button
              type="button"
              onClick={() => {
                setNewPayment((prev) => ({
                  ...prev,
                  amount: prev.amount || String(summary.netPeriodPrice || 0),
                }));
                setIsAddPaymentOpen((prev) => !prev);
              }}
              className="self-start sm:self-auto h-8 inline-flex items-center gap-1.5 px-3 rounded-md border border-neutral-900 bg-white hover:bg-black hover:text-white text-[10px] font-black uppercase tracking-wider text-neutral-900 transition-colors cursor-pointer"
            >
              {isAddPaymentOpen ? (
                <X className="w-3.5 h-3.5 text-orange-500" />
              ) : (
                <Plus className="w-3.5 h-3.5 text-orange-500" strokeWidth={3} />
              )}
              <span>
                {isAddPaymentOpen
                  ? tx(lang, 'Luk', 'Close')
                  : tx(lang, 'Registrer betaling', 'Record Payment')}
              </span>
            </button>
          )}
        </div>

        {isAddPaymentOpen && canEdit && (
          <div
            className={`border-b border-neutral-200 bg-neutral-50 ${GLOBAL_SPACING.card} ${GLOBAL_SPACING.stack}`}
          >
            <div
              className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 ${GLOBAL_SPACING.grid}`}
            >
              <div>
                <label className={UI_CLASSES.label}>{tx(lang, 'Dato *', 'Date *')}</label>
                <input
                  type="date"
                  className={UI_CLASSES.input}
                  value={newPayment.date}
                  onChange={(e) =>
                    setNewPayment({ ...newPayment, date: e.target.value })
                  }
                />
              </div>
              <div>
                <label className={UI_CLASSES.label}>
                  {tx(lang, 'Beløb *', 'Amount *')} ({billingForm.currency})
                </label>
                <input
                  type="number"
                  min={0}
                  step="1"
                  placeholder="0"
                  className={UI_CLASSES.input}
                  value={newPayment.amount}
                  onChange={(e) =>
                    setNewPayment({ ...newPayment, amount: e.target.value })
                  }
                />
              </div>
              <div>
                <label className={UI_CLASSES.label}>Status</label>
                <select
                  className={UI_CLASSES.select}
                  value={newPayment.status}
                  onChange={(e) =>
                    setNewPayment({
                      ...newPayment,
                      status: e.target.value as 'paid' | 'pending' | 'overdue',
                    })
                  }
                >
                  <option value="paid">{tx(lang, 'Betalt', 'Paid')}</option>
                  <option value="pending">{tx(lang, 'Afventer', 'Pending')}</option>
                  <option value="overdue">{tx(lang, 'Forfalden', 'Overdue')}</option>
                </select>
              </div>
              <div>
                <label className={UI_CLASSES.label}>
                  {tx(lang, 'Fakturanr.', 'Invoice No.')}
                </label>
                <input
                  type="text"
                  placeholder="INV-2026-001"
                  className={UI_CLASSES.input}
                  value={newPayment.invoiceNumber}
                  onChange={(e) =>
                    setNewPayment({ ...newPayment, invoiceNumber: e.target.value })
                  }
                />
              </div>
              <div>
                <label className={UI_CLASSES.label}>
                  {tx(lang, 'Beskrivelse', 'Description')}
                </label>
                <input
                  type="text"
                  placeholder={tx(lang, 'F.eks. Q1 licens', 'e.g. Q1 license')}
                  className={UI_CLASSES.input}
                  value={newPayment.description}
                  onChange={(e) =>
                    setNewPayment({ ...newPayment, description: e.target.value })
                  }
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleAddPayment}
                disabled={isSavingPayment}
                className="h-8 px-4 rounded-md bg-black hover:bg-neutral-900 text-white text-[10px] font-black uppercase tracking-wider transition-colors disabled:opacity-50 cursor-pointer"
              >
                {isSavingPayment
                  ? tx(lang, 'Gemmer...', 'Saving...')
                  : tx(lang, 'Gem postering', 'Save Entry')}
              </button>
            </div>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-neutral-200">
            <thead className="bg-white">
              <tr>
                <th
                  className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                >
                  {tx(lang, 'Dato', 'Date')}
                </th>
                <th
                  className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                >
                  {tx(lang, 'Fakturanr.', 'Invoice No.')}
                </th>
                <th
                  className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                >
                  {tx(lang, 'Beskrivelse', 'Description')}
                </th>
                <th
                  className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                >
                  {tx(lang, 'Beløb', 'Amount')}
                </th>
                <th
                  className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                >
                  Status
                </th>
                {canEdit && (
                  <th
                    className={`${GLOBAL_SPACING.cell} text-right text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                  >
                    {tx(lang, 'Handling', 'Action')}
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-neutral-100">
              {sortedPayments.map((p) => {
                const badge = getPaymentStatusBadge(p.status, lang);
                return (
                  <tr key={p.id} className="hover:bg-neutral-50 transition-colors">
                    <td className={`${GLOBAL_SPACING.cell} text-xs font-semibold text-neutral-900 whitespace-nowrap`}>
                      {p.date}
                    </td>
                    <td className={`${GLOBAL_SPACING.cell} text-xs font-mono text-neutral-600 whitespace-nowrap`}>
                      {p.invoiceNumber || '—'}
                    </td>
                    <td className={`${GLOBAL_SPACING.cell} text-xs text-neutral-700`}>
                      {p.description || '—'}
                    </td>
                    <td className={`${GLOBAL_SPACING.cell} text-xs font-black text-neutral-900 whitespace-nowrap`}>
                      {formatCurrency(p.amount, p.currency || billingForm.currency, lang)}
                    </td>
                    <td className={`${GLOBAL_SPACING.cell} whitespace-nowrap`}>
                      <span
                        className={`px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded ${badge.style}`}
                      >
                        {badge.label}
                      </span>
                    </td>
                    {canEdit && (
                      <td className={`${GLOBAL_SPACING.cell} text-right whitespace-nowrap`}>
                        <button
                          type="button"
                          onClick={() => handleRemovePayment(p.id)}
                          disabled={isSavingPayment}
                          title={tx(lang, 'Fjern postering', 'Remove entry')}
                          className="inline-flex items-center justify-center p-1 rounded-md border border-neutral-200 bg-white text-neutral-400 hover:border-orange-500 hover:bg-orange-500 hover:text-white transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
              {sortedPayments.length === 0 && (
                <tr>
                  <td
                    colSpan={canEdit ? 6 : 5}
                    className={`${GLOBAL_SPACING.cell} text-center text-xs text-neutral-400`}
                  >
                    {tx(
                      lang,
                      'Ingen betalinger eller fakturaer registreret endnu.',
                      'No payments or invoices recorded yet.'
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}