import { usePathname, useRouter } from 'expo-router';
import React, { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { useApp } from '../../store/AppContext';
import { colors } from '../../theme';

interface AuthGuardProps {
  children: React.ReactNode;
  redirect?: string;
}

export function sanitizeAuthRedirect(target: unknown): string | null {
  if (typeof target !== 'string') return null;
  const value = target.trim();
  if (
    !value ||
    value.length > 2048 ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    value.includes('\\') ||
    /[\u0000-\u001f]/.test(value)
  ) {
    return null;
  }

  const pathname = value.split(/[?#]/, 1)[0];
  if (pathname === '/login' || pathname.startsWith('/login/')) return null;
  return value;
}

export function computeAuthRedirect(target?: string, pathname?: string): string {
  return sanitizeAuthRedirect(target) ?? sanitizeAuthRedirect(pathname) ?? '/';
}

export function shouldRedirect(ready: boolean, session: unknown): boolean {
  return Boolean(ready && !session);
}

export function isUserAuthorized(ready: boolean, session: unknown): boolean {
  return Boolean(ready && session);
}

export function useRequireAuth(explicitRedirect?: string) {
  const router = useRouter();
  const pathname = usePathname();
  const { ready, session } = useApp();

  const isAuthorized = isUserAuthorized(ready, session);

  useEffect(() => {
    if (!ready) return;
    if (!session) {
      const target = computeAuthRedirect(explicitRedirect, pathname);
      router.replace({
        pathname: '/login',
        params: { redirect: target },
      });
    }
  }, [ready, session, explicitRedirect, pathname, router]);

  return { ready, session, isAuthorized };
}

export function AuthGuard({ children, redirect }: AuthGuardProps) {
  const { isAuthorized } = useRequireAuth(redirect);

  if (!isAuthorized) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="small" color={colors.black} />
      </View>
    );
  }

  return <>{children}</>;
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
