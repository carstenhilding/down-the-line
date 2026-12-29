// components/UserProfileModal.tsx
'use client';

import React, { useState, useEffect } from 'react';
import {
  X,
  Camera,
  User as UserIcon,
  Mail,
  Phone,
  MapPin,
  Calendar,
  Shield,
  Lock,
  Check,
  AlertCircle,
  Trash2,
  Sliders,
  KeyRound,
} from 'lucide-react';
import { DTLUser, UserRole } from '@/lib/server/data';
import { db } from '@/firebase/config';
import { sendUserPasswordReset } from '@/firebase/auth';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { getStorage, ref, uploadBytes, getDownloadURL } from 'firebase/storage';

// --- ÉN GLOBAL SPACING-REGEL ---
const MODAL_SPACING = {
  header: 'px-4 py-1.5 2xl:px-5 2xl:py-2',
  body: 'p-4 2xl:p-5',
  stack: 'space-y-4',
  grid: 'gap-3 2xl:gap-4',
  card: 'p-3 2xl:p-4',
} as const;

const DTL_INTERNAL_ROLES: UserRole[] = [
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

const COUNTRIES = [
  { code: 'DK', da: 'Danmark', en: 'Denmark' },
  { code: 'SE', da: 'Sverige', en: 'Sweden' },
  { code: 'NO', da: 'Norge', en: 'Norway' },
  { code: 'FI', da: 'Finland', en: 'Finland' },
  { code: 'IS', da: 'Island', en: 'Iceland' },
  { code: 'GB', da: 'Storbritannien', en: 'United Kingdom' },
  { code: 'DE', da: 'Tyskland', en: 'Germany' },
  { code: 'NL', da: 'Holland', en: 'Netherlands' },
  { code: 'BE', da: 'Belgien', en: 'Belgium' },
  { code: 'FR', da: 'Frankrig', en: 'France' },
  { code: 'ES', da: 'Spanien', en: 'Spain' },
  { code: 'IT', da: 'Italien', en: 'Italy' },
  { code: 'PT', da: 'Portugal', en: 'Portugal' },
  { code: 'CH', da: 'Schweiz', en: 'Switzerland' },
  { code: 'AT', da: 'Østrig', en: 'Austria' },
  { code: 'PL', da: 'Polen', en: 'Poland' },
  { code: 'US', da: 'USA', en: 'United States' },
  { code: 'CA', da: 'Canada', en: 'Canada' },
  { code: 'AU', da: 'Australien', en: 'Australia' },
];

export interface UserProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetUser: DTLUser | null;
  lang: 'da' | 'en' | string;
  /** 'admin' = Super Admin kan se/redigere alt inkl. interne noter.
   *  'self'  = Brugeren selv kan kun ændre egne oplysninger & billede (adgange er låst). */
  mode: 'admin' | 'self';
  clubName?: string;
  roleDisplayLabel?: string;
  onSaved?: (updatedUser: Partial<DTLUser>) => void;
  /** Valgfri knap til Super Admin så man kan hoppe direkte til rettigheder for DTL-ansatte */
  onOpenPermissions?: () => void;
}

export default function UserProfileModal({
  isOpen,
  onClose,
  targetUser,
  lang,
  mode,
  clubName,
  roleDisplayLabel,
  onSaved,
  onOpenPermissions,
}: UserProfileModalProps) {
  const isEn = lang === 'en';
  const tx = (da: string, en: string) => (isEn ? en : da);

  const [formData, setFormData] = useState({
    name: '',
    email: '',
    title: '',
    phone: '',
    birthDate: '',
    address: '',
    postalCode: '',
    city: '',
    country: 'DK',
    emergencyContactName: '',
    emergencyContactPhone: '',
    adminNotes: '',
  });

  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string>('');
  const [removePhoto, setRemovePhoto] = useState(false);

  const [isSaving, setIsSaving] = useState(false);
  const [isSendingReset, setIsSendingReset] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  useEffect(() => {
    if (isOpen && targetUser) {
      setFormData({
        name: targetUser.name || '',
        email: targetUser.email || '',
        title: targetUser.title || '',
        phone: targetUser.phone || '',
        birthDate: targetUser.birthDate || '',
        address: targetUser.address || '',
        postalCode: targetUser.postalCode || '',
        city: targetUser.city || '',
        country: targetUser.country || 'DK',
        emergencyContactName: targetUser.emergencyContactName || '',
        emergencyContactPhone: targetUser.emergencyContactPhone || '',
        adminNotes: targetUser.adminNotes || '',
      });
      setPhotoPreview(targetUser.photoUrl || '');
      setPhotoFile(null);
      setRemovePhoto(false);
      setFeedback(null);
    }
  }, [isOpen, targetUser]);

  if (!isOpen || !targetUser) return null;

  const isDtlEmployee =
    targetUser.isDTLStaff === true ||
    targetUser.isOwner === true ||
    DTL_INTERNAL_ROLES.includes(targetUser.role);

  const resolvedClubName = clubName || targetUser.clubName;

  const handlePhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setPhotoFile(file);
      setPhotoPreview(URL.createObjectURL(file));
      setRemovePhoto(false);
    }
  };

  const handleRemovePhoto = () => {
    setPhotoFile(null);
    setPhotoPreview('');
    setRemovePhoto(true);
  };

  const handleSendPasswordReset = async () => {
    const emailToReset = (formData.email || targetUser.email || '').trim().toLowerCase();
    if (!emailToReset) {
      setFeedback({
        type: 'error',
        text: tx(
          'Brugeren mangler en email-adresse.',
          'This user does not have an email address.'
        ),
      });
      return;
    }

    setIsSendingReset(true);
    setFeedback(null);

    try {
      await sendUserPasswordReset(emailToReset);
      setFeedback({
        type: 'success',
        text: tx(
          `Mail til nulstilling af adgangskode er sendt til ${emailToReset}.`,
          `Password reset email has been sent to ${emailToReset}.`
        ),
      });
    } catch (error: any) {
      console.error('Error sending password reset email:', error);
      let errorText = tx(
        'Kunne ikke sende nulstillingsmail. Prøv igen.',
        'Could not send password reset email. Please try again.'
      );
      if (error?.code === 'auth/user-not-found') {
        errorText = tx(
          'Denne email findes ikke i Firebase Login endnu.',
          'This email is not registered in Firebase Auth yet.'
        );
      } else if (error?.code === 'auth/invalid-email') {
        errorText = tx('Email-adressen er ugyldig.', 'The email address is invalid.');
      }
      setFeedback({
        type: 'error',
        text: errorText,
      });
    } finally {
      setIsSendingReset(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      setFeedback({
        type: 'error',
        text: tx('Fulde navn er påkrævet.', 'Full name is required.'),
      });
      return;
    }

    setIsSaving(true);
    setFeedback(null);

    try {
      let finalPhotoUrl = removePhoto ? '' : targetUser.photoUrl || '';

      if (photoFile) {
        const storage = getStorage();
        const storageRef = ref(
          storage,
          `users/avatars/${targetUser.id}_${Date.now()}_${photoFile.name}`
        );
        const snapshot = await uploadBytes(storageRef, photoFile);
        finalPhotoUrl = await getDownloadURL(snapshot.ref);
      }

      // SIKKERHED: I 'self'-tilstand sendes KUN egne kontaktoplysninger & billede.
      // Rolle, rettigheder, abonnement og status røres ALDRIG.
      const basePayload: Record<string, any> = {
        name: formData.name.trim(),
        fullName: formData.name.trim(),
        phone: formData.phone.trim(),
        birthDate: formData.birthDate,
        address: formData.address.trim(),
        postalCode: formData.postalCode.trim(),
        city: formData.city.trim(),
        country: formData.country,
        emergencyContactName: formData.emergencyContactName.trim(),
        emergencyContactPhone: formData.emergencyContactPhone.trim(),
        photoUrl: finalPhotoUrl,
        updatedAt: serverTimestamp(),
      };

      // Kun Super Admin må ændre email, stilling/titel og interne noter
      if (mode === 'admin') {
        basePayload.email = formData.email.trim();
        basePayload.title = formData.title.trim();
        basePayload.adminNotes = formData.adminNotes.trim();
      }

      const userRef = doc(db, 'users', targetUser.id);
      await setDoc(userRef, basePayload, { merge: true });

      const updatedFields: Partial<DTLUser> = {
        name: basePayload.name,
        phone: basePayload.phone,
        birthDate: basePayload.birthDate,
        address: basePayload.address,
        postalCode: basePayload.postalCode,
        city: basePayload.city,
        country: basePayload.country,
        emergencyContactName: basePayload.emergencyContactName,
        emergencyContactPhone: basePayload.emergencyContactPhone,
        photoUrl: finalPhotoUrl,
        ...(mode === 'admin'
          ? {
              email: basePayload.email,
              title: basePayload.title,
              adminNotes: basePayload.adminNotes,
            }
          : {}),
      };

      onSaved?.(updatedFields);
      setFeedback({
        type: 'success',
        text: tx('Oplysninger er gemt.', 'Profile information saved.'),
      });
    } catch (error) {
      console.error('Error saving user profile:', error);
      setFeedback({
        type: 'error',
        text: tx(
          'Kunne ikke gemme oplysninger. Prøv igen.',
          'Could not save profile information. Please try again.'
        ),
      });
    } finally {
      setIsSaving(false);
    }
  };

  const initials = (formData.name || targetUser.email || 'DT')
    .trim()
    .substring(0, 2)
    .toUpperCase();

  const displayRole =
    roleDisplayLabel || (targetUser.role ? targetUser.role.replace(/_/g, ' ') : '');

  const showDtlLogoInTopbar =
    mode !== 'self' && (isDtlEmployee || !resolvedClubName);

  const topbarTitle =
    mode === 'self'
      ? tx('Min Profil', 'My Profile')
      : resolvedClubName || 'Down The Line';

  const labelStyle =
    'text-[9px] font-bold text-neutral-500 uppercase mb-1 block tracking-tight';
  const inputStyle =
    'w-full bg-neutral-50 border border-neutral-200 rounded-md px-2.5 py-1.5 text-xs font-medium text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-orange-500 focus:ring-1 focus:ring-orange-500 transition-colors disabled:opacity-60 disabled:cursor-not-allowed';

  return (
    <div
      className="fixed inset-0 bg-black/60 backdrop-blur-[1px] z-[90] flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-xl max-w-2xl w-full shadow-2xl border border-neutral-200 max-h-[92vh] flex flex-col overflow-hidden font-sans"
        onClick={(e) => e.stopPropagation()}
      >
        {/* TOPBAR (DTL-logo i stedet for teksten Down The Line) */}
        <div
          className={`flex items-center justify-between border-b border-neutral-200 bg-neutral-50 shrink-0 ${MODAL_SPACING.header}`}
        >
          {showDtlLogoInTopbar ? (
            <img
              src="/images/logo.png"
              alt="Down The Line"
              className="h-14 sm:h-15 w-auto object-contain"
            />
          ) : (
            <h2 className="text-xs 2xl:text-sm font-black uppercase tracking-wider text-neutral-900">
              {topbarTitle}
            </h2>
          )}
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-neutral-400 hover:text-neutral-900 hover:bg-neutral-200/60 transition-colors cursor-pointer"
            aria-label={tx('Luk', 'Close')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* INDHOLD */}
        <form
          onSubmit={handleSave}
          className={`flex-1 overflow-y-auto custom-scrollbar ${MODAL_SPACING.body} ${MODAL_SPACING.stack}`}
        >
          {/* PROFIL HEADER (Navn + rolle vises kun her) */}
          <div
            className={`bg-neutral-950 text-white rounded-lg border border-neutral-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 ${MODAL_SPACING.card}`}
          >
            <div className="flex items-center gap-3.5 min-w-0">
              {/* Avatar + Billedupload */}
              <div className="relative shrink-0">
                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-lg bg-neutral-900 border border-neutral-700 overflow-hidden flex items-center justify-center">
                  {photoPreview ? (
                    <img
                      src={photoPreview}
                      alt={formData.name || 'Avatar'}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-lg font-black text-orange-500">{initials}</span>
                  )}
                </div>
                <label
                  className="absolute -bottom-1.5 -right-1.5 w-7 h-7 bg-orange-500 hover:bg-orange-600 text-white rounded-md flex items-center justify-center shadow-md cursor-pointer transition-colors"
                  title={tx('Skift billede', 'Change photo')}
                >
                  <Camera className="w-3.5 h-3.5" />
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoSelect}
                    className="hidden"
                  />
                </label>
              </div>

              {/* Visitkort-info */}
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs sm:text-sm font-black uppercase tracking-wider text-white truncate">
                    {formData.name || tx('Ny bruger', 'New user')}
                  </span>
                  {displayRole && (
                    <span className="text-[8px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-orange-500 text-white">
                      {displayRole}
                    </span>
                  )}
                </div>

                <div className="mt-1.5 space-y-0.5 text-[11px] text-neutral-300">
                  {formData.email && (
                    <div className="flex items-center gap-1.5 truncate">
                      <Mail className="w-3 h-3 text-orange-500 shrink-0" />
                      <span className="truncate">{formData.email}</span>
                    </div>
                  )}
                  {formData.phone && (
                    <div className="flex items-center gap-1.5">
                      <Phone className="w-3 h-3 text-orange-500 shrink-0" />
                      <span>{formData.phone}</span>
                    </div>
                  )}
                  {(formData.address || formData.city) && (
                    <div className="flex items-center gap-1.5 truncate">
                      <MapPin className="w-3 h-3 text-orange-500 shrink-0" />
                      <span className="truncate">
                        {[formData.address, `${formData.postalCode} ${formData.city}`.trim()]
                          .filter(Boolean)
                          .join(', ')}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Højre side: Fjern billede / Hurtig genvej til rettigheder (kun admin) */}
            <div className="flex sm:flex-col items-end gap-2 self-end sm:self-center shrink-0">
              {photoPreview && (
                <button
                  type="button"
                  onClick={handleRemovePhoto}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-neutral-700 text-[9px] font-bold uppercase tracking-wider text-neutral-300 hover:border-orange-500 hover:text-orange-500 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  {tx('Fjern foto', 'Remove photo')}
                </button>
              )}
              {mode === 'admin' && onOpenPermissions && (
                <button
                  type="button"
                  onClick={onOpenPermissions}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white text-neutral-900 hover:bg-orange-500 hover:text-white text-[9px] font-black uppercase tracking-wider transition-colors cursor-pointer"
                >
                  <Sliders className="w-3 h-3" />
                  {tx('Adgange', 'Access')}
                </button>
              )}
            </div>
          </div>

          {/* STATUS-FEEDBACK */}
          {feedback && (
            <div
              className={`rounded-lg border flex items-center justify-between gap-2 px-3 py-2 ${
                feedback.type === 'success'
                  ? 'bg-white border-neutral-900 text-neutral-900'
                  : 'bg-orange-50 border-orange-500 text-neutral-900'
              }`}
            >
              <div className="flex items-center gap-2">
                <div
                  className={`w-4 h-4 rounded flex items-center justify-center shrink-0 ${
                    feedback.type === 'success'
                      ? 'bg-neutral-900 text-white'
                      : 'bg-orange-500 text-white'
                  }`}
                >
                  {feedback.type === 'success' ? (
                    <Check className="w-2.5 h-2.5" strokeWidth={3} />
                  ) : (
                    <AlertCircle className="w-2.5 h-2.5" strokeWidth={3} />
                  )}
                </div>
                <span className="text-xs font-bold">{feedback.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                className="text-neutral-400 hover:text-neutral-900 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* TILKNYTNING / ABONNEMENT + SUPPORT-KNAP TIL NULSTILLING AF KODE */}
          <div
            className={`bg-neutral-50 rounded-lg border border-neutral-200 flex flex-wrap items-center justify-between gap-2 ${MODAL_SPACING.card}`}
          >
            <div className="flex flex-wrap items-center gap-2">
              {isDtlEmployee ? (
                <span className="inline-flex items-center gap-1.5 text-[9px] font-black uppercase tracking-wider text-neutral-700">
                  <Shield className="w-3 h-3 text-orange-500" />
                  {tx('Down The Line · Intern adgang', 'Down The Line · Internal Access')}
                </span>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider text-neutral-500">
                    <Shield className="w-3 h-3 text-orange-500" />
                    {tx('Abonnement:', 'Subscription:')}
                  </span>
                  <span className="px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded bg-white text-neutral-900 border border-neutral-900">
                    {targetUser.subscriptionLevel}
                  </span>
                  {resolvedClubName && (
                    <span className="text-[10px] font-bold text-neutral-600">
                      · {resolvedClubName}
                    </span>
                  )}
                </>
              )}
            </div>

            {mode === 'self' ? (
              <span className="inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider text-neutral-500">
                <Lock className="w-3 h-3 text-neutral-400" />
                {tx('Adgange styres af admin', 'Access managed by admin')}
              </span>
            ) : (
              formData.email.trim().length > 0 && (
                <button
                  type="button"
                  onClick={handleSendPasswordReset}
                  disabled={isSendingReset}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-neutral-300 bg-white hover:border-orange-500 hover:text-orange-600 text-[9px] font-black uppercase tracking-wider text-neutral-900 transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <KeyRound className="w-3 h-3 text-orange-500" />
                  {isSendingReset
                    ? tx('Sender mail...', 'Sending email...')
                    : tx('Send ny adgangskode', 'Send password reset')}
                </button>
              )
            )}
          </div>

          {/* SEKTION 1: PERSONLIGE OPLYSNINGER & KONTAKT */}
          <div className="space-y-3">
            <div className="flex items-center gap-1.5 border-b border-neutral-100 pb-1.5">
              <UserIcon className="w-3.5 h-3.5 text-orange-500" />
              <h3 className="text-[10px] font-black uppercase tracking-wider text-neutral-900">
                {tx('Personlige Oplysninger & Kontakt', 'Personal Information & Contact')}
              </h3>
            </div>

            <div className={`grid grid-cols-1 sm:grid-cols-2 ${MODAL_SPACING.grid}`}>
              <div>
                <label className={labelStyle}>{tx('Fulde Navn *', 'Full Name *')}</label>
                <input
                  type="text"
                  required
                  className={inputStyle}
                  placeholder={tx('Fulde navn', 'Full name')}
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                />
              </div>

              <div>
                <label className={labelStyle}>
                  {tx('Email', 'Email')}
                  {mode === 'self' && ` (${tx('Låst', 'Locked')})`}
                </label>
                <input
                  type="email"
                  disabled={mode === 'self'}
                  className={inputStyle}
                  placeholder="name@domain.com"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                />
              </div>

              <div>
                <label className={labelStyle}>{tx('Telefonnummer', 'Phone Number')}</label>
                <input
                  type="tel"
                  className={inputStyle}
                  placeholder="+45 12 34 56 78"
                  value={formData.phone}
                  onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                />
              </div>

              <div>
                <label className={labelStyle}>
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="w-2.5 h-2.5" />
                    {tx('Fødselsdato', 'Date of Birth')}
                  </span>
                </label>
                <input
                  type="date"
                  className={inputStyle}
                  value={formData.birthDate}
                  onChange={(e) => setFormData({ ...formData, birthDate: e.target.value })}
                />
              </div>

              {mode === 'admin' && (
                <div className="sm:col-span-2">
                  <label className={labelStyle}>
                    {tx('Stilling / Funktion', 'Job Title / Function')}
                  </label>
                  <input
                    type="text"
                    className={inputStyle}
                    placeholder={tx('F.eks. Cheftræner U19 / Head of Sales', 'e.g. U19 Head Coach')}
                    value={formData.title}
                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  />
                </div>
              )}
            </div>
          </div>

          {/* SEKTION 2: ADRESSE */}
          <div className="space-y-3">
            <div className="flex items-center gap-1.5 border-b border-neutral-100 pb-1.5">
              <MapPin className="w-3.5 h-3.5 text-orange-500" />
              <h3 className="text-[10px] font-black uppercase tracking-wider text-neutral-900">
                {tx('Adresse', 'Address')}
              </h3>
            </div>

            <div className={`grid grid-cols-1 sm:grid-cols-6 ${MODAL_SPACING.grid}`}>
              <div className="sm:col-span-6">
                <label className={labelStyle}>{tx('Vejnavn og nummer', 'Street Address')}</label>
                <input
                  type="text"
                  className={inputStyle}
                  placeholder={tx('F.eks. Gl. Vardevej 82', 'e.g. Stadium Road 10')}
                  value={formData.address}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                />
              </div>

              <div className="sm:col-span-2">
                <label className={labelStyle}>{tx('Postnummer', 'Postal Code')}</label>
                <input
                  type="text"
                  className={inputStyle}
                  placeholder="6700"
                  value={formData.postalCode}
                  onChange={(e) => setFormData({ ...formData, postalCode: e.target.value })}
                />
              </div>

              <div className="sm:col-span-2">
                <label className={labelStyle}>{tx('By', 'City')}</label>
                <input
                  type="text"
                  className={inputStyle}
                  placeholder="Esbjerg"
                  value={formData.city}
                  onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                />
              </div>

              <div className="sm:col-span-2">
                <label className={labelStyle}>{tx('Land', 'Country')}</label>
                <select
                  className={inputStyle}
                  value={formData.country}
                  onChange={(e) => setFormData({ ...formData, country: e.target.value })}
                >
                  {COUNTRIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {isEn ? c.en : c.da} ({c.code})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* SEKTION 3: NØDKONTAKT */}
          <div className="space-y-3">
            <div className="flex items-center gap-1.5 border-b border-neutral-100 pb-1.5">
              <Phone className="w-3.5 h-3.5 text-orange-500" />
              <h3 className="text-[10px] font-black uppercase tracking-wider text-neutral-900">
                {tx('Nødkontakt (Valgfrit)', 'Emergency Contact (Optional)')}
              </h3>
            </div>

            <div className={`grid grid-cols-1 sm:grid-cols-2 ${MODAL_SPACING.grid}`}>
              <div>
                <label className={labelStyle}>{tx('Kontaktperson', 'Contact Name')}</label>
                <input
                  type="text"
                  className={inputStyle}
                  placeholder={tx('Navn på pårørende', 'Name of contact')}
                  value={formData.emergencyContactName}
                  onChange={(e) =>
                    setFormData({ ...formData, emergencyContactName: e.target.value })
                  }
                />
              </div>
              <div>
                <label className={labelStyle}>{tx('Telefonnummer', 'Phone Number')}</label>
                <input
                  type="tel"
                  className={inputStyle}
                  placeholder="+45 12 34 56 78"
                  value={formData.emergencyContactPhone}
                  onChange={(e) =>
                    setFormData({ ...formData, emergencyContactPhone: e.target.value })
                  }
                />
              </div>
            </div>
          </div>

          {/* SEKTION 4: INTERNE DTL NOTER (Kun synlig i Super Admin) */}
          {mode === 'admin' && (
            <div className="space-y-2">
              <label className={labelStyle}>
                {tx('Interne DTL-noter (Skjult for brugeren)', 'Internal DTL Notes (Hidden from user)')}
              </label>
              <textarea
                rows={2}
                className={inputStyle}
                placeholder={tx(
                  'Interne bemærkninger vedr. aftale, onboarding eller support...',
                  'Internal notes regarding contract, onboarding, or support...'
                )}
                value={formData.adminNotes}
                onChange={(e) => setFormData({ ...formData, adminNotes: e.target.value })}
              />
            </div>
          )}

          {/* BUND-KNAPPER */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-neutral-200">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-md border border-neutral-200 bg-white hover:border-neutral-900 text-neutral-900 text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer"
            >
              {tx('Luk', 'Close')}
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-4 py-1.5 rounded-md bg-black hover:bg-neutral-900 text-white text-[10px] font-black uppercase tracking-wider transition-colors disabled:opacity-50 cursor-pointer"
            >
              {isSaving
                ? tx('Gemmer...', 'Saving...')
                : tx('Gem Oplysninger', 'Save Information')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}