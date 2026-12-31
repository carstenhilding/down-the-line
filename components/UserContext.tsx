// components/UserContext.tsx
'use client';

import React, {
  createContext,
  useContext,
  useState,
  useRef,
  useMemo,
  useCallback,
  ReactNode,
  useEffect,
} from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db } from '@/firebase/config';
import { signOutUser } from '@/firebase/auth';
import {
  DTLUser,
  SubscriptionLevel,
  UserRole,
  FULL_OWNER_PERMISSIONS,
} from '@/lib/server/data';

export interface SupportSessionState {
  clubId: string;
  clubName: string;
  subscriptionLevel: SubscriptionLevel;
  privacyShieldEnabled: boolean;
  startedAt: number;
}

interface UserContextType {
  user: DTLUser;
  baseUser: DTLUser;
  isAuthLoading: boolean;
  supportSession: SupportSessionState | null;
  isSupportMode: boolean;
  setUser: (user: DTLUser) => void;
  updateSubscription: (level: SubscriptionLevel) => void;
  startClubSupportSession: (club: {
    id: string;
    name: string;
    subscriptionLevel: SubscriptionLevel;
  }) => void;
  togglePrivacyShield: () => void;
  exitSupportSession: () => void;
}

const UserContext = createContext<UserContextType | undefined>(undefined);

const SUPPORT_SESSION_STORAGE_KEY = 'dtl_zero_trust_support_session';

const dtlStaffRoles: UserRole[] = [
  UserRole.DTLOwner,
  UserRole.DTLCEO,
  UserRole.DTLCFO,
  UserRole.DTLAdmin,
  UserRole.Developer,
  UserRole.Tester,
  UserRole.DTLSupport,
  UserRole.DTLSales,
  UserRole.DTLContent,
  UserRole.CustomRole,
];

const isAuthorizedDtlUser = (u: DTLUser | null | undefined): boolean =>
  Boolean(u && (u.isOwner || u.isDTLStaff || dtlStaffRoles.includes(u.role)));

export function UserProvider({
  children,
  initialUser,
}: {
  children: ReactNode;
  initialUser: DTLUser;
}) {
  const [baseUser, setBaseUser] = useState<DTLUser>(initialUser);
  const [user, setUser] = useState<DTLUser>(initialUser);
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(true);
  const [supportSession, setSupportSession] = useState<SupportSessionState | null>(null);
  const recordedLoginIdRef = useRef<string | null>(null);

  // Indlæs evt. aktiv support-session fra sessionStorage (kun for DTL-stab)
  useEffect(() => {
    if (typeof window === 'undefined') return;

    if (!isAuthorizedDtlUser(baseUser)) {
      sessionStorage.removeItem(SUPPORT_SESSION_STORAGE_KEY);
      setSupportSession(null);
      return;
    }

    try {
      const saved = sessionStorage.getItem(SUPPORT_SESSION_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as SupportSessionState;
        if (parsed?.clubId && parsed?.clubName) {
          setSupportSession({
            clubId: parsed.clubId,
            clubName: parsed.clubName,
            subscriptionLevel: parsed.subscriptionLevel || 'Starter',
            privacyShieldEnabled: parsed.privacyShieldEnabled !== false,
            startedAt: parsed.startedAt || Date.now(),
          });
        }
      }
    } catch {
      sessionStorage.removeItem(SUPPORT_SESSION_STORAGE_KEY);
    }
  }, [baseUser]);

  useEffect(() => {
    let isMounted = true;

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!isMounted) return;

      // Ingen aktiv Firebase Auth-session (dev-fallback i Cloud Shell, så du ikke låses ude)
      if (!firebaseUser) {
        recordedLoginIdRef.current = null;
        setBaseUser(initialUser);
        setUser(initialUser);
        setIsAuthLoading(false);
        return;
      }

      try {
        const cleanEmail = (firebaseUser.email || '').trim().toLowerCase();
        let matchedId: string | null = null;
        let matchedData: Record<string, any> | null = null;

        // 1. Prøv direkte opslag på brugerens Firebase Auth UID
        const uidSnap = await getDoc(doc(db, 'users', firebaseUser.uid));
        if (uidSnap.exists()) {
          matchedId = uidSnap.id;
          matchedData = uidSnap.data();
        }

        // 2. Prøv opslag på gemt authUid-felt
        if (!matchedData) {
          const authUidSnap = await getDocs(
            query(collection(db, 'users'), where('authUid', '==', firebaseUser.uid))
          );
          if (!authUidSnap.empty) {
            const firstDoc = authUidSnap.docs[0];
            matchedId = firstDoc.id;
            matchedData = firstDoc.data();
          }
        }

        // 3. Prøv opslag på email (små bogstaver + evt. original stavning)
        if (!matchedData && cleanEmail) {
          const emailSnap = await getDocs(
            query(collection(db, 'users'), where('email', '==', cleanEmail))
          );
          let docs = emailSnap.docs;

          if (docs.length === 0 && firebaseUser.email && firebaseUser.email !== cleanEmail) {
            const rawEmailSnap = await getDocs(
              query(collection(db, 'users'), where('email', '==', firebaseUser.email))
            );
            docs = rawEmailSnap.docs;
          }

          if (docs.length > 0) {
            const preferred =
              (cleanEmail === 'carstenhilding@gmail.com'
                ? docs.find(
                    (d) =>
                      d.id === 'owner-carsten-hilding' ||
                      d.data().role === UserRole.DTLOwner ||
                      d.data().isOwner === true
                  )
                : undefined) ||
              docs.find((d) => d.data().isActive !== false) ||
              docs[0];

            matchedId = preferred.id;
            matchedData = preferred.data();
          }
        }

        if (!isMounted) return;

        // Hvis ejer logger ind uden separat dokument, bruges initialUser
        if (!matchedData) {
          if (cleanEmail === 'carstenhilding@gmail.com') {
            setBaseUser(initialUser);
            setUser(initialUser);
          } else {
            await signOutUser();
            const pathLang = window.location.pathname.startsWith('/en') ? 'en' : 'da';
            window.location.href = `/${pathLang}/login`;
            return;
          }
          setIsAuthLoading(false);
          return;
        }

        const isOwnerAccount =
          matchedId === 'owner-carsten-hilding' ||
          matchedData.role === UserRole.DTLOwner ||
          matchedData.isOwner === true;

        // Bloker adgang hvis brugeren er deaktiveret
        if (matchedData.isActive === false && !isOwnerAccount) {
          await signOutUser();
          const pathLang = window.location.pathname.startsWith('/en') ? 'en' : 'da';
          window.location.href = `/${pathLang}/login`;
          return;
        }

        // Registrer sidst-aktiv tidspunkt én gang pr. session (kører stille i baggrunden)
        let resolvedLastLoginAt = matchedData.lastLoginAt || null;
        if (matchedId && recordedLoginIdRef.current !== matchedId) {
          recordedLoginIdRef.current = matchedId;
          resolvedLastLoginAt = Date.now();
          updateDoc(doc(db, 'users', matchedId), {
            lastLoginAt: serverTimestamp(),
          }).catch((loginErr) => {
            console.warn('Kunne ikke opdatere lastLoginAt:', loginErr);
          });
        }

        // Hent klubnavn hvis clubId findes men clubName mangler
        let resolvedClubName = matchedData.clubName || '';
        if (!resolvedClubName && matchedData.clubId) {
          try {
            const clubSnap = await getDoc(doc(db, 'clubs', matchedData.clubId));
            if (clubSnap.exists()) {
              resolvedClubName = clubSnap.data().name || '';
            }
          } catch (clubError) {
            console.error('Kunne ikke hente klubnavn for bruger:', clubError);
          }
        }

        const roleValue = isOwnerAccount
          ? UserRole.DTLOwner
          : ((matchedData.role as UserRole) || UserRole.Coach);

        const isDtlStaff =
          isOwnerAccount ||
          matchedData.isDTLStaff === true ||
          dtlStaffRoles.includes(roleValue);

        const resolvedUser: DTLUser = {
          id: matchedId || firebaseUser.uid,
          role: roleValue,
          secondaryRoles: matchedData.secondaryRoles || [],
          subscriptionLevel:
            (matchedData.subscriptionLevel as SubscriptionLevel) || 'Starter',
          name: matchedData.fullName || matchedData.name || cleanEmail || 'Bruger',
          email: matchedData.email || cleanEmail,
          title: matchedData.title || '',
          clubId: matchedData.clubId,
          clubName: resolvedClubName,
          clubFunction: matchedData.clubFunction || '',
          teamId: matchedData.teamId,
          teamName: matchedData.teamName,
          isActive: matchedData.isActive !== false,
          isDTLStaff: isDtlStaff,
          isOwner: isOwnerAccount,
          photoUrl: matchedData.photoUrl || '',
          phone: matchedData.phone || '',
          birthDate: matchedData.birthDate || '',
          address: matchedData.address || '',
          postalCode: matchedData.postalCode || '',
          city: matchedData.city || '',
          country: matchedData.country || 'DK',
          emergencyContactName: matchedData.emergencyContactName || '',
          emergencyContactPhone: matchedData.emergencyContactPhone || '',
          adminNotes: matchedData.adminNotes || '',
          customPermissions: isOwnerAccount
            ? FULL_OWNER_PERMISSIONS
            : matchedData.customPermissions,
          impersonatedByUserId: matchedData.impersonatedByUserId,
          privacyShieldEnabled: matchedData.privacyShieldEnabled,
          lastLoginAt: resolvedLastLoginAt,
        };

        if (!isMounted) return;
        setBaseUser(resolvedUser);
        setUser(resolvedUser);
      } catch (error) {
        console.error('Fejl ved indlæsning af indlogget bruger:', error);
      } finally {
        if (isMounted) {
          setIsAuthLoading(false);
        }
      }
    });

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [initialUser]);

  const updateSubscription = useCallback((level: SubscriptionLevel) => {
    setUser((prev) => ({
      ...prev,
      subscriptionLevel: level,
    }));
  }, []);

  const logSupportEvent = useCallback(
    (payload: {
      action:
        | 'session_started'
        | 'privacy_shield_disabled'
        | 'privacy_shield_enabled'
        | 'session_ended';
      clubId: string;
      clubName: string;
      privacyShieldEnabled: boolean;
      durationSeconds?: number;
    }) => {
      if (!isAuthorizedDtlUser(baseUser)) return;
      addDoc(collection(db, 'supportAuditLogs'), {
        action: payload.action,
        clubId: payload.clubId,
        clubName: payload.clubName,
        privacyShieldEnabled: payload.privacyShieldEnabled,
        durationSeconds:
          typeof payload.durationSeconds === 'number' ? payload.durationSeconds : null,
        performedByUserId: baseUser.id || null,
        performedByName: baseUser.name || baseUser.email || '',
        performedByRole: baseUser.role || null,
        createdAt: serverTimestamp(),
      }).catch((err) => {
        console.warn('Kunne ikke gemme supportAuditLogs:', err);
      });
    },
    [baseUser]
  );

  const startClubSupportSession = useCallback(
    (club: { id: string; name: string; subscriptionLevel: SubscriptionLevel }) => {
      if (!isAuthorizedDtlUser(baseUser)) return;
      const nextSession: SupportSessionState = {
        clubId: club.id,
        clubName: club.name,
        subscriptionLevel: club.subscriptionLevel,
        privacyShieldEnabled: true, // Zero-Trust standard: persondata sløret fra start
        startedAt: Date.now(),
      };
      setSupportSession(nextSession);
      if (typeof window !== 'undefined') {
        sessionStorage.setItem(SUPPORT_SESSION_STORAGE_KEY, JSON.stringify(nextSession));
      }
      logSupportEvent({
        action: 'session_started',
        clubId: club.id,
        clubName: club.name,
        privacyShieldEnabled: true,
      });
    },
    [baseUser, logSupportEvent]
  );

  const togglePrivacyShield = useCallback(() => {
    if (!supportSession) return;
    const nextEnabled = !supportSession.privacyShieldEnabled;
    const updated: SupportSessionState = {
      ...supportSession,
      privacyShieldEnabled: nextEnabled,
    };
    setSupportSession(updated);
    if (typeof window !== 'undefined') {
      sessionStorage.setItem(SUPPORT_SESSION_STORAGE_KEY, JSON.stringify(updated));
    }
    logSupportEvent({
      action: nextEnabled ? 'privacy_shield_enabled' : 'privacy_shield_disabled',
      clubId: updated.clubId,
      clubName: updated.clubName,
      privacyShieldEnabled: nextEnabled,
    });
  }, [supportSession, logSupportEvent]);

  const exitSupportSession = useCallback(() => {
    if (supportSession) {
      const durationSeconds = Math.max(
        0,
        Math.round((Date.now() - supportSession.startedAt) / 1000)
      );
      logSupportEvent({
        action: 'session_ended',
        clubId: supportSession.clubId,
        clubName: supportSession.clubName,
        privacyShieldEnabled: supportSession.privacyShieldEnabled,
        durationSeconds,
      });
    }
    setSupportSession(null);
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem(SUPPORT_SESSION_STORAGE_KEY);
    }
  }, [supportSession, logSupportEvent]);

  // Når Support-visning er aktiv, agerer brugeren som Klub-Admin for den valgte klub
  const effectiveUser = useMemo<DTLUser>(() => {
    if (!supportSession || !isAuthorizedDtlUser(baseUser)) {
      return user;
    }
    return {
      ...user,
      role: UserRole.ClubAdmin,
      clubId: supportSession.clubId,
      clubName: supportSession.clubName,
      subscriptionLevel: supportSession.subscriptionLevel,
      isDTLStaff: false,
      isOwner: false,
      impersonatedByUserId: baseUser.id,
      privacyShieldEnabled: supportSession.privacyShieldEnabled,
    };
  }, [user, baseUser, supportSession]);

  return (
    <UserContext.Provider
      value={{
        user: effectiveUser,
        baseUser,
        isAuthLoading,
        supportSession,
        isSupportMode: Boolean(supportSession && isAuthorizedDtlUser(baseUser)),
        setUser,
        updateSubscription,
        startClubSupportSession,
        togglePrivacyShield,
        exitSupportSession,
      }}
    >
      {children}
    </UserContext.Provider>
  );
}

export function useUser() {
  const context = useContext(UserContext);
  if (context === undefined) {
    throw new Error('useUser must be used within a UserProvider');
  }
  return context;
}