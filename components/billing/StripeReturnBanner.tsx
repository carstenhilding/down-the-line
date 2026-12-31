// components/billing/StripeReturnBanner.tsx
'use client';

import React, { useEffect, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Loader2,
  X,
} from 'lucide-react';
import { auth } from '@/firebase/config';

interface StripeReturnBannerProps {
  lang: 'da' | 'en';
  entityType: 'club' | 'user';
  entityId: string;
  paymentStatus?: string;
  hasStripeCustomer?: boolean;
  canManageBilling: boolean;
}

export default function StripeReturnBanner({
  lang,
  entityType,
  entityId,
  paymentStatus,
  hasStripeCustomer,
  canManageBilling,
}: StripeReturnBannerProps) {
  const isEn = lang === 'en';
  const tx = (da: string, en: string) => (isEn ? en : da);

  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();

  const [stripeResult, setStripeResult] = useState<'success' | 'cancelled' | null>(
    null
  );
  const [actionLoading, setActionLoading] = useState<'checkout' | 'portal' | null>(
    null
  );
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    const status = searchParams.get('stripe');
    if (status === 'success' || status === 'cancelled') {
      setStripeResult(status);

      // Fjern stripe-parametre fra URL'en, så banneret ikke kommer igen ved reload
      const nextParams = new URLSearchParams(searchParams.toString());
      nextParams.delete('stripe');
      nextParams.delete('session_id');
      const qs = nextParams.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    }
  }, [searchParams, pathname, router]);

  const handleOpenStripe = async (endpoint: 'checkout' | 'portal') => {
    if (!entityId || actionLoading) return;
    setActionError(null);
    setActionLoading(endpoint);

    try {
      const fbUser = auth.currentUser;
      if (!fbUser) {
        throw new Error(
          tx(
            'Du skal være logget ind for at administrere abonnementet.',
            'You must be signed in to manage your subscription.'
          )
        );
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

      const data = (await res.json().catch(() => ({}))) as {
        url?: string;
        error?: string;
      };

      if (!res.ok || !data.url) {
        throw new Error(
          data.error ||
            tx(
              'Kunne ikke åbne Stripe. Prøv igen.',
              'Could not open Stripe. Please try again.'
            )
        );
      }

      window.location.assign(data.url);
    } catch (err: unknown) {
      setActionError(
        err instanceof Error && err.message
          ? err.message
          : tx('Der opstod en fejl.', 'An error occurred.')
      );
      setActionLoading(null);
    }
  };

  const showPendingReminder =
    canManageBilling && !stripeResult && paymentStatus === 'pending';

  if (!stripeResult && !showPendingReminder && !actionError) {
    return null;
  }

  return (
    <div className="space-y-2 mb-4">
      {stripeResult === 'success' && (
        <div className="rounded-lg border-l-4 border-orange-500 bg-black text-white px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-orange-500 shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-black uppercase tracking-wider text-orange-500">
                {tx('Betaling gennemført', 'Payment completed')}
              </p>
              <p className="text-sm text-neutral-200 mt-0.5">
                {tx(
                  'Tak for din bestilling. Dit abonnement er nu aktivt, og kvitteringen er sendt til din e-mail.',
                  'Thank you for your order. Your subscription is now active and your receipt has been sent to your email.'
                )}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {canManageBilling && (
              <button
                type="button"
                onClick={() => handleOpenStripe('portal')}
                disabled={actionLoading !== null}
                className="inline-flex items-center gap-1.5 rounded-md border border-neutral-600 bg-neutral-900 hover:bg-neutral-800 px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-white transition-colors cursor-pointer disabled:opacity-50"
              >
                {actionLoading === 'portal' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ExternalLink className="w-3.5 h-3.5 text-orange-500" />
                )}
                <span>{tx('Mit abonnement', 'My subscription')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setStripeResult(null)}
              aria-label={tx('Luk', 'Close')}
              className="rounded p-1 text-neutral-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {stripeResult === 'cancelled' && (
        <div className="rounded-lg border-l-4 border-orange-500 bg-white border border-neutral-200 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-orange-500 shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-black uppercase tracking-wider text-neutral-900">
                {tx('Betaling annulleret', 'Payment cancelled')}
              </p>
              <p className="text-sm text-neutral-600 mt-0.5">
                {tx(
                  'Ingen penge er trukket. Du kan gennemføre betalingen når som helst.',
                  'No charge was made. You can complete your payment at any time.'
                )}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {canManageBilling && (
              <button
                type="button"
                onClick={() => handleOpenStripe('checkout')}
                disabled={actionLoading !== null}
                className="inline-flex items-center gap-1.5 rounded-md bg-orange-500 hover:bg-orange-600 px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-white transition-colors cursor-pointer disabled:opacity-50"
              >
                {actionLoading === 'checkout' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CreditCard className="w-3.5 h-3.5" />
                )}
                <span>{tx('Gå til betaling', 'Complete payment')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setStripeResult(null)}
              aria-label={tx('Luk', 'Close')}
              className="rounded p-1 text-neutral-500 hover:text-black cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {showPendingReminder && (
        <div className="rounded-lg border-l-4 border-orange-500 bg-white border border-neutral-200 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <CreditCard className="w-5 h-5 text-orange-500 shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-black uppercase tracking-wider text-neutral-900">
                {tx('Afventer betaling', 'Payment pending')}
              </p>
              <p className="text-sm text-neutral-600 mt-0.5">
                {tx(
                  'Gennemfør betalingen via Stripe for at aktivere abonnementet fuldt ud.',
                  'Complete payment via Stripe to fully activate your subscription.'
                )}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleOpenStripe(hasStripeCustomer ? 'portal' : 'checkout')}
              disabled={actionLoading !== null}
              className="inline-flex items-center gap-1.5 rounded-md bg-orange-500 hover:bg-orange-600 px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-white transition-colors cursor-pointer disabled:opacity-50"
            >
              {actionLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CreditCard className="w-3.5 h-3.5" />
              )}
              <span>
                {hasStripeCustomer
                  ? tx('Åbn betaling', 'Open billing')
                  : tx('Betal nu', 'Pay now')}
              </span>
            </button>
          </div>
        </div>
      )}

      {actionError && (
        <div className="rounded-md border-l-4 border-orange-500 bg-neutral-50 border border-neutral-200 px-3 py-2 text-xs font-medium text-neutral-900 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-orange-500 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}
    </div>
  );
}