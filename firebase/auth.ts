// firebase/auth.ts
import { initializeApp, getApps } from "firebase/app";
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
} from "firebase/auth";
import { auth, firebaseConfig } from "./config";

export const PASSWORD_MIN_LENGTH = 12;

export interface PasswordValidationResult {
  isValid: boolean;
  hasMinLength: boolean;
  hasUppercase: boolean;
  hasLowercase: boolean;
  hasNumber: boolean;
}

/**
 * Validerer at en adgangskode opfylder DTL's sikkerhedskrav (min. 12 tegn, store/små bogstaver + tal).
 */
export function validateStrongPassword(password: string): PasswordValidationResult {
  const value = password.trim();
  const hasMinLength = value.length >= PASSWORD_MIN_LENGTH;
  const hasUppercase = /[A-ZÆØÅ]/.test(value);
  const hasLowercase = /[a-zæøå]/.test(value);
  const hasNumber = /[0-9]/.test(value);

  return {
    isValid: hasMinLength && hasUppercase && hasLowercase && hasNumber,
    hasMinLength,
    hasUppercase,
    hasLowercase,
    hasNumber,
  };
}

function getSecureRandomIndex(max: number): number {
  if (typeof globalThis !== "undefined" && globalThis.crypto?.getRandomValues) {
    const array = new Uint32Array(1);
    globalThis.crypto.getRandomValues(array);
    return array[0] % max;
  }
  return Math.floor(Math.random() * max);
}

/**
 * Genererer en stærk, tilfældig adgangskode med store/små bogstaver, tal og specialtegn.
 */
export function generateStrongPassword(length = 16): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnopqrstuvwxyz";
  const numbers = "23456789";
  const symbols = "!@#$%&*?";
  const all = upper + lower + numbers + symbols;

  const targetLength = Math.max(length, PASSWORD_MIN_LENGTH);
  const chars: string[] = [
    upper[getSecureRandomIndex(upper.length)],
    lower[getSecureRandomIndex(lower.length)],
    numbers[getSecureRandomIndex(numbers.length)],
    symbols[getSecureRandomIndex(symbols.length)],
  ];

  while (chars.length < targetLength) {
    chars.push(all[getSecureRandomIndex(all.length)]);
  }

  // Bland rækkefølgen tilfældigt (Fisher-Yates)
  for (let i = chars.length - 1; i > 0; i--) {
    const j = getSecureRandomIndex(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }

  return chars.join("");
}

/**
 * Registrerer en ny bruger med e-mail og adgangskode (logger brugeren direkte ind).
 */
export async function signupUser(email: string, password: string) {
  return createUserWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
}

/**
 * Logger en eksisterende bruger ind med e-mail og adgangskode.
 */
export async function signInUser(email: string, password: string) {
  return signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
}

/**
 * Logger den aktuelle bruger ud.
 */
export async function signOutUser() {
  return signOut(auth);
}

/**
 * Sender en officiel Firebase-mail, så brugeren selv kan oprette eller nulstille sin adgangskode.
 */
export async function sendUserPasswordReset(email: string) {
  const cleanEmail = email.trim().toLowerCase();
  return sendPasswordResetEmail(auth, cleanEmail);
}

/**
 * Opretter en Firebase Auth-konto for en ny bruger fra Super Admin med en valgt adgangskode
 * UDEN at logge den nuværende Super Admin ud.
 */
export async function createAuthUserAsAdmin(email: string, password: string) {
  const cleanEmail = email.trim().toLowerCase();
  const secondaryAppName = "dtl-user-creator";

  const existingApp = getApps().find((a) => a.name === secondaryAppName);
  const secondaryApp = existingApp || initializeApp(firebaseConfig, secondaryAppName);
  const secondaryAuth = getAuth(secondaryApp);

  try {
    const credential = await createUserWithEmailAndPassword(
      secondaryAuth,
      cleanEmail,
      password
    );
    return {
      uid: credential.user.uid,
      email: cleanEmail,
    };
  } finally {
    await signOut(secondaryAuth);
  }
}

/**
 * Online-standard: Opretter brugeren med en tilfældig 24-tegns kode i baggrunden
 * og sender straks en mail, så brugeren selv vælger sin egen adgangskode.
 */
export async function inviteAuthUserAsAdmin(email: string) {
  const cleanEmail = email.trim().toLowerCase();
  const randomPassword = generateStrongPassword(24);
  const created = await createAuthUserAsAdmin(cleanEmail, randomPassword);

  let inviteSent = true;
  try {
    await sendPasswordResetEmail(auth, cleanEmail);
  } catch (error) {
    console.error("Bruger oprettet, men kunne ikke sende invitationsmail:", error);
    inviteSent = false;
  }

  return {
    uid: created.uid,
    email: created.email,
    inviteSent,
  };
}