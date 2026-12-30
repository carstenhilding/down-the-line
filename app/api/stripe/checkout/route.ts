// app/api/stripe/checkout/route.ts
import { NextResponse } from 'next/server';
import type Stripe from 'stripe';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from '@/lib/server/firebaseAdmin';
import { getStripe, getAppBaseUrl } from '@/lib/server/stripe';
import type {
  BillingCurrency,
  BillingInterval,
  DTLBillingInfo,
  DTLPricingCatalog,
  SubscriptionLevel,
} from '@/lib/server/data';

export const runtime = 'nodejs';

interface CheckoutRequestBody {
  entityType: 'club' | 'user';
  entityId: string;
  lang?: string;
}

const DTL_FINANCE_DEFAULT_ROLES = [
  'dtl_owner',
  'dtl_ceo',
  'dtl_cfo',
  'dtl_admin',
  'dtl_sales',
];

async function canCallerCreateCheckout(
  uid: string,
  email: string,
  emailVerified: boolean,
  entityType: 'club' | 'user',
  entityId: string
): Promise<boolean> {
  if (emailVerified && email.toLowerCase() === 'carstenhilding@gmail.com') {
    return true;
  }

  // En individuel bruger må altid starte betaling for sin egen konto
  if (entityType === 'user' && uid === entityId) {
    return true;
  }

  const db = getAdminDb();
  const callerSnap = await db.collection('users').doc(uid).get();
  if (!callerSnap.exists) return false;

  const data = callerSnap.data() || {};
  if (data.isActive === false) return false;
  if (data.isOwner === true || data.role === 'dtl_owner') return true;

  const custom = data.customPermissions as Record<string, boolean> | undefined;
  if (custom && typeof custom.canViewFinances === 'boolean') {
    return custom.canViewFinances;
  }

  return DTL_FINANCE_DEFAULT_ROLES.includes(String(data.role || ''));
}

export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get('authorization') || '';
const bearerToken = authHeader.startsWith('Bearer ')
  ? authHeader.slice(7).trim()
  : '';
const idToken =
  (request.headers.get('x-firebase-token') || '').trim() || bearerToken;

    if (!idToken) {
      return NextResponse.json(
        { error: 'Manglende login-token (Authorization header).' },
        { status: 401 }
      );
    }

    const decoded = await getAdminAuth().verifyIdToken(idToken).catch(() => null);
    if (!decoded) {
      return NextResponse.json(
        { error: 'Ugyldigt eller udløbet login-token.' },
        { status: 401 }
      );
    }
    const body = (await request.json()) as Partial<CheckoutRequestBody>;

    const entityType = body.entityType;
    const entityId = (body.entityId || '').trim();
    const lang = body.lang === 'en' ? 'en' : 'da';

    if ((entityType !== 'club' && entityType !== 'user') || !entityId) {
      return NextResponse.json(
        { error: 'Ugyldig entityType eller entityId.' },
        { status: 400 }
      );
    }

    const allowed = await canCallerCreateCheckout(
      decoded.uid,
      decoded.email || '',
      decoded.email_verified === true,
      entityType,
      entityId
    );
    if (!allowed) {
      return NextResponse.json(
        { error: 'Du har ikke rettighed til at oprette Stripe-betaling for denne konto.' },
        { status: 403 }
      );
    }

    const db = getAdminDb();
    const collectionName = entityType === 'club' ? 'clubs' : 'users';
    const entityRef = db.collection(collectionName).doc(entityId);
    const entitySnap = await entityRef.get();

    if (!entitySnap.exists) {
      return NextResponse.json(
        { error: 'Kontoen blev ikke fundet i Firestore.' },
        { status: 404 }
      );
    }

    const entityData = entitySnap.data() || {};
    const billing = (entityData.billing || {}) as Partial<DTLBillingInfo>;
    const subscriptionLevel = (entityData.subscriptionLevel ||
      'Starter') as SubscriptionLevel;
    const interval: BillingInterval =
      billing.billingInterval === 'yearly' ? 'yearly' : 'monthly';
    const currency: BillingCurrency =
      billing.currency === 'EUR' || billing.currency === 'USD'
        ? billing.currency
        : 'DKK';

    if (billing.arrangement === 'free_dtl_test') {
      return NextResponse.json(
        { error: 'Kontoen står som gratis DTL-test og kan ikke sendes til Stripe-betaling.' },
        { status: 400 }
      );
    }

    const entityName =
      entityData.name || entityData.fullName || entityData.email || entityId;
    const customerEmail =
      (billing.invoiceEmail || '').trim() ||
      (entityData.email || '').trim() ||
      undefined;

    const stripe = getStripe();

    // 1. Find eller opret Stripe Customer
    let stripeCustomerId = (billing.stripeCustomerId || '').trim();
    if (!stripeCustomerId) {
      const customer = await stripe.customers.create({
        name: (billing.companyName || '').trim() || entityName,
        email: customerEmail,
        metadata: {
          entityType,
          entityId,
          subscriptionLevel,
        },
      });
      stripeCustomerId = customer.id;

      await entityRef.set(
        {
          billing: {
            stripeCustomerId,
          },
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    }

    // 2. Hent evt. Stripe Price ID fra den centrale prisliste (settings/pricing)
    let stripePriceId = '';
    const pricingSnap = await db.collection('settings').doc('pricing').get();
    if (pricingSnap.exists) {
      const catalog = pricingSnap.data() as Partial<DTLPricingCatalog>;
      const planEntry = catalog.plans?.[subscriptionLevel];
      if (planEntry) {
        stripePriceId =
          interval === 'yearly'
            ? (planEntry.stripeYearlyPriceId || '').trim()
            : (planEntry.stripeMonthlyPriceId || '').trim();
      }
    }

    // 3. Byg line_items (enten via Stripe Price ID eller kundens aftalte beløb)
    const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = [];

    if (stripePriceId) {
      lineItems.push({
        price: stripePriceId,
        quantity: 1,
      });
    } else {
      const basePrice = Math.max(0, Number(billing.basePrice) || 0);
      if (basePrice <= 0) {
        return NextResponse.json(
          {
            error:
              'Mangler pris: Indtast enten et Stripe Price ID i Prislisten eller en basispris over 0 på kunden.',
          },
          { status: 400 }
        );
      }

      lineItems.push({
        price_data: {
          currency: currency.toLowerCase(),
          unit_amount: Math.round(basePrice * 100),
          recurring: {
            interval: interval === 'yearly' ? 'year' : 'month',
          },
          product_data: {
            name: `Down The Line — ${subscriptionLevel}`,
          },
        },
        quantity: 1,
      });
    }

    const baseUrl = getAppBaseUrl(request);
    const returnUrlBase = `${baseUrl}/${lang}/super-admin`;

    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      customer: stripeCustomerId,
      line_items: lineItems,
      allow_promotion_codes: true,
      success_url: `${returnUrlBase}?stripe=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${returnUrlBase}?stripe=cancelled`,
      metadata: {
        entityType,
        entityId,
        subscriptionLevel,
        billingInterval: interval,
      },
      subscription_data: {
        metadata: {
          entityType,
          entityId,
          subscriptionLevel,
          billingInterval: interval,
        },
      },
    });

    return NextResponse.json({
      url: session.url,
      sessionId: session.id,
      stripeCustomerId,
    });
  } catch (error: any) {
    console.error('Stripe checkout error:', error);
    return NextResponse.json(
      { error: error?.message || 'Kunne ikke oprette Stripe Checkout-session.' },
      { status: 500 }
    );
  }
}