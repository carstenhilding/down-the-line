import { db } from "@/firebase/config";
import { doc, getDoc, collection, getDocs } from "firebase/firestore";

// Abonnementniveauer (Nu med Enterprise + Federation/Forbund)
export type SubscriptionLevel =
  'Starter' | 'Advance' | 'Expert' | 
  'Essential' | 'Growth' | 'Complete' | 
  'Performance' | 'Elite' | 'Enterprise' | 
  'Federation'; // NY: Til nationale forbund eller store franchises

// Roller
export enum UserRole {
  Unauthenticated = 'unauthenticated',
  Developer = 'developer',
  Tester = 'tester',
  CustomRole = 'custom_role',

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

// ==========================================
// DEN NYE "ENTERPRISE GRADE" KLUB MODEL
// ==========================================
export interface DTLClub {
  id: string;
  name: string;
  country: string; // Vigtigt ift. Data Residency/Region
  foundedYear?: number;
  subscriptionLevel: SubscriptionLevel;
  isActive: boolean;
  createdAt: number;
  
  // The Ecosystem Gateway (3. parts integrationer)
  integrations?: {
    veoEnabled?: boolean;
    wyscoutEnabled?: boolean;
    catapultEnabled?: boolean;
    // API nøgler skal krypteres i databasen, men felterne defineres her
    wyscoutApiKeyId?: string; 
  };

  // The AI Command Center (Styring af AI for den specifikke klub)
  aiSettings?: {
    physioRiskTolerance?: 'Low' | 'Medium' | 'High'; // Hvor hurtigt AI'en giver "Rødt lys"
    autoTaggingEnabled?: boolean;
    predictiveSessionEnabled?: boolean;
  };

  // Federation & White-Label (Multi-tenant arkitektur)
  tenantConfig?: {
    parentFederationId?: string; // Hvis klubben hører under fx DBU eller MLS
    primaryColorHex?: string;    // Til branding i appen
    secondaryColorHex?: string;
    customLogoUrl?: string;
  };
}

// ==========================================
// OPGRADERET BRUGER MODEL ("ZERO-TRUST")
// ==========================================
export interface DTLUser {
  id: string;
  role: UserRole;
  subscriptionLevel: SubscriptionLevel;
  name: string;
  email?: string;
  clubId?: string;
  clubName?: string;
  teamId?: string;
  teamName?: string; 
  isActive?: boolean;
  isDTLStaff?: boolean; 
  
  // Zero-Trust Security & GDPR
  impersonatedByUserId?: string; // NYT: Hvis dette felt er udfyldt, kigger en Super Admin med! UI skal sløres.
  privacyShieldEnabled?: boolean; // Er brugeren selv beskyttet? (Foto forbud etc.)

  customPermissions?: {
    canViewMedical?: boolean;
    canViewFinances?: boolean;
    canEditCurriculum?: boolean;
    canViewVideo?: boolean;
    canManageUsers?: boolean;
    canManageClubs?: boolean;
  };
}

export interface DTLTeam {
  id: string;
  clubId: string;
  name: string; 
  ageGroup: string; 
  gender: 'Male' | 'Female' | 'Mixed';
  level: string; 
  isActive: boolean;
  createdAt: number;
}

export async function fetchUserAccessLevel(userId?: string): Promise<DTLUser> {
  if (!userId) {
    return { 
        id: 'dev-bypass', 
        role: UserRole.Developer, 
        subscriptionLevel: 'Enterprise', 
        name: 'Developer Bypass',
        clubId: 'dev-club-123',
        clubName: 'System Dev Club',
        teamId: 'dev-team-123',
        teamName: 'Dev Dream Team',
        isDTLStaff: true 
    };
  }

  try {
    const userDocRef = doc(db, "users", userId);
    const userSnap = await getDoc(userDocRef);

    if (userSnap.exists()) {
      const data = userSnap.data();
      return {
        id: userId,
        role: (data.role as UserRole) || UserRole.Coach,
        subscriptionLevel: (data.subscriptionLevel as SubscriptionLevel) || 'Starter',
        name: data.fullName || data.name || 'Ukendt Bruger',
        email: data.email,
        clubId: data.clubId,
        clubName: data.clubName,
        teamId: data.teamId,
        teamName: data.teamName,
        isActive: data.isActive !== false,
        isDTLStaff: data.isDTLStaff === true, 
        customPermissions: data.customPermissions,
        impersonatedByUserId: data.impersonatedByUserId, // Tjek om vi er i Support-mode
        privacyShieldEnabled: data.privacyShieldEnabled
      };
    }
  } catch (error) {
    console.error("Fejl ved hentning af bruger fra Firestore:", error);
  }

  return {
    id: userId,
    role: UserRole.Developer, 
    subscriptionLevel: 'Enterprise', 
    name: 'Dev Bruger (Mangler i Firestore)',
    clubName: 'System Dev',
    clubId: 'dev-club-123',
    teamId: 'dev-team-123',
    isDTLStaff: true 
  };
}

// Funktion til at hente alle klubber (Til Admin Panelet)
export async function fetchClubs(): Promise<DTLClub[]> {
  return [
    {
      id: 'club-1',
      name: 'FC Down The Line',
      country: 'DK',
      subscriptionLevel: 'Enterprise',
      isActive: true,
      createdAt: Date.now()
    },
    {
      id: 'club-2',
      name: 'Bredde IF',
      country: 'DK',
      subscriptionLevel: 'Essential',
      isActive: true,
      createdAt: Date.now()
    }
  ];
}

// Mock data funktion til Planner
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
                          [UserRole.HeadOfCoach, UserRole.AcademyDirector, UserRole.Physio, UserRole.FitnessCoach].includes(userRole);
    
    const canEditCurriculum = [UserRole.HeadOfCoach, UserRole.AcademyDirector, UserRole.ClubAdmin, UserRole.Developer].includes(userRole);

    return {
        teamRoster,
        curriculumFocus,
        exerciseCatalog: showReadiness ? exerciseCatalog.concat({ id: 3, title: 'AI Anbefalet Pas', tags: ['Taktisk'] }) : exerciseCatalog,
        accessFlags: {
            showReadiness,
            canEditCurriculum,
            isDeveloper: userRole === UserRole.Developer,
            showFullRoster: true,
        },
    };
}