// components/super-admin/club-detail/ClubOverviewTab.tsx
'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  Plus,
  X,
  Trash2,
  Mail,
  Phone,
  Star,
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
  doc,
  setDoc,
  updateDoc,
  writeBatch,
  serverTimestamp,
} from 'firebase/firestore';
import {
  GLOBAL_SPACING,
  UI_CLASSES,
  countriesList,
  federationsList,
  subscriptionLevels,
  FeedbackMessage,
  tx,
  uploadClubLogo,
} from '../superAdminConfig';

interface ClubOverviewTabProps {
  club: DTLClub;
  clubUsers: DTLUser[];
  lang: string;
  canManageClubs: boolean;
  canManageSubscription: boolean;
  isEditingClub: boolean;
  logoFile: File | null;
  removeLogo: boolean;
  onFinishClubEdit: () => void;
  onFeedback: (msg: FeedbackMessage | null) => void;
  onRefreshData: () => Promise<void>;
  onSavingStateChange?: (saving: boolean) => void;
}

const EMPTY_CONTACT_FORM = {
  name: '',
  role: '',
  email: '',
  phone: '',
  isPrimary: false,
  alsoCreateAdmin: false,
};

export default function ClubOverviewTab({
  club,
  clubUsers,
  lang,
  canManageClubs,
  canManageSubscription,
  isEditingClub,
  logoFile,
  removeLogo,
  onFinishClubEdit,
  onFeedback,
  onRefreshData,
  onSavingStateChange,
}: ClubOverviewTabProps) {
  const isEn = lang === 'en';
  const canEditAnyOverview = canManageClubs || canManageSubscription;

  const [clubProfileForm, setClubProfileForm] = useState({
    name: club.name || '',
    country: club.country || 'DK',
    foundedYear: club.foundedYear ? String(club.foundedYear) : '',
    parentFederationId: club.tenantConfig?.parentFederationId || '',
    subscriptionLevel: club.subscriptionLevel,
  });
  const [isSavingClubProfile, setIsSavingClubProfile] = useState(false);

  // Kontaktpersoner på klubben
  const [contacts, setContacts] = useState<DTLClubContact[]>(() => club.contacts || []);
  const [isAddContactOpen, setIsAddContactOpen] = useState(false);
  const [newContact, setNewContact] = useState(EMPTY_CONTACT_FORM);
  const [contactAuthMode, setContactAuthMode] = useState<'invite' | 'manual'>('invite');
  const [contactAdminPassword, setContactAdminPassword] = useState('');
  const [showContactAdminPassword, setShowContactAdminPassword] = useState(false);
  const [isSubmittingContact, setIsSubmittingContact] = useState(false);

  // Synkroniser og nulstil felter når klubben skifter eller redigering annulleres
  useEffect(() => {
    if (!isEditingClub) {
      setClubProfileForm({
        name: club.name || '',
        country: club.country || 'DK',
        foundedYear: club.foundedYear ? String(club.foundedYear) : '',
        parentFederationId: club.tenantConfig?.parentFederationId || '',
        subscriptionLevel: club.subscriptionLevel,
      });
    }
  }, [club, isEditingClub]);

  useEffect(() => {
    setContacts(club.contacts || []);
  }, [club]);

  useEffect(() => {
    setIsAddContactOpen(false);
  }, [club.id]);

  useEffect(() => {
    if (!canManageClubs && isAddContactOpen) {
      setIsAddContactOpen(false);
    }
  }, [canManageClubs, isAddContactOpen]);

  const contactPasswordCheck = validateStrongPassword(contactAdminPassword);

  const handleGenerateContactPassword = () => {
    setContactAdminPassword(generateStrongPassword(16));
    setShowContactAdminPassword(true);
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

  const handleSaveClubProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditAnyOverview || !isEditingClub || isSavingClubProfile) return;

    const trimmedName = canManageClubs ? clubProfileForm.name.trim() : club.name;
    if (canManageClubs && !trimmedName) {
      onFeedback({
        type: 'error',
        text: tx(lang, 'Klubnavn er påkrævet.', 'Club name is required.'),
      });
      return;
    }

    const parsedYear = clubProfileForm.foundedYear.trim()
      ? Number(clubProfileForm.foundedYear.trim())
      : null;

    if (
      canManageClubs &&
      parsedYear !== null &&
      (Number.isNaN(parsedYear) || parsedYear < 1850 || parsedYear > 2100)
    ) {
      onFeedback({
        type: 'error',
        text: tx(
          lang,
          'Angiv et gyldigt stiftelsesår (f.eks. 1924).',
          'Please enter a valid founding year (e.g. 1924).'
        ),
      });
      return;
    }

    setIsSavingClubProfile(true);
    onSavingStateChange?.(true);
    onFeedback(null);

    try {
      const clubPayload: Record<string, any> = {
        updatedAt: serverTimestamp(),
      };

      const nameChanged = canManageClubs && trimmedName !== club.name;
      const subscriptionChanged =
        canManageSubscription &&
        clubProfileForm.subscriptionLevel !== club.subscriptionLevel;

      if (canManageClubs) {
        let finalLogoUrl: string | null = removeLogo ? null : club.logoUrl || null;
        if (logoFile) {
          finalLogoUrl = await uploadClubLogo(logoFile);
        }

        clubPayload.name = trimmedName;
        clubPayload.country = clubProfileForm.country;
        clubPayload.foundedYear = parsedYear;
        clubPayload.logoUrl = finalLogoUrl;
        clubPayload.tenantConfig = {
          ...(club.tenantConfig || {}),
          parentFederationId: clubProfileForm.parentFederationId || null,
        };
      }

      if (subscriptionChanged) {
        clubPayload.subscriptionLevel = clubProfileForm.subscriptionLevel;
      }

      const updates: { ref: ReturnType<typeof doc>; data: Record<string, any> }[] = [
        {
          ref: doc(db, 'clubs', club.id),
          data: clubPayload,
        },
      ];

      if (nameChanged || subscriptionChanged) {
        clubUsers.forEach((u) => {
          const userUpdate: Record<string, any> = {
            updatedAt: serverTimestamp(),
          };
          if (nameChanged) userUpdate.clubName = trimmedName;
          if (subscriptionChanged) {
            userUpdate.subscriptionLevel = clubProfileForm.subscriptionLevel;
          }
          updates.push({
            ref: doc(db, 'users', u.id),
            data: userUpdate,
          });
        });
      }

      const CHUNK_SIZE = 450;
      for (let i = 0; i < updates.length; i += CHUNK_SIZE) {
        const batch = writeBatch(db);
        updates.slice(i, i + CHUNK_SIZE).forEach((item) => {
          batch.update(item.ref, item.data);
        });
        await batch.commit();
      }

      onFinishClubEdit();
      onFeedback({
        type: 'success',
        text: subscriptionChanged
          ? tx(
              lang,
              `Klubprofil og abonnement (${clubProfileForm.subscriptionLevel}) for "${trimmedName}" er gemt (${clubUsers.length} tilknyttede brugere opdateret).`,
              `Club profile and subscription (${clubProfileForm.subscriptionLevel}) for "${trimmedName}" saved (${clubUsers.length} linked users updated).`
            )
          : tx(
              lang,
              `Klubprofil for "${trimmedName}" er gemt.`,
              `Club profile for "${trimmedName}" has been saved.`
            ),
      });
      await onRefreshData();
    } catch (error) {
      console.error('Error updating club profile:', error);
      onFeedback({
        type: 'error',
        text: tx(
          lang,
          'Kunne ikke gemme klubprofilen. Prøv igen.',
          'Could not save club profile. Please try again.'
        ),
      });
    } finally {
      setIsSavingClubProfile(false);
      onSavingStateChange?.(false);
    }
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

    setIsSubmittingContact(true);
    onFeedback(null);

    try {
      const cleanEmail = newContact.email.trim().toLowerCase();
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
          teamIds: [],
          teamNames: [],
          teamId: '',
          teamName: '',
          country: club.country,
          isActive: true,
          isDTLStaff: false,
          lastLoginAt: null,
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

      onFeedback({ type: 'success', text: successText });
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
      setIsSubmittingContact(false);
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

  const renderPasswordRequirements = (check: ReturnType<typeof validateStrongPassword>) => (
    <div className="flex flex-wrap gap-1.5">
      {[
        {
          ok: check.hasMinLength,
          label: tx(lang, `${PASSWORD_MIN_LENGTH}+ tegn`, `${PASSWORD_MIN_LENGTH}+ chars`),
        },
        { ok: check.hasUppercase, label: tx(lang, 'Stort bogstav', 'Uppercase') },
        { ok: check.hasLowercase, label: tx(lang, 'Lille bogstav', 'Lowercase') },
        { ok: check.hasNumber, label: tx(lang, 'Tal', 'Number') },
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

  const renderField = (
    label: string,
    value: string | undefined | null,
    control: React.ReactNode,
    canEditField: boolean
  ) => (
    <div>
      <label className={UI_CLASSES.label}>{label}</label>
      {isEditingClub && canEditField ? (
        control
      ) : (
        <div className="min-h-[34px] px-3 py-1.5 rounded-md bg-neutral-50 border border-neutral-200/80 text-xs font-semibold text-neutral-900 flex items-center">
          {value && value.trim() ? (
            value
          ) : (
            <span className="text-neutral-400 font-normal">—</span>
          )}
        </div>
      )}
    </div>
  );

  const sortedContacts = [...contacts].sort(
    (a, b) => Number(!!b.isPrimary) - Number(!!a.isPrimary)
  );

  const selectedFederationLabel = useMemo(() => {
    const fedId = clubProfileForm.parentFederationId;
    if (!fedId) return '';
    const found = federationsList.find((f) => f.id === fedId);
    return found ? found.name : fedId;
  }, [clubProfileForm.parentFederationId]);

  const selectedCountryLabel = useMemo(() => {
    const found = countriesList.find((c) => c.code === clubProfileForm.country);
    return found
      ? `${isEn ? found.en : found.da} (${found.code})`
      : clubProfileForm.country;
  }, [clubProfileForm.country, isEn]);

  return (
    <div className={GLOBAL_SPACING.stack}>
      {/* KLUBPROFIL & STAMDATA */}
      <form
        id="club-profile-form"
        onSubmit={handleSaveClubProfile}
        className="bg-white rounded-lg border border-neutral-200 overflow-hidden"
      >
        <div
          className={`border-b border-neutral-200 bg-neutral-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${GLOBAL_SPACING.card}`}
        >
          <div>
            <span className={UI_CLASSES.label}>
              {tx(lang, 'Klubprofil & Stamdata', 'Club Profile & Details')}
            </span>
            <h3 className="text-xs font-black uppercase tracking-wider text-neutral-900">
              {tx(lang, 'Stamoplysninger, Forbund & Abonnement', 'General Info, Federation & Plan')}
            </h3>
          </div>
          <span className="text-[10px] font-mono text-neutral-400">ID: {club.id}</span>
        </div>

        <div
          className={`${GLOBAL_SPACING.card} grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 ${GLOBAL_SPACING.grid}`}
        >
          {renderField(
            tx(lang, 'Klubnavn *', 'Club Name *'),
            clubProfileForm.name,
            <input
              type="text"
              required
              className={UI_CLASSES.input}
              value={clubProfileForm.name}
              onChange={(e) =>
                setClubProfileForm({ ...clubProfileForm, name: e.target.value })
              }
            />,
            canManageClubs
          )}

          {renderField(
            tx(lang, 'Land (Data Residency)', 'Country (Data Residency)'),
            selectedCountryLabel,
            <select
              className={UI_CLASSES.select}
              value={clubProfileForm.country}
              onChange={(e) =>
                setClubProfileForm({ ...clubProfileForm, country: e.target.value })
              }
            >
              {countriesList.map((country) => (
                <option key={country.code} value={country.code}>
                  {isEn ? country.en : country.da} ({country.code})
                </option>
              ))}
            </select>,
            canManageClubs
          )}

          {renderField(
            tx(lang, 'Stiftelsesår', 'Founded Year'),
            clubProfileForm.foundedYear,
            <input
              type="number"
              min={1850}
              max={2100}
              placeholder="1924"
              className={UI_CLASSES.input}
              value={clubProfileForm.foundedYear}
              onChange={(e) =>
                setClubProfileForm({ ...clubProfileForm, foundedYear: e.target.value })
              }
            />,
            canManageClubs
          )}

          {renderField(
            tx(lang, 'Forbund (Federation)', 'Federation'),
            selectedFederationLabel,
            <select
              className={UI_CLASSES.select}
              value={clubProfileForm.parentFederationId}
              onChange={(e) =>
                setClubProfileForm({
                  ...clubProfileForm,
                  parentFederationId: e.target.value,
                })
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
            </select>,
            canManageClubs
          )}

          {renderField(
            tx(lang, 'Abonnement', 'Subscription'),
            clubProfileForm.subscriptionLevel,
            <select
              className={UI_CLASSES.select}
              value={clubProfileForm.subscriptionLevel}
              onChange={(e) =>
                setClubProfileForm({
                  ...clubProfileForm,
                  subscriptionLevel: e.target.value as SubscriptionLevel,
                })
              }
            >
              {subscriptionLevels.map((level) => (
                <option key={level} value={level}>
                  {level}
                </option>
              ))}
            </select>,
            canManageSubscription
          )}
        </div>
      </form>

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
                    {tx(
                      lang,
                      'Login & Adgangskode til Klub-Admin',
                      'Club Admin Login & Password'
                    )}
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
                disabled={isSubmittingContact}
                className="bg-black hover:bg-neutral-900 text-white text-[10px] font-black uppercase tracking-wider py-1.5 px-4 rounded-md transition-colors shrink-0 cursor-pointer"
              >
                {isSubmittingContact
                  ? tx(lang, 'Gemmer...', 'Saving...')
                  : tx(lang, 'Gem Kontaktperson', 'Save Contact')}
              </button>
            </div>
          </div>
        )}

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
    </div>
  );
}