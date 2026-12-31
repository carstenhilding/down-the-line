// app/[lang]/(main)/pricing/page.tsx
'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Check, Shield, Star, User, X } from 'lucide-react';
import { useLanguage, Language } from '../../../../components/LanguageContext';
import validateLang from '@/lib/lang';
import {
  isSalesOnlyPlan,
  MODULE_LABELS,
  normalizePlanParam,
} from '@/lib/billingPlans';
import type {
  BillingCurrency,
  BillingInterval,
  DTLModuleKey,
  SubscriptionLevel,
} from '@/lib/server/data';

interface PricingPlanItem {
  name: string;
  price: string;
  period?: string;
  description: string;
  features: string[];
  buttonText: string;
  mostPopular?: string;
}

interface PublicPricingResponse {
  currency: BillingCurrency;
  plans: Partial<Record<SubscriptionLevel, { monthly: number; yearly: number }>>;
  moduleAddonsMonthly: Partial<Record<DTLModuleKey, number>>;
}

const HIDDEN_PUBLIC_MODULES = new Set<DTLModuleKey>(['infinite_canvas']);

const formatPrice = (
  amount: number,
  currency: BillingCurrency,
  lang: 'da' | 'en'
): string => {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  const locale = lang === 'en' ? 'en-GB' : 'da-DK';
  return `${safe.toLocaleString(locale)} ${currency}`;
};

const PriceCard = ({
  plan,
  lang,
  billingInterval,
  livePricing,
  onSelectSalesPlan,
}: {
  plan: PricingPlanItem;
  lang: 'da' | 'en';
  billingInterval: BillingInterval;
  livePricing: PublicPricingResponse | null;
  onSelectSalesPlan: (planName: string) => void;
}) => {
  const normalized = normalizePlanParam(plan.name);
  const salesOnly = normalized !== null && isSalesOnlyPlan(normalized);

  const livePriceEntry =
    normalized && !salesOnly ? livePricing?.plans?.[normalized] : undefined;
  const liveAmount = livePriceEntry
    ? Math.max(
        0,
        Number(
          billingInterval === 'yearly'
            ? livePriceEntry.yearly
            : livePriceEntry.monthly
        ) || 0
      )
    : 0;
  const liveMonthly = livePriceEntry ? Math.max(0, Number(livePriceEntry.monthly) || 0) : 0;
  const liveYearly = livePriceEntry ? Math.max(0, Number(livePriceEntry.yearly) || 0) : 0;
  const savedPct =
    billingInterval === 'yearly' &&
    liveMonthly > 0 &&
    liveYearly > 0 &&
    liveYearly < liveMonthly * 12
      ? Math.round((1 - liveYearly / (liveMonthly * 12)) * 100)
      : 0;

  const currency = livePricing?.currency || 'DKK';
  const displayPrice = salesOnly
    ? lang === 'da'
      ? 'Kontakt os'
      : 'Contact Us'
    : liveAmount > 0
    ? formatPrice(liveAmount, currency, lang)
    : plan.price;
  const displayPeriod = salesOnly
    ? ''
    : liveAmount > 0
    ? billingInterval === 'yearly'
      ? lang === 'da'
        ? '/ år'
        : '/ year'
      : lang === 'da'
      ? '/ md.'
      : '/ month'
    : plan.period || '';
  const buttonLabel = salesOnly
    ? lang === 'da'
      ? 'Kontakt salg'
      : 'Contact Sales'
    : plan.buttonText;

  return (
    <div className="relative flex flex-col rounded-3xl p-8 bg-white ring-1 ring-neutral-200 transition-all duration-300 hover:shadow-2xl hover:-translate-y-1 hover:ring-2 hover:ring-orange-500">
      <div className="flex-grow">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-lg font-semibold leading-8 text-neutral-900">
            {plan.name}
          </h3>
          {savedPct > 0 && (
            <span className="rounded bg-black px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-orange-500">
              {lang === 'da' ? `Spar ${savedPct}%` : `Save ${savedPct}%`}
            </span>
          )}
        </div>
        <p className="mt-4 text-sm leading-6 text-neutral-600">
          {plan.description}
        </p>
        <p className="mt-6 flex flex-wrap items-baseline gap-x-1.5">
          <span className="text-4xl font-bold tracking-tight text-neutral-900">
            {displayPrice}
          </span>
          {displayPeriod && (
            <span className="text-sm font-semibold leading-6 text-neutral-600">
              {displayPeriod}
            </span>
          )}
        </p>
        <ul
          role="list"
          className="mt-8 space-y-3 text-sm leading-6 text-neutral-600"
        >
          {plan.features.map((feature) => (
            <li key={feature} className="flex gap-x-3">
              <Check
                className="h-5 w-5 flex-none text-orange-500 mt-0.5"
                strokeWidth={2.5}
              />
              <span>{feature}</span>
            </li>
          ))}
        </ul>
      </div>

      {salesOnly ? (
        <button
          type="button"
          onClick={() => onSelectSalesPlan(plan.name)}
          className="mt-8 block w-full rounded-md bg-black px-3 py-2.5 text-center text-sm font-semibold leading-6 text-white shadow-sm hover:bg-neutral-800 transition-colors cursor-pointer"
        >
          {buttonLabel}
        </button>
      ) : (
        <Link
          href={`/${lang}/signup?plan=${encodeURIComponent(
            normalized || plan.name
          )}&interval=${billingInterval}`}
          className="mt-8 block rounded-md bg-orange-500 px-3 py-2.5 text-center text-sm font-semibold leading-6 text-white shadow-sm hover:bg-orange-600 transition-colors"
        >
          {buttonLabel}
        </Link>
      )}
    </div>
  );
};

export default function PricingPage({
  params: paramsPromise,
}: {
  params: Promise<{ lang: Language }>;
}) {
  const params = React.use(paramsPromise);
  const { lang: rawLang } = params as { lang: string };
  const lang = validateLang(rawLang);
  const { t } = useLanguage();

  const [billingInterval, setBillingInterval] =
    useState<BillingInterval>('monthly');
  const [livePricing, setLivePricing] = useState<PublicPricingResponse | null>(
    null
  );
  const [salesModalPlan, setSalesModalPlan] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/pricing/public', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: PublicPricingResponse | null) => {
        if (active && data) setLivePricing(data);
      })
      .catch(() => {
        // Falder stille tilbage til oversættelses-priserne
      });
    return () => {
      active = false;
    };
  }, []);

  const addonModules = useMemo(() => {
    if (!livePricing) return [] as { key: DTLModuleKey; monthly: number }[];
    return (Object.keys(MODULE_LABELS) as DTLModuleKey[])
      .filter((key) => !HIDDEN_PUBLIC_MODULES.has(key))
      .map((key) => ({
        key,
        monthly: Math.max(0, Number(livePricing.moduleAddonsMonthly?.[key]) || 0),
      }))
      .filter((item) => item.monthly > 0);
  }, [livePricing]);

  if (!t || !t.pricing) {
    return (
      <div className="pt-20 text-center text-xl text-neutral-700">
        Loading Pricing...
      </div>
    );
  }

  const content = t.pricing;
  const currency = livePricing?.currency || 'DKK';
  const intervalUnit =
    billingInterval === 'yearly'
      ? lang === 'da'
        ? '/ år'
        : '/ year'
      : lang === 'da'
      ? '/ md.'
      : '/ month';

  return (
    <div className="min-h-screen bg-white">
      {/* Hero Sektion */}
      <section className="relative flex items-center text-white py-16 sm:py-20">
        <Image
          src="/images/pricing.jpg"
          alt={content.hero.title1 || 'Pricing'}
          fill
          className="object-cover object-center z-0"
          priority
        />
        <div className="absolute inset-0 bg-black opacity-60 z-10"></div>
        <div className="relative container max-w-screen-2xl mx-auto px-6 lg:px-8 text-center z-20">
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight mb-3">
            {content.hero.title1}
            <br />
            <span className="text-orange-500">{content.hero.title2}</span>
          </h1>
          <p className="text-base sm:text-lg lg:text-xl opacity-90 leading-relaxed max-w-3xl mx-auto">
            {content.hero.subtitle}
          </p>
        </div>
      </section>

      {/* Kategori-bokse */}
      <section className="bg-neutral-50 py-12">
        <div className="container max-w-screen-2xl mx-auto px-6 lg:px-8 space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <a
              href="#trainer"
              className="group flex items-center justify-between p-6 bg-black rounded-lg shadow-lg hover:shadow-xl hover:-translate-y-2 transition-all duration-300"
            >
              <User className="h-14 w-14 text-orange-500" strokeWidth={1.5} />
              <h3 className="text-xl sm:text-2xl font-bold text-white uppercase">
                {content.trainer.shortTitle}
              </h3>
              <div className="w-14"></div>
            </a>
            <a
              href="#grassroots"
              className="group flex items-center justify-between p-6 bg-black rounded-lg shadow-lg hover:shadow-xl hover:-translate-y-2 transition-all duration-300"
            >
              <Shield className="h-14 w-14 text-orange-500" strokeWidth={1.5} />
              <h3 className="text-xl sm:text-2xl font-bold text-white uppercase">
                {content.grassroots.shortTitle}
              </h3>
              <div className="w-14"></div>
            </a>
            <a
              href="#academy"
              className="group flex items-center justify-between p-6 bg-black rounded-lg shadow-lg hover:shadow-xl hover:-translate-y-2 transition-all duration-300"
            >
              <Star className="h-14 w-14 text-orange-500" strokeWidth={1.5} />
              <h3 className="text-xl sm:text-2xl font-bold text-white uppercase">
                {content.academy.shortTitle}
              </h3>
              <div className="w-14"></div>
            </a>
          </div>

          {/* Månedlig / Årlig + betalingsinfo */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-neutral-200 pt-6">
            <p className="text-sm text-neutral-600 text-center sm:text-left">
              {lang === 'da'
                ? 'Individuelle trænere og breddeklubber oprettes online med kort eller MobilePay / Vipps via Stripe.'
                : 'Individual coaches and grassroots clubs sign up online with card or MobilePay / Vipps via Stripe.'}
            </p>
            <div className="inline-flex rounded-md border border-neutral-300 bg-white p-1 shrink-0">
              <button
                type="button"
                onClick={() => setBillingInterval('monthly')}
                className={`px-4 py-1.5 text-xs font-bold uppercase tracking-wider rounded transition-colors cursor-pointer ${
                  billingInterval === 'monthly'
                    ? 'bg-black text-white'
                    : 'text-neutral-700 hover:text-black'
                }`}
              >
                {lang === 'da' ? 'Månedlig' : 'Monthly'}
              </button>
              <button
                type="button"
                onClick={() => setBillingInterval('yearly')}
                className={`px-4 py-1.5 text-xs font-bold uppercase tracking-wider rounded transition-colors cursor-pointer ${
                  billingInterval === 'yearly'
                    ? 'bg-black text-white'
                    : 'text-neutral-700 hover:text-black'
                }`}
              >
                {lang === 'da' ? 'Årlig' : 'Yearly'}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Pris-sektioner */}
      <section className="pt-12 pb-20 bg-white text-black">
        <div className="container max-w-screen-2xl mx-auto px-6 lg:px-8 space-y-20 md:space-y-24">
          <div id="trainer" className="scroll-mt-20">
            <div className="text-center mb-16">
              <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-neutral-900">
                {content.trainer.categoryTitle}
              </h2>
              <div className="h-1 w-28 bg-orange-500 mx-auto mt-4 rounded"></div>
            </div>

            <div className="mx-auto mt-16 grid grid-cols-1 gap-8 lg:grid-cols-3">
              {(content.trainer.plans as PricingPlanItem[]).map((plan) => (
                <PriceCard
                  key={plan.name}
                  plan={plan}
                  lang={lang}
                  billingInterval={billingInterval}
                  livePricing={livePricing}
                  onSelectSalesPlan={setSalesModalPlan}
                />
              ))}
            </div>
          </div>

          <div id="grassroots" className="scroll-mt-20">
            <div className="text-center mb-16">
              <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-neutral-900">
                {content.grassroots.categoryTitle}
              </h2>
              <div className="h-1 w-28 bg-orange-500 mx-auto mt-4 rounded"></div>
            </div>

            <div className="mx-auto mt-16 grid grid-cols-1 gap-8 lg:grid-cols-3">
              {(content.grassroots.plans as PricingPlanItem[]).map((plan) => (
                <PriceCard
                  key={plan.name}
                  plan={plan}
                  lang={lang}
                  billingInterval={billingInterval}
                  livePricing={livePricing}
                  onSelectSalesPlan={setSalesModalPlan}
                />
              ))}
            </div>
          </div>

          {/* Enkeltmoduler som tilkøb (vises når priser er sat i Prislisten) */}
          {addonModules.length > 0 && (
            <div id="addons" className="scroll-mt-20">
              <div className="text-center mb-12">
                <h2 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight text-neutral-900">
                  {lang === 'da'
                    ? 'Tilkøbsmoduler'
                    : 'Add-on Modules'}
                </h2>
                <div className="h-1 w-28 bg-orange-500 mx-auto mt-4 rounded"></div>
                <p className="mt-4 text-sm sm:text-base text-neutral-600 max-w-2xl mx-auto">
                  {lang === 'da'
                    ? 'Vælg ekstra enkeltmoduler direkte ved oprettelsen, hvis du kun mangler et bestemt værktøj.'
                    : 'Add individual modules directly during signup if you only need a specific tool.'}
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {addonModules.map((addon) => {
                  const amount =
                    billingInterval === 'yearly'
                      ? addon.monthly * 12
                      : addon.monthly;
                  return (
                    <div
                      key={addon.key}
                      className="rounded-xl border border-neutral-200 bg-neutral-50 p-5 flex flex-col justify-between"
                    >
                      <span className="text-sm font-bold text-neutral-900">
                        {MODULE_LABELS[addon.key]?.[lang]}
                      </span>
                      <div className="mt-3 flex items-baseline gap-1">
                        <span className="text-lg font-extrabold text-neutral-900">
                          +{formatPrice(amount, currency, lang)}
                        </span>
                        <span className="text-xs font-semibold text-neutral-500">
                          {intervalUnit}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div id="academy" className="scroll-mt-20">
            <div className="text-center mb-16">
              <h2 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-neutral-900">
                {content.academy.categoryTitle}
              </h2>
              <div className="h-1 w-28 bg-orange-500 mx-auto mt-4 rounded"></div>
            </div>

            <div className="mx-auto mt-16 grid grid-cols-1 gap-8 lg:grid-cols-3">
              {(content.academy.plans as PricingPlanItem[]).map((plan) => (
                <PriceCard
                  key={plan.name}
                  plan={plan}
                  lang={lang}
                  billingInterval={billingInterval}
                  livePricing={livePricing}
                  onSelectSalesPlan={setSalesModalPlan}
                />
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Enkel info-modal for salg / kontrakt-pakker */}
      {salesModalPlan && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-2xl border border-neutral-200 space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-orange-500">
                  {lang === 'da' ? 'Salg & kontrakt' : 'Sales & contract'}
                </span>
                <h3 className="text-xl font-extrabold text-neutral-900 mt-0.5">
                  {salesModalPlan}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSalesModalPlan(null)}
                aria-label={lang === 'da' ? 'Luk' : 'Close'}
                className="rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-black cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-neutral-600 leading-relaxed">
              {lang === 'da'
                ? 'Performance, Elite, Enterprise og Federation oprettes ikke via online kortbetaling, men gennem en skræddersyet aftale og kontrakt med Down The Line.'
                : 'Performance, Elite, Enterprise, and Federation plans are set up through a custom agreement and contract with Down The Line rather than online checkout.'}
            </p>
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setSalesModalPlan(null)}
                className="rounded-md bg-black hover:bg-neutral-800 px-4 py-2 text-xs font-bold uppercase tracking-wider text-white transition-colors cursor-pointer"
              >
                {lang === 'da' ? 'Forstået' : 'Got it'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}