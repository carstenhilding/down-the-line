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

const DTL_FINANCE_DEFAULT_ROLES = [
  'dtl_owner',
  'dtl_ceo',
  'dtl_cfo',
  'dtl_admin',
  'dtl_sales',
];

async function canCallerOpenPortal(
  uid: string,
  email: string,
  emailVerified: boolean,
  entityType: 'club' | 'user',
  entityId: string
): Promise<boolean> {
  if (emailVerified && email.toLowerCase() === 'carstenhilding@gmail.com') {
    return true;
  }

  // En individuel bruger må altid åbne sin egen betalingsportal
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
    const body = (await request.json()) as Partial<PortalRequestBody>;

    const entityType = body.entityType;
    const entityId = (body.entityId || '').trim();
    const lang = body.lang === 'en' ? 'en' : 'da';

    if ((entityType !== 'club' && entityType !== 'user') || !entityId) {
      return NextResponse.json(
        { error: 'Ugyldig entityType eller entityId.' },
        { status: 400 }
      );
    }

    const allowed = await canCallerOpenPortal(
      decoded.uid,
      decoded.email || '',
      decoded.email_verified === true,
      entityType,
      entityId
    );
    if (!allowed) {
      return NextResponse.json(
        { error: 'Du har ikke rettighed til at åbne Stripe-portalen for denne konto.' },
        { status: 403 }
      );
    }

    const db = getAdminDb();
    const collectionName = entityType === 'club' ? 'clubs' : 'users';
    const entitySnap = await db.collection(collectionName).doc(entityId).get();

    if (!entitySnap.exists) {
      return NextResponse.json(
        { error: 'Kontoen blev ikke fundet i Firestore.' },
        { status: 404 }
      );
    }

    const entityData = entitySnap.data() || {};
    const billing = (entityData.billing || {}) as Partial<DTLBillingInfo>;
    const stripeCustomerId = (billing.stripeCustomerId || '').trim();

    if (!stripeCustomerId) {
      return NextResponse.json(
        {
          error:
            'Kontoen har ikke et Stripe Customer ID endnu. Opret et Stripe-betalingslink først.',
        },
        { status: 400 }
      );
    }

    const stripe = getStripe();
    const baseUrl = getAppBaseUrl(request);

    const portalSession = await stripe.billingPortal.sessions.create({
      customer: stripeCustomerId,
      return_url: `${baseUrl}/${lang}/super-admin`,
    });

    return NextResponse.json({
      url: portalSession.url,
    });
  } catch (error: any) {
    console.error('Stripe portal error:', error);
    return NextResponse.json(
      { error: error?.message || 'Kunne ikke åbne Stripe Customer Portal.' },
      { status: 500 }
    );
  }
}