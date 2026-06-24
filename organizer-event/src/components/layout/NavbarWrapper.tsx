'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import Navbar from '@/components/layout/Navbar';
import { useIdentityStore } from '@/store/useIdentityStore';

const hideOnPaths = ['/chat-support', '/chat-support/session'];

export default function NavbarWrapper() {
  const pathname = usePathname();
  const { organizerSession, activeRole, switchRole } = useIdentityStore();

  useEffect(() => {
    if (!pathname) return;

    if (pathname.startsWith('/organizer') && organizerSession && activeRole !== 'organizer') {
      switchRole('organizer');
    }
  }, [pathname, organizerSession, activeRole, switchRole]);

  const shouldHide = pathname?.startsWith('/ticket') ||
                    pathname?.startsWith('/pass') ||
                    pathname === '/' ||
                    pathname?.startsWith('/organizer/profile') ||
                    pathname?.startsWith('/organizer/overview') ||
                    pathname?.startsWith('/organizer/dashboard') ||
                    hideOnPaths.some(path => pathname?.startsWith(path));

  if (shouldHide) return null;
  return <Navbar />;
}
