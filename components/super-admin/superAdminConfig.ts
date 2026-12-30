// components/super-admin/superAdminConfig.ts
import {
  UserRole,
  SubscriptionLevel,
  DTLUser,
  DTLStaffPermissions,
  FULL_OWNER_PERMISSIONS,
  DTLModuleKey,
  DTLModuleAccessMap,
  DTLBillingInfo,
  DTLPricingCatalog,
  DTLBillingAuditAction,
  BillingCurrency,
  BillingInterval,
  PaymentStatus,
} from '@/lib/server/data';
import { db } from '@/firebase/config';
import {
  doc,
  getDoc,
  setDoc,
  addDoc,
  collection,
  serverTimestamp,
} from 'firebase/firestore';
import { getStorage, ref, uploadBytes, getDownloadURL } from 'firebase/storage';

// --- ÉN GLOBAL SPACING-REGEL FOR HELE SUPER ADMIN ---
export const GLOBAL_SPACING = {
  toolbar: 'px-2 py-1.5 2xl:px-3 2xl:py-2 gap-2 2xl:gap-3',
  page: 'p-3 lg:p-4 2xl:p-5',
  stack: 'space-y-3 2xl:space-y-4',
  grid: 'gap-3 2xl:gap-4',
  card: 'p-3 2xl:p-4',
  cell: 'px-3 py-2.5 2xl:px-4 2xl:py-3',
} as const;

// --- ENSARTEDE DESIGN-KLASSER (Hvid / Sort / Orange - 1-til-1 med Drill Catalog) ---
export const UI_CLASSES = {
  label: 'text-[9px] font-bold text-neutral-500 uppercase mb-1 block tracking-tight',
  input:
    'w-full bg-neutral-50 border border-neutral-200 rounded-md px-2.5 py-1.5 text-xs font-medium text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500 transition-colors',
  select:
    'w-full bg-neutral-50 border border-neutral-200 rounded-md px-2.5 py-1.5 text-xs font-bold text-neutral-900 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500 transition-colors',
} as const;

// --- TYPER ---
export type ActiveTab = 'dtl_staff' | 'clubs' | 'users' | 'finance' | 'ai' | 'api';
export type StatusFilter = 'all' | 'active' | 'inactive';

export type DeleteConfirmState = {
  type: 'club' | 'team' | 'user';
  id: string;
  name: string;
  mode?: 'soft' | 'permanent';
  clubTeamsCount?: number;
  clubUsersCount?: number;
} | null;

export interface GlobalSearchResult {
  id: string;
  entityType: 'club' | 'team' | 'dtl_staff' | 'club_user' | 'standalone_user';
  title: string;
  subtitle: string;
  meta: string;
  isActive: boolean;
  clubId?: string | null;
  photoUrl?: string;
  raw?: any;
}

export interface FeedbackMessage {
  type: 'success' | 'error';
  text: string;
}

// --- ABONNEMENTER & ROLLER ---
export const subscriptionLevels: SubscriptionLevel[] = [
  'Starter',
  'Advance',
  'Expert',
  'Essential',
  'Growth',
  'Complete',
  'Performance',
  'Elite',
  'Enterprise',
  'Federation',
];

export const individualSubscriptionLevels: SubscriptionLevel[] = [
  'Starter',
  'Advance',
  'Expert',
];

export const dtlStaffRoles: UserRole[] = [
  UserRole.DTLOwner,
  UserRole.DTLCEO,
  UserRole.DTLCFO,
  UserRole.DTLAdmin,
  UserRole.Developer,
  UserRole.DTLSales,
  UserRole.DTLSupport,
  UserRole.DTLContent,
  UserRole.Tester,
  UserRole.CustomRole,
];

export const clubUserRoles: UserRole[] = Object.values(UserRole).filter(
  (role) => role !== UserRole.Unauthenticated && !dtlStaffRoles.includes(role)
);

export const roleLabelsDa: Record<UserRole, string> = {
  [UserRole.Unauthenticated]: 'Ikke logget ind',
  [UserRole.DTLOwner]: 'Ejer / Founder (Fuld Adgang)',
  [UserRole.DTLCEO]: 'Direktør (CEO)',
  [UserRole.DTLCFO]: 'Økonomichef (CFO)',
  [UserRole.DTLAdmin]: 'Systemadministrator (DTL)',
  [UserRole.Developer]: 'Systemudvikler (Developer)',
  [UserRole.DTLSales]: 'Sales & Account Manager',
  [UserRole.DTLSupport]: 'Customer Support & Onboarding',
  [UserRole.DTLContent]: 'Fodboldredaktør (Global Content)',
  [UserRole.Tester]: 'QA & Tester',
  [UserRole.CustomRole]: 'Specialtilpasset DTL Ansat',
  [UserRole.ClubOwner]: 'Klubejer',
  [UserRole.ClubAdmin]: 'Klub Administrator',
  [UserRole.Management]: 'Ledelse / Bestyrelse',
  [UserRole.AcademyDirector]: 'Akademichef',
  [UserRole.HeadOfCoach]: 'Head of Coaching',
  [UserRole.YouthDevelopmentCoach]: 'Ungdomsudviklingstræner',
  [UserRole.Coach]: 'Cheftræner',
  [UserRole.AssistantCoach]: 'Assistenttræner',
  [UserRole.KeeperCoach]: 'Målmandstræner',
  [UserRole.TransitionsCoach]: 'Transitionstræner',
  [UserRole.IndividualCoach]: 'Individuel Træner',
  [UserRole.DefenseCoach]: 'Forsvarstræner',
  [UserRole.AttackCoach]: 'Angrebstræner',
  [UserRole.DeadBallCoach]: 'Dødboldstræner',
  [UserRole.FitnessCoach]: 'Fysisk Træner',
  [UserRole.Physio]: 'Fysioterapeut / Lægestab',
  [UserRole.Analyst]: 'Videoanalytiker',
  [UserRole.TeamLead]: 'Holdleder',
  [UserRole.Player]: 'Spiller',
  [UserRole.Parent]: 'Forælder',
  [UserRole.Scout]: 'Scout',
  [UserRole.ExternalPlayer]: 'Ekstern Spiller (Prøve)',
};

export const roleLabelsEn: Record<UserRole, string> = {
  [UserRole.Unauthenticated]: 'Unauthenticated',
  [UserRole.DTLOwner]: 'Owner / Founder (Full Access)',
  [UserRole.DTLCEO]: 'Chief Executive Officer (CEO)',
  [UserRole.DTLCFO]: 'Chief Financial Officer (CFO)',
  [UserRole.DTLAdmin]: 'System Administrator (DTL)',
  [UserRole.Developer]: 'System Developer',
  [UserRole.DTLSales]: 'Sales & Account Manager',
  [UserRole.DTLSupport]: 'Customer Support & Onboarding',
  [UserRole.DTLContent]: 'Football Editor (Global Content)',
  [UserRole.Tester]: 'QA & Tester',
  [UserRole.CustomRole]: 'Custom DTL Staff',
  [UserRole.ClubOwner]: 'Club Owner',
  [UserRole.ClubAdmin]: 'Club Administrator',
  [UserRole.Management]: 'Management / Board',
  [UserRole.AcademyDirector]: 'Academy Director',
  [UserRole.HeadOfCoach]: 'Head of Coaching',
  [UserRole.YouthDevelopmentCoach]: 'Youth Development Coach',
  [UserRole.Coach]: 'Head Coach',
  [UserRole.AssistantCoach]: 'Assistant Coach',
  [UserRole.KeeperCoach]: 'Goalkeeper Coach',
  [UserRole.TransitionsCoach]: 'Transitions Coach',
  [UserRole.IndividualCoach]: 'Individual Coach',
  [UserRole.DefenseCoach]: 'Defensive Coach',
  [UserRole.AttackCoach]: 'Attacking Coach',
  [UserRole.DeadBallCoach]: 'Set-Piece Coach',
  [UserRole.FitnessCoach]: 'Fitness Coach',
  [UserRole.Physio]: 'Physiotherapist / Medical',
  [UserRole.Analyst]: 'Video Analyst',
  [UserRole.TeamLead]: 'Team Manager',
  [UserRole.Player]: 'Player',
  [UserRole.Parent]: 'Parent',
  [UserRole.Scout]: 'Scout',
  [UserRole.ExternalPlayer]: 'External Trialist',
};

// --- DTL STAFF PRESET ENGINE (Kun hvid, sort og orange) ---
export const dtlRolePresets: Record<
  string,
  {
    descriptionDa: string;
    descriptionEn: string;
    badgeColor: string;
    permissions: DTLStaffPermissions;
  }
> = {
  [UserRole.DTLOwner]: {
    descriptionDa:
      'Uindskrænket adgang til hele platformen, kildekode-konfiguration, økonomi, AI-kerne, data-oprydning og medarbejderstyring.',
    descriptionEn:
      'Unrestricted access to the entire platform, core configuration, finance, AI engine, data cleanup, and staff management.',
    badgeColor: 'bg-neutral-900 text-orange-500 border border-orange-500/30',
    permissions: FULL_OWNER_PERMISSIONS,
  },
  [UserRole.DTLCEO]: {
    descriptionDa:
      'Direktionsadgang. Fuld indsigt i økonomi, klubber, brugere og ansatte. Ingen direkte ændring i tekniske API-nøgler eller permanent datasletning som standard.',
    descriptionEn:
      'Executive access. Full visibility into finance, clubs, users, and staff. No direct changes to technical API keys or permanent data deletion by default.',
    badgeColor: 'bg-neutral-900 text-white',
    permissions: {
      canManageClubs: true,
      canManageUsers: true,
      canViewFinances: true,
      canManageGlobalLibrary: true,
      canManageAICenter: false,
      canManageAPIGateway: false,
      canImpersonateUsers: true,
      canManageDTLStaff: true,
      canDeleteDataPermanently: false,
    },
  },
  [UserRole.DTLCFO]: {
    descriptionDa:
      'Økonomi & Finans. Fuld adgang til Revenue Dashboard, fakturering, klub-abonnementer og nøgletal.',
    descriptionEn:
      'Finance & Billing. Full access to revenue dashboards, invoicing, club subscriptions, and KPIs.',
    badgeColor: 'bg-orange-500 text-white',
    permissions: {
      canManageClubs: false,
      canManageUsers: false,
      canViewFinances: true,
      canManageGlobalLibrary: false,
      canManageAICenter: false,
      canManageAPIGateway: false,
      canImpersonateUsers: false,
      canManageDTLStaff: false,
      canDeleteDataPermanently: false,
    },
  },
  [UserRole.DTLAdmin]: {
    descriptionDa:
      'Daglig driftschef i DTL. Kan styre klubber, brugere, globalt indhold og oprette nye medarbejdere. Permanent sletning gives særskilt.',
    descriptionEn:
      'Daily DTL operations manager. Can manage clubs, users, global content, and create internal staff. Permanent deletion is granted separately.',
    badgeColor: 'bg-neutral-900 text-white',
    permissions: {
      canManageClubs: true,
      canManageUsers: true,
      canViewFinances: true,
      canManageGlobalLibrary: true,
      canManageAICenter: true,
      canManageAPIGateway: true,
      canImpersonateUsers: true,
      canManageDTLStaff: true,
      canDeleteDataPermanently: false,
    },
  },
  [UserRole.Developer]: {
    descriptionDa:
      'Teknisk arkitekt & udvikler. Fuld adgang til AI Command Center, API Gateway, klub-konfiguration og fejlsøgning.',
    descriptionEn:
      'Technical architect & developer. Full access to AI Command Center, API Gateway, club configuration, and debugging.',
    badgeColor: 'bg-neutral-900 text-white',
    permissions: {
      canManageClubs: true,
      canManageUsers: true,
      canViewFinances: false,
      canManageGlobalLibrary: true,
      canManageAICenter: true,
      canManageAPIGateway: true,
      canImpersonateUsers: true,
      canManageDTLStaff: false,
      canDeleteDataPermanently: false,
    },
  },
  [UserRole.DTLSales]: {
    descriptionDa:
      'Salg & Onboarding. Kan oprette nye klubber, opgradere abonnementer og se finansielle pakker.',
    descriptionEn:
      'Sales & Onboarding. Can create new clubs, upgrade subscriptions, and view commercial plans.',
    badgeColor: 'bg-orange-500 text-white',
    permissions: {
      canManageClubs: true,
      canManageUsers: false,
      canViewFinances: true,
      canManageGlobalLibrary: false,
      canManageAICenter: false,
      canManageAPIGateway: false,
      canImpersonateUsers: false,
      canManageDTLStaff: false,
      canDeleteDataPermanently: false,
    },
  },
  [UserRole.DTLSupport]: {
    descriptionDa:
      'Kundeservice. Kan hjælpe klubber med at oprette hold/brugere og bruge Zero-Trust "Log ind som" til support.',
    descriptionEn:
      'Customer support. Can assist clubs with teams/users and use Zero-Trust impersonation for troubleshooting.',
    badgeColor: 'bg-white text-neutral-900 border border-neutral-900',
    permissions: {
      canManageClubs: false,
      canManageUsers: true,
      canViewFinances: false,
      canManageGlobalLibrary: false,
      canManageAICenter: false,
      canManageAPIGateway: false,
      canImpersonateUsers: true,
      canManageDTLStaff: false,
      canDeleteDataPermanently: false,
    },
  },
  [UserRole.DTLContent]: {
    descriptionDa:
      'Fodboldfaglig specialist. Har kun adgang til at oprette og vedligeholde officielle øvelser og skabeloner i DTL Global.',
    descriptionEn:
      'Football content specialist. Access restricted to creating and maintaining official drills and templates in DTL Global.',
    badgeColor: 'bg-white text-neutral-900 border border-neutral-900',
    permissions: {
      canManageClubs: false,
      canManageUsers: false,
      canViewFinances: false,
      canManageGlobalLibrary: true,
      canManageAICenter: false,
      canManageAPIGateway: false,
      canImpersonateUsers: false,
      canManageDTLStaff: false,
      canDeleteDataPermanently: false,
    },
  },
  [UserRole.Tester]: {
    descriptionDa:
      'Kvalitetssikring (QA). Kan teste brugerflows og simulere roller uden adgang til økonomi eller medarbejderdata.',
    descriptionEn:
      'Quality Assurance (QA). Can test user flows and simulate roles without access to financial or HR data.',
    badgeColor: 'bg-white text-neutral-900 border border-neutral-300',
    permissions: {
      canManageClubs: false,
      canManageUsers: true,
      canViewFinances: false,
      canManageGlobalLibrary: true,
      canManageAICenter: false,
      canManageAPIGateway: false,
      canImpersonateUsers: true,
      canManageDTLStaff: false,
      canDeleteDataPermanently: false,
    },
  },
  [UserRole.CustomRole]: {
    descriptionDa:
      'Skræddersyet medarbejderprofil. Vælg præcis de rettigheder i boksen herunder, som personen skal have.',
    descriptionEn:
      'Custom staff profile. Select the exact permissions this employee should hold.',
    badgeColor: 'bg-white text-neutral-900 border border-neutral-300',
    permissions: {
      canManageClubs: false,
      canManageUsers: false,
      canViewFinances: false,
      canManageGlobalLibrary: false,
      canManageAICenter: false,
      canManageAPIGateway: false,
      canImpersonateUsers: false,
      canManageDTLStaff: false,
      canDeleteDataPermanently: false,
    },
  },
};

export const permissionLabels: {
  key: keyof DTLStaffPermissions;
  labelDa: string;
  subDa: string;
  labelEn: string;
  subEn: string;
}[] = [
  {
    key: 'canManageClubs',
    labelDa: 'Klub & Licensstyring',
    subDa: 'Oprette, redigere og deaktivere klubmiljøer',
    labelEn: 'Club & License Management',
    subEn: 'Create, edit, and deactivate club environments',
  },
  {
    key: 'canManageUsers',
    labelDa: 'Bruger & Hold Support',
    subDa: 'Oprette og administrere brugere og hold',
    labelEn: 'User & Team Support',
    subEn: 'Create and manage club users and teams',
  },
  {
    key: 'canViewFinances',
    labelDa: 'Økonomi & Fakturering (CFO/Sales)',
    subDa: 'Indsigt i MRR, betalinger, priser og rabatkoder',
    labelEn: 'Finance & Billing (CFO/Sales)',
    subEn: 'Access MRR, payments, plans, and discount codes',
  },
  {
    key: 'canManageGlobalLibrary',
    labelDa: 'Global Content & Master Drills',
    subDa: 'Udgive officielle DTL-øvelser og klubskabeloner',
    labelEn: 'Global Content & Master Drills',
    subEn: 'Publish official DTL drills and club templates',
  },
  {
    key: 'canManageAICenter',
    labelDa: 'AI Command Center',
    subDa: 'Styre AI-modeller, prompts og risikotolerance',
    labelEn: 'AI Command Center',
    subEn: 'Configure AI models, prompts, and risk tolerance',
  },
  {
    key: 'canManageAPIGateway',
    labelDa: 'API & Ecosystem Gateway',
    subDa: 'Konfigurere Veo, Wyscout og Catapult nøgler',
    labelEn: 'API & Ecosystem Gateway',
    subEn: 'Configure Veo, Wyscout, and Catapult integrations',
  },
  {
    key: 'canImpersonateUsers',
    labelDa: 'Zero-Trust Support (Impersonation)',
    subDa: 'Kan "logge ind som" en bruger med GDPR-sløring',
    labelEn: 'Zero-Trust Support (Impersonation)',
    subEn: 'Sign in as a user with GDPR privacy shielding',
  },
  {
    key: 'canManageDTLStaff',
    labelDa: 'HR & DTL Medarbejderstyring',
    subDa: 'Kan oprette og ændre rettigheder for DTL-ansatte',
    labelEn: 'HR & DTL Staff Management',
    subEn: 'Create and modify permissions for DTL staff',
  },
  {
    key: 'canDeleteDataPermanently',
    labelDa: 'Permanent Sletning (Data & Klubber)',
    subDa: 'Kan slette inaktive klubber, hold og brugere permanent',
    labelEn: 'Permanent Deletion (Data & Clubs)',
    subEn: 'Can permanently delete inactive clubs, teams, and users',
  },
];

// --- MODUL-KATALOG & STANDARDPAKKER (ØKONOMI & TILKØB) ---
export interface DTLModuleMeta {
  key: DTLModuleKey;
  labelDa: string;
  labelEn: string;
  descDa: string;
  descEn: string;
}

export const DTL_MODULES_CATALOG: DTLModuleMeta[] = [
  {
    key: 'the_turf',
    labelDa: 'The Turf (Session Planner & Øvelser)',
    labelEn: 'The Turf (Session Planner & Drills)',
    descDa: 'Træningsplanlægning, periodisering og øvelsesbibliotek',
    descEn: 'Session planning, periodization, and drill library',
  },
  {
    key: 'dtl_studio',
    labelDa: 'DTL Studio (Taktik & 3D)',
    labelEn: 'DTL Studio (Tactics & 3D)',
    descDa: 'Tegneværktøj, animationer og 3D-visualisering',
    descEn: 'Tactical drawing board, animations, and 3D visualization',
  },
  {
    key: 'infinite_canvas',
    labelDa: 'The Infinite Canvas',
    labelEn: 'The Infinite Canvas',
    descDa: 'Frit taktisk overblik og dynamisk dashboard',
    descEn: 'Free-form tactical board and dynamic dashboard',
  },
  {
    key: 'player_data',
    labelDa: 'Spillerdata & Readiness',
    labelEn: 'Player Data & Readiness',
    descDa: 'Belastning, wellness, fremmøde og skadesoverblik',
    descEn: 'Load tracking, wellness, attendance, and injury overview',
  },
  {
    key: 'idp',
    labelDa: 'IDP (Individuelle Udviklingsplaner)',
    labelEn: 'IDP (Individual Development Plans)',
    descDa: 'Mål, spillersamtaler og individuel udviklingshistorik',
    descEn: 'Goals, player reviews, and individual development history',
  },
  {
    key: 'video',
    labelDa: 'Videoanalyse',
    labelEn: 'Video Analysis',
    descDa: 'Kamptagging, klip og feedback til spillere',
    descEn: 'Match tagging, video clips, and player feedback',
  },
  {
    key: 'scouting',
    labelDa: 'Scouting & Rekruttering',
    labelEn: 'Scouting & Recruitment',
    descDa: 'Spillerrapporter, shortlist og talentovervågning',
    descEn: 'Scouting reports, shortlists, and talent tracking',
  },
  {
    key: 'gps_ecosystem',
    labelDa: 'GPS & Økosystem-integrationer',
    labelEn: 'GPS & Ecosystem Integrations',
    descDa: 'Catapult, Next11, Veo, Wyscout og XML/CSV-import',
    descEn: 'Catapult, Next11, Veo, Wyscout, and XML/CSV import',
  },
  {
    key: 'ai_assistant',
    labelDa: 'AI Assistent & Auto-tagging',
    labelEn: 'AI Assistant & Auto-Tagging',
    descDa: 'AI-forslag til pas, risikoprognoser og taktisk støtte',
    descEn: 'AI session suggestions, risk forecasting, and tactical aid',
  },
];

export const SUBSCRIPTION_DEFAULT_MODULES: Record<SubscriptionLevel, DTLModuleKey[]> = {
  Starter: ['the_turf'],
  Advance: ['the_turf', 'dtl_studio', 'player_data'],
  Expert: ['the_turf', 'dtl_studio', 'infinite_canvas', 'player_data', 'idp', 'ai_assistant'],
  Essential: ['the_turf'],
  Growth: ['the_turf', 'dtl_studio', 'player_data'],
  Complete: ['the_turf', 'dtl_studio', 'infinite_canvas', 'player_data', 'idp'],
  Performance: ['the_turf', 'dtl_studio', 'infinite_canvas', 'player_data', 'idp', 'video', 'scouting'],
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

export const PAYMENT_TERMS_OPTIONS = [
  { days: 0, labelDa: 'Straks (Netto 0)', labelEn: 'Due on receipt (Net 0)' },
  { days: 8, labelDa: 'Netto 8 dage', labelEn: 'Net 8 days' },
  { days: 14, labelDa: 'Netto 14 dage', labelEn: 'Net 14 days' },
  { days: 30, labelDa: 'Netto 30 dage', labelEn: 'Net 30 days' },
  { days: 60, labelDa: 'Netto 60 dage', labelEn: 'Net 60 days' },
] as const;

export const isModuleIncludedInPlan = (
  level: SubscriptionLevel,
  moduleKey: DTLModuleKey
): boolean => {
  const list = SUBSCRIPTION_DEFAULT_MODULES[level] || [];
  return list.includes(moduleKey);
};

export const createDefaultBillingInfo = (fallbackCreatedAt?: any): DTLBillingInfo => {
  const startDate = toDateInputValue(fallbackCreatedAt) || toDateInputValue(Date.now());
  return {
    arrangement: 'paid',
    paymentStatus: 'pending',
    currency: 'DKK',
    billingInterval: 'monthly',
    basePrice: 0,
    discountType: 'none',
    discountValue: 0,
    discountReason: '',
    freeReason: '',
    freeUntilDate: '',
    customerSince: startDate,
    nextBillingDate: '',
    lastPaymentDate: '',
    billingNotes: '',
    payments: [],
    companyName: '',
    cvrOrVat: '',
    eanNumber: '',
    invoiceEmail: '',
    invoiceAddress: '',
    poReference: '',
    paymentTermsDays: 14,
    stripeCustomerId: '',
    stripeSubscriptionId: '',
  };
};

// --- CENTRAL PRISLISTE (settings/pricing) ---
export const PRICING_SETTINGS_DOC_PATH = ['settings', 'pricing'] as const;

export const createDefaultPricingCatalog = (): DTLPricingCatalog => {
  const plans: DTLPricingCatalog['plans'] = {};
  subscriptionLevels.forEach((level) => {
    plans[level] = {
      monthly: 0,
      yearly: 0,
      stripeMonthlyPriceId: '',
      stripeYearlyPriceId: '',
    };
  });

  const moduleAddonsMonthly: DTLPricingCatalog['moduleAddonsMonthly'] = {};
  const moduleAddonStripePriceIds: DTLPricingCatalog['moduleAddonStripePriceIds'] = {};
  DTL_MODULES_CATALOG.forEach((mod) => {
    moduleAddonsMonthly[mod.key] = 0;
    moduleAddonStripePriceIds[mod.key] = '';
  });

  return {
    currency: 'DKK',
    plans,
    moduleAddonsMonthly,
    moduleAddonStripePriceIds,
  };
};

export const fetchPricingCatalog = async (): Promise<DTLPricingCatalog> => {
  const defaults = createDefaultPricingCatalog();
  try {
    const snap = await getDoc(
      doc(db, PRICING_SETTINGS_DOC_PATH[0], PRICING_SETTINGS_DOC_PATH[1])
    );
    if (!snap.exists()) return defaults;
    const data = snap.data() as Partial<DTLPricingCatalog>;

    const mergedPlans: DTLPricingCatalog['plans'] = { ...defaults.plans };
    subscriptionLevels.forEach((level) => {
      const existing = data.plans?.[level];
      if (existing) {
        mergedPlans[level] = {
          monthly: Math.max(0, Number(existing.monthly) || 0),
          yearly: Math.max(0, Number(existing.yearly) || 0),
          stripeMonthlyPriceId:
            typeof existing.stripeMonthlyPriceId === 'string'
              ? existing.stripeMonthlyPriceId.trim()
              : '',
          stripeYearlyPriceId:
            typeof existing.stripeYearlyPriceId === 'string'
              ? existing.stripeYearlyPriceId.trim()
              : '',
        };
      }
    });

    const mergedAddons: DTLPricingCatalog['moduleAddonsMonthly'] = {
      ...defaults.moduleAddonsMonthly,
    };
    const mergedAddonStripeIds: DTLPricingCatalog['moduleAddonStripePriceIds'] = {
      ...defaults.moduleAddonStripePriceIds,
    };
    DTL_MODULES_CATALOG.forEach((mod) => {
      if (
        data.moduleAddonsMonthly &&
        data.moduleAddonsMonthly[mod.key] !== undefined
      ) {
        mergedAddons[mod.key] = Math.max(
          0,
          Number(data.moduleAddonsMonthly[mod.key]) || 0
        );
      }
      if (
        data.moduleAddonStripePriceIds &&
        typeof data.moduleAddonStripePriceIds[mod.key] === 'string'
      ) {
        mergedAddonStripeIds[mod.key] = (
          data.moduleAddonStripePriceIds[mod.key] || ''
        ).trim();
      }
    });

    return {
      currency: data.currency || 'DKK',
      plans: mergedPlans,
      moduleAddonsMonthly: mergedAddons,
      moduleAddonStripePriceIds: mergedAddonStripeIds,
      updatedAt: data.updatedAt,
      updatedByName: data.updatedByName,
    };
  } catch (error) {
    console.warn('Kunne ikke hente prisliste fra Firestore:', error);
    return defaults;
  }
};

export const savePricingCatalog = async (
  catalog: DTLPricingCatalog,
  performedBy?: DTLUser | null
): Promise<void> => {
  const cleanPlans: DTLPricingCatalog['plans'] = {};
  subscriptionLevels.forEach((level) => {
    const entry = catalog.plans?.[level];
    cleanPlans[level] = {
      monthly: Math.max(0, Number(entry?.monthly) || 0),
      yearly: Math.max(0, Number(entry?.yearly) || 0),
      stripeMonthlyPriceId: (entry?.stripeMonthlyPriceId || '').trim(),
      stripeYearlyPriceId: (entry?.stripeYearlyPriceId || '').trim(),
    };
  });

  const cleanAddons: DTLPricingCatalog['moduleAddonsMonthly'] = {};
  const cleanAddonStripeIds: DTLPricingCatalog['moduleAddonStripePriceIds'] = {};
  DTL_MODULES_CATALOG.forEach((mod) => {
    cleanAddons[mod.key] = Math.max(
      0,
      Number(catalog.moduleAddonsMonthly?.[mod.key]) || 0
    );
    cleanAddonStripeIds[mod.key] = (
      catalog.moduleAddonStripePriceIds?.[mod.key] || ''
    ).trim();
  });

  await setDoc(
    doc(db, PRICING_SETTINGS_DOC_PATH[0], PRICING_SETTINGS_DOC_PATH[1]),
    {
      currency: catalog.currency || 'DKK',
      plans: cleanPlans,
      moduleAddonsMonthly: cleanAddons,
      moduleAddonStripePriceIds: cleanAddonStripeIds,
      updatedAt: serverTimestamp(),
      updatedByName: performedBy?.name || performedBy?.email || 'Super Admin',
    },
    { merge: true }
  );
};

// --- ØKONOMI-AUDITLOG (billingAuditLogs) ---
export const logBillingAudit = async (entry: {
  entityType: 'club' | 'user' | 'pricing_catalog';
  entityId: string;
  entityName: string;
  action: DTLBillingAuditAction;
  summary: string;
  details?: string;
  performedBy?: DTLUser | null;
}): Promise<void> => {
  try {
    await addDoc(collection(db, 'billingAuditLogs'), {
      entityType: entry.entityType,
      entityId: entry.entityId,
      entityName: entry.entityName,
      action: entry.action,
      summary: entry.summary,
      details: entry.details || '',
      performedByUserId: entry.performedBy?.id || null,
      performedByName:
        entry.performedBy?.name || entry.performedBy?.email || 'System',
      performedByRole: entry.performedBy?.role || null,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('Kunne ikke gemme billingAuditLogs-post:', error);
  }
};

export const getBillingAuditActionBadge = (
  action: DTLBillingAuditAction,
  lang: string
): { label: string; style: string } => {
  switch (action) {
    case 'payment_recorded':
      return {
        label: tx(lang, 'Betaling registreret', 'Payment recorded'),
        style: 'bg-neutral-900 text-white',
      };
    case 'quick_mark_paid':
      return {
        label: tx(lang, 'Markeret betalt', 'Marked paid'),
        style: 'bg-neutral-900 text-white',
      };
    case 'payment_removed':
      return {
        label: tx(lang, 'Postering fjernet', 'Payment removed'),
        style: 'bg-orange-500 text-white',
      };
    case 'modules_updated':
      return {
        label: tx(lang, 'Moduler ændret', 'Modules updated'),
        style: 'bg-neutral-100 text-neutral-800 border border-neutral-300',
      };
    case 'pricing_updated':
      return {
        label: tx(lang, 'Prisliste opdateret', 'Pricing updated'),
        style: 'bg-white text-orange-600 border border-orange-500',
      };
    case 'billing_updated':
    default:
      return {
        label: tx(lang, 'Aftale opdateret', 'Billing updated'),
        style: 'bg-white text-neutral-900 border border-neutral-900',
      };
  }
};

export const parseAnyDateMs = (value: any): number | null => {
  if (!value) return null;
  if (typeof value === 'number') return value;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? null : parsed;
  }
  if (typeof value?.toDate === 'function') {
    return value.toDate().getTime();
  }
  if (typeof value?.seconds === 'number') {
    return value.seconds * 1000;
  }
  return null;
};

export const toDateInputValue = (value: any): string => {
  const ms = parseAnyDateMs(value);
  if (!ms) return '';
  const d = new Date(ms);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};

export const getDaysUntilDate = (dateStr?: string): number | null => {
  if (!dateStr) return null;
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null;
  const target = new Date(parts[0], parts[1] - 1, parts[2]);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
};

export const advanceBillingDate = (
  currentDateStr: string | undefined,
  interval: BillingInterval
): string => {
  const base =
    currentDateStr && !Number.isNaN(Date.parse(currentDateStr))
      ? new Date(`${currentDateStr}T00:00:00`)
      : new Date();
  const next = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  if (interval === 'yearly') {
    next.setFullYear(next.getFullYear() + 1);
  } else {
    next.setMonth(next.getMonth() + 1);
  }
  return toDateInputValue(next.getTime());
};

export const calculateCustomerTenure = (
  customerSince?: string,
  fallbackCreatedAt?: any,
  lang: string = 'da'
): { label: string; sinceDateLabel: string } => {
  const ms = parseAnyDateMs(customerSince) ?? parseAnyDateMs(fallbackCreatedAt);
  if (!ms) {
    return {
      label: tx(lang, 'Ikke angivet', 'Not set'),
      sinceDateLabel: '—',
    };
  }

  const start = new Date(ms);
  const now = new Date();
  const locale = lang === 'en' ? 'en-GB' : 'da-DK';
  const sinceDateLabel = start.toLocaleDateString(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  if (start > now) {
    return {
      label: tx(lang, 'Starter fremtidigt', 'Upcoming start'),
      sinceDateLabel,
    };
  }

  let years = now.getFullYear() - start.getFullYear();
  let months = now.getMonth() - start.getMonth();
  let days = now.getDate() - start.getDate();

  if (days < 0) {
    months -= 1;
    const prevMonthLastDay = new Date(now.getFullYear(), now.getMonth(), 0).getDate();
    days += prevMonthLastDay;
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }

  if (years > 0 && months > 0) {
    return {
      label: tx(
        lang,
        `${years} år og ${months} ${months === 1 ? 'md.' : 'mdr.'}`,
        `${years} ${years === 1 ? 'yr' : 'yrs'} ${months} ${months === 1 ? 'mo' : 'mos'}`
      ),
      sinceDateLabel,
    };
  }
  if (years > 0) {
    return {
      label: tx(lang, `${years} år`, `${years} ${years === 1 ? 'year' : 'years'}`),
      sinceDateLabel,
    };
  }
  if (months > 0) {
    return {
      label: tx(
        lang,
        `${months} ${months === 1 ? 'måned' : 'måneder'}`,
        `${months} ${months === 1 ? 'month' : 'months'}`
      ),
      sinceDateLabel,
    };
  }
  const safeDays = Math.max(1, days);
  return {
    label: tx(
      lang,
      `${safeDays} ${safeDays === 1 ? 'dag' : 'dage'}`,
      `${safeDays} ${safeDays === 1 ? 'day' : 'days'}`
    ),
    sinceDateLabel,
  };
};

export const calculateBillingSummary = (
  billing: DTLBillingInfo | undefined,
  moduleAccess: DTLModuleAccessMap | undefined,
  subscriptionLevel: SubscriptionLevel
) => {
  const b = billing || createDefaultBillingInfo();
  const basePrice = Math.max(0, Number(b.basePrice) || 0);

  let monthlyAddonsTotal = 0;
  if (moduleAccess) {
    (Object.keys(moduleAccess) as DTLModuleKey[]).forEach((key) => {
      const cfg = moduleAccess[key];
      if (cfg?.enabled && !isModuleIncludedInPlan(subscriptionLevel, key)) {
        monthlyAddonsTotal += Math.max(0, Number(cfg.addonPrice) || 0);
      }
    });
  }

  const addonsForInterval =
    b.billingInterval === 'yearly' ? monthlyAddonsTotal * 12 : monthlyAddonsTotal;

  if (b.arrangement === 'free_dtl_test') {
    return {
      isFree: true,
      basePrice,
      discountAmount: basePrice + addonsForInterval,
      addonsForInterval,
      netPeriodPrice: 0,
      monthlyEquivalent: 0,
      annualEquivalent: 0,
    };
  }

  const grossPeriodPrice = basePrice + addonsForInterval;
  let discountAmount = 0;

  if (b.discountType === 'percent') {
    const pct = Math.min(100, Math.max(0, Number(b.discountValue) || 0));
    discountAmount = Math.round((grossPeriodPrice * pct) / 100);
  } else if (b.discountType === 'fixed') {
    discountAmount = Math.min(grossPeriodPrice, Math.max(0, Number(b.discountValue) || 0));
  }

  const netPeriodPrice = Math.max(0, grossPeriodPrice - discountAmount);
  const monthlyEquivalent =
    b.billingInterval === 'yearly' ? Math.round(netPeriodPrice / 12) : netPeriodPrice;
  const annualEquivalent =
    b.billingInterval === 'yearly' ? netPeriodPrice : netPeriodPrice * 12;

  return {
    isFree: false,
    basePrice,
    discountAmount,
    addonsForInterval,
    netPeriodPrice,
    monthlyEquivalent,
    annualEquivalent,
  };
};

export const formatCurrency = (
  amount: number,
  currency: BillingCurrency = 'DKK',
  lang: string = 'da'
): string => {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  const locale = lang === 'en' ? 'en-GB' : 'da-DK';
  return `${safe.toLocaleString(locale)} ${currency}`;
};

export const getPaymentStatusBadge = (
  status: PaymentStatus,
  lang: string
): { label: string; style: string } => {
  switch (status) {
    case 'paid':
      return {
        label: tx(lang, 'Betalt', 'Paid'),
        style: 'bg-neutral-900 text-white',
      };
    case 'overdue':
      return {
        label: tx(lang, 'Forfalden', 'Overdue'),
        style: 'bg-orange-500 text-white',
      };
    case 'free':
      return {
        label: tx(lang, 'Gratis (DTL-test)', 'Free (DTL Test)'),
        style: 'bg-white text-neutral-900 border border-neutral-900',
      };
    case 'pending':
    default:
      return {
        label: tx(lang, 'Afventer betaling', 'Pending payment'),
        style: 'bg-neutral-100 text-neutral-800 border border-neutral-300',
      };
  }
};

export const ageGroupsList = [
  'Senior',
  'U23',
  'U21',
  'U19',
  'U17',
  'U16',
  'U15',
  'U14',
  'U13',
  'U12',
  'U11',
  'U10',
  'U9',
  'U8',
  'U7',
  'U6',
  'U5',
];

export const countriesList = [
  { code: 'DK', da: 'Danmark', en: 'Denmark' },
  { code: 'SE', da: 'Sverige', en: 'Sweden' },
  { code: 'NO', da: 'Norge', en: 'Norway' },
  { code: 'FI', da: 'Finland', en: 'Finland' },
  { code: 'IS', da: 'Island', en: 'Iceland' },
  { code: 'GB', da: 'Storbritannien', en: 'United Kingdom' },
  { code: 'DE', da: 'Tyskland', en: 'Germany' },
  { code: 'NL', da: 'Holland', en: 'Netherlands' },
  { code: 'BE', da: 'Belgien', en: 'Belgium' },
  { code: 'FR', da: 'Frankrig', en: 'France' },
  { code: 'ES', da: 'Spanien', en: 'Spain' },
  { code: 'IT', da: 'Italien', en: 'Italy' },
  { code: 'PT', da: 'Portugal', en: 'Portugal' },
  { code: 'CH', da: 'Schweiz', en: 'Switzerland' },
  { code: 'AT', da: 'Østrig', en: 'Austria' },
  { code: 'PL', da: 'Polen', en: 'Poland' },
  { code: 'US', da: 'USA', en: 'United States' },
  { code: 'CA', da: 'Canada', en: 'Canada' },
  { code: 'MX', da: 'Mexico', en: 'Mexico' },
  { code: 'AU', da: 'Australien', en: 'Australia' },
  { code: 'NZ', da: 'New Zealand', en: 'New Zealand' },
];

export const federationsList = [
  { id: 'dbu', name: 'DBU (Denmark)' },
  { id: 'svff', name: 'SvFF (Sweden)' },
  { id: 'nff', name: 'NFF (Norway)' },
  { id: 'fa', name: 'The FA (England)' },
  { id: 'dfb', name: 'DFB (Germany)' },
  { id: 'rfef', name: 'RFEF (Spain)' },
  { id: 'figc', name: 'FIGC (Italy)' },
  { id: 'fff', name: 'FFF (France)' },
  { id: 'knvb', name: 'KNVB (Netherlands)' },
  { id: 'ussoccer', name: 'US Soccer (USA)' },
  { id: 'mls', name: 'MLS (USA/Canada)' },
  { id: 'football_australia', name: 'Football Australia' },
  { id: 'uefa', name: 'UEFA (Europe)' },
  { id: 'concacaf', name: 'CONCACAF (North America)' },
];

export const subscriptionDescriptionsDa: Record<string, string> = {
  Starter: 'Træner (Basis): Kalender, simpel kommunikation og standard øvelseskatalog.',
  Advance: 'Træner (Udvidet): Inkluderer simpel readiness og periodisering.',
  Expert: 'Træner (Premium): Fuld adgang inkl. The Infinite Canvas og avanceret AI.',
  Essential: 'Breddeklub (Basis): Kalender, fremmøde, standard øvelser og simpel klub-admin.',
  Growth: "Breddeklub (Udvidet): Tilføjer Readiness (light), kampstatistik og ledelses-KPI'er.",
  Complete: 'Breddeklub (Premium): The Infinite Canvas, IDP (udviklingsmål) og skadesoversigt.',
  Performance: 'Akademi (Basis): Avanceret periodisering, fuld fysisk status og scouting-notifikationer.',
  Elite: 'Akademi (Premium): Dyb AI-taktik, DTL Studio 3D, transitionstræner og fuld rehab-styring.',
  Enterprise: 'Pro-Klub: Universal XML import, Live-analyse, API-gateway til GPS og AI-prognoser.',
  Federation: 'Forbunds-licens: Giver adgang til Multi-tenant overvågning af under-klubber.',
};

export const subscriptionDescriptionsEn: Record<string, string> = {
  Starter: 'Coach (Basic): Calendar, basic communication, and standard drill catalog.',
  Advance: 'Coach (Extended): Includes basic readiness tracking and periodization.',
  Expert: 'Coach (Premium): Full access including The Infinite Canvas and advanced AI.',
  Essential: 'Grassroots Club (Basic): Calendar, attendance, standard drills, and basic club admin.',
  Growth: 'Grassroots Club (Extended): Adds Readiness (light), match stats, and leadership KPIs.',
  Complete: 'Grassroots Club (Premium): The Infinite Canvas, IDP development plans, and injury overview.',
  Performance: 'Academy (Basic): Advanced periodization, full physical status, and scouting alerts.',
  Elite: 'Academy (Premium): Deep AI tactics, DTL Studio 3D, transitions tools, and full rehab workflow.',
  Enterprise: 'Pro Club: Universal XML import, live analysis, GPS API gateway, and AI forecasting.',
  Federation: 'Federation License: Multi-tenant oversight across affiliated clubs.',
};

// --- TOMME FORMULAR-SKABELONER ---
export const EMPTY_STAFF_FORM = {
  name: '',
  email: '',
  title: '',
  role: UserRole.DTLSales as UserRole,
  phone: '',
  birthDate: '',
  address: '',
  postalCode: '',
  city: '',
  country: 'DK',
};

export const EMPTY_USER_FORM = {
  name: '',
  email: '',
  title: '',
  primaryRole: UserRole.Coach,
  secondaryRoles: [] as UserRole[],
  subscriptionLevel: 'Starter' as SubscriptionLevel,
  phone: '',
  birthDate: '',
  address: '',
  postalCode: '',
  city: '',
  country: 'DK',
};

export const EMPTY_CLUB_FORM = {
  name: '',
  country: 'DK',
  subscriptionLevel: 'Essential' as SubscriptionLevel,
  parentFederationId: '',
};

export const EMPTY_TEAM_FORM = {
  name: '',
  ageGroup: '',
  gender: 'Male',
  level: 'Bredde',
  clubId: '',
};

// --- HJÆLPEFUNKTIONER ---
export const tx = (lang: string, da: string, en: string) => (lang === 'en' ? en : da);

export const getRoleLabel = (role: UserRole | string, lang: string) =>
  (lang === 'en' ? roleLabelsEn[role as UserRole] : roleLabelsDa[role as UserRole]) || role;

export const getSubDescription = (level: string, lang: string) =>
  (lang === 'en' ? subscriptionDescriptionsEn[level] : subscriptionDescriptionsDa[level]) || '';

export const getCountryName = (code: string, lang: string) => {
  const found = countriesList.find((c) => c.code === code);
  return found ? (lang === 'en' ? found.en : found.da) : code;
};

export const getStatusBadge = (isActive?: boolean) =>
  isActive !== false
    ? 'bg-neutral-900 text-white'
    : 'bg-white text-neutral-500 border border-neutral-300';

export const getFilterBtnStyle = (isActive: boolean) =>
  `px-2.5 py-1 rounded-md text-[9px] font-bold uppercase tracking-wide border transition-all flex items-center justify-center min-h-[28px] cursor-pointer ${
    isActive
      ? 'bg-white border-orange-500 text-orange-500 shadow-sm'
      : 'bg-white border-neutral-200 text-neutral-500 hover:border-orange-500 hover:text-orange-600'
  }`;

export const getEntityBadge = (
  type: GlobalSearchResult['entityType'],
  lang: string
) => {
  switch (type) {
    case 'club':
      return { label: tx(lang, 'KLUB', 'CLUB'), style: 'bg-orange-500 text-white' };
    case 'team':
      return {
        label: tx(lang, 'HOLD', 'TEAM'),
        style: 'bg-white text-neutral-900 border border-neutral-900',
      };
    case 'dtl_staff':
      return {
        label: tx(lang, 'DTL STAB', 'DTL STAFF'),
        style: 'bg-neutral-900 text-orange-500 border border-orange-500/30',
      };
    case 'club_user':
      return { label: tx(lang, 'KLUB-BRUGER', 'CLUB USER'), style: 'bg-neutral-900 text-white' };
    case 'standalone_user':
      return {
        label: tx(lang, 'INDIVIDUEL', 'INDIVIDUAL'),
        style: 'bg-neutral-100 text-neutral-900 border border-neutral-300',
      };
  }
};

export const uploadUserPhoto = async (file: File): Promise<string> => {
  const storage = getStorage();
  const storageRef = ref(storage, `users/avatars/${Date.now()}_${file.name}`);
  const snapshot = await uploadBytes(storageRef, file);
  return getDownloadURL(snapshot.ref);
};

export const uploadClubLogo = async (file: File): Promise<string> => {
  const storage = getStorage();
  const storageRef = ref(storage, `clubs/logos/${Date.now()}_${file.name}`);
  const snapshot = await uploadBytes(storageRef, file);
  return getDownloadURL(snapshot.ref);
};

export const EMPTY_DTL_PERMISSIONS: DTLStaffPermissions = {
  canManageClubs: false,
  canManageUsers: false,
  canViewFinances: false,
  canManageGlobalLibrary: false,
  canManageAICenter: false,
  canManageAPIGateway: false,
  canImpersonateUsers: false,
  canManageDTLStaff: false,
  canDeleteDataPermanently: false,
};

export const getEffectiveDtlPermissions = (
  currentUser: DTLUser | null | undefined
): DTLStaffPermissions => {
  if (!currentUser) return EMPTY_DTL_PERMISSIONS;

  if (currentUser.role === UserRole.DTLOwner) {
    return FULL_OWNER_PERMISSIONS;
  }

  const presetPerms =
    dtlRolePresets[currentUser.role]?.permissions || EMPTY_DTL_PERMISSIONS;

  if (currentUser.isOwner) {
    return presetPerms;
  }

  const custom = currentUser.customPermissions;
  if (custom && Object.keys(custom).length > 0) {
    return {
      ...EMPTY_DTL_PERMISSIONS,
      ...presetPerms,
      ...custom,
    };
  }

  return presetPerms;
};

export const canAccessSuperAdminTab = (
  tab: ActiveTab,
  perms: DTLStaffPermissions
): boolean => {
  switch (tab) {
    case 'dtl_staff':
      return !!perms.canManageDTLStaff;
    case 'clubs':
      return !!(perms.canManageClubs || perms.canManageUsers || perms.canViewFinances);
    case 'users':
      return !!(perms.canManageUsers || perms.canViewFinances);
    case 'finance':
      return !!perms.canViewFinances;
    case 'ai':
      return !!perms.canManageAICenter;
    case 'api':
      return !!perms.canManageAPIGateway;
    default:
      return false;
  }
};