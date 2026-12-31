// app/[lang]/(main)/signup/page.tsx
'use client';

import React, { Suspense, useEffect, useMemo, useState, FormEvent } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Loader2,
  Shield,
  ShieldCheck,
  User,
} from 'lucide-react';
import { auth } from '@/firebase/config';
import {
  PASSWORD_MIN_LENGTH,
  signupUser,
  validateStrongPassword,
} from '@/firebase/auth';
import validateLang from '@/lib/lang';
import {
  isIndividualPlan,
  isSalesOnlyPlan,
  isSelfServePlan,
  MODULE_LABELS,
  normalizePlanParam,
  PLAN_DEFAULT_MODULES,
  SELF_SERVE_CLUB_PLANS,
  SELF_SERVE_INDIVIDUAL_PLANS,
} from '@/lib/billingPlans';
import type {
  BillingCurrency,
  BillingInterval,
  DTLModuleKey,
  SubscriptionLevel,
} from '@/lib/server/data';
import type { Language } from '@/components/LanguageContext';

interface PublicPricingResponse {
  currency: BillingCurrency;
  plans: Partial<Record<SubscriptionLevel, { monthly: number; yearly: number }>>;
  moduleAddonsMonthly: Partial<Record<DTLModuleKey, number>>;
}

interface CreatedEntityState {
  entityType: 'club' | 'user';
  entityId: string;
}

const COUNTRIES = [
  { code: 'DK', da: 'Danmark', en: 'Denmark' },
  { code: 'SE', da: 'Sverige', en: 'Sweden' },
  { code: 'NO', da: 'Norge', en: 'Norway' },
  { code: 'FI', da: 'Finland', en: 'Finland' },
  { code: 'IS', da: 'Island', en: 'Iceland' },
  { code: 'GB', da: 'Storbritannien', en: 'United Kingdom' },
  { code: 'DE', da: 'Tyskland', en: 'Germany' },
  { code: 'NL', da: 'Holland', en: 'Netherlands' },
  { code: 'BE', da: 'Belgien', en: 'Belgium' },
  { code: 'FR', da: 'Frankrig', en: 'France' },
  { code: 'ES', da: 'Spanien', en: 'Spain' },
  { code: 'IT', da: 'Italien', en: 'Italy' },
  { code: 'PT', da: 'Portugal', en: 'Portugal' },
  { code: 'CH', da: 'Schweiz', en: 'Switzerland' },
  { code: 'AT', da: 'Østrig', en: 'Austria' },
  { code: 'PL', da: 'Polen', en: 'Poland' },
  { code: 'US', da: 'USA', en: 'United States' },
  { code: 'CA', da: 'Canada', en: 'Canada' },
  { code: 'MX', da: 'Mexico', en: 'Mexico' },
  { code: 'AU', da: 'Australien', en: 'Australia' },
  { code: 'NZ', da: 'New Zealand', en: 'New Zealand' },
] as const;

const PLAN_SUMMARIES: Record<SubscriptionLevel, { da: string; en: string }> = {
  Starter: {
    da: 'Individuel træner (basis)',
    en: 'Individual coach (basic)',
  },
  Advance: {
    da: 'Individuel træner (udvidet)',
    en: 'Individual coach (extended)',
  },
  Expert: {
    da: 'Individuel træner (premium)',
    en: 'Individual coach (premium)',
  },
  Essential: {
    da: 'Breddeklub (basis)',
    en: 'Grassroots club (basic)',
  },
  Growth: {
    da: 'Breddeklub (udvidet)',
    en: 'Grassroots club (extended)',
  },
  Complete: {
    da: 'Breddeklub (premium)',
    en: 'Grassroots club (premium)',
  },
  Performance: {
    da: 'Akademi (salg / kontrakt)',
    en: 'Academy (sales / contract)',
  },
  Elite: {
    da: 'Akademi (salg / kontrakt)',
    en: 'Academy (sales / contract)',
  },
  Enterprise: {
    da: 'Pro-klub (salg / kontrakt)',
    en: 'Pro club (sales / contract)',
  },
  Federation: {
    da: 'Forbund (salg / kontrakt)',
    en: 'Federation (sales / contract)',
  },
};

// Udelades fra offentligt tilkøbsvalg, da modulet fjernes ved kommende Dashboard-nybygning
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

const INPUT_CLASS =
  'mt-1.5 block w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-orange-500 focus:outline-none focus:ring-1 focus:ring-orange-500 disabled:bg-neutral-100 disabled:text-neutral-500';
const LABEL_CLASS =
  'block text-xs font-bold uppercase tracking-wider text-neutral-700';

function SignupContent({ lang }: { lang: 'da' | 'en' }) {
  const isEn = lang === 'en';
  const searchParams = useSearchParams();
  const tx = (da: string, en: string) => (isEn ? en : da);

  const requestedPlanParam = searchParams.get('plan');
  const requestedIntervalParam = searchParams.get('interval');
  const requestedPlan = normalizePlanParam(requestedPlanParam);
  const requestedSalesOnly =
    requestedPlan !== null && isSalesOnlyPlan(requestedPlan);

  const [accountType, setAccountType] = useState<'individual' | 'club'>(() => {
    if (requestedPlan && isSelfServePlan(requestedPlan)) {
      return isIndividualPlan(requestedPlan) ? 'individual' : 'club';
    }
    return 'individual';
  });

  const [selectedPlan, setSelectedPlan] = useState<SubscriptionLevel>(() => {
    if (requestedPlan && isSelfServePlan(requestedPlan)) {
      return requestedPlan;
    }
    return 'Starter';
  });

  const [billingInterval, setBillingInterval] = useState<BillingInterval>(() =>
    requestedIntervalParam === 'yearly' ? 'yearly' : 'monthly'
  );

  const [selectedAddons, setSelectedAddons] = useState<DTLModuleKey[]>([]);

  // Formularfelter
  const [name, setName] = useState('');
  const [clubName, setClubName] = useState('');
  const [contactRole, setContactRole] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [country, setCountry] = useState('DK');
  const [password, setPassword] = useState('');

  // Priskatalog fra /api/pricing/public
  const [pricing, setPricing] = useState<PublicPricingResponse | null>(null);
  const [isLoadingPricing, setIsLoadingPricing] = useState(true);
  const [pricingError, setPricingError] = useState<string | null>(null);

  // Flow-status
  const [createdEntity, setCreatedEntity] = useState<CreatedEntityState | null>(
    null
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitStepLabel, setSubmitStepLabel] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Hold state synkroniseret, hvis URL-parametre skifter (f.eks. klik fra /pricing)
  useEffect(() => {
    if (createdEntity) return;
    if (requestedPlan && isSelfServePlan(requestedPlan)) {
      setAccountType(isIndividualPlan(requestedPlan) ? 'individual' : 'club');
      setSelectedPlan(requestedPlan);
    }
    if (
      requestedIntervalParam === 'yearly' ||
      requestedIntervalParam === 'monthly'
    ) {
      setBillingInterval(requestedIntervalParam);
    }
  }, [requestedPlan, requestedIntervalParam, createdEntity]);

  useEffect(() => {
    let active = true;
    const loadPricing = async () => {
      setIsLoadingPricing(true);
      setPricingError(null);
      try {
        const res = await fetch('/api/pricing/public', { cache: 'no-store' });
        if (!res.ok) {
          throw new Error('pricing_fetch_failed');
        }
        const data = (await res.json()) as PublicPricingResponse;
        if (active) {
          setPricing(data);
        }
      } catch {
        if (active) {
          setPricingError(
            tx(
              'Kunne ikke hente den aktuelle prisliste. Prøv at genindlæse siden.',
              'Could not load the current pricing catalog. Please reload the page.'
            )
          );
        }
      } finally {
        if (active) {
          setIsLoadingPricing(false);
        }
      }
    };
    loadPricing();
    return () => {
      active = false;
    };
  }, [isEn]);

  const currency: BillingCurrency = pricing?.currency || 'DKK';
  const availablePlans =
    accountType === 'individual'
      ? SELF_SERVE_INDIVIDUAL_PLANS
      : SELF_SERVE_CLUB_PLANS;

  const includedModules = useMemo(
    () => new Set<DTLModuleKey>(PLAN_DEFAULT_MODULES[selectedPlan] || []),
    [selectedPlan]
  );

  // Kun tilkøbsmoduler, som IKKE er i pakken, IKKE er skjult, og har en pris > 0
  const purchasableAddons = useMemo(() => {
    if (!pricing) return [] as { key: DTLModuleKey; monthly: number }[];
    return (Object.keys(MODULE_LABELS) as DTLModuleKey[])
      .filter((key) => !HIDDEN_PUBLIC_MODULES.has(key) && !includedModules.has(key))
      .map((key) => ({
        key,
        monthly: Math.max(0, Number(pricing.moduleAddonsMonthly?.[key]) || 0),
      }))
      .filter((item) => item.monthly > 0);
  }, [pricing, includedModules]);

  // Fjern tilkøb automatisk, hvis brugeren skifter til en pakke, hvor modulet allerede er inkluderet
  useEffect(() => {
    setSelectedAddons((prev) =>
      prev.filter((key) =>
        purchasableAddons.some((addon) => addon.key === key)
      )
    );
  }, [purchasableAddons]);

  const getPlanPrice = (level: SubscriptionLevel, interval: BillingInterval) => {
    const entry = pricing?.plans?.[level];
    if (!entry) return 0;
    return Math.max(
      0,
      Number(interval === 'yearly' ? entry.yearly : entry.monthly) || 0
    );
  };

  const selectedPlanPrice = getPlanPrice(selectedPlan, billingInterval);
  const selectedAddonsTotal = selectedAddons.reduce((sum, key) => {
    const monthly = Math.max(0, Number(pricing?.moduleAddonsMonthly?.[key]) || 0);
    return sum + (billingInterval === 'yearly' ? monthly * 12 : monthly);
  }, 0);
  const totalPeriodPrice = selectedPlanPrice + selectedAddonsTotal;

  const passwordCheck = useMemo(
    () => validateStrongPassword(password),
    [password]
  );

  const isLocked = createdEntity !== null;

  const handleAccountTypeChange = (nextType: 'individual' | 'club') => {
    if (isLocked || nextType === accountType) return;
    setAccountType(nextType);
    setSelectedPlan(nextType === 'individual' ? 'Starter' : 'Essential');
    setSelectedAddons([]);
    setFormError(null);
  };

  const handlePlanChange = (level: SubscriptionLevel) => {
    if (isLocked) return;
    setSelectedPlan(level);
    setFormError(null);
  };

  const toggleAddon = (key: DTLModuleKey) => {
    if (isLocked) return;
    setSelectedAddons((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setFormError(null);

    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanClubName = clubName.trim();

    if (!createdEntity) {
      if (accountType === 'club' && cleanClubName.length < 2) {
        setFormError(
          tx(
            'Indtast klubbens navn (mindst 2 tegn).',
            'Enter the club name (at least 2 characters).'
          )
        );
        return;
      }
      if (cleanName.length < 2) {
        setFormError(
          tx(
            'Indtast dit fulde navn (mindst 2 tegn).',
            'Enter your full name (at least 2 characters).'
          )
        );
        return;
      }
      if (!cleanEmail) {
        setFormError(
          tx('Indtast en gyldig e-mailadresse.', 'Enter a valid email address.')
        );
        return;
      }
      if (selectedPlanPrice <= 0) {
        setFormError(
          tx(
            'Prisen for denne pakke er ikke sat op endnu. Kontakt Down The Line.',
            'Pricing for this plan is not configured yet. Please contact Down The Line.'
          )
        );
        return;
      }
      const reusingExistingAuth =
        auth.currentUser?.email?.toLowerCase() === cleanEmail;
      if (!reusingExistingAuth && !passwordCheck.isValid) {
        setFormError(
          tx(
            `Adgangskoden skal være mindst ${PASSWORD_MIN_LENGTH} tegn og indeholde stort bogstav, lille bogstav og tal.`,
            `Password must be at least ${PASSWORD_MIN_LENGTH} characters and include uppercase, lowercase, and a number.`
          )
        );
        return;
      }
    }

    setIsSubmitting(true);

    try {
      let idToken = '';
      let targetEntity = createdEntity;

      // Trin 1: Opret (eller genbrug) Firebase Auth-konto
      if (targetEntity) {
        const fbUser = auth.currentUser;
        if (!fbUser) {
          throw new Error(
            tx(
              'Din login-session er udløbet. Log ind igen for at fuldføre betalingen.',
              'Your login session expired. Please sign in again to complete payment.'
            )
          );
        }
        idToken = await fbUser.getIdToken();
      } else if (
        auth.currentUser &&
        auth.currentUser.email?.toLowerCase() === cleanEmail
      ) {
        idToken = await auth.currentUser.getIdToken();
      } else {
        setSubmitStepLabel(tx('Opretter konto...', 'Creating account...'));
        const credential = await signupUser(cleanEmail, password);
        idToken = await credential.user.getIdToken();
      }

      // Trin 2: Opret profil (og evt. klub) sikkert via server-API
      if (!targetEntity) {
        setSubmitStepLabel(tx('Opsætter profil...', 'Setting up profile...'));
        const regRes = await fetch('/api/auth/register', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-firebase-token': idToken,
          },
          body: JSON.stringify({
            accountType,
            plan: selectedPlan,
            billingInterval,
            paymentMethod: 'card',
            addonModules: selectedAddons,
            lang,
            name: cleanName,
            phone: phone.trim(),
            country,
            ...(accountType === 'club'
              ? {
                  clubName: cleanClubName,
                  contactRole: contactRole.trim(),
                }
              : {}),
          }),
        });

        const regData = (await regRes.json().catch(() => ({}))) as {
          ok?: boolean;
          entityType?: 'club' | 'user';
          entityId?: string;
          error?: string;
        };

        if (!regRes.ok || !regData.entityType || !regData.entityId) {
          throw new Error(
            regData.error ||
              tx(
                'Kunne ikke oprette kontoen. Prøv igen.',
                'Could not create the account. Please try again.'
              )
          );
        }

        targetEntity = {
          entityType: regData.entityType,
          entityId: regData.entityId,
        };
        setCreatedEntity(targetEntity);
      }

      // Trin 3: Opret Stripe Checkout Session og send kunden til betaling
      setSubmitStepLabel(
        tx('Åbner Stripe betaling...', 'Opening Stripe Checkout...')
      );
      const checkoutRes = await fetch('/api/stripe/checkout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-firebase-token': idToken,
        },
        body: JSON.stringify({
          entityType: targetEntity.entityType,
          entityId: targetEntity.entityId,
          lang,
        }),
      });

      const checkoutData = (await checkoutRes.json().catch(() => ({}))) as {
        url?: string;
        error?: string;
      };

      if (!checkoutRes.ok || !checkoutData.url) {
        throw new Error(
          checkoutData.error ||
            tx(
              'Kontoen er oprettet, men vi kunne ikke åbne Stripe betaling. Klik igen for at prøve på ny.',
              'Your account was created, but we could not open Stripe Checkout. Click again to retry.'
            )
        );
      }

      window.location.assign(checkoutData.url);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/email-already-in-use') {
        setFormError(
          tx(
            'Der findes allerede en bruger med denne e-mailadresse. Log ind i stedet.',
            'An account with this email already exists. Please sign in instead.'
          )
        );
      } else if (code === 'auth/invalid-email') {
        setFormError(
          tx('Ugyldig e-mailadresse.', 'Invalid email address.')
        );
      } else if (code === 'auth/weak-password') {
        setFormError(
          tx(
            'Adgangskoden er for svag. Vælg en stærkere adgangskode.',
            'Password is too weak. Please choose a stronger password.'
          )
        );
      } else if (err instanceof Error && err.message) {
        setFormError(err.message);
      } else {
        setFormError(
          tx(
            'Der opstod en fejl under oprettelsen. Prøv igen.',
            'An error occurred during signup. Please try again.'
          )
        );
      }
      setIsSubmitting(false);
      setSubmitStepLabel('');
    }
  };

  const intervalUnit =
    billingInterval === 'yearly' ? tx('/ år', '/ year') : tx('/ md.', '/ month');

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900">
      {/* Top hero */}
      <section className="relative bg-black text-white py-10 sm:py-12 overflow-hidden">
        <Image
          src="/images/hero-bg.jpg"
          alt="Down The Line"
          fill
          className="object-cover object-center opacity-25 z-0"
          priority
        />
        <div className="relative z-10 max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8">
          <Link
            href={`/${lang}/pricing`}
            className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-neutral-300 hover:text-orange-500 transition-colors mb-4"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{tx('Tilbage til priser', 'Back to pricing')}</span>
          </Link>
          <h1 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight">
            {tx('Opret din konto på ', 'Create your account on ')}
            <span className="text-orange-500">Down The Line</span>
          </h1>
          <p className="mt-2 text-sm sm:text-base text-neutral-300 max-w-2xl">
            {tx(
              'Kom i gang med online oprettelse og sikker betaling via Stripe (kort eller MobilePay / Vipps).',
              'Get started with online signup and secure payment via Stripe (card or MobilePay / Vipps).'
            )}
          </p>
        </div>
      </section>

      <div className="max-w-screen-2xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
        {requestedSalesOnly && requestedPlan && (
          <div className="mb-6 rounded-lg border-l-4 border-orange-500 bg-white p-5 sm:p-6 shadow-sm">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-orange-500 shrink-0 mt-0.5" />
              <div className="space-y-1.5">
                <h2 className="text-sm font-black uppercase tracking-wider text-neutral-900">
                  {tx(
                    `${requestedPlan} kræver en aftale med salg`,
                    `${requestedPlan} requires a sales contract`
                  )}
                </h2>
                <p className="text-sm text-neutral-600">
                  {tx(
                    'Akademi-, Pro- og Forbundspakker (Performance, Elite, Enterprise og Federation) oprettes via personlig aftale og kontrakt. Du kan stadig vælge en individuel eller breddeklub-pakke herunder.',
                    'Academy, Pro, and Federation plans (Performance, Elite, Enterprise, and Federation) are set up via custom contract. You can still choose an individual or grassroots club plan below.'
                  )}
                </p>
              </div>
            </div>
          </div>
        )}

        {pricingError && (
          <div className="mb-6 rounded-lg border-l-4 border-orange-500 bg-white p-4 shadow-sm flex items-center gap-3 text-sm text-neutral-900">
            <AlertCircle className="w-4 h-4 text-orange-500 shrink-0" />
            <span>{pricingError}</span>
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
        >
          {/* VENSTRE KOLONNE: Pakkevalg, tilkøb & kontooplysninger */}
          <div className="lg:col-span-7 space-y-6">
            {/* Trin 1: Vælg type & pakke */}
            <div className="rounded-lg border border-neutral-200 bg-white p-5 sm:p-6 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-neutral-200 pb-4">
                <div>
                  <span className="text-[10px] font-black uppercase tracking-wider text-orange-500">
                    {tx('Trin 1 af 2', 'Step 1 of 2')}
                  </span>
                  <h2 className="text-lg font-extrabold text-neutral-900">
                    {tx('Vælg pakke og tilkøb', 'Choose plan and add-ons')}
                  </h2>
                </div>

                {/* Månedlig / Årlig toggle */}
                <div className="inline-flex rounded-md border border-neutral-300 bg-neutral-50 p-0.5 self-start sm:self-auto">
                  <button
                    type="button"
                    disabled={isLocked}
                    onClick={() => setBillingInterval('monthly')}
                    className={`px-3 py-1.5 text-xs font-bold uppercase tracking-wider rounded transition-colors cursor-pointer disabled:opacity-60 ${
                      billingInterval === 'monthly'
                        ? 'bg-black text-white'
                        : 'text-neutral-700 hover:text-black'
                    }`}
                  >
                    {tx('Månedlig', 'Monthly')}
                  </button>
                  <button
                    type="button"
                    disabled={isLocked}
                    onClick={() => setBillingInterval('yearly')}
                    className={`px-3 py-1.5 text-xs font-bold uppercase tracking-wider rounded transition-colors cursor-pointer disabled:opacity-60 ${
                      billingInterval === 'yearly'
                        ? 'bg-black text-white'
                        : 'text-neutral-700 hover:text-black'
                    }`}
                  >
                    {tx('Årlig', 'Yearly')}
                  </button>
                </div>
              </div>

              {/* Type-toggle: Individuel vs Breddeklub */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={isLocked}
                  onClick={() => handleAccountTypeChange('individual')}
                  className={`flex items-center gap-3 rounded-lg border p-4 text-left transition-colors cursor-pointer disabled:opacity-60 ${
                    accountType === 'individual'
                      ? 'border-orange-500 bg-black text-white'
                      : 'border-neutral-200 bg-neutral-50 text-neutral-900 hover:border-neutral-400'
                  }`}
                >
                  <User className="w-5 h-5 text-orange-500 shrink-0" />
                  <div>
                    <div className="text-sm font-extrabold">
                      {tx('Individuel træner', 'Individual Coach')}
                    </div>
                    <div
                      className={`text-xs ${
                        accountType === 'individual'
                          ? 'text-neutral-300'
                          : 'text-neutral-500'
                      }`}
                    >
                      Starter · Advance · Expert
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  disabled={isLocked}
                  onClick={() => handleAccountTypeChange('club')}
                  className={`flex items-center gap-3 rounded-lg border p-4 text-left transition-colors cursor-pointer disabled:opacity-60 ${
                    accountType === 'club'
                      ? 'border-orange-500 bg-black text-white'
                      : 'border-neutral-200 bg-neutral-50 text-neutral-900 hover:border-neutral-400'
                  }`}
                >
                  <Shield className="w-5 h-5 text-orange-500 shrink-0" />
                  <div>
                    <div className="text-sm font-extrabold">
                      {tx('Breddeklub', 'Grassroots Club')}
                    </div>
                    <div
                      className={`text-xs ${
                        accountType === 'club'
                          ? 'text-neutral-300'
                          : 'text-neutral-500'
                      }`}
                    >
                      Essential · Growth · Complete
                    </div>
                  </div>
                </button>
              </div>

              {/* 3 Pakke-kort */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {availablePlans.map((level) => {
                  const isSelected = selectedPlan === level;
                  const price = getPlanPrice(level, billingInterval);
                  const monthlyRef = getPlanPrice(level, 'monthly');
                  const yearlyRef = getPlanPrice(level, 'yearly');
                  const savedPct =
                    billingInterval === 'yearly' &&
                    monthlyRef > 0 &&
                    yearlyRef > 0 &&
                    yearlyRef < monthlyRef * 12
                      ? Math.round((1 - yearlyRef / (monthlyRef * 12)) * 100)
                      : 0;

                  return (
                    <button
                      key={level}
                      type="button"
                      disabled={isLocked}
                      onClick={() => handlePlanChange(level)}
                      className={`flex flex-col justify-between rounded-lg border p-4 text-left transition-all cursor-pointer disabled:opacity-60 ${
                        isSelected
                          ? 'border-2 border-orange-500 bg-white shadow-sm'
                          : 'border-neutral-200 bg-neutral-50 hover:border-neutral-400'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-black uppercase tracking-wider text-neutral-900">
                            {level}
                          </span>
                          {isSelected && (
                            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-orange-500 text-white shrink-0">
                              <Check className="w-3 h-3" strokeWidth={3} />
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-neutral-500">
                          {PLAN_SUMMARIES[level]?.[lang]}
                        </p>
                      </div>
                      <div className="mt-4">
                        {isLoadingPricing ? (
                          <span className="text-xs text-neutral-400">
                            {tx('Henter pris...', 'Loading...')}
                          </span>
                        ) : price > 0 ? (
                          <div className="flex flex-wrap items-baseline gap-1">
                            <span className="text-lg font-extrabold text-neutral-900">
                              {formatPrice(price, currency, lang)}
                            </span>
                            <span className="text-[11px] font-semibold text-neutral-500">
                              {intervalUnit}
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs font-bold text-orange-500">
                            {tx('Pris mangler', 'Price not set')}
                          </span>
                        )}
                        {savedPct > 0 && (
                          <span className="mt-1 inline-block rounded bg-black px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-orange-500">
                            {tx(`Spar ${savedPct}%`, `Save ${savedPct}%`)}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Enkeltmoduler som tilkøb */}
              {!isLoadingPricing && (
                <div className="border-t border-neutral-200 pt-5 space-y-3">
                  <div>
                    <h3 className="text-xs font-black uppercase tracking-wider text-neutral-900">
                      {tx(
                        'Valgfrie enkeltmoduler (tilkøb)',
                        'Optional module add-ons'
                      )}
                    </h3>
                    <p className="text-xs text-neutral-500 mt-0.5">
                      {tx(
                        `Moduler der allerede indgår i ${selectedPlan}, er inkluderet i prisen.`,
                        `Modules included in ${selectedPlan} are already part of the price.`
                      )}
                    </p>
                  </div>

                  {purchasableAddons.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {purchasableAddons.map((addon) => {
                        const checked = selectedAddons.includes(addon.key);
                        const displayPrice =
                          billingInterval === 'yearly'
                            ? addon.monthly * 12
                            : addon.monthly;
                        return (
                          <label
                            key={addon.key}
                            className={`flex items-start justify-between gap-3 rounded-lg border p-3 transition-colors ${
                              isLocked
                                ? 'cursor-not-allowed opacity-60'
                                : 'cursor-pointer'
                            } ${
                              checked
                                ? 'border-orange-500 bg-neutral-50'
                                : 'border-neutral-200 bg-white hover:border-neutral-400'
                            }`}
                          >
                            <div className="flex items-start gap-2.5 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={isLocked}
                                onChange={() => toggleAddon(addon.key)}
                                className="mt-0.5 h-4 w-4 accent-orange-500 shrink-0"
                              />
                              <span className="text-xs font-bold text-neutral-900 leading-snug">
                                {MODULE_LABELS[addon.key]?.[lang]}
                              </span>
                            </div>
                            <span className="text-[11px] font-bold text-neutral-600 whitespace-nowrap shrink-0">
                              +{formatPrice(displayPrice, currency, lang)}{' '}
                              {intervalUnit}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-xs text-neutral-500">
                      {tx(
                        'Ingen ekstra tilkøbsmoduler er prissat for denne pakke endnu.',
                        'No additional add-on modules are priced for this plan yet.'
                      )}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Trin 2: Kontooplysninger */}
            <div className="rounded-lg border border-neutral-200 bg-white p-5 sm:p-6 space-y-5">
              <div className="border-b border-neutral-200 pb-4">
                <span className="text-[10px] font-black uppercase tracking-wider text-orange-500">
                  {tx('Trin 2 af 2', 'Step 2 of 2')}
                </span>
                <h2 className="text-lg font-extrabold text-neutral-900">
                  {accountType === 'club'
                    ? tx('Klub- og kontaktoplysninger', 'Club and contact details')
                    : tx('Dine kontooplysninger', 'Your account details')}
                </h2>
              </div>

              {isLocked && (
                <div className="rounded-md border-l-4 border-orange-500 bg-neutral-50 p-3 text-xs text-neutral-800">
                  {tx(
                    'Din profil er oprettet. Klik på knappen til højre for at fuldføre betalingen i Stripe.',
                    'Your profile has been created. Click the button on the right to complete payment in Stripe.'
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {accountType === 'club' && (
                  <>
                    <div>
                      <label htmlFor="dtl-club-name" className={LABEL_CLASS}>
                        {tx('Klubnavn *', 'Club name *')}
                      </label>
                      <input
                        id="dtl-club-name"
                        name="organization"
                        autoComplete="organization"
                        type="text"
                        required
                        disabled={isLocked}
                        value={clubName}
                        onChange={(e) => setClubName(e.target.value)}
                        placeholder={tx('F.eks. Esbjerg Boldklub', 'e.g. Northside FC')}
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label htmlFor="dtl-contact-role" className={LABEL_CLASS}>
                        {tx('Din rolle i klubben', 'Your role in the club')}
                      </label>
                      <input
                        id="dtl-contact-role"
                        name="organization-title"
                        autoComplete="organization-title"
                        type="text"
                        disabled={isLocked}
                        value={contactRole}
                        onChange={(e) => setContactRole(e.target.value)}
                        placeholder={tx('F.eks. Formand / Klubejer', 'e.g. Chairman / Club Owner')}
                        className={INPUT_CLASS}
                      />
                    </div>
                  </>
                )}

                <div>
                  <label htmlFor="dtl-full-name" className={LABEL_CLASS}>
                    {tx('Fulde navn *', 'Full name *')}
                  </label>
                  <input
                    id="dtl-full-name"
                    name="name"
                    autoComplete="name"
                    type="text"
                    required
                    disabled={isLocked}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={tx('F.eks. Anders Jensen', 'e.g. Alex Smith')}
                    className={INPUT_CLASS}
                  />
                </div>

                <div>
                  <label htmlFor="dtl-email" className={LABEL_CLASS}>
                    {tx('E-mail *', 'Email *')}
                  </label>
                  <input
                    id="dtl-email"
                    name="email"
                    autoComplete="email"
                    type="email"
                    required
                    disabled={isLocked}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="navn@klub.dk"
                    className={INPUT_CLASS}
                  />
                </div>

                <div>
                  <label htmlFor="dtl-phone" className={LABEL_CLASS}>
                    {tx('Telefon (valgfri)', 'Phone (optional)')}
                  </label>
                  <input
                    id="dtl-phone"
                    name="tel"
                    autoComplete="tel"
                    type="tel"
                    disabled={isLocked}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+45 12 34 56 78"
                    className={INPUT_CLASS}
                  />
                </div>

                <div>
                  <label htmlFor="dtl-country" className={LABEL_CLASS}>
                    {tx('Land', 'Country')}
                  </label>
                  <select
                    id="dtl-country"
                    name="country"
                    autoComplete="country"
                    disabled={isLocked}
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className={INPUT_CLASS}
                  >
                    {COUNTRIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {isEn ? c.en : c.da}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="dtl-password" className={LABEL_CLASS}>
                    {tx('Adgangskode *', 'Password *')}
                  </label>
                  <input
                    id="dtl-password"
                    name="new-password"
                    autoComplete="new-password"
                    type="password"
                    required={!isLocked}
                    disabled={isLocked}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className={INPUT_CLASS}
                  />
                  {!isLocked && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {[
                        {
                          ok: passwordCheck.hasMinLength,
                          label: tx(
                            `Mindst ${PASSWORD_MIN_LENGTH} tegn`,
                            `Min. ${PASSWORD_MIN_LENGTH} chars`
                          ),
                        },
                        {
                          ok: passwordCheck.hasUppercase,
                          label: tx('Stort bogstav', 'Uppercase'),
                        },
                        {
                          ok: passwordCheck.hasLowercase,
                          label: tx('Lille bogstav', 'Lowercase'),
                        },
                        {
                          ok: passwordCheck.hasNumber,
                          label: tx('Tal', 'Number'),
                        },
                      ].map((rule) => (
                        <span
                          key={rule.label}
                          className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-bold ${
                            rule.ok
                              ? 'border-black bg-black text-white'
                              : 'border-neutral-200 bg-neutral-50 text-neutral-500'
                          }`}
                        >
                          <Check
                            className={`w-3 h-3 ${
                              rule.ok ? 'text-orange-500' : 'text-neutral-300'
                            }`}
                          />
                          {rule.label}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* HØJRE KOLONNE: Samlet ordreoversigt & betaling */}
          <div className="lg:col-span-5 lg:sticky lg:top-24">
            <div className="rounded-lg border border-neutral-200 bg-white overflow-hidden shadow-sm">
              <div className="bg-black text-white px-5 py-4 border-b-2 border-orange-500">
                <span className="text-[10px] font-black uppercase tracking-wider text-orange-500">
                  {tx('Ordreoversigt', 'Order summary')}
                </span>
                <h2 className="text-lg font-extrabold mt-0.5">
                  {selectedPlan} ·{' '}
                  {accountType === 'club'
                    ? tx('Breddeklub', 'Grassroots Club')
                    : tx('Individuel træner', 'Individual Coach')}
                </h2>
              </div>

              <div className="p-5 sm:p-6 space-y-5">
                <div className="space-y-3 text-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-bold text-neutral-900">
                        Down The Line — {selectedPlan}
                      </div>
                      <div className="text-xs text-neutral-500">
                        {billingInterval === 'yearly'
                          ? tx('Årlig afregning', 'Yearly billing')
                          : tx('Månedlig afregning', 'Monthly billing')}
                      </div>
                    </div>
                    <div className="font-bold text-neutral-900 whitespace-nowrap">
                      {isLoadingPricing
                        ? '...'
                        : selectedPlanPrice > 0
                        ? formatPrice(selectedPlanPrice, currency, lang)
                        : tx('Ikke sat', 'Not set')}
                    </div>
                  </div>

                  {selectedAddons.map((key) => {
                    const monthly = Math.max(
                      0,
                      Number(pricing?.moduleAddonsMonthly?.[key]) || 0
                    );
                    const amount =
                      billingInterval === 'yearly' ? monthly * 12 : monthly;
                    return (
                      <div
                        key={key}
                        className="flex items-start justify-between gap-3 text-xs text-neutral-700"
                      >
                        <span>+ {MODULE_LABELS[key]?.[lang]}</span>
                        <span className="font-semibold whitespace-nowrap">
                          {formatPrice(amount, currency, lang)}
                        </span>
                      </div>
                    );
                  })}

                  <div className="border-t border-neutral-200 pt-3 flex items-baseline justify-between gap-3">
                    <span className="text-xs font-black uppercase tracking-wider text-neutral-700">
                      {tx('Total i dag', 'Total today')}
                    </span>
                    <div className="text-right">
                      <span className="text-2xl font-extrabold text-neutral-900">
                        {isLoadingPricing
                          ? '...'
                          : totalPeriodPrice > 0
                          ? formatPrice(totalPeriodPrice, currency, lang)
                          : '—'}
                      </span>
                      {totalPeriodPrice > 0 && (
                        <span className="ml-1 text-xs font-semibold text-neutral-500">
                          {intervalUnit}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="rounded-md border border-neutral-200 bg-neutral-50 p-3.5 space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-neutral-900">
                    <ShieldCheck className="w-4 h-4 text-orange-500 shrink-0" />
                    <span>
                      {tx(
                        'Sikker online betaling via Stripe',
                        'Secure online payment via Stripe'
                      )}
                    </span>
                  </div>
                  <p className="text-xs text-neutral-600 leading-relaxed">
                    {tx(
                      'Betaling sker med kort eller MobilePay / Vipps (afhængigt af valuta og Stripe-opsætning). Ingen faktura eller bankoverførsel på online-pakker.',
                      'Payment is completed by card or MobilePay / Vipps (depending on currency and Stripe configuration). No invoice or bank transfer on self-serve plans.'
                    )}
                  </p>
                </div>

                {formError && (
                  <div
                    role="alert"
                    className="rounded-md border-l-4 border-orange-500 bg-neutral-50 p-3 flex items-start gap-2.5 text-xs font-medium text-neutral-900"
                  >
                    <AlertCircle className="w-4 h-4 text-orange-500 shrink-0 mt-0.5" />
                    <span>{formError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={
                    isSubmitting || isLoadingPricing || selectedPlanPrice <= 0
                  }
                  className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-orange-500 hover:bg-orange-600 px-4 py-3 text-sm font-black uppercase tracking-wider text-white transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>
                        {submitStepLabel ||
                          tx('Arbejder...', 'Working...')}
                      </span>
                    </>
                  ) : (
                    <>
                      <span>
                        {isLocked
                          ? tx('Åbn Stripe betaling igen', 'Open Stripe Checkout again')
                          : tx(
                              'Opret konto & gå til betaling',
                              'Create account & pay'
                            )}
                      </span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>

                <p className="text-center text-xs text-neutral-500">
                  {tx('Har du allerede en konto?', 'Already have an account?')}{' '}
                  <Link
                    href={`/${lang}/login`}
                    className="font-bold text-neutral-900 underline decoration-orange-500 underline-offset-2 hover:text-orange-500"
                  >
                    {tx('Log ind', 'Sign in')}
                  </Link>
                </p>
              </div>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function SignupPage({
  params: paramsPromise,
}: {
  params: Promise<{ lang: Language }>;
}) {
  const params = React.use(paramsPromise);
  const { lang: rawLang } = params as { lang: string };
  const lang = validateLang(rawLang);

  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-neutral-50 text-sm font-semibold text-neutral-600">
          {lang === 'en' ? 'Loading signup...' : 'Indlæser oprettelse...'}
        </div>
      }
    >
      <SignupContent lang={lang} />
    </Suspense>
  );
}