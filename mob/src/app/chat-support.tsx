import { useRouter } from 'expo-router';
import { ChevronLeft, Send } from 'lucide-react-native';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useRequireAuth } from '../components/auth/AuthGuard';
import { T } from '../components/ui/Text';
import {
  createChatSession,
  fetchChatMessages,
  fetchChatQuestions,
  sendChatMessage,
  type ChatMessageModel,
} from '../lib/api/endpoints';
import { messageFor } from '../lib/useQuery';
import { useApp } from '../store/AppContext';
import { colors, fonts } from '../theme';

const FALLBACK_QUICK_REPLIES = [
  'Where is my booking?',
  'I need a refund',
  'Ticpin Pass benefits',
  'Change my slot',
];

export default function ChatSupportScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { isAuthorized } = useRequireAuth('/chat-support');
  const { session, email, showToast } = useApp();
  const scrollRef = useRef<any>(null);

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageModel[]>([]);
  const [questions, setQuestions] = useState<string[]>(FALLBACK_QUICK_REPLIES);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  // Open (or reuse) the support session and load its history.
  useEffect(() => {
    if (!isAuthorized || !session?.id) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- nothing to connect, settle the loading state
      setLoading(false);
      return;
    }
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- discard the previous account's chat before connecting
    setSessionId(null);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- discard the previous account's chat before connecting
    setMessages([]);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- show connection progress for the current account
    setLoading(true);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- clear a previous account's chat error
    setError('');
    (async () => {
      try {
        const id = await createChatSession({
          userName: session.name || 'Ticpin User',
          userEmail: email ?? '',
          category: 'event',
        });
        if (cancelled) return;
        if (!id) throw new Error('Could not open a support chat.');
        setSessionId(id);
        const history = await fetchChatMessages(id);
        if (!cancelled) setMessages(history);
      } catch (err) {
        if (!cancelled) setError(messageFor(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthorized, session?.id]);

  useEffect(() => {
    fetchChatQuestions()
      .then((items) => {
        if (items.length > 0) setQuestions(items.map((item) => item.question));
      })
      .catch(() => {
        /* keep the fallback prompts */
      });
  }, []);

  // Light polling so agent replies show up without a websocket.
  useEffect(() => {
    if (!isAuthorized || !sessionId) return;
    const timer = setInterval(() => {
      fetchChatMessages(sessionId)
        .then(setMessages)
        .catch(() => {
          /* transient poll failures are ignored */
        });
    }, 6000);
    return () => clearInterval(timer);
  }, [isAuthorized, sessionId]);

  useEffect(() => {
    const timer = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
    return () => clearTimeout(timer);
  }, [messages, sending]);

  const send = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    if (!sessionId) {
      setError('The chat is not connected yet. Please try again in a moment.');
      return;
    }
    if (sending) return;

    setInput('');
    setError('');
    setSending(true);
    setMessages((prev) => [
      ...prev,
      { id: `local-${Date.now()}`, sender: 'user', message: trimmed },
    ]);
    try {
      await sendChatMessage(sessionId, trimmed);
      setMessages(await fetchChatMessages(sessionId));
    } catch (err) {
      setError(messageFor(err));
      showToast('Message not delivered', 'error');
    } finally {
      setSending(false);
    }
  };

  if (!isAuthorized || !session) {
    return (
      <View style={[styles.root, { alignItems: 'center', justifyContent: 'center' }]}>
        <ActivityIndicator color={colors.black} />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={0}
    >
      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/profile'))} hitSlop={8}>
          <ChevronLeft size={22} color={colors.black} />
        </Pressable>
        <View style={{ marginLeft: 10, flex: 1 }}>
          <T w="semibold" size={17}>
            Chat with us
          </T>
          <T w="medium" size={11} color={colors.greenText}>
            {loading ? 'Connecting…' : 'Typically replies in a few minutes'}
          </T>
        </View>
      </View>

      <ScrollView
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 24 }}
      >
        <View style={styles.agentBubble}>
          <T w="medium" size={14} style={{ lineHeight: 20 }}>
            {`Hi${session.name ? ` ${session.name.split(' ')[0]}` : ''}! This is Ticpin support. How can we help you today?`}
          </T>
        </View>

        {messages.map((msg) => {
          const mine = msg.sender === 'user';
          return (
            <View key={msg.id} style={{ alignItems: mine ? 'flex-end' : 'flex-start' }}>
              <View style={mine ? styles.userBubble : styles.agentBubble}>
                <T
                  w="medium"
                  size={14}
                  color={mine ? colors.white : colors.black}
                  style={{ lineHeight: 20 }}
                >
                  {msg.message}
                </T>
              </View>
            </View>
          );
        })}

        {loading ? (
          <View style={{ paddingVertical: 12, alignItems: 'center' }}>
            <ActivityIndicator color={colors.black} size="small" />
          </View>
        ) : null}

        {sending ? (
          <View style={styles.agentBubble}>
            <T w="medium" size={14} color={colors.muted}>
              Sending…
            </T>
          </View>
        ) : null}

        {error ? (
          <T w="medium" size={12} color={colors.redText} center>
            {error}
          </T>
        ) : null}

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
          {questions.map((reply) => (
            <Pressable key={reply} onPress={() => void send(reply)} style={styles.quickReply}>
              <T w="semibold" size={12} color="#3F3F46">
                {reply}
              </T>
            </Pressable>
          ))}
        </View>

        <Pressable onPress={() => router.push('/contact')} style={{ marginTop: 16 }}>
          <T w="semibold" size={12} color={colors.purple} center>
            Email us instead
          </T>
        </Pressable>
      </ScrollView>

      <View style={[styles.inputBar, { paddingBottom: Math.max(insets.bottom, 10) }]}>
        <View style={styles.inputWrap}>
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder={loading ? 'Connecting…' : 'Type a message...'}
            placeholderTextColor="#A1A1AA"
            style={styles.input}
            onSubmitEditing={() => void send(input)}
            returnKeyType="send"
            editable={!loading}
          />
          <Pressable onPress={() => void send(input)} style={styles.sendBtn}>
            <Send size={16} color={colors.white} />
          </Pressable>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F7F7F8' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 12,
    backgroundColor: colors.white,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderHair,
  },
  agentBubble: {
    backgroundColor: colors.white,
    borderRadius: 18,
    borderTopLeftRadius: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
    maxWidth: '85%',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E4E4E7',
  },
  userBubble: {
    backgroundColor: colors.purpleSoft,
    borderRadius: 18,
    borderTopRightRadius: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
    maxWidth: '85%',
  },
  quickReply: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: '#E4E4E7',
  },
  inputBar: {
    paddingHorizontal: 12,
    paddingTop: 10,
    backgroundColor: colors.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderHair,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E4E4E7',
    borderRadius: 999,
    backgroundColor: '#FAFAFA',
    paddingLeft: 16,
    paddingRight: 4,
    paddingVertical: 4,
  },
  input: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.black,
    paddingVertical: 8,
  },
  sendBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.purpleSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  signInBtn: {
    marginTop: 20,
    backgroundColor: colors.black,
    borderRadius: 12,
    paddingHorizontal: 28,
    paddingVertical: 14,
  },
});
