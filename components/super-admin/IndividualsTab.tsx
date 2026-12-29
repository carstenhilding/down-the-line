// components/super-admin/IndividualsTab.tsx
'use client';

import React, { useState } from 'react';
import {
  X,
  Info,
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
import { UserRole, SubscriptionLevel, DTLUser } from '@/lib/server/data';
import { db } from '@/firebase/config';
import {
  createAuthUserAsAdmin,
  inviteAuthUserAsAdmin,
  generateStrongPassword,
  validateStrongPassword,
  PASSWORD_MIN_LENGTH,
} from '@/firebase/auth';
import { doc, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import {
  GLOBAL_SPACING,
  UI_CLASSES,
  EMPTY_USER_FORM,
  individualSubscriptionLevels,
  clubUserRoles,
  DeleteConfirmState,
  FeedbackMessage,
  tx,
  getRoleLabel,
  getSubDescription,
  getStatusBadge,
  uploadUserPhoto,
} from './superAdminConfig';

interface IndividualsTabProps {
  lang: string;
  standaloneUsers: DTLUser[];
  isCreatePanelOpen: boolean;
  canManageUsers: boolean;
  canManageSubscription: boolean;
  onCloseCreatePanel: () => void;
  onSelectProfileUser: (user: DTLUser) => void;
  onDeleteConfirm: (target: NonNullable<DeleteConfirmState>) => void;
  onRestoreUser: (id: string) => void;
  onFeedback: (msg: FeedbackMessage | null) => void;
  onRefreshData: () => Promise<void>;
}

export default function IndividualsTab({
  lang,
  standaloneUsers,
  isCreatePanelOpen,
  canManageUsers,
  canManageSubscription,
  onCloseCreatePanel,
  onSelectProfileUser,
  onDeleteConfirm,
  onRestoreUser,
  onFeedback,
  onRefreshData,
}: IndividualsTabProps) {
  const [newUser, setNewUser] = useState(EMPTY_USER_FORM);
  const [authMode, setAuthMode] = useState<'invite' | 'manual'>('invite');
  const [userPassword, setUserPassword] = useState('');
  const [showUserPassword, setShowUserPassword] = useState(false);
  const [userPhotoFile, setUserPhotoFile] = useState<File | null>(null);
  const [userPhotoPreview, setUserPhotoPreview] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Abonnements-skift på individuelle brugere
  const [pendingSubscriptions, setPendingSubscriptions] = useState<
    Record<string, SubscriptionLevel>
  >({});
  const [updatingSubUserId, setUpdatingSubUserId] = useState<string | null>(null);

  const passwordCheck = validateStrongPassword(userPassword);

  const handleUserPhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setUserPhotoFile(file);
      setUserPhotoPreview(URL.createObjectURL(file));
    }
  };

  const handleGeneratePassword = () => {
    setUserPassword(generateStrongPassword(16));
    setShowUserPassword(true);
  };

  const toggleSecondaryRole = (role: UserRole) => {
    setNewUser((prev) => {
      if (prev.secondaryRoles.includes(role)) {
        return { ...prev, secondaryRoles: prev.secondaryRoles.filter((r) => r !== role) };
      }
      return { ...prev, secondaryRoles: [...prev.secondaryRoles, role] };
    });
  };

  const handleSubscriptionSelect = (
    userId: string,
    currentLevel: SubscriptionLevel,
    nextLevel: SubscriptionLevel
  ) => {
    if (!canManageSubscription) return;
    setPendingSubscriptions((prev) => {
      const updated = { ...prev };
      if (nextLevel === currentLevel) {
        delete updated[userId];
      } else {
        updated[userId] = nextLevel;
      }
      return updated;
    });
  };

  const handleSaveUserSubscription = async (targetUser: DTLUser) => {
    if (!canManageSubscription) return;
    const nextLevel = pendingSubscriptions[targetUser.id];
    if (!nextLevel || nextLevel === targetUser.subscriptionLevel || updatingSubUserId) {
      return;
    }

    setUpdatingSubUserId(targetUser.id);
    onFeedback(null);

    try {
      await updateDoc(doc(db, 'users', targetUser.id), {
        subscriptionLevel: nextLevel,
        updatedAt: serverTimestamp(),
      });

      setPendingSubscriptions((prev) => {
        const updated = { ...prev };
        delete updated[targetUser.id];
        return updated;
      });

      onFeedback({
        type: 'success',
        text: tx(
          lang,
          `Abonnementet for "${targetUser.name || targetUser.email}" blev ændret til ${nextLevel}.`,
          `Subscription for "${targetUser.name || targetUser.email}" was updated to ${nextLevel}.`
        ),
      });
      await onRefreshData();
    } catch (error) {
      console.error('Error updating individual subscription:', error);
      onFeedback({
        type: 'error',
        text: tx(
          lang,
          'Kunne ikke opdatere brugerens abonnement. Prøv igen.',
          'Could not update user subscription. Please try again.'
        ),
      });
    } finally {
      setUpdatingSubUserId(null);
    }
  };

  const handleCreateStandaloneUser = async () => {
    if (!canManageUsers) return;

    if (!newUser.name.trim() || !newUser.email.trim()) {
      onFeedback({
        type: 'error',
        text: tx(lang, 'Navn og email er påkrævet.', 'Name and email are required.'),
      });
      return;
    }

    if (authMode === 'manual' && !passwordCheck.isValid) {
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

      if (authMode === 'invite') {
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

      // 3. Gem den individuelle bruger i Firestore under samme UID
      await setDoc(doc(db, 'users', createdUid), {
        authUid: createdUid,
        name: newUser.name.trim(),
        fullName: newUser.name.trim(),
        email: cleanEmail,
        title: newUser.title.trim(),
        role: newUser.primaryRole,
        secondaryRoles: newUser.secondaryRoles,
        subscriptionLevel: newUser.subscriptionLevel,
        clubId: null,
        clubName: null,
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
        authMode === 'invite'
          ? inviteSent
            ? tx(
                lang,
                `Individuel bruger "${newUser.name}" blev oprettet, og mail til valg af adgangskode er sendt til ${cleanEmail}.`,
                `Individual user "${newUser.name}" was created, and a password setup email was sent to ${cleanEmail}.`
              )
            : tx(
                lang,
                `Individuel bruger "${newUser.name}" blev oprettet (${cleanEmail}), men invitationsmailen kunne ikke sendes automatisk.`,
                `Individual user "${newUser.name}" was created (${cleanEmail}), but the invite email could not be sent automatically.`
              )
          : tx(
              lang,
              `Individuel bruger "${newUser.name}" blev oprettet med login (${cleanEmail}).`,
              `Individual user "${newUser.name}" was created with login (${cleanEmail}).`
            );

      onFeedback({
        type: 'success',
        text: successText,
      });

      setNewUser(EMPTY_USER_FORM);
      setAuthMode('invite');
      setUserPassword('');
      setShowUserPassword(false);
      setUserPhotoFile(null);
      setUserPhotoPreview(null);
      onCloseCreatePanel();
      await onRefreshData();
    } catch (error: any) {
      console.error('Error creating user:', error);
      let errorText = tx(
        lang,
        'Der skete en fejl. Kunne ikke oprette brugeren.',
        'Error. Could not create user.'
      );

      if (error?.code === 'auth/email-already-in-use') {
        errorText = tx(
          lang,
          'Denne email findes allerede i Firebase Login. Brug en anden email.',
          'This email is already registered in Firebase Auth. Please use another email.'
        );
      } else if (error?.code === 'auth/invalid-email') {
        errorText = tx(lang, 'Email-adressen er ugyldig.', 'The email address is invalid.');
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

  return (
    <div className={GLOBAL_SPACING.stack}>
      {isCreatePanelOpen && canManageUsers && (
        <div className="bg-white rounded-lg border border-neutral-200 overflow-hidden">
          <div
            className={`border-b border-neutral-200 bg-neutral-50 flex items-center justify-between ${GLOBAL_SPACING.card}`}
          >
            <div>
              <span className={UI_CLASSES.label}>
                {tx(lang, 'Selvkøb uden klub', 'Standalone License')}
              </span>
              <h2 className="text-xs 2xl:text-sm font-black uppercase tracking-wider text-neutral-900">
                {tx(lang, 'Opret Individuel Bruger', 'Create Individual User')}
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
              <div className="space-y-3">
                {/* Profilbillede upload */}
                <div className="flex items-center gap-3 pb-1">
                  <div className="w-14 h-14 rounded-lg bg-neutral-100 border border-neutral-200 overflow-hidden flex items-center justify-center shrink-0">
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
                  <div>
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-neutral-200 bg-white text-[10px] font-bold uppercase tracking-wider text-neutral-900 hover:border-orange-500 hover:text-orange-600 transition-colors cursor-pointer">
                      <Camera className="w-3.5 h-3.5 text-orange-500" />
                      {tx(lang, 'Upload billede', 'Upload photo')}
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleUserPhotoChange}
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
                    <label className={UI_CLASSES.label}>{tx(lang, 'Navn *', 'Name *')}</label>
                    <input
                      type="text"
                      name="dtl-individual-name"
                      autoComplete="off"
                      className={UI_CLASSES.input}
                      placeholder={tx(lang, 'Fulde navn', 'Full name')}
                      value={newUser.name}
                      onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={UI_CLASSES.label}>{tx(lang, 'Email *', 'Email *')}</label>
                    <input
                      type="email"
                      name="dtl-individual-email"
                      autoComplete="off"
                      className={UI_CLASSES.input}
                      placeholder="email@domain.com"
                      value={newUser.email}
                      onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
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
                          : tx(
                              lang,
                              `Min. ${PASSWORD_MIN_LENGTH} tegn`,
                              `Min. ${PASSWORD_MIN_LENGTH} chars`
                            )}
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
                          'Anbefalet til rigtige brugere: Kontoen oprettes med en tilfældig sikkerhedskode i baggrunden, og brugeren modtager en mail til selv at vælge sin adgangskode.',
                          'Recommended for real users: The account is created with a random background secret, and the user receives an email to set their own password.'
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
                            onClick={handleGeneratePassword}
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
                            name="dtl-individual-password"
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

                        <div className="flex flex-wrap gap-1.5">
                          {[
                            {
                              ok: passwordCheck.hasMinLength,
                              label: tx(
                                lang,
                                `${PASSWORD_MIN_LENGTH}+ tegn`,
                                `${PASSWORD_MIN_LENGTH}+ chars`
                              ),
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
                </div>

                <div>
                  <label className={UI_CLASSES.label}>
                    {tx(
                      lang,
                      'Individuelt Abonnementsniveau',
                      'Individual Subscription Tier'
                    )}
                  </label>
                  <select
                    className={UI_CLASSES.select}
                    value={newUser.subscriptionLevel}
                    onChange={(e) =>
                      setNewUser({
                        ...newUser,
                        subscriptionLevel: e.target.value as SubscriptionLevel,
                      })
                    }
                  >
                    {individualSubscriptionLevels.map((level) => (
                      <option key={level} value={level}>
                        {level}
                      </option>
                    ))}
                  </select>
                  <div className="mt-2 p-2 bg-neutral-50 border border-neutral-200 rounded-md flex items-start gap-1.5">
                    <Info className="w-3.5 h-3.5 text-orange-500 shrink-0 mt-0.5" />
                    <p className="text-[11px] text-neutral-600">
                      {getSubDescription(newUser.subscriptionLevel, lang)}
                    </p>
                  </div>
                </div>
              </div>

              <div
                className={`space-y-3 bg-neutral-50 rounded-lg border border-neutral-200 ${GLOBAL_SPACING.card}`}
              >
                <div>
                  <label className={UI_CLASSES.label}>
                    {tx(lang, 'Primær Rolle *', 'Primary Role *')}
                  </label>
                  <select
                    className={UI_CLASSES.select}
                    value={newUser.primaryRole}
                    onChange={(e) =>
                      setNewUser({
                        ...newUser,
                        primaryRole: e.target.value as UserRole,
                        secondaryRoles: newUser.secondaryRoles.filter(
                          (r) => r !== e.target.value
                        ),
                      })
                    }
                  >
                    {clubUserRoles.map((role) => (
                      <option key={role} value={role}>
                        {getRoleLabel(role, lang)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={UI_CLASSES.label}>
                    {tx(lang, 'Ekstra Roller (Valgfrit)', 'Secondary Roles (Optional)')}
                  </label>
                  <div className="h-56 overflow-y-auto border border-neutral-200 rounded-md p-2 bg-white custom-scrollbar">
                    {clubUserRoles
                      .filter((role) => role !== newUser.primaryRole)
                      .map((role) => (
                        <label
                          key={role}
                          className="flex items-center gap-2 py-1 px-1.5 rounded hover:bg-neutral-50 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={newUser.secondaryRoles.includes(role)}
                            onChange={() => toggleSecondaryRole(role)}
                            className="w-3.5 h-3.5 accent-orange-500 rounded cursor-pointer"
                          />
                          <span className="text-xs text-neutral-700">
                            {getRoleLabel(role, lang)}
                          </span>
                        </label>
                      ))}
                  </div>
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
                onClick={handleCreateStandaloneUser}
                disabled={isSubmitting}
                className="px-4 py-1.5 rounded-md bg-black hover:bg-neutral-900 text-white text-[10px] font-black uppercase tracking-wider transition-colors cursor-pointer"
              >
                {isSubmitting
                  ? tx(lang, 'Opretter...', 'Creating...')
                  : authMode === 'invite'
                  ? tx(lang, 'Opret & Send Invitation', 'Create & Send Invite')
                  : tx(lang, 'Opret Individuel Bruger', 'Create Individual User')}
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
              {tx(lang, 'Privat-licenser', 'Individual Licenses')}
            </span>
            <h2 className="text-xs 2xl:text-sm font-black uppercase tracking-wider text-neutral-900">
              {tx(lang, 'Uafhængige Brugere', 'Standalone Users')} ({standaloneUsers.length})
            </h2>
          </div>
          <span className="text-[10px] font-medium text-neutral-500">
            {tx(
              lang,
              'Klik på en bruger for at åbne profilsiden',
              'Click a user to open profile card'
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
                  {tx(lang, 'Bruger', 'User')}
                </th>
                <th
                  className={`${GLOBAL_SPACING.cell} text-left text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                >
                  {tx(lang, 'Rolle(r)', 'Role(s)')}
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
                <th
                  className={`${GLOBAL_SPACING.cell} text-right text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                >
                  {tx(lang, 'Handling', 'Action')}
                </th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-neutral-100">
              {standaloneUsers.map((u: any) => {
                const selectedSub = pendingSubscriptions[u.id] ?? u.subscriptionLevel;
                const hasSubChange =
                  !!pendingSubscriptions[u.id] &&
                  pendingSubscriptions[u.id] !== u.subscriptionLevel;
                const tierOptions =
                  u.subscriptionLevel &&
                  !individualSubscriptionLevels.includes(u.subscriptionLevel)
                    ? [u.subscriptionLevel as SubscriptionLevel, ...individualSubscriptionLevels]
                    : individualSubscriptionLevels;

                return (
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
                    <td className={GLOBAL_SPACING.cell}>
                      <div className="flex flex-wrap gap-1">
                        <span className="px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded bg-neutral-900 text-white">
                          {getRoleLabel(u.role, lang)}
                        </span>
                        {u.secondaryRoles?.map((secRole: UserRole) => (
                          <span
                            key={secRole}
                            className="px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider rounded bg-neutral-100 text-neutral-700 border border-neutral-200"
                          >
                            {getRoleLabel(secRole, lang)}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td
                      className={`${GLOBAL_SPACING.cell} whitespace-nowrap`}
                      onClick={(e) => {
                        if (canManageSubscription) e.stopPropagation();
                      }}
                    >
                      {canManageSubscription ? (
                        <div className="inline-flex items-center gap-1.5">
                          <select
                            value={selectedSub}
                            onChange={(e) =>
                              handleSubscriptionSelect(
                                u.id,
                                u.subscriptionLevel,
                                e.target.value as SubscriptionLevel
                              )
                            }
                            disabled={updatingSubUserId === u.id}
                            aria-label={tx(lang, 'Vælg abonnement', 'Select subscription')}
                            className="px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded bg-white text-neutral-900 border border-neutral-900 focus:outline-none focus:border-orange-500 cursor-pointer disabled:opacity-50"
                          >
                            {tierOptions.map((level) => (
                              <option key={level} value={level}>
                                {level}
                              </option>
                            ))}
                          </select>
                          {hasSubChange && (
                            <button
                              type="button"
                              onClick={() => handleSaveUserSubscription(u)}
                              disabled={updatingSubUserId === u.id}
                              className="px-2 py-0.5 rounded bg-orange-500 hover:bg-orange-600 text-white text-[9px] font-black uppercase tracking-wider transition-colors disabled:opacity-50 cursor-pointer"
                            >
                              {updatingSubUserId === u.id
                                ? tx(lang, 'Gemmer...', 'Saving...')
                                : tx(lang, 'Gem', 'Save')}
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded bg-white text-neutral-900 border border-neutral-900">
                          {u.subscriptionLevel}
                        </span>
                      )}
                    </td>
                    <td className={`${GLOBAL_SPACING.cell} whitespace-nowrap`}>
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
                          {tx(lang, 'Profil', 'Profile')}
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
                                onClick={() => onRestoreUser(u.id)}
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
                );
              })}
              {standaloneUsers.length === 0 && (
                <tr>
                  <td
                    colSpan={5}
                    className={`${GLOBAL_SPACING.cell} text-center text-xs text-neutral-400`}
                  >
                    {tx(lang, 'Ingen individuelle brugere fundet.', 'No individual users found.')}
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