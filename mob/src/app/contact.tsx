import { useRouter } from 'expo-router';
import { ChevronDown } from 'lucide-react-native';
import React, { useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { T } from '../components/ui/Text';
import { IMAGES } from '../data/images';
import { CONTACT_INFO } from '../data/misc';
import { useApp } from '../store/AppContext';
import { colors, fonts } from '../theme';

const CATEGORIES = ['Events', 'Play'];

export default function ContactScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { showToast } = useApp();

  const [category, setCategory] = useState('');
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [issue, setIssue] = useState('');

  const valid = category && fullName.trim() && email.trim() && mobile.trim() && issue.trim();

  const submit = async () => {
    if (!valid) return;
    // There is no contact endpoint yet, so hand the message to the user's mail app
    // instead of pretending it was submitted.
    const subject = `Ticpin support — ${category}`;
    const body = [
      `Name: ${fullName.trim()}`,
      `Email: ${email.trim()}`,
      `Mobile: ${mobile.trim()}`,
      `Category: ${category}`,
      '',
      issue.trim(),
    ].join('\n');
    const url = `mailto:${CONTACT_INFO.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    try {
      await Linking.openURL(url);
      showToast(`Opening your mail app — or write to ${CONTACT_INFO.email}`);
      setCategory('');
      setFullName('');
      setEmail('');
      setMobile('');
      setIssue('');
    } catch {
      showToast(`Could not open your mail app. Please email ${CONTACT_INFO.email}`, 'error');
    }
  };

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <View style={{ width: 44 }} />
        <Image source={IMAGES.logo} style={styles.logo} resizeMode="contain" />
        <View style={{ width: 44 }} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 22, paddingBottom: insets.bottom + 40 }}
        keyboardShouldPersistTaps="handled"
      >
        <T w="semibold" size={24} center style={{ marginBottom: 20 }}>
          How may we assist you?
        </T>

        <View style={{ gap: 10 }}>
          <Pressable onPress={() => setCategoryOpen(!categoryOpen)} style={styles.field}>
            <T w="medium" size={16} color={category ? colors.black : '#9CA3AF'}>
              {category || 'Events / Play'}
            </T>
            <ChevronDown size={18} color="#9CA3AF" />
          </Pressable>

          {categoryOpen ? (
            <View style={styles.dropdown}>
              {CATEGORIES.map((option) => (
                <Pressable
                  key={option}
                  onPress={() => {
                    setCategory(option);
                    setCategoryOpen(false);
                  }}
                  style={styles.dropdownItem}
                >
                  <T w="medium" size={15}>
                    {option}
                  </T>
                </Pressable>
              ))}
            </View>
          ) : null}

          <TextInput
            value={fullName}
            onChangeText={setFullName}
            placeholder="Full name *"
            placeholderTextColor="#9CA3AF"
            style={styles.field}
          />
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="Email address *"
            placeholderTextColor="#9CA3AF"
            keyboardType="email-address"
            autoCapitalize="none"
            style={styles.field}
          />
          <TextInput
            value={mobile}
            onChangeText={(v) => setMobile(v.replace(/\D/g, '').slice(0, 10))}
            placeholder="Mobile number *"
            placeholderTextColor="#9CA3AF"
            keyboardType="number-pad"
            style={styles.field}
          />
          <TextInput
            value={issue}
            onChangeText={setIssue}
            placeholder="Tell us about your issue *"
            placeholderTextColor="#9CA3AF"
            multiline
            style={[styles.field, styles.textArea]}
          />

          <Pressable
            onPress={() => void submit()}
            disabled={!valid}
            style={({ pressed }) => [
              styles.submitBtn,
              valid ? styles.submitActive : styles.submitDisabled,
              pressed && valid ? { transform: [{ scale: 0.97 }] } : null,
            ]}
          >
            <T w="bold" size={18} color={valid ? colors.white : '#9E9E9E'}>
              Submit
            </T>
          </Pressable>
        </View>

        <View style={{ marginTop: 28 }}>
          <T w="medium" size={18} style={{ marginBottom: 6 }}>
            Other options
          </T>
          <T w="medium" size={14} color="#9CA3AF" style={{ lineHeight: 20 }}>
            Open the Ticpin app → Go to your profile → Tap “Chat with us” under View all bookings to
            quickly get help from our support team.
          </T>

          <Pressable onPress={() => router.push('/chat-support')} style={{ marginTop: 14 }}>
            <T w="bold" size={14} color={colors.purple}>
              Chat with support →
            </T>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.white },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderFaint,
  },
  logo: { height: 28, width: 110, tintColor: colors.black },
  field: {
    minHeight: 50,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: colors.border,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.black,
  },
  textArea: {
    minHeight: 100,
    paddingTop: 14,
    textAlignVertical: 'top',
    alignItems: 'flex-start',
  },
  dropdown: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    overflow: 'hidden',
  },
  dropdownItem: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#F0F0F0',
  },
  submitBtn: {
    width: 140,
    height: 50,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  submitActive: { backgroundColor: colors.black },
  submitDisabled: { backgroundColor: colors.borderFaint },
});
