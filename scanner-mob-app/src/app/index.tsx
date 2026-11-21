import { Redirect } from 'expo-router';
import React from 'react';
import { ActivityIndicator, View } from 'react-native';

import { useScanner } from '../store/ScannerContext';
import { colors } from '../theme';

export default function Index() {
  const { ready, session } = useScanner();

  if (!ready) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.purple} />
      </View>
    );
  }

  return <Redirect href={session ? '/(tabs)' : '/login'} />;
}
