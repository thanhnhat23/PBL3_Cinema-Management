'use client';

import {
    SidebarProvider,
    SidebarInset,
    SidebarTrigger,
    Sidebar,
    SidebarHeader,
    SidebarContent,
    SidebarFooter,
    SidebarGroup,
    SidebarGroupLabel,
    SidebarMenu,
    SidebarMenuItem,
    SidebarMenuButton
} from '@/components/layout/sidebar';
import Image from 'next/image';
import { cn } from "@/lib/utils";
import {
    Clapperboard,
    House,
    Ticket,
    Drama,
    MapPinHouse,
    User,
    ChartColumnDecreasing,
    Database,
    LogOut,
    Sun,
    Moon,
    ChevronDown,
    Utensils,
    Languages,
    Trash2
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useRef, useState, useEffect, useMemo, useCallback } from 'react';
import { AvatarElement } from '@/components/ui/avatar';
import { useAuthStore } from '@/stores/useAuthStore';
import { Dropdown, DropdownItem, DropdownMenu, DropdownTrigger, Breadcrumbs, BreadcrumbItem, Selection, Chip } from '@heroui/react';
import { ThemeToggler } from '@/components/ui/effects/themeToggler';
import { useLayoutStore, type LayoutKey } from '@/stores/useLayoutStore';
import { useSyncDateStore } from '@/stores/useSyncDataStore';
import { LayoutAdmin } from '@/components/layout/layoutAdmin';
import Link from 'next/link';
import { useTranslation } from "react-i18next";
import { useRouter } from "next/navigation";

const Management = ["movies", "tickets", "showtimes", "cinemas", "foods"] as const;

const ManagementLayoutMap: Record<(typeof Management)[number], LayoutKey> = {
    "movies": 'movies',
    "tickets": 'tickets',
    "showtimes": 'showtimes',
    "cinemas": 'cinemas',
    "foods": "foods",
};

const Icon: Record<(typeof Management)[number], ReactNode> = {
    "movies": <Clapperboard size={18} />,
    "tickets": <Ticket size={18} />,
    "showtimes": <Drama size={18} />,
    "cinemas": <MapPinHouse size={18} />,
    "foods": <Utensils size={18} />,
};

const THEME_CONFIG = [
    { key: "blue", label: "Xanh dương", color: "bg-blue-500" },
    { key: "green", label: "Xanh lá", color: "bg-green-500" },
    { key: "yellow", label: "Vàng", color: "bg-yellow-500" },
    { key: "red", label: "Đỏ", color: "bg-red-500" },
    { key: "pink", label: "Hồng", color: "bg-pink-500" },
    { key: "purple", label: "Tím đậm", color: "bg-[#8b5cf6]" },
    { key: "cyan", label: "Xanh lơ đậm", color: "bg-[#0891b2]" },
    { key: "orange", label: "Cam đào", color: "bg-[#ffcc99]" },
    { key: "light_pink", label: "Hồng nhạt", color: "bg-[#ffb6c1]" },
    { key: "teal", label: "Xanh biển sáng", color: "bg-[#20b2aa]", showDivider: true },
    { key: "default", label: "Mặc định", color: "bg-gray-500" },
];

const CHART_THEME_STORAGE_KEY = "dashboard-chart-theme";
const CHART_THEMES = new Set(["blue", "green", "yellow", "red", "pink", "purple", "cyan", "orange", "light_pink", "teal", "default"]);

export default function Dashboard() {
    const { t, i18n } = useTranslation();
    const router = useRouter();
    const { authUser, logout } = useAuthStore();
    const [isDark, setIsDark] = useState(false);
    const themeTogglerRef = useRef<HTMLButtonElement>(null);

    const changeLanguage = (lng: string) => {
        i18n.changeLanguage(lng);
        if (typeof window !== 'undefined') {
            document.cookie = `i18next=${lng}; path=/; max-age=31536000; SameSite=Lax`;
            router.refresh();
        }
    };

    const currentLang = (i18n.language || 'vi').startsWith('ja') ? 'ja' : (i18n.language || 'vi').startsWith('en') ? 'en' : 'vi';

    const { openLayout, setOpenLayout } = useLayoutStore();
    const {
        isSyncingUpcomingMovie,
        isSyncingNowPlayingMovie,
        isSyncingPopularMovie,
        isSyncingReviewMovie,
        isSyncingStatusMovie,
    } = useSyncDateStore();
    const activeSyncCount = [
        isSyncingUpcomingMovie,
        isSyncingNowPlayingMovie,
        isSyncingPopularMovie,
        isSyncingReviewMovie,
        isSyncingStatusMovie,
    ].filter(Boolean).length;
    const menuButtonRefs = useRef<Partial<Record<LayoutKey, HTMLButtonElement | null>>>({});

    const [selectedKeys, setSelectedKeys] = useState<Selection>(new Set(["default"]) as Selection);
    const DROPDOWN_ITEM_CLASS = "data-[hover=true]:bg-amber-500/10 data-[hover=true]:text-amber-500 font-bold transition-all duration-200";

    const selectedValue = useMemo(
        () => Array.from(selectedKeys).join(", "),
        [selectedKeys],
    );

    // Load chart theme from localStorage only on client side after hydration
    useEffect(() => {
        try {
            const storedTheme = localStorage.getItem(CHART_THEME_STORAGE_KEY);
            if (storedTheme && CHART_THEMES.has(storedTheme)) {
                setTimeout(() => setSelectedKeys(new Set([storedTheme]) as Selection), 0);
            }
        } catch (e) {
            console.error("Error loading chart theme from localStorage:", e);
        }
    }, []);

    useEffect(() => {
        const updateTheme = () => {
            setIsDark(document.documentElement.classList.contains("dark"));
        };
        updateTheme();
        const observer = new MutationObserver(updateTheme);
        observer.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ["class"],
        });
        return () => observer.disconnect();
    }, []);

    const isFirstMount = useRef(true);
    useEffect(() => {
        if (isFirstMount.current) {
            isFirstMount.current = false;
            return;
        }
        const themeToStore = selectedValue || "default";
        window.localStorage.setItem(CHART_THEME_STORAGE_KEY, themeToStore);
    }, [selectedValue]);

    const handleThemeToggle = useCallback(() => {
        themeTogglerRef.current?.click();
    }, []);

    const handleSetLayout = useCallback((layout: LayoutKey) => {
        setOpenLayout(layout);
        menuButtonRefs.current[layout]?.blur();
    }, [setOpenLayout]);

    const getChartColorClass = useCallback((value: string) => {
        return THEME_CONFIG.find(t => t.key === value)?.color || "bg-gray-500";
    }, []);

    return (
        <SidebarProvider>
            <Sidebar
                collapsible="icon"
                className="border-r border-border bg-sidebar transition-colors"
            >
                <SidebarHeader className="border-b border-border px-2 py-3">
                    <SidebarMenu>
                        <SidebarMenuItem>
                            <SidebarMenuButton size="lg" className="group hover:bg-secondary transition-colors rounded-sm">
                                <Link href={"/"} className="w-full flex items-center">
                                    <div className="flex aspect-square size-9 items-center justify-center rounded-sm bg-secondary border border-border">
                                        <Image src="/logo.png" alt="Logo" width={28} height={28} />
                                    </div>

                                    <div className="grid flex-1 text-left text-sm leading-tight ml-2.5">
                                        <span className="font-black tracking-tight text-base text-foreground uppercase">
                                            MilkyWayyy
                                        </span>
                                        <span className="font-bold text-[10px] tracking-[0.2em] text-primary uppercase">
                                            {t('dashboard.admin_panel')}
                                        </span>
                                    </div>
                                </Link>
                            </SidebarMenuButton>
                        </SidebarMenuItem>
                    </SidebarMenu>
                </SidebarHeader>

                <SidebarContent className="px-2 py-3">
                    <SidebarGroup>
                        <SidebarGroupLabel className="px-2 mb-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground">
                            {t('dashboard.overview')}
                        </SidebarGroupLabel>
                        <SidebarMenu className="gap-1">
                            <SidebarMenuItem>
                                <SidebarMenuButton
                                    ref={(el) => { menuButtonRefs.current['stats'] = el; }}
                                    className={cn(
                                        "h-10 px-3 rounded-sm transition-colors font-semibold text-sm border",
                                        openLayout === 'stats'
                                            ? "bg-primary text-primary-foreground border-primary hover:bg-primary/90 hover:text-primary-foreground"
                                            : "border-transparent text-muted-foreground hover:bg-secondary hover:text-foreground"
                                    )}
                                    onClick={() => handleSetLayout('stats')}
                                >
                                    <ChartColumnDecreasing size={17} />
                                    <span>{t('dashboard.stats_overview')}</span>
                                </SidebarMenuButton>
                            </SidebarMenuItem>
                        </SidebarMenu>
                    </SidebarGroup>

                    <SidebarGroup>
                        <SidebarGroupLabel className="px-2 mb-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground">
                            {t('dashboard.system_management')}
                        </SidebarGroupLabel>
                        <SidebarMenu className="gap-1">
                            {Management.map((item, index) => {
                                const isActive = openLayout === ManagementLayoutMap[item];
                                return (
                                    <SidebarMenuItem key={index}>
                                        <SidebarMenuButton
                                            ref={(el) => { menuButtonRefs.current[ManagementLayoutMap[item]] = el; }}
                                            className={cn(
                                                "h-10 px-3 rounded-sm transition-colors font-semibold text-sm border",
                                                isActive
                                                    ? "bg-primary text-primary-foreground border-primary hover:bg-primary/90 hover:text-primary-foreground"
                                                    : "border-transparent text-muted-foreground hover:bg-secondary hover:text-foreground"
                                            )}
                                            onClick={() => handleSetLayout(ManagementLayoutMap[item])}
                                        >
                                            {Icon[item]}
                                            <span>{t(`dashboard.management.${item}`)}</span>
                                        </SidebarMenuButton>
                                    </SidebarMenuItem>
                                );
                            })}
                        </SidebarMenu>
                    </SidebarGroup>

                    <SidebarGroup>
                        <SidebarGroupLabel className="px-2 mb-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground">
                            {t('dashboard.config_data')}
                        </SidebarGroupLabel>
                        <SidebarMenu className="gap-1">
                            {[
                                { key: 'users', icon: <User size={17} />, label: t('dashboard.management.users') },
                                { key: 'sync', icon: <Database size={17} />, label: t('dashboard.management.sync') },
                                { key: 'revenue', icon: <ChartColumnDecreasing size={17} />, label: t('dashboard.management.revenue') }
                            ].map((item) => {
                                const isActive = openLayout === item.key;
                                const showSyncBadge = item.key === 'sync' && activeSyncCount > 0;
                                return (
                                    <SidebarMenuItem key={item.key}>
                                        <SidebarMenuButton
                                            ref={(el) => { menuButtonRefs.current[item.key as LayoutKey] = el; }}
                                            className={cn(
                                                "h-10 px-3 rounded-sm transition-colors font-semibold text-sm border",
                                                isActive
                                                    ? "bg-primary text-primary-foreground border-primary hover:bg-primary/90 hover:text-primary-foreground"
                                                    : "border-transparent text-muted-foreground hover:bg-secondary hover:text-foreground"
                                            )}
                                            onClick={() => handleSetLayout(item.key as LayoutKey)}
                                        >
                                            {item.icon}
                                            <span>{item.label}</span>
                                            {showSyncBadge && (
                                                <span className={cn(
                                                    "ml-auto inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold rounded-full",
                                                    isActive
                                                        ? "bg-zinc-950/20 text-primary-foreground"
                                                        : "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                                                )}>
                                                    <span className="w-1.5 h-1.5 rounded-full bg-current animate-pulse" />
                                                    {activeSyncCount}
                                                </span>
                                            )}
                                        </SidebarMenuButton>
                                    </SidebarMenuItem>
                                );
                            })}
                        </SidebarMenu>
                    </SidebarGroup>

                    <SidebarGroup>
                        <SidebarGroupLabel className="px-2 mb-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground">
                            {t('dashboard.other')}
                        </SidebarGroupLabel>
                        <SidebarMenu className="gap-1">
                            {[
                                { key: 'trash', icon: <Trash2 size={17} />, label: t('dashboard.management.trash') }
                            ].map((item) => {
                                const isActive = openLayout === item.key;
                                return (
                                    <SidebarMenuItem key={item.key}>
                                        <SidebarMenuButton
                                            ref={(el) => { menuButtonRefs.current[item.key as LayoutKey] = el; }}
                                            className={cn(
                                                "h-10 px-3 rounded-sm transition-colors font-semibold text-sm border",
                                                isActive
                                                    ? "bg-primary text-primary-foreground border-primary hover:bg-primary/90 hover:text-primary-foreground"
                                                    : "border-transparent text-muted-foreground hover:bg-secondary hover:text-foreground"
                                            )}
                                            onClick={() => handleSetLayout(item.key as LayoutKey)}
                                        >
                                            {item.icon}
                                            <span>{item.label}</span>
                                        </SidebarMenuButton>
                                    </SidebarMenuItem>
                                );
                            })}
                        </SidebarMenu>
                    </SidebarGroup>
                </SidebarContent>

                <SidebarFooter className="p-3 border-t border-border">
                    <SidebarMenu>
                        <SidebarMenuItem>
                            <Dropdown>
                                <DropdownTrigger>
                                    <SidebarMenuButton size="lg" className="h-14">
                                        <div className="relative group">
                                            <AvatarElement
                                                authUser={authUser}
                                                width='w-9'
                                                height='h-9'
                                                widthDeco="w-12"
                                                left="left-1/2"
                                                translatex="-translate-x-1/2"
                                            />
                                        </div>

                                        <div className='flex flex-col gap-0.5 text-left ml-2'>
                                            <span className='text-sm font-semibold dark:text-white truncate max-w-30'>{authUser?.username}</span>
                                            <div className="flex items-center gap-1.5">
                                                <div className={cn("w-2 h-2 rounded-full", Number(authUser?.role) === 0 ? "bg-rose-500" : "bg-emerald-500")} />
                                                <span className='text-[10px] font-bold tracking-widest text-zinc-500'>{Number(authUser?.role) === 0 ? t('users_tab.roles.admin') : t('users_tab.roles.staff')}</span>
                                            </div>
                                        </div>
                                    </SidebarMenuButton>
                                </DropdownTrigger>

                                <DropdownMenu variant="flat" className="min-w-50 bg-sidebar">
                                    <DropdownItem key="profile-header" isReadOnly className="h-14 gap-2 opacity-100">
                                        <div className="flex flex-col">
                                            <p className="text-xs font-bold text-zinc-400">{t('dashboard.logged_in')}</p>
                                            <p className="text-xs font-semibold truncate">{authUser?.email}</p>
                                        </div>
                                    </DropdownItem>

                                    <DropdownItem
                                        key='home'
                                        startContent={<House size={18} className="text-zinc-400" />}
                                        href="/"
                                        className="font-semibold py-2"
                                    >
                                        {t('dashboard.home')}
                                    </DropdownItem>

                                    <DropdownItem
                                        key='user'
                                        showDivider
                                        startContent={<User size={18} className="text-zinc-400" />}
                                        href={`/profile/${authUser?.id}`}
                                        className="font-semibold py-2"
                                    >
                                        {t('dashboard.profile')}
                                    </DropdownItem>

                                    <DropdownItem
                                        key='logout'
                                        className="text-rose-500 hover:bg-rose-500/10 font-semibold py-2"
                                        startContent={<LogOut size={18} />}
                                        onClick={logout}
                                    >
                                        {t('dashboard.logout')}
                                    </DropdownItem>
                                </DropdownMenu>
                            </Dropdown>
                        </SidebarMenuItem>
                    </SidebarMenu>
                </SidebarFooter>
            </Sidebar>

            <SidebarInset className="bg-background">
                <header className="flex h-16 shrink-0 items-center border-b border-border bg-card">
                    <div className="flex items-center justify-between gap-4 px-5 w-full">
                        <div className="flex items-center gap-3">
                            <div className="flex items-center p-1 bg-secondary rounded-sm border border-border">
                                <SidebarTrigger className="hover:bg-background rounded-sm transition-colors" />
                            </div>

                            <div className="hidden sm:flex items-center">
                                <Breadcrumbs size="md" isDisabled className="flex opacity-75">
                                    <BreadcrumbItem>{t('navbar.dashboard')}</BreadcrumbItem>
                                    <BreadcrumbItem>{t(`dashboard.management.${openLayout}`)}</BreadcrumbItem>
                                </Breadcrumbs>
                            </div>
                        </div>

                        <div className="flex items-center gap-2">
                            <div className="flex items-center gap-1 p-1 bg-secondary rounded-sm border border-border">
                                <Dropdown placement="bottom-end" className="bg-white/80 dark:bg-zinc-950/80 backdrop-blur-2xl border border-zinc-200 dark:border-white/10 rounded-sm shadow-2xl min-w-48">
                                    <DropdownTrigger>
                                        <button className="flex items-center gap-2 sm:gap-3 px-2 sm:px-4 py-2 hover:bg-zinc-50 dark:hover:bg-white/5 rounded-sm transition-all group">
                                            <div className="flex items-center gap-2 border-r border-zinc-200 dark:border-white/10 pr-2 sm:pr-3">
                                                <Languages size={16} className="text-amber-500 group-hover:rotate-12 transition-transform duration-500" />
                                                <span className="text-[10px] font-bold text-zinc-600 dark:text-zinc-400">
                                                    {currentLang === 'vi' ? 'VN' : currentLang === 'ja' ? 'JA' : 'EN'}
                                                </span>
                                            </div>
                                            <span className="text-base leading-none">
                                                {currentLang === 'vi' ? '🇻🇳' : currentLang === 'ja' ? '🇯🇵' : '🇺🇸'}
                                            </span>
                                            <ChevronDown size={12} className="text-zinc-400" />
                                        </button>
                                    </DropdownTrigger>

                                    <DropdownMenu
                                        aria-label="Language selection"
                                        onAction={(key) => changeLanguage(key as string)}
                                        selectedKeys={[currentLang]}
                                        selectionMode="single"
                                        className="p-2"
                                    >
                                        <DropdownItem
                                            key="vi"
                                            textValue="Vietnamese"
                                            startContent={<span className="text-md">🇻🇳</span>}
                                            className={cn(DROPDOWN_ITEM_CLASS, "rounded-sm py-3")}
                                            description="Tiếng Việt"
                                        >
                                            <div className="flex items-center justify-between w-full">
                                                <span className="text-[10px] font-bold text-zinc-600 dark:text-zinc-400 uppercase">Vietnamese</span>
                                                {currentLang === 'vi' && <Chip size="sm" variant="flat" color="warning" className="text-[8px] font-semibold h-5">ACTIVE</Chip>}
                                            </div>
                                        </DropdownItem>

                                        <DropdownItem
                                            key="ja"
                                            textValue="Japanese"
                                            startContent={<span className="text-md">🇯🇵</span>}
                                            className={cn(DROPDOWN_ITEM_CLASS, "rounded-sm py-3")}
                                            description="日本語"
                                        >
                                            <div className="flex items-center justify-between w-full">
                                                <span className="text-[10px] font-bold text-zinc-600 dark:text-zinc-400 uppercase">Japanese</span>
                                                {currentLang === 'ja' && <Chip size="sm" variant="flat" color="warning" className="text-[8px] font-semibold h-5">ACTIVE</Chip>}
                                            </div>
                                        </DropdownItem>

                                        <DropdownItem
                                            key="en"
                                            textValue="English"
                                            startContent={<span className="text-md">🇺🇸</span>}
                                            className={cn(DROPDOWN_ITEM_CLASS, "rounded-sm py-3")}
                                            description="English"
                                        >
                                            <div className="flex items-center justify-between w-full">
                                                <span className="text-[10px] font-bold text-zinc-600 dark:text-zinc-400 uppercase">English</span>
                                                {currentLang === 'en' && <Chip size="sm" variant="flat" color="warning" className="text-[8px] font-semibold h-5">ACTIVE</Chip>}
                                            </div>
                                        </DropdownItem>
                                    </DropdownMenu>
                                </Dropdown>

                                <div className="w-px h-6 bg-zinc-200 dark:bg-white/10 mx-0.5 sm:mx-1" />

                                <Dropdown>
                                    <DropdownTrigger>
                                        <button className="flex items-center gap-1 sm:gap-2.5 px-2 sm:px-4 py-2 text-[10px] sm:text-xs font-bold transition-all hover:bg-zinc-50 dark:hover:bg-white/5 rounded-sm">
                                            <span className="hidden xs:inline text-zinc-400 uppercase tracking-widest text-[9px]">{t('dashboard.chart_color')}</span>
                                            <div className="flex items-center gap-2 border-l border-zinc-200 dark:border-white/10 pl-1 sm:pl-2.5">
                                                <div className={cn("w-3 sm:w-3.5 h-3 sm:h-3.5 rounded-full shadow-inner", getChartColorClass(selectedValue))} />
                                                <span className="hidden sm:inline text-zinc-600 dark:text-zinc-300">{t(`dashboard.themes.${selectedValue}`)}</span>
                                            </div>
                                            <ChevronDown size={12} className="text-zinc-400" />
                                        </button>
                                    </DropdownTrigger>

                                    <DropdownMenu
                                        disallowEmptySelection
                                        aria-label="Theme Selection"
                                        selectedKeys={selectedKeys}
                                        selectionMode="single"
                                        variant="flat"
                                        onSelectionChange={(set) => setSelectedKeys(set as Selection)}
                                        className="bg-sidebar"
                                    >
                                        {THEME_CONFIG.map((theme) => (
                                            <DropdownItem
                                                key={theme.key}
                                                textValue={theme.label}
                                                startContent={<div className={`w-3.5 h-3.5 rounded-full ${theme.color} shadow-sm`} />}
                                                showDivider={theme.showDivider}
                                                className="font-bold py-2.5"
                                            >
                                                {t(`dashboard.themes.${theme.key}`)}
                                            </DropdownItem>
                                        ))}
                                    </DropdownMenu>
                                </Dropdown>

                                <div className="w-px h-6 bg-zinc-200 dark:bg-white/10 mx-0.5 sm:mx-1" />

                                <button
                                    className="p-1.5 sm:p-2 hover:bg-zinc-50 dark:hover:bg-white/5 rounded-sm transition-all group"
                                    onClick={handleThemeToggle}
                                    title={isDark ? t('dashboard.switch_light') : t('dashboard.switch_dark')}
                                >
                                    <ThemeToggler className='hidden' ref={themeTogglerRef} />
                                    {isDark
                                        ? <Sun size={18} className="text-amber-500 group-hover:rotate-45 transition-transform" />
                                        : <Moon size={18} className="text-zinc-600 group-hover:-rotate-12 transition-transform" />
                                    }
                                </button>
                            </div>
                        </div>
                    </div>
                </header>

                <main className="flex-1 overflow-auto p-5">
                    <div className="h-full rounded-sm bg-card border border-border overflow-hidden">
                        <div className="h-full overflow-auto">
                            <LayoutAdmin openLayout={openLayout ?? "stats"} selectValue={selectedValue} />
                        </div>
                    </div>
                </main>
            </SidebarInset>
        </SidebarProvider>
    )
}
