'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { UserRole, SubscriptionLevel, DTLClub, DTLTeam, DTLUser } from '@/lib/server/data';
import { useUser } from '@/components/UserContext';
import { db } from '@/firebase/config';
import { collection, addDoc, serverTimestamp, getDocs, doc, updateDoc } from 'firebase/firestore';
import { getStorage, ref, uploadBytes, getDownloadURL } from 'firebase/storage';

const subscriptionLevels: SubscriptionLevel[] = [
  'Starter', 'Advance', 'Expert', 'Essential', 'Growth', 'Complete', 'Performance', 'Elite', 'Enterprise', 'Federation'
];

const userRoles: UserRole[] = Object.values(UserRole).filter(role => role !== UserRole.Unauthenticated);
const dtlStaffRoles: UserRole[] = [UserRole.Developer, UserRole.Tester, UserRole.CustomRole];

const roleTranslations: Record<UserRole, string> = {
  [UserRole.Unauthenticated]: 'Ikke logget ind',
  [UserRole.Developer]: 'Udvikler (DTL)',
  [UserRole.Tester]: 'Tester (DTL)',
  [UserRole.CustomRole]: 'DTL Ansat / Support',
  [UserRole.ClubOwner]: 'Klubejer',
  [UserRole.ClubAdmin]: 'Klub Administrator',
  [UserRole.Management]: 'Ledelse / Bestyrelse',
  [UserRole.AcademyDirector]: 'Akademichef',
  [UserRole.HeadOfCoach]: 'Head of Coaching',
  [UserRole.YouthDevelopmentCoach]: 'Ungdomsudviklingstræner',
  [UserRole.Coach]: 'Cheftræner',
  [UserRole.AssistantCoach]: 'Assistenttræner',
  [UserRole.KeeperCoach]: 'Målmandstræner',
  [UserRole.TransitionsCoach]: 'Transitionstræner',
  [UserRole.IndividualCoach]: 'Individuel Træner',
  [UserRole.DefenseCoach]: 'Forsvarstræner',
  [UserRole.AttackCoach]: 'Angrebstræner',
  [UserRole.DeadBallCoach]: 'Dødboldstræner',
  [UserRole.FitnessCoach]: 'Fysisk Træner',
  [UserRole.Physio]: 'Fysioterapeut / Lægestab',
  [UserRole.Analyst]: 'Videoanalytiker',
  [UserRole.TeamLead]: 'Holdleder',
  [UserRole.Player]: 'Spiller',
  [UserRole.Parent]: 'Forælder',
  [UserRole.Scout]: 'Scout',
  [UserRole.ExternalPlayer]: 'Ekstern Spiller (Prøve)'
};

const ageGroupsList = [
  'Senior', 'U23', 'U21', 'U19', 'U17', 'U16', 'U15', 'U14', 'U13', 'U12', 'U11', 'U10', 'U9', 'U8', 'U7', 'U6', 'U5'
];

const countriesList = [
  { code: 'DK', name: 'Danmark' }, { code: 'SE', name: 'Sverige' }, { code: 'NO', name: 'Norge' },
  { code: 'FI', name: 'Finland' }, { code: 'IS', name: 'Island' }, { code: 'GB', name: 'Storbritannien' },
  { code: 'DE', name: 'Tyskland' }, { code: 'NL', name: 'Holland' }, { code: 'BE', name: 'Belgien' },
  { code: 'FR', name: 'Frankrig' }, { code: 'ES', name: 'Spanien' }, { code: 'IT', name: 'Italien' },
  { code: 'PT', name: 'Portugal' }, { code: 'CH', name: 'Schweiz' }, { code: 'AT', name: 'Østrig' },
  { code: 'PL', name: 'Polen' }, { code: 'US', name: 'USA' }, { code: 'CA', name: 'Canada' },
  { code: 'MX', name: 'Mexico' }, { code: 'AU', name: 'Australien' }, { code: 'NZ', name: 'New Zealand' },
];

const federationsList = [
  { id: 'dbu', name: 'DBU (Danmark)' }, { id: 'svff', name: 'SvFF (Sverige)' }, { id: 'nff', name: 'NFF (Norge)' },
  { id: 'fa', name: 'The FA (England)' }, { id: 'dfb', name: 'DFB (Tyskland)' }, { id: 'rfef', name: 'RFEF (Spanien)' },
  { id: 'figc', name: 'FIGC (Italien)' }, { id: 'fff', name: 'FFF (Frankrig)' }, { id: 'knvb', name: 'KNVB (Holland)' },
  { id: 'ussoccer', name: 'US Soccer (USA)' }, { id: 'mls', name: 'MLS (USA/Canada)' }, 
  { id: 'football_australia', name: 'Football Australia' }, { id: 'uefa', name: 'UEFA (Europa)' }, { id: 'concacaf', name: 'CONCACAF (Nordamerika)' },
];

const subscriptionDescriptions: Record<string, string> = {
  'Starter': 'Træner (Basis): Kalender, simpel kommunikation og standard øvelseskatalog.',
  'Advance': 'Træner (Udvidet): Inkluderer simpel readiness og periodisering.',
  'Expert': 'Træner (Premium): Fuld adgang inkl. The Infinite Canvas og avanceret AI.',
  'Essential': 'Breddeklub (Basis): Kalender, fremmøde, standard øvelser og simpel klub-admin.',
  'Growth': 'Breddeklub (Udvidet): Tilføjer Readiness (light), kampstatistik og ledelses-KPI\'er.',
  'Complete': 'Breddeklub (Premium): The Infinite Canvas, IDP (udviklingsmål) og skadesoversigt.',
  'Performance': 'Akademi (Basis): Avanceret periodisering, fuld fysisk status og scouting-notifikationer.',
  'Elite': 'Akademi (Premium): Dyb AI-taktik, DTL Studio 3D, transitionstræner og fuld rehab-styring.',
  'Enterprise': 'Pro-Klub: Universal XML import, Live-analyse, API-gateway til GPS og AI-prognoser.',
  'Federation': 'Forbunds-licens: Giver adgang til Multi-tenant overvågning af under-klubber.'
};

const teamLevelDescriptions: Record<string, string> = {
  'Bredde': 'Fokus på udvikling & logistik. Lavere forventet træningsmængde. Mildere AI-fysiologiske advarsler.',
  'Performance': 'Fokus på resultat & kamp. Låser op for dybere kampforberedelse og video-integration.',
  'Elite': 'Fuld videnskabelig pakke. Streng AI-overvågning af skadesrisiko (ACWR) og data-drevet periodisering.'
};

export default function SuperAdminClient({ lang }: { lang: string }) {
  const { user } = useUser();
  const [activeTab, setActiveTab] = useState<'users' | 'clubs' | 'teams' | 'ai' | 'api'>('clubs');
  
  const [selectedClubId, setSelectedClubId] = useState<string | null>(null);

  const [clubs, setClubs] = useState<DTLClub[]>([]);
  const [teams, setTeams] = useState<DTLTeam[]>([]);
  const [systemUsers, setSystemUsers] = useState<DTLUser[]>([]);

  const [isDTLStaffMode, setIsDTLStaffMode] = useState(false);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);

  const [newUser, setNewUser] = useState({
      name: '',
      email: '',
      primaryRole: UserRole.Coach,
      secondaryRoles: [] as UserRole[],
      subscriptionLevel: 'Starter' as SubscriptionLevel,
      clubId: '' 
  });

  const [dtlPermissions, setDtlPermissions] = useState({
      canManageClubs: false,
      canManageUsers: false,
      canViewFinances: false,
  });

  const [newClub, setNewClub] = useState({
      name: '',
      country: 'DK', 
      subscriptionLevel: 'Essential' as SubscriptionLevel,
      parentFederationId: ''
  });

  const [newTeam, setNewTeam] = useState({
      name: '',
      ageGroup: '',
      gender: 'Male',
      level: 'Bredde',
      clubId: ''
  });

  const [isLoading, setIsLoading] = useState(false);
  const [message, setMessage] = useState<{type: 'success' | 'error', text: string} | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<{ type: 'club' | 'team' | 'user', id: string, name: string } | null>(null);

  const fetchAllData = async () => {
    try {
      const clubsQuery = await getDocs(collection(db, "clubs"));
      const clubList: DTLClub[] = [];
      clubsQuery.forEach((doc) => {
        clubList.push({ id: doc.id, ...doc.data() } as DTLClub);
      });
      clubList.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
      setClubs(clubList);

      const teamsQuery = await getDocs(collection(db, "teams"));
      const teamList: DTLTeam[] = [];
      teamsQuery.forEach((doc) => {
        teamList.push({ id: doc.id, ...doc.data() } as DTLTeam);
      });
      setTeams(teamList);

      const usersQuery = await getDocs(collection(db, "users"));
      const userList: DTLUser[] = [];
      usersQuery.forEach((doc) => {
        userList.push({ id: doc.id, ...doc.data() } as DTLUser);
      });
      setSystemUsers(userList);

    } catch (error) {
      console.error("Fejl ved hentning af data:", error);
    }
  };

  useEffect(() => {
    fetchAllData();
  }, []);

  const handleLogoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setLogoFile(file);
      setLogoPreview(URL.createObjectURL(file)); 
    }
  };

  const handleCreateClub = async () => {
    if (!newClub.name.trim()) {
      setMessage({ type: 'error', text: 'Klubnavn er påkrævet.' });
      return;
    }

    setIsLoading(true);
    setMessage(null);

    try {
      let uploadedLogoUrl = '';
      if (logoFile) {
        const storage = getStorage();
        const storageRef = ref(storage, `clubs/logos/${Date.now()}_${logoFile.name}`);
        const snapshot = await uploadBytes(storageRef, logoFile);
        uploadedLogoUrl = await getDownloadURL(snapshot.ref);
      }

      const clubsRef = collection(db, "clubs");
      const clubData = {
        name: newClub.name,
        country: newClub.country,
        subscriptionLevel: newClub.subscriptionLevel,
        logoUrl: uploadedLogoUrl || null, 
        isActive: true,
        createdAt: serverTimestamp(),
        integrations: { veoEnabled: false, wyscoutEnabled: false, catapultEnabled: false },
        aiSettings: { physioRiskTolerance: 'Medium', autoTaggingEnabled: false, predictiveSessionEnabled: false },
        tenantConfig: { parentFederationId: newClub.parentFederationId || null }
      };

      const docRef = await addDoc(clubsRef, clubData);
      setMessage({ type: 'success', text: `Klubben "${newClub.name}" blev oprettet med ID: ${docRef.id}` });
      setNewClub({ name: '', country: 'DK', subscriptionLevel: 'Essential', parentFederationId: '' });
      setLogoFile(null);
      setLogoPreview(null);
      await fetchAllData();
      
    } catch (error) {
      console.error("Fejl ved oprettelse af klub:", error);
      setMessage({ type: 'error', text: 'Der skete en fejl. Kunne ikke oprette klubben.' });
    } finally {
      setIsLoading(false);
    }
  };

  const handleCreateTeam = async (targetClubId?: string) => {
    const clubToUse = targetClubId || newTeam.clubId;
    if (!newTeam.name.trim() || !clubToUse) {
      setMessage({ type: 'error', text: 'Holdnavn og valgt klub er påkrævet.' });
      return;
    }

    setIsLoading(true);
    setMessage(null);

    try {
      const teamsRef = collection(db, "teams");
      const teamData = {
        name: newTeam.name,
        ageGroup: newTeam.ageGroup,
        gender: newTeam.gender,
        level: newTeam.level,
        clubId: clubToUse,
        isActive: true,
        createdAt: serverTimestamp(),
      };

      await addDoc(teamsRef, teamData);
      setMessage({ type: 'success', text: `Holdet "${newTeam.name}" blev oprettet.` });
      setNewTeam({ name: '', ageGroup: '', gender: 'Male', level: 'Bredde', clubId: '' });
      await fetchAllData();
      
    } catch (error) {
      console.error("Fejl ved oprettelse af hold:", error);
      setMessage({ type: 'error', text: 'Der skete en fejl. Kunne ikke oprette holdet.' });
    } finally {
      setIsLoading(false);
    }
  };

  const handleCreateUser = async (targetClubId?: string) => {
    const clubToUse = targetClubId || newUser.clubId;
    if (!newUser.name.trim() || !newUser.email.trim()) {
      setMessage({ type: 'error', text: 'Navn og email er påkrævet.' });
      return;
    }

    setIsLoading(true);
    setMessage(null);

    try {
      const targetClubObj = clubs.find(c => c.id === clubToUse);
      const inheritedSub = targetClubObj ? targetClubObj.subscriptionLevel : newUser.subscriptionLevel;

      const usersRef = collection(db, "users");
      const userData = {
        name: newUser.name,
        fullName: newUser.name, 
        email: newUser.email,
        role: isDTLStaffMode ? UserRole.CustomRole : newUser.primaryRole, 
        secondaryRoles: isDTLStaffMode ? [] : newUser.secondaryRoles, 
        subscriptionLevel: isDTLStaffMode ? 'Enterprise' : inheritedSub,
        clubId: isDTLStaffMode ? null : (clubToUse || null),
        isActive: true,
        createdAt: serverTimestamp(),
        isDTLStaff: isDTLStaffMode, 
        customPermissions: isDTLStaffMode ? dtlPermissions : {} 
      };

      await addDoc(usersRef, userData);
      setMessage({ type: 'success', text: `${isDTLStaffMode ? 'DTL-medarbejder' : 'Bruger'} "${newUser.name}" blev oprettet.` });
      
      setNewUser({ name: '', email: '', primaryRole: UserRole.Coach, secondaryRoles: [], subscriptionLevel: 'Starter', clubId: '' });
      setDtlPermissions({ canManageClubs: false, canManageUsers: false, canViewFinances: false });
      await fetchAllData();
      
    } catch (error) {
      console.error("Fejl ved oprettelse af bruger:", error);
      setMessage({ type: 'error', text: 'Der skete en fejl. Kunne ikke oprette brugeren.' });
    } finally {
      setIsLoading(false);
    }
  };

  const executeSoftDelete = async () => {
    if (!deleteConfirm) return;

    const { type, id } = deleteConfirm;
    let collectionName = '';
    if (type === 'club') collectionName = 'clubs';
    if (type === 'team') collectionName = 'teams';
    if (type === 'user') collectionName = 'users';

    try {
      const docRef = doc(db, collectionName, id);
      await updateDoc(docRef, { isActive: false }); 
      
      setMessage({ type: 'success', text: `Elementet blev flyttet til papirkurven (Inaktiv).` });
      setDeleteConfirm(null);
      await fetchAllData();
    } catch (error) {
      console.error("Fejl ved sletning:", error);
      setMessage({ type: 'error', text: 'Kunne ikke slette elementet.' });
    }
  };

  const handleRestore = async (type: 'club' | 'team' | 'user', id: string) => {
    let collectionName = '';
    if (type === 'club') collectionName = 'clubs';
    if (type === 'team') collectionName = 'teams';
    if (type === 'user') collectionName = 'users';

    try {
      const docRef = doc(db, collectionName, id);
      await updateDoc(docRef, { isActive: true });
      setMessage({ type: 'success', text: `Elementet blev gendannet succesfuldt!` });
      await fetchAllData();
    } catch (error) {
      console.error("Fejl ved gendannelse:", error);
      setMessage({ type: 'error', text: 'Kunne ikke gendanne elementet.' });
    }
  };

  const toggleSecondaryRole = (role: UserRole) => {
    setNewUser(prev => {
      if (prev.secondaryRoles.includes(role)) {
        return { ...prev, secondaryRoles: prev.secondaryRoles.filter(r => r !== role) };
      } else {
        return { ...prev, secondaryRoles: [...prev.secondaryRoles, role] };
      }
    });
  };

  const toggleDtlPermission = (permission: keyof typeof dtlPermissions) => {
    setDtlPermissions(prev => ({
      ...prev,
      [permission]: !prev[permission]
    }));
  };

  const getClubName = (clubId?: string | null) => {
    if (!clubId) return '- (Uafhængig)';
    const club = clubs.find(c => c.id === clubId);
    return club ? club.name : 'Ukendt klub';
  };

  if (!user.isDTLStaff && user.role !== UserRole.Developer && user.role !== UserRole.Tester) {
    return (
      <div className="flex-1 flex flex-col min-h-screen bg-gray-50 items-center justify-center p-4 relative z-10">
        <div className="bg-white p-8 rounded-xl shadow-sm border border-red-100 max-w-md w-full text-center">
          <div className="w-16 h-16 bg-red-50 text-red-500 rounded-full flex items-center justify-center mx-auto mb-4">
             <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <h1 className="text-2xl font-bold text-gray-800 mb-2">Adgang Nægtet</h1>
          <p className="text-gray-600 mb-6">Dette område er udelukkende for Down The Line personale.</p>
          <Link href={`/${lang}/dashboard`} className="bg-orange-500 hover:bg-orange-600 text-white font-bold py-3 px-6 rounded-lg transition-colors inline-block w-full">
            Tilbage til kontrolpanel
          </Link>
        </div>
      </div>
    );
  }

  const selectedClub = clubs.find(c => c.id === selectedClubId);

  return (
    <div className="flex-1 min-h-screen bg-gray-50 p-4 md:p-6 lg:p-8 w-full relative z-10">
      <div className="max-w-7xl mx-auto">
        <div className="mb-8 flex justify-between items-end">
          <div>
            <h1 className="text-2xl md:text-3xl font-bold text-gray-800">DTL Super Admin</h1>
            <p className="text-gray-600 mt-2">Håndtér klubber, hold og det globale økosystem.</p>
          </div>
          <div className="bg-white px-4 py-2 rounded-lg shadow-sm border border-gray-200 text-sm">
             Logget ind som: <span className="font-bold text-orange-500">{user.name}</span>
          </div>
        </div>

        {message && (
          <div className={`mb-6 p-4 rounded-lg border ${message.type === 'success' ? 'bg-green-50 border-green-200 text-green-800' : 'bg-red-50 border-red-200 text-red-800'}`}>
            {message.text}
          </div>
        )}

        {deleteConfirm && (
          <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-xl max-w-md w-full p-6 shadow-xl border border-gray-200 text-center">
              <div className="w-12 h-12 bg-red-100 text-red-600 rounded-full flex items-center justify-center mx-auto mb-4 text-xl font-bold">!</div>
              <h3 className="text-xl font-bold text-gray-900 mb-2">Bekræft sletning</h3>
              <p className="text-gray-600 mb-6">
                Er du sikker på, at du vil flytte <span className="font-semibold text-gray-800">"{deleteConfirm.name}"</span> til papirkurven? Elementet deaktiveres, men kan gendannes igen senere.
              </p>
              <div className="flex space-x-3">
                <button 
                  onClick={() => setDeleteConfirm(null)}
                  className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-800 font-semibold py-2 px-4 rounded-lg transition-colors"
                >
                  Annuller
                </button>
                <button 
                  onClick={executeSoftDelete}
                  className="flex-1 bg-red-600 hover:bg-red-700 text-white font-semibold py-2 px-4 rounded-lg transition-colors"
                >
                  Ja, slet
                </button>
              </div>
            </div>
          </div>
        )}

        {/* HVIS EN KLUB ER VALGT (DRILL-DOWN VIST I DETALJER) */}
        {selectedClubId && selectedClub ? (
          <div className="space-y-6">
            <button 
              onClick={() => setSelectedClubId(null)}
              className="inline-flex items-center text-sm font-semibold text-orange-600 hover:text-orange-800 mb-2"
            >
              ← Tilbage til alle klubber
            </button>

            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 flex items-center justify-between">
              <div className="flex items-center space-x-4">
                <div className="h-16 w-16 bg-gray-100 rounded-full flex items-center justify-center overflow-hidden border border-gray-200 shadow-sm">
                  {(selectedClub as any).logoUrl ? (
                    <img src={(selectedClub as any).logoUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <span className="text-2xl font-bold text-gray-400">{selectedClub.name ? selectedClub.name.substring(0, 2).toUpperCase() : 'DT'}</span>
                  )}
                </div>
                <div>
                  <h2 className="text-2xl font-bold text-gray-900">{selectedClub.name}</h2>
                  <p className="text-sm text-gray-500">Klub ID: <span className="font-mono">{selectedClub.id}</span> • Land: {selectedClub.country}</p>
                </div>
              </div>
              <div>
                <span className="px-3 py-1 text-xs font-semibold rounded-full bg-blue-100 text-blue-800">
                  {selectedClub.subscriptionLevel}
                </span>
              </div>
            </div>

            {/* SEKTION: HOLD TILKNYTTET KLUBBEN */}
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
              <div className="flex justify-between items-center mb-4">
                <h3 className="text-lg font-bold text-gray-800">Hold under {selectedClub.name}</h3>
              </div>
              
              <div className="bg-gray-50 p-4 rounded-lg border border-gray-200 mb-6 grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Holdnavn *</label>
                  <input type="text" className="w-full p-2 text-sm border border-gray-300 rounded bg-white" placeholder="F.eks. U17 Elite" value={newTeam.name} onChange={(e) => setNewTeam({...newTeam, name: e.target.value})} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Årgang</label>
                  <select className="w-full p-2 text-sm border border-gray-300 rounded bg-white" value={newTeam.ageGroup} onChange={(e) => setNewTeam({...newTeam, ageGroup: e.target.value})}>
                    <option value="">Vælg årgang</option>
                    {ageGroupsList.map(a => <option key={a} value={a}>{a}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Niveau</label>
                  <select className="w-full p-2 text-sm border border-gray-300 rounded bg-white" value={newTeam.level} onChange={(e) => setNewTeam({...newTeam, level: e.target.value})}>
                    <option value="Elite">Elite</option>
                    <option value="Performance">Performance</option>
                    <option value="Bredde">Bredde</option>
                  </select>
                </div>
                <button 
                  onClick={() => handleCreateTeam(selectedClubId)}
                  className="bg-orange-500 hover:bg-orange-600 text-white text-sm font-bold py-2 px-4 rounded transition-colors"
                >
                  Opret Hold til Klub
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Holdnavn</th>
                      <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Årgang & Køn</th>
                      <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Niveau</th>
                      <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Status</th>
                      <th className="px-4 py-2 text-right text-xs font-medium text-gray-500 uppercase">Handling</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {teams.filter((t: any) => t.clubId === selectedClubId).map((team: any) => (
                      <tr key={team.id}>
                        <td className="px-4 py-3 text-sm font-bold text-gray-900">{team.name}</td>
                        <td className="px-4 py-3 text-sm text-gray-500">{team.ageGroup || '-'} • {team.gender}</td>
                        <td className="px-4 py-3 text-sm text-gray-500">{team.level}</td>
                        <td className="px-4 py-3 text-sm">
                          <span className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${team.isActive !== false ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                            {team.isActive !== false ? 'Aktiv' : 'Inaktiv'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right text-sm">
                          {team.isActive !== false ? (
                            <button onClick={() => setDeleteConfirm({ type: 'team', id: team.id, name: team.name })} className="text-red-600 hover:text-red-800 font-semibold">Slet</button>
                          ) : (
                            <button onClick={() => handleRestore('team', team.id)} className="text-green-600 hover:text-green-800 font-semibold">Gendan</button>
                          )}
                        </td>
                      </tr>
                    ))}
                    {teams.filter((t: any) => t.clubId === selectedClubId).length === 0 && (
                      <tr><td colSpan={5} className="px-4 py-6 text-center text-gray-400">Ingen hold oprettet under denne klub endnu.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* SEKTION: BRUGERE TILKNYTTET KLUBBEN */}
            <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
              <h3 className="text-lg font-bold text-gray-800 mb-4">Brugere tilknyttet {selectedClub.name}</h3>

              <div className="bg-gray-50 p-4 rounded-lg border border-gray-200 mb-6 grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Navn *</label>
                  <input type="text" className="w-full p-2 text-sm border border-gray-300 rounded bg-white" placeholder="Fulde navn" value={newUser.name} onChange={(e) => setNewUser({...newUser, name: e.target.value})} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Email *</label>
                  <input type="email" className="w-full p-2 text-sm border border-gray-300 rounded bg-white" placeholder="email@klub.dk" value={newUser.email} onChange={(e) => setNewUser({...newUser, email: e.target.value})} />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">Rolle</label>
                  <select className="w-full p-2 text-sm border border-gray-300 rounded bg-white" value={newUser.primaryRole} onChange={(e) => setNewUser({...newUser, primaryRole: e.target.value as UserRole})}>
                    {userRoles.filter(r => !dtlStaffRoles.includes(r)).map(role => (
                      <option key={role} value={role}>{roleTranslations[role]}</option>
                    ))}
                  </select>
                </div>
                <button 
                  onClick={() => handleCreateUser(selectedClubId)}
                  className="bg-orange-500 hover:bg-orange-600 text-white text-sm font-bold py-2 px-4 rounded transition-colors"
                >
                  Opret Bruger til Klub
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Navn & Email</th>
                      <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Rolle</th>
                      <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Status</th>
                      <th className="px-4 py-2 text-right text-xs font-medium text-gray-500 uppercase">Handling</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {systemUsers.filter((u: any) => u.clubId === selectedClubId).map((u: any) => (
                      <tr key={u.id}>
                        <td className="px-4 py-3">
                          <div className="text-sm font-bold text-gray-900">{u.name}</div>
                          <div className="text-xs text-gray-500">{u.email}</div>
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-600">
                          {roleTranslations[u.role as UserRole] || u.role}
                        </td>
                        <td className="px-4 py-3 text-sm">
                          <span className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${u.isActive !== false ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                            {u.isActive !== false ? 'Aktiv' : 'Inaktiv'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right text-sm">
                          {u.isActive !== false ? (
                            <button onClick={() => setDeleteConfirm({ type: 'user', id: u.id, name: u.name })} className="text-red-600 hover:text-red-800 font-semibold">Slet</button>
                          ) : (
                            <button onClick={() => handleRestore('user', u.id)} className="text-green-600 hover:text-green-800 font-semibold">Gendan</button>
                          )}
                        </td>
                      </tr>
                    ))}
                    {systemUsers.filter((u: any) => u.clubId === selectedClubId).length === 0 && (
                      <tr><td colSpan={4} className="px-4 py-6 text-center text-gray-400">Ingen brugere tilknyttet denne klub endnu.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : (
          /* STANDARD SUPER ADMIN MENU */
          <>
            <div className="flex space-x-2 md:space-x-4 mb-6 border-b border-gray-200 overflow-x-auto">
              <button onClick={() => setActiveTab('clubs')} className={`pb-3 px-4 whitespace-nowrap ${activeTab === 'clubs' ? 'border-b-2 border-orange-500 text-orange-500 font-semibold' : 'text-gray-500 hover:text-gray-700 transition-colors'}`}>Organisation (Klubber)</button>
              <button onClick={() => setActiveTab('teams')} className={`pb-3 px-4 whitespace-nowrap ${activeTab === 'teams' ? 'border-b-2 border-orange-500 text-orange-500 font-semibold' : 'text-gray-500 hover:text-gray-700 transition-colors'}`}>Hold</button>
              <button onClick={() => setActiveTab('users')} className={`pb-3 px-4 whitespace-nowrap ${activeTab === 'users' ? 'border-b-2 border-orange-500 text-orange-500 font-semibold' : 'text-gray-500 hover:text-gray-700 transition-colors'}`}>Brugere</button>
              <button onClick={() => setActiveTab('ai')} className={`pb-3 px-4 whitespace-nowrap ${activeTab === 'ai' ? 'border-b-2 border-orange-500 text-orange-500 font-semibold' : 'text-gray-500 hover:text-gray-700 transition-colors'}`}>AI Command Center</button>
              <button onClick={() => setActiveTab('api')} className={`pb-3 px-4 whitespace-nowrap ${activeTab === 'api' ? 'border-b-2 border-orange-500 text-orange-500 font-semibold' : 'text-gray-500 hover:text-gray-700 transition-colors'}`}>API & Gateway</button>
            </div>

            {/* KLUBBER */}
            {activeTab === 'clubs' && (
              <div className="space-y-8">
                <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                  <div className="flex items-center justify-between mb-6">
                     <h2 className="text-xl font-semibold text-gray-800">Opret ny klub</h2>
                     <span className="text-xs bg-gray-100 text-gray-600 px-2 py-1 rounded border border-gray-200">Multi-tenant Hub</span>
                  </div>
                  
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
                    <div className="md:col-span-2 mb-2">
                      <label className="block text-sm font-medium text-gray-700 mb-2">Klub Logo</label>
                      <div className="flex items-center space-x-4">
                        <div className="h-20 w-20 bg-gray-100 rounded-full flex items-center justify-center border border-gray-300 overflow-hidden shrink-0 shadow-sm">
                          {logoPreview ? (
                            <img src={logoPreview} alt="Logo preview" className="h-full w-full object-cover" />
                          ) : (
                            <span className="text-3xl">🛡️</span>
                          )}
                        </div>
                        <input type="file" accept="image/*" onChange={handleLogoChange} className="text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-orange-50 file:text-orange-700 hover:file:bg-orange-100 transition-colors cursor-pointer" />
                      </div>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">Klubnavn *</label>
                      <input type="text" className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 outline-none transition-all" placeholder="F.eks. FC København" value={newClub.name} onChange={(e) => setNewClub({...newClub, name: e.target.value})} />
                    </div>
                    
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">Landekode (Data Residency)</label>
                      <select className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 outline-none transition-all bg-white" value={newClub.country} onChange={(e) => setNewClub({...newClub, country: e.target.value})}>
                        {countriesList.map(country => <option key={country.code} value={country.code}>{country.name} ({country.code})</option>)}
                      </select>
                    </div>

                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">Abonnementsniveau</label>
                      <select className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 outline-none transition-all bg-white" value={newClub.subscriptionLevel} onChange={(e) => setNewClub({...newClub, subscriptionLevel: e.target.value as SubscriptionLevel})}>
                        {subscriptionLevels.map(level => <option key={level} value={level}>{level}</option>)}
                      </select>
                      <div className="mt-2 p-3 bg-gray-50 border border-gray-100 rounded-md">
                        <p className="text-xs text-gray-600 font-medium">
                          <span className="text-orange-500 mr-1">ℹ️</span> {subscriptionDescriptions[newClub.subscriptionLevel]}
                        </p>
                      </div>
                    </div>
                    
                    <div>
                       <label className="block text-sm font-medium text-gray-700 mb-2">Tilknyt Forbund (Federation ID) - Valgfrit</label>
                       <select className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 outline-none transition-all bg-white" value={newClub.parentFederationId} onChange={(e) => setNewClub({...newClub, parentFederationId: e.target.value})}>
                        <option value="">-- Intet overordnet forbund --</option>
                        {federationsList.map(fed => <option key={fed.id} value={fed.id}>{fed.name}</option>)}
                      </select>
                    </div>
                  </div>
                  <div className="flex justify-end border-t border-gray-100 pt-6">
                    <button onClick={() => handleCreateClub()} disabled={isLoading} className={`font-bold py-3 px-8 rounded-lg transition-colors shadow-sm text-white ${isLoading ? 'bg-orange-300 cursor-not-allowed' : 'bg-orange-500 hover:bg-orange-600'}`}>
                      {isLoading ? 'Opretter...' : 'Opret Klub'}
                    </button>
                  </div>
                </div>

                {/* KLUBBER TABEL - KLIKBARE KLUBBER */}
                <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                  <div className="p-6 border-b border-gray-200">
                    <h2 className="text-lg font-bold text-gray-800">Oprettede Klubber ({clubs.length}) - <span className="text-xs text-orange-500 font-normal">Klik på en klub for at se hold og brugere</span></h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-gray-200">
                      <thead className="bg-gray-50">
                        <tr>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Klub</th>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Land</th>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Abonnement</th>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
                          <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Handlinger</th>
                        </tr>
                      </thead>
                      <tbody className="bg-white divide-y divide-gray-200">
                        {clubs.map((club: any) => (
                          <tr key={club.id} onClick={() => setSelectedClubId(club.id)} className="hover:bg-orange-50 transition-colors cursor-pointer">
                            <td className="px-6 py-4 whitespace-nowrap">
                              <div className="flex items-center">
                                <div className="flex-shrink-0 h-10 w-10 bg-gray-100 rounded-full flex items-center justify-center overflow-hidden border border-gray-200">
                                  {club.logoUrl ? (
                                    <img src={club.logoUrl} alt="" className="h-full w-full object-cover" />
                                  ) : (
                                    <span className="text-gray-400 font-bold">{club.name ? club.name.substring(0, 2).toUpperCase() : 'DT'}</span>
                                  )}
                                </div>
                                <div className="ml-4">
                                  <div className="text-sm font-bold text-gray-900 underline decoration-orange-300">{club.name}</div>
                                  <div className="text-xs text-gray-500 font-mono">ID: {club.id}</div>
                                </div>
                              </div>
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                              {countriesList.find(c => c.code === club.country)?.name || club.country}
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap">
                              <span className="px-2 inline-flex text-xs leading-5 font-semibold rounded-full bg-blue-100 text-blue-800">
                                {club.subscriptionLevel}
                              </span>
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap">
                              <span className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${club.isActive !== false ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                                {club.isActive !== false ? 'Aktiv' : 'Inaktiv (Papirkurv)'}
                              </span>
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium" onClick={(e) => e.stopPropagation()}>
                              {club.isActive !== false ? (
                                <button onClick={() => setDeleteConfirm({ type: 'club', id: club.id, name: club.name })} className="text-red-600 hover:text-red-900 font-semibold">Slet</button>
                              ) : (
                                <button onClick={() => handleRestore('club', club.id)} className="text-green-600 hover:text-green-900 font-semibold">Gendan</button>
                              )}
                            </td>
                          </tr>
                        ))}
                        {clubs.length === 0 && (
                          <tr>
                            <td colSpan={5} className="px-6 py-8 text-center text-gray-500">Ingen klubber oprettet endnu.</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* HOLD */}
            {activeTab === 'teams' && (
              <div className="space-y-8">
                <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                  <h2 className="text-xl font-semibold mb-6 text-gray-800">Opret nyt hold</h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
                    <div className="md:col-span-2">
                      <label className="block text-sm font-medium text-gray-700 mb-2">Holdnavn *</label>
                      <input type="text" className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 outline-none transition-all" placeholder="F.eks. U17 Drenge Elite" value={newTeam.name} onChange={(e) => setNewTeam({...newTeam, name: e.target.value})} />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">Årgang</label>
                      <select className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 outline-none transition-all bg-white" value={newTeam.ageGroup} onChange={(e) => setNewTeam({...newTeam, ageGroup: e.target.value})}>
                        <option value="">-- Vælg Årgang --</option>
                        {ageGroupsList.map(age => <option key={age} value={age}>{age}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">Køn</label>
                      <select className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 outline-none transition-all bg-white" value={newTeam.gender} onChange={(e) => setNewTeam({...newTeam, gender: e.target.value})}>
                        <option value="Male">Drenge/Herrer</option>
                        <option value="Female">Piger/Kvinder</option>
                        <option value="Mixed">Blandet</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">Niveau</label>
                      <select className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 outline-none transition-all bg-white" value={newTeam.level} onChange={(e) => setNewTeam({...newTeam, level: e.target.value})}>
                        <option value="Elite">Elite / Akademi</option>
                        <option value="Performance">Performance / 1. Hold</option>
                        <option value="Bredde">Bredde</option>
                      </select>
                      <div className="mt-2 p-3 bg-gray-50 border border-gray-100 rounded-md">
                        <p className="text-xs text-gray-600 font-medium">
                          <span className="text-orange-500 mr-1">ℹ️</span> {teamLevelDescriptions[newTeam.level]}
                        </p>
                      </div>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-2">Tilknyt Klub *</label>
                      <select className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-orange-500 outline-none transition-all bg-white" value={newTeam.clubId} onChange={(e) => setNewTeam({...newTeam, clubId: e.target.value})}>
                        <option value="">-- Vælg en klub --</option>
                        {clubs.map(club => <option key={club.id} value={club.id}>{club.name}</option>)}
                      </select>
                    </div>
                  </div>
                  <div className="flex justify-end border-t border-gray-100 pt-6">
                    {/* RETTET HER: Kalder () => handleCreateTeam() */}
                    <button onClick={() => handleCreateTeam()} disabled={isLoading} className="font-bold py-3 px-8 rounded-lg bg-orange-500 hover:bg-orange-600 text-white shadow-sm">
                      {isLoading ? 'Opretter...' : 'Opret Hold'}
                    </button>
                  </div>
                </div>

                <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                  <div className="p-6 border-b border-gray-200">
                    <h2 className="text-lg font-bold text-gray-800">Oprettede Hold ({teams.length})</h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-gray-200">
                      <thead className="bg-gray-50">
                        <tr>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Holdnavn</th>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Klub</th>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Årgang & Køn</th>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
                          <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Handlinger</th>
                        </tr>
                      </thead>
                      <tbody className="bg-white divide-y divide-gray-200">
                        {teams.map((team: any) => (
                          <tr key={team.id} className="hover:bg-gray-50 transition-colors">
                            <td className="px-6 py-4 font-bold text-gray-900">{team.name}</td>
                            <td className="px-6 py-4 text-sm text-gray-900">{getClubName(team.clubId)}</td>
                            <td className="px-6 py-4 text-sm text-gray-500">{team.ageGroup || '-'} • {team.gender}</td>
                            <td className="px-6 py-4 whitespace-nowrap">
                              <span className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${team.isActive !== false ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                                {team.isActive !== false ? 'Aktiv' : 'Inaktiv'}
                              </span>
                            </td>
                            <td className="px-6 py-4 text-right">
                              {team.isActive !== false ? (
                                <button onClick={() => setDeleteConfirm({ type: 'team', id: team.id, name: team.name })} className="text-red-600 font-semibold">Slet</button>
                              ) : (
                                <button onClick={() => handleRestore('team', team.id)} className="text-green-600 font-semibold">Gendan</button>
                              )}
                            </td>
                          </tr>
                        ))}
                        {teams.length === 0 && (
                          <tr>
                            <td colSpan={5} className="px-6 py-8 text-center text-gray-500">Ingen hold oprettet endnu.</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* BRUGERE */}
            {activeTab === 'users' && (
              <div className="space-y-8">
                <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6">
                  <div className="flex items-center justify-between mb-6">
                    <h2 className="text-xl font-semibold text-gray-800">Opret ny personprofil</h2>
                    <div className="flex bg-gray-100 p-1 rounded-lg">
                      <button onClick={() => setIsDTLStaffMode(false)} className={`px-4 py-2 text-sm font-medium rounded-md transition-all ${!isDTLStaffMode ? 'bg-white shadow-sm text-orange-500' : 'text-gray-500'}`}>Klub-bruger</button>
                      <button onClick={() => setIsDTLStaffMode(true)} className={`px-4 py-2 text-sm font-medium rounded-md transition-all ${isDTLStaffMode ? 'bg-gray-800 shadow-sm text-white' : 'text-gray-500'}`}>DTL-Ansat</button>
                    </div>
                  </div>
                  
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
                    <div className="space-y-6">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">Navn *</label>
                        <input type="text" className="w-full p-3 border border-gray-300 rounded-lg outline-none" placeholder="Fulde navn" value={newUser.name} onChange={(e) => setNewUser({...newUser, name: e.target.value})} />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-gray-700 mb-2">Email *</label>
                        <input type="email" className="w-full p-3 border border-gray-300 rounded-lg outline-none" placeholder="email@domæne.dk" value={newUser.email} onChange={(e) => setNewUser({...newUser, email: e.target.value})} />
                      </div>

                      {!isDTLStaffMode && (
                        <>
                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">Tilknyt Klub (Valgfrit)</label>
                            <select 
                              className="w-full p-3 border border-gray-300 rounded-lg bg-white" 
                              value={newUser.clubId} 
                              onChange={(e) => {
                                const selectedClubId = e.target.value;
                                const selectedClub = clubs.find(c => c.id === selectedClubId);
                                setNewUser({
                                  ...newUser, 
                                  clubId: selectedClubId,
                                  subscriptionLevel: selectedClub ? selectedClub.subscriptionLevel : 'Starter'
                                });
                              }}
                            >
                              <option value="">-- Uafhængig (Ingen klub) --</option>
                              {clubs.map(club => (
                                <option key={club.id} value={club.id}>{club.name}</option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-sm font-medium text-gray-700 mb-2">Abonnementsniveau</label>
                            {newUser.clubId ? (
                              <div className="w-full p-3 border border-gray-200 bg-gray-100 rounded-lg text-gray-600 font-medium cursor-not-allowed">
                                {newUser.subscriptionLevel} (Arvet fra klub)
                              </div>
                            ) : (
                              <select 
                                className="w-full p-3 border border-gray-300 rounded-lg bg-white" 
                                value={newUser.subscriptionLevel} 
                                onChange={(e) => setNewUser({...newUser, subscriptionLevel: e.target.value as SubscriptionLevel})}
                              >
                                {subscriptionLevels.map(level => <option key={level} value={level}>{level}</option>)}
                              </select>
                            )}
                          </div>
                        </>
                      )}

                      {isDTLStaffMode && (
                        <div className="bg-blue-50 border border-blue-100 p-4 rounded-lg">
                          <p className="text-sm text-blue-800">
                            <strong>Bemærk:</strong> DTL-ansatte knyttes ikke til specifikke klubber og får automatisk systemomfattende adgang baseret på de tildelte rettigheder.
                          </p>
                        </div>
                      )}
                    </div>

                    {!isDTLStaffMode && (
                      <div className="space-y-6 bg-gray-50 p-6 rounded-lg border border-gray-200">
                        <div>
                          <label className="block text-sm font-bold text-gray-800 mb-2">Primær Rolle i Klubben *</label>
                          <select className="w-full p-3 border border-gray-300 rounded-lg bg-white shadow-sm" value={newUser.primaryRole} onChange={(e) => setNewUser({...newUser, primaryRole: e.target.value as UserRole, secondaryRoles: newUser.secondaryRoles.filter(r => r !== e.target.value)})}>
                            {userRoles.filter(r => !dtlStaffRoles.includes(r)).map(role => (
                              <option key={role} value={role}>{roleTranslations[role]}</option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-sm font-bold text-gray-800 mb-2">Ekstra Roller (Valgfrit)</label>
                          <div className="h-48 overflow-y-auto border border-gray-300 rounded-lg p-3 bg-white shadow-inner mt-2">
                            {userRoles.filter(role => role !== newUser.primaryRole && !dtlStaffRoles.includes(role)).map(role => (
                              <label key={role} className="flex items-center space-x-3 mb-2 cursor-pointer hover:bg-gray-50 p-1 rounded">
                                <input
                                  type="checkbox"
                                  checked={newUser.secondaryRoles.includes(role)}
                                  onChange={() => toggleSecondaryRole(role)}
                                  className="w-4 h-4 text-orange-500 focus:ring-orange-500 rounded border-gray-300"
                                />
                                <span className="text-sm text-gray-700">{roleTranslations[role]}</span>
                              </label>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}

                    {isDTLStaffMode && (
                      <div className="space-y-6 bg-gray-800 p-6 rounded-lg border border-gray-700">
                        <div>
                          <label className="block text-sm font-bold text-white mb-2">DTL Systemrettigheder</label>
                          <p className="text-xs text-gray-400 mb-4">Vælg præcis hvilke administrative paneler denne medarbejder har adgang til i Super Admin.</p>
                          
                          <div className="space-y-3">
                            <label className="flex items-center space-x-3 cursor-pointer p-2 rounded hover:bg-gray-700 transition-colors">
                              <input
                                type="checkbox"
                                checked={dtlPermissions.canManageClubs}
                                onChange={() => toggleDtlPermission('canManageClubs')}
                                className="w-5 h-5 text-orange-500 focus:ring-orange-500 rounded border-gray-600 bg-gray-700"
                              />
                              <span className="text-sm font-medium text-gray-200">Må oprette & redigere Klubber</span>
                            </label>

                            <label className="flex items-center space-x-3 cursor-pointer p-2 rounded hover:bg-gray-700 transition-colors">
                              <input
                                type="checkbox"
                                checked={dtlPermissions.canManageUsers}
                                onChange={() => toggleDtlPermission('canManageUsers')}
                                className="w-5 h-5 text-orange-500 focus:ring-orange-500 rounded border-gray-600 bg-gray-700"
                              />
                              <span className="text-sm font-medium text-gray-200">Må håndtere Brugere & Hold (Support)</span>
                            </label>

                            <label className="flex items-center space-x-3 cursor-pointer p-2 rounded hover:bg-gray-700 transition-colors">
                              <input
                                type="checkbox"
                                checked={dtlPermissions.canViewFinances}
                                onChange={() => toggleDtlPermission('canViewFinances')}
                                className="w-5 h-5 text-orange-500 focus:ring-orange-500 rounded border-gray-600 bg-gray-700"
                              />
                              <span className="text-sm font-medium text-gray-200">Må se DTL Økonomi & Fakturering (Sales)</span>
                            </label>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex justify-end border-t border-gray-100 pt-6">
                    {/* RETTET HER: Kalder () => handleCreateUser() */}
                    <button onClick={() => handleCreateUser()} disabled={isLoading} className={`font-bold py-3 px-8 rounded-lg transition-colors shadow-sm text-white ${isLoading ? 'bg-orange-300 cursor-not-allowed' : (isDTLStaffMode ? 'bg-gray-800 hover:bg-black' : 'bg-orange-500 hover:bg-orange-600')}`}>
                      {isLoading ? 'Opretter...' : (isDTLStaffMode ? 'Opret DTL-Ansat' : 'Opret Klub-bruger')}
                    </button>
                  </div>
                </div>

                <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
                  <div className="p-6 border-b border-gray-200">
                    <h2 className="text-lg font-bold text-gray-800">Oprettede Brugere ({systemUsers.length})</h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-gray-200">
                      <thead className="bg-gray-50">
                        <tr>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Bruger</th>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Tilhørsforhold</th>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Rolle(r)</th>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Adgang</th>
                          <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Status</th>
                          <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">Handling</th>
                        </tr>
                      </thead>
                      <tbody className="bg-white divide-y divide-gray-200">
                        {systemUsers.map((u: any) => (
                          <tr key={u.id} className="hover:bg-gray-50 transition-colors">
                            <td className="px-6 py-4">
                              <div className="text-sm font-bold text-gray-900">{u.name}</div>
                              <div className="text-xs text-gray-500">{u.email}</div>
                            </td>
                            <td className="px-6 py-4 text-sm font-medium text-gray-900">
                              {u.isDTLStaff ? (
                                <span className="px-2 inline-flex text-xs leading-5 font-semibold rounded bg-gray-800 text-white">DTL Intern</span>
                              ) : (
                                getClubName(u.clubId)
                              )}
                            </td>
                            <td className="px-6 py-4">
                              <div className="flex flex-wrap gap-1">
                                <span className={`px-2 py-1 inline-flex text-xs leading-4 font-semibold rounded-full ${u.isDTLStaff ? 'bg-purple-100 text-purple-800' : 'bg-blue-100 text-blue-800'}`}>
                                  {roleTranslations[u.role as UserRole] || u.role}
                                </span>
                                {u.secondaryRoles && u.secondaryRoles.map((secRole: UserRole) => (
                                   <span key={secRole} className="px-2 py-1 inline-flex text-xs leading-4 font-medium rounded-full bg-gray-100 text-gray-600 border border-gray-200">
                                     {roleTranslations[secRole] || secRole}
                                   </span>
                                ))}
                              </div>
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap">
                              <span className="px-2 inline-flex text-xs leading-5 font-semibold rounded bg-green-50 text-green-700 border border-green-200">
                                {u.subscriptionLevel}
                              </span>
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap">
                              <span className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${u.isActive !== false ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                                {u.isActive !== false ? 'Aktiv' : 'Inaktiv'}
                              </span>
                            </td>
                            <td className="px-6 py-4 text-right">
                              {u.isActive !== false ? (
                                <button onClick={() => setDeleteConfirm({ type: 'user', id: u.id, name: u.name })} className="text-red-600 font-semibold">Slet</button>
                              ) : (
                                <button onClick={() => handleRestore('user', u.id)} className="text-green-600 font-semibold">Gendan</button>
                              )}
                            </td>
                          </tr>
                        ))}
                        {systemUsers.length === 0 && (
                          <tr>
                            <td colSpan={6} className="px-6 py-8 text-center text-gray-500">Ingen brugere fundet.</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* PENDING TABS */}
            {activeTab === 'ai' && (
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 flex flex-col items-center justify-center h-64 text-center">
                <span className="text-4xl mb-4">🧠</span>
                <h2 className="text-xl font-semibold mb-2 text-gray-800">AI Command Center</h2>
                <p className="text-gray-500">Dette modul bygges senere. Herfra styres DTL's AI-motorer, Risk Tolerances og "What-if" scenarier globalt.</p>
              </div>
            )}

            {activeTab === 'api' && (
              <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 flex flex-col items-center justify-center h-64 text-center">
                <span className="text-4xl mb-4">🔌</span>
                <h2 className="text-xl font-semibold mb-2 text-gray-800">Ecosystem Gateway</h2>
                <p className="text-gray-500">Dette modul bygges senere. Herfra styres Catapult, Veo og Wyscout XML integrationer per klub.</p>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}