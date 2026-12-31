// app/api/admin/delete-user/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from '@/lib/server/firebaseAdmin';

export const runtime = 'nodejs';

const OWNER_EMAIL = 'carstenhilding@gmail.com';
const OWNER_DOC_ID = 'owner-carsten-hilding';

const DTL_STAFF_ROLES = new Set([
  'dtl_owner',
  'dtl_ceo',
  'dtl_cfo',
  'dtl_admin',
  'developer',
  'tester',
  'dtl_support',
  'dtl_sales',
  'dtl_content',
  'custom_role',
]);

type DeleteRequestBody = {
  userIds?: string[];
  lang?: string;
  deleteFirestoreDocs?: boolean;
  logIndividualDeletions?: boolean;
  clubId?: string;
};

function msg(lang: 'da' | 'en', da: string, en: string) {
  return lang === 'en' ? en : da;
}

function getBearerOrHeaderToken(req: NextRequest): string | null {
  const customHeader = req.headers.get('x-firebase-token');
  if (customHeader && customHeader.trim()) {
    return customHeader.trim();
  }
  const authHeader = req.headers.get('authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

function roleHasDefaultPerm(role: string, perm: string): boolean {
  if (role === 'dtl_owner') return true;
  if (role === 'dtl_admin' || role === 'dtl_ceo') {
    return ['canManageClubs', 'canManageUsers', 'canManageDTLStaff'].includes(perm);
  }
  if (role === 'developer') {
    return ['canManageClubs', 'canManageUsers'].includes(perm);
  }
  if (role === 'dtl_sales') {
    return perm === 'canManageClubs';
  }
  if (role === 'dtl_support' || role === 'tester') {
    return perm === 'canManageUsers';
  }
  return false;
}

function hasPerm(
  isOwner: boolean,
  role: string,
  customPermissions: Record<string, unknown> | undefined,
  perm: string
): boolean {
  if (isOwner) return true;
  if (customPermissions && typeof customPermissions[perm] === 'boolean') {
    return customPermissions[perm] === true;
  }
  if (perm === 'canDeleteDataPermanently') {
    return false;
  }
  return roleHasDefaultPerm(role, perm);
}

function isProtectedOwnerData(docId: string, data?: Record<string, unknown>): boolean {
  const email = typeof data?.email === 'string' ? data.email.trim().toLowerCase() : '';
  return (
    docId === OWNER_DOC_ID ||
    email === OWNER_EMAIL ||
    data?.role === 'dtl_owner' ||
    data?.isOwner === true
  );
}

function isTargetDtlStaff(data?: Record<string, unknown>): boolean {
  const role = typeof data?.role === 'string' ? data.role : '';
  return data?.isDTLStaff === true || DTL_STAFF_ROLES.has(role);
}

function getFirebaseErrorCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err) {
    return String((err as { code?: unknown }).code || '');
  }
  return '';
}

export async function POST(req: NextRequest) {
  let lang: 'da' | 'en' = 'da';

  try {
    const body = (await req.json()) as DeleteRequestBody;
    lang = body.lang === 'en' ? 'en' : 'da';

    // 1. Verificér Firebase ID-token
    const token = getBearerOrHeaderToken(req);
    if (!token) {
      return NextResponse.json(
        { error: msg(lang, 'Manglende login-token.', 'Missing authentication token.') },
        { status: 401 }
      );
    }

    const adminAuth = getAdminAuth();
    const adminDb = getAdminDb();

    let decoded;
    try {
      decoded = await adminAuth.verifyIdToken(token);
    } catch {
      return NextResponse.json(
        { error: msg(lang, 'Ugyldigt eller udløbet login-token.', 'Invalid or expired authentication token.') },
        { status: 401 }
      );
    }

    const callerUid = decoded.uid;
    const callerEmail = (decoded.email || '').trim().toLowerCase();
    const isVerifiedOwnerEmail = decoded.email_verified === true && callerEmail === OWNER_EMAIL;

    // 2. Find den kaldende brugers rettigheder
    let callerIsOwner = isVerifiedOwnerEmail;
    let callerRole = isVerifiedOwnerEmail ? 'dtl_owner' : '';
    let callerName = decoded.name || callerEmail || '';
    let callerUserId = callerUid;
    let callerCustomPerms: Record<string, unknown> | undefined;

    if (isVerifiedOwnerEmail) {
      const ownerSnap = await adminDb.collection('users').doc(OWNER_DOC_ID).get();
      if (ownerSnap.exists) {
        const ownerData = ownerSnap.data() || {};
        callerUserId = ownerSnap.id;
        callerName = String(ownerData.fullName || ownerData.name || callerName);
      }
    } else {
      const callerSnap = await adminDb.collection('users').doc(callerUid).get();
      if (!callerSnap.exists) {
        return NextResponse.json(
          { error: msg(lang, 'Brugerprofil ikke fundet.', 'Caller profile not found.') },
          { status: 403 }
        );
      }
      const callerData = callerSnap.data() || {};
      if (callerData.isActive === false) {
        return NextResponse.json(
          { error: msg(lang, 'Din konto er inaktiv.', 'Your account is inactive.') },
          { status: 403 }
        );
      }
      callerRole = typeof callerData.role === 'string' ? callerData.role : '';
      callerIsOwner = callerData.isOwner === true || callerRole === 'dtl_owner';
      callerName = String(callerData.fullName || callerData.name || callerName);
      callerCustomPerms =
        callerData.customPermissions && typeof callerData.customPermissions === 'object'
          ? (callerData.customPermissions as Record<string, unknown>)
          : undefined;

      const isDtlStaff = callerIsOwner || callerData.isDTLStaff === true || DTL_STAFF_ROLES.has(callerRole);
      if (!isDtlStaff) {
        return NextResponse.json(
          { error: msg(lang, 'Adgang nægtet.', 'Access denied.') },
          { status: 403 }
        );
      }
    }

    // Kræv permanent slette-rettighed
    if (!hasPerm(callerIsOwner, callerRole, callerCustomPerms, 'canDeleteDataPermanently')) {
      return NextResponse.json(
        {
          error: msg(
            lang,
            'Du har ikke rettighed til at slette data permanent.',
            'You do not have permission to permanently delete data.'
          ),
        },
        { status: 403 }
      );
    }

    // 3. Validér input
    const rawIds = Array.isArray(body.userIds) ? body.userIds : [];
    const userIds = Array.from(
      new Set(rawIds.filter((id): id is string => typeof id === 'string' && id.trim().length > 0))
    );

    if (userIds.length === 0) {
      return NextResponse.json(
        { error: msg(lang, 'Ingen brugere angivet til sletning.', 'No users specified for deletion.') },
        { status: 400 }
      );
    }

    const deleteFirestoreDocs = body.deleteFirestoreDocs !== false;
    const logIndividualDeletions = body.logIndividualDeletions !== false;
    const clubId = typeof body.clubId === 'string' && body.clubId.trim() ? body.clubId.trim() : null;

    // Hvis kaldet sker som del af permanent klubsletning, verificér at klubben er inaktiv
    let clubIsInactive = false;
    if (clubId) {
      const clubSnap = await adminDb.collection('clubs').doc(clubId).get();
      if (!clubSnap.exists || clubSnap.data()?.isActive !== false) {
        return NextResponse.json(
          {
            error: msg(
              lang,
              'Klubben skal være deaktiveret før permanent sletning.',
              'The club must be deactivated before permanent deletion.'
            ),
          },
          { status: 400 }
        );
      }
      clubIsInactive = true;
    }

    let firestoreDeletedCount = 0;
    let authDeletedCount = 0;
    let authNotFoundCount = 0;

    for (const targetDocId of userIds) {
      const userRef = adminDb.collection('users').doc(targetDocId);
      const userSnap = await userRef.get();
      const targetData = userSnap.exists ? (userSnap.data() as Record<string, unknown>) : undefined;

      // Beskyt altid ejer-kontoen og brugerens egen konto
      const targetAuthUid =
        typeof targetData?.authUid === 'string' && targetData.authUid.trim()
          ? targetData.authUid.trim()
          : targetDocId;

      if (
        isProtectedOwnerData(targetDocId, targetData) ||
        targetAuthUid === callerUid ||
        targetDocId === callerUid
      ) {
        return NextResponse.json(
          {
            error: msg(
              lang,
              'Ejer-kontoen eller din egen konto kan ikke slettes.',
              'The Owner account or your own account cannot be deleted.'
            ),
          },
          { status: 400 }
        );
      }

      // Tjek rolle-specifik rettighed (DTL-stab vs. almindelig bruger / klub-bruger)
      const targetIsStaff = isTargetDtlStaff(targetData);
      if (targetIsStaff) {
        if (!hasPerm(callerIsOwner, callerRole, callerCustomPerms, 'canManageDTLStaff')) {
          return NextResponse.json(
            {
              error: msg(
                lang,
                'Du har ikke rettighed til at slette DTL-personale.',
                'You do not have permission to delete DTL staff.'
              ),
            },
            { status: 403 }
          );
        }
      } else {
        const canManageUsers = hasPerm(callerIsOwner, callerRole, callerCustomPerms, 'canManageUsers');
        const canDeleteViaClub =
          clubIsInactive &&
          clubId !== null &&
          targetData?.clubId === clubId &&
          hasPerm(callerIsOwner, callerRole, callerCustomPerms, 'canManageClubs');

        if (!canManageUsers && !canDeleteViaClub) {
          return NextResponse.json(
            {
              error: msg(
                lang,
                'Du har ikke rettighed til at slette denne bruger.',
                'You do not have permission to delete this user.'
              ),
            },
            { status: 403 }
          );
        }
      }

      // 4. Slet i Firebase Auth (først via authUid/docId, ellers via email som fallback)
      const targetEmail =
        typeof targetData?.email === 'string' ? targetData.email.trim().toLowerCase() : '';
      let authDeleted = false;

      try {
        await adminAuth.deleteUser(targetAuthUid);
        authDeleted = true;
        authDeletedCount += 1;
      } catch (err: unknown) {
        const code = getFirebaseErrorCode(err);
        if (code === 'auth/user-not-found') {
          if (targetEmail && targetEmail !== OWNER_EMAIL) {
            try {
              const authRecord = await adminAuth.getUserByEmail(targetEmail);
              if (authRecord.uid !== callerUid) {
                await adminAuth.deleteUser(authRecord.uid);
                authDeleted = true;
                authDeletedCount += 1;
              }
            } catch (emailErr: unknown) {
              const emailCode = getFirebaseErrorCode(emailErr);
              if (emailCode === 'auth/user-not-found') {
                authNotFoundCount += 1;
              } else {
                throw emailErr;
              }
            }
          } else {
            authNotFoundCount += 1;
          }
        } else {
          throw err;
        }
      }

      // 5. Slet i Firestore (hvis ønsket)
      if (deleteFirestoreDocs && userSnap.exists) {
        await userRef.delete();
        firestoreDeletedCount += 1;
      }

      // 6. Skriv til uforanderlig deletionLogs ved individuel brugersletning
      if (logIndividualDeletions) {
        const targetName = String(
          targetData?.fullName || targetData?.name || targetEmail || targetDocId
        );
        await adminDb.collection('deletionLogs').add({
          entityType: 'user',
          entityId: targetDocId,
          entityName: targetName,
          entityEmail: targetEmail || null,
          entityRole: typeof targetData?.role === 'string' ? targetData.role : null,
          clubId: typeof targetData?.clubId === 'string' ? targetData.clubId : null,
          authDeleted,
          deletedByUserId: callerUserId,
          deletedByName: callerName,
          deletedByRole: callerRole || null,
          deletedAt: FieldValue.serverTimestamp(),
        });
      }
    }

    return NextResponse.json({
      ok: true,
      firestoreDeletedCount,
      authDeletedCount,
      authNotFoundCount,
    });
  } catch (error) {
    console.error('Error in /api/admin/delete-user:', error);
    return NextResponse.json(
      {
        error: msg(
          lang,
          'Der opstod en serverfejl ved permanent sletning af brugeren.',
          'A server error occurred while permanently deleting the user.'
        ),
      },
      { status: 500 }
    );
  }
}