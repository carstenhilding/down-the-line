// app/api/auth/register/route.ts
import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from '@/lib/server/firebaseAdmin';
import {
  isIndividualPlan,
  isSelfServePlan,
  MODULE_LABELS,
  normalizePlanParam,
  PLAN_DEFAULT_MODULES,
} from '@/lib/billingPlans';
import type {
  BillingCurrency,
  BillingInterval,
  DTLBillingInfo,
  DTLClubContact,
  DTLModuleAccessMap,
  DTLModuleKey,
  DTLPricingCatalog,
} from '@/lib/server/data';

export const runtime = 'nodejs';

interface RegisterRequestBody {
  accountType: 'individual' | 'club';
  plan: string;
  billingInterval?: BillingInterval;
  paymentMethod?: string;
  addonModules?: string[];
  lang?: string;

  // Brugeroplysninger
  name: string;
  phone?: string;
  country?: string;

  // Kluboplysninger (kun ved accountType === 'club')
  clubName?: string;
  contactRole?: string;
}

const msg = (lang: 'da' | 'en', da: string, en: string) =>
  lang === 'en' ? en : da;

function normalizeCountryCode(raw: string | undefined): string {
  const cleaned = (raw || 'DK').trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(cleaned)) return cleaned;
  return 'DK';
}

export async function POST(request: Request) {
  let lang: 'da' | 'en' = 'da';

  try {
    const body = (await request.json().catch(() => ({}))) as Partial<RegisterRequestBody>;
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
            'Manglende login-token. Opret eller log ind på din konto først.',
            'Missing login token. Please create or sign in to your account first.'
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

    const cleanEmail = (decoded.email || '').trim().toLowerCase();
    if (!cleanEmail) {
      return NextResponse.json(
        {
          error: msg(
            lang,
            'Login-kontoen mangler en e-mailadresse.',
            'The login account is missing an email address.'
          ),
        },
        { status: 400 }
      );
    }

    // Afvis faktura / bankoverførsel for selvbetjening — kun kort eller MobilePay (Vipps) via Stripe
    if (body.paymentMethod && body.paymentMethod !== 'card' && body.paymentMethod !== 'stripe') {
      return NextResponse.json(
        {
          error: msg(
            lang,
            'Online oprettelse understøtter kun kortbetaling og MobilePay / Vipps via Stripe.',
            'Online signup only supports card payment and MobilePay / Vipps via Stripe.'
          ),
        },
        { status: 400 }
      );
    }

    const accountType = body.accountType;
    if (accountType !== 'individual' && accountType !== 'club') {
      return NextResponse.json(
        {
          error: msg(
            lang,
            'Vælg enten individuel træner eller breddeklub.',
            'Choose either individual coach or grassroots club.'
          ),
        },
        { status: 400 }
      );
    }

    const plan = normalizePlanParam(body.plan);
    if (!plan || !isSelfServePlan(plan)) {
      return NextResponse.json(
        {
          error: msg(
            lang,
            'Denne pakke kan ikke oprettes direkte online. Kontakt Down The Line salg.',
            'This plan cannot be purchased online. Please contact Down The Line sales.'
          ),
        },
        { status: 403 }
      );
    }

    if (accountType === 'individual' && !isIndividualPlan(plan)) {
      return NextResponse.json(
        {
          error: msg(
            lang,
            'Vælg en individuel trænerpakke (Starter, Advance eller Expert).',
            'Select an individual coach plan (Starter, Advance, or Expert).'
          ),
        },
        { status: 400 }
      );
    }

    if (accountType === 'club' && isIndividualPlan(plan)) {
      return NextResponse.json(
        {
          error: msg(
            lang,
            'Vælg en breddeklub-pakke (Essential, Growth eller Complete).',
            'Select a grassroots club plan (Essential, Growth, or Complete).'
          ),
        },
        { status: 400 }
      );
    }

    const billingInterval: BillingInterval =
      body.billingInterval === 'yearly' ? 'yearly' : 'monthly';

    const cleanName = (body.name || '').trim();
    if (cleanName.length < 2) {
      return NextResponse.json(
        {
          error: msg(
            lang,
            'Indtast dit fulde navn (mindst 2 tegn).',
            'Enter your full name (at least 2 characters).'
          ),
        },
        { status: 400 }
      );
    }

    const cleanClubName = (body.clubName || '').trim();
    if (accountType === 'club' && cleanClubName.length < 2) {
      return NextResponse.json(
        {
          error: msg(
            lang,
            'Indtast klubbens navn (mindst 2 tegn).',
            'Enter the club name (at least 2 characters).'
          ),
        },
        { status: 400 }
      );
    }

    const db = getAdminDb();

    // Tjek at brugeren ikke allerede har en profil i Firestore (UID eller e-mail)
    const userRef = db.collection('users').doc(decoded.uid);
    const [existingByUid, existingByEmail] = await Promise.all([
      userRef.get(),
      db.collection('users').where('email', '==', cleanEmail).limit(1).get(),
    ]);

    if (existingByUid.exists || !existingByEmail.empty) {
      return NextResponse.json(
        {
          error: msg(
            lang,
            'Der findes allerede en profil for denne konto. Log ind i stedet.',
            'A profile already exists for this account. Please sign in instead.'
          ),
        },
        { status: 409 }
      );
    }

    // Hent officielle priser og Stripe-ID'er fra serverens prisliste (settings/pricing)
    const pricingSnap = await db.collection('settings').doc('pricing').get();
    const catalog = (
      pricingSnap.exists ? pricingSnap.data() || {} : {}
    ) as Partial<DTLPricingCatalog>;

    const currencyRaw = catalog.currency || 'DKK';
    const currency: BillingCurrency =
      currencyRaw === 'EUR' || currencyRaw === 'USD' ? currencyRaw : 'DKK';

    const planEntry = catalog.plans?.[plan];
    const basePrice = planEntry
      ? Math.max(
          0,
          Number(billingInterval === 'yearly' ? planEntry.yearly : planEntry.monthly) || 0
        )
      : 0;
    const stripePlanPriceId = planEntry
      ? (
          (billingInterval === 'yearly'
            ? planEntry.stripeYearlyPriceId
            : planEntry.stripeMonthlyPriceId) || ''
        ).trim()
      : '';

    if (!stripePlanPriceId && basePrice <= 0) {
      return NextResponse.json(
        {
          error: msg(
            lang,
            'Prisen for denne pakke er ikke sat op endnu. Kontakt Down The Line.',
            'Pricing for this plan is not configured yet. Please contact Down The Line.'
          ),
        },
        { status: 400 }
      );
    }

    // Byg modul-adgang: standardmoduler + gyldige tilkøbsmoduler
    const defaultModules = PLAN_DEFAULT_MODULES[plan] || [];
    const defaultSet = new Set<DTLModuleKey>(defaultModules);
    const moduleAccess: DTLModuleAccessMap = {};

    for (const key of defaultModules) {
      moduleAccess[key] = {
        enabled: true,
        isAddon: false,
        addonPrice: 0,
      };
    }

    const requestedAddons = Array.isArray(body.addonModules)
      ? Array.from(new Set(body.addonModules))
      : [];
    const validAddonKeys: DTLModuleKey[] = [];

    for (const rawKey of requestedAddons) {
      if (typeof rawKey !== 'string') continue;
      if (!(rawKey in MODULE_LABELS)) continue;
      const key = rawKey as DTLModuleKey;
      if (defaultSet.has(key)) continue;

      const monthlyAddonPrice = Math.max(
        0,
        Number(catalog.moduleAddonsMonthly?.[key]) || 0
      );
      moduleAccess[key] = {
        enabled: true,
        isAddon: true,
        addonPrice: monthlyAddonPrice,
      };
      validAddonKeys.push(key);
    }

    const cleanPhone = (body.phone || '').trim();
    const country = normalizeCountryCode(body.country);
    const todayIso = new Date().toISOString().slice(0, 10);

    const billing: DTLBillingInfo = {
      arrangement: 'paid',
      paymentStatus: 'pending',
      currency,
      billingInterval,
      basePrice,
      discountType: 'none',
      discountValue: 0,
      discountReason: '',
      freeReason: '',
      freeUntilDate: '',
      customerSince: todayIso,
      nextBillingDate: '',
      lastPaymentDate: '',
      billingNotes: msg(
        lang,
        'Online betaling (Kort / MobilePay / Vipps via Stripe) valgt ved selvbetjent oprettelse.',
        'Online payment (Card / MobilePay / Vipps via Stripe) selected during self-serve signup.'
      ),
      payments: [],
      companyName: '',
      cvrOrVat: '',
      eanNumber: '',
      invoiceEmail: cleanEmail,
      invoiceAddress: '',
      poReference: '',
      paymentTermsDays: 0,
      stripeCustomerId: '',
      stripeSubscriptionId: '',
    };

    const batch = db.batch();
    let entityType: 'club' | 'user' = 'user';
    let entityId = decoded.uid;
    let entityName = cleanName;
    let redirectPath = 'dashboard';

    if (accountType === 'club') {
      const clubRef = db.collection('clubs').doc();
      const contactRole =
        (body.contactRole || '').trim() ||
        msg(lang, 'Klubejer', 'Club Owner');

      const contacts: DTLClubContact[] = [
        {
          id: `contact_${Date.now()}`,
          name: cleanName,
          role: contactRole,
          email: cleanEmail,
          phone: cleanPhone,
          isPrimary: true,
        },
      ];

      batch.create(clubRef, {
        name: cleanClubName,
        country,
        subscriptionLevel: plan,
        logoUrl: null,
        contacts,
        billing,
        moduleAccess,
        isActive: true,
        deactivatedAt: null,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
        integrations: {
          veoEnabled: false,
          wyscoutEnabled: false,
          catapultEnabled: false,
        },
        aiSettings: {
          physioRiskTolerance: 'Medium',
          autoTaggingEnabled: false,
          predictiveSessionEnabled: false,
        },
        tenantConfig: {
          parentFederationId: null,
        },
      });

      batch.create(userRef, {
        authUid: decoded.uid,
        name: cleanName,
        fullName: cleanName,
        email: cleanEmail,
        phone: cleanPhone,
        title: contactRole,
        role: 'club_owner',
        secondaryRoles: [],
        subscriptionLevel: plan,
        clubId: clubRef.id,
        clubName: cleanClubName,
        teamIds: [],
        teamNames: [],
        teamId: '',
        teamName: '',
        country,
        isActive: true,
        isDTLStaff: false,
        isOwner: false,
        lastLoginAt: FieldValue.serverTimestamp(),
        photoUrl: '',
        customPermissions: {},
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      entityType = 'club';
      entityId = clubRef.id;
      entityName = cleanClubName;
      redirectPath = 'club';
    } else {
      batch.create(userRef, {
        authUid: decoded.uid,
        name: cleanName,
        fullName: cleanName,
        email: cleanEmail,
        phone: cleanPhone,
        title: msg(lang, 'Træner', 'Coach'),
        role: 'coach',
        secondaryRoles: [],
        subscriptionLevel: plan,
        clubId: null,
        clubName: null,
        country,
        billing,
        moduleAccess,
        isActive: true,
        isDTLStaff: false,
        isOwner: false,
        lastLoginAt: FieldValue.serverTimestamp(),
        photoUrl: '',
        customPermissions: {},
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    // Log oprettelsen i billingAuditLogs, så den straks ses i FinanceTab
    const auditRef = db.collection('billingAuditLogs').doc();
    const addonSummary =
      validAddonKeys.length > 0
        ? ` (+ ${validAddonKeys.join(', ')})`
        : '';
    batch.create(auditRef, {
      entityType,
      entityId,
      entityName,
      action: 'billing_updated',
      summary: `Selvbetjent oprettelse (${plan}${addonSummary}) — sendes til Stripe Checkout (kort / MobilePay / Vipps).`,
      details: `${billingInterval} · ${basePrice} ${currency}`,
      performedByUserId: decoded.uid,
      performedByName: cleanName,
      performedByRole: accountType === 'club' ? 'club_owner' : 'coach',
      createdAt: FieldValue.serverTimestamp(),
    });

    await batch.commit();

    return NextResponse.json({
      ok: true,
      entityType,
      entityId,
      plan,
      billingInterval,
      redirectPath,
    });
  } catch (error: unknown) {
    console.error('Register API error:', error);
    const message = error instanceof Error ? error.message : '';
    return NextResponse.json(
      {
        error:
          message ||
          msg(
            lang,
            'Kunne ikke oprette kontoen. Prøv igen.',
            'Could not create the account. Please try again.'
          ),
      },
      { status: 500 }
    );
  }
}