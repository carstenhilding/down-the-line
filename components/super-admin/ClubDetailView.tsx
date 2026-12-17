// components/super-admin/ClubDetailView.tsx
'use client';

import React, { useState, useEffect } from 'react';
import {
  ArrowLeft,
  Plus,
  Camera,
  User as UserIcon,
  Zap,
  X,
  ChevronUp,
  ChevronDown,
  Mail,
  Phone,
  Star,
  Trash2,
  UserCheck,
  KeyRound,
  Eye,
  EyeOff,
  Sparkles,
  Check,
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
import {
  collection,
  addDoc,
  doc,
  setDoc,
  updateDoc,
  writeBatch,
  serverTimestamp,
} from 'firebase/firestore';
import {
  GLOBAL_SPACING,
  UI_CLASSES,
  EMPTY_TEAM_FORM,
  EMPTY_USER_FORM,
  subscriptionLevels,
  ageGroupsList,
  clubUserRoles,
  countriesList,
  DeleteConfirmState,
  FeedbackMessage,
  tx,
  getRoleLabel,
  getCountryName,
  getStatusBadge,
  uploadUserPhoto,
} from './superAdminConfig';

interface ClubDetailViewProps {
  club: DTLClub;
  teams: DTLTeam[];
  clubUsers: DTLUser[];
  lang: string;
  canManageClubs: boolean;
  canManageUsers: boolean;
  canManageSubscription: boolean;
  onBack: () => void;
  onSelectProfileUser: (user: DTLUser) => void;
  onDeleteConfirm: (target: NonNullable<DeleteConfirmState>) => void;
  onRestoreItem: (type: 'team' | 'user', id: string) => void;
  onFeedback: (msg: FeedbackMessage | null) => void;
  onRefreshData: () => Promise<void>;
}

const QUICK_TEAM_PRESETS = [
  {
    id: 'academy',
    labelDa: 'Akademi (U13–Senior)',
    labelEn: 'Academy (U13–Senior)',
    groups: ['Senior', 'U19', 'U17', 'U15', 'U14', 'U13'],
  },
  {
    id: 'youth',
    labelDa: 'Ungdom (U13–U19)',
    labelEn: 'Youth (U13–U19)',
    groups: ['U19', 'U17', 'U16', 'U15', 'U14', 'U13'],
  },
  {
    id: 'kids',
    labelDa: 'Børneklub (U5–U12)',
    labelEn: 'Kids (U5–U12)',
    groups: ['U12', 'U11', 'U10', 'U9', 'U8', 'U7', 'U6', 'U5'],
  },
];

const EMPTY_CONTACT_FORM = {
  name: '',
  role: '',
  email: '',
  phone: '',
  isPrimary: false,
  alsoCreateAdmin: false,
};

const sortTeams = (list: DTLTeam[]): DTLTeam[] => {
  return [...list].sort((a, b) => {
    const hasOrderA = typeof a.sortOrder === 'number';
    const hasOrderB = typeof b.sortOrder === 'number';

    if (hasOrderA && hasOrderB) {
      return (a.sortOrder as number) - (b.sortOrder as number);
    }
    if (hasOrderA) return -1;
    if (hasOrderB) return 1;

    const idxA = ageGroupsList.indexOf(a.ageGroup);
    const idxB = ageGroupsList.indexOf(b.ageGroup);
    const normA = idxA === -1 ? 999 : idxA;
    const normB = idxB === -1 ? 999 : idxB;
    if (normA !== normB) return normA - normB;

    return (a.name || '').localeCompare(b.name || '');
  });
};

export default function ClubDetailView({
  club,
  teams,
  clubUsers,
  lang,
  canManageClubs,
  canManageUsers,
  canManageSubscription,
  onBack,
  onSelectProfileUser,
  onDeleteConfirm,
  onRestoreItem,
  onFeedback,
  onRefreshData,
}: ClubDetailViewProps) {
  const isEn = lang === 'en';

  // Abonnements-skift på klubben (opdaterer både klub + alle tilknyttede brugere)
  const [selectedSubscription, setSelectedSubscription] = useState<SubscriptionLevel>(
    club.subscriptionLevel
  );
  const [isUpdatingSubscription, setIsUpdatingSubscription] = useState(false);

  useEffect(() => {
    setSelectedSubscription(club.subscriptionLevel);
  }, [club.subscriptionLevel]);

  const handleUpdateClubSubscription = async () => {
    if (
      !canManageSubscription ||
      selectedSubscription === club.subscriptionLevel ||
      isUpdatingSubscription
    ) {
      return;
    }

    setIsUpdatingSubscription(true);
    onFeedback(null);

    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'clubs', club.id), {
        subscriptionLevel: selectedSubscription,
        updatedAt: serverTimestamp(),
      });

      clubUsers.forEach((u) => {
        batch.update(doc(db, 'users', u.id), {
          subscriptionLevel: selectedSubscription,
          updatedAt: serverTimestamp(),
        });
      });

      await batch.commit();

      onFeedback({
        type: 'success',
        text: tx(
          lang,
          `Abonnementet for ${club.name} blev ændret til ${selectedSubscription} (${clubUsers.length} tilknyttede brugere opdateret).`,
          `Subscription for ${club.name} was updated to ${selectedSubscription} (${clubUsers.length} linked users updated).`
        ),
      });
      await onRefreshData();
    } catch (error) {
      console.error('Error updating club subscription:', error);
      setSelectedSubscription(club.subscriptionLevel);
      onFeedback({
        type: 'error',
        text: tx(
          lang,
          'Kunne ikke opdatere klubbens abonnement. Prøv igen.',
          'Could not update club subscription. Please try again.'
        ),
      });
    } finally {
      setIsUpdatingSubscription(false);
    }
  };

  // Kontaktpersoner på klubben
  const [contacts, setContacts] = useState<DTLClubContact[]>(() => club.contacts || []);
  const [isAddContactOpen, setIsAddContactOpen] = useState(false);
  const [newContact, setNewContact] = useState(EMPTY_CONTACT_FORM);
  const [contactAuthMode, setContactAuthMode] = useState<'invite' | 'manual'>('invite');
  const [contactAdminPassword, setContactAdminPassword] = useState('');
  const [showContactAdminPassword, setShowContactAdminPassword] = useState(false);

  useEffect(() => {
    setContacts(club.contacts || []);
  }, [club.contacts]);

  // Sorteret liste over hold
  const [orderedTeams, setOrderedTeams] = useState<DTLTeam[]>(() => sortTeams(teams));
  const [isReordering, setIsReordering] = useState(false);

  useEffect(() => {
    setOrderedTeams(sortTeams(teams));
  }, [teams]);

  // Enkelt hold-formular
  const [newTeam, setNewTeam] = useState(EMPTY_TEAM_FORM);

  // Hurtig hold-opretter states
  const [isQuickTeamOpen, setIsQuickTeamOpen] = useState(false);
  const [quickAgeGroups, setQuickAgeGroups] = useState<string[]>([]);
  const [quickGender, setQuickGender] = useState<'Male' | 'Female' | 'Mixed'>('Male');
  const [quickLevel, setQuickLevel] = useState('Bredde');
  const [quickSuffix, setQuickSuffix] = useState('');

  // Klub-bruger states
  const [newUser, setNewUser] = useState(EMPTY_USER_FORM);
  const [userAuthMode, setUserAuthMode] = useState<'invite' | 'manual'>('invite');
  const [userPassword, setUserPassword] = useState('');
  const [showUserPassword, setShowUserPassword] = useState(false);
  const [userPhotoFile, setUserPhotoFile] = useState<File | null>(null);
  const [userPhotoPreview, setUserPhotoPreview] = useState<string | null>(null);
  const [showAddressFields, setShowAddressFields] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Luk redigeringspaneler automatisk hvis rettigheder ændres (f.eks. i Developer Tools)
  useEffect(() => {
    if (!canManageClubs && isAddContactOpen) {
      setIsAddContactOpen(false);
    }
  }, [canManageClubs, isAddContactOpen]);

  useEffect(() => {
    if (!canManageUsers && isQuickTeamOpen) {
      setIsQuickTeamOpen(false);
    }
  }, [canManageUsers, isQuickTeamOpen]);

  const contactPasswordCheck = validateStrongPassword(contactAdminPassword);
  const userPasswordCheck = validateStrongPassword(userPassword);

  const handleGenerateContactPassword = () => {
    setContactAdminPassword(generateStrongPassword(16));
    setShowContactAdminPassword(true);
  };

  const handleGenerateUserPassword = () => {
    setUserPassword(generateStrongPassword(16));
    setShowUserPassword(true);
  };

  const getAuthErrorText = (error: any, fallbackDa: string, fallbackEn: string) => {
    if (error?.code === 'auth/email-already-in-use') {
      return tx(
        lang,
        'Denne email findes allerede i Firebase Login. Brug en anden email.',
        'This email is already registered in Firebase Auth. Please use another email.'
      );
    }
    if (error?.code === 'auth/invalid-email') {
      return tx(lang, 'Email-adressen er ugyldig.', 'The email address is invalid.');
    }
    if (error?.code === 'auth/weak-password') {
      return tx(
        lang,
        `Adgangskoden er for svag. Brug mindst ${PASSWORD_MIN_LENGTH} tegn.`,
        `The password is too weak. Use at least ${PASSWORD_MIN_LENGTH} characters.`
      );
    }
    return tx(lang, fallbackDa, fallbackEn);
  };

  // --- KONTAKTPERSONER HANDLERS ---
  const handleAddContact = async () => {
    if (!canManageClubs) return;

    if (!newContact.name.trim() || !newContact.email.trim()) {
      onFeedback({
        type: 'error',
        text: tx(
          lang,
          'Navn og email er påkrævet for en kontaktperson.',
          'Name and email are required for a contact person.'
        ),
      });
      return;
    }

    if (
      newContact.alsoCreateAdmin &&
      contactAuthMode === 'manual' &&
      !contactPasswordCheck.isValid
    ) {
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
      const cleanEmail = newContact.email.trim().toLowerCase();

      // 1. Opret Firebase Auth login først hvis kontaktpersonen også skal være Klub-Admin
      let createdAuthUid: string | null = null;
      let inviteSent = false;

      if (newContact.alsoCreateAdmin) {
        if (contactAuthMode === 'invite') {
          const inviteResult = await inviteAuthUserAsAdmin(cleanEmail);
          createdAuthUid = inviteResult.uid;
          inviteSent = inviteResult.inviteSent;
        } else {
          const manualResult = await createAuthUserAsAdmin(
            cleanEmail,
            contactAdminPassword.trim()
          );
          createdAuthUid = manualResult.uid;
        }
      }

      const makePrimary = contacts.length === 0 || newContact.isPrimary;
      const entry: DTLClubContact = {
        id: `contact_${Date.now()}`,
        name: newContact.name.trim(),
        role:
          newContact.role.trim() ||
          tx(lang, 'Kontaktperson', 'Contact Person'),
        email: cleanEmail,
        phone: newContact.phone.trim(),
        isPrimary: makePrimary,
      };

      const updatedContacts = [
        ...contacts.map((c) => (makePrimary ? { ...c, isPrimary: false } : c)),
        entry,
      ];

      await updateDoc(doc(db, 'clubs', club.id), { contacts: updatedContacts });
      setContacts(updatedContacts);

      if (newContact.alsoCreateAdmin && createdAuthUid) {
        await setDoc(doc(db, 'users', createdAuthUid), {
          authUid: createdAuthUid,
          name: entry.name,
          fullName: entry.name,
          email: cleanEmail,
          phone: entry.phone || '',
          title: entry.role,
          role: UserRole.ClubAdmin,
          secondaryRoles: [],
          subscriptionLevel: club.subscriptionLevel,
          clubId: club.id,
          clubName: club.name,
          country: club.country,
          isActive: true,
          isDTLStaff: false,
          photoUrl: '',
          customPermissions: {},
          createdAt: serverTimestamp(),
        });
      }

      const successText = newContact.alsoCreateAdmin
        ? contactAuthMode === 'invite'
          ? inviteSent
            ? tx(
                lang,
                `Kontaktperson "${entry.name}" blev tilføjet som Klub-Admin, og mail til valg af adgangskode er sendt til ${cleanEmail}.`,
                `Contact "${entry.name}" was added as Club Admin, and a password setup email was sent to ${cleanEmail}.`
              )
            : tx(
                lang,
                `Kontaktperson "${entry.name}" blev tilføjet som Klub-Admin (${cleanEmail}), men invitationsmailen kunne ikke sendes automatisk.`,
                `Contact "${entry.name}" was added as Club Admin (${cleanEmail}), but the invite email could not be sent automatically.`
              )
          : tx(
              lang,
              `Kontaktperson "${entry.name}" blev tilføjet og oprettet som Klub-Admin med login (${cleanEmail}).`,
              `Contact "${entry.name}" was added and created as Club Admin with login (${cleanEmail}).`
            )
        : tx(
            lang,
            `Kontaktperson "${entry.name}" blev tilføjet til ${club.name}.`,
            `Contact "${entry.name}" was added to ${club.name}.`
          );

      onFeedback({
        type: 'success',
        text: successText,
      });

      setNewContact(EMPTY_CONTACT_FORM);
      setContactAuthMode('invite');
      setContactAdminPassword('');
      setShowContactAdminPassword(false);
      setIsAddContactOpen(false);
      await onRefreshData();
    } catch (error: any) {
      console.error('Error adding club contact:', error);
      onFeedback({
        type: 'error',
        text: getAuthErrorText(
          error,
          'Kunne ikke gemme kontaktpersonen.',
          'Could not save contact person.'
        ),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSetPrimaryContact = async (contactId: string) => {
    if (!canManageClubs) return;

    const updatedContacts = contacts.map((c) => ({
      ...c,
      isPrimary: c.id === contactId,
    }));
    setContacts(updatedContacts);

    try {
      await updateDoc(doc(db, 'clubs', club.id), { contacts: updatedContacts });
      await onRefreshData();
    } catch (error) {
      console.error('Error updating primary contact:', error);
      setContacts(club.contacts || []);
      onFeedback({
        type: 'error',
        text: tx(
          lang,
          'Kunne ikke ændre primær kontaktperson.',
          'Could not update primary contact.'
        ),
      });
    }
  };

  const handleRemoveContact = async (contactId: string) => {
    if (!canManageClubs) return;

    const remaining = contacts.filter((c) => c.id !== contactId);
    if (remaining.length > 0 && !remaining.some((c) => c.isPrimary)) {
      remaining[0] = { ...remaining[0], isPrimary: true };
    }
    setContacts(remaining);

    try {
      await updateDoc(doc(db, 'clubs', club.id), { contacts: remaining });
      onFeedback({
        type: 'success',
        text: tx(lang, 'Kontaktpersonen blev fjernet.', 'Contact person was removed.'),
      });
      await onRefreshData();
    } catch (error) {
      console.error('Error removing club contact:', error);
      setContacts(club.contacts || []);
      onFeedback({
        type: 'error',
        text: tx(
          lang,
          'Kunne ikke fjerne kontaktpersonen.',
          'Could not remove contact person.'
        ),
      });
    }
  };

  // --- HOLD HANDLERS ---
  const toggleQuickAgeGroup = (group: string) => {
    setQuickAgeGroups((prev) =>
      prev.includes(group) ? prev.filter((g) => g !== group) : [...prev, group]
    );
  };

  const buildQuickTeamName = (ageGroup: string) => {
    const cleanSuffix = quickSuffix.trim();
    return cleanSuffix ? `${ageGroup} ${cleanSuffix}` : ageGroup;
  };

  const handleMoveTeam = async (index: number, direction: 'up' | 'down') => {
    if (!canManageUsers) return;

    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= orderedTeams.length || isReordering) return;

    const updated = [...orderedTeams];
    const [moved] = updated.splice(index, 1);
    updated.splice(targetIndex, 0, moved);

    const withOrder = updated.map((team, idx) => ({
      ...team,
      sortOrder: idx,
    }));

    setOrderedTeams(withOrder);
    setIsReordering(true);

    try {
      const batch = writeBatch(db);
      withOrder.forEach((team, idx) => {
        batch.update(doc(db, 'teams', team.id), { sortOrder: idx });
      });
      await batch.commit();
      await onRefreshData();
    } catch (error) {
      console.error('Error saving team order:', error);
      setOrderedTeams(sortTeams(teams));
      onFeedback({
        type: 'error',
        text: tx(
          lang,
          'Kunne ikke gemme rækkefølgen for holdene.',
          'Could not save the team order.'
        ),
      });
    } finally {
      setIsReordering(false);
    }
  };

  const handleQuickCreateTeams = async () => {
    if (!canManageUsers) return;

    if (quickAgeGroups.length === 0) {
      onFeedback({
        type: 'error',
        text: tx(lang, 'Vælg mindst én årgang først.', 'Select at least one age group first.'),
      });
      return;
    }

    setIsSubmitting(true);
    onFeedback(null);

    try {
      const existingNames = new Set(
        orderedTeams.map((t) => (t.name || '').trim().toLowerCase())
      );

      const orderedGroups = ageGroupsList.filter((g) => quickAgeGroups.includes(g));
      const teamsCol = collection(db, 'teams');
      const batch = writeBatch(db);

      let createdCount = 0;
      let skippedCount = 0;
      const baseOrder = orderedTeams.length;

      orderedGroups.forEach((ageGroup) => {
        const teamName = buildQuickTeamName(ageGroup);
        if (existingNames.has(teamName.toLowerCase())) {
          skippedCount += 1;
          return;
        }
        const newRef = doc(teamsCol);
        batch.set(newRef, {
          name: teamName,
          ageGroup,
          gender: quickGender,
          level: quickLevel,
          clubId: club.id,
          sortOrder: baseOrder + createdCount,
          isActive: true,
          createdAt: serverTimestamp(),
        });
        createdCount += 1;
      });

      if (createdCount === 0) {
        onFeedback({
          type: 'error',
          text: tx(
            lang,
            'Alle valgte hold findes allerede i klubben.',
            'All selected teams already exist in this club.'
          ),
        });
        setIsSubmitting(false);
        return;
      }

      await batch.commit();

      const skippedTextDa =
        skippedCount > 0 ? ` (${skippedCount} sprunget over, da de allerede findes)` : '';
      const skippedTextEn =
        skippedCount > 0 ? ` (${skippedCount} skipped as they already exist)` : '';

      onFeedback({
        type: 'success',
        text: tx(
          lang,
          `${createdCount} hold blev oprettet i ${club.name}${skippedTextDa}.`,
          `${createdCount} teams were created in ${club.name}${skippedTextEn}.`
        ),
      });

      setQuickAgeGroups([]);
      setQuickSuffix('');
      setIsQuickTeamOpen(false);
      await onRefreshData();
    } catch (error) {
      console.error('Error quick-creating teams:', error);
      onFeedback({
        type: 'error',
        text: tx(
          lang,
          'Der skete en fejl under hurtig-oprettelse af hold.',
          'An error occurred while quick-creating teams.'
        ),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUserPhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setUserPhotoFile(file);
      setUserPhotoPreview(URL.createObjectURL(file));
    }
  };

  const handleCreateTeam = async () => {
    if (!canManageUsers) return;

    if (!newTeam.name.trim()) {
      onFeedback({
        type: 'error',
        text: tx(lang, 'Holdnavn er påkrævet.', 'Team name is required.'),
      });
      return;
    }

    setIsSubmitting(true);
    onFeedback(null);

    try {
      const teamsRef = collection(db, 'teams');
      await addDoc(teamsRef, {
        name: newTeam.name.trim(),
        ageGroup: newTeam.ageGroup,
        gender: newTeam.gender,
        level: newTeam.level,
        clubId: club.id,
        sortOrder: orderedTeams.length,
        isActive: true,
        createdAt: serverTimestamp(),
      });

      onFeedback({
        type: 'success',
        text: tx(
          lang,
          `Holdet "${newTeam.name}" blev oprettet under klubben.`,
          `Team "${newTeam.name}" was created under the club.`
        ),
      });
      setNewTeam(EMPTY_TEAM_FORM);
      await onRefreshData();
    } catch (error) {
      console.error('Error creating team:', error);
      onFeedback({
        type: 'error',
        text: tx(
          lang,
          'Der skete en fejl. Kunne ikke oprette holdet.',
          'Error. Could not create team.'
        ),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateClubUser = async () => {
    if (!canManageUsers) return;

    if (!newUser.name.trim() || !newUser.email.trim()) {
      onFeedback({
        type: 'error',
        text: tx(lang, 'Navn og email er påkrævet.', 'Name and email are required.'),
      });
      return;
    }

    if (userAuthMode === 'manual' && !userPasswordCheck.isValid) {
      onFeedback({
        type: 'error',
        text: tx(
          lang,
          `Adgangskoden skal være mindst ${PASSWORD_MIN_LENGTH} tegn og indeholde store bogstaver, små bogstaver og tal.`,
          `Password must be at least ${PASSWORD_MIN_LENGTH} characters and include uppercase, lowercase, and numbers.`
        ),
      });
      return;
    }

    setIsSubmitting(true);
    onFeedback(null);

    try {
      const cleanEmail = newUser.email.trim().toLowerCase();

      // 1. Opret rigtigt Firebase Auth login (invitation eller stærk manuel kode) uden at logge Super Admin ud
      let createdUid = '';
      let inviteSent = false;

      if (userAuthMode === 'invite') {
        const inviteResult = await inviteAuthUserAsAdmin(cleanEmail);
        createdUid = inviteResult.uid;
        inviteSent = inviteResult.inviteSent;
      } else {
        const manualResult = await createAuthUserAsAdmin(cleanEmail, userPassword.trim());
        createdUid = manualResult.uid;
      }

      // 2. Upload evt. profilbillede
      let uploadedPhotoUrl = '';
      if (userPhotoFile) {
        uploadedPhotoUrl = await uploadUserPhoto(userPhotoFile);
      }

      // 3. Gem brugerprofilen i Firestore under samme UID
      await setDoc(doc(db, 'users', createdUid), {
        authUid: createdUid,
        name: newUser.name.trim(),
        fullName: newUser.name.trim(),
        email: cleanEmail,
        title: newUser.title.trim(),
        role: newUser.primaryRole,
        secondaryRoles: newUser.secondaryRoles,
        subscriptionLevel: club.subscriptionLevel,
        clubId: club.id,
        clubName: club.name,
        isActive: true,
        isDTLStaff: false,
        photoUrl: uploadedPhotoUrl,
        phone: newUser.phone.trim(),
        birthDate: newUser.birthDate,
        address: newUser.address.trim(),
        postalCode: newUser.postalCode.trim(),
        city: newUser.city.trim(),
        country: newUser.country,
        customPermissions: {},
        createdAt: serverTimestamp(),
      });

      const successText =
        userAuthMode === 'invite'
          ? inviteSent
            ? tx(
                lang,
                `Brugeren "${newUser.name}" blev oprettet, og mail til valg af adgangskode er sendt til ${cleanEmail}.`,
                `User "${newUser.name}" was created, and a password setup email was sent to ${cleanEmail}.`
              )
            : tx(
                lang,
                `Brugeren "${newUser.name}" blev oprettet (${cleanEmail}), men invitationsmailen kunne ikke sendes automatisk.`,
                `User "${newUser.name}" was created (${cleanEmail}), but the invite email could not be sent automatically.`
              )
          : tx(
              lang,
              `Brugeren "${newUser.name}" blev oprettet med login (${cleanEmail}).`,
              `User "${newUser.name}" was created with login (${cleanEmail}).`
            );

      onFeedback({
        type: 'success',
        text: successText,
      });

      setNewUser(EMPTY_USER_FORM);
      setUserAuthMode('invite');
      setUserPassword('');
      setShowUserPassword(false);
      setUserPhotoFile(null);
      setUserPhotoPreview(null);
      setShowAddressFields(false);
      await onRefreshData();
    } catch (error: any) {
      console.error('Error creating club user:', error);
      onFeedback({
        type: 'error',
        text: getAuthErrorText(
          error,
          'Der skete en fejl. Kunne ikke oprette brugeren.',
          'Error. Could not create user.'
        ),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderAvatar = (name?: string, photoUrl?: string) => {
    const initials = (name || 'D').trim().substring(0, 2).toUpperCase();
    return (
      <div className="w-8 h-8 rounded-md flex items-center justify-center font-black text-[10px] shrink-0 overflow-hidden bg-neutral-100 text-neutral-900 border border-neutral-200">
        {photoUrl ? (
          <img src={photoUrl} alt={name || 'User'} className="w-full h-full object-cover" />
        ) : (
          initials
        )}
      </div>
    );
  };

  const renderPasswordRequirements = (check: ReturnType<typeof validateStrongPassword>) => (
    <div className="flex flex-wrap gap-1.5">
      {[
        {
          ok: check.hasMinLength,
          label: tx(lang, `${PASSWORD_MIN_LENGTH}+ tegn`, `${PASSWORD_MIN_LENGTH}+ chars`),
        },
        {
          ok: check.hasUppercase,
          label: tx(lang, 'Stort bogstav', 'Uppercase'),
        },
        {
          ok: check.hasLowercase,
          label: tx(lang, 'Lille bogstav', 'Lowercase'),
        },
        {
          ok: check.hasNumber,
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
  );

  const orderedQuickPreview = ageGroupsList
    .filter((g) => quickAgeGroups.includes(g))
    .map(buildQuickTeamName);

  const sortedContacts = [...contacts].sort(
    (a, b) => Number(!!b.isPrimary) - Number(!!a.isPrimary)
  );

  return (
    <div className={GLOBAL_SPACING.stack}>
      <div>
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-[10px] 2xl:text-xs font-bold uppercase tracking-wider text-neutral-500 hover:text-orange-600 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          {tx(lang, 'Tilbage til alle klubber', 'Back to all clubs')}
        </button>
      </div>

      {/* KLUB HEADER KORT */}
      <div
        className={`bg-white rounded-lg border border-neutral-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 ${GLOBAL_SPACING.card}`}
      >
        <div className="flex items-center gap-3">
          <div className="h-12 w-12 bg-neutral-100 rounded-lg flex items-center justify-center overflow-hidden border border-neutral-200 shrink-0">
            {club.logoUrl ? (
              <img src={club.logoUrl} alt={club.name} className="h-full w-full object-cover" />
            ) : (
              <span className="text-sm font-black text-neutral-500">
                {club.name ? club.name.substring(0, 2).toUpperCase() : 'DT'}
              </span>
            )}
          </div>
          <div>
            <h2 className="text-sm 2xl:text-base font-black uppercase tracking-wider text-neutral-900">
              {club.name}
            </h2>
            <p className="text-[11px] text-neutral-500">
              ID: <span className="font-mono text-neutral-700">{club.id}</span> ·{' '}
              {tx(lang, 'Land', 'Country')}: {getCountryName(club.country, lang)}
            </p>
          </div>
        </div>

        {canManageSubscription ? (
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-start sm:justify-end">
            <div className="flex items-center gap-2">
              <span className="text-[9px] font-bold uppercase tracking-wider text-neutral-500">
                {tx(lang, 'Abonnement:', 'Subscription:')}
              </span>
              <select
                value={selectedSubscription}
                onChange={(e) => setSelectedSubscription(e.target.value as SubscriptionLevel)}
                disabled={isUpdatingSubscription}
                aria-label={tx(lang, 'Vælg abonnement', 'Select subscription')}
                className="px-2.5 py-1 text-[10px] font-black uppercase tracking-wider rounded bg-neutral-900 text-orange-500 border border-orange-500/30 focus:outline-none focus:border-orange-500 cursor-pointer disabled:opacity-50"
              >
                {subscriptionLevels.map((level) => (
                  <option key={level} value={level} className="bg-neutral-900 text-white">
                    {level}
                  </option>
                ))}
              </select>
            </div>
            {selectedSubscription !== club.subscriptionLevel && (
              <button
                type="button"
                onClick={handleUpdateClubSubscription}
                disabled={isUpdatingSubscription}
                className="px-3 py-1 rounded bg-orange-500 hover:bg-orange-600 text-white text-[10px] font-black uppercase tracking-wider transition-colors disabled:opacity-50 cursor-pointer"
              >
                {isUpdatingSubscription
                  ? tx(lang, 'Gemmer...', 'Saving...')
                  : tx(lang, 'Gem skift', 'Save change')}
              </button>
            )}
          </div>
        ) : (
          <span className="px-2.5 py-1 text-[9px] font-black uppercase tracking-wider rounded bg-neutral-900 text-orange-500 border border-orange-500/30">
            {club.subscriptionLevel}
          </span>
        )}
      </div>

      {/* KLUBBENS KONTAKTPERSONER */}
      <div className="bg-white rounded-lg border border-neutral-200 overflow-hidden">
        <div
          className={`border-b border-neutral-200 bg-neutral-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${GLOBAL_SPACING.card}`}
        >
          <div>
            <span className={UI_CLASSES.label}>
              {tx(lang, 'Klub-relation & Kontakt', 'Club Relationship & Contacts')}
            </span>
            <h3 className="text-xs font-black uppercase tracking-wider text-neutral-900">
              {tx(lang, 'Kontaktpersoner', 'Contact Persons')} ({sortedContacts.length})
            </h3>
          </div>
          {canManageClubs && (
            <button
              type="button"
              onClick={() => setIsAddContactOpen((prev) => !prev)}
              className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-neutral-200 bg-white hover:border-orange-500 hover:text-orange-600 text-[10px] font-black uppercase tracking-wider text-neutral-900 transition-colors cursor-pointer"
            >
              {isAddContactOpen ? (
                <X className="w-3.5 h-3.5 text-orange-500" />
              ) : (
                <Plus className="w-3.5 h-3.5 text-orange-500" strokeWidth={3} />
              )}
              <span>
                {isAddContactOpen
                  ? tx(lang, 'Luk', 'Close')
                  : tx(lang, 'Tilføj kontaktperson', 'Add Contact Person')}
              </span>
            </button>
          )}
        </div>

        {/* TILFØJ KONTAKTPERSON FORMULAR */}
        {isAddContactOpen && canManageClubs && (
          <div
            className={`border-b border-neutral-200 bg-neutral-50 space-y-3 ${GLOBAL_SPACING.card}`}
          >
            <div className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 ${GLOBAL_SPACING.grid}`}>
              <div>
                <label className={UI_CLASSES.label}>{tx(lang, 'Navn *', 'Name *')}</label>
                <input
                  type="text"
                  name="dtl-club-contact-name"
                  autoComplete="off"
                  className={UI_CLASSES.input}
                  placeholder={tx(lang, 'Fulde navn', 'Full name')}
                  value={newContact.name}
                  onChange={(e) => setNewContact({ ...newContact, name: e.target.value })}
                />
              </div>
              <div>
                <label className={UI_CLASSES.label}>
                  {tx(lang, 'Funktion / Titel', 'Title / Role')}
                </label>
                <input
                  type="text"
                  className={UI_CLASSES.input}
                  placeholder={tx(lang, 'F.eks. Sportschef', 'e.g. Sporting Director')}
                  value={newContact.role}
                  onChange={(e) => setNewContact({ ...newContact, role: e.target.value })}
                />
              </div>
              <div>
                <label className={UI_CLASSES.label}>{tx(lang, 'Email *', 'Email *')}</label>
                <input
                  type="email"
                  name="dtl-club-contact-email"
                  autoComplete="off"
                  className={UI_CLASSES.input}
                  placeholder="kontakt@klub.dk"
                  value={newContact.email}
                  onChange={(e) => setNewContact({ ...newContact, email: e.target.value })}
                />
              </div>
              <div>
                <label className={UI_CLASSES.label}>{tx(lang, 'Telefon', 'Phone')}</label>
                <input
                  type="tel"
                  className={UI_CLASSES.input}
                  placeholder="+45 12 34 56 78"
                  value={newContact.phone}
                  onChange={(e) => setNewContact({ ...newContact, phone: e.target.value })}
                />
              </div>
            </div>

            {newContact.alsoCreateAdmin && (
              <div className="bg-white border border-neutral-200 rounded-md p-2.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className={UI_CLASSES.label}>
                    {tx(lang, 'Login & Adgangskode til Klub-Admin', 'Club Admin Login & Password')}
                  </span>
                  <span className="text-[9px] font-bold uppercase tracking-wider text-orange-600">
                    {contactAuthMode === 'invite'
                      ? tx(lang, 'Online-standard', 'Online standard')
                      : tx(
                          lang,
                          `Min. ${PASSWORD_MIN_LENGTH} tegn`,
                          `Min. ${PASSWORD_MIN_LENGTH} chars`
                        )}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 bg-neutral-200/70 p-0.5 rounded-md max-w-md">
                  <button
                    type="button"
                    onClick={() => setContactAuthMode('invite')}
                    className={`py-1.5 px-2 rounded text-[9px] font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                      contactAuthMode === 'invite'
                        ? 'bg-white text-orange-600 shadow-sm ring-1 ring-neutral-200'
                        : 'text-neutral-600 hover:text-neutral-900'
                    }`}
                  >
                    <Mail className="w-3 h-3 shrink-0" />
                    <span>{tx(lang, 'Send invitationsmail', 'Send invite email')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setContactAuthMode('manual')}
                    className={`py-1.5 px-2 rounded text-[9px] font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                      contactAuthMode === 'manual'
                        ? 'bg-white text-orange-600 shadow-sm ring-1 ring-neutral-200'
                        : 'text-neutral-600 hover:text-neutral-900'
                    }`}
                  >
                    <KeyRound className="w-3 h-3 shrink-0" />
                    <span>{tx(lang, 'Sæt kode manuelt (Test)', 'Manual password (Test)')}</span>
                  </button>
                </div>

                {contactAuthMode === 'invite' ? (
                  <p className="text-[11px] text-neutral-600 leading-relaxed">
                    {tx(
                      lang,
                      'Anbefalet til rigtige klubber: Kontoen oprettes med en tilfældig sikkerhedskode i baggrunden, og personen modtager en mail til selv at vælge sin adgangskode.',
                      'Recommended for real clubs: The account is created with a random background secret, and the person receives an email to set their own password.'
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
                        onClick={handleGenerateContactPassword}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-black hover:bg-neutral-800 text-white text-[9px] font-bold uppercase tracking-wider transition-colors cursor-pointer"
                      >
                        <Sparkles className="w-2.5 h-2.5 text-orange-500" />
                        {tx(lang, 'Generer stærk kode', 'Generate strong')}
                      </button>
                    </div>

                    <div className="relative">
                      <KeyRound className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type={showContactAdminPassword ? 'text' : 'password'}
                        name="dtl-club-contact-password"
                        autoComplete="new-password"
                        className={`${UI_CLASSES.input} pl-8 pr-8 font-mono`}
                        placeholder={tx(
                          lang,
                          'Min. 12 tegn (A-z + 0-9)',
                          'Min. 12 chars (A-z + 0-9)'
                        )}
                        value={contactAdminPassword}
                        onChange={(e) => setContactAdminPassword(e.target.value)}
                      />
                      <button
                        type="button"
                        onClick={() => setShowContactAdminPassword((prev) => !prev)}
                        aria-label={tx(lang, 'Vis/skjul adgangskode', 'Show/hide password')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-900 cursor-pointer"
                      >
                        {showContactAdminPassword ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>

                    {renderPasswordRequirements(contactPasswordCheck)}
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={contacts.length === 0 || newContact.isPrimary}
                    disabled={contacts.length === 0}
                    onChange={(e) =>
                      setNewContact({ ...newContact, isPrimary: e.target.checked })
                    }
                    className="w-3.5 h-3.5 accent-orange-500 rounded cursor-pointer"
                  />
                  <span className="text-xs font-bold text-neutral-800">
                    {tx(lang, 'Sæt som primær kontakt', 'Set as primary contact')}
                  </span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newContact.alsoCreateAdmin}
                    onChange={(e) =>
                      setNewContact({ ...newContact, alsoCreateAdmin: e.target.checked })
                    }
                    className="w-3.5 h-3.5 accent-orange-500 rounded cursor-pointer"
                  />
                  <span className="text-xs font-bold text-neutral-800">
                    {tx(
                      lang,
                      'Opret også som Klub-Admin med login',
                      'Also create as Club Admin with login'
                    )}
                  </span>
                </label>
              </div>
              <button
                type="button"
                onClick={handleAddContact}
                disabled={isSubmitting}
                className="bg-black hover:bg-neutral-900 text-white text-[10px] font-black uppercase tracking-wider py-1.5 px-4 rounded-md transition-colors shrink-0 cursor-pointer"
              >
                {isSubmitting
                  ? tx(lang, 'Gemmer...', 'Saving...')
                  : tx(lang, 'Gem Kontaktperson', 'Save Contact')}
              </button>
            </div>
          </div>
        )}

        {/* KONTAKTPERSON-KORT */}
        <div className={GLOBAL_SPACING.card}>
          {sortedContacts.length > 0 ? (
            <div className={`grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 ${GLOBAL_SPACING.grid}`}>
              {sortedContacts.map((contact) => (
                <div
                  key={contact.id}
                  className={`rounded-lg border flex flex-col justify-between gap-2.5 transition-colors ${GLOBAL_SPACING.card} ${
                    contact.isPrimary
                      ? 'bg-neutral-950 border-neutral-800 text-white'
                      : 'bg-neutral-50 border-neutral-200 text-neutral-900'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-black uppercase tracking-wider truncate">
                            {contact.name}
                          </span>
                          {contact.isPrimary && (
                            <span className="text-[8px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-orange-500 text-white">
                              {tx(lang, 'Primær', 'Primary')}
                            </span>
                          )}
                        </div>
                        {contact.role && (
                          <div
                            className={`text-[10px] font-bold mt-0.5 ${
                              contact.isPrimary ? 'text-neutral-400' : 'text-neutral-500'
                            }`}
                          >
                            {contact.role}
                          </div>
                        )}
                      </div>
                      <UserCheck
                        className={`w-4 h-4 shrink-0 ${
                          contact.isPrimary ? 'text-orange-500' : 'text-neutral-400'
                        }`}
                      />
                    </div>

                    <div className="mt-2.5 space-y-1 text-[11px]">
                      {contact.email && (
                        <a
                          href={`mailto:${contact.email}`}
                          className={`flex items-center gap-1.5 truncate hover:underline ${
                            contact.isPrimary ? 'text-neutral-200' : 'text-neutral-700'
                          }`}
                        >
                          <Mail className="w-3 h-3 text-orange-500 shrink-0" />
                          <span className="truncate">{contact.email}</span>
                        </a>
                      )}
                      {contact.phone && (
                        <a
                          href={`tel:${contact.phone}`}
                          className={`flex items-center gap-1.5 hover:underline ${
                            contact.isPrimary ? 'text-neutral-200' : 'text-neutral-700'
                          }`}
                        >
                          <Phone className="w-3 h-3 text-orange-500 shrink-0" />
                          <span>{contact.phone}</span>
                        </a>
                      )}
                    </div>
                  </div>

                  {canManageClubs && (
                    <div
                      className={`flex items-center justify-between pt-2 border-t ${
                        contact.isPrimary ? 'border-neutral-800' : 'border-neutral-200'
                      }`}
                    >
                      {!contact.isPrimary ? (
                        <button
                          type="button"
                          onClick={() => handleSetPrimaryContact(contact.id)}
                          className="inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider text-neutral-600 hover:text-orange-600 transition-colors cursor-pointer"
                        >
                          <Star className="w-3 h-3" />
                          {tx(lang, 'Gør til primær', 'Make primary')}
                        </button>
                      ) : (
                        <span className="text-[9px] font-bold uppercase tracking-wider text-neutral-500">
                          {tx(lang, 'Hovedkontakt', 'Main contact')}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => handleRemoveContact(contact.id)}
                        className={`inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                          contact.isPrimary
                            ? 'text-neutral-400 hover:text-orange-500'
                            : 'text-neutral-500 hover:text-orange-600'
                        }`}
                      >
                        <Trash2 className="w-3 h-3" />
                        {tx(lang, 'Fjern', 'Remove')}
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-3 text-xs text-neutral-400">
              {tx(
                lang,
                'Ingen kontaktpersoner registreret på denne klub endnu.',
                'No contact persons registered for this club yet.'
              )}
            </div>
          )}
        </div>
      </div>

      {/* HOLD UNDER KLUBBEN */}
      <div className="bg-white rounded-lg border border-neutral-200 overflow-hidden">
        <div
          className={`border-b border-neutral-200 bg-neutral-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${GLOBAL_SPACING.card}`}
        >
          <div>
            <span className={UI_CLASSES.label}>
              {tx(lang, 'Klubstruktur', 'Club Structure')}
            </span>
            <h3 className="text-xs font-black uppercase tracking-wider text-neutral-900">
              {tx(lang, `Hold i ${club.name}`, `Teams in ${club.name}`)} ({orderedTeams.length})
            </h3>
          </div>
          {canManageUsers && (
            <button
              type="button"
              onClick={() => setIsQuickTeamOpen((prev) => !prev)}
              className={`self-start sm:self-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[10px] font-black uppercase tracking-wider transition-colors cursor-pointer ${
                isQuickTeamOpen
                  ? 'bg-orange-500 text-white hover:bg-orange-600'
                  : 'bg-black text-white hover:bg-neutral-900'
              }`}
            >
              {isQuickTeamOpen ? (
                <X className="w-3.5 h-3.5" />
              ) : (
                <Zap className="w-3.5 h-3.5 text-orange-500" />
              )}
              <span>
                {isQuickTeamOpen
                  ? tx(lang, 'Luk Hurtig-opretter', 'Close Quick Creator')
                  : tx(lang, 'Hurtig-opret flere hold', 'Quick Create Teams')}
              </span>
            </button>
          )}
        </div>

        {/* HURTIG HOLD-OPRETTER PANEL */}
        {isQuickTeamOpen && canManageUsers && (
          <div
            className={`border-b border-neutral-200 bg-neutral-950 text-white ${GLOBAL_SPACING.card} ${GLOBAL_SPACING.stack}`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-neutral-800">
              <div>
                <div className="text-[9px] font-bold text-orange-500 uppercase tracking-wider">
                  {tx(lang, '1-kliks Holdstruktur', '1-Click Team Setup')}
                </div>
                <p className="text-[11px] text-neutral-400 mt-0.5">
                  {tx(
                    lang,
                    'Vælg en skabelon eller klik på de årgange, der skal oprettes på én gang.',
                    'Pick a preset or toggle the age groups you want to create in one batch.'
                  )}
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_TEAM_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setQuickAgeGroups(preset.groups)}
                    className="px-2.5 py-1 rounded-md border border-neutral-700 bg-neutral-900 hover:border-orange-500 hover:text-orange-500 text-[9px] font-bold uppercase tracking-wider text-neutral-200 transition-colors cursor-pointer"
                  >
                    {isEn ? preset.labelEn : preset.labelDa}
                  </button>
                ))}
                {quickAgeGroups.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setQuickAgeGroups([])}
                    className="px-2 py-1 rounded-md border border-neutral-800 text-[9px] font-bold uppercase tracking-wider text-neutral-400 hover:text-white transition-colors cursor-pointer"
                  >
                    {tx(lang, 'Ryd', 'Clear')}
                  </button>
                )}
              </div>
            </div>

            {/* Årgangs-chips */}
            <div>
              <span className="text-[9px] font-bold text-neutral-400 uppercase tracking-tight block mb-2">
                {tx(lang, 'Vælg årgange', 'Select age groups')} ({quickAgeGroups.length})
              </span>
              <div className="flex flex-wrap gap-1.5">
                {ageGroupsList.map((group) => {
                  const isSelected = quickAgeGroups.includes(group);
                  return (
                    <button
                      key={group}
                      type="button"
                      onClick={() => toggleQuickAgeGroup(group)}
                      className={`px-2.5 py-1 rounded-md border text-[10px] font-black uppercase tracking-wider transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-orange-500 border-orange-500 text-white shadow-sm'
                          : 'bg-neutral-900 border-neutral-800 text-neutral-300 hover:border-orange-500 hover:text-white'
                      }`}
                    >
                      {group}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Fælles indstillinger for de valgte hold */}
            <div className={`grid grid-cols-1 sm:grid-cols-3 ${GLOBAL_SPACING.grid}`}>
              <div>
                <label className="text-[9px] font-bold text-neutral-400 uppercase mb-1 block tracking-tight">
                  {tx(lang, 'Køn for valgte hold', 'Gender for selected teams')}
                </label>
                <select
                  className="w-full bg-neutral-900 border border-neutral-700 rounded-md px-2.5 py-1.5 text-xs font-bold text-white focus:outline-none focus:border-orange-500"
                  value={quickGender}
                  onChange={(e) =>
                    setQuickGender(e.target.value as 'Male' | 'Female' | 'Mixed')
                  }
                >
                  <option value="Male">{tx(lang, 'Drenge/Herrer', 'Boys / Men')}</option>
                  <option value="Female">{tx(lang, 'Piger/Kvinder', 'Girls / Women')}</option>
                  <option value="Mixed">{tx(lang, 'Blandet', 'Mixed')}</option>
                </select>
              </div>
              <div>
                <label className="text-[9px] font-bold text-neutral-400 uppercase mb-1 block tracking-tight">
                  {tx(lang, 'Niveau', 'Level')}
                </label>
                <select
                  className="w-full bg-neutral-900 border border-neutral-700 rounded-md px-2.5 py-1.5 text-xs font-bold text-white focus:outline-none focus:border-orange-500"
                  value={quickLevel}
                  onChange={(e) => setQuickLevel(e.target.value)}
                >
                  <option value="Elite">Elite</option>
                  <option value="Performance">Performance</option>
                  <option value="Bredde">{tx(lang, 'Bredde', 'Grassroots')}</option>
                </select>
              </div>
              <div>
                <label className="text-[9px] font-bold text-neutral-400 uppercase mb-1 block tracking-tight">
                  {tx(lang, 'Navne-tillæg (Valgfrit)', 'Name Suffix (Optional)')}
                </label>
                <input
                  type="text"
                  className="w-full bg-neutral-900 border border-neutral-700 rounded-md px-2.5 py-1.5 text-xs font-medium text-white placeholder:text-neutral-500 focus:outline-none focus:border-orange-500"
                  placeholder={tx(lang, 'F.eks. Drenge, Piger, Elite', 'e.g. Boys, Girls, Elite')}
                  value={quickSuffix}
                  onChange={(e) => setQuickSuffix(e.target.value)}
                />
              </div>
            </div>

            {/* Forhåndsvisning + Opret-knap */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-neutral-800">
              <div className="text-[11px] text-neutral-300">
                {orderedQuickPreview.length > 0 ? (
                  <>
                    <span className="text-[9px] font-bold uppercase tracking-wider text-neutral-400 mr-2">
                      {tx(lang, 'Opretter:', 'Will create:')}
                    </span>
                    <span className="font-bold text-white">
                      {orderedQuickPreview.join(', ')}
                    </span>
                  </>
                ) : (
                  <span className="text-neutral-500">
                    {tx(lang, 'Ingen årgange valgt endnu.', 'No age groups selected yet.')}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={handleQuickCreateTeams}
                disabled={isSubmitting || quickAgeGroups.length === 0}
                className="bg-orange-500 hover:bg-orange-600 disabled:opacity-40 disabled:cursor-not-allowed text-white text-[10px] font-black uppercase tracking-wider py-2 px-4 rounded-md transition-colors shrink-0 inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5" />
                {isSubmitting
                  ? tx(lang, 'Opretter hold...', 'Creating teams...')
                  : tx(
                      lang,
                      `Opret ${quickAgeGroups.length} valgte hold`,
                      `Create ${quickAgeGroups.length} selected teams`
                    )}
              </button>
            </div>
          </div>
        )}

        {/* OPRET ENKELT HOLD */}
        {canManageUsers && (
          <div className={`border-b border-neutral-100 bg-white ${GLOBAL_SPACING.card}`}>
            <div
              className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 items-end ${GLOBAL_SPACING.grid}`}
            >
              <div>
                <label className={UI_CLASSES.label}>{tx(lang, 'Holdnavn *', 'Team Name *')}</label>
                <input
                  type="text"
                  className={UI_CLASSES.input}
                  placeholder={tx(lang, 'F.eks. U17 Elite', 'e.g. U17 Elite')}
                  value={newTeam.name}
                  onChange={(e) => setNewTeam({ ...newTeam, name: e.target.value })}
                />
              </div>
              <div>
                <label className={UI_CLASSES.label}>{tx(lang, 'Årgang', 'Age Group')}</label>
                <select
                  className={UI_CLASSES.select}
                  value={newTeam.ageGroup}
                  onChange={(e) => setNewTeam({ ...newTeam, ageGroup: e.target.value })}
                >
                  <option value="">{tx(lang, 'Vælg årgang', 'Select age group')}</option>
                  {ageGroupsList.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={UI_CLASSES.label}>{tx(lang, 'Køn', 'Gender')}</label>
                <select
                  className={UI_CLASSES.select}
                  value={newTeam.gender}
                  onChange={(e) => setNewTeam({ ...newTeam, gender: e.target.value })}
                >
                  <option value="Male">{tx(lang, 'Drenge/Herrer', 'Boys / Men')}</option>
                  <option value="Female">{tx(lang, 'Piger/Kvinder', 'Girls / Women')}</option>
                  <option value="Mixed">{tx(lang, 'Blandet', 'Mixed')}</option>
                </select>
              </div>
              <div>
                <label className={UI_CLASSES.label}>{tx(lang, 'Niveau', 'Level')}</label>
                <select
                  className={UI_CLASSES.select}
                  value={newTeam.level}
                  onChange={(e) => setNewTeam({ ...newTeam, level: e.target.value })}
                >
                  <option value="Elite">Elite</option>
                  <option value="Performance">Performance</option>
                  <option value="Bredde">{tx(lang, 'Bredde', 'Grassroots')}</option>
                </select>
              </div>
              <button
                type="button"
                onClick={handleCreateTeam}
                disabled={isSubmitting}
                className="bg-black hover:bg-neutral-900 text-white text-[10px] font-black uppercase tracking-wider py-2 px-3 rounded-md transition-colors w-full flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3 h-3 text-orange-500" strokeWidth={3} />
                {tx(lang, 'Opret Hold', 'Create Team')}
              </button>
            </div>
          </div>
        )}

        {/* HOLD-TABEL MED RÆKKEFØLGE-STYRING */}
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-neutral-200">
            <thead className="bg-neutral-50">
              <tr>
                <th
                  className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider w-24`}
                >
                  {tx(lang, 'Rækkefølge', 'Order')}
                </th>
                <th
                  className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                >
                  {tx(lang, 'Holdnavn', 'Team Name')}
                </th>
                <th
                  className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                >
                  {tx(lang, 'Årgang & Køn', 'Age & Gender')}
                </th>
                <th
                  className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                >
                  {tx(lang, 'Niveau', 'Level')}
                </th>
                <th
                  className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                >
                  Status
                </th>
                {canManageUsers && (
                  <th
                    className={`${GLOBAL_SPACING.cell} text-right text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                  >
                    {tx(lang, 'Handling', 'Action')}
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 bg-white">
              {orderedTeams.map((team, index) => (
                <tr key={team.id} className="hover:bg-neutral-50 transition-colors">
                  <td className={`${GLOBAL_SPACING.cell} whitespace-nowrap`}>
                    <div className="inline-flex items-center gap-1.5">
                      <span className="text-[10px] font-mono font-bold text-neutral-400 w-4">
                        {index + 1}
                      </span>
                      {canManageUsers && (
                        <div className="inline-flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => handleMoveTeam(index, 'up')}
                            disabled={index === 0 || isReordering}
                            aria-label={tx(lang, 'Flyt op', 'Move up')}
                            title={tx(lang, 'Flyt op', 'Move up')}
                            className="p-1 rounded border border-neutral-200 bg-white text-neutral-600 hover:border-orange-500 hover:text-orange-600 disabled:opacity-25 disabled:cursor-not-allowed transition-colors cursor-pointer"
                          >
                            <ChevronUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveTeam(index, 'down')}
                            disabled={index === orderedTeams.length - 1 || isReordering}
                            aria-label={tx(lang, 'Flyt ned', 'Move down')}
                            title={tx(lang, 'Flyt ned', 'Move down')}
                            className="p-1 rounded border border-neutral-200 bg-white text-neutral-600 hover:border-orange-500 hover:text-orange-600 disabled:opacity-25 disabled:cursor-not-allowed transition-colors cursor-pointer"
                          >
                            <ChevronDown className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  </td>
                  <td className={`${GLOBAL_SPACING.cell} text-xs font-bold text-neutral-900`}>
                    {team.name}
                  </td>
                  <td className={`${GLOBAL_SPACING.cell} text-xs text-neutral-500`}>
                    {team.ageGroup || '-'} ·{' '}
                    {team.gender === 'Male'
                      ? tx(lang, 'Drenge', 'Male')
                      : team.gender === 'Female'
                      ? tx(lang, 'Piger', 'Female')
                      : tx(lang, 'Blandet', 'Mixed')}
                  </td>
                  <td className={`${GLOBAL_SPACING.cell} text-xs text-neutral-600`}>
                    {team.level}
                  </td>
                  <td className={GLOBAL_SPACING.cell}>
                    <span
                      className={`px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded ${getStatusBadge(
                        team.isActive
                      )}`}
                    >
                      {team.isActive !== false
                        ? tx(lang, 'Aktiv', 'Active')
                        : tx(lang, 'Inaktiv', 'Inactive')}
                    </span>
                  </td>
                  {canManageUsers && (
                    <td className={`${GLOBAL_SPACING.cell} text-right`}>
                      {team.isActive !== false ? (
                        <button
                          type="button"
                          onClick={() =>
                            onDeleteConfirm({
                              type: 'team',
                              id: team.id,
                              name: team.name,
                            })
                          }
                          className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 hover:text-orange-600 transition-colors cursor-pointer"
                        >
                          {tx(lang, 'Deaktiver', 'Deactivate')}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onRestoreItem('team', team.id)}
                          className="text-[10px] font-bold uppercase tracking-wider text-neutral-900 hover:text-orange-600 transition-colors cursor-pointer"
                        >
                          {tx(lang, 'Gendan', 'Restore')}
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
              {orderedTeams.length === 0 && (
                <tr>
                  <td
                    colSpan={canManageUsers ? 6 : 5}
                    className={`${GLOBAL_SPACING.cell} text-center text-xs text-neutral-400`}
                  >
                    {tx(
                      lang,
                      'Ingen hold oprettet under denne klub endnu.',
                      'No teams created under this club yet.'
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* BRUGERE UNDER KLUBBEN */}
      <div className="bg-white rounded-lg border border-neutral-200 overflow-hidden">
        <div
          className={`border-b border-neutral-200 bg-neutral-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${GLOBAL_SPACING.card}`}
        >
          <div>
            <span className={UI_CLASSES.label}>
              {tx(lang, 'Klub-personale & Spillere', 'Club Staff & Players')}
            </span>
            <h3 className="text-xs font-black uppercase tracking-wider text-neutral-900">
              {tx(lang, `Personer tilknyttet ${club.name}`, `Members in ${club.name}`)}
            </h3>
          </div>
          {canManageUsers && (
            <button
              type="button"
              onClick={() => setShowAddressFields((prev) => !prev)}
              className="self-start sm:self-auto px-2.5 py-1 rounded-md border border-neutral-200 bg-white text-[9px] font-bold uppercase tracking-wider text-neutral-700 hover:border-orange-500 hover:text-orange-600 transition-colors cursor-pointer"
            >
              {showAddressFields
                ? tx(lang, 'Skjul adresse & foto', 'Hide address & photo')
                : tx(lang, '+ Tilføj foto & adresse ved oprettelse', '+ Add photo & address')}
            </button>
          )}
        </div>

        {canManageUsers && (
          <div className={`border-b border-neutral-100 bg-white space-y-3 ${GLOBAL_SPACING.card}`}>
            <div
              className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 items-end ${GLOBAL_SPACING.grid}`}
            >
              <div>
                <label className={UI_CLASSES.label}>{tx(lang, 'Navn *', 'Name *')}</label>
                <input
                  type="text"
                  name="dtl-club-user-name"
                  autoComplete="off"
                  className={UI_CLASSES.input}
                  placeholder={tx(lang, 'Fulde navn', 'Full name')}
                  value={newUser.name}
                  onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
                />
              </div>
              <div>
                <label className={UI_CLASSES.label}>{tx(lang, 'Email *', 'Email *')}</label>
                <input
                  type="email"
                  name="dtl-club-user-email"
                  autoComplete="off"
                  className={UI_CLASSES.input}
                  placeholder="email@club.com"
                  value={newUser.email}
                  onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                />
              </div>
              <div>
                <label className={UI_CLASSES.label}>
                  {tx(lang, 'Primær Rolle', 'Primary Role')}
                </label>
                <select
                  className={UI_CLASSES.select}
                  value={newUser.primaryRole}
                  onChange={(e) =>
                    setNewUser({ ...newUser, primaryRole: e.target.value as UserRole })
                  }
                >
                  {clubUserRoles.map((role) => (
                    <option key={role} value={role}>
                      {getRoleLabel(role, lang)}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={handleCreateClubUser}
                disabled={isSubmitting}
                className="bg-black hover:bg-neutral-900 text-white text-[10px] font-black uppercase tracking-wider py-2 px-3 rounded-md transition-colors w-full flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3 h-3 text-orange-500" strokeWidth={3} />
                {isSubmitting
                  ? tx(lang, 'Opretter...', 'Creating...')
                  : userAuthMode === 'invite'
                  ? tx(lang, 'Opret & Send Invitation', 'Create & Send Invite')
                  : tx(lang, 'Opret Bruger', 'Create User')}
              </button>
            </div>

            {/* SIKKER LOGIN-OPSÆTNING FOR NY KLUB-BRUGER */}
            <div className="bg-neutral-50 border border-neutral-200 rounded-md p-2.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className={UI_CLASSES.label}>
                  {tx(lang, 'Login & Adgangskode', 'Login & Password')}
                </span>
                <span className="text-[9px] font-bold uppercase tracking-wider text-orange-600">
                  {userAuthMode === 'invite'
                    ? tx(lang, 'Online-standard', 'Online standard')
                    : tx(
                        lang,
                        `Min. ${PASSWORD_MIN_LENGTH} tegn`,
                        `Min. ${PASSWORD_MIN_LENGTH} chars`
                      )}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 bg-neutral-200/70 p-0.5 rounded-md max-w-md">
                <button
                  type="button"
                  onClick={() => setUserAuthMode('invite')}
                  className={`py-1.5 px-2 rounded text-[9px] font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    userAuthMode === 'invite'
                      ? 'bg-white text-orange-600 shadow-sm ring-1 ring-neutral-200'
                      : 'text-neutral-600 hover:text-neutral-900'
                  }`}
                >
                  <Mail className="w-3 h-3 shrink-0" />
                  <span>{tx(lang, 'Send invitationsmail', 'Send invite email')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setUserAuthMode('manual')}
                  className={`py-1.5 px-2 rounded text-[9px] font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    userAuthMode === 'manual'
                      ? 'bg-white text-orange-600 shadow-sm ring-1 ring-neutral-200'
                      : 'text-neutral-600 hover:text-neutral-900'
                  }`}
                >
                  <KeyRound className="w-3 h-3 shrink-0" />
                  <span>{tx(lang, 'Sæt kode manuelt (Test)', 'Manual password (Test)')}</span>
                </button>
              </div>

              {userAuthMode === 'invite' ? (
                <p className="text-[11px] text-neutral-600 leading-relaxed">
                  {tx(
                    lang,
                    'Anbefalet til rigtige brugere: Kontoen oprettes med en tilfældig sikkerhedskode i baggrunden, og brugeren modtager en mail til selv at vælge sin adgangskode.',
                    'Recommended for real users: The account is created with a random background secret, and the user receives an email to set their own password.'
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
                      onClick={handleGenerateUserPassword}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-black hover:bg-neutral-800 text-white text-[9px] font-bold uppercase tracking-wider transition-colors cursor-pointer"
                    >
                      <Sparkles className="w-2.5 h-2.5 text-orange-500" />
                      {tx(lang, 'Generer stærk kode', 'Generate strong')}
                    </button>
                  </div>

                  <div className="relative">
                    <KeyRound className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type={showUserPassword ? 'text' : 'password'}
                      name="dtl-club-user-password"
                      autoComplete="new-password"
                      className={`${UI_CLASSES.input} pl-8 pr-8 font-mono`}
                      placeholder={tx(
                        lang,
                        'Min. 12 tegn (A-z + 0-9)',
                        'Min. 12 chars (A-z + 0-9)'
                      )}
                      value={userPassword}
                      onChange={(e) => setUserPassword(e.target.value)}
                    />
                    <button
                      type="button"
                      onClick={() => setShowUserPassword((prev) => !prev)}
                      aria-label={tx(lang, 'Vis/skjul adgangskode', 'Show/hide password')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-900 cursor-pointer"
                    >
                      {showUserPassword ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>

                  {renderPasswordRequirements(userPasswordCheck)}
                </div>
              )}
            </div>

            {showAddressFields && (
              <div
                className={`bg-neutral-50 border border-neutral-200 rounded-lg space-y-3 ${GLOBAL_SPACING.card}`}
              >
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-lg bg-white border border-neutral-200 overflow-hidden flex items-center justify-center shrink-0">
                    {userPhotoPreview ? (
                      <img
                        src={userPhotoPreview}
                        alt="Preview"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <UserIcon className="w-5 h-5 text-neutral-400" />
                    )}
                  </div>
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-neutral-200 bg-white text-[10px] font-bold uppercase tracking-wider text-neutral-900 hover:border-orange-500 hover:text-orange-600 transition-colors cursor-pointer">
                    <Camera className="w-3.5 h-3.5 text-orange-500" />
                    {tx(lang, 'Vælg profilbillede', 'Upload photo')}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleUserPhotoChange}
                      className="hidden"
                    />
                  </label>
                </div>

                <div
                  className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 ${GLOBAL_SPACING.grid}`}
                >
                  <div>
                    <label className={UI_CLASSES.label}>{tx(lang, 'Telefon', 'Phone')}</label>
                    <input
                      type="tel"
                      className={UI_CLASSES.input}
                      placeholder="+45 12 34 56 78"
                      value={newUser.phone}
                      onChange={(e) => setNewUser({ ...newUser, phone: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className={UI_CLASSES.label}>
                      {tx(lang, 'Fødselsdato', 'Date of Birth')}
                    </label>
                    <input
                      type="date"
                      className={UI_CLASSES.input}
                      value={newUser.birthDate}
                      onChange={(e) => setNewUser({ ...newUser, birthDate: e.target.value })}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={UI_CLASSES.label}>
                      {tx(lang, 'Adresse', 'Street Address')}
                    </label>
                    <input
                      type="text"
                      className={UI_CLASSES.input}
                      placeholder={tx(lang, 'Vejnavn og nummer', 'Street and number')}
                      value={newUser.address}
                      onChange={(e) => setNewUser({ ...newUser, address: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className={UI_CLASSES.label}>
                      {tx(lang, 'Postnr.', 'Postal Code')}
                    </label>
                    <input
                      type="text"
                      className={UI_CLASSES.input}
                      placeholder="6700"
                      value={newUser.postalCode}
                      onChange={(e) => setNewUser({ ...newUser, postalCode: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className={UI_CLASSES.label}>{tx(lang, 'By', 'City')}</label>
                    <input
                      type="text"
                      className={UI_CLASSES.input}
                      placeholder="Esbjerg"
                      value={newUser.city}
                      onChange={(e) => setNewUser({ ...newUser, city: e.target.value })}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={UI_CLASSES.label}>{tx(lang, 'Land', 'Country')}</label>
                    <select
                      className={UI_CLASSES.select}
                      value={newUser.country}
                      onChange={(e) => setNewUser({ ...newUser, country: e.target.value })}
                    >
                      {countriesList.map((c) => (
                        <option key={c.code} value={c.code}>
                          {isEn ? c.en : c.da} ({c.code})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-neutral-200">
            <thead className="bg-neutral-50">
              <tr>
                <th
                  className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                >
                  {tx(lang, 'Navn & Kontakt', 'Name & Contact')}
                </th>
                <th
                  className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                >
                  {tx(lang, 'Rolle', 'Role')}
                </th>
                <th
                  className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                >
                  Status
                </th>
                <th
                  className={`${GLOBAL_SPACING.cell} text-right text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                >
                  {tx(lang, 'Handling', 'Action')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 bg-white">
              {clubUsers.map((u: any) => (
                <tr
                  key={u.id}
                  onClick={() => onSelectProfileUser(u)}
                  className="hover:bg-neutral-50 transition-colors cursor-pointer group"
                >
                  <td className={GLOBAL_SPACING.cell}>
                    <div className="flex items-center gap-2.5">
                      {renderAvatar(u.name, u.photoUrl)}
                      <div>
                        <div className="text-xs font-bold text-neutral-900 group-hover:text-orange-600 transition-colors">
                          {u.name}
                        </div>
                        <div className="text-[11px] text-neutral-500">
                          {[u.email, u.phone, u.city].filter(Boolean).join(' · ')}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className={`${GLOBAL_SPACING.cell} text-xs text-neutral-600`}>
                    {getRoleLabel(u.role, lang)}
                  </td>
                  <td className={GLOBAL_SPACING.cell}>
                    <span
                      className={`px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded ${getStatusBadge(
                        u.isActive
                      )}`}
                    >
                      {u.isActive !== false
                        ? tx(lang, 'Aktiv', 'Active')
                        : tx(lang, 'Inaktiv', 'Inactive')}
                    </span>
                  </td>
                  <td
                    className={`${GLOBAL_SPACING.cell} text-right whitespace-nowrap`}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectProfileUser(u)}
                        className="px-2 py-1 rounded-md border border-neutral-200 bg-white text-[9px] font-bold uppercase tracking-wider text-neutral-900 hover:border-orange-500 hover:text-orange-600 transition-colors cursor-pointer"
                      >
                        {tx(lang, 'Kort', 'Card')}
                      </button>
                      {canManageUsers && (
                        <>
                          {u.isActive !== false ? (
                            <button
                              type="button"
                              onClick={() =>
                                onDeleteConfirm({
                                  type: 'user',
                                  id: u.id,
                                  name: u.name || u.email || u.id,
                                  mode: 'soft',
                                })
                              }
                              className="px-2 py-1 rounded-md border border-neutral-200 bg-white text-[9px] font-bold uppercase tracking-wider text-neutral-500 hover:border-orange-500 hover:text-orange-600 transition-colors cursor-pointer"
                            >
                              {tx(lang, 'Deaktiver', 'Deactivate')}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onRestoreItem('user', u.id)}
                              className="px-2 py-1 rounded-md bg-neutral-900 text-white text-[9px] font-bold uppercase tracking-wider hover:bg-orange-500 transition-colors cursor-pointer"
                            >
                              {tx(lang, 'Gendan', 'Restore')}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              onDeleteConfirm({
                                type: 'user',
                                id: u.id,
                                name: u.name || u.email || u.id,
                                mode: 'permanent',
                              })
                            }
                            title={tx(lang, 'Slet permanent', 'Delete permanently')}
                            aria-label={tx(lang, 'Slet permanent', 'Delete permanently')}
                            className="inline-flex items-center justify-center p-1 rounded-md border border-neutral-200 bg-white text-neutral-400 hover:border-orange-500 hover:bg-orange-500 hover:text-white transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {clubUsers.length === 0 && (
                <tr>
                  <td
                    colSpan={4}
                    className={`${GLOBAL_SPACING.cell} text-center text-xs text-neutral-400`}
                  >
                    {tx(
                      lang,
                      'Ingen brugere tilknyttet denne klub endnu.',
                      'No users linked to this club yet.'
                    )}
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