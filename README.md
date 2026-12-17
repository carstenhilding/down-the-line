## Design System & UI-Regler (Global Standard)

Alle sider i det sikrede område skal følge samme stilrene, ensartede udtryk (med **The Turf -> Drill Catalog** som reference):

- **Farvepalette (Strengt låst):** Udelukkende **hvid**, **sort** (`neutral-900`/`neutral-950`/`black`) og **DTL-orange** (`orange-500` / `#fa8f4d` samt hover `orange-600` / `#e07f44`). Ingen grønne, blå, gule eller røde statusfarver i admin/UI-komponenter.
- **Ikoner & grafik:** Kun ensartede streg-ikoner fra `lucide-react`. Ingen emojis, kongekroner eller pyntegrafik på applikationens sider.
- **Én global spacing-regel:** Hver side/komponent skal definere og genbruge én samlet spacing-konstant (f.eks. `GLOBAL_SPACING`) for responsiv padding, grid-gaps og celle-afstande på tværs af mobil, laptop og `2xl`.
- **Layout & Z-index hierarki (`SecureLayoutClient.tsx`):**
  - Rod-container bruger `h-screen overflow-hidden` så sidemenu og dropdowns aldrig klippes ved kort indhold.
  - Top-header: `z-[60]` | Profil-dropdown: `z-[70]` | Sticky side-toolbars: `z-20` | Modaler: `z-[80]`–`z-[90]`.

## Status & Roadmap (Super Admin & Brugerprofiler)

### Gennemført
- [x] **Super Admin (`/super-admin`):** Fuld DA/EN-understøttelse, DTL Stab med granulær 8-punkts rettigheds-matrix (IAM), klub- og holdstyring, individuelle brugere samt soft-delete/gendannelse mod Firestore (`users`, `clubs`, `teams`).
- [x] **Global søgning:** Søgefeltet i Super Admin søger på tværs af klubber, hold, DTL-stab og brugere uanset aktiv fane.
- [x] **Adressekort & Profilbillede (`components/UserProfileModal.tsx`):** Genbrugelig modal med upload til Firebase Storage (`users/avatars/`). Understøtter to tilstande:
  - `mode="admin"`: Fuld redigering inkl. email, stilling og interne DTL-noter i Super Admin.
  - `mode="self"`: Tilgås via profil-menuen (`Indstillinger`). Brugeren kan opdatere eget billede, kontaktinfo, adresse og nødkontakt, mens email, rolle, abonnement og adgange er låst.
- [x] **Ensartet Profil-dropdown (`components/SecureLayoutClient.tsx`):** Mørk profil-header med live avatar, kompakt DA/EN pill-skifter og sammenklappelig Developer Tools (faner for Abonnement og Roller + Nulstil-knap).

### Planlagt (Næste moduler i Super Admin)
- [ ] **Overblik (KPI Dashboard):** Aktive klubber, brugere, hold og nøgletal.
- [ ] **Økonomi & Betaling:** Abonnementer, fakturering, MRR/ARR og moms.
- [ ] **Overvågning & Kvoter:** Lagerforbrug, brugerlofter og systemstatus.
- [ ] **Data, GDPR & Audit Log:** Sporbarhed, dataeksport og kontrolleret 3-trins sletning.
- [ ] **AI Command Center & Ecosystem Gateway:** Udbygning af AI-indstillinger og 3. parts integrationer (Veo, Wyscout, Catapult, Next11).