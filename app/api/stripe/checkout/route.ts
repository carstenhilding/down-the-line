// app/api/stripe/checkout/route.ts
import { NextResponse } from 'next/server';
import type Stripe from 'stripe';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from '@/lib/server/firebaseAdmin';
import { getStripe, getAppBaseUrl } from '@/lib/server/stripe';
import {
  isSalesOnlyPlan,
  MODULE_LABELS,
  PLAN_DEFAULT_MODULES,
} from '@/lib/billingPlans';
import type {
  BillingCurrency,
  BillingInterval,
  DTLBillingInfo,
  DTLModuleAccessMap,
  DTLModuleAddon,
  DTLModuleKey,
  DTLPricingCatalog,
  SubscriptionLevel,
} from '@/lib/server/data';

export const runtime = 'nodejs';

interface CheckoutRequestBody {
  entityType: 'club' | 'user';
  entityId: string;
  lang?: string;
}

interface CallerAccess {
  allowed: boolean;
  isDtlStaff: boolean;
}

const DTL_FINANCE_DEFAULT_ROLES = [
  'dtl_owner',
  'dtl_ceo',
  'dtl_cfo',
  'dtl_admin',
  'dtl_sales',
];

const msg = (lang: 'da' | 'en', da: string, en: string) =>
  lang === 'en' ? en : da;

async function getCallerAccess(
  uid: string,
  email: string,
  emailVerified: boolean,
  entityType: 'club' | 'user',
  entityId: string
): Promise<CallerAccess> {
  if (emailVerified && email.toLowerCase() === 'carstenhilding@gmail.com') {
    return { allowed: true, isDtlStaff: true };
  }

  const db = getAdminDb();
  const callerSnap = await db.collection('users').doc(uid).get();
  const data = callerSnap.exists ? callerSnap.data() || {} : {};

  if (callerSnap.exists && data.isActive === false) {
    return { allowed: false, isDtlStaff: false };
  }

  const role = String(data.role || '');
  const isOwnerDoc = data.isOwner === true || role === 'dtl_owner';
  if (isOwnerDoc) {
    return { allowed: true, isDtlStaff: true };
  }

  const custom = data.customPermissions as Record<string, boolean> | undefined;
  const hasDtlFinancePerm =
    custom && typeof custom.canViewFinances === 'boolean'
      ? custom.canViewFinances
      : DTL_FINANCE_DEFAULT_ROLES.includes(role);

  if (callerSnap.exists && hasDtlFinancePerm) {
    return { allowed: true, isDtlStaff: true };
  }

  // En individuel bruger må starte betaling for sin egen konto
  if (entityType === 'user' && uid === entityId) {
    return { allowed: true, isDtlStaff: false };
  }

  // En Klubejer / Klub-Admin må starte betaling for sin egen klub
  if (
    callerSnap.exists &&
    entityType === 'club' &&
    String(data.clubId || '') === entityId &&
    (role === 'club_owner' || role === 'club_admin')
  ) {
    return { allowed: true, isDtlStaff: false };
  }

  return { allowed: false, isDtlStaff: false };
}

function getFallbackEmail(
  entityData: FirebaseFirestore.DocumentData,
  billing: Partial<DTLBillingInfo>,
  tokenEmail: string
): string | undefined {
  const invoiceEmail = (billing.invoiceEmail || '').trim();
  if (invoiceEmail) return invoiceEmail;

  const docEmail = (entityData.email || '').trim();
  if (docEmail) return docEmail;

  if (Array.isArray(entityData.contacts)) {
    const primary = entityData.contacts.find((c: { isPrimary?: boolean; email?: string }) => c?.isPrimary && c?.email);
    if (primary?.email) return String(primary.email).trim();
    const first = entityData.contacts.find((c: { email?: string }) => c?.email);
    if (first?.email) return String(first.email).trim();
  }

  return tokenEmail.trim() || undefined;
}

export async function POST(request: Request) {
  let lang: 'da' | 'en' = 'da';

  try {
    const body = (await request.json().catch(() => ({}))) as Partial<CheckoutRequestBody>;
    lang = body.lang === 'en' ? 'en' : 'da';

    const authHeader = request.headers.get('authorization') || '';
    const bearerToken = authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : '';
    const idToken =
      (request.headers.get('x-firebase-token') || '').trim() || bearerToken;

    if (!idToken) {
      return NextResponse.json(
        {
          error: msg(
            lang,
            'Manglende login-token (Authorization header).',
            'Missing login token (Authorization header).'
          ),
        },
        { status: 401 }
      );
    }

    const decoded = await getAdminAuth().verifyIdToken(idToken).catch(() => null);
    if (!decoded) {
      return NextResponse.json(
        {
          error: msg(
            lang,
            'Ugyldigt eller udløbet login-token.',
            'Invalid or expired login token.'
          ),
        },
        { status: 401 }
      );
    }

    const entityType = body.entityType;
    const entityId = (body.entityId || '').trim();

    if ((entityType !== 'club' && entityType !== 'user') || !entityId) {
      return NextResponse.json(
        {
          error: msg(
            lang,
            'Ugyldig entityType eller entityId.',
            'Invalid entityType or entityId.'
          ),
        },
        { status: 400 }
      );
    }

    const access = await getCallerAccess(
      decoded.uid,
      decoded.email || '',
      decoded.email_verified === true,
      entityType,
      entityId
    );
    if (!access.allowed) {
      return NextResponse.json(
        {
          error: msg(
            lang,
            'Du har ikke rettighed til at oprette Stripe-betaling for denne konto.',
            'You do not have permission to create a Stripe checkout for this account.'
          ),
        },
        { status: 403 }
      );
    }

    const db = getAdminDb();
    const collectionName = entityType === 'club' ? 'clubs' : 'users';
    const entityRef = db.collection(collectionName).doc(entityId);
    const entitySnap = await entityRef.get();

    if (!entitySnap.exists) {
      return NextResponse.json(
        {
          error: msg(
            lang,
            'Kontoen blev ikke fundet i Firestore.',
            'Account was not found in Firestore.'
          ),
        },
        { status: 404 }
      );
    }

    const entityData = entitySnap.data() || {};
    const billing = (entityData.billing || {}) as Partial<DTLBillingInfo>;
    const moduleAccess = (entityData.moduleAccess || {}) as DTLModuleAccessMap;
    const subscriptionLevel = (entityData.subscriptionLevel ||
      'Starter') as SubscriptionLevel;
    const interval: BillingInterval =
      billing.billingInterval === 'yearly' ? 'yearly' : 'monthly';

    if (billing.arrangement === 'free_dtl_test') {
      return NextResponse.json(
        {
          error: msg(
            lang,
            'Kontoen står som gratis DTL-test og kan ikke sendes til Stripe-betaling.',
            'This account is marked as a free DTL test and cannot be sent to Stripe Checkout.'
          ),
        },
        { status: 400 }
      );
    }

    // Performance, Elite, Enterprise og Federation kræver salg/kontrakt ved selvbetjening
    if (!access.isDtlStaff && isSalesOnlyPlan(subscriptionLevel)) {
      return NextResponse.json(
        {
          error: msg(
            lang,
            `Pakken ${subscriptionLevel} kræver en aftale med Down The Line salg.`,
            `The ${subscriptionLevel} plan requires a contract with Down The Line sales.`
          ),
        },
        { status: 403 }
      );
    }

    // Hent central prisliste (settings/pricing)
    const pricingSnap = await db.collection('settings').doc('pricing').get();
    const catalog = (
      pricingSnap.exists ? pricingSnap.data() || {} : {}
    ) as Partial<DTLPricingCatalog>;

    const currencyRaw = billing.currency || catalog.currency || 'DKK';
    const currency: BillingCurrency =
      currencyRaw === 'EUR' || currencyRaw === 'USD' ? currencyRaw : 'DKK';

    const planEntry = catalog.plans?.[subscriptionLevel];
    const catalogPlanPrice = planEntry
      ? Math.max(
          0,
          Number(interval === 'yearly' ? planEntry.yearly : planEntry.monthly) || 0
        )
      : 0;
    const stripePlanPriceId = planEntry
      ? (
          (interval === 'yearly'
            ? planEntry.stripeYearlyPriceId
            : planEntry.stripeMonthlyPriceId) || ''
        ).trim()
      : '';

    const basePrice =
      typeof billing.basePrice === 'number' && billing.basePrice > 0
        ? billing.basePrice
        : catalogPlanPrice;

    // Find aktive tilkøbsmoduler uden for standardpakken
    const includedModules = new Set<DTLModuleKey>(
      PLAN_DEFAULT_MODULES[subscriptionLevel] || []
    );
    const activeAddons = (
      Object.entries(moduleAccess) as [DTLModuleKey, DTLModuleAddon | undefined][]
    )
      .filter(([key, cfg]) => Boolean(cfg?.enabled) && !includedModules.has(key))
      .map(([key, cfg]) => {
        const catalogMonthly = Math.max(
          0,
          Number(catalog.moduleAddonsMonthly?.[key]) || 0
        );
        const monthlyPrice =
          typeof cfg?.addonPrice === 'number' && !Number.isNaN(cfg.addonPrice)
            ? Math.max(0, cfg.addonPrice)
            : catalogMonthly;
        const stripeAddonPriceId = (
          catalog.moduleAddonStripePriceIds?.[key] || ''
        ).trim();
        return {
          key,
          monthlyPrice,
          catalogMonthly,
          stripeAddonPriceId,
        };
      });

    const monthlyAddonsTotal = activeAddons.reduce(
      (sum, item) => sum + item.monthlyPrice,
      0
    );
    const addonsForInterval =
      interval === 'yearly' ? monthlyAddonsTotal * 12 : monthlyAddonsTotal;

    const discountType = billing.discountType || 'none';
    const discountValue = Math.max(0, Number(billing.discountValue) || 0);
    const hasCustomDiscount = discountType !== 'none' && discountValue > 0;

    // Byg line_items (samme beregning som calculateBillingSummary i superAdminConfig.ts)
    const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = [];

    if (hasCustomDiscount) {
      const grossPeriodPrice = basePrice + addonsForInterval;
      let discountAmount = 0;
      if (discountType === 'percent') {
        const pct = Math.min(100, discountValue);
        discountAmount = Math.round((grossPeriodPrice * pct) / 100);
      } else if (discountType === 'fixed') {
        discountAmount = Math.min(grossPeriodPrice, discountValue);
      }
      const netPeriodPrice = Math.max(0, grossPeriodPrice - discountAmount);

      if (netPeriodPrice <= 0) {
        return NextResponse.json(
          {
            error: msg(
              lang,
              'Rabatten giver 0 kr. Brug "Gratis DTL-test" i stedet for Stripe-betaling.',
              'The discount reduces the total to 0. Use "Free DTL Test" instead of Stripe Checkout.'
            ),
          },
          { status: 400 }
        );
      }

      const addonNames = activeAddons
        .filter((a) => a.monthlyPrice > 0)
        .map((a) => MODULE_LABELS[a.key]?.[lang] || a.key);
      const productName =
        addonNames.length > 0
          ? `Down The Line — ${subscriptionLevel} (+ ${addonNames.join(', ')})`
          : `Down The Line — ${subscriptionLevel}`;

      lineItems.push({
        price_data: {
          currency: currency.toLowerCase(),
          unit_amount: Math.round(netPeriodPrice * 100),
          recurring: {
            interval: interval === 'yearly' ? 'year' : 'month',
          },
          product_data: {
            name: productName.slice(0, 250),
          },
        },
        quantity: 1,
      });
    } else {
      // Hovedpakke
      if (stripePlanPriceId) {
        lineItems.push({
          price: stripePlanPriceId,
          quantity: 1,
        });
      } else {
        if (basePrice <= 0) {
          return NextResponse.json(
            {
              error: msg(
                lang,
                'Mangler pris: Indtast enten et Stripe Price ID i Prislisten eller en basispris over 0 på kunden.',
                'Missing price: Enter either a Stripe Price ID in the Pricing Catalog or a base price above 0 on the account.'
              ),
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

      // Tilkøbsmoduler (Stripe Price ID bruges kun ved månedlig afregning, når prisen ikke er overstyret)
      for (const addon of activeAddons) {
        const useStripePrice =
          interval === 'monthly' &&
          Boolean(addon.stripeAddonPriceId) &&
          addon.monthlyPrice === addon.catalogMonthly;

        if (useStripePrice) {
          lineItems.push({
            price: addon.stripeAddonPriceId,
            quantity: 1,
          });
        } else if (addon.monthlyPrice > 0) {
          const addonIntervalAmount =
            interval === 'yearly'
              ? addon.monthlyPrice * 12
              : addon.monthlyPrice;
          lineItems.push({
            price_data: {
              currency: currency.toLowerCase(),
              unit_amount: Math.round(addonIntervalAmount * 100),
              recurring: {
                interval: interval === 'yearly' ? 'year' : 'month',
              },
              product_data: {
                name: msg(
                  lang,
                  `Tilkøb: ${MODULE_LABELS[addon.key]?.da || addon.key}`,
                  `Add-on: ${MODULE_LABELS[addon.key]?.en || addon.key}`
                ),
              },
            },
            quantity: 1,
          });
        }
      }
    }

    const entityName =
      entityData.name || entityData.fullName || entityData.email || entityId;
    const customerEmail = getFallbackEmail(
      entityData,
      billing,
      decoded.email || ''
    );

    const stripe = getStripe();

    // Find eller opret Stripe Customer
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

    const baseUrl = getAppBaseUrl(request);
    const returnPath = access.isDtlStaff
      ? 'super-admin'
      : entityType === 'club'
      ? 'club'
      : 'dashboard';
    const returnUrlBase = `${baseUrl}/${lang}/${returnPath}`;

    const addonKeysCsv = activeAddons.map((a) => a.key).join(',').slice(0, 500);
    const sharedMetadata = {
      entityType,
      entityId,
      subscriptionLevel,
      billingInterval: interval,
      addonModules: addonKeysCsv,
    };

    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      customer: stripeCustomerId,
      line_items: lineItems,
      // Undgå dobbeltrabat hvis DTL allerede har givet en fast/procentvis rabat
      ...(hasCustomDiscount ? {} : { allow_promotion_codes: true }),
      success_url: `${returnUrlBase}?stripe=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${returnUrlBase}?stripe=cancelled`,
      metadata: sharedMetadata,
      subscription_data: {
        metadata: sharedMetadata,
      },
    });

    return NextResponse.json({
      url: session.url,
      sessionId: session.id,
      stripeCustomerId,
    });
  } catch (error: unknown) {
    console.error('Stripe checkout error:', error);
    const errorMessage =
      error instanceof Error ? error.message : '';
    return NextResponse.json(
      {
        error:
          errorMessage ||
          msg(
            lang,
            'Kunne ikke oprette Stripe Checkout-session.',
            'Could not create Stripe Checkout session.'
          ),
      },
      { status: 500 }
    );
  }
}