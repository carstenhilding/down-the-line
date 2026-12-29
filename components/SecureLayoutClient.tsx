// components/SecureLayoutClient.tsx
'use client';

import React, { useState, useEffect, useRef, ReactNode } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  LayoutDashboard,
  Users,
  Menu,
  LogOut,
  Settings,
  User as UserIcon,
  Globe,
  ChevronDown,
  ChevronRight,
  BookOpen,
  Building2,
  Activity,
  Shield,
  Wrench,
  Layers,
  PenTool,
  ClipboardList,
  LayoutGrid,
  RotateCcw,
} from 'lucide-react';
import { UserRole, DTLUser, SubscriptionLevel } from '@/lib/server/data';
import { useLanguage } from './LanguageContext';
import { useUser } from './UserContext';
import UserProfileModal from './UserProfileModal';
import SupportModeBanner from './SupportModeBanner';
import { signOutUser } from '@/firebase/auth';

// --- ÉN GLOBAL SPACING-REGEL FOR PROFIL-DROPDOWN ---
const DROPDOWN_SPACING = {
  section: 'p-3',
  compact: 'p-2',
  stack: 'space-y-2.5',
  grid: 'gap-1.5',
} as const;

interface SecureTranslations {
  header: any;
  sidebar: any;
  dashboard: any;
  trainer_page?: any;
  trainer?: any;
}

interface SecureLayoutClientProps {
  children: ReactNode;
  user: DTLUser;
  dict: SecureTranslations;
  lang: 'da' | 'en';
  initialPathname: string;
}

const modules = [
  { nameKey: 'super_admin', path: '/super-admin', icon: Wrench },
  { nameKey: 'dashboard', path: '/dashboard', icon: LayoutDashboard },
  {
    nameKey: 'the_turf',
    icon: Layers,
    path: '/trainer',
    subModules: [
      { nameKey: 'session_planner', path: '/trainer/planner', icon: ClipboardList },
      { nameKey: 'dtl_studio', path: '/trainer/studio', icon: PenTool },
      { nameKey: 'exercise_catalog', path: '/trainer/library', icon: BookOpen },
    ],
  },
  { nameKey: 'club', path: '/club', icon: Building2 },
  { nameKey: 'players', path: '/profiles', icon: Users },
  { nameKey: 'video', path: '/analysis', icon: Users },
  { nameKey: 'scouting', path: '/scouting', icon: Shield },
  { nameKey: 'chat', path: '/comms', icon: Activity },
];

export default function SecureLayoutClient({
  children,
  dict,
  lang,
  initialPathname,
}: SecureLayoutClientProps) {
  const router = useRouter();
  const pathname = usePathname() ?? initialPathname;
  const searchParams = useSearchParams();
  const langContext = useLanguage();

  const {
    user,
    baseUser,
    isAuthLoading,
    isSupportMode,
    setUser,
    exitSupportSession,
  } = useUser();

  const language = langContext?.language ?? lang;
  const setLanguage = langContext?.setLanguage ?? (() => console.warn('setLanguage not available'));

  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [isDevToolsOpen, setIsDevToolsOpen] = useState(false);
  const [devToolsTab, setDevToolsTab] = useState<'subscription' | 'roles'>('subscription');
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);

  const isDtlEmployee =
    baseUser.isDTLStaff ||
    baseUser.isOwner ||
    baseUser.role === UserRole.DTLOwner ||
    baseUser.role === UserRole.Developer ||
    baseUser.role === UserRole.Tester;

  const isSimulated =
    !isSupportMode &&
    (user.role !== baseUser.role || user.subscriptionLevel !== baseUser.subscriptionLevel);

  // --- ADGANGSKONTROL LOGIK (respekterer rolle-simulering & support-visning) ---
  const checkAccess = (role: UserRole, moduleKey: string) => {
    const isSimulatedDtlRole = [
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
    ].includes(role);

    if (isSimulatedDtlRole) {
      return true;
    }

    switch (moduleKey) {
      case 'super_admin':
        return false;
      case 'dashboard':
        return true;
      case 'the_turf':
        return [
          UserRole.HeadOfCoach,
          UserRole.Coach,
          UserRole.AssistantCoach,
          UserRole.KeeperCoach,
          UserRole.TransitionsCoach,
          UserRole.FitnessCoach,
          UserRole.IndividualCoach,
          UserRole.DefenseCoach,
          UserRole.AttackCoach,
          UserRole.DeadBallCoach,
          UserRole.AcademyDirector,
          UserRole.YouthDevelopmentCoach,
        ].includes(role);
      case 'club':
        return [
          UserRole.ClubOwner,
          UserRole.ClubAdmin,
          UserRole.Management,
          UserRole.AcademyDirector,
          UserRole.TeamLead,
        ].includes(role);
      case 'players':
        return [
          UserRole.HeadOfCoach,
          UserRole.Coach,
          UserRole.AssistantCoach,
          UserRole.Scout,
          UserRole.AcademyDirector,
          UserRole.ClubAdmin,
          UserRole.YouthDevelopmentCoach,
        ].includes(role);
      case 'video':
        return [
          UserRole.HeadOfCoach,
          UserRole.Coach,
          UserRole.AssistantCoach,
          UserRole.Analyst,
          UserRole.Scout,
          UserRole.Player,
          UserRole.TransitionsCoach,
          UserRole.KeeperCoach,
        ].includes(role);
      case 'scouting':
        return [
          UserRole.Scout,
          UserRole.HeadOfCoach,
          UserRole.AcademyDirector,
          UserRole.ClubOwner,
          UserRole.ClubAdmin,
        ].includes(role);
      case 'chat':
        return true;
      default:
        return false;
    }
  };

  const accessibleModules = modules.filter((m) => checkAccess(user.role, m.nameKey));

  const handleLevelChange = (level: SubscriptionLevel) => {
    setUser({ ...user, subscriptionLevel: level });
  };

  const handleRoleChange = (role: UserRole) => {
    setUser({ ...user, role: role });
  };

  const handleResetSimulation = () => {
    setUser({
      ...user,
      role: baseUser.role,
      subscriptionLevel: baseUser.subscriptionLevel,
    });
  };

  useEffect(() => {
    const checkScreenWidth = () => {
      if (window.innerWidth < 1024) {
        setIsSidebarOpen(false);
      } else {
        setIsSidebarOpen(true);
      }
    };
    checkScreenWidth();
    window.addEventListener('resize', checkScreenWidth);
    return () => window.removeEventListener('resize', checkScreenWidth);
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(event.target as Node))
        setIsProfileOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const changeLanguage = (newLang: 'da' | 'en') => {
    if (language && newLang !== language) {
      const currentLangSegment = `/${language}`;
      const newPath = pathname.startsWith(currentLangSegment)
        ? pathname.replace(currentLangSegment, `/${newLang}`)
        : `/${newLang}${pathname}`;
      router.push(newPath);
      setIsProfileOpen(false);
      setLanguage(newLang);
    } else {
      const newPath = pathname.includes('/da/')
        ? pathname.replace('/da/', `/${newLang}`)
        : pathname.includes('/en/')
        ? pathname.replace('/en/', `/${newLang}`)
        : `/${newLang}${pathname}`;
      router.push(newPath);
      setIsProfileOpen(false);
      setLanguage(newLang);
    }
  };

  const handleLogout = () => {
    exitSupportSession();
    setIsProfileOpen(false);
    setIsLoggingOut(true);
  };

  // Lukker undersider rent ned først, og logger derefter ud af Firebase Auth
  useEffect(() => {
    if (!isLoggingOut) return;

    let isCancelled = false;
    const performLogout = async () => {
      try {
        await signOutUser();
      } catch (error) {
        console.error('Error signing out:', error);
      } finally {
        if (!isCancelled) {
          window.location.replace(`/${language}/login`);
        }
      }
    };

    performLogout();
    return () => {
      isCancelled = true;
    };
  }, [isLoggingOut, language]);

  const currentLangSegment = language ? `/${language}` : pathname.startsWith('/da/') ? '/da' : '/en';
  const currentRoute = pathname.replace(currentLangSegment, '').replace('//', '/');
  const cleanCurrentRoute = currentRoute.startsWith('//') ? currentRoute.substring(1) : currentRoute;

  useEffect(() => {
    const activeModule = modules.find(
      (m) =>
        m.subModules?.some((sub) => cleanCurrentRoute.startsWith(sub.path)) ||
        (m.path && cleanCurrentRoute.startsWith(m.path) && m.subModules)
    );
    setOpenMenu(activeModule ? activeModule.nameKey : null);
    if (window.innerWidth < 1024) {
      setIsSidebarOpen(false);
    }
  }, [cleanCurrentRoute]);

  // Vent kort til den rigtige indloggede bruger er indlæst fra Firebase Auth, eller mens vi logger ud
  if (isAuthLoading || isLoggingOut) {
    const isSuperAdminRoute = cleanCurrentRoute.startsWith('/super-admin');

    const loadingText = isLoggingOut
      ? lang === 'en'
        ? 'Signing out...'
        : 'Logger ud...'
      : isSuperAdminRoute
      ? lang === 'en'
        ? 'Loading Down The Line - Staff Admin...'
        : 'Indlæser Down The Line - medarbejder admin...'
      : lang === 'en'
      ? 'Loading workspace...'
      : 'Indlæser arbejdsrum...';

    return (
      <div className="flex h-screen w-full items-center justify-center bg-[#F8FAFC] p-4">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="h-8 w-8 rounded-full border-2 border-neutral-200 border-t-orange-500 animate-spin" />
          <p className="text-[10px] font-black uppercase tracking-wider text-neutral-500">
            {loadingText}
          </p>
        </div>
      </div>
    );
  }

  const subGroups = [
    { title: lang === 'en' ? 'Coach (Private)' : 'Træner (Privat)', levels: ['Starter', 'Advance', 'Expert'] },
    { title: lang === 'en' ? 'Club (Grassroots)' : 'Klub (Bredde)', levels: ['Essential', 'Growth', 'Complete'] },
    { title: lang === 'en' ? 'Academy / Pro' : 'Akademi / Pro', levels: ['Performance', 'Elite', 'Enterprise'] },
  ];

  const roleGroups = [
    {
      title: lang === 'en' ? 'Leadership & Admin' : 'Ledelse & Admin',
      roles: [UserRole.ClubOwner, UserRole.ClubAdmin, UserRole.Management, UserRole.AcademyDirector],
    },
    {
      title: lang === 'en' ? 'Coaching Staff' : 'Trænerstab',
      roles: [UserRole.HeadOfCoach, UserRole.YouthDevelopmentCoach, UserRole.Coach, UserRole.AssistantCoach],
    },
    {
      title: lang === 'en' ? 'Specialists' : 'Specialister',
      roles: [
        UserRole.KeeperCoach,
        UserRole.TransitionsCoach,
        UserRole.IndividualCoach,
        UserRole.DefenseCoach,
        UserRole.AttackCoach,
        UserRole.DeadBallCoach,
      ],
    },
    {
      title: lang === 'en' ? 'Performance & Medical' : 'Performance & Sundhed',
      roles: [UserRole.FitnessCoach, UserRole.Physio],
    },
    {
      title: lang === 'en' ? 'Analysis & Scouting' : 'Analyse & Scouting',
      roles: [UserRole.Analyst, UserRole.Scout],
    },
    {
      title: lang === 'en' ? 'Players & Teams' : 'Spillere & Hold',
      roles: [UserRole.Player, UserRole.Parent, UserRole.TeamLead, UserRole.ExternalPlayer],
    },
    {
      title: lang === 'en' ? 'Technical / DTL' : 'Teknisk / DTL',
      roles: [UserRole.DTLOwner, UserRole.Developer, UserRole.Tester],
    },
  ];

  const Sidebar = () => (
    <aside className={`${isSidebarOpen ? 'w-64 lg:w-52 2xl:w-64' : 'w-20'} bg-white border-r flex flex-col shrink-0 transition-all duration-300 lg:block ${isSidebarOpen ? 'max-lg:fixed max-lg:inset-y-0 max-lg:left-0 max-lg:z-30 max-lg:pt-12' : 'max-lg:hidden'}`}>
      <nav className="flex-1 mt-2 space-y-1 p-2 overflow-y-auto custom-scrollbar">
        {accessibleModules.map((module) => {
          const sidebarDict = dict.sidebar || {};
          const isParentActive = module.path ? cleanCurrentRoute.startsWith(module.path) : module.subModules?.some((sub) => cleanCurrentRoute.startsWith(sub.path));
          if (!module.subModules) {
            const isActive = module.path && cleanCurrentRoute.startsWith(module.path);
            return (
              <Link key={module.nameKey} href={`/${lang}${module.path}`} className={`relative flex items-center p-2 rounded-lg transition-colors group cursor-pointer ${!isSidebarOpen && 'justify-center'} ${isActive ? 'bg-black text-white font-bold text-sm' : 'text-black hover:text-orange-500 text-xs'}`}>
                <module.icon className={`h-5 w-5 shrink-0 ${isActive ? 'text-orange-500' : 'text-gray-600 group-hover:text-orange-500'}`} />
                <span className={`ml-3 whitespace-nowrap transition-opacity text-xs 2xl:text-sm ${isSidebarOpen ? 'opacity-100' : 'opacity-0'} ${!isSidebarOpen && 'hidden'}`}>
                  {sidebarDict[module.nameKey] ?? (module.nameKey === 'super_admin' ? 'Super Admin' : module.nameKey)}
                </span>
              </Link>
            );
          }
          const isOpen = openMenu === module.nameKey;
          return (
            <div key={module.nameKey}>
              <button
                type="button"
                onClick={() => {
                  if (!isSidebarOpen) {
                    setIsSidebarOpen(true);
                    setOpenMenu(module.nameKey);
                  } else {
                    setOpenMenu(isOpen ? null : module.nameKey);
                  }
                }}
                className={`relative flex items-center w-full p-2 rounded-lg transition-colors group cursor-pointer ${!isSidebarOpen && 'justify-center'} ${isParentActive || isOpen ? 'bg-black text-white font-bold text-sm' : 'text-black hover:text-orange-500 text-xs'}`}
              >
                <module.icon className={`h-5 w-5 shrink-0 ${isParentActive || isOpen ? 'text-orange-500' : 'text-gray-600 group-hover:text-orange-500'}`} />
                <span className={`ml-3 whitespace-nowrap transition-opacity text-xs 2xl:text-sm ${isSidebarOpen ? 'opacity-100' : 'opacity-0'} ${!isSidebarOpen && 'hidden'}`}>{sidebarDict[module.nameKey] ?? module.nameKey}</span>
                {isSidebarOpen && <ChevronDown className={`ml-auto h-4 w-4 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} />}
              </button>
              {isSidebarOpen && isOpen && (
                <div className="mt-1 ml-4 pl-2 border-l-2 border-gray-200">
                  {module.subModules!.map((subModule) => {
                    const isSubActive = cleanCurrentRoute.startsWith(subModule.path);
                    return (
                      <Link key={subModule.nameKey} href={`/${lang}${subModule.path}`} className={`flex items-center w-full py-1.5 px-2 rounded-lg my-0.5 transition-colors cursor-pointer ${isSubActive ? 'bg-black text-white font-bold' : 'text-black hover:text-orange-500'} text-[11px] 2xl:text-xs`}>
                        {sidebarDict[subModule.nameKey] ?? subModule.nameKey}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>
    </aside>
  );

  const Header = () => {
    const headerDict = dict.header || {};
    const langSelectorDict = headerDict.languageSelector || {};
    const isDashboardRoute = cleanCurrentRoute === '/dashboard';
    const canUseCanvas = ['Elite', 'Enterprise'].includes(user.subscriptionLevel) || [UserRole.DTLOwner, UserRole.Tester, UserRole.Developer].includes(user.role);
    const currentView = searchParams.get('view') === 'canvas' ? 'canvas' : 'grid';

    const handleViewChange = (view: 'grid' | 'canvas') => {
      const currentParams = new URLSearchParams(searchParams.toString());
      if (view === 'grid') {
        currentParams.delete('view');
      } else {
        currentParams.set('view', 'canvas');
      }
      const newSearch = currentParams.toString();
      router.push(pathname + (newSearch ? `?${newSearch}` : ''));
    };

    const userInitials = (user.name || 'DT').trim().substring(0, 2).toUpperCase();

    return (
      <div className="w-full bg-white flex-shrink-0 z-[60] relative border-b border-neutral-200">
        <div className="h-12 flex items-center justify-between px-2 sm:px-4">
          <div className="flex items-center">
            <button onClick={() => setIsSidebarOpen(!isSidebarOpen)} className="p-1 rounded-full hover:bg-neutral-100 cursor-pointer mr-2 sm:mr-3">
              <Menu className="h-5 w-5 text-neutral-700" />
            </button>
            <img src="/images/logo.png" alt="DTL Logo" className="h-7 sm:h-8 w-auto" />
          </div>

          {isDashboardRoute && (
            <div className="flex items-end gap-0.5 mr-auto ml-20">
              <button onClick={() => handleViewChange('grid')} className={`flex items-center gap-1 px-3 py-0.5 rounded-full text-xs font-semibold transition-colors border border-transparent ${currentView === 'grid' ? 'text-orange-600' : 'text-gray-600 hover:bg-gray-100'}`}>
                <LayoutGrid className="w-4 h-4" /> Grid
              </button>
              <button onClick={() => canUseCanvas && handleViewChange('canvas')} disabled={!canUseCanvas} title={!canUseCanvas ? (lang === 'da' ? 'Canvas kræver Elite eller Enterprise adgang' : 'Canvas requires Elite or Enterprise access') : ''} className={`flex items-center gap-1 px-1 py-0.5 rounded-full text-xs font-semibold transition-colors border border-transparent ${currentView === 'canvas' && canUseCanvas ? 'text-orange-600' : 'text-gray-600 hover:bg-gray-100 disabled:opacity-50 disabled:cursor-not-allowed'}`}>
                <Layers className="w-4 h-4" /> Canvas
              </button>
            </div>
          )}

          {/* PROFIL-KNAP & ENSARTET DROPDOWN-MENU */}
          <div className="relative" ref={profileRef}>
            <button
              type="button"
              onClick={() => setIsProfileOpen(!isProfileOpen)}
              className={`p-0.5 rounded-full transition-all cursor-pointer ring-2 ${
                isProfileOpen ? 'ring-orange-500' : 'ring-transparent hover:ring-neutral-200'
              }`}
            >
              {user.photoUrl ? (
                <img
                  src={user.photoUrl}
                  alt={user.name}
                  className="h-7 w-7 sm:h-8 sm:w-8 rounded-full object-cover border border-neutral-900"
                />
              ) : (
                <UserIcon className="h-7 w-7 sm:h-8 sm:w-8 bg-black text-orange-500 rounded-full p-1 sm:p-1.5" />
              )}
            </button>

            {isProfileOpen && (
              <div className="absolute right-0 mt-2 w-[92vw] sm:w-[360px] bg-white rounded-xl shadow-2xl border border-neutral-200 z-[70] overflow-hidden font-sans">
                {/* 1. MØRK PROFIL-HEADER */}
                <div className={`bg-neutral-950 text-white border-b border-neutral-800 ${DROPDOWN_SPACING.section}`}>
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-neutral-900 border border-neutral-700 overflow-hidden flex items-center justify-center shrink-0">
                      {user.photoUrl ? (
                        <img
                          src={user.photoUrl}
                          alt={user.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span className="text-xs font-black text-orange-500">{userInitials}</span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-black uppercase tracking-wider text-white truncate">
                        {user.name}
                      </p>
                      <p className="text-[10px] text-neutral-400 truncate">
                        {isSupportMode
                          ? user.clubName
                          : isDtlEmployee
                          ? 'Down The Line'
                          : user.clubName || (lang === 'da' ? 'Ukendt Klub' : 'Unknown Club')}
                      </p>
                      <div className="flex flex-wrap items-center gap-1 mt-1.5">
                        <span className="text-[8px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-orange-500 text-white">
                          {user.role.replace(/_/g, ' ')}
                        </span>
                        <span className="text-[8px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-neutral-900 text-neutral-300 border border-neutral-700">
                          {user.subscriptionLevel}
                        </span>
                        {isSupportMode && (
                          <span className="text-[8px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-white text-neutral-900">
                            {lang === 'da' ? 'Support-visning' : 'Support View'}
                          </span>
                        )}
                        {isSimulated && (
                          <span className="text-[8px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-white text-neutral-900">
                            {lang === 'da' ? 'Simuleret' : 'Simulated'}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* 2. INDHOLD */}
                <div className="max-h-[68vh] overflow-y-auto custom-scrollbar divide-y divide-neutral-100">
                  {/* Indstillinger / Min Profil */}
                  <div className={DROPDOWN_SPACING.compact}>
                    <button
                      type="button"
                      onClick={() => {
                        setIsProfileOpen(false);
                        setIsProfileModalOpen(true);
                      }}
                      className="flex items-center justify-between w-full px-2.5 py-2 rounded-lg hover:bg-neutral-50 transition-colors cursor-pointer group"
                    >
                      <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-md bg-neutral-100 group-hover:bg-black flex items-center justify-center transition-colors">
                          <Settings className="w-3.5 h-3.5 text-neutral-700 group-hover:text-orange-500 transition-colors" />
                        </div>
                        <div className="text-left">
                          <div className="text-[10px] font-black uppercase tracking-wider text-neutral-900 group-hover:text-orange-600 transition-colors">
                            {headerDict.settings ?? (lang === 'da' ? 'Indstillinger' : 'Account Settings')}
                          </div>
                          <div className="text-[10px] text-neutral-500">
                            {lang === 'da' ? 'Profilbillede & adressekort' : 'Profile photo & contact card'}
                          </div>
                        </div>
                      </div>
                      <ChevronRight className="w-3.5 h-3.5 text-neutral-400 group-hover:text-orange-500 transition-colors" />
                    </button>
                  </div>

                  {/* Sprogskifter */}
                  <div className={`flex items-center justify-between gap-2 ${DROPDOWN_SPACING.section}`}>
                    <div className="flex items-center gap-1.5 text-[9px] font-bold uppercase tracking-wider text-neutral-500">
                      <Globe className="w-3.5 h-3.5 text-neutral-400" />
                      <span>{langSelectorDict.label ?? (lang === 'da' ? 'Sprog' : 'Language')}</span>
                    </div>
                    <div className="flex bg-neutral-100 rounded-md p-0.5 gap-0.5">
                      <button
                        type="button"
                        onClick={() => changeLanguage('da')}
                        className={`px-2.5 py-1 rounded text-[9px] font-bold uppercase tracking-wider transition-all cursor-pointer ${
                          lang === 'da'
                            ? 'bg-white text-orange-600 shadow-sm ring-1 ring-neutral-200'
                            : 'text-neutral-500 hover:text-neutral-900'
                        }`}
                      >
                        {langSelectorDict.danish ?? 'Dansk'}
                      </button>
                      <button
                        type="button"
                        onClick={() => changeLanguage('en')}
                        className={`px-2.5 py-1 rounded text-[9px] font-bold uppercase tracking-wider transition-all cursor-pointer ${
                          lang === 'en'
                            ? 'bg-white text-orange-600 shadow-sm ring-1 ring-neutral-200'
                            : 'text-neutral-500 hover:text-neutral-900'
                        }`}
                      >
                        {langSelectorDict.english ?? 'English'}
                      </button>
                    </div>
                  </div>

                  {/* DEVELOPER TOOLS (Kun for rigtige DTL-ansatte, skjules mens Support-visning er aktiv) */}
                  {isDtlEmployee && !isSupportMode && (
                    <div className="bg-white">
                      <button
                        type="button"
                        onClick={() => setIsDevToolsOpen((prev) => !prev)}
                        className={`w-full flex items-center justify-between hover:bg-neutral-50 transition-colors cursor-pointer ${DROPDOWN_SPACING.section}`}
                      >
                        <div className="flex items-center gap-2">
                          <Wrench className="w-3.5 h-3.5 text-orange-500" />
                          <span className="text-[10px] font-black uppercase tracking-wider text-neutral-900">
                            Developer Tools
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          {isSimulated && (
                            <span className="text-[8px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-orange-500 text-white">
                              {lang === 'da' ? 'Aktiv' : 'Active'}
                            </span>
                          )}
                          <ChevronDown
                            className={`w-3.5 h-3.5 text-neutral-400 transition-transform duration-200 ${
                              isDevToolsOpen ? 'rotate-180 text-orange-500' : ''
                            }`}
                          />
                        </div>
                      </button>

                      {isDevToolsOpen && (
                        <div className={`border-t border-neutral-100 bg-neutral-50/70 ${DROPDOWN_SPACING.section} ${DROPDOWN_SPACING.stack}`}>
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex bg-neutral-200/70 rounded-md p-0.5 gap-0.5 flex-1">
                              <button
                                type="button"
                                onClick={() => setDevToolsTab('subscription')}
                                className={`flex-1 py-1 rounded text-[9px] font-bold uppercase tracking-wider transition-all cursor-pointer ${
                                  devToolsTab === 'subscription'
                                    ? 'bg-white text-orange-600 shadow-sm ring-1 ring-neutral-200'
                                    : 'text-neutral-500 hover:text-neutral-900'
                                }`}
                              >
                                {lang === 'da' ? 'Abonnement' : 'Subscription'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setDevToolsTab('roles')}
                                className={`flex-1 py-1 rounded text-[9px] font-bold uppercase tracking-wider transition-all cursor-pointer ${
                                  devToolsTab === 'roles'
                                    ? 'bg-white text-orange-600 shadow-sm ring-1 ring-neutral-200'
                                    : 'text-neutral-500 hover:text-neutral-900'
                                }`}
                              >
                                {lang === 'da' ? 'Roller' : 'Roles'}
                              </button>
                            </div>

                            {isSimulated && (
                              <button
                                type="button"
                                onClick={handleResetSimulation}
                                title={lang === 'da' ? 'Nulstil simulering' : 'Reset simulation'}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-neutral-200 bg-white text-[9px] font-bold uppercase tracking-wider text-neutral-600 hover:border-orange-500 hover:text-orange-600 transition-colors cursor-pointer"
                              >
                                <RotateCcw className="w-2.5 h-2.5" />
                                {lang === 'da' ? 'Nulstil' : 'Reset'}
                              </button>
                            )}
                          </div>

                          {devToolsTab === 'subscription' && (
                            <div className={DROPDOWN_SPACING.stack}>
                              {subGroups.map((group, idx) => (
                                <div key={idx}>
                                  <p className="text-[9px] font-bold uppercase tracking-tight text-neutral-500 mb-1.5 border-l-2 border-orange-500 pl-1.5 leading-none">
                                    {group.title}
                                  </p>
                                  <div className={`grid grid-cols-3 ${DROPDOWN_SPACING.grid}`}>
                                    {group.levels.map((level) => {
                                      const isSelected = user.subscriptionLevel === level;
                                      return (
                                        <button
                                          key={level}
                                          type="button"
                                          onClick={() => handleLevelChange(level as SubscriptionLevel)}
                                          className={`py-1.5 px-1.5 rounded-md border text-[9px] font-bold uppercase tracking-wide transition-all cursor-pointer ${
                                            isSelected
                                              ? 'bg-black border-black text-orange-500 shadow-sm'
                                              : 'bg-white border-neutral-200 text-neutral-600 hover:border-orange-500 hover:text-orange-600'
                                          }`}
                                        >
                                          {level}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}

                          {devToolsTab === 'roles' && (
                            <div className={`max-h-60 overflow-y-auto custom-scrollbar pr-0.5 ${DROPDOWN_SPACING.stack}`}>
                              {roleGroups.map((group, idx) => (
                                <div key={idx}>
                                  <p className="text-[9px] font-bold uppercase tracking-tight text-neutral-500 mb-1.5 border-l-2 border-orange-500 pl-1.5 leading-none">
                                    {group.title}
                                  </p>
                                  <div className={`grid grid-cols-2 ${DROPDOWN_SPACING.grid}`}>
                                    {group.roles.map((role) => {
                                      const isSelected = user.role === role;
                                      const formattedRole = role.replace(/_/g, ' ');
                                      return (
                                        <button
                                          key={role}
                                          type="button"
                                          onClick={() => handleRoleChange(role)}
                                          title={formattedRole}
                                          className={`py-1.5 px-2 rounded-md border text-[9px] font-bold uppercase tracking-wide text-left truncate transition-all cursor-pointer ${
                                            isSelected
                                              ? 'bg-black border-black text-orange-500 shadow-sm'
                                              : 'bg-white border-neutral-200 text-neutral-600 hover:border-orange-500 hover:text-orange-600'
                                          }`}
                                        >
                                          {formattedRole}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* 3. FOOTER: LOG UD */}
                <div className={`border-t border-neutral-200 bg-neutral-50 ${DROPDOWN_SPACING.compact}`}>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="flex items-center justify-center gap-2 w-full py-2 px-3 rounded-lg bg-black hover:bg-neutral-900 text-white text-[10px] font-black uppercase tracking-wider transition-colors cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5 text-orange-500" />
                    <span>{dict.dashboard?.logoutButton ?? (lang === 'da' ? 'Log Ud' : 'Log Out')}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div id="secure-layout-client-root" className="flex flex-col h-screen bg-gray-50 text-black overflow-hidden">
      <Header />
      <div className="flex flex-1 overflow-hidden">
        <Sidebar />
        {isSidebarOpen && <div className="fixed inset-0 bg-black/30 z-20 lg:hidden" onClick={() => setIsSidebarOpen(false)}></div>}
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          <SupportModeBanner lang={language} />
          <main className="flex-1 overflow-y-auto p-0">{children}</main>
        </div>
      </div>

      {/* Brugerens eget adressekort */}
      <UserProfileModal
        isOpen={isProfileModalOpen}
        onClose={() => setIsProfileModalOpen(false)}
        targetUser={user}
        lang={language}
        mode="self"
        clubName={user.clubName}
        onSaved={(updatedFields) => {
          setUser({ ...user, ...updatedFields });
        }}
      />
    </div>
  );
}