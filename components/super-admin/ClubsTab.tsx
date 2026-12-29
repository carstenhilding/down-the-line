// components/super-admin/ClubsTab.tsx
'use client';

import React, { useMemo, useState } from 'react';
import {
  Shield,
  Info,
  X,
  UserCheck,
  KeyRound,
  Eye,
  EyeOff,
  Mail,
  Sparkles,
  Check,
  Trash2,
  Clock,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import {
  UserRole,
  SubscriptionLevel,
  DTLClub,
  DTLClubContact,
  DTLTeam,
  DTLUser,
} from '@/lib/server/data';
import { db } from '@/firebase/config';
import {
  createAuthUserAsAdmin,
  inviteAuthUserAsAdmin,
  generateStrongPassword,
  validateStrongPassword,
  PASSWORD_MIN_LENGTH,
} from '@/firebase/auth';
import { collection, addDoc, doc, setDoc, serverTimestamp } from 'firebase/firestore';
import {
  GLOBAL_SPACING,
  UI_CLASSES,
  EMPTY_CLUB_FORM,
  subscriptionLevels,
  countriesList,
  federationsList,
  DeleteConfirmState,
  FeedbackMessage,
  tx,
  getCountryName,
  getSubDescription,
  getStatusBadge,
  uploadClubLogo,
} from './superAdminConfig';

interface ClubsTabProps {
  lang: string;
  clubs: DTLClub[];
  teams?: DTLTeam[];
  systemUsers?: DTLUser[];
  isCreatePanelOpen: boolean;
  canManageClubs: boolean;
  canDeletePermanently?: boolean;
  onCloseCreatePanel: () => void;
  onSelectClub: (clubId: string) => void;
  onDeleteConfirm: (target: NonNullable<DeleteConfirmState>) => void;
  onRestoreClub: (id: string) => void;
  onFeedback: (msg: FeedbackMessage | null) => void;
  onRefreshData: () => Promise<void>;
}

type ClubSortKey =
  | 'name'
  | 'members'
  | 'onboarding'
  | 'lastActive'
  | 'subscription'
  | 'status';

type TierFilterGroup = 'all' | 'grassroots' | 'pro' | 'federation';

const GRASSROOTS_TIERS: SubscriptionLevel[] = [
  'Starter',
  'Advance',
  'Expert',
  'Essential',
  'Growth',
  'Complete',
];
const PRO_TIERS: SubscriptionLevel[] = ['Performance', 'Elite', 'Enterprise'];
const FEDERATION_TIERS: SubscriptionLevel[] = ['Federation'];

const PLAYER_ROLES: UserRole[] = [UserRole.Player, UserRole.ExternalPlayer];
const CLUB_ADMIN_ROLES: UserRole[] = [UserRole.ClubOwner, UserRole.ClubAdmin];
const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

const EMPTY_PRIMARY_CONTACT = {
  name: '',
  role: '',
  email: '',
  phone: '',
};

const parseTimestampMs = (value: any): number | null => {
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

const formatLastActive = (ms: number | null, lang: string): string | null => {
  if (!ms) return null;

  const date = new Date(ms);
  const now = new Date();
  const diffMin = Math.floor((now.getTime() - ms) / 60000);

  if (diffMin < 2) {
    return tx(lang, 'Lige nu', 'Just now');
  }
  if (diffMin < 60) {
    return tx(lang, `For ${diffMin} min. siden`, `${diffMin}m ago`);
  }

  const isSameDay =
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear();

  const locale = lang === 'en' ? 'en-GB' : 'da-DK';
  const timeStr = date.toLocaleTimeString(locale, {
    hour: '2-digit',
    minute: '2-digit',
  });

  if (isSameDay) {
    return tx(lang, `I dag kl. ${timeStr}`, `Today at ${timeStr}`);
  }

  const dateStr = date.toLocaleDateString(locale, {
    day: 'numeric',
    month: 'short',
    year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });

  return `${dateStr} · ${timeStr}`;
};

const getInactiveDurationInfo = (
  value: any,
  lang: string
): { label: string; isStale: boolean } | null => {
  const ms = parseTimestampMs(value);
  if (!ms) return null;

  const days = Math.max(0, Math.floor((Date.now() - ms) / ONE_DAY_MS));
  if (days === 0) {
    return {
      label: tx(lang, 'Deaktiveret i dag', 'Deactivated today'),
      isStale: false,
    };
  }
  return {
    label:
      days === 1
        ? tx(lang, 'Inaktiv i 1 dag', 'Inactive 1 day')
        : tx(lang, `Inaktiv i ${days} dage`, `Inactive ${days} days`),
    isStale: days >= 30,
  };
};

interface ClubMetrics {
  activeTeamCount: number;
  playerCount: number;
  staffCount: number;
  totalMembers: number;
  latestLoginMs: number | null;
  onboardingScore: number;
  onboardingTooltip: string;
}

export default function ClubsTab({
  lang,
  clubs,
  teams = [],
  systemUsers = [],
  isCreatePanelOpen,
  canManageClubs,
  canDeletePermanently = false,
  onCloseCreatePanel,
  onSelectClub,
  onDeleteConfirm,
  onRestoreClub,
  onFeedback,
  onRefreshData,
}: ClubsTabProps) {
  const isEn = lang === 'en';

  const [newClub, setNewClub] = useState(EMPTY_CLUB_FORM);
  const [primaryContact, setPrimaryContact] = useState(EMPTY_PRIMARY_CONTACT);
  const [createAsClubAdmin, setCreateAsClubAdmin] = useState(true);
  const [contactAdminRole, setContactAdminRole] = useState<
    UserRole.ClubOwner | UserRole.ClubAdmin
  >(UserRole.ClubAdmin);
  const [adminAuthMode, setAdminAuthMode] = useState<'invite' | 'manual'>('invite');
  const [adminPassword, setAdminPassword] = useState('');
  const [showAdminPassword, setShowAdminPassword] = useState(false);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Sortering & Abonnements-filter
  const [sortKey, setSortKey] = useState<ClubSortKey>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [tierFilter, setTierFilter] = useState<TierFilterGroup>('all');

  const passwordCheck = validateStrongPassword(adminPassword);

  const federationNameById = useMemo(() => {
    const map = new Map<string, string>();
    federationsList.forEach((f) => map.set(f.id, f.name));
    return map;
  }, []);

  // Beregn omfang, seneste aktivitet og 5-punkts onboarding-status pr. klub uden ekstra Firestore-kald
  const clubMetricsMap = useMemo(() => {
    const teamsByClub = new Map<string, DTLTeam[]>();
    teams.forEach((t) => {
      if (!t.clubId) return;
      const list = teamsByClub.get(t.clubId) || [];
      list.push(t);
      teamsByClub.set(t.clubId, list);
    });

    const usersByClub = new Map<string, DTLUser[]>();
    systemUsers.forEach((u) => {
      if (!u.clubId) return;
      const list = usersByClub.get(u.clubId) || [];
      list.push(u);
      usersByClub.set(u.clubId, list);
    });

    const nowMs = Date.now();
    const map = new Map<string, ClubMetrics>();

    clubs.forEach((club) => {
      const clubTeams = teamsByClub.get(club.id) || [];
      const activeTeamCount = clubTeams.filter((t) => t.isActive !== false).length;

      const clubUsers = usersByClub.get(club.id) || [];
      let playerCount = 0;
      let staffCount = 0;
      let latestLoginMs: number | null = null;
      let hasAdminLoggedIn = false;

      clubUsers.forEach((u) => {
        if (u.isActive !== false) {
          if (PLAYER_ROLES.includes(u.role)) playerCount += 1;
          else staffCount += 1;
        }

        const loginMs = parseTimestampMs(u.lastLoginAt);
        if (loginMs) {
          if (latestLoginMs === null || loginMs > latestLoginMs) {
            latestLoginMs = loginMs;
          }
          if (CLUB_ADMIN_ROLES.includes(u.role)) {
            hasAdminLoggedIn = true;
          }
        }
      });

      const hasLogo = Boolean(club.logoUrl);
      const hasContact = Array.isArray(club.contacts) && club.contacts.length > 0;
      const hasTeams = activeTeamCount > 0;
      const isRecentlyActive =
        latestLoginMs !== null && nowMs - latestLoginMs <= FOURTEEN_DAYS_MS;

      const checks = [
        { ok: hasLogo, label: tx(lang, 'Klublogo uploadet', 'Club logo uploaded') },
        { ok: hasContact, label: tx(lang, 'Primær kontakt registreret', 'Primary contact added') },
        {
          ok: hasAdminLoggedIn,
          label: tx(lang, 'Klub-admin har logget ind', 'Club admin has logged in'),
        },
        { ok: hasTeams, label: tx(lang, 'Holdstruktur oprettet', 'Team structure created') },
        {
          ok: isRecentlyActive,
          label: tx(lang, 'Aktiv inden for 14 dage', 'Active within 14 days'),
        },
      ];

      const onboardingScore = checks.filter((c) => c.ok).length;
      const onboardingTooltip = checks
        .map((c) => `${c.ok ? '✓' : '○'} ${c.label}`)
        .join('\n');

      map.set(club.id, {
        activeTeamCount,
        playerCount,
        staffCount,
        totalMembers: playerCount + staffCount,
        latestLoginMs,
        onboardingScore,
        onboardingTooltip,
      });
    });

    return map;
  }, [clubs, teams, systemUsers, lang]);

  const tierGroupCounts = useMemo(() => {
    let grassroots = 0;
    let pro = 0;
    let federation = 0;

    clubs.forEach((c) => {
      if (FEDERATION_TIERS.includes(c.subscriptionLevel)) federation += 1;
      else if (PRO_TIERS.includes(c.subscriptionLevel)) pro += 1;
      else grassroots += 1;
    });

    return {
      all: clubs.length,
      grassroots,
      pro,
      federation,
    };
  }, [clubs]);

  const handleSort = (key: ClubSortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(
        key === 'members' || key === 'onboarding' || key === 'lastActive' ? 'desc' : 'asc'
      );
    }
  };

  const displayedClubs = useMemo(() => {
    const filtered = clubs.filter((c) => {
      if (tierFilter === 'grassroots') return GRASSROOTS_TIERS.includes(c.subscriptionLevel);
      if (tierFilter === 'pro') return PRO_TIERS.includes(c.subscriptionLevel);
      if (tierFilter === 'federation') return FEDERATION_TIERS.includes(c.subscriptionLevel);
      return true;
    });

    const dir = sortDir === 'asc' ? 1 : -1;

    return [...filtered].sort((a, b) => {
      const mA = clubMetricsMap.get(a.id);
      const mB = clubMetricsMap.get(b.id);

      if (sortKey === 'name') {
        return (a.name || '').localeCompare(b.name || '', lang) * dir;
      }
      if (sortKey === 'members') {
        const diff = (mA?.totalMembers || 0) - (mB?.totalMembers || 0);
        if (diff !== 0) return diff * dir;
        return (a.name || '').localeCompare(b.name || '', lang);
      }
      if (sortKey === 'onboarding') {
        const diff = (mA?.onboardingScore || 0) - (mB?.onboardingScore || 0);
        if (diff !== 0) return diff * dir;
        return (a.name || '').localeCompare(b.name || '', lang);
      }
      if (sortKey === 'lastActive') {
        const msA = mA?.latestLoginMs ?? null;
        const msB = mB?.latestLoginMs ?? null;
        if (msA === null && msB === null) {
          return (a.name || '').localeCompare(b.name || '', lang);
        }
        if (msA === null) return 1;
        if (msB === null) return -1;
        if (msA !== msB) return (msA - msB) * dir;
        return (a.name || '').localeCompare(b.name || '', lang);
      }
      if (sortKey === 'subscription') {
        const idxA = subscriptionLevels.indexOf(a.subscriptionLevel);
        const idxB = subscriptionLevels.indexOf(b.subscriptionLevel);
        if (idxA !== idxB) return (idxA - idxB) * dir;
        return (a.name || '').localeCompare(b.name || '', lang);
      }
      if (sortKey === 'status') {
        const activeA = a.isActive !== false ? 0 : 1;
        const activeB = b.isActive !== false ? 0 : 1;
        if (activeA !== activeB) return (activeA - activeB) * dir;
        return (a.name || '').localeCompare(b.name || '', lang);
      }
      return 0;
    });
  }, [clubs, tierFilter, sortKey, sortDir, clubMetricsMap, lang]);

  const handleLogoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setLogoFile(file);
      setLogoPreview(URL.createObjectURL(file));
    }
  };

  const handleGenerateAdminPassword = () => {
    setAdminPassword(generateStrongPassword(16));
    setShowAdminPassword(true);
  };

  const handleCreateClub = async () => {
    if (!canManageClubs) return;

    if (!newClub.name.trim()) {
      onFeedback({
        type: 'error',
        text: tx(lang, 'Klubnavn er påkrævet.', 'Club name is required.'),
      });
      return;
    }

    const hasContactInput =
      primaryContact.name.trim().length > 0 ||
      primaryContact.email.trim().length > 0 ||
      primaryContact.phone.trim().length > 0;

    if (hasContactInput && (!primaryContact.name.trim() || !primaryContact.email.trim())) {
      onFeedback({
        type: 'error',
        text: tx(
          lang,
          'Udfyld både navn og email på kontaktpersonen (eller lad felterne være tomme).',
          'Please fill in both name and email for the contact person (or leave them blank).'
        ),
      });
      return;
    }

    const shouldCreateAdminLogin = hasContactInput && createAsClubAdmin;

    if (shouldCreateAdminLogin && adminAuthMode === 'manual' && !passwordCheck.isValid) {
      onFeedback({
        type: 'error',
        text: tx(
          lang,
          `Adgangskoden til Klub-Administratoren skal være mindst ${PASSWORD_MIN_LENGTH} tegn og indeholde store bogstaver, små bogstaver og tal.`,
          `The Club Administrator password must be at least ${PASSWORD_MIN_LENGTH} characters and include uppercase, lowercase, and numbers.`
        ),
      });
      return;
    }

    setIsSubmitting(true);
    onFeedback(null);

    try {
      const cleanContactEmail = primaryContact.email.trim().toLowerCase();

      // 1. Opret Firebase Auth login først (hvis valgt), så vi undgår klubber uden login ved fejl
      let createdAuthUid: string | null = null;
      let inviteSent = false;

      if (shouldCreateAdminLogin) {
        if (adminAuthMode === 'invite') {
          const inviteResult = await inviteAuthUserAsAdmin(cleanContactEmail);
          createdAuthUid = inviteResult.uid;
          inviteSent = inviteResult.inviteSent;
        } else {
          const manualResult = await createAuthUserAsAdmin(
            cleanContactEmail,
            adminPassword.trim()
          );
          createdAuthUid = manualResult.uid;
        }
      }

      // 2. Upload evt. klublogo
      let uploadedLogoUrl = '';
      if (logoFile) {
        uploadedLogoUrl = await uploadClubLogo(logoFile);
      }

      const contacts: DTLClubContact[] = hasContactInput
        ? [
            {
              id: `contact_${Date.now()}`,
              name: primaryContact.name.trim(),
              role:
                primaryContact.role.trim() ||
                tx(lang, 'Primær Kontaktperson', 'Primary Contact'),
              email: cleanContactEmail,
              phone: primaryContact.phone.trim(),
              isPrimary: true,
            },
          ]
        : [];

      // 3. Opret klubben i Firestore
      const clubsRef = collection(db, 'clubs');
      const clubData = {
        name: newClub.name.trim(),
        country: newClub.country,
        subscriptionLevel: newClub.subscriptionLevel,
        logoUrl: uploadedLogoUrl || null,
        contacts,
        isActive: true,
        deactivatedAt: null,
        createdAt: serverTimestamp(),
        integrations: { veoEnabled: false, wyscoutEnabled: false, catapultEnabled: false },
        aiSettings: {
          physioRiskTolerance: 'Medium',
          autoTaggingEnabled: false,
          predictiveSessionEnabled: false,
        },
        tenantConfig: { parentFederationId: newClub.parentFederationId || null },
      };

      const docRef = await addDoc(clubsRef, clubData);

      // 4. Opret Klubejer / Klub-Admin brugerprofil i Firestore koblet til Firebase Auth UID
      let adminCreated = false;
      const roleDisplay =
        contactAdminRole === UserRole.ClubOwner
          ? tx(lang, 'Klubejer', 'Club Owner')
          : tx(lang, 'Klub-Admin', 'Club Admin');

      if (shouldCreateAdminLogin && createdAuthUid) {
        await setDoc(doc(db, 'users', createdAuthUid), {
          authUid: createdAuthUid,
          name: primaryContact.name.trim(),
          fullName: primaryContact.name.trim(),
          email: cleanContactEmail,
          phone: primaryContact.phone.trim(),
          title:
            primaryContact.role.trim() ||
            (contactAdminRole === UserRole.ClubOwner
              ? tx(lang, 'Klubejer', 'Club Owner')
              : tx(lang, 'Klub Administrator', 'Club Administrator')),
          role: contactAdminRole,
          secondaryRoles: [],
          subscriptionLevel: newClub.subscriptionLevel,
          clubId: docRef.id,
          clubName: newClub.name.trim(),
          teamIds: [],
          teamNames: [],
          teamId: '',
          teamName: '',
          country: newClub.country,
          isActive: true,
          isDTLStaff: false,
          lastLoginAt: null,
          photoUrl: '',
          customPermissions: {},
          createdAt: serverTimestamp(),
        });
        adminCreated = true;
      }

      const successText = adminCreated
        ? adminAuthMode === 'invite'
          ? inviteSent
            ? tx(
                lang,
                `Klubben "${newClub.name}" blev oprettet, og mail til valg af adgangskode er sendt til ${roleDisplay} (${cleanContactEmail}).`,
                `Club "${newClub.name}" was created, and a password setup email was sent to ${roleDisplay} (${cleanContactEmail}).`
              )
            : tx(
                lang,
                `Klubben "${newClub.name}" og ${roleDisplay} (${cleanContactEmail}) blev oprettet, men invitationsmailen kunne ikke sendes automatisk.`,
                `Club "${newClub.name}" and ${roleDisplay} (${cleanContactEmail}) were created, but the invite email could not be sent automatically.`
              )
          : tx(
              lang,
              `Klubben "${newClub.name}" og login for ${roleDisplay} (${cleanContactEmail}) blev oprettet.`,
              `Club "${newClub.name}" and login for ${roleDisplay} (${cleanContactEmail}) were created.`
            )
        : tx(
            lang,
            `Klubben "${newClub.name}" blev oprettet.`,
            `Club "${newClub.name}" was created.`
          );

      onFeedback({
        type: 'success',
        text: successText,
      });

      setNewClub(EMPTY_CLUB_FORM);
      setPrimaryContact(EMPTY_PRIMARY_CONTACT);
      setCreateAsClubAdmin(true);
      setContactAdminRole(UserRole.ClubAdmin);
      setAdminAuthMode('invite');
      setAdminPassword('');
      setShowAdminPassword(false);
      setLogoFile(null);
      setLogoPreview(null);
      onCloseCreatePanel();
      await onRefreshData();
    } catch (error: any) {
      console.error('Error creating club:', error);
      let errorText = tx(
        lang,
        'Der skete en fejl. Kunne ikke oprette klubben.',
        'Error. Could not create club.'
      );

      if (error?.code === 'auth/email-already-in-use') {
        errorText = tx(
          lang,
          'Denne email findes allerede i Firebase Login. Brug en anden email til Klub-Administratoren.',
          'This email is already registered in Firebase Auth. Please use another email for the Club Administrator.'
        );
      } else if (error?.code === 'auth/invalid-email') {
        errorText = tx(
          lang,
          'Email-adressen på kontaktpersonen er ugyldig.',
          'The contact person email address is invalid.'
        );
      } else if (error?.code === 'auth/weak-password') {
        errorText = tx(
          lang,
          `Adgangskoden er for svag. Brug mindst ${PASSWORD_MIN_LENGTH} tegn.`,
          `The password is too weak. Use at least ${PASSWORD_MIN_LENGTH} characters.`
        );
      }

      onFeedback({
        type: 'error',
        text: errorText,
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderSortHeader = (key: ClubSortKey, label: string) => {
    const isActive = sortKey === key;
    return (
      <button
        type="button"
        onClick={() => handleSort(key)}
        className={`inline-flex items-center gap-1 uppercase tracking-wider transition-colors cursor-pointer ${
          isActive ? 'text-orange-600' : 'text-neutral-500 hover:text-neutral-900'
        }`}
      >
        <span>{label}</span>
        {isActive ? (
          sortDir === 'asc' ? (
            <ArrowUp className="w-3 h-3 text-orange-500" />
          ) : (
            <ArrowDown className="w-3 h-3 text-orange-500" />
          )
        ) : (
          <ArrowUpDown className="w-3 h-3 text-neutral-400" />
        )}
      </button>
    );
  };

  const tierFilterOptions: { id: TierFilterGroup; label: string; count: number }[] = [
    { id: 'all', label: tx(lang, 'Alle', 'All'), count: tierGroupCounts.all },
    { id: 'grassroots', label: tx(lang, 'Bredde', 'Grassroots'), count: tierGroupCounts.grassroots },
    { id: 'pro', label: tx(lang, 'Akademi / Pro', 'Academy / Pro'), count: tierGroupCounts.pro },
    { id: 'federation', label: tx(lang, 'Forbund', 'Federation'), count: tierGroupCounts.federation },
  ];

  return (
    <div className={GLOBAL_SPACING.stack}>
      {isCreatePanelOpen && canManageClubs && (
        <div className="bg-white rounded-lg border border-neutral-200 overflow-hidden">
          <div
            className={`border-b border-neutral-200 bg-neutral-50 flex items-center justify-between ${GLOBAL_SPACING.card}`}
          >
            <div>
              <span className={UI_CLASSES.label}>Multi-Tenant Hub</span>
              <h2 className="text-xs 2xl:text-sm font-black uppercase tracking-wider text-neutral-900">
                {tx(lang, 'Opret Ny Klub', 'Create New Club')}
              </h2>
            </div>
            <button
              type="button"
              onClick={onCloseCreatePanel}
              className="text-neutral-400 hover:text-neutral-900 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className={`${GLOBAL_SPACING.card} ${GLOBAL_SPACING.stack}`}>
            <div className={`grid grid-cols-1 md:grid-cols-2 ${GLOBAL_SPACING.grid}`}>
              <div className="md:col-span-2">
                <label className={UI_CLASSES.label}>{tx(lang, 'Klub Logo', 'Club Logo')}</label>
                <div className="flex items-center gap-3">
                  <div className="h-14 w-14 bg-white p-1 rounded-lg flex items-center justify-center border border-neutral-200 overflow-hidden shrink-0">
                    {logoPreview ? (
                      <img
                        src={logoPreview}
                        alt="Logo preview"
                        className="h-full w-full object-contain"
                      />
                    ) : (
                      <Shield className="w-5 h-5 text-neutral-400" />
                    )}
                  </div>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleLogoChange}
                    className="text-xs text-neutral-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border file:border-neutral-200 file:text-[10px] file:font-bold file:uppercase file:tracking-wider file:bg-white file:text-neutral-900 hover:file:border-orange-500 hover:file:text-orange-600 transition-colors cursor-pointer"
                  />
                </div>
              </div>

              <div>
                <label className={UI_CLASSES.label}>
                  {tx(lang, 'Klubnavn *', 'Club Name *')}
                </label>
                <input
                  type="text"
                  className={UI_CLASSES.input}
                  placeholder={tx(lang, 'F.eks. Esbjerg fB', 'e.g. FC Copenhagen')}
                  value={newClub.name}
                  onChange={(e) => setNewClub({ ...newClub, name: e.target.value })}
                />
              </div>

              <div>
                <label className={UI_CLASSES.label}>
                  {tx(lang, 'Landekode (Data Residency)', 'Country (Data Residency)')}
                </label>
                <select
                  className={UI_CLASSES.select}
                  value={newClub.country}
                  onChange={(e) => setNewClub({ ...newClub, country: e.target.value })}
                >
                  {countriesList.map((country) => (
                    <option key={country.code} value={country.code}>
                      {isEn ? country.en : country.da} ({country.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className={UI_CLASSES.label}>
                  {tx(lang, 'Abonnementsniveau', 'Subscription Tier')}
                </label>
                <select
                  className={UI_CLASSES.select}
                  value={newClub.subscriptionLevel}
                  onChange={(e) =>
                    setNewClub({
                      ...newClub,
                      subscriptionLevel: e.target.value as SubscriptionLevel,
                    })
                  }
                >
                  {subscriptionLevels.map((level) => (
                    <option key={level} value={level}>
                      {level}
                    </option>
                  ))}
                </select>
                <div className="mt-2 p-2 bg-neutral-50 border border-neutral-200 rounded-md flex items-start gap-1.5">
                  <Info className="w-3.5 h-3.5 text-orange-500 shrink-0 mt-0.5" />
                  <p className="text-[11px] text-neutral-600">
                    {getSubDescription(newClub.subscriptionLevel, lang)}
                  </p>
                </div>
              </div>

              <div>
                <label className={UI_CLASSES.label}>
                  {tx(
                    lang,
                    'Tilknyt Forbund (Federation ID) – Valgfrit',
                    'Attach Federation (Optional)'
                  )}
                </label>
                <select
                  className={UI_CLASSES.select}
                  value={newClub.parentFederationId}
                  onChange={(e) =>
                    setNewClub({ ...newClub, parentFederationId: e.target.value })
                  }
                >
                  <option value="">
                    {tx(lang, '-- Intet overordnet forbund --', '-- No parent federation --')}
                  </option>
                  {federationsList.map((fed) => (
                    <option key={fed.id} value={fed.id}>
                      {fed.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* PRIMÆR KONTAKTPERSON */}
            <div
              className={`bg-neutral-50 border border-neutral-200 rounded-lg space-y-3 ${GLOBAL_SPACING.card}`}
            >
              <div className="flex items-center gap-2 border-b border-neutral-200 pb-2">
                <UserCheck className="w-3.5 h-3.5 text-orange-500" />
                <div>
                  <h3 className="text-[10px] font-black uppercase tracking-wider text-neutral-900">
                    {tx(lang, 'Primær Kontaktperson i Klubben', 'Primary Club Contact')}
                  </h3>
                  <p className="text-[10px] text-neutral-500">
                    {tx(
                      lang,
                      'Hvem er DTLs hovedkontakt i klubben? Flere kontaktpersoner kan tilføjes bagefter.',
                      'Main point of contact in the club. Additional contacts can be added afterwards.'
                    )}
                  </p>
                </div>
              </div>

              <div className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 ${GLOBAL_SPACING.grid}`}>
                <div>
                  <label className={UI_CLASSES.label}>{tx(lang, 'Navn', 'Full Name')}</label>
                  <input
                    type="text"
                    name="dtl-new-club-contact-name"
                    autoComplete="off"
                    className={UI_CLASSES.input}
                    placeholder={tx(lang, 'F.eks. Søren Hansen', 'e.g. Alex Smith')}
                    value={primaryContact.name}
                    onChange={(e) =>
                      setPrimaryContact({ ...primaryContact, name: e.target.value })
                    }
                  />
                </div>
                <div>
                  <label className={UI_CLASSES.label}>
                    {tx(lang, 'Funktion / Titel', 'Title / Role')}
                  </label>
                  <input
                    type="text"
                    className={UI_CLASSES.input}
                    placeholder={tx(lang, 'F.eks. Sportschef / Formand', 'e.g. Sporting Director')}
                    value={primaryContact.role}
                    onChange={(e) =>
                      setPrimaryContact({ ...primaryContact, role: e.target.value })
                    }
                  />
                </div>
                <div>
                  <label className={UI_CLASSES.label}>{tx(lang, 'Email', 'Email')}</label>
                  <input
                    type="email"
                    name="dtl-new-club-contact-email"
                    autoComplete="off"
                    className={UI_CLASSES.input}
                    placeholder="kontakt@klub.dk"
                    value={primaryContact.email}
                    onChange={(e) =>
                      setPrimaryContact({ ...primaryContact, email: e.target.value })
                    }
                  />
                </div>
                <div>
                  <label className={UI_CLASSES.label}>{tx(lang, 'Telefon', 'Phone')}</label>
                  <input
                    type="tel"
                    className={UI_CLASSES.input}
                    placeholder="+45 12 34 56 78"
                    value={primaryContact.phone}
                    onChange={(e) =>
                      setPrimaryContact({ ...primaryContact, phone: e.target.value })
                    }
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={createAsClubAdmin}
                  onChange={(e) => setCreateAsClubAdmin(e.target.checked)}
                  className="w-3.5 h-3.5 accent-orange-500 rounded cursor-pointer"
                />
                <span className="text-xs font-bold text-neutral-800">
                  {tx(
                    lang,
                    'Opret også automatisk kontaktpersonen med klub-administrator login',
                    'Also automatically create this contact with club administrator login'
                  )}
                </span>
              </label>

              {createAsClubAdmin && (
                <div className="pt-2.5 border-t border-neutral-200 bg-white border rounded-md p-2.5 space-y-3">
                  {/* Vælg rolle: Klubejer vs. Klub-Admin */}
                  <div className="space-y-1.5">
                    <span className={UI_CLASSES.label}>
                      {tx(lang, 'Systemrolle for kontaktpersonen', 'System role for contact')}
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 bg-neutral-200/70 p-0.5 rounded-md max-w-md">
                      <button
                        type="button"
                        onClick={() => setContactAdminRole(UserRole.ClubOwner)}
                        className={`py-1.5 px-2 rounded text-[9px] font-bold uppercase tracking-wider transition-all cursor-pointer ${
                          contactAdminRole === UserRole.ClubOwner
                            ? 'bg-white text-orange-600 shadow-sm ring-1 ring-neutral-200'
                            : 'text-neutral-600 hover:text-neutral-900'
                        }`}
                      >
                        {tx(lang, 'Klubejer (Club Owner)', 'Club Owner')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setContactAdminRole(UserRole.ClubAdmin)}
                        className={`py-1.5 px-2 rounded text-[9px] font-bold uppercase tracking-wider transition-all cursor-pointer ${
                          contactAdminRole === UserRole.ClubAdmin
                            ? 'bg-white text-orange-600 shadow-sm ring-1 ring-neutral-200'
                            : 'text-neutral-600 hover:text-neutral-900'
                        }`}
                      >
                        {tx(lang, 'Klub-Admin (Administrator)', 'Club Admin')}
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className={UI_CLASSES.label}>
                      {tx(lang, 'Login & Adgangskode', 'Login & Password')}
                    </span>
                    <span className="text-[9px] font-bold uppercase tracking-wider text-orange-600">
                      {adminAuthMode === 'invite'
                        ? tx(lang, 'Online-standard', 'Online standard')
                        : tx(lang, `Min. ${PASSWORD_MIN_LENGTH} tegn`, `Min. ${PASSWORD_MIN_LENGTH} chars`)}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 bg-neutral-200/70 p-0.5 rounded-md max-w-md">
                    <button
                      type="button"
                      onClick={() => setAdminAuthMode('invite')}
                      className={`py-1.5 px-2 rounded text-[9px] font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                        adminAuthMode === 'invite'
                          ? 'bg-white text-orange-600 shadow-sm ring-1 ring-neutral-200'
                          : 'text-neutral-600 hover:text-neutral-900'
                      }`}
                    >
                      <Mail className="w-3 h-3 shrink-0" />
                      <span>{tx(lang, 'Send invitationsmail', 'Send invite email')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setAdminAuthMode('manual')}
                      className={`py-1.5 px-2 rounded text-[9px] font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                        adminAuthMode === 'manual'
                          ? 'bg-white text-orange-600 shadow-sm ring-1 ring-neutral-200'
                          : 'text-neutral-600 hover:text-neutral-900'
                      }`}
                    >
                      <KeyRound className="w-3 h-3 shrink-0" />
                      <span>{tx(lang, 'Sæt kode manuelt (Test)', 'Manual password (Test)')}</span>
                    </button>
                  </div>

                  {adminAuthMode === 'invite' ? (
                    <p className="text-[11px] text-neutral-600 leading-relaxed">
                      {tx(
                        lang,
                        'Anbefalet til rigtige klubber: Kontoen oprettes med en tilfældig sikkerhedskode i baggrunden, og kontaktpersonen modtager en mail til selv at vælge sin adgangskode.',
                        'Recommended for real clubs: The account is created with a random background secret, and the contact person receives an email to set their own password.'
                      )}
                    </p>
                  ) : (
                    <div className="space-y-2 max-w-md">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-[9px] font-bold uppercase tracking-tight text-neutral-500">
                          {tx(lang, 'Stærk Adgangskode *', 'Strong Password *')}
                        </label>
                        <button
                          type="button"
                          onClick={handleGenerateAdminPassword}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-black hover:bg-neutral-800 text-white text-[9px] font-bold uppercase tracking-wider transition-colors cursor-pointer"
                        >
                          <Sparkles className="w-2.5 h-2.5 text-orange-500" />
                          {tx(lang, 'Generer stærk kode', 'Generate strong')}
                        </button>
                      </div>

                      <div className="relative">
                        <KeyRound className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type={showAdminPassword ? 'text' : 'password'}
                          name="dtl-new-club-admin-password"
                          autoComplete="new-password"
                          className={`${UI_CLASSES.input} pl-8 pr-8 font-mono`}
                          placeholder={tx(lang, 'Min. 12 tegn (A-z + 0-9)', 'Min. 12 chars (A-z + 0-9)')}
                          value={adminPassword}
                          onChange={(e) => setAdminPassword(e.target.value)}
                        />
                        <button
                          type="button"
                          onClick={() => setShowAdminPassword((prev) => !prev)}
                          aria-label={tx(lang, 'Vis/skjul adgangskode', 'Show/hide password')}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-900 cursor-pointer"
                        >
                          {showAdminPassword ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {[
                          {
                            ok: passwordCheck.hasMinLength,
                            label: tx(lang, `${PASSWORD_MIN_LENGTH}+ tegn`, `${PASSWORD_MIN_LENGTH}+ chars`),
                          },
                          {
                            ok: passwordCheck.hasUppercase,
                            label: tx(lang, 'Stort bogstav', 'Uppercase'),
                          },
                          {
                            ok: passwordCheck.hasLowercase,
                            label: tx(lang, 'Lille bogstav', 'Lowercase'),
                          },
                          {
                            ok: passwordCheck.hasNumber,
                            label: tx(lang, 'Tal', 'Number'),
                          },
                        ].map((req) => (
                          <span
                            key={req.label}
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-tight border ${
                              req.ok
                                ? 'bg-neutral-900 border-neutral-900 text-orange-400'
                                : 'bg-white border-neutral-200 text-neutral-400'
                            }`}
                          >
                            {req.ok && <Check className="w-2.5 h-2.5" strokeWidth={3} />}
                            {req.label}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-neutral-100">
              <button
                type="button"
                onClick={onCloseCreatePanel}
                className="px-3 py-1.5 rounded-md border border-neutral-200 bg-white hover:border-neutral-900 text-neutral-900 text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer"
              >
                {tx(lang, 'Annuller', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={handleCreateClub}
                disabled={isSubmitting}
                className="px-4 py-1.5 rounded-md bg-black hover:bg-neutral-900 text-white text-[10px] font-black uppercase tracking-wider transition-colors cursor-pointer"
              >
                {isSubmitting
                  ? tx(lang, 'Opretter...', 'Creating...')
                  : tx(lang, 'Opret Klub', 'Create Club')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* KLUB-TABEL */}
      <div className="bg-white rounded-lg border border-neutral-200 overflow-hidden">
        <div
          className={`border-b border-neutral-200 bg-neutral-50 flex flex-col xl:flex-row xl:items-center justify-between gap-3 ${GLOBAL_SPACING.card}`}
        >
          <div>
            <span className={UI_CLASSES.label}>
              {tx(lang, 'Organisationer', 'Organizations')}
            </span>
            <h2 className="text-xs 2xl:text-sm font-black uppercase tracking-wider text-neutral-900">
              {tx(lang, 'Oprettede Klubber', 'Registered Clubs')} ({displayedClubs.length})
            </h2>
          </div>

          {/* ABONNEMENTS-FILTER CHIPS */}
          <div className="flex flex-wrap items-center gap-1.5">
            {tierFilterOptions.map((opt) => {
              const isSelected = tierFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTierFilter(opt.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[9px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-black border-black text-white'
                      : 'bg-white border-neutral-200 text-neutral-600 hover:border-orange-500 hover:text-orange-600'
                  }`}
                >
                  <span>{opt.label}</span>
                  <span
                    className={`px-1 rounded text-[8px] font-black ${
                      isSelected
                        ? 'bg-orange-500 text-white'
                        : 'bg-neutral-100 text-neutral-500'
                    }`}
                  >
                    {opt.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-neutral-200">
            <thead className="bg-neutral-50">
              <tr>
                <th className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold`}>
                  {renderSortHeader('name', tx(lang, 'Klub', 'Club'))}
                </th>
                <th
                  className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                >
                  {tx(lang, 'Kontaktperson', 'Contact Person')}
                </th>
                <th className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold`}>
                  {renderSortHeader('members', tx(lang, 'Omfang', 'Scope'))}
                </th>
                <th className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold`}>
                  {renderSortHeader('onboarding', tx(lang, 'Onboarding', 'Onboarding'))}
                </th>
                <th className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold`}>
                  {renderSortHeader('lastActive', tx(lang, 'Sidst aktiv', 'Last Active'))}
                </th>
                <th className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold`}>
                  {renderSortHeader('subscription', tx(lang, 'Abonnement', 'Subscription'))}
                </th>
                <th className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold`}>
                  {renderSortHeader('status', 'Status')}
                </th>
                {canManageClubs && (
                  <th
                    className={`${GLOBAL_SPACING.cell} text-right text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                  >
                    {tx(lang, 'Handling', 'Action')}
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-neutral-100">
              {displayedClubs.map((club) => {
                const contactsList: DTLClubContact[] = club.contacts || [];
                const primary =
                  contactsList.find((c) => c.isPrimary) || contactsList[0] || null;
                const metrics = clubMetricsMap.get(club.id);
                const federationId = club.tenantConfig?.parentFederationId;
                const federationName = federationId
                  ? federationNameById.get(federationId) || federationId
                  : null;
                const lastActiveLabel = formatLastActive(
                  metrics?.latestLoginMs ?? null,
                  lang
                );
                const inactiveInfo =
                  club.isActive === false
                    ? getInactiveDurationInfo(club.deactivatedAt, lang)
                    : null;
                const score = metrics?.onboardingScore ?? 0;
                const isFullyOnboarded = score === 5;

                return (
                  <tr
                    key={club.id}
                    onClick={() => onSelectClub(club.id)}
                    className="hover:bg-neutral-50 transition-colors cursor-pointer group"
                  >
                    {/* KLUB + LOGO (hvid baggrund & object-contain) + LAND/FORBUND */}
                    <td className={`${GLOBAL_SPACING.cell} whitespace-nowrap`}>
                      <div className="flex items-center gap-2.5" title={`ID: ${club.id}`}>
                        <div className="h-9 w-9 bg-white p-1 rounded-md flex items-center justify-center overflow-hidden border border-neutral-200 shrink-0">
                          {club.logoUrl ? (
                            <img
                              src={club.logoUrl}
                              alt={club.name}
                              className="h-full w-full object-contain"
                            />
                          ) : (
                            <span className="text-[10px] font-black text-neutral-500">
                              {club.name ? club.name.substring(0, 2).toUpperCase() : 'DT'}
                            </span>
                          )}
                        </div>
                        <div>
                          <div className="text-xs font-bold text-neutral-900 group-hover:text-orange-600 transition-colors">
                            {club.name}
                          </div>
                          <div className="text-[11px] text-neutral-500">
                            {getCountryName(club.country, lang)}
                            {federationName ? ` · ${federationName}` : ''}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* KONTAKTPERSON */}
                    <td className={GLOBAL_SPACING.cell}>
                      {primary ? (
                        <div>
                          <div className="text-xs font-bold text-neutral-900">
                            {primary.name}
                            {contactsList.length > 1 && (
                              <span className="ml-1.5 text-[9px] font-bold text-orange-600">
                                +{contactsList.length - 1}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-neutral-500">
                            {[primary.role, primary.email].filter(Boolean).join(' · ')}
                          </div>
                        </div>
                      ) : (
                        <span className="text-[11px] text-neutral-400">
                          {tx(lang, 'Ikke angivet', 'Not set')}
                        </span>
                      )}
                    </td>

                    {/* OMFANG: HOLD, SPILLERE & STAB */}
                    <td className={`${GLOBAL_SPACING.cell} whitespace-nowrap`}>
                      <div className="text-xs font-bold text-neutral-900">
                        {metrics?.activeTeamCount ?? 0} {tx(lang, 'hold', 'teams')}
                      </div>
                      <div className="text-[11px] text-neutral-500">
                        {metrics?.playerCount ?? 0} {tx(lang, 'spillere', 'players')} ·{' '}
                        {metrics?.staffCount ?? 0} {tx(lang, 'stab', 'staff')}
                      </div>
                    </td>

                    {/* ONBOARDING & SUNDHEDSSTATUS (5-PUNKTS BAR) */}
                    <td className={`${GLOBAL_SPACING.cell} whitespace-nowrap`}>
                      <div
                        title={metrics?.onboardingTooltip || ''}
                        className="inline-flex flex-col gap-1 min-w-[92px]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-[9px] font-black uppercase tracking-wider ${
                              isFullyOnboarded ? 'text-neutral-900' : 'text-orange-600'
                            }`}
                          >
                            {score}/5 {tx(lang, 'klar', 'ready')}
                          </span>
                        </div>
                        <div className="grid grid-cols-5 gap-0.5 w-24">
                          {[0, 1, 2, 3, 4].map((step) => (
                            <span
                              key={step}
                              className={`h-1.5 rounded-full ${
                                step < score
                                  ? isFullyOnboarded
                                    ? 'bg-neutral-900'
                                    : 'bg-orange-500'
                                  : 'bg-neutral-200'
                              }`}
                            />
                          ))}
                        </div>
                      </div>
                    </td>

                    {/* SIDST AKTIV */}
                    <td className={`${GLOBAL_SPACING.cell} whitespace-nowrap`}>
                      {lastActiveLabel ? (
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-neutral-600">
                          <Clock className="w-3 h-3 text-neutral-400 shrink-0" />
                          {lastActiveLabel}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-orange-500/40 bg-orange-50 text-[9px] font-bold uppercase tracking-wider text-orange-600">
                          {tx(lang, 'Afventer login', 'Pending login')}
                        </span>
                      )}
                    </td>

                    {/* ABONNEMENT */}
                    <td className={`${GLOBAL_SPACING.cell} whitespace-nowrap`}>
                      <span className="px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded bg-white text-neutral-900 border border-neutral-900">
                        {club.subscriptionLevel}
                      </span>
                    </td>

                    {/* STATUS + INAKTIV-TÆLLER */}
                    <td className={`${GLOBAL_SPACING.cell} whitespace-nowrap`}>
                      <div className="flex flex-col items-start gap-1">
                        <span
                          className={`px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded ${getStatusBadge(
                            club.isActive
                          )}`}
                        >
                          {club.isActive !== false
                            ? tx(lang, 'Aktiv', 'Active')
                            : tx(lang, 'Inaktiv', 'Inactive')}
                        </span>
                        {inactiveInfo && (
                          <span
                            className={`text-[10px] leading-none ${
                              inactiveInfo.isStale
                                ? 'font-bold text-orange-600'
                                : 'text-neutral-400'
                            }`}
                          >
                            {inactiveInfo.label}
                          </span>
                        )}
                      </div>
                    </td>

                    {/* HANDLING */}
                    {canManageClubs && (
                      <td
                        className={`${GLOBAL_SPACING.cell} whitespace-nowrap text-right`}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-2">
                          {club.isActive !== false ? (
                            <button
                              type="button"
                              onClick={() =>
                                onDeleteConfirm({
                                  type: 'club',
                                  id: club.id,
                                  name: club.name,
                                  mode: 'soft',
                                })
                              }
                              className="px-2 py-1 rounded-md border border-neutral-200 bg-white text-[9px] font-bold uppercase tracking-wider text-neutral-500 hover:border-orange-500 hover:text-orange-600 transition-colors cursor-pointer"
                            >
                              {tx(lang, 'Deaktiver', 'Deactivate')}
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => onRestoreClub(club.id)}
                                className="px-2 py-1 rounded-md bg-neutral-900 text-white text-[9px] font-bold uppercase tracking-wider hover:bg-orange-500 transition-colors cursor-pointer"
                              >
                                {tx(lang, 'Gendan', 'Restore')}
                              </button>
                              {canDeletePermanently && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onDeleteConfirm({
                                      type: 'club',
                                      id: club.id,
                                      name: club.name,
                                      mode: 'permanent',
                                    })
                                  }
                                  title={tx(
                                    lang,
                                    'Slet klub permanent',
                                    'Delete club permanently'
                                  )}
                                  aria-label={tx(
                                    lang,
                                    'Slet klub permanent',
                                    'Delete club permanently'
                                  )}
                                  className="inline-flex items-center justify-center p-1 rounded-md border border-neutral-200 bg-white text-neutral-400 hover:border-orange-500 hover:bg-orange-500 hover:text-white transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
              {displayedClubs.length === 0 && (
                <tr>
                  <td
                    colSpan={canManageClubs ? 8 : 7}
                    className={`${GLOBAL_SPACING.cell} text-center text-xs text-neutral-400`}
                  >
                    {tx(lang, 'Ingen klubber fundet.', 'No clubs found.')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}