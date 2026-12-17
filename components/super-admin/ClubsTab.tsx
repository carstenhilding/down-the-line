// components/super-admin/ClubsTab.tsx
'use client';

import React, { useState } from 'react';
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
} from 'lucide-react';
import {
  UserRole,
  SubscriptionLevel,
  DTLClub,
  DTLClubContact,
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
  isCreatePanelOpen: boolean;
  canManageClubs: boolean;
  onCloseCreatePanel: () => void;
  onSelectClub: (clubId: string) => void;
  onDeleteConfirm: (target: NonNullable<DeleteConfirmState>) => void;
  onRestoreClub: (id: string) => void;
  onFeedback: (msg: FeedbackMessage | null) => void;
  onRefreshData: () => Promise<void>;
}

const EMPTY_PRIMARY_CONTACT = {
  name: '',
  role: '',
  email: '',
  phone: '',
};

export default function ClubsTab({
  lang,
  clubs,
  isCreatePanelOpen,
  canManageClubs,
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
  const [adminAuthMode, setAdminAuthMode] = useState<'invite' | 'manual'>('invite');
  const [adminPassword, setAdminPassword] = useState('');
  const [showAdminPassword, setShowAdminPassword] = useState(false);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const passwordCheck = validateStrongPassword(adminPassword);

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

      // 4. Opret Klub-Admin brugerprofil i Firestore koblet til Firebase Auth UID
      let adminCreated = false;
      if (shouldCreateAdminLogin && createdAuthUid) {
        await setDoc(doc(db, 'users', createdAuthUid), {
          authUid: createdAuthUid,
          name: primaryContact.name.trim(),
          fullName: primaryContact.name.trim(),
          email: cleanContactEmail,
          phone: primaryContact.phone.trim(),
          title:
            primaryContact.role.trim() ||
            tx(lang, 'Klub Administrator', 'Club Administrator'),
          role: UserRole.ClubAdmin,
          secondaryRoles: [],
          subscriptionLevel: newClub.subscriptionLevel,
          clubId: docRef.id,
          clubName: newClub.name.trim(),
          country: newClub.country,
          isActive: true,
          isDTLStaff: false,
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
                `Klubben "${newClub.name}" blev oprettet, og mail til valg af adgangskode er sendt til Klub-Admin (${cleanContactEmail}).`,
                `Club "${newClub.name}" was created, and a password setup email was sent to Club Admin (${cleanContactEmail}).`
              )
            : tx(
                lang,
                `Klubben "${newClub.name}" og Klub-Admin (${cleanContactEmail}) blev oprettet, men invitationsmailen kunne ikke sendes automatisk.`,
                `Club "${newClub.name}" and Club Admin (${cleanContactEmail}) were created, but the invite email could not be sent automatically.`
              )
          : tx(
              lang,
              `Klubben "${newClub.name}" og login for Klub-Admin (${cleanContactEmail}) blev oprettet.`,
              `Club "${newClub.name}" and login for Club Admin (${cleanContactEmail}) were created.`
            )
        : tx(
            lang,
            `Klubben "${newClub.name}" blev oprettet med ID: ${docRef.id}`,
            `Club "${newClub.name}" was created with ID: ${docRef.id}`
          );

      onFeedback({
        type: 'success',
        text: successText,
      });

      setNewClub(EMPTY_CLUB_FORM);
      setPrimaryContact(EMPTY_PRIMARY_CONTACT);
      setCreateAsClubAdmin(true);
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
                  <div className="h-14 w-14 bg-neutral-100 rounded-lg flex items-center justify-center border border-neutral-200 overflow-hidden shrink-0">
                    {logoPreview ? (
                      <img
                        src={logoPreview}
                        alt="Logo preview"
                        className="h-full w-full object-cover"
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
                    'Opret også automatisk kontaktpersonen som Klub-Administrator med login',
                    'Also automatically create this contact as a Club Administrator with login'
                  )}
                </span>
              </label>

              {createAsClubAdmin && (
                <div className="pt-2.5 border-t border-neutral-200 bg-white border rounded-md p-2.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className={UI_CLASSES.label}>
                      {tx(lang, 'Login & Adgangskode til Klub-Admin', 'Club Admin Login & Password')}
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
                        'Anbefalet til rigtige klubber: Kontoen oprettes med en tilfældig sikkerhedskode i baggrunden, og Klub-Administratoren modtager en mail til selv at vælge sin adgangskode.',
                        'Recommended for real clubs: The account is created with a random background secret, and the Club Administrator receives an email to set their own password.'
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

      <div className="bg-white rounded-lg border border-neutral-200 overflow-hidden">
        <div
          className={`border-b border-neutral-200 bg-neutral-50 flex flex-col sm:flex-row sm:items-center justify-between gap-1 ${GLOBAL_SPACING.card}`}
        >
          <div>
            <span className={UI_CLASSES.label}>
              {tx(lang, 'Organisationer', 'Organizations')}
            </span>
            <h2 className="text-xs 2xl:text-sm font-black uppercase tracking-wider text-neutral-900">
              {tx(lang, 'Oprettede Klubber', 'Registered Clubs')} ({clubs.length})
            </h2>
          </div>
          <span className="text-[10px] font-medium text-neutral-500">
            {tx(
              lang,
              'Klik på en klub for at administrere kontaktpersoner, hold og brugere',
              'Click a club to manage its contacts, teams, and users'
            )}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-neutral-200">
            <thead className="bg-white">
              <tr>
                <th
                  className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                >
                  {tx(lang, 'Klub', 'Club')}
                </th>
                <th
                  className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                >
                  {tx(lang, 'Kontaktperson', 'Contact Person')}
                </th>
                <th
                  className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                >
                  {tx(lang, 'Land', 'Country')}
                </th>
                <th
                  className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                >
                  {tx(lang, 'Abonnement', 'Subscription')}
                </th>
                <th
                  className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                >
                  Status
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
              {clubs.map((club: any) => {
                const contactsList: DTLClubContact[] = club.contacts || [];
                const primary =
                  contactsList.find((c) => c.isPrimary) || contactsList[0] || null;

                return (
                  <tr
                    key={club.id}
                    onClick={() => onSelectClub(club.id)}
                    className="hover:bg-neutral-50 transition-colors cursor-pointer group"
                  >
                    <td className={`${GLOBAL_SPACING.cell} whitespace-nowrap`}>
                      <div className="flex items-center gap-2.5">
                        <div className="h-8 w-8 bg-neutral-100 rounded-md flex items-center justify-center overflow-hidden border border-neutral-200 shrink-0">
                          {club.logoUrl ? (
                            <img
                              src={club.logoUrl}
                              alt={club.name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <span className="text-[10px] font-black text-neutral-600">
                              {club.name ? club.name.substring(0, 2).toUpperCase() : 'DT'}
                            </span>
                          )}
                        </div>
                        <div>
                          <div className="text-xs font-bold text-neutral-900 group-hover:text-orange-600 transition-colors">
                            {club.name}
                          </div>
                          <div className="text-[10px] text-neutral-400 font-mono">
                            {club.id}
                          </div>
                        </div>
                      </div>
                    </td>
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
                    <td
                      className={`${GLOBAL_SPACING.cell} whitespace-nowrap text-xs text-neutral-600`}
                    >
                      {getCountryName(club.country, lang)}
                    </td>
                    <td className={`${GLOBAL_SPACING.cell} whitespace-nowrap`}>
                      <span className="px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded bg-white text-neutral-900 border border-neutral-900">
                        {club.subscriptionLevel}
                      </span>
                    </td>
                    <td className={`${GLOBAL_SPACING.cell} whitespace-nowrap`}>
                      <span
                        className={`px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded ${getStatusBadge(
                          club.isActive
                        )}`}
                      >
                        {club.isActive !== false
                          ? tx(lang, 'Aktiv', 'Active')
                          : tx(lang, 'Inaktiv', 'Inactive')}
                      </span>
                    </td>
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
                                title={tx(lang, 'Slet klub permanent', 'Delete club permanently')}
                                aria-label={tx(
                                  lang,
                                  'Slet klub permanent',
                                  'Delete club permanently'
                                )}
                                className="inline-flex items-center justify-center p-1 rounded-md border border-neutral-200 bg-white text-neutral-400 hover:border-orange-500 hover:bg-orange-500 hover:text-white transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
              {clubs.length === 0 && (
                <tr>
                  <td
                    colSpan={canManageClubs ? 6 : 5}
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