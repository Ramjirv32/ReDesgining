import { Tabs } from 'expo-router';
import { History, Home, QrCode, UsersRound } from 'lucide-react-native';
import React from 'react';
import { StyleSheet, View } from 'react-native';

import { useScanner } from '../../store/ScannerContext';
import { colors, fonts } from '../../theme';

function TabIcon({
  icon: Icon,
  focused,
}: {
  icon: typeof Home;
  focused: boolean;
}) {
  return (
    <View style={styles.iconWrap}>
      <Icon size={26} color={focused ? colors.purple : colors.muted} strokeWidth={focused ? 2.4 : 2} />
    </View>
  );
}

export default function TabsLayout() {
  const { isAdmin } = useScanner();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.purple,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: {
          fontFamily: fonts.medium,
          fontSize: 12,
          marginTop: -2,
        },
        tabBarStyle: styles.tabBar,
        tabBarItemStyle: styles.tabItem,
        sceneStyle: { backgroundColor: colors.white },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ focused }) => <TabIcon icon={Home} focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="scan"
        options={{
          title: 'Scanner',
          tabBarIcon: ({ focused }) => <TabIcon icon={QrCode} focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="history"
        options={{
          title: 'History',
          tabBarIcon: ({ focused }) => <TabIcon icon={History} focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="manage"
        options={{
          title: 'Verifiers',
          href: isAdmin ? undefined : null,
          tabBarIcon: ({ focused }) => <TabIcon icon={UsersRound} focused={focused} />,
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    height: 79,
    paddingTop: 6,
    paddingBottom: 10,
    backgroundColor: colors.white,
    borderTopWidth: 1,
    borderTopColor: 'rgba(104,104,104,0.6)',
    elevation: 0,
  },
  tabItem: {
    paddingVertical: 2,
  },
  iconWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    height: 26,
  },
});
