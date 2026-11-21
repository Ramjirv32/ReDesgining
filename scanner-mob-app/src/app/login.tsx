import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { ArrowRight, Check } from 'lucide-react-native';
import React, { useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PillButton, Segmented } from '../components/ui/Kit';
import { T } from '../components/ui/Text';
import { ApiError } from '../lib/api/client';
import { sendScannerOtp, verifyScannerOtp } from '../lib/api/endpoints';
import type { ScannerRole } from '../lib/api/models';
import { tapFeedback } from '../lib/feedback';
import { useScanner } from '../store/ScannerContext';
import { colors, fonts, radius, shadow } from '../theme';

export default function LoginScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { login, session, preferences, setRememberMe, showToast } = useScanner();

  const [role, setRole] = useState<ScannerRole>('admin');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [step, setStep] = useState<'identifier' | 'otp'>('identifier');
  const [otp, setOtp] = useState(['', '', '', '', '', '']);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [timeLeft, setTimeLeft] = useState(0);

  const inputs = useRef<(React.ComponentRef<typeof TextInput> | null)[]>([]);

  useEffect(() => {
    if (session) router.replace('/(tabs)');
  }, [session, router]);

  useEffect(() => {
    if (step !== 'otp') return;
    const timer = setInterval(() => setTimeLeft((prev) => (prev <= 1 ? 0 : prev - 1)), 1000);
    return () => clearInterval(timer);
  }, [step]);

  const switchRole = (next: ScannerRole) => {
    tapFeedback();
    setRole(next);
    setStep('identifier');
    setOtp(['', '', '', '', '', '']);
    setError('');
  };

  const canSend =
    role === 'admin'
      ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
      : phone.replace(/\D/g, '').length === 10;

  const sendOtp = async () => {
    if (!canSend) {
      setError(role === 'admin' ? 'Enter a valid admin email' : 'Enter a valid 10-digit number');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const result = await sendScannerOtp({
        role,
        email: role === 'admin' ? email.trim() : undefined,
        phone: role === 'verifier' ? phone.replace(/\D/g, '') : undefined,
      });
      setStep('otp');
      setTimeLeft(result.remaining && result.remaining > 0 ? result.remaining : 60);
      showToast(result.message ?? 'OTP sent', 'success');
      setTimeout(() => inputs.current[0]?.focus(), 300);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not send the OTP. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const setDigit = (index: number, value: string) => {
    const clean = value.replace(/\D/g, '');
    if (clean.length > 1) {
      const digits = clean.slice(0, 6).split('');
      const next = [...otp];
      digits.forEach((digit, offset) => {
        if (index + offset < 6) next[index + offset] = digit;
      });
      setOtp(next);
      inputs.current[Math.min(index + digits.length, 5)]?.focus();
      return;
    }
    const next = [...otp];
    next[index] = clean;
    setOtp(next);
    if (clean && index < 5) inputs.current[index + 1]?.focus();
  };

  const verify = async () => {
    if (otp.some((digit) => !digit)) {
      setError('Enter the 6-digit code');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const response = await verifyScannerOtp({
        role,
        email: role === 'admin' ? email.trim() : undefined,
        phone: role === 'verifier' ? phone.replace(/\D/g, '') : undefined,
        otp: otp.join(''),
      });
      await login(response);
      showToast(`Signed in as ${response.role}`, 'success');
      router.replace('/(tabs)');
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Verification failed. Try again.';
      setError(message);
      if (message.toLowerCase().includes('expired')) {
        setStep('identifier');
        setOtp(['', '', '', '', '', '']);
      }
    } finally {
      setLoading(false);
    }
  };

  const changeIdentifier = () => {
    setStep('identifier');
    setOtp(['', '', '', '', '', '']);
    setError('');
  };

  return (
    <LinearGradient
      colors={[colors.purpleSoft, colors.white]}
      locations={[0, 0.477]}
      start={{ x: 0.5, y: 1 }}
      end={{ x: 0.5, y: 0 }}
      style={styles.root}
    >
      <KeyboardAvoidingView
        style={styles.root}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={[styles.body, { paddingTop: insets.top + 48 }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.brand}>
            <T w="black" size={26} color={colors.black} style={{ letterSpacing: -0.7 }}>
              TICPIN
            </T>
            <T w="bold" size={12} color={colors.purple} upper style={{ letterSpacing: 1.2, marginTop: 4 }}>
              Scanner Console
            </T>
          </View>

          <View style={styles.card}>
            <View style={styles.cardHeading}>
              <T w="black" size={20} center>
                Gate Portal Access
              </T>
              <T w="medium" size={11} color={colors.gray500} center style={{ marginTop: 4 }}>
                Select role and verify identity via OTP
              </T>
            </View>

            <View style={{ marginTop: 20 }}>
              <Segmented
                options={[
                  { value: 'admin', label: 'Admin' },
                  { value: 'verifier', label: 'Verifier' },
                ]}
                value={role}
                onChange={switchRole}
              />
            </View>

            {error ? (
              <View style={styles.errorBanner}>
                <T w="bold" size={12} color={colors.redError} center>
                  {error}
                </T>
              </View>
            ) : null}

            {step === 'identifier' ? (
              <View style={{ marginTop: 20 }}>
                <T w="bold" size={12} color={colors.gray500} upper style={styles.fieldLabel}>
                  {role === 'admin' ? 'Admin Email' : 'Registered Mobile'}
                </T>
                {role === 'admin' ? (
                  <View style={styles.inputShell}>
                    <TextInput
                      value={email}
                      onChangeText={setEmail}
                      placeholder="admin@ticpin.com"
                      placeholderTextColor={colors.grayPlaceholder}
                      keyboardType="email-address"
                      autoCapitalize="none"
                      autoCorrect={false}
                      style={[styles.input, { marginLeft: 0 }]}
                    />
                  </View>
                ) : (
                  <View style={styles.inputShell}>
                    <View style={styles.countryBox}>
                      <T w="semibold" size={14} color={colors.gray500}>
                        🇮🇳 +91
                      </T>
                    </View>
                    <TextInput
                      value={phone}
                      onChangeText={(value) => setPhone(value.replace(/\D/g, '').slice(0, 10))}
                      placeholder="XXXXX XXXXX"
                      placeholderTextColor={colors.grayPlaceholder}
                      keyboardType="number-pad"
                      maxLength={10}
                      style={[styles.input, { marginLeft: 0 }]}
                    />
                  </View>
                )}

                <Pressable style={styles.rememberRow} onPress={() => void setRememberMe(!preferences.rememberMe)}>
                  <View style={[styles.checkbox, preferences.rememberMe ? styles.checkboxOn : null]}>
                    {preferences.rememberMe ? <Check size={11} color={colors.white} strokeWidth={3} /> : null}
                  </View>
                  <T w="semibold" size={12} color={colors.gray700} style={{ marginLeft: 8 }}>
                    Remember Me
                  </T>
                  <T w="medium" size={10} color={colors.gray400} style={{ marginLeft: 'auto' }}>
                    Save login credentials
                  </T>
                </Pressable>

                <PillButton
                  label="Request Gate OTP"
                  onPress={sendOtp}
                  loading={loading}
                  disabled={!canSend}
                  textSize={14}
                  icon={<ArrowRight size={16} color={colors.white} />}
                  style={{ marginTop: 20 }}
                />
              </View>
            ) : (
              <View style={{ marginTop: 20 }}>
                <View style={styles.otpHeader}>
                  <T w="bold" size={12} color={colors.gray500} upper style={{ letterSpacing: 0.6 }}>
                    {role === 'admin' ? 'Enter OTP Code' : 'Enter Verification Key'}
                  </T>
                  <Pressable onPress={changeIdentifier} hitSlop={8}>
                    <T w="bold" size={12} color={colors.purple}>
                      Change {role === 'admin' ? 'Email' : 'Phone'}
                    </T>
                  </Pressable>
                </View>

                <View style={styles.otpRow}>
                  {otp.map((digit, index) => (
                    <TextInput
                      key={index}
                      ref={(ref) => {
                        inputs.current[index] = ref;
                      }}
                      value={digit}
                      onChangeText={(value) => setDigit(index, value)}
                      onKeyPress={({ nativeEvent }) => {
                        if (nativeEvent.key === 'Backspace' && !otp[index] && index > 0) {
                          inputs.current[index - 1]?.focus();
                        }
                      }}
                      keyboardType="number-pad"
                      maxLength={6}
                      style={[styles.otpBox, digit ? styles.otpBoxFilled : null]}
                      textAlign="center"
                      selectionColor={colors.purple}
                    />
                  ))}
                </View>

                <T w="semibold" size={11} color={colors.gray400} center style={{ marginTop: 8 }}>
                  {role === 'verifier'
                    ? 'Enter the 6-digit OTP or verification key sent to WhatsApp.'
                    : 'Enter the 6-digit OTP code sent to your admin email.'}
                </T>

                <PillButton
                  label="Verify & Access Console"
                  onPress={verify}
                  loading={loading}
                  textSize={14}
                  icon={<ArrowRight size={16} color={colors.white} />}
                  style={{ marginTop: 20 }}
                />

                <View style={styles.resendRow}>
                  {timeLeft > 0 ? (
                    <T w="medium" size={12} color={colors.muted}>
                      Resend code in {timeLeft}s
                    </T>
                  ) : (
                    <Pressable onPress={sendOtp} hitSlop={8}>
                      <T w="bold" size={12} color={colors.purple}>
                        Resend code
                      </T>
                    </Pressable>
                  )}
                </View>
              </View>
            )}
          </View>

          <View style={styles.footerNote}>
            <T w="bold" size={10} color={colors.gray400} center upper style={{ letterSpacing: 1 }}>
              TICPIN Mobile Scanner Console • v2.0.4
            </T>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  body: {
    paddingHorizontal: 24,
    paddingBottom: 32,
    flexGrow: 1,
  },
  brand: { alignItems: 'center', marginBottom: 24 },
  card: {
    backgroundColor: 'rgba(255,255,255,0.80)',
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.20)',
    padding: 20,
    ...shadow.card,
  },
  cardHeading: { alignItems: 'center' },
  fieldLabel: { letterSpacing: 0.6, marginBottom: 6, paddingHorizontal: 4 },
  inputShell: {
    height: 48,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.gray200,
    backgroundColor: colors.white,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  input: {
    flex: 1,
    marginLeft: 10,
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.text,
    paddingVertical: 0,
  },
  countryBox: { flexDirection: 'row', alignItems: 'center', marginRight: 10 },
  rememberRow: { flexDirection: 'row', alignItems: 'center', marginTop: 14, paddingHorizontal: 4 },
  checkbox: {
    width: 16,
    height: 16,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: colors.gray300,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxOn: { backgroundColor: colors.purple, borderColor: colors.purple },
  otpHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4 },
  otpRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  otpBox: {
    width: 44,
    height: 52,
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: colors.gray200,
    backgroundColor: colors.white,
    fontFamily: fonts.black,
    fontSize: 20,
    color: colors.text,
    paddingVertical: 0,
  },
  otpBoxFilled: {
    borderColor: colors.purple,
    backgroundColor: colors.lavenderTint,
  },
  errorBanner: {
    backgroundColor: colors.redSoft,
    borderWidth: 1,
    borderColor: colors.red100,
    borderRadius: radius.lg,
    padding: 14,
    marginTop: 16,
  },
  resendRow: { marginTop: 16, alignItems: 'center' },
  footerNote: { marginTop: 'auto', paddingTop: 32 },
});
