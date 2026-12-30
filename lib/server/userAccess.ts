// lib/server/userAccess.ts
// KUN til server-side kode (Server Components & API-routes).
// Må ikke importeres i 'use client'-filer.
import { getAdminDb } from './firebaseAdmin';
import {
  UserRole,
  FULL_OWNER_PERMISSIONS,
  type SubscriptionLevel,
  type DTLUser,
} from './data';

export async function fetchUserAccessLevel(userId?: string): Promise<DTLUser> {
  // Når du arbejder i dev/cloudshell, logger systemet dig ind som Ejer (Carsten Hilding Larsen)
  const targetId = userId || 'owner-carsten-hilding';

  try {
    const adminDb = getAdminDb();
    const userSnap = await adminDb.collection('users').doc(targetId).get();

    // I firebase-admin er .exists en egenskab (uden parenteser)
    if (userSnap.exists) {
      const data = userSnap.data() || {};
      const isOwnerAccount =
        targetId === 'owner-carsten-hilding' ||
        data.email === 'carstenhilding@gmail.com' ||
        data.role === UserRole.DTLOwner;

      return {
        id: targetId,
        role: isOwnerAccount ? UserRole.DTLOwner : ((data.role as UserRole) || UserRole.Coach),
        secondaryRoles: data.secondaryRoles || [],
        subscriptionLevel: (data.subscriptionLevel as SubscriptionLevel) || 'Starter',
        name: data.fullName || data.name || 'Ukendt Bruger',
        email: data.email,
        title: data.title,
        clubId: data.clubId,
        clubName: data.clubName,
        teamId: data.teamId,
        teamName: data.teamName,
        teamIds: Array.isArray(data.teamIds) ? data.teamIds : (data.teamId ? [data.teamId] : []),
        teamNames: Array.isArray(data.teamNames) ? data.teamNames : (data.teamName ? [data.teamName] : []),
        position: data.position || '',
        secondaryPosition: data.secondaryPosition || '',
        preferredFoot: data.preferredFoot,
        shirtNumber: data.shirtNumber || '',
        heightCm: typeof data.heightCm === 'number' ? data.heightCm : undefined,
        weightKg: typeof data.weightKg === 'number' ? data.weightKg : undefined,
        coachingLicense: data.coachingLicense || '',
        specialties: data.specialties || '',
        availabilityStatus: data.availabilityStatus,
        isActive: data.isActive !== false,
        createdAt: data.createdAt,
        isDTLStaff: isOwnerAccount ? true : (data.isDTLStaff === true),
        isOwner: isOwnerAccount,
        billing: data.billing,
        moduleAccess: data.moduleAccess,
        photoUrl: data.photoUrl || '',
        phone: data.phone || '',
        birthDate: data.birthDate || '',
        address: data.address || '',
        postalCode: data.postalCode || '',
        city: data.city || '',
        country: data.country || 'DK',
        emergencyContactName: data.emergencyContactName || '',
        emergencyContactPhone: data.emergencyContactPhone || '',
        adminNotes: data.adminNotes || '',
        customPermissions: isOwnerAccount ? FULL_OWNER_PERMISSIONS : data.customPermissions,
        impersonatedByUserId: data.impersonatedByUserId,
        privacyShieldEnabled: data.privacyShieldEnabled
      };
    }
  } catch (error) {
    console.error("Fejl ved hentning af bruger fra Firestore:", error);
  }

  // Fallback til Ejer-profil i udviklingsmiljøet
  return {
    id: targetId,
    role: UserRole.DTLOwner,
    subscriptionLevel: 'Enterprise',
    name: 'Carsten Hilding Larsen',
    email: 'carstenhilding@gmail.com',
    title: 'Founder & Owner',
    clubName: 'Down The Line HQ',
    clubId: 'dev-club-123',
    teamId: 'dev-team-123',
    country: 'DK',
    isDTLStaff: true,
    isOwner: true,
    customPermissions: FULL_OWNER_PERMISSIONS
  };
}