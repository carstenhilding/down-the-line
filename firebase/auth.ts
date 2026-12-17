// firebase/auth.ts
import { initializeApp, getApps } from "firebase/app";
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";
import { auth, firebaseConfig } from "./config";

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
 * Opretter en Firebase Auth-konto for en ny klub-bruger fra Super Admin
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