// app/api/stripe/webhook/route.ts
import { NextResponse } from 'next/server';
import type Stripe from 'stripe';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/server/firebaseAdmin';
import { getStripe, getStripeWebhookSecret } from '@/lib/server/stripe';
import type {
  BillingCurrency,
  BillingInterval,
  DTLBillingInfo,
  DTLPaymentRecord,
  PaymentStatus,
} from '@/lib/server/data';

export const runtime = 'nodejs';

type TargetEntityType = 'club' | 'user';

interface WebhookTarget {
  ref: FirebaseFirestore.DocumentReference;
  entityType: TargetEntityType;
  entityName: string;
}

function normalizeCurrency(code: string | null | undefined): BillingCurrency {
  const upper = (code || 'DKK').toUpperCase();
  if (upper === 'EUR' || upper === 'USD') return upper;
  return 'DKK';
}

function toIsoDateFromUnix(seconds: number | null | undefined): string {
  if (!seconds) return new Date().toISOString().slice(0, 10);
  return new Date(seconds * 1000).toISOString().slice(0, 10);
}

function mapSubscriptionStatus(status: Stripe.Subscription.Status): PaymentStatus {
  if (status === 'active' || status === 'trialing') return 'paid';
  if (status === 'past_due' || status === 'unpaid') return 'overdue';
  return 'pending';
}

async function findEntityById(
  entityType: TargetEntityType,
  entityId: string
): Promise<WebhookTarget | null> {
  const db = getAdminDb();
  const colName = entityType === 'club' ? 'clubs' : 'users';
  const snap = await db.collection(colName).doc(entityId).get();
  if (!snap.exists) return null;
  const data = snap.data() || {};
  return {
    ref: snap.ref,
    entityType,
    entityName: data.name || data.fullName || data.email || snap.id,
  };
}

async function findEntityByStripeCustomerId(
  stripeCustomerId: string
): Promise<WebhookTarget | null> {
  const db = getAdminDb();
  const collections: ReadonlyArray<{ colName: string; entityType: TargetEntityType }> = [
    { colName: 'clubs', entityType: 'club' },
    { colName: 'users', entityType: 'user' },
  ];

  for (const { colName, entityType } of collections) {
    const snap = await db
      .collection(colName)
      .where('billing.stripeCustomerId', '==', stripeCustomerId)
      .limit(1)
      .get();

    if (!snap.empty) {
      const docSnap = snap.docs[0];
      const data = docSnap.data() || {};
      return {
        ref: docSnap.ref,
        entityType,
        entityName: data.name || data.fullName || data.email || docSnap.id,
      };
    }
  }

  return null;
}

async function appendAuditLog(params: {
  entityType: TargetEntityType;
  entityId: string;
  entityName: string;
  action: 'payment_recorded' | 'billing_updated';
  summary: string;
  details?: string;
}) {
  const db = getAdminDb();
  await db.collection('billingAuditLogs').add({
    entityType: params.entityType,
    entityId: params.entityId,
    entityName: params.entityName,
    action: params.action,
    summary: params.summary,
    details: params.details || '',
    performedByUserId: null,
    performedByName: 'Stripe Webhook',
    performedByRole: 'system',
    createdAt: FieldValue.serverTimestamp(),
  });
}

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const signature = request.headers.get('stripe-signature');

    if (!signature) {
      return NextResponse.json(
        { error: 'Manglende stripe-signature header.' },
        { status: 400 }
      );
    }

    const stripe = getStripe();
    const webhookSecret = getStripeWebhookSecret();

    let event: Stripe.Event;
    try {
      event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : '';
      console.error('Webhook signature verification failed:', message);
      return NextResponse.json(
        { error: 'Ugyldig Stripe webhook-signatur.' },
        { status: 400 }
      );
    }

    const db = getAdminDb();

    if (event.type === 'checkout.session.completed') {
      const session = event.data.object as Stripe.Checkout.Session;
      const entityType: TargetEntityType =
        session.metadata?.entityType === 'club' ? 'club' : 'user';
      const entityId = (session.metadata?.entityId || '').trim();
      const stripeCustomerId =
        typeof session.customer === 'string' ? session.customer : '';
      const stripeSubscriptionId =
        typeof session.subscription === 'string' ? session.subscription : '';
      const metaInterval = session.metadata?.billingInterval;
      const billingInterval: BillingInterval | null =
        metaInterval === 'yearly' || metaInterval === 'monthly'
          ? metaInterval
          : null;

      const target: WebhookTarget | null = entityId
        ? await findEntityById(entityType, entityId)
        : stripeCustomerId
        ? await findEntityByStripeCustomerId(stripeCustomerId)
        : null;

      if (target) {
        const isPaid =
          session.payment_status === 'paid' ||
          session.payment_status === 'no_payment_required';
        const nextStatus: PaymentStatus = isPaid ? 'paid' : 'pending';
        const paidDate = toIsoDateFromUnix(session.created);

        await db.runTransaction(async (tx) => {
          const freshSnap = await tx.get(target.ref);
          const currentBilling = (freshSnap.data()?.billing ||
            {}) as Partial<DTLBillingInfo>;

          tx.set(
            target.ref,
            {
              billing: {
                ...currentBilling,
                arrangement: 'paid',
                paymentStatus: nextStatus,
                ...(billingInterval ? { billingInterval } : {}),
                stripeCustomerId:
                  stripeCustomerId || currentBilling.stripeCustomerId || '',
                stripeSubscriptionId:
                  stripeSubscriptionId ||
                  currentBilling.stripeSubscriptionId ||
                  '',
                ...(isPaid ? { lastPaymentDate: paidDate } : {}),
              },
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
        });

        await appendAuditLog({
          entityType: target.entityType,
          entityId: target.ref.id,
          entityName: target.entityName,
          action: 'billing_updated',
          summary: isPaid
            ? 'Stripe Checkout gennemført — abonnement markeret som betalt.'
            : 'Stripe Checkout oprettet — afventer endelig betaling.',
          details: stripeSubscriptionId
            ? `Subscription: ${stripeSubscriptionId}`
            : session.id,
        });
      }
    }

    if (event.type === 'invoice.paid') {
      const invoice = event.data.object as Stripe.Invoice;
      const stripeCustomerId =
        typeof invoice.customer === 'string' ? invoice.customer : '';
      const target = stripeCustomerId
        ? await findEntityByStripeCustomerId(stripeCustomerId)
        : null;

      if (target) {
        const paidDate = toIsoDateFromUnix(
          invoice.status_transitions?.paid_at || invoice.created
        );
        const amount = Math.round((invoice.amount_paid || 0) / 100);
        const currency = normalizeCurrency(invoice.currency);
        const periodEnd = invoice.lines?.data?.[0]?.period?.end;

        const { alreadyRecorded } = await db.runTransaction(async (tx) => {
          const freshSnap = await tx.get(target.ref);
          const currentBilling = (freshSnap.data()?.billing ||
            {}) as Partial<DTLBillingInfo>;
          const existingPayments = Array.isArray(currentBilling.payments)
            ? currentBilling.payments
            : [];

          const isDup = existingPayments.some(
            (p) => p.stripeInvoiceId && p.stripeInvoiceId === invoice.id
          );

          const nextBillingDate = periodEnd
            ? toIsoDateFromUnix(periodEnd)
            : currentBilling.nextBillingDate || '';

          const newRecord: DTLPaymentRecord = {
            id: `stripe_${invoice.id}`,
            date: paidDate,
            amount,
            currency,
            status: 'paid',
            description:
              invoice.lines?.data?.[0]?.description || 'Stripe faktura',
            invoiceNumber: invoice.number || invoice.id,
            stripeInvoiceId: invoice.id,
          };

          const nextPayments = isDup
            ? existingPayments
            : [newRecord, ...existingPayments];

          tx.set(
            target.ref,
            {
              billing: {
                ...currentBilling,
                arrangement: 'paid',
                paymentStatus: 'paid',
                stripeCustomerId,
                lastPaymentDate: paidDate,
                nextBillingDate,
                payments: nextPayments,
              },
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );

          return { alreadyRecorded: isDup };
        });

        if (!alreadyRecorded) {
          await appendAuditLog({
            entityType: target.entityType,
            entityId: target.ref.id,
            entityName: target.entityName,
            action: 'payment_recorded',
            summary: `Stripe-betaling registreret: ${amount.toLocaleString('da-DK')} ${currency}.`,
            details: invoice.number ? `Faktura: ${invoice.number}` : invoice.id,
          });
        }
      }
    }

    if (event.type === 'invoice.payment_failed') {
      const invoice = event.data.object as Stripe.Invoice;
      const stripeCustomerId =
        typeof invoice.customer === 'string' ? invoice.customer : '';
      const target = stripeCustomerId
        ? await findEntityByStripeCustomerId(stripeCustomerId)
        : null;

      if (target) {
        await db.runTransaction(async (tx) => {
          const freshSnap = await tx.get(target.ref);
          const currentBilling = (freshSnap.data()?.billing ||
            {}) as Partial<DTLBillingInfo>;

          tx.set(
            target.ref,
            {
              billing: {
                ...currentBilling,
                paymentStatus: 'overdue',
              },
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
        });

        await appendAuditLog({
          entityType: target.entityType,
          entityId: target.ref.id,
          entityName: target.entityName,
          action: 'billing_updated',
          summary: 'Stripe-betaling fejlede — status sat til forfalden.',
          details: invoice.number ? `Faktura: ${invoice.number}` : invoice.id,
        });
      }
    }

    if (event.type === 'customer.subscription.updated') {
      const sub = event.data.object as Stripe.Subscription;
      const stripeCustomerId =
        typeof sub.customer === 'string' ? sub.customer : '';
      const target = stripeCustomerId
        ? await findEntityByStripeCustomerId(stripeCustomerId)
        : null;

      if (target) {
        const nextStatus = mapSubscriptionStatus(sub.status);
        const shouldClearSubId =
          sub.status === 'canceled' || sub.status === 'incomplete_expired';
        const nextSubId = shouldClearSubId ? '' : sub.id;

        const { changed } = await db.runTransaction(async (tx) => {
          const freshSnap = await tx.get(target.ref);
          const currentBilling = (freshSnap.data()?.billing ||
            {}) as Partial<DTLBillingInfo>;

          // Ignorer events for et ældre abonnement, hvis kunden har et nyere
          if (
            currentBilling.stripeSubscriptionId &&
            currentBilling.stripeSubscriptionId !== sub.id
          ) {
            return { changed: false };
          }

          const hasChanged =
            currentBilling.paymentStatus !== nextStatus ||
            (currentBilling.stripeSubscriptionId || '') !== nextSubId;

          if (!hasChanged) {
            return { changed: false };
          }

          tx.set(
            target.ref,
            {
              billing: {
                ...currentBilling,
                ...(nextStatus === 'paid' ? { arrangement: 'paid' as const } : {}),
                paymentStatus: nextStatus,
                stripeSubscriptionId: nextSubId,
              },
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );

          return { changed: true };
        });

        if (changed) {
          const cancelNote = sub.cancel_at_period_end
            ? ' (opsagt ved periodens udløb)'
            : '';
          await appendAuditLog({
            entityType: target.entityType,
            entityId: target.ref.id,
            entityName: target.entityName,
            action: 'billing_updated',
            summary: `Stripe-abonnement opdateret (${sub.status}) — status sat til ${nextStatus}.`,
            details: `${sub.id}${cancelNote}`,
          });
        }
      }
    }

    if (event.type === 'customer.subscription.deleted') {
      const sub = event.data.object as Stripe.Subscription;
      const stripeCustomerId =
        typeof sub.customer === 'string' ? sub.customer : '';
      const target = stripeCustomerId
        ? await findEntityByStripeCustomerId(stripeCustomerId)
        : null;

      if (target) {
        const { changed } = await db.runTransaction(async (tx) => {
          const freshSnap = await tx.get(target.ref);
          const currentBilling = (freshSnap.data()?.billing ||
            {}) as Partial<DTLBillingInfo>;

          // Ignorer hvis kunden allerede har fået et nyere abonnement
          if (
            currentBilling.stripeSubscriptionId &&
            currentBilling.stripeSubscriptionId !== sub.id
          ) {
            return { changed: false };
          }

          tx.set(
            target.ref,
            {
              billing: {
                ...currentBilling,
                paymentStatus: 'pending',
                stripeSubscriptionId: '',
              },
              updatedAt: FieldValue.serverTimestamp(),
            },
            { merge: true }
          );

          return { changed: true };
        });

        if (changed) {
          await appendAuditLog({
            entityType: target.entityType,
            entityId: target.ref.id,
            entityName: target.entityName,
            action: 'billing_updated',
            summary: 'Stripe-abonnement afsluttet.',
            details: sub.id,
          });
        }
      }
    }

    return NextResponse.json({ received: true });
  } catch (error: unknown) {
    console.error('Stripe webhook error:', error);
    const errorMessage = error instanceof Error ? error.message : '';
    return NextResponse.json(
      { error: errorMessage || 'Webhook-fejl.' },
      { status: 500 }
    );
  }
}