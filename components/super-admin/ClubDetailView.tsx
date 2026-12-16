// components/super-admin/ClubDetailView.tsx
'use client';

import React, { useState } from 'react';
import { ArrowLeft, Plus, Camera, User as UserIcon } from 'lucide-react';
import { UserRole, DTLClub, DTLTeam, DTLUser } from '@/lib/server/data';
import { db } from '@/firebase/config';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import {
  GLOBAL_SPACING,
  UI_CLASSES,
  EMPTY_TEAM_FORM,
  EMPTY_USER_FORM,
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
  onBack: () => void;
  onSelectProfileUser: (user: DTLUser) => void;
  onDeleteConfirm: (target: NonNullable<DeleteConfirmState>) => void;
  onRestoreItem: (type: 'team' | 'user', id: string) => void;
  onFeedback: (msg: FeedbackMessage | null) => void;
  onRefreshData: () => Promise<void>;
}

export default function ClubDetailView({
  club,
  teams,
  clubUsers,
  lang,
  onBack,
  onSelectProfileUser,
  onDeleteConfirm,
  onRestoreItem,
  onFeedback,
  onRefreshData,
}: ClubDetailViewProps) {
  const isEn = lang === 'en';

  const [newTeam, setNewTeam] = useState(EMPTY_TEAM_FORM);
  const [newUser, setNewUser] = useState(EMPTY_USER_FORM);
  const [userPhotoFile, setUserPhotoFile] = useState<File | null>(null);
  const [userPhotoPreview, setUserPhotoPreview] = useState<string | null>(null);
  const [showAddressFields, setShowAddressFields] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleUserPhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setUserPhotoFile(file);
      setUserPhotoPreview(URL.createObjectURL(file));
    }
  };

  const handleCreateTeam = async () => {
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

      onFeedback({
        type: 'success',
        text: tx(
          lang,
          `Brugeren "${newUser.name}" blev oprettet under klubben.`,
          `User "${newUser.name}" was created under the club.`
        ),
      });
      setNewUser(EMPTY_USER_FORM);
      setUserPhotoFile(null);
      setUserPhotoPreview(null);
      setShowAddressFields(false);
      await onRefreshData();
    } catch (error) {
      console.error('Error creating club user:', error);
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
        <span className="px-2.5 py-1 text-[9px] font-black uppercase tracking-wider rounded bg-neutral-900 text-orange-500 border border-orange-500/30">
          {club.subscriptionLevel}
        </span>
      </div>

      {/* HOLD UNDER KLUBBEN */}
      <div className="bg-white rounded-lg border border-neutral-200 overflow-hidden">
        <div
          className={`border-b border-neutral-200 bg-neutral-50 flex items-center justify-between ${GLOBAL_SPACING.card}`}
        >
          <div>
            <span className={UI_CLASSES.label}>
              {tx(lang, 'Klubstruktur', 'Club Structure')}
            </span>
            <h3 className="text-xs font-black uppercase tracking-wider text-neutral-900">
              {tx(lang, `Hold i ${club.name}`, `Teams in ${club.name}`)}
            </h3>
          </div>
        </div>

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

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-neutral-200">
            <thead className="bg-neutral-50">
              <tr>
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
                <th
                  className={`${GLOBAL_SPACING.cell} text-right text-[9px] font-bold text-neutral-500 uppercase tracking-wider`}
                >
                  {tx(lang, 'Handling', 'Action')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 bg-white">
              {teams.map((team: any) => (
                <tr key={team.id} className="hover:bg-neutral-50 transition-colors">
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
                </tr>
              ))}
              {teams.length === 0 && (
                <tr>
                  <td
                    colSpan={5}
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
          <button
            type="button"
            onClick={() => setShowAddressFields((prev) => !prev)}
            className="self-start sm:self-auto px-2.5 py-1 rounded-md border border-neutral-200 bg-white text-[9px] font-bold uppercase tracking-wider text-neutral-700 hover:border-orange-500 hover:text-orange-600 transition-colors cursor-pointer"
          >
            {showAddressFields
              ? tx(lang, 'Skjul adresse & foto', 'Hide address & photo')
              : tx(lang, '+ Tilføj foto & adresse ved oprettelse', '+ Add photo & address')}
          </button>
        </div>

        <div className={`border-b border-neutral-100 bg-white space-y-3 ${GLOBAL_SPACING.card}`}>
          <div
            className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 items-end ${GLOBAL_SPACING.grid}`}
          >
            <div>
              <label className={UI_CLASSES.label}>{tx(lang, 'Navn *', 'Name *')}</label>
              <input
                type="text"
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
              {tx(lang, 'Opret Bruger', 'Create User')}
            </button>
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
                      {u.isActive !== false ? (
                        <button
                          type="button"
                          onClick={() =>
                            onDeleteConfirm({ type: 'user', id: u.id, name: u.name })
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