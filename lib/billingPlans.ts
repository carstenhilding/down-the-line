// lib/billingPlans.ts
// Fælles regler for abonnementer og tilkøbsmoduler.
// Må IKKE importere Firebase, så den kan bruges på både klient og server.
import type { DTLModuleKey, SubscriptionLevel } from '@/lib/server/data';

export const SELF_SERVE_INDIVIDUAL_PLANS: readonly SubscriptionLevel[] = [
  'Starter',
  'Advance',
  'Expert',
];

export const SELF_SERVE_CLUB_PLANS: readonly SubscriptionLevel[] = [
  'Essential',
  'Growth',
  'Complete',
];

export const SELF_SERVE_PLANS: readonly SubscriptionLevel[] = [
  ...SELF_SERVE_INDIVIDUAL_PLANS,
  ...SELF_SERVE_CLUB_PLANS,
];

export const SALES_ONLY_PLANS: readonly SubscriptionLevel[] = [
  'Performance',
  'Elite',
  'Enterprise',
  'Federation',
];

export function isIndividualPlan(level: SubscriptionLevel): boolean {
  return SELF_SERVE_INDIVIDUAL_PLANS.includes(level);
}

export function isSelfServePlan(level: SubscriptionLevel): boolean {
  return SELF_SERVE_PLANS.includes(level);
}

export function isSalesOnlyPlan(level: SubscriptionLevel): boolean {
  return SALES_ONLY_PLANS.includes(level);
}

/**
 * Sikker normalisering af pakkenavn fra URL/oversættelser.
 * Håndterer bl.a. "Advanced" (i18n/main.ts) -> "Advance" (data.ts).
 */
export function normalizePlanParam(
  raw: string | null | undefined
): SubscriptionLevel | null {
  const cleaned = (raw || '').trim().toLowerCase();
  if (!cleaned) return null;
  if (cleaned === 'advanced') return 'Advance';

  const allPlans: SubscriptionLevel[] = [
    ...SELF_SERVE_PLANS,
    ...SALES_ONLY_PLANS,
  ];
  return allPlans.find((plan) => plan.toLowerCase() === cleaned) || null;
}

export const MODULE_LABELS: Record<DTLModuleKey, { da: string; en: string }> = {
  the_turf: {
    da: 'The Turf (Session Planner & Øvelser)',
    en: 'The Turf (Session Planner & Drills)',
  },
  dtl_studio: {
    da: 'DTL Studio (Taktik & 3D)',
    en: 'DTL Studio (Tactics & 3D)',
  },
  infinite_canvas: {
    da: 'The Infinite Canvas',
    en: 'The Infinite Canvas',
  },
  player_data: {
    da: 'Spillerdata & Readiness',
    en: 'Player Data & Readiness',
  },
  idp: {
    da: 'IDP (Individuelle Udviklingsplaner)',
    en: 'IDP (Individual Development Plans)',
  },
  video: {
    da: 'Videoanalyse',
    en: 'Video Analysis',
  },
  scouting: {
    da: 'Scouting & Rekruttering',
    en: 'Scouting & Recruitment',
  },
  gps_ecosystem: {
    da: 'GPS & Økosystem-integrationer',
    en: 'GPS & Ecosystem Integrations',
  },
  ai_assistant: {
    da: 'AI Assistent & Auto-tagging',
    en: 'AI Assistant & Auto-Tagging',
  },
};

export const PLAN_DEFAULT_MODULES: Record<SubscriptionLevel, DTLModuleKey[]> = {
  Starter: ['the_turf'],
  Advance: ['the_turf', 'dtl_studio', 'player_data'],
  Expert: [
    'the_turf',
    'dtl_studio',
    'infinite_canvas',
    'player_data',
    'idp',
    'ai_assistant',
  ],
  Essential: ['the_turf'],
  Growth: ['the_turf', 'dtl_studio', 'player_data'],
  Complete: ['the_turf', 'dtl_studio', 'infinite_canvas', 'player_data', 'idp'],
  Performance: [
    'the_turf',
    'dtl_studio',
    'infinite_canvas',
    'player_data',
    'idp',
    'video',
    'scouting',
  ],
  Elite: [
    'the_turf',
    'dtl_studio',
    'infinite_canvas',
    'player_data',
    'idp',
    'video',
    'scouting',
    'ai_assistant',
  ],
  Enterprise: [
    'the_turf',
    'dtl_studio',
    'infinite_canvas',
    'player_data',
    'idp',
    'video',
    'scouting',
    'gps_ecosystem',
    'ai_assistant',
  ],
  Federation: [
    'the_turf',
    'dtl_studio',
    'infinite_canvas',
    'player_data',
    'idp',
    'video',
    'scouting',
    'gps_ecosystem',
    'ai_assistant',
  ],
};