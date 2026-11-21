import { ChevronDown, X } from 'lucide-react-native';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IMAGES } from '../../data/images';
import { useApp } from '../../store/AppContext';
import { colors, fonts } from '../../theme';
import { T } from '../ui/Text';

interface Props {
  onClose: () => void;
  onSuccess?: () => void;
  redirectTo?: string;
  compact?: boolean;
}

export function LoginForm({ onClose, onSuccess, compact }: Props) {
  const insets = useSafeAreaInsets();
  const { sendOtp: requestOtp, verifyOtp, showToast } = useApp();
  const [view, setView] = useState<'number' | 'otp'>('number');
  const [number, setNumber] = useState('');
  const [otp, setOtp] = useState(['', '', '', '', '', '']);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [timeLeft, setTimeLeft] = useState(0);
  const inputs = useRef<any[]>([]);

  useEffect(() => {
    if (view !== 'otp') return;
    const interval = setInterval(() => {
      setTimeLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(interval);
  }, [view]);

  const sendOtp = async () => {
    if (number.length !== 10) {
      setError('Please enter a valid 10-digit number');
      return;
    }
    setError('');
    setLoading(true);
    try {
      const result = await requestOtp(number);
      setTimeLeft(result.remainingCooldown || 120);
      setView('otp');
      showToast(result.alreadySent ? 'OTP already sent — enter the code' : 'OTP sent successfully');
      setTimeout(() => inputs.current[0]?.focus(), 250);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send the OTP. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const setDigit = (index: number, value: string) => {
    const clean = value.replace(/\D/g, '');
    if (clean.length > 1) {
      const digits = clean.slice(0, 6).split('');
      const next = [...otp];
      digits.forEach((d, i) => {
        if (index + i < 6) next[index + i] = d;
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
    if (otp.some((d) => !d)) {
      setError('Please enter the 6-digit OTP');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await verifyOtp(number, otp.join(''));
      showToast('Logged in successfully');
      if (onSuccess) onSuccess();
      else onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Verification failed. Please check the code.',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.root}>
      {!compact ? (
        <View style={styles.banner}>
          <Image source={IMAGES.banner} style={styles.bannerImage} resizeMode="cover" />
          <Pressable onPress={onClose} style={[styles.bannerClose, { top: insets.top + 12 }]} hitSlop={8}>
            <X size={20} color="rgba(255,255,255,0.9)" />
          </Pressable>
        </View>
      ) : (
        <View style={styles.compactHeader}>
          <T w="bold" size={18} style={{ flex: 1 }}>
            {view === 'number' ? 'Sign in' : 'Verify OTP'}
          </T>
          <Pressable onPress={onClose} hitSlop={10}>
            <X size={20} color={colors.muted} />
          </Pressable>
        </View>
      )}

      <ScrollView
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {view === 'number' ? (
          <>
            <T w="bold" size={22} center style={{ letterSpacing: -0.4 }}>
              Enter your mobile number
            </T>
            <T w="medium" size={13} color="#71717A" center style={{ marginTop: 6 }}>
              Don&apos;t have an account? We&apos;ll set one up for you
            </T>

            <View style={styles.numberRow}>
              <View style={styles.countryBox}>
                <View style={styles.flag}>
                  <View style={{ height: 4, backgroundColor: '#F28623' }} />
                  <View style={{ height: 4, backgroundColor: '#F0F5F9', alignItems: 'center', justifyContent: 'center' }}>
                    <View style={{ width: 3, height: 3, borderRadius: 2, backgroundColor: '#00247D' }} />
                  </View>
                  <View style={{ height: 4, backgroundColor: '#65B54E' }} />
                </View>
                <T w="bold" size={14} style={{ marginHorizontal: 4 }}>
                  +91
                </T>
                <ChevronDown size={14} color="#A1A1AA" />
              </View>

              <TextInput
                value={number}
                onChangeText={(v) => setNumber(v.replace(/\D/g, '').slice(0, 10))}
                keyboardType="number-pad"
                placeholder="Enter mobile number"
                placeholderTextColor="#A1A1AA"
                style={styles.numberInput}
                maxLength={10}
              />
            </View>

            {error ? (
              <T w="medium" size={12} color={colors.redText} style={{ marginTop: 8 }}>
                {error}
              </T>
            ) : null}

            <Pressable
              onPress={() => void sendOtp()}
              disabled={number.length !== 10 || loading}
              style={[
                styles.primaryBtn,
                number.length === 10 ? styles.primaryBtnActive : styles.primaryBtnIdle,
              ]}
            >
              {loading ? (
                <ActivityIndicator color={colors.white} />
              ) : (
                <T w="bold" size={14} color={number.length === 10 ? colors.white : colors.black}>
                  Continue
                </T>
              )}
            </Pressable>

            <T w="semibold" size={11} color="#A1A1AA" center style={{ marginTop: 14, lineHeight: 16 }}>
              By continuing, you agree to our{'\n'}Terms of Service and Privacy Policy
            </T>
          </>
        ) : (
          <>
            <T w="bold" size={22} center style={{ letterSpacing: -0.4 }}>
              Enter OTP
            </T>
            <T w="medium" size={13} color="#71717A" center style={{ marginTop: 6 }}>
              We sent a 6-digit code to +91 {number}{' '}
              <T
                w="bold"
                size={13}
                color="#3311D1"
                onPress={() => {
                  setView('number');
                  setOtp(['', '', '', '', '', '']);
                  setError('');
                }}
              >
                (Change)
              </T>
            </T>

            <View style={styles.otpRow}>
              {otp.map((digit, i) => (
                <TextInput
                  key={i}
                  ref={(el) => {
                    inputs.current[i] = el;
                  }}
                  value={digit}
                  onChangeText={(v) => setDigit(i, v)}
                  onKeyPress={({ nativeEvent }) => {
                    if (nativeEvent.key === 'Backspace' && !otp[i] && i > 0) {
                      inputs.current[i - 1]?.focus();
                    }
                  }}
                  keyboardType="number-pad"
                  maxLength={1}
                  style={styles.otpBox}
                  selectTextOnFocus
                />
              ))}
            </View>

            {error ? (
              <T w="medium" size={12} color={colors.redText} style={{ marginTop: 8 }}>
                {error}
              </T>
            ) : null}

            <Pressable
              onPress={() => void verify()}
              disabled={otp.some((d) => !d) || loading}
              style={[
                styles.primaryBtn,
                !otp.some((d) => !d) ? styles.primaryBtnActive : styles.primaryBtnIdle,
              ]}
            >
              {loading ? (
                <ActivityIndicator color={colors.white} />
              ) : (
                <T
                  w="bold"
                  size={14}
                  color={!otp.some((d) => !d) ? colors.white : colors.black}
                >
                  Continue
                </T>
              )}
            </Pressable>

            <T w="semibold" size={13} color="#71717A" center style={{ marginTop: 12 }}>
              {timeLeft > 0 ? (
                `Resend OTP in ${Math.floor(timeLeft / 60)}:${String(timeLeft % 60).padStart(2, '0')}`
              ) : (
                <T w="bold" size={13} color="#3311D1" onPress={() => void sendOtp()}>
                  Resend OTP
                </T>
              )}
            </T>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.white,
  },
  banner: {
    height: 200,
    backgroundColor: colors.bgPurple,
  },
  bannerImage: {
    width: '100%',
    height: '100%',
  },
  bannerClose: {
    position: 'absolute',
    top: 16,
    right: 16,
    padding: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(0,0,0,0.2)',
  },
  compactHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 18,
  },
  body: {
    paddingHorizontal: 24,
    paddingTop: 26,
    paddingBottom: 40,
    alignItems: 'center',
  },
  numberRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 22,
    width: '100%',
    maxWidth: 360,
  },
  countryBox: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    height: 44,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    backgroundColor: colors.white,
  },
  flag: {
    width: 20,
    height: 12,
    borderRadius: 1,
    overflow: 'hidden',
  },
  numberInput: {
    flex: 1,
    height: 44,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 14,
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.black,
  },
  primaryBtn: {
    width: '100%',
    maxWidth: 360,
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 18,
  },
  primaryBtnActive: {
    backgroundColor: colors.black,
  },
  primaryBtnIdle: {
    backgroundColor: '#DEDEDE',
  },
  otpRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 24,
    justifyContent: 'center',
  },
  otpBox: {
    width: 46,
    height: 44,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    textAlign: 'center',
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.black,
    backgroundColor: colors.white,
    padding: 0,
  },
});
