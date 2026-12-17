// components/super-admin/IndividualsTab.tsx
'use client';

import React, { useState } from 'react';
import { X, Info, Camera, User as UserIcon, Trash2 } from 'lucide-react';
import { UserRole, SubscriptionLevel, DTLUser } from '@/lib/server/data';
import { db } from '@/firebase/config';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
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
  onCloseCreatePanel,
  onSelectProfileUser,
  onDeleteConfirm,
  onRestoreUser,
  onFeedback,
  onRefreshData,
}: IndividualsTabProps) {
  const [newUser, setNewUser] = useState(EMPTY_USER_FORM);
  const [userPhotoFile, setUserPhotoFile] = useState<File | null>(null);
  const [userPhotoPreview, setUserPhotoPreview] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleUserPhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setUserPhotoFile(file);
      setUserPhotoPreview(URL.createObjectURL(file));
    }
  };

  const toggleSecondaryRole = (role: UserRole) => {
    setNewUser((prev) => {
      if (prev.secondaryRoles.includes(role)) {
        return { ...prev, secondaryRoles: prev.secondaryRoles.filter((r) => r !== role) };
      }
      return { ...prev, secondaryRoles: [...prev.secondaryRoles, role] };
    });
  };

  const handleCreateStandaloneUser = async () => {
    if (!newUser.name.trim() || !newUser.email.trim()) {
      onFeedback({
        type: 'error',
        text: tx(lang, 'Navn og email er påkrævet.', 'Name and email are required.'),
      });
      return;
    }

    setIsSubmitting(true);
    onFeedback(null);

    try {
      let uploadedPhotoUrl = '';
      if (userPhotoFile) {
        uploadedPhotoUrl = await uploadUserPhoto(userPhotoFile);
      }

      const usersRef = collection(db, 'users');
      await addDoc(usersRef, {
        name: newUser.name.trim(),
        fullName: newUser.name.trim(),
        email: newUser.email.trim(),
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

      onFeedback({
        type: 'success',
        text: tx(
          lang,
          `Individuel bruger "${newUser.name}" blev oprettet.`,
          `Individual user "${newUser.name}" was created.`
        ),
      });

      setNewUser(EMPTY_USER_FORM);
      setUserPhotoFile(null);
      setUserPhotoPreview(null);
      onCloseCreatePanel();
      await onRefreshData();
    } catch (error) {
      console.error('Error creating user:', error);
      onFeedback({
        type: 'error',
        text: tx(
          lang,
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

  return (
    <div className={GLOBAL_SPACING.stack}>
      {isCreatePanelOpen && (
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
                      className={UI_CLASSES.input}
                      placeholder="email@domain.com"
                      value={newUser.email}
                      onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                    />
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
              'Klik på en bruger for at åbne adressekort',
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
              {standaloneUsers.map((u: any) => (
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
                  <td className={`${GLOBAL_SPACING.cell} whitespace-nowrap`}>
                    <span className="px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded bg-white text-neutral-900 border border-neutral-900">
                      {u.subscriptionLevel}
                    </span>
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
                        {tx(lang, 'Kort', 'Card')}
                      </button>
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
                    </div>
                  </td>
                </tr>
              ))}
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