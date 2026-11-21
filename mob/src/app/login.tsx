import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { LoginForm } from '../components/auth/LoginForm';
import { sanitizeAuthRedirect } from '../components/auth/AuthGuard';
import { colors } from '../theme';

export default function LoginScreen() {
  const router = useRouter();
  const { redirect } = useLocalSearchParams<{ redirect?: string | string[] }>();
  const safeRedirect = sanitizeAuthRedirect(redirect);

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  return (
    <View style={[styles.root, { paddingTop: 0 }]}>
      <LoginForm
        onClose={goBack}
        onSuccess={() => {
          if (safeRedirect) router.replace(safeRedirect as any);
          else if (router.canGoBack()) router.back();
          else router.replace('/');
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.white,
  },
});
