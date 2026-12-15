'use client'

import { HeroUIProvider } from '@heroui/react'
import { ToastProvider } from "@heroui/toast";
import { useEffect, useRef } from 'react';
import dynamic from 'next/dynamic';
import { useAuthStore } from '@/stores/useAuthStore';
import { useChatBotStore } from '@/stores/useChatBot';
import FooterLayout from '@/components/layout/footer';
import NavbarLayout from '@/components/layout/navbar';
import { usePathname, useRouter } from 'next/navigation';
import i18n, { i18nConfig } from '@/lib/i18n';
import { initReactI18next } from 'react-i18next';
import LanguageDetector from 'i18next-browser-languagedetector';

const AuthDialog = dynamic(
  () => import('@/components/layout/formDialog').then((m) => m.AuthDialog),
  { ssr: false }
);
const ChatBot = dynamic(() => import('@/components/layout/chatBot'), {
  ssr: false,
});

// Initialize Client-side/SSR i18n features
if (!i18n.isInitialized) {
  i18n.use(initReactI18next);
  
  if (typeof window !== 'undefined') {
    i18n.use(LanguageDetector);
  }

  i18n.init({
    ...i18nConfig,
    detection: {
      order: ['cookie', 'localStorage'],
      lookupCookie: 'i18next',
      caches: ['cookie', 'localStorage'],
    },
  });
}

function HealthGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);

  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);
  
  useEffect(() => {
    let interval: NodeJS.Timeout;
    
    const checkHealth = async () => {
      try {
        const apiUrl = process.env.NEXT_PUBLIC_API_URL || 
                      (process.env.NODE_ENV === 'development' ? 'http://localhost:5143' : 'https://cinema-api-vetv.onrender.com');
        
        const response = await fetch(`${apiUrl}/api/ping`, { 
          cache: 'no-store',
          method: 'GET',
        });
        
        if (response.ok) {
           if (pathnameRef.current === '/maintenance') {
             router.push('/');
           }
        } else {
           if (pathnameRef.current !== '/maintenance') {
             router.push('/maintenance');
           }
        }
      } catch (error) {
        if (pathnameRef.current !== '/maintenance') {
          router.push('/maintenance');
        }
      }
    };

    checkHealth(); // Initial check
    interval = setInterval(checkHealth, 30000); // Check every 30 seconds to save credit

    return () => clearInterval(interval);
  }, [router]);

  return <>{children}</>;
}

function AuthInitializer({ children }: { children: React.ReactNode }) {
  const checkAuth = useAuthStore((state) => state.checkAuth);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  return <>{children}</>;
}

export function Providers({children, locale}: { children: React.ReactNode, locale?: string }) {
  const pathname = usePathname();
  const isHideNavFooter = pathname === '/dashboard' || pathname === '/maintenance';

  if (locale && i18n.language !== locale) {
    void i18n.changeLanguage(locale);
  }

  const { authUser, isCheckingAuth } = useAuthStore();
  const { loadHistory, clearChat } = useChatBotStore();

  useEffect(() => {
    if (!isCheckingAuth && authUser?.id) {
      void loadHistory();
    }
  }, [authUser?.id, isCheckingAuth, loadHistory]);

  useEffect(() => {
    if (!isCheckingAuth && !authUser) {
      clearChat();
    }
  }, [authUser, isCheckingAuth, clearChat]);
  
  return (
    <HeroUIProvider>
      <ToastProvider placement="top-right" />
      <HealthGuard>
        <AuthInitializer>
          {isHideNavFooter ? null : <NavbarLayout />}
          {children}
          {isHideNavFooter ? null : <FooterLayout />}
          <AuthDialog />
          {!isCheckingAuth && authUser ? <ChatBot /> : null}
        </AuthInitializer>
      </HealthGuard>
    </HeroUIProvider>
  )
}