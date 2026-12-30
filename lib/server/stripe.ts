// lib/server/stripe.ts
// KUN til server-side kode (API-routes & Server Components).
// Må aldrig importeres i 'use client'-filer.
import Stripe from 'stripe';

let stripeInstance: Stripe | null = null;

export function getStripe(): Stripe {
  if (stripeInstance) {
    return stripeInstance;
  }

  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) {
    throw new Error(
      'Stripe mangler STRIPE_SECRET_KEY i .env.local.'
    );
  }

  stripeInstance = new Stripe(secretKey);
  return stripeInstance;
}

export function getStripeWebhookSecret(): string {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    throw new Error(
      'Stripe mangler STRIPE_WEBHOOK_SECRET i .env.local.'
    );
  }
  return secret;
}

export function getAppBaseUrl(request?: Request): string {
  const envUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (envUrl) {
    return envUrl.replace(/\/+$/, '');
  }

  if (request) {
    const url = new URL(request.url);
    return url.origin.replace(/\/+$/, '');
  }

  return 'http://localhost:3000';
}