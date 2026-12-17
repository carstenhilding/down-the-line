// components/super-admin/StaffTab.tsx
'use client';

import React, { useState } from 'react';
import {
  X,
  Lock,
  RefreshCw,
  RotateCcw,
  Sliders,
  Camera,
  User as UserIcon,
  Trash2,
  KeyRound,
  Eye,
  EyeOff,
  Mail,
  Sparkles,
  Check,
} from 'lucide-react';
import {
  UserRole,
  SubscriptionLevel,
  DTLUser,
  DTLStaffPermissions,
  FULL_OWNER_PERMISSIONS,
} from '@/lib/server/data';
import { useUser } from '@/components/UserContext';
import { db } from '@/firebase/config';
import {
  createAuthUserAsAdmin,
  inviteAuthUserAsAdmin,
  generateStrongPassword,
  validateStrongPassword,
  PASSWORD_MIN_LENGTH,
} from '@/firebase/auth';
import { setDoc, serverTimestamp, doc } from 'firebase/firestore';
import {
  GLOBAL_SPACING,
  UI_CLASSES,
  EMPTY_STAFF_FORM,
  dtlStaffRoles,
  dtlRolePresets,
  permissionLabels,
  DeleteConfirmState,
  FeedbackMessage,
  tx,
  getRoleLabel,
  getStatusBadge,
  uploadUserPhoto,
} from './superAdminConfig';

interface StaffTabProps {
  lang: string;
  ownerRecord: DTLUser;
  dtlStaffMembers: DTLUser[];
  isCreatePanelOpen: boolean;
  onCloseCreatePanel: () => void;
  onSelectProfileUser: (user: DTLUser) => void;
  onEditStaffPermissions: (staffWithPerms: any) => void;
  onDeleteConfirm: (target: NonNullable<DeleteConfirmState>) => void;
  onRestoreUser: (id: string) => void;
  onFeedback: (msg: FeedbackMessage | null) => void;
  onRefreshData: () => Promise<void>;
}

export default function StaffTab({
  lang,
  ownerRecord,
  dtlStaffMembers,
  isCreatePanelOpen,
  onCloseCreatePanel,
  onSelectProfileUser,
  onEditStaffPermissions,
  onDeleteConfirm,
  onRestoreUser,
  onFeedback,
  onRefreshData,
}: StaffTabProps) {
  const isEn = lang === 'en';
  const { user: currentUser } = useUser();
  const isCurrentUserOwner = currentUser?.role === UserRole.DTLOwner;

  const [newStaff, setNewStaff] = useState(EMPTY_STAFF_FORM);
  const [authMode, setAuthMode] = useState<'invite' | 'manual'>('invite');
  const [staffPassword, setStaffPassword] = useState('');
  const [showStaffPassword, setShowStaffPassword] = useState(false);
  const [dtlPermissions, setDtlPermissions] = useState<DTLStaffPermissions>(
    dtlRolePresets[UserRole.DTLSales].permissions
  );
  const [staffPhotoFile, setStaffPhotoFile] = useState<File | null>(null);
  const [staffPhotoPreview, setStaffPhotoPreview] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const passwordCheck = validateStrongPassword(staffPassword);

  const handleStaffRoleChange = (selectedRole: UserRole) => {
    setNewStaff({ ...newStaff, role: selectedRole });
    if (dtlRolePresets[selectedRole]) {
      setDtlPermissions({ ...dtlRolePresets[selectedRole].permissions });
    }
  };

  const handleStaffPhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setStaffPhotoFile(file);
      setStaffPhotoPreview(URL.createObjectURL(file));
    }
  };

  const handleGenerateStaffPassword = () => {
    setStaffPassword(generateStrongPassword(16));
    setShowStaffPassword(true);
  };

  const toggleDtlPermission = (permission: keyof DTLStaffPermissions) => {
    if (newStaff.role === UserRole.DTLOwner) return;
    setDtlPermissions((prev) => ({
      ...prev,
      [permission]: !prev[permission],
    }));
  };

  const handleEnsureOwnerProfile = async () => {
    setIsSubmitting(true);
    onFeedback(null);
    try {
      const ownerRef = doc(db, 'users', 'owner-carsten-hilding');
      await setDoc(
        ownerRef,
        {
          name: 'Carsten Hilding Larsen',
          fullName: 'Carsten Hilding Larsen',
          email: 'carstenhilding@gmail.com',
          title: 'Founder & Owner',
          role: UserRole.DTLOwner,
          subscriptionLevel: 'Enterprise',
          isDTLStaff: true,
          isOwner: true,
          isActive: true,
          customPermissions: FULL_OWNER_PERMISSIONS,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      onFeedback({
        type: 'success',
        text: tx(
          lang,
          'Ejer-profil (Carsten Hilding Larsen) er synkroniseret og låst med fulde rettigheder i databasen.',
          'Owner profile (Carsten Hilding Larsen) is synced and locked with full permissions in Firestore.'
        ),
      });
      await onRefreshData();
    } catch (error) {
      console.error('Error syncing owner profile:', error);
      onFeedback({
        type: 'error',
        text: tx(lang, 'Kunne ikke synkronisere ejer-profil.', 'Could not sync owner profile.'),
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateDTLStaff = async () => {
    if (!newStaff.name.trim() || !newStaff.email.trim()) {
      onFeedback({
        type: 'error',
        text: tx(
          lang,
          'Navn og email er påkrævet for en DTL-medarbejder.',
          'Name and email are required for a DTL staff member.'
        ),
      });
      return;
    }

    if (authMode === 'manual' && !passwordCheck.isValid) {
      onFeedback({
        type: 'error',
        text: tx(
          lang,
          `Adgangskoden skal være mindst ${PASSWORD_MIN_LENGTH} tegn og indeholde både store bogstaver, små bogstaver og tal.`,
          `Password must be at least ${PASSWORD_MIN_LENGTH} characters and include uppercase, lowercase, and numbers.`
        ),
      });
      return;
    }

    setIsSubmitting(true);
    onFeedback(null);

    try {
      const cleanEmail = newStaff.email.trim().toLowerCase();

      // 1. Opret rigtigt Firebase Auth login (invitation eller stærk manuel kode) uden at logge Super Admin ud
      let createdUid = '';
      let inviteSent = false;

      if (authMode === 'invite') {
        const inviteResult = await inviteAuthUserAsAdmin(cleanEmail);
        createdUid = inviteResult.uid;
        inviteSent = inviteResult.inviteSent;
      } else {
        const manualResult = await createAuthUserAsAdmin(cleanEmail, staffPassword.trim());
        createdUid = manualResult.uid;
      }

      // 2. Upload evt. profilbillede
      let uploadedPhotoUrl = '';
      if (staffPhotoFile) {
        uploadedPhotoUrl = await uploadUserPhoto(staffPhotoFile);
      }

      // 3. Gem DTL-medarbejderen i Firestore koblet til Firebase Auth UID
      const staffData = {
        authUid: createdUid,
        name: newStaff.name.trim(),
        fullName: newStaff.name.trim(),
        email: cleanEmail,
        title: newStaff.title.trim() || getRoleLabel(newStaff.role, lang),
        role: newStaff.role,
        subscriptionLevel: 'Enterprise' as SubscriptionLevel,
        clubId: null,
        isActive: true,
        isDTLStaff: true,
        isOwner: newStaff.role === UserRole.DTLOwner,
        photoUrl: uploadedPhotoUrl,
        phone: newStaff.phone.trim(),
        birthDate: newStaff.birthDate,
        address: newStaff.address.trim(),
        postalCode: newStaff.postalCode.trim(),
        city: newStaff.city.trim(),
        country: newStaff.country,
        customPermissions:
          newStaff.role === UserRole.DTLOwner ? FULL_OWNER_PERMISSIONS : dtlPermissions,
        createdAt: serverTimestamp(),
      };

      await setDoc(doc(db, 'users', createdUid), staffData);

      const roleText = getRoleLabel(newStaff.role, lang);
      const successText =
        authMode === 'invite'
          ? inviteSent
            ? tx(
                lang,
                `DTL-medarbejder "${newStaff.name}" (${roleText}) blev oprettet, og mail til valg af adgangskode er sendt til ${cleanEmail}.`,
                `DTL staff member "${newStaff.name}" (${roleText}) was created, and a password setup email was sent to ${cleanEmail}.`
              )
            : tx(
                lang,
                `DTL-medarbejder "${newStaff.name}" (${roleText}) blev oprettet (${cleanEmail}), men invitationsmailen kunne ikke sendes automatisk.`,
                `DTL staff member "${newStaff.name}" (${roleText}) was created (${cleanEmail}), but the invite email could not be sent automatically.`
              )
          : tx(
              lang,
              `DTL-medarbejder "${newStaff.name}" (${roleText}) blev oprettet med login (${cleanEmail}).`,
              `DTL staff member "${newStaff.name}" (${roleText}) was created with login (${cleanEmail}).`
            );

      onFeedback({
        type: 'success',
        text: successText,
      });

      setNewStaff(EMPTY_STAFF_FORM);
      setAuthMode('invite');
      setStaffPassword('');
      setShowStaffPassword(false);
      setStaffPhotoFile(null);
      setStaffPhotoPreview(null);
      setDtlPermissions(dtlRolePresets[UserRole.DTLSales].permissions);
      onCloseCreatePanel();
      await onRefreshData();
    } catch (error: any) {
      console.error('Error creating DTL staff:', error);
      let errorText = tx(
        lang,
        'Kunne ikke oprette medarbejderen.',
        'Could not create staff member.'
      );

      if (error?.code === 'auth/email-already-in-use') {
        errorText = tx(
          lang,
          'Denne email findes allerede i Firebase Login. Brug en anden email.',
          'This email is already registered in Firebase Auth. Please use another email.'
        );
      } else if (error?.code === 'auth/invalid-email') {
        errorText = tx(
          lang,
          'Email-adressen er ugyldig.',
          'The email address is invalid.'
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

  const renderAvatar = (name?: string, photoUrl?: string, highlightOrange = false) => {
    const initials = (name || 'D').trim().substring(0, 2).toUpperCase();
    return (
      <div
        className={`w-8 h-8 rounded-md flex items-center justify-center font-black text-[10px] shrink-0 overflow-hidden ${
          photoUrl
            ? 'bg-neutral-100 border border-neutral-200'
            : highlightOrange
            ? 'bg-orange-500 text-white'
            : 'bg-neutral-100 text-neutral-900 border border-neutral-200'
        }`}
      >
        {photoUrl ? (
          <img src={photoUrl} alt={name || 'User'} className="w-full h-full object-cover" />
        ) : (
          initials
        )}
      </div>
    );
  };

  return (
    <div className={GLOBAL_SPACING.stack}>
      {/* OWNER STATUS BAR */}
      <div
        onClick={() => onSelectProfileUser(ownerRecord)}
        className={`bg-neutral-950 rounded-lg border border-neutral-800 hover:border-orange-500/60 transition-colors text-white flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3 cursor-pointer ${GLOBAL_SPACING.card}`}
      >
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-orange-500 text-white font-black text-xs flex items-center justify-center shrink-0 overflow-hidden">
            {ownerRecord.photoUrl ? (
              <img
                src={ownerRecord.photoUrl}
                alt={ownerRecord.name}
                className="w-full h-full object-cover"
              />
            ) : (
              'CH'
            )}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xs 2xl:text-sm font-black uppercase tracking-wider text-white">
                {ownerRecord.name || 'Carsten Hilding Larsen'}
              </h2>
              <span className="bg-orange-500 text-white text-[8px] font-black px-1.5 py-0.5 rounded uppercase tracking-wider">
                Founder & Owner
              </span>
              <span className="bg-neutral-900 text-neutral-300 border border-neutral-700 text-[8px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wider">
                Root Access (8/8)
              </span>
            </div>
            <p className="text-[11px] text-neutral-400 mt-0.5">
              {ownerRecord.email || 'carstenhilding@gmail.com'}
              {ownerRecord.phone ? ` · ${ownerRecord.phone}` : ''} ·{' '}
              {tx(
                lang,
                'Klik for at åbne adressekort & billede.',
                'Click to open profile card & photo.'
              )}
            </p>
          </div>
        </div>

        {/* Teknisk synkroniseringsknap: Kun synlig for Ejer */}
        {isCurrentUserOwner && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleEnsureOwnerProfile();
            }}
            disabled={isSubmitting}
            className="bg-white hover:bg-orange-500 hover:text-white text-neutral-900 text-[10px] font-black uppercase tracking-wider py-1.5 px-3 rounded-md transition-colors shrink-0 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3 h-3 ${isSubmitting ? 'animate-spin' : ''}`} />
            {tx(lang, 'Synkroniser Ejer-Profil', 'Sync Owner Profile')}
          </button>
        )}
      </div>

      {/* OPRET DTL MEDARBEJDER */}
      {isCreatePanelOpen && (
        <div className="bg-white rounded-lg border border-neutral-200 overflow-hidden">
          <div
            className={`border-b border-neutral-200 bg-neutral-50 flex items-center justify-between ${GLOBAL_SPACING.card}`}
          >
            <div>
              <span className={UI_CLASSES.label}>
                {tx(lang, 'DTL Intern Adgang', 'DTL Internal Access')}
              </span>
              <h2 className="text-xs 2xl:text-sm font-black uppercase tracking-wider text-neutral-900">
                {tx(
                  lang,
                  'Opret DTL Medarbejder & Rettigheder',
                  'Create DTL Staff & Permissions'
                )}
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
            <div className={`grid grid-cols-1 lg:grid-cols-12 ${GLOBAL_SPACING.grid}`}>
              {/* Venstre: Foto, Stamdata & Adresse */}
              <div className="lg:col-span-5 space-y-3">
                <div className="flex items-center gap-3 pb-1">
                  <div className="w-14 h-14 rounded-lg bg-neutral-100 border border-neutral-200 overflow-hidden flex items-center justify-center shrink-0">
                    {staffPhotoPreview ? (
                      <img
                        src={staffPhotoPreview}
                        alt="Preview"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <UserIcon className="w-5 h-5 text-neutral-400" />
                    )}
                  </div>
                  <div>
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-neutral-200 bg-white text-[10px] font-bold uppercase tracking-wider text-neutral-900 hover:border-orange-500 hover:text-orange-600 transition-colors cursor-pointer">
                      <Camera className="w-3.5 h-3.5 text-orange-500" />
                      {tx(lang, 'Upload billede', 'Upload photo')}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleStaffPhotoChange}
                        className="hidden"
                      />
                    </label>
                    <p className="text-[10px] text-neutral-400 mt-1">
                      {tx(lang, 'Valgfrit profilbillede', 'Optional profile photo')}
                    </p>
                  </div>
                </div>

                <div className={`grid grid-cols-1 sm:grid-cols-2 ${GLOBAL_SPACING.grid}`}>
                  <div className="sm:col-span-2">
                    <label className={UI_CLASSES.label}>
                      {tx(lang, 'Fulde Navn *', 'Full Name *')}
                    </label>
                    <input
                      type="text"
                      name="dtl-new-staff-name"
                      autoComplete="off"
                      className={UI_CLASSES.input}
                      placeholder={tx(lang, 'F.eks. Anders Jensen', 'e.g. Alex Taylor')}
                      value={newStaff.name}
                      onChange={(e) => setNewStaff({ ...newStaff, name: e.target.value })}
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className={UI_CLASSES.label}>
                      {tx(lang, 'DTL Arbejds-email *', 'DTL Work Email *')}
                    </label>
                    <input
                      type="email"
                      name="dtl-new-staff-email"
                      autoComplete="off"
                      className={UI_CLASSES.input}
                      placeholder="name@downtheline.com"
                      value={newStaff.email}
                      onChange={(e) => setNewStaff({ ...newStaff, email: e.target.value })}
                    />
                  </div>

                  {/* SIKKER LOGIN-OPSÆTNING */}
                  <div className="sm:col-span-2 bg-neutral-50 border border-neutral-200 rounded-md p-2.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className={UI_CLASSES.label}>
                        {tx(lang, 'Login & Adgangskode', 'Login & Password')}
                      </span>
                      <span className="text-[9px] font-bold uppercase tracking-wider text-orange-600">
                        {authMode === 'invite'
                          ? tx(lang, 'Online-standard', 'Online standard')
                          : tx(lang, `Min. ${PASSWORD_MIN_LENGTH} tegn`, `Min. ${PASSWORD_MIN_LENGTH} chars`)}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 bg-neutral-200/70 p-0.5 rounded-md">
                      <button
                        type="button"
                        onClick={() => setAuthMode('invite')}
                        className={`py-1.5 px-2 rounded text-[9px] font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                          authMode === 'invite'
                            ? 'bg-white text-orange-600 shadow-sm ring-1 ring-neutral-200'
                            : 'text-neutral-600 hover:text-neutral-900'
                        }`}
                      >
                        <Mail className="w-3 h-3 shrink-0" />
                        <span>{tx(lang, 'Send invitationsmail', 'Send invite email')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setAuthMode('manual')}
                        className={`py-1.5 px-2 rounded text-[9px] font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                          authMode === 'manual'
                            ? 'bg-white text-orange-600 shadow-sm ring-1 ring-neutral-200'
                            : 'text-neutral-600 hover:text-neutral-900'
                        }`}
                      >
                        <KeyRound className="w-3 h-3 shrink-0" />
                        <span>{tx(lang, 'Sæt kode manuelt (Test)', 'Manual password (Test)')}</span>
                      </button>
                    </div>

                    {authMode === 'invite' ? (
                      <p className="text-[11px] text-neutral-600 leading-relaxed">
                        {tx(
                          lang,
                          'Anbefalet til rigtige medarbejdere: Kontoen oprettes med en tilfældig sikkerhedskode i baggrunden, og medarbejderen modtager en mail til selv at vælge sin adgangskode.',
                          'Recommended for real staff: The account is created with a random background secret, and the employee receives an email to set their own password.'
                        )}
                      </p>
                    ) : (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-[9px] font-bold uppercase tracking-tight text-neutral-500">
                            {tx(lang, 'Stærk Adgangskode *', 'Strong Password *')}
                          </label>
                          <button
                            type="button"
                            onClick={handleGenerateStaffPassword}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-black hover:bg-neutral-800 text-white text-[9px] font-bold uppercase tracking-wider transition-colors cursor-pointer"
                          >
                            <Sparkles className="w-2.5 h-2.5 text-orange-500" />
                            {tx(lang, 'Generer stærk kode', 'Generate strong')}
                          </button>
                        </div>

                        <div className="relative">
                          <KeyRound className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type={showStaffPassword ? 'text' : 'password'}
                            name="dtl-new-staff-password"
                            autoComplete="new-password"
                            className={`${UI_CLASSES.input} pl-8 pr-8 font-mono`}
                            placeholder={tx(lang, 'Min. 12 tegn (A-z + 0-9)', 'Min. 12 chars (A-z + 0-9)')}
                            value={staffPassword}
                            onChange={(e) => setStaffPassword(e.target.value)}
                          />
                          <button
                            type="button"
                            onClick={() => setShowStaffPassword((prev) => !prev)}
                            aria-label={tx(lang, 'Vis/skjul adgangskode', 'Show/hide password')}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-900 cursor-pointer"
                          >
                            {showStaffPassword ? (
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

                  <div>
                    <label className={UI_CLASSES.label}>{tx(lang, 'Telefon', 'Phone')}</label>
                    <input
                      type="tel"
                      className={UI_CLASSES.input}
                      placeholder="+45 12 34 56 78"
                      value={newStaff.phone}
                      onChange={(e) => setNewStaff({ ...newStaff, phone: e.target.value })}
                    />
                  </div>

                  <div>
                    <label className={UI_CLASSES.label}>
                      {tx(lang, 'Stilling / Titel', 'Job Title')}
                    </label>
                    <input
                      type="text"
                      className={UI_CLASSES.input}
                      placeholder="Head of Sales"
                      value={newStaff.title}
                      onChange={(e) => setNewStaff({ ...newStaff, title: e.target.value })}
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
                      value={newStaff.address}
                      onChange={(e) => setNewStaff({ ...newStaff, address: e.target.value })}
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
                      value={newStaff.postalCode}
                      onChange={(e) =>
                        setNewStaff({ ...newStaff, postalCode: e.target.value })
                      }
                    />
                  </div>

                  <div>
                    <label className={UI_CLASSES.label}>{tx(lang, 'By', 'City')}</label>
                    <input
                      type="text"
                      className={UI_CLASSES.input}
                      placeholder="Esbjerg"
                      value={newStaff.city}
                      onChange={(e) => setNewStaff({ ...newStaff, city: e.target.value })}
                    />
                  </div>
                </div>

                <div>
                  <label className={UI_CLASSES.label}>
                    {tx(lang, 'DTL Rolle & Adgangsniveau *', 'DTL Role & Access Level *')}
                  </label>
                  <select
                    className={UI_CLASSES.select}
                    value={newStaff.role}
                    onChange={(e) => handleStaffRoleChange(e.target.value as UserRole)}
                  >
                    {dtlStaffRoles.map((role) => (
                      <option key={role} value={role}>
                        {getRoleLabel(role, lang)}
                      </option>
                    ))}
                  </select>

                  {dtlRolePresets[newStaff.role] && (
                    <div className="mt-2 p-2.5 bg-neutral-50 border border-neutral-200 rounded-md">
                      <div className="text-[9px] font-bold text-orange-600 uppercase tracking-wider mb-0.5">
                        {tx(lang, 'Rolle-beskrivelse', 'Role Description')}
                      </div>
                      <p className="text-[11px] text-neutral-600 leading-relaxed">
                        {isEn
                          ? dtlRolePresets[newStaff.role].descriptionEn
                          : dtlRolePresets[newStaff.role].descriptionDa}
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Højre: 8 Granulære Toggles */}
              <div
                className={`lg:col-span-7 bg-neutral-950 rounded-lg border border-neutral-800 text-white flex flex-col justify-between ${GLOBAL_SPACING.card}`}
              >
                <div>
                  <div className="flex items-center justify-between mb-3 pb-2.5 border-b border-neutral-800">
                    <div>
                      <h3 className="text-xs font-black uppercase tracking-wider text-white">
                        {tx(
                          lang,
                          'Granulær Rettigheds-Matrix (IAM)',
                          'Granular Permission Matrix (IAM)'
                        )}
                      </h3>
                      <p className="text-[10px] text-neutral-400">
                        {tx(
                          lang,
                          'Slå individuelle beføjelser til eller fra',
                          'Toggle individual capabilities on or off'
                        )}
                      </p>
                    </div>
                    <span className="text-[9px] bg-neutral-900 text-orange-500 px-2 py-0.5 rounded font-black uppercase border border-orange-500/30">
                      {Object.values(dtlPermissions).filter(Boolean).length} / 8{' '}
                      {tx(lang, 'Aktive', 'Active')}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {permissionLabels.map((perm) => {
                      const isChecked =
                        newStaff.role === UserRole.DTLOwner ? true : dtlPermissions[perm.key];
                      return (
                        <label
                          key={perm.key}
                          className={`flex items-start gap-2.5 p-2.5 rounded-md border transition-colors cursor-pointer ${
                            isChecked
                              ? 'bg-neutral-900 border-orange-500/60'
                              : 'bg-neutral-900/40 border-neutral-800 opacity-75 hover:opacity-100'
                          }`}
                        >
                          <input
                            type="checkbox"
                            disabled={newStaff.role === UserRole.DTLOwner}
                            checked={isChecked}
                            onChange={() => toggleDtlPermission(perm.key)}
                            className="mt-0.5 w-3.5 h-3.5 accent-orange-500 rounded cursor-pointer"
                          />
                          <div>
                            <div className="text-[11px] font-bold text-white leading-tight">
                              {isEn ? perm.labelEn : perm.labelDa}
                            </div>
                            <div className="text-[10px] text-neutral-400 mt-0.5 leading-snug">
                              {isEn ? perm.subEn : perm.subDa}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="mt-3 pt-2.5 border-t border-neutral-800 flex flex-wrap items-center justify-between gap-2 text-[10px] text-neutral-400">
                  <span className="inline-flex items-center gap-1.5">
                    <Lock className="w-3 h-3 text-orange-500" />
                    DTL Zero-Trust Security
                  </span>
                  <button
                    type="button"
                    onClick={() => setDtlPermissions(dtlRolePresets[newStaff.role].permissions)}
                    className="text-orange-500 hover:underline font-bold uppercase tracking-wider text-[9px] cursor-pointer"
                  >
                    {tx(lang, 'Nulstil til standard', 'Reset to default')}
                  </button>
                </div>
              </div>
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
                onClick={handleCreateDTLStaff}
                disabled={isSubmitting}
                className="px-4 py-1.5 rounded-md bg-black hover:bg-neutral-900 text-white text-[10px] font-black uppercase tracking-wider transition-colors cursor-pointer"
              >
                {isSubmitting
                  ? tx(lang, 'Opretter...', 'Creating...')
                  : authMode === 'invite'
                  ? tx(lang, 'Opret & Send Invitation', 'Create & Send Invite')
                  : tx(lang, 'Opret DTL Medarbejder', 'Create DTL Staff')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TABEL OVER DTL ANSATTE */}
      <div className="bg-white rounded-lg border border-neutral-200 overflow-hidden">
        <div
          className={`border-b border-neutral-200 bg-neutral-50 flex flex-col sm:flex-row sm:items-center justify-between gap-1 ${GLOBAL_SPACING.card}`}
        >
          <div>
            <span className={UI_CLASSES.label}>Down The Line Backoffice</span>
            <h2 className="text-xs 2xl:text-sm font-black uppercase tracking-wider text-neutral-900">
              {tx(lang, 'DTL Stab & Medarbejdere', 'DTL Staff & Employees')} (
              {dtlStaffMembers.length})
            </h2>
          </div>
          <span className="text-[10px] font-medium text-neutral-500">
            {tx(
              lang,
              'Klik på en medarbejder for at se eller redigere adressekort',
              'Click an employee to view or edit profile card'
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
                  {tx(lang, 'Medarbejder', 'Employee')}
                </th>
                <th
                  className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                >
                  {tx(lang, 'DTL Rolle', 'DTL Role')}
                </th>
                <th
                  className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                >
                  {tx(lang, 'Aktive Beføjelser', 'Active Permissions')}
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
            <tbody className="bg-white divide-y divide-neutral-100">
              {dtlStaffMembers.map((staff: any) => {
                const isOwnerRow =
                  staff.email === 'carstenhilding@gmail.com' ||
                  staff.role === UserRole.DTLOwner ||
                  staff.isOwner;
                const perms = isOwnerRow
                  ? FULL_OWNER_PERMISSIONS
                  : staff.customPermissions || {};
                const activePermCount = Object.values(perms).filter(Boolean).length;
                const badgeStyle =
                  dtlRolePresets[staff.role]?.badgeColor || 'bg-neutral-900 text-white';

                return (
                  <tr
                    key={staff.id}
                    onClick={() => onSelectProfileUser(staff)}
                    className="hover:bg-neutral-50 transition-colors cursor-pointer group"
                  >
                    <td className={GLOBAL_SPACING.cell}>
                      <div className="flex items-center gap-2.5">
                        {renderAvatar(staff.name, staff.photoUrl, isOwnerRow)}
                        <div>
                          <div className="text-xs font-bold text-neutral-900 group-hover:text-orange-600 transition-colors flex items-center gap-1.5">
                            {staff.name || tx(lang, 'Unavngivet', 'Unnamed')}
                            {isOwnerRow && (
                              <span className="text-[8px] bg-black text-orange-500 px-1.5 py-0.5 rounded font-black uppercase tracking-wider">
                                {tx(lang, 'Ejer', 'Owner')}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-neutral-500">
                            {[staff.title, staff.email, staff.phone].filter(Boolean).join(' · ')}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className={`${GLOBAL_SPACING.cell} whitespace-nowrap`}>
                      <span
                        className={`px-2 py-0.5 inline-flex text-[9px] font-black uppercase tracking-wider rounded ${badgeStyle}`}
                      >
                        {getRoleLabel(staff.role, lang)}
                      </span>
                    </td>
                    <td className={GLOBAL_SPACING.cell}>
                      <div className="flex flex-wrap items-center gap-1 max-w-md">
                        {isOwnerRow ? (
                          <span className="text-[10px] font-black uppercase tracking-wider text-orange-600">
                            {tx(lang, 'Fuld Systemadgang (8/8)', 'Full System Access (8/8)')}
                          </span>
                        ) : (
                          <>
                            <span className="text-[10px] font-bold text-neutral-900 mr-1">
                              {activePermCount}/8
                            </span>
                            {permissionLabels
                              .filter((p) => perms[p.key])
                              .map((p) => (
                                <span
                                  key={p.key}
                                  className="text-[9px] font-bold uppercase tracking-tight bg-neutral-100 text-neutral-700 px-1.5 py-0.5 rounded border border-neutral-200"
                                >
                                  {(isEn ? p.labelEn : p.labelDa).split(' ')[0]}
                                </span>
                              ))}
                          </>
                        )}
                      </div>
                    </td>
                    <td className={`${GLOBAL_SPACING.cell} whitespace-nowrap`}>
                      <span
                        className={`px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded ${getStatusBadge(
                          staff.isActive
                        )}`}
                      >
                        {staff.isActive !== false
                          ? tx(lang, 'Aktiv', 'Active')
                          : tx(lang, 'Inaktiv', 'Inactive')}
                      </span>
                    </td>
                    <td
                      className={`${GLOBAL_SPACING.cell} whitespace-nowrap text-right`}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            onEditStaffPermissions({ ...staff, customPermissions: perms })
                          }
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-neutral-200 bg-white text-[9px] font-bold uppercase tracking-wider text-neutral-900 hover:border-orange-500 hover:text-orange-600 transition-colors cursor-pointer"
                        >
                          <Sliders className="w-3 h-3" />
                          {tx(lang, 'Adgang', 'Access')}
                        </button>
                        {!isOwnerRow && (
                          <>
                            {staff.isActive !== false ? (
                              <button
                                type="button"
                                onClick={() =>
                                  onDeleteConfirm({
                                    type: 'user',
                                    id: staff.id,
                                    name: staff.name || staff.email || staff.id,
                                    mode: 'soft',
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-neutral-200 bg-white text-[9px] font-bold uppercase tracking-wider text-neutral-500 hover:border-orange-500 hover:text-orange-600 transition-colors cursor-pointer"
                              >
                                {tx(lang, 'Deaktiver', 'Deactivate')}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onRestoreUser(staff.id)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-neutral-900 text-white text-[9px] font-bold uppercase tracking-wider hover:bg-orange-500 transition-colors cursor-pointer"
                              >
                                <RotateCcw className="w-3 h-3" />
                                {tx(lang, 'Gendan', 'Restore')}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                onDeleteConfirm({
                                  type: 'user',
                                  id: staff.id,
                                  name: staff.name || staff.email || staff.id,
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
                );
              })}
              {dtlStaffMembers.length === 0 && (
                <tr>
                  <td
                    colSpan={5}
                    className={`${GLOBAL_SPACING.cell} text-center text-xs text-neutral-400`}
                  >
                    {tx(lang, 'Ingen DTL-medarbejdere fundet.', 'No DTL staff members found.')}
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