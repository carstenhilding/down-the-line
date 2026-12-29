# Down The Line — Coach & Club Platform

Down The Line (DTL) er en Next.js (App Router) SaaS-webapplikation til træningsplanlægning, øvelseskatalog, kampforberedelse og klub-/holdstyring målrettet trænere og klubber. Projektet har både offentlige og sikrede ruter og understøtter to sprog (`da` / `en`).

---

## Hurtig Start

### Forudsætninger
* **Node.js** >= 18
* **npm**
* **Stack:** Next.js 15 (App Router), React, TypeScript, Tailwind CSS, Firebase (Auth, Firestore, Storage)

### Installation & Udvikling
```bash
npm install
npm run dev
```
Åbn `http://localhost:3000` (hvis port 3000 er optaget, vælger Next.js automatisk næste ledige port).

### Typecheck, Test & Build
```bash
# TypeScript-check uden at bygge filer
npx tsc --noEmit

# Unit tests (Vitest — bl.a. tests/lib/lang.test.ts)
npm run test

# Produktion
npm run build
npm run start
```

---

## Projektstruktur

* `firestore.rules` – Server-side sikkerhedsregler for Cloud Firestore (skal altid synkroniseres via **Publish** i Firebase Console ved ændringer).
* `app/[lang]/(main)/` – Offentlige sider (forside, about, features, pricing, login).
* `app/[lang]/(secure)/` – Sikrede sider for indloggede brugere (`super-admin`, `dashboard`, `trainer`, `calendar`, `profiles`, `analysis`, `scouting`, `comms`).
* `components/` – Genanvendelige React-komponenter (`SecureLayoutClient`, `UserContext`, `UserProfileModal`, `LanguageContext`, samt undermapperne `super-admin/`, `library/`, `dashboard/`).
* `firebase/` – Firebase-konfiguration (`config.ts`) og Auth-hjælpere (`auth.ts`).
* `lib/` – Server-datamodeller (`lib/server/data.ts`), sprogvalidering (`lib/lang.ts`) og Firestore/Storage-services (`lib/services/`).
* `i18n/` – Oversættelser for offentlige (`main.ts`) og sikrede sider (`secure.ts`, `secureTranslations.ts`).
* `public/` – Statiske billeder og aktiver.

---

## Design System & UI-Regler (Global Standard)

Alle sider i det sikrede område følger samme ensartede designstandard:

* **Farvepalette (strengt låst):** Udelukkende **hvid** (`#FFFFFF` / `#F8FAFC`), **sort** (`neutral-900` / `neutral-950` / `black`) og **DTL-orange** (`orange-500` / `#fa8f4d`, hover `orange-600`). Ingen blå, grønne, gule eller lilla accentfarver i admin-/UI-komponenter.
* **Ikoner:** Kun ensartede streg-ikoner fra `lucide-react`. Ingen emojis eller pyntegrafik i brugerfladen.
* **Én global spacing-regel:** Afstande, paddings og grid-gaps styres centralt via `GLOBAL_SPACING` (`superAdminConfig.ts`), `DROPDOWN_SPACING` (`SecureLayoutClient.tsx`) og `MODAL_SPACING` (`UserProfileModal.tsx`).
* **Ensartede formularer:** Brug `UI_CLASSES.label`, `UI_CLASSES.input` og `UI_CLASSES.select` fra `superAdminConfig.ts`.
* **Layout & Z-index (`SecureLayoutClient.tsx`):**
  * Rod-container bruger `h-screen overflow-hidden`.
  * Top-header: `z-[60]` | Profil-dropdown: `z-[70]` | Sticky toolbars: `z-20` | Modaler: `z-[80]`–`z-[90]`.

---

## Databasesikkerhed & Firestore Rules (Vigtigt for AI & drift)

* **Rigtigt login påkrævet:** Alle kald til Firestore kræver en aktiv Firebase Auth-session (`/da/login` eller `/en/login`). Uautoriserede kald afvises direkte af Firebase-serveren.
* **Multi-tenant klub-isolation:** Reglerne i `firestore.rules` låser `clubs`, `teams`, `users` og `drills` til brugerens eget `clubId` og forhindrer brugere i at ændre egen rolle, klub, abonnement eller rettigheder.
* **Standard-afvisning (Default Deny):** Alle nye Firestore-samlinger (f.eks. når nyt Dashboard eller ny Træningsplanlægger bygges forfra) er **blokeret som standard**, indtil de eksplicit tilføjes i `firestore.rules` og udgives i Firebase Console.
* **Ren log-ud:** `SecureLayoutClient.tsx` afmonterer undersider (`isLoggingOut = true`) før `signOutUser()`, så ingen side kalder Firestore uden aktiv session.
* **Kendt begrænsning (Auth-sletning):** Permanent sletning i Super Admin fjerner alle Firestore-dokumenter, men browser-SDK'et kan ikke slette andre brugeres konti i Firebase Authentication. Indtil en server-side Admin SDK-funktion er på plads, skal genbrugte test-emails slettes manuelt under *Firebase Console → Authentication*.

---

## Internationalization (i18n)

Projektet adskiller offentlige og sikrede oversættelser:

1. **Offentlige sider (`(main)`):** Hentes fra `i18n/main.ts` via `LanguageProvider` og `useLanguage()`.
2. **Sikrede sider (`(secure)`):** Hentes på serveren fra `i18n/secure.ts` (typer i `i18n/secureTranslations.ts`) og sendes som `dict`-prop til klientkomponenterne. Super Admin bruger desuden `tx(lang, da, en)` fra `superAdminConfig.ts`.
   * *Tip:* Genstart `npm run dev` efter ændringer i `i18n/secure.ts`.

### Next.js App Router — `params` & `validateLang`
I Next.js 15 er `params` asynkron i server-komponenter. Brug altid `Promise<{ lang: string }>` og normalisér med `validateLang`:

```ts
import validateLang from '@/lib/lang';

const { lang } = await params;
const locale = validateLang(lang);
```

I klientkomponenter bruges `React.use(paramsPromise)`.

---

## Developer Tools (Rolle- & Abonnementssimulering)

Rigtige DTL-ansatte (`isDTLStaff` / `isOwner`) har adgang til **Developer Tools** via profil-ikonet øverst til højre i `SecureLayoutClient.tsx`. Her kan man live simulere både **Abonnement** og **Roller** (inkl. DTL-roller i Super Admin) og klikke **Nulstil / Reset** for at vende tilbage til sin rigtige profil.

---

## Status & Roadmap

### Gennemført
* [x] **Super Admin (`/super-admin`):** Fuld DA/EN-understøttelse, DTL Stab med 8-punkts rettigheds-matrix, klub- og holdstyring (inkl. 1-kliks hurtig-opretter og manuel hold-rækkefølge), kontaktpersoner, individuelle licenser, abonnements-skift samt global søgning og statusfilter.
* [x] **Sikker brugeroprettelse & Support:** Standard invitationsmail (`inviteAuthUserAsAdmin`), stærk manuel kode til test (12+ tegn) og 1-kliks **Send ny adgangskode** i `UserProfileModal`.
* [x] **To-trins permanent sletning:** Aktive klubber deaktiveres først; inaktive klubber kan gendannes eller slettes permanent (med `SLET`/`DELETE`-bekræftelse) inkl. alle tilknyttede hold og klub-brugere.
* [x] **Firestore Security Rules (`firestore.rules`):** Udgivet på Firebase-serveren for alle 6 aktive samlinger (`clubs`, `teams`, `users`, `drills`, `sessions`, `user-dashboards`) + default-deny og forberedt `isClubAdminFor(clubId)`.
* [x] **Brugerkort (`UserProfileModal.tsx`):** `mode="admin"` og `mode="self"` med upload til Firebase Storage (`users/avatars/`).
* [x] **Øvelseskatalog (Fase 1):** Create Drill Modal med 3 faner, Smart Pitch-beregner, RPE, billede/video/YouTube og 4-Corner-tags.

### Næste skridt (Roadmap)
* [ ] **Klub-Admin visning (Selvbetjening):** Klubbens eget administrationsområde (låst 100 % til brugerens eget `clubId`) til styring af egne hold og brugere.
* [ ] **Nyt Bruger-Dashboard & Træningsplanlægger:** Planlagt fuld nybygning fra bunden med opdateret datamodel og tilhørende regler i `firestore.rules`.
* [ ] **AI Command Center & Ecosystem Gateway:** Udbygning af pladsholder-fanerne i Super Admin (AI-modeller + Veo, Wyscout, Catapult, Next11).
* [ ] **Økonomi & Revenue Dashboard:** MRR/ARR, fakturering og nøgletal (`canViewFinances`).
* [ ] **Zero-Trust Impersonation & Admin SDK Auth-sletning:** Support-impersonation med GDPR-sløring samt server-side sletning af Firebase Auth-konti.

---

## Git-arbejdsgang
Arbejd altid i feature-branches (f.eks. `feature/super-admin`), kør `npx tsc --noEmit` og `npm run test`, og push løbende til GitHub.


## Go-Live Tjekliste (Sikkerhed & Drift)

### 1. Kritisk sikkerhed (skal lukkes før launch)

* [ ] **Fjern Ejer-fallback i `lib/server/data.ts`:** Skift fallback-brugeren i `fetchUserAccessLevel` fra `UserRole.DTLOwner` til `UserRole.Unauthenticated` (nul rettigheder).
* [ ] **Tving login i `components/UserContext.tsx`:** Når `!firebaseUser`, må systemet ikke længere falde tilbage på `initialUser` — brugeren skal sendes direkte videre til `/${lang}/login`.
* [ ] **Test uden login i inkognito-vindue:** Åbn `/da/super-admin`, `/da/club` og `/da/dashboard` uden aktivt login og bekræft, at alle sikrede sider straks viderestiller til `/da/login`.
* [ ] **Tjek `firestore.rules` for almindelige roller:** Test med en ikke-ejer konto (f.eks. en DTL-sælger, en Klub-Admin og en Træner), at de kun kan læse/skrive det tilladte — inkl. at de må opdatere deres eget `lastLoginAt`-felt ved login.

### 2. Oprydning & stabilitet

* [ ] **Fjern `permission-denied` i serverloggen (`lib/server/data.ts`):** Pak Firestore-kaldet i `fetchUserAccessLevel` ind i `if (typeof window !== 'undefined')`, så server-siden ikke laver et ulogget databasekald ved hvert sideload.
* [ ] **Tjek dev-fallback i `ClubAdminClient.tsx`:** Beslut om DTL-stab uden eget `clubId` skal have en rigtig klubvælger i produktion i stedet for automatisk at indlæse første aktive klub.
* [ ] **Slå test-adgangskoder fra eller gennemgå testkonti:** Ryd op i eventuelle testbrugere og testklubber, der er oprettet under udviklingen.

### 3. Næste sikkerhedsniveau (anbefalet til produktion)

* [ ] **Server-side session-cookies i Next.js middleware:** Tilføj Firebase session-cookies, så uloggede brugere afvises allerede på serveren, inden siden overhovedet sendes til browseren.

### 4. Permanent datasletning & server-oprydning (Backend / Cloud Function)
- [ ] **Opret Cloud Function (Firebase Admin SDK) til komplet klub-sletning:**
  - Slet filer i **Firebase Storage** knyttet til klubben (`logoUrl` og brugernes `photoUrl`).
  - Slet alle fremtidige `clubId`-collections (træningspas, øvelser, kampe, kalenderbegivenheder, spillerdata osv.).
  - Slet tilknyttede **Firebase Auth**-konti, så tidligere kunders email-adresser frigives igen.
- [ ] **Opdater `firestore.rules` for `deletionLogs`:** Giv `create`-adgang kun til DTL-stab med `canDeleteDataPermanently` (eller `DTLOwner`) og `read`-adgang til Ejer/Admin.
- [ ] **Fast intern oprydningsregel:** Definér hvor mange dage deaktiverede klubber beholdes (typisk 30–90 dage efter aftale), før de slettes permanent — adskilt fra faktura-/bogføringsdata, som ofte opbevares separat.
