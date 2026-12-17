"use client";

import { useState, FormEvent, use } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { db } from '@/firebase/config';
import { UserRole } from '@/lib/server/data';
import { signInUser } from '../../../../firebase/auth'; 
import { useLanguage, Language } from '../../../../components/LanguageContext';
import validateLang from '@/lib/lang';

const dtlStaffRoles: UserRole[] = [
    UserRole.DTLOwner,
    UserRole.DTLCEO,
    UserRole.DTLCFO,
    UserRole.DTLAdmin,
    UserRole.Developer,
    UserRole.Tester,
    UserRole.DTLSupport,
    UserRole.DTLSales,
    UserRole.DTLContent,
    UserRole.CustomRole
];

export default function LoginPage({
    params: paramsPromise
}: {
    params: Promise<{ lang: Language }>;
}) {
    const params = use(paramsPromise);
    const { lang: rawLang } = params as { lang: string };
    const lang = validateLang(rawLang);
    const router = useRouter();
    const { t, language } = useLanguage();

    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);

    // Venter på at oversættelserne er klar
    if (!t || !t.login) {
        return <div className="flex h-screen items-center justify-center">Loading...</div>;
    }

    const translations = t.login;

    const handleLogin = async (e: FormEvent) => {
        e.preventDefault();
        setError(null);
        setLoading(true);

        try {
            const cleanEmail = email.trim().toLowerCase();
            await signInUser(cleanEmail, password);

            // 1. Ejer lander altid direkte på Super Admin
            if (cleanEmail === 'carstenhilding@gmail.com') {
                router.push(`/${language}/super-admin`);
                return;
            }

            // 2. Tjek om brugeren er DTL-medarbejder i Firestore
            let isDtlStaff = false;
            try {
                const q = query(collection(db, 'users'), where('email', '==', cleanEmail));
                const querySnapshot = await getDocs(q);
                querySnapshot.forEach((docSnap) => {
                    const data = docSnap.data();
                    if (data.isDTLStaff === true || data.isOwner === true || dtlStaffRoles.includes(data.role as UserRole)) {
                        isDtlStaff = true;
                    }
                });
            } catch (dbError) {
                console.error('Kunne ikke tjekke brugerrolle ved login:', dbError);
            }

            // 3. Send DTL-ansatte til Super Admin, alle andre til Dashboard
            if (isDtlStaff) {
                router.push(`/${language}/super-admin`);
            } else {
                router.push(`/${language}/dashboard`);
            }
        } catch (firebaseError: any) {
            if (
                firebaseError.code === 'auth/invalid-email' || 
                firebaseError.code === 'auth/user-not-found' || 
                firebaseError.code === 'auth/wrong-password' || 
                firebaseError.code === 'auth/invalid-credential'
            ) {
                setError(translations.invalidCredentials);
            } else {
                setError(translations.errorMessage);
            }
        } finally {
            setLoading(false);
        }
    };

    return (
        <main className="relative flex min-h-screen items-center justify-center py-12 px-4 sm:px-6 lg:px-8">
            {/* Baggrundsbillede */}
            <Image
                src="/images/hero-bg.jpg"
                alt="Fodboldbane baggrund"
                fill
                className="object-cover object-center z-0"
                priority
            />
            {/* Overlay */}
            <div className="absolute inset-0 bg-black opacity-70 z-10"></div>

            {/* Login-boks (fuldt responsiv) */}
            <div className="relative w-full max-w-md bg-white rounded-lg shadow-xl p-6 sm:p-8 space-y-6 text-black z-20">
                <div className="flex justify-center">
                    <Image
                        src="/images/logo.png"
                        alt="Down The Line Logo"
                        width={200}
                        height={37}
                        priority
                    />
                </div>

                {error && (
                    <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded relative text-sm" role="alert">
                        <span className="block sm:inline">{error}</span>
                    </div>
                )}

                <form onSubmit={handleLogin} className="space-y-6">
                    <div>
                        <label htmlFor="email" className="block text-sm font-medium text-gray-700">
                            {translations.emailLabel}
                        </label>
                        <input
                            type="email"
                            id="email"
                            name="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            required
                            className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm placeholder-gray-400 focus:ring-orange-500 focus:border-orange-500 sm:text-sm"
                            placeholder="john.doe@example.com"
                        />
                    </div>

                    <div>
                        <label htmlFor="password" className="block text-sm font-medium text-gray-700">
                            {translations.passwordLabel}
                        </label>
                        <input
                            type="password"
                            id="password"
                            name="password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            required
                            className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm placeholder-gray-400 focus:ring-orange-500 focus:border-orange-500 sm:text-sm"
                            placeholder="********"
                        />
                    </div>

                    <div className="text-center text-sm">
                        <Link href={`/${language}/forgot-password`} className="font-medium text-orange-600 hover:text-orange-500">
                            {translations.forgotPassword}
                        </Link>
                    </div>

                    <button
                        type="submit"
                        className="w-full flex justify-center py-2 px-4 border border-transparent rounded-md shadow-sm text-lg font-medium text-white bg-black transition-colors hover:bg-gray-800 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-black"
                        disabled={loading}
                    >
                        {loading ? (lang === 'da' ? 'Logger ind...' : 'Logging in...') : translations.loginButton}
                    </button>
                </form>
            </div>
        </main>
    );
} 