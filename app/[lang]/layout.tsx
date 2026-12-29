"use client";

import { Inter, Permanent_Marker } from 'next/font/google'; 
import '../globals.css';
import Header from '../../components/Header';
import { LanguageProvider, Language } from '../../components/LanguageContext';
import Footer from '../../components/Footer';
import validateLang from '@/lib/lang';
import React from 'react';
import { usePathname } from 'next/navigation';

const inter = Inter({ 
  subsets: ['latin'],
  variable: '--font-inter',
});

const permanentMarker = Permanent_Marker({
  subsets: ['latin'],
  weight: '400',
  variable: '--font-permanent-marker',
  display: 'swap',
});

export default function RootLayout({
  children,
  params: paramsPromise
}: {
  children: React.ReactNode;
  params: Promise<{ lang: string }>;
}) {
  const params = React.use(paramsPromise);
  const { lang: rawLang } = params as { lang: string };
  const lang = validateLang(rawLang);
  const pathname = usePathname();
  
  // Skjul Header/Footer, hvis stien indeholder NOGLE af vores sikre ruter
  const isSecureRoute = 
    pathname.includes('/dashboard') || 
    pathname.includes('/trainer') || 
    pathname.includes('/super-admin') || // Denne fjerner overlappet på den nye side
    pathname.includes('/club') ||
    pathname.includes('/calendar') || 
    pathname.includes('/analysis') || 
    pathname.includes('/comms') || 
    pathname.includes('/profiles') || 
    pathname.includes('/scouting');

  return (
    <html lang={lang} className={`${inter.variable} ${permanentMarker.variable}`}> 
      <body className={inter.className}>
        <LanguageProvider initialLang={lang}>
          
          {/* VIS KUN HEADER HVIS DET IKKE ER EN SIKKER RUTE */}
          {!isSecureRoute && <Header />}
          
          {/* Main Container */}
          <main className={`${!isSecureRoute ? 'min-h-screen pt-[76px]' : ''} overflow-x-hidden`}>
            {children}
          </main>
          
          {/* VIS KUN FOOTER HVIS DET IKKE ER EN SIKKER RUTE */}
          {!isSecureRoute && <Footer />}
          
        </LanguageProvider>
      </body>
    </html>
  );
}