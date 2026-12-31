// app/api/pricing/public/route.ts
// Offentlig, skrivebeskyttet pris-API til /pricing og /signup.
// Returnerer KUN priser på selvbetjeningspakker og moduler — aldrig Stripe Price ID'er.
import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/server/firebaseAdmin';
import { MODULE_LABELS, SELF_SERVE_PLANS } from '@/lib/billingPlans';
import type {
  BillingCurrency,
  DTLModuleKey,
  DTLPricingCatalog,
  SubscriptionLevel,
} from '@/lib/server/data';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const db = getAdminDb();
    const snap = await db.collection('settings').doc('pricing').get();
    const data = (snap.exists ? snap.data() || {} : {}) as Partial<DTLPricingCatalog>;

    const currencyRaw = data.currency || 'DKK';
    const currency: BillingCurrency =
      currencyRaw === 'EUR' || currencyRaw === 'USD' ? currencyRaw : 'DKK';

    const plans: Partial<
      Record<SubscriptionLevel, { monthly: number; yearly: number }>
    > = {};

    for (const level of SELF_SERVE_PLANS) {
      const entry = data.plans?.[level];
      plans[level] = {
        monthly: Math.max(0, Number(entry?.monthly) || 0),
        yearly: Math.max(0, Number(entry?.yearly) || 0),
      };
    }

    const moduleAddonsMonthly: Partial<Record<DTLModuleKey, number>> = {};
    for (const key of Object.keys(MODULE_LABELS) as DTLModuleKey[]) {
      moduleAddonsMonthly[key] = Math.max(
        0,
        Number(data.moduleAddonsMonthly?.[key]) || 0
      );
    }

    return NextResponse.json({
      currency,
      plans,
      moduleAddonsMonthly,
    });
  } catch (error: unknown) {
    console.error('Public pricing API error:', error);
    return NextResponse.json(
      { error: 'Kunne ikke hente prislisten.' },
      { status: 500 }
    );
  }
}