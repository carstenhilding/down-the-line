// components/super-admin/PricingCatalogPanel.tsx
'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  Pencil,
  Save,
  X,
  Tag,
  Layers,
  Clock,
} from 'lucide-react';
import {
  SubscriptionLevel,
  DTLModuleKey,
  DTLPricingCatalog,
  BillingCurrency,
} from '@/lib/server/data';
import { useUser } from '@/components/UserContext';
import {
  GLOBAL_SPACING,
  UI_CLASSES,
  subscriptionLevels,
  individualSubscriptionLevels,
  DTL_MODULES_CATALOG,
  FeedbackMessage,
  tx,
  formatCurrency,
  getSubDescription,
  savePricingCatalog,
  logBillingAudit,
  createDefaultPricingCatalog,
  parseAnyDateMs,
} from './superAdminConfig';

interface PricingCatalogPanelProps {
  catalog: DTLPricingCatalog;
  lang: string;
  canEdit: boolean;
  onSaved: (nextCatalog: DTLPricingCatalog) => void;
  onFeedback: (msg: FeedbackMessage | null) => void;
}

const cloneCatalog = (source: DTLPricingCatalog): DTLPricingCatalog => {
  const defaults = createDefaultPricingCatalog();
  const plans: DTLPricingCatalog['plans'] = {};
  subscriptionLevels.forEach((level) => {
    plans[level] = {
      monthly: Math.max(
        0,
        Number(source.plans?.[level]?.monthly ?? defaults.plans?.[level]?.monthly) || 0
      ),
      yearly: Math.max(
        0,
        Number(source.plans?.[level]?.yearly ?? defaults.plans?.[level]?.yearly) || 0
      ),
      stripeMonthlyPriceId:
        typeof source.plans?.[level]?.stripeMonthlyPriceId === 'string'
          ? source.plans[level]!.stripeMonthlyPriceId!.trim()
          : '',
      stripeYearlyPriceId:
        typeof source.plans?.[level]?.stripeYearlyPriceId === 'string'
          ? source.plans[level]!.stripeYearlyPriceId!.trim()
          : '',
    };
  });

  const moduleAddonsMonthly: DTLPricingCatalog['moduleAddonsMonthly'] = {};
  const moduleAddonStripePriceIds: DTLPricingCatalog['moduleAddonStripePriceIds'] = {};
  DTL_MODULES_CATALOG.forEach((mod) => {
    moduleAddonsMonthly[mod.key] = Math.max(
      0,
      Number(
        source.moduleAddonsMonthly?.[mod.key] ??
          defaults.moduleAddonsMonthly?.[mod.key]
      ) || 0
    );
    moduleAddonStripePriceIds[mod.key] =
      typeof source.moduleAddonStripePriceIds?.[mod.key] === 'string'
        ? source.moduleAddonStripePriceIds[mod.key]!.trim()
        : '';
  });

  return {
    currency: source.currency || 'DKK',
    plans,
    moduleAddonsMonthly,
    moduleAddonStripePriceIds,
    updatedAt: source.updatedAt,
    updatedByName: source.updatedByName,
  };
};

const formatUpdatedTimestamp = (value: any, lang: string): string | null => {
  const ms = parseAnyDateMs(value);
  if (!ms) return null;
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

export default function PricingCatalogPanel({
  catalog,
  lang,
  canEdit,
  onSaved,
  onFeedback,
}: PricingCatalogPanelProps) {
  const isEn = lang === 'en';
  const { user: currentUser } = useUser();

  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [form, setForm] = useState<DTLPricingCatalog>(() => cloneCatalog(catalog));

  useEffect(() => {
    if (!isEditing) {
      setForm(cloneCatalog(catalog));
    }
  }, [catalog, isEditing]);

  useEffect(() => {
    if (!canEdit && isEditing) {
      setIsEditing(false);
    }
  }, [canEdit, isEditing]);

  const clubLevels = useMemo(
    () =>
      subscriptionLevels.filter(
        (level) => !individualSubscriptionLevels.includes(level)
      ),
    []
  );

  const lastUpdatedLabel = useMemo(
    () => formatUpdatedTimestamp(catalog.updatedAt, lang),
    [catalog.updatedAt, lang]
  );

  const handleCancelEdit = () => {
    setForm(cloneCatalog(catalog));
    setIsEditing(false);
  };

  const handlePlanPriceChange = (
    level: SubscriptionLevel,
    field: 'monthly' | 'yearly',
    rawValue: string
  ) => {
    const numeric = Math.max(0, Number(rawValue) || 0);
    setForm((prev) => ({
      ...prev,
      plans: {
        ...prev.plans,
        [level]: {
          monthly: prev.plans?.[level]?.monthly || 0,
          yearly: prev.plans?.[level]?.yearly || 0,
          stripeMonthlyPriceId: prev.plans?.[level]?.stripeMonthlyPriceId || '',
          stripeYearlyPriceId: prev.plans?.[level]?.stripeYearlyPriceId || '',
          [field]: numeric,
        },
      },
    }));
  };

  const handlePlanStripeIdChange = (
    level: SubscriptionLevel,
    field: 'stripeMonthlyPriceId' | 'stripeYearlyPriceId',
    rawValue: string
  ) => {
    setForm((prev) => ({
      ...prev,
      plans: {
        ...prev.plans,
        [level]: {
          monthly: prev.plans?.[level]?.monthly || 0,
          yearly: prev.plans?.[level]?.yearly || 0,
          stripeMonthlyPriceId: prev.plans?.[level]?.stripeMonthlyPriceId || '',
          stripeYearlyPriceId: prev.plans?.[level]?.stripeYearlyPriceId || '',
          [field]: rawValue,
        },
      },
    }));
  };

  const handleAddonPriceChange = (key: DTLModuleKey, rawValue: string) => {
    const numeric = Math.max(0, Number(rawValue) || 0);
    setForm((prev) => ({
      ...prev,
      moduleAddonsMonthly: {
        ...prev.moduleAddonsMonthly,
        [key]: numeric,
      },
    }));
  };

  const handleAddonStripeIdChange = (key: DTLModuleKey, rawValue: string) => {
    setForm((prev) => ({
      ...prev,
      moduleAddonStripePriceIds: {
        ...prev.moduleAddonStripePriceIds,
        [key]: rawValue,
      },
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || !isEditing || isSaving) return;

    setIsSaving(true);
    onFeedback(null);

    try {
      const previous = cloneCatalog(catalog);
      const next = cloneCatalog(form);

      // Find hvilke priser eller Stripe-ID'er der blev ændret til auditloggen
      const changes: string[] = [];
      if (previous.currency !== next.currency) {
        changes.push(
          `${tx(lang, 'Valuta', 'Currency')}: ${previous.currency} → ${next.currency}`
        );
      }

      subscriptionLevels.forEach((level) => {
        const oldEntry = previous.plans[level] || { monthly: 0, yearly: 0 };
        const newEntry = next.plans[level] || { monthly: 0, yearly: 0 };
        const priceChanged =
          oldEntry.monthly !== newEntry.monthly ||
          oldEntry.yearly !== newEntry.yearly;
        const stripeChanged =
          (oldEntry.stripeMonthlyPriceId || '') !==
            (newEntry.stripeMonthlyPriceId || '') ||
          (oldEntry.stripeYearlyPriceId || '') !==
            (newEntry.stripeYearlyPriceId || '');

        if (priceChanged) {
          changes.push(
            `${level} (${newEntry.monthly}/${tx(lang, 'md.', 'mo')}, ${newEntry.yearly}/${tx(
              lang,
              'år',
              'yr'
            )})`
          );
        } else if (stripeChanged) {
          changes.push(`${level} (Stripe ID)`);
        }
      });

      DTL_MODULES_CATALOG.forEach((mod) => {
        const oldPrice = previous.moduleAddonsMonthly[mod.key] || 0;
        const newPrice = next.moduleAddonsMonthly[mod.key] || 0;
        const oldStripe = previous.moduleAddonStripePriceIds?.[mod.key] || '';
        const newStripe = next.moduleAddonStripePriceIds?.[mod.key] || '';
        if (oldPrice !== newPrice) {
          changes.push(
            `${isEn ? mod.labelEn : mod.labelDa}: ${oldPrice} → ${newPrice}`
          );
        } else if (oldStripe !== newStripe) {
          changes.push(`${isEn ? mod.labelEn : mod.labelDa} (Stripe ID)`);
        }
      });

      await savePricingCatalog(next, currentUser);

      await logBillingAudit({
        entityType: 'pricing_catalog',
        entityId: 'pricing',
        entityName: tx(lang, 'Central Prisliste', 'Central Pricing Catalog'),
        action: 'pricing_updated',
        summary:
          changes.length > 0
            ? tx(
                lang,
                `Opdaterede ${changes.length} prispost(er) i standardprislisten (${next.currency}).`,
                `Updated ${changes.length} pricing item(s) in the standard catalog (${next.currency}).`
              )
            : tx(
                lang,
                `Gemte prisliste uden beløbsændringer (${next.currency}).`,
                `Saved pricing catalog with no amount changes (${next.currency}).`
              ),
        details: changes.join(' · '),
        performedBy: currentUser,
      });

      const savedSnapshot: DTLPricingCatalog = {
        ...next,
        updatedAt: Date.now(),
        updatedByName:
          currentUser?.name || currentUser?.email || 'Super Admin',
      };

      setForm(savedSnapshot);
      setIsEditing(false);
      onSaved(savedSnapshot);
      onFeedback({
        type: 'success',
        text: tx(
          lang,
          'Den centrale prisliste blev gemt.',
          'The central pricing catalog has been saved.'
        ),
      });
    } catch (error) {
      console.error('Error saving pricing catalog:', error);
      onFeedback({
        type: 'error',
        text: tx(
          lang,
          'Kunne ikke gemme prislisten. Prøv igen.',
          'Could not save the pricing catalog. Please try again.'
        ),
      });
    } finally {
      setIsSaving(false);
    }
  };

  const renderPlanTable = (
    title: string,
    subtitle: string,
    levels: SubscriptionLevel[]
  ) => (
    <div className="bg-white rounded-lg border border-neutral-200 overflow-hidden">
      <div
        className={`border-b border-neutral-200 bg-neutral-50 ${GLOBAL_SPACING.card}`}
      >
        <span className={UI_CLASSES.label}>{subtitle}</span>
        <h3 className="text-xs font-black uppercase tracking-wider text-neutral-900">
          {title} ({levels.length})
        </h3>
      </div>

      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-neutral-200">
          <thead className="bg-white">
            <tr>
              <th
                className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
              >
                {tx(lang, 'Pakke', 'Plan')}
              </th>
              <th
                className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider w-48 min-w-[12rem]`}
              >
                {tx(lang, 'Månedspris', 'Monthly Price')} ({form.currency})
              </th>
              <th
                className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider w-48 min-w-[12rem]`}
              >
                {tx(lang, 'Årspris', 'Yearly Price')} ({form.currency})
              </th>
              <th
                className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
              >
                {tx(lang, 'Effektiv / md. (Årsaftale)', 'Eff. / mo (Yearly)')}
              </th>
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-neutral-100">
            {levels.map((level) => {
              const entry = form.plans?.[level] || {
                monthly: 0,
                yearly: 0,
                stripeMonthlyPriceId: '',
                stripeYearlyPriceId: '',
              };
              const monthly = Math.max(0, Number(entry.monthly) || 0);
              const yearly = Math.max(0, Number(entry.yearly) || 0);
              const effMonthly = yearly > 0 ? Math.round(yearly / 12) : 0;
              const annualListTotal = monthly * 12;
              const savedPct =
                annualListTotal > 0 && yearly > 0 && yearly < annualListTotal
                  ? Math.round(
                      ((annualListTotal - yearly) / annualListTotal) * 100
                    )
                  : 0;

              return (
                <tr
                  key={level}
                  className="hover:bg-neutral-50 transition-colors"
                >
                  <td className={GLOBAL_SPACING.cell}>
                    <div className="flex flex-col gap-1">
                      <div>
                        <span className="px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded bg-white text-neutral-900 border border-neutral-900">
                          {level}
                        </span>
                      </div>
                      <span className="text-[11px] text-neutral-500 leading-snug">
                        {getSubDescription(level, lang)}
                      </span>
                    </div>
                  </td>

                  <td
                    className={`${GLOBAL_SPACING.cell} align-top ${
                      isEditing && canEdit ? '' : 'whitespace-nowrap'
                    }`}
                  >
                    {isEditing && canEdit ? (
                      <div className="flex flex-col gap-1.5 w-full">
                        <input
                          type="number"
                          min={0}
                          step="1"
                          placeholder="0"
                          className={UI_CLASSES.input}
                          value={monthly || ''}
                          onChange={(e) =>
                            handlePlanPriceChange(level, 'monthly', e.target.value)
                          }
                        />
                        <input
                          type="text"
                          placeholder="price_... (valgfri)"
                          aria-label={`${level} Stripe Monthly Price ID`}
                          className="w-full bg-white border border-neutral-200 rounded-md px-2 py-1 text-[10px] font-mono text-neutral-600 placeholder:text-neutral-300 focus:outline-none focus:border-orange-500"
                          value={entry.stripeMonthlyPriceId || ''}
                          onChange={(e) =>
                            handlePlanStripeIdChange(
                              level,
                              'stripeMonthlyPriceId',
                              e.target.value
                            )
                          }
                        />
                      </div>
                    ) : (
                      <div className="flex flex-col gap-0.5">
                        <span className="text-xs font-normal text-neutral-900">
                          {formatCurrency(monthly, form.currency, lang)}
                        </span>
                        {entry.stripeMonthlyPriceId && (
                          <span className="text-[9px] font-mono text-neutral-400">
                            {entry.stripeMonthlyPriceId}
                          </span>
                        )}
                      </div>
                    )}
                  </td>

                  <td
                 className={`${GLOBAL_SPACING.cell} align-top ${
                   isEditing && canEdit ? '' : 'whitespace-nowrap'
                 }`}
               >
                 {isEditing && canEdit ? (
                   <div className="flex flex-col gap-1.5 w-full">
                        <input
                          type="number"
                          min={0}
                          step="1"
                          placeholder="0"
                          className={UI_CLASSES.input}
                          value={yearly || ''}
                          onChange={(e) =>
                            handlePlanPriceChange(level, 'yearly', e.target.value)
                          }
                        />
                        <input
                          type="text"
                          placeholder="price_... (valgfri)"
                          aria-label={`${level} Stripe Yearly Price ID`}
                          className="w-full bg-white border border-neutral-200 rounded-md px-2 py-1 text-[10px] font-mono text-neutral-600 placeholder:text-neutral-300 focus:outline-none focus:border-orange-500"
                          value={entry.stripeYearlyPriceId || ''}
                          onChange={(e) =>
                            handlePlanStripeIdChange(
                              level,
                              'stripeYearlyPriceId',
                              e.target.value
                            )
                          }
                        />
                      </div>
                    ) : (
                      <div className="flex flex-col gap-0.5">
                        <span className="text-xs font-normal text-neutral-900">
                          {formatCurrency(yearly, form.currency, lang)}
                        </span>
                        {entry.stripeYearlyPriceId && (
                          <span className="text-[9px] font-mono text-neutral-400">
                            {entry.stripeYearlyPriceId}
                          </span>
                        )}
                      </div>
                    )}
                  </td>

                  <td className={`${GLOBAL_SPACING.cell} whitespace-nowrap align-top`}>
                    {yearly > 0 ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-normal text-neutral-700">
                          {formatCurrency(effMonthly, form.currency, lang)} /{' '}
                          {tx(lang, 'md.', 'mo')}
                        </span>
                        {savedPct > 0 && (
                          <span className="px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider rounded bg-neutral-100 text-neutral-700 border border-neutral-200">
                            -{savedPct}%
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="text-xs text-neutral-400">—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <form onSubmit={handleSave} className={GLOBAL_SPACING.stack}>
      {/* HEADER-KORT FOR PRISLISTEN */}
      <div
        className={`bg-white rounded-lg border border-neutral-200 flex flex-col lg:flex-row lg:items-center justify-between ${GLOBAL_SPACING.grid} ${GLOBAL_SPACING.card}`}
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Tag className="w-4 h-4 text-orange-500 shrink-0" />
            <h2 className="text-xs 2xl:text-sm font-black uppercase tracking-wider text-neutral-900">
              {tx(
                lang,
                'Central Prisliste (Standardpriser)',
                'Central Pricing Catalog (List Prices)'
              )}
            </h2>
            {!isEditing && (
              <span className="px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded bg-white text-neutral-900 border border-neutral-900">
                {form.currency}
              </span>
            )}
          </div>
          <p className="text-[11px] text-neutral-500 mt-1">
            {tx(
              lang,
              'Bruges som referencepris, når I opsætter abonnementer og modul-tilkøb. Valgfrie Stripe Price ID’er (price_...) kobles på under Rediger.',
              'Used as the reference list price for subscriptions and module add-ons. Optional Stripe Price IDs (price_...) can be linked in Edit mode.'
            )}
          </p>
          {lastUpdatedLabel && (
            <p className="text-[10px] text-neutral-400 mt-1 inline-flex items-center gap-1">
              <Clock className="w-3 h-3" />
              {tx(lang, 'Sidst opdateret:', 'Last updated:')} {lastUpdatedLabel}
              {catalog.updatedByName ? ` · ${catalog.updatedByName}` : ''}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isEditing && canEdit && (
            <div className="w-28">
              <select
                aria-label={tx(lang, 'Standardvaluta', 'Default currency')}
                className={UI_CLASSES.select}
                value={form.currency}
                onChange={(e) =>
                  setForm({
                    ...form,
                    currency: e.target.value as BillingCurrency,
                  })
                }
              >
                <option value="DKK">DKK</option>
                <option value="EUR">EUR</option>
                <option value="USD">USD</option>
              </select>
            </div>
          )}

          {canEdit &&
            (!isEditing ? (
              <button
                type="button"
                onClick={() => setIsEditing(true)}
                className="h-8 inline-flex items-center gap-1.5 px-3.5 rounded-md bg-black hover:bg-neutral-900 text-white text-[10px] font-black uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap"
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
                  className="h-8 inline-flex items-center gap-1 px-3 rounded-md border border-neutral-900 bg-white hover:bg-neutral-100 text-neutral-900 text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>{tx(lang, 'Annuller', 'Cancel')}</span>
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="h-8 inline-flex items-center gap-1.5 px-3.5 rounded-md bg-orange-500 hover:bg-orange-600 text-white text-[10px] font-black uppercase tracking-wider transition-colors disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>
                    {isSaving
                      ? tx(lang, 'Gemmer...', 'Saving...')
                      : tx(lang, 'Gem', 'Save')}
                  </span>
                </button>
              </>
            ))}
        </div>
      </div>

      {/* TABEL 1: INDIVIDUELLE LICENSER */}
      {renderPlanTable(
        tx(lang, 'Individuelle Licenser', 'Individual Licenses'),
        tx(lang, 'Trænere & Enkeltbrugere', 'Coaches & Standalone Users'),
        individualSubscriptionLevels
      )}

      {/* TABEL 2: KLUB- & FORBUNDSLICENSER */}
      {renderPlanTable(
        tx(lang, 'Klub- & Forbundslicenser', 'Club & Federation Licenses'),
        tx(lang, 'Bredde, Akademi, Pro & Forbund', 'Grassroots, Academy, Pro & Federation'),
        clubLevels
      )}

      {/* SEKTION 3: MODUL-TILKØB */}
      <div className="bg-white rounded-lg border border-neutral-200 overflow-hidden">
        <div
          className={`border-b border-neutral-200 bg-neutral-50 ${GLOBAL_SPACING.card}`}
        >
          <span className={UI_CLASSES.label}>
            {tx(
              lang,
              'Ekstra Moduler (Pris pr. måned uden for pakken)',
              'Add-on Modules (Monthly price outside base plan)'
            )}
          </span>
          <h3 className="text-xs font-black uppercase tracking-wider text-neutral-900 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-orange-500" />
            {tx(lang, 'Modul-tilkøb Prisliste', 'Module Add-on Pricing')} (
            {DTL_MODULES_CATALOG.length})
          </h3>
        </div>

        <div
          className={`${GLOBAL_SPACING.card} grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 ${GLOBAL_SPACING.grid}`}
        >
          {DTL_MODULES_CATALOG.map((mod) => {
            const addonMonthly = Math.max(
              0,
              Number(form.moduleAddonsMonthly?.[mod.key]) || 0
            );
            const addonStripeId =
              form.moduleAddonStripePriceIds?.[mod.key] || '';
            return (
              <div
                key={mod.key}
                className={`rounded-lg border border-neutral-200 bg-neutral-50 flex flex-col justify-between gap-2.5 ${GLOBAL_SPACING.card}`}
              >
                <div>
                  <div className="text-xs font-black text-neutral-900">
                    {isEn ? mod.labelEn : mod.labelDa}
                  </div>
                  <p className="text-[11px] text-neutral-500 mt-0.5 leading-snug">
                    {isEn ? mod.descEn : mod.descDa}
                  </p>
                </div>

                <div className="pt-2 border-t border-neutral-200/80 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[9px] font-bold uppercase tracking-wider text-neutral-500">
                      {tx(lang, 'Tilkøbspris / md.', 'Add-on price / mo')}
                    </span>

                    {isEditing && canEdit ? (
                      <div className="inline-flex items-center gap-1.5">
                        <input
                          type="number"
                          min={0}
                          step="1"
                          placeholder="0"
                          className="w-24 bg-white border border-neutral-200 rounded-md px-2 py-1 text-xs font-normal text-neutral-900 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500"
                          value={addonMonthly || ''}
                          onChange={(e) =>
                            handleAddonPriceChange(mod.key, e.target.value)
                          }
                        />
                        <span className="text-[10px] font-bold text-neutral-500">
                          {form.currency}
                        </span>
                      </div>
                    ) : (
                      <span className="text-xs font-normal text-neutral-900">
                        {formatCurrency(addonMonthly, form.currency, lang)} /{' '}
                        {tx(lang, 'md.', 'mo')}
                      </span>
                    )}
                  </div>

                  {isEditing && canEdit ? (
                    <input
                      type="text"
                      placeholder="Stripe Price ID: price_... (valgfri)"
                      aria-label={`${isEn ? mod.labelEn : mod.labelDa} Stripe Price ID`}
                      className="w-full bg-white border border-neutral-200 rounded-md px-2 py-1 text-[10px] font-mono text-neutral-600 placeholder:text-neutral-300 focus:outline-none focus:border-orange-500"
                      value={addonStripeId}
                      onChange={(e) =>
                        handleAddonStripeIdChange(mod.key, e.target.value)
                      }
                    />
                  ) : (
                    addonStripeId && (
                      <div className="text-[9px] font-mono text-neutral-400 truncate">
                        {addonStripeId}
                      </div>
                    )
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </form>
  );
}