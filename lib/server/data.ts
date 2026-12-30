// Abonnementniveauer (Inkl. Enterprise + Federation/Forbund)
export type SubscriptionLevel =
  'Starter' | 'Advance' | 'Expert' | 
  'Essential' | 'Growth' | 'Complete' | 
  'Performance' | 'Elite' | 'Enterprise' | 
  'Federation';

// Moduler på platformen (til modul-matrix & tilkøb)
export type DTLModuleKey =
  | 'the_turf'        // The Turf (Session Planner & Øvelsesbibliotek)
  | 'dtl_studio'      // DTL Studio (Taktik & 3D)
  | 'infinite_canvas' // The Infinite Canvas (Dashboard)
  | 'player_data'     // Spillerdata, Readiness & Belastning
  | 'idp'             // Individuelle Udviklingsplaner (IDP)
  | 'video'           // Videoanalyse
  | 'scouting'        // Scouting & Rekruttering
  | 'gps_ecosystem'   // GPS & Økosystem-integrationer
  | 'ai_assistant';   // AI Assistent & Auto-tagging

export interface DTLModuleAddon {
  enabled: boolean;
  isAddon?: boolean;       // True hvis tilkøbt uden for standardpakken
  addonPrice?: number;     // Ekstra månedlig pris ved tilkøb
}

export type DTLModuleAccessMap = Partial<Record<DTLModuleKey, DTLModuleAddon>>;

// Økonomi & Betaling (Ingen prøveperioder: enten betalende eller gratis DTL-test)
export type BillingArrangement = 'paid' | 'free_dtl_test';
export type PaymentStatus = 'paid' | 'pending' | 'overdue' | 'free';
export type BillingInterval = 'monthly' | 'yearly';
export type BillingCurrency = 'DKK' | 'EUR' | 'USD';
export type DiscountType = 'none' | 'percent' | 'fixed';

export interface DTLPaymentRecord {
  id: string;
  date: string;           // YYYY-MM-DD
  amount: number;
  currency: BillingCurrency;
  status: 'paid' | 'pending' | 'overdue';
  description: string;
  invoiceNumber?: string;
  stripeInvoiceId?: string; // Bruges mod dubletter ved Stripe-webhooks
}

export interface DTLBillingInfo {
  arrangement: BillingArrangement;
  paymentStatus: PaymentStatus;
  currency: BillingCurrency;
  billingInterval: BillingInterval;
  basePrice: number;
  discountType: DiscountType;
  discountValue: number;
  discountReason?: string;
  freeReason?: string;       // F.eks. "Tester for DTL"
  freeUntilDate?: string;    // YYYY-MM-DD (valgfri slutdato for gratis testperiode)
  customerSince?: string;    // YYYY-MM-DD (bruges til beregning af kundetid)
  nextBillingDate?: string;  // YYYY-MM-DD
  lastPaymentDate?: string;  // YYYY-MM-DD
  billingNotes?: string;
  payments?: DTLPaymentRecord[];

  // B2B-fakturadata (Klub / Skole / Virksomhed)
  companyName?: string;
  cvrOrVat?: string;
  eanNumber?: string;
  invoiceEmail?: string;
  invoiceAddress?: string;
  poReference?: string;
  paymentTermsDays?: number;

  // Klargjort til senere Stripe-integration (Del 4)
  stripeCustomerId?: string;
  stripeSubscriptionId?: string;
}

// Central Prisliste (gemmes i Firestore under settings/pricing)
export interface DTLPlanPriceEntry {
  monthly: number;
  yearly: number;
  stripeMonthlyPriceId?: string; // Valgfrit Stripe Price ID (price_...)
  stripeYearlyPriceId?: string;  // Valgfrit Stripe Price ID (price_...)
}

export interface DTLPricingCatalog {
  currency: BillingCurrency;
  plans: Partial<Record<SubscriptionLevel, DTLPlanPriceEntry>>;
  moduleAddonsMonthly: Partial<Record<DTLModuleKey, number>>;
  moduleAddonStripePriceIds?: Partial<Record<DTLModuleKey, string>>; // Valgfrie Stripe Price ID'er pr. modul-tilkøb
  updatedAt?: any;
  updatedByName?: string;
}

// Økonomi-auditlog (gemmes i Firestore under billingAuditLogs)
export type DTLBillingAuditAction =
  | 'billing_updated'
  | 'modules_updated'
  | 'payment_recorded'
  | 'payment_removed'
  | 'quick_mark_paid'
  | 'pricing_updated';

export interface DTLBillingAuditEntry {
  id: string;
  entityType: 'club' | 'user' | 'pricing_catalog';
  entityId: string;
  entityName: string;
  action: DTLBillingAuditAction;
  summary: string;
  details?: string;
  performedByUserId?: string | null;
  performedByName: string;
  performedByRole?: string | null;
  createdAt?: any;
}

// Roller - Opdelt skarpt mellem DTL Interne Roller og Klub Roller
export enum UserRole {
  Unauthenticated = 'unauthenticated',

  // ==========================================
  // 1. DTL INTERNE ROLLER (Down The Line Staff)
  // ==========================================
  DTLOwner = 'dtl_owner',       // Ejer (Carsten Hilding Larsen) - God Mode
  DTLCEO = 'dtl_ceo',           // Direktion / CEO
  DTLCFO = 'dtl_cfo',           // Økonomichef / CFO
  DTLAdmin = 'dtl_admin',       // Systemadministrator
  Developer = 'developer',      // Lead / Systemudvikler
  Tester = 'tester',            // QA & Test
  DTLSupport = 'dtl_support',   // Kundeservice & Onboarding
  DTLSales = 'dtl_sales',       // Salg & Account Managers
  DTLContent = 'dtl_content',   // Fodboldfaglig Redaktør (Global Library)
  CustomRole = 'custom_role',   // Specialtilpasset rolle

  // ==========================================
  // 2. KLUB ROLLER (Kunder / Klubber)
  // ==========================================
  ClubOwner = 'club_owner',
  ClubAdmin = 'club_admin',
  Management = 'management', 
  AcademyDirector = 'academy_director', 

  HeadOfCoach = 'head_of_coach',
  YouthDevelopmentCoach = 'youth_development_coach',
  Coach = 'coach', 
  AssistantCoach = 'assistant_coach',
  
  KeeperCoach = 'keeper_coach',
  TransitionsCoach = 'transitions_coach',
  IndividualCoach = 'individual_coach',
  DefenseCoach = 'defense_coach',       
  AttackCoach = 'attack_coach',         
  DeadBallCoach = 'dead_ball_coach',    
  
  FitnessCoach = 'fitness_coach', 
  Physio = 'physio', 
  Analyst = 'analyst', 

  TeamLead = 'team_lead', 
  Player = 'player',
  Parent = 'parent', 
  Scout = 'scout', 
  ExternalPlayer = 'external_player'
}

// Granulære rettigheder for DTL-ansatte i Super Admin
export interface DTLStaffPermissions {
  canManageClubs: boolean;         // Oprette, redigere og deaktivere klubber
  canManageUsers: boolean;         // Håndtere brugere og hold (Support)
  canViewFinances: boolean;        // Se MRR, fakturaer, abonnementer og kuponer
  canManageGlobalLibrary: boolean; // Oprette/redigere officielle DTL Master-øvelser
  canManageAICenter: boolean;      // Justere AI-modeller og risikotolerance
  canManageAPIGateway: boolean;    // Styre 3. parts integrationer (Veo, Catapult, Wyscout)
  canImpersonateUsers: boolean;    // "Log ind som" (Support med Zero-Trust sløring)
  canManageDTLStaff: boolean;      // Oprette og styre andre DTL-ansatte (Kun Ejer/CEO/Admin)
  canDeleteDataPermanently: boolean; // Slette inaktive klubber, hold og brugere permanent
}

export interface DTLClubContact {
  id: string;
  name: string;
  role: string;
  email: string;
  phone?: string;
  isPrimary?: boolean;
}

export interface DTLClub {
  id: string;
  name: string;
  country: string;
  foundedYear?: number;
  logoUrl?: string;
  subscriptionLevel: SubscriptionLevel;
  isActive: boolean;
  deactivatedAt?: any;
  createdAt: any;
  contacts?: DTLClubContact[];
  billing?: DTLBillingInfo;
  moduleAccess?: DTLModuleAccessMap;
  
  integrations?: {
    veoEnabled?: boolean;
    wyscoutEnabled?: boolean;
    catapultEnabled?: boolean;
    wyscoutApiKeyId?: string; 
  };

  aiSettings?: {
    physioRiskTolerance?: 'Low' | 'Medium' | 'High';
    autoTaggingEnabled?: boolean;
    predictiveSessionEnabled?: boolean;
  };

  tenantConfig?: {
    parentFederationId?: string;
    primaryColorHex?: string;
    secondaryColorHex?: string;
    customLogoUrl?: string;
  };
}

export interface DTLUser {
  id: string;
  role: UserRole;
  secondaryRoles?: UserRole[];
  subscriptionLevel: SubscriptionLevel;
  name: string;
  email?: string;
  title?: string; // F.eks. "Founder & Owner" eller "Senior Sales Executive"
  clubId?: string;
  clubName?: string;
  clubFunction?: string;
  teamId?: string;
  teamName?: string;
  teamIds?: string[];
  teamNames?: string[];

  // Fodboldprofil (Spiller & Træner/Stab - deles mellem Super Admin, Klub og Bruger)
  position?: string;
  secondaryPosition?: string;
  preferredFoot?: 'Right' | 'Left' | 'Both';
  shirtNumber?: string;
  heightCm?: number;
  weightKg?: number;
  coachingLicense?: string;
  specialties?: string;
  availabilityStatus?: 'ready' | 'limited' | 'injured' | 'ill';
  matchesPlayed?: number;
  minutesPlayed?: number; 

  isActive?: boolean;
  deactivatedAt?: any;
  createdAt?: any;
  lastLoginAt?: any;
  isDTLStaff?: boolean; 
  isOwner?: boolean; // Beskyttelses-flag: Ejer kan aldrig slettes

  // Økonomi & Moduler (for individuelle brugere uden klub)
  billing?: DTLBillingInfo;
  moduleAccess?: DTLModuleAccessMap;

  // Adressekort & Profiloplysninger
  photoUrl?: string;
  phone?: string;
  birthDate?: string;
  address?: string;
  postalCode?: string;
  city?: string;
  country?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  adminNotes?: string; // Kun synlig og redigerbar for Super Admin
  
  impersonatedByUserId?: string;
  privacyShieldEnabled?: boolean;

  // Udvidet rettighedsobjekt (Både til klub-overrides og DTL-ansatte)
  customPermissions?: Partial<DTLStaffPermissions> & {
    canViewMedical?: boolean;
    canEditCurriculum?: boolean;
    canViewVideo?: boolean;
  };
}

export interface DTLTeam {
  id: string;
  clubId: string;
  name: string;
  ageGroup: string;
  gender: 'Male' | 'Female' | 'Mixed';
  level: string;
  sortOrder?: number;
  isActive: boolean;
  deactivatedAt?: any;
  createdAt: number;
}

// Fuld adgangspakke til Ejer (Carsten Hilding Larsen)
export const FULL_OWNER_PERMISSIONS: DTLStaffPermissions = {
  canManageClubs: true,
  canManageUsers: true,
  canViewFinances: true,
  canManageGlobalLibrary: true,
  canManageAICenter: true,
  canManageAPIGateway: true,
  canImpersonateUsers: true,
  canManageDTLStaff: true,
  canDeleteDataPermanently: true,
};

export async function fetchClubs(): Promise<DTLClub[]> {
  return [
    {
      id: 'club-1',
      name: 'FC Down The Line',
      country: 'DK',
      subscriptionLevel: 'Enterprise',
      isActive: true,
      createdAt: Date.now()
    }
  ];
}

export async function fetchSessionPlannerData(userId: string, accessLevel: SubscriptionLevel, userRole: UserRole) {
    const teamRoster = [
        { name: 'Emil M.', available: true, status: 'Ready' },
        { name: 'Mads J.', available: false, status: 'Injured (Knee)' },
        { name: 'Oscar B.', available: true, status: 'High Load' },
    ];
    const curriculumFocus = {
        theme: 'Pressing Spil',
        subTheme: 'Højt Genpres (Kolonne 1 Fokus)',
        isAdvanced: accessLevel === 'Performance' || accessLevel === 'Elite' || accessLevel === 'Enterprise',
    };
    const exerciseCatalog = [
        { id: 1, title: '5v2 Rondo', tags: ['Opvarmning', 'Pasningsspil'] },
        { id: 2, title: '4 Mål Spil', tags: ['Spil til slut', 'Afslutning'] },
    ];
    
    const showReadiness = ['Elite', 'Enterprise', 'Performance'].includes(accessLevel) || 
                          [UserRole.HeadOfCoach, UserRole.AcademyDirector, UserRole.Physio, UserRole.FitnessCoach, UserRole.DTLOwner].includes(userRole);
    
    const canEditCurriculum = [UserRole.HeadOfCoach, UserRole.AcademyDirector, UserRole.ClubAdmin, UserRole.Developer, UserRole.DTLOwner].includes(userRole);

    return {
        teamRoster,
        curriculumFocus,
        exerciseCatalog: showReadiness ? exerciseCatalog.concat({ id: 3, title: 'AI Anbefalet Pas', tags: ['Taktisk'] }) : exerciseCatalog,
        accessFlags: {
            showReadiness,
            canEditCurriculum,
            isDeveloper: userRole === UserRole.Developer || userRole === UserRole.DTLOwner,
            showFullRoster: true,
        },
    };
}