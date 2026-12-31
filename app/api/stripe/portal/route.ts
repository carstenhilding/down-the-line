// app/api/stripe/portal/route.ts
import { NextResponse } from 'next/server';
import { getAdminAuth, getAdminDb } from '@/lib/server/firebaseAdmin';
import { getStripe, getAppBaseUrl } from '@/lib/server/stripe';
import type { DTLBillingInfo } from '@/lib/server/data';

export const runtime = 'nodejs';

interface PortalRequestBody {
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

  // En individuel bruger må altid åbne sin egen betalingsportal
  if (entityType === 'user' && uid === entityId) {
    return { allowed: true, isDtlStaff: false };
  }

  // En Klubejer / Klub-Admin må åbne portalen for sin egen klub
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

export async function POST(request: Request) {
  let lang: 'da' | 'en' = 'da';

  try {
    const body = (await request.json().catch(() => ({}))) as Partial<PortalRequestBody>;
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
            'Du har ikke rettighed til at åbne Stripe-portalen for denne konto.',
            'You do not have permission to open the Stripe portal for this account.'
          ),
        },
        { status: 403 }
      );
    }

    const db = getAdminDb();
    const collectionName = entityType === 'club' ? 'clubs' : 'users';
    const entitySnap = await db.collection(collectionName).doc(entityId).get();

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
    const stripeCustomerId = (billing.stripeCustomerId || '').trim();

    if (!stripeCustomerId) {
      return NextResponse.json(
        {
          error: msg(
            lang,
            'Kontoen har ikke et Stripe Customer ID endnu. Opret et Stripe-betalingslink først.',
            'This account does not have a Stripe Customer ID yet. Create a Stripe checkout link first.'
          ),
        },
        { status: 400 }
      );
    }

    const stripe = getStripe();
    const baseUrl = getAppBaseUrl(request);
    const returnPath = access.isDtlStaff
      ? 'super-admin'
      : entityType === 'club'
      ? 'club'
      : 'dashboard';

    const portalSession = await stripe.billingPortal.sessions.create({
      customer: stripeCustomerId,
      return_url: `${baseUrl}/${lang}/${returnPath}`,
    });

    return NextResponse.json({
      url: portalSession.url,
    });
  } catch (error: unknown) {
    console.error('Stripe portal error:', error);
    const errorMessage = error instanceof Error ? error.message : '';
    return NextResponse.json(
      {
        error:
          errorMessage ||
          msg(
            lang,
            'Kunne ikke åbne Stripe Customer Portal.',
            'Could not open Stripe Customer Portal.'
          ),
      },
      { status: 500 }
    );
  }
}