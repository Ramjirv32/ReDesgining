import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  Car,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Droplets,
  Heart,
  MapPin,
  Share2,
  Sparkles,
  Ticket,
  Utensils,
  Wifi,
} from 'lucide-react-native';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FestivalPoster } from '../../../components/ui/FestivalPoster';
import { Sheet } from '../../../components/ui/Sheet';
import { T } from '../../../components/ui/Text';
import { fetchEventDetail } from '../../../lib/api/endpoints';
import { imgSource } from '../../../lib/images';
import { useQuery } from '../../../lib/useQuery';
import {
  endTimeFrom,
  formatDateWithDay,
  formatEventDate,
  formatTime12h,
  gatesOpenTime,
  slugify,
} from '../../../lib/format';
import { useApp } from '../../../store/AppContext';
import { colors, fonts, shadow } from '../../../theme';

let messageSeq = 0;
const nextMessageId = (prefix: string) => `${prefix}-${(messageSeq += 1)}`;

function amenityIcon(name: string) {
  const n = name.toLowerCase();
  if (n.includes('parking')) return <Car size={20} color="#8E8E93" />;
  if (n.includes('washroom') || n.includes('water')) return <Droplets size={20} color="#8E8E93" />;
  if (n.includes('food') || n.includes('bar')) return <Utensils size={20} color="#8E8E93" />;
  if (n.includes('wi-fi') || n.includes('wifi')) return <Wifi size={20} color="#8E8E93" />;
  return <Check size={20} color="#8E8E93" />;
}

export default function EventDetailsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ name: string }>();
  const { session, isLiked, toggleLike, showToast } = useApp();

  const {
    data: detail,
    loading,
    error,
    retry,
  } = useQuery((signal) => fetchEventDetail(String(params.name), signal), [params.name]);
  const event = detail?.event ?? null;
  const offers = detail?.offers ?? [];

  const [timelineOpen, setTimelineOpen] = useState(false);
  const [thingsOpen, setThingsOpen] = useState(false);
  const [faqOpen, setFaqOpen] = useState(false);
  const [termsOpen, setTermsOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [showFullDesc, setShowFullDesc] = useState(false);

  const [messages, setMessages] = useState<
    { id: string; from: 'user' | 'ai'; text: string; support?: boolean }[]
  >([]);
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);

  if (loading) {
    return (
      <View style={[styles.root, { paddingTop: insets.top + 80, alignItems: 'center' }]}>
        <ActivityIndicator color={colors.black} />
        <T w="medium" size={13} color={colors.muted} style={{ marginTop: 12 }}>
          Loading event…
        </T>
      </View>
    );
  }

  if (error || !event) {
    return (
      <View style={[styles.root, { paddingTop: insets.top + 60, alignItems: 'center', paddingHorizontal: 24 }]}>
        <T w="semibold" size={18} center>
          {error ?? 'Event not found'}
        </T>
        <Pressable onPress={retry} style={{ marginTop: 16 }}>
          <T w="semibold" size={15} color={colors.purple}>
            Try again
          </T>
        </Pressable>
        <Pressable onPress={() => router.replace('/events')} style={{ marginTop: 10 }}>
          <T w="medium" size={14} color={colors.muted}>
            Back to events
          </T>
        </Pressable>
      </View>
    );
  }

  const plainDescription = (event.description ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const liked = isLiked('events', event.id);
  // Go guide counters are non-pointer ints, so 0 means "not set" rather than
  // "zero minutes"/"age 0".
  const gatesOpenBeforeValue = event.guide.gates_open_before_value ?? 0;
  const minAgeValue = event.guide.min_age ?? 0;
  const ticketAgeValue = event.guide.ticket_required_above_age ?? 0;
  const gates = gatesOpenTime(
    event.time,
    gatesOpenBeforeValue > 0 ? gatesOpenBeforeValue : 60,
    event.guide.gates_open_before_unit ?? 'Minutes',
  );
  const endTime = endTimeFrom(event.time, event.duration);
  const soldOut = event.is_sold_out;
  const isCanceled = event.is_canceled === true;
  const closed = soldOut || event.is_sales_paused || isCanceled;
  const facilities = event.guide.facilities ?? [];
  const languages = event.guide.languages?.join(', ') ?? event.language;

  const gallery = event.gallery_urls ?? [];

  const toggleLikeHandler = () => {
    if (!session) {
      router.push({
        pathname: '/login',
        params: { redirect: `/events/${encodeURIComponent(event.slug || event.id)}` },
      });
      return;
    }
    void toggleLike('events', event.id);
  };

  const share = async () => {
    const slug = event.slug || slugify(event.name);
    const url = event.short_url || `https://ticpin.in/events/${encodeURIComponent(slug)}`;
    try {
      await Share.share({
        title: event.name,
        message: `Check out ${event.name} on Ticpin! ${url}`,
        url,
      });
    } catch {
      showToast('Could not share event', 'error');
    }
  };

  const book = () => {
    if (closed) {
      showToast('Booking for this event is closed', 'error');
      return;
    }
    const target = `/events/${encodeURIComponent(event.slug || event.id)}/book/tickets/all`;
    if (!session) {
      router.push({ pathname: '/login', params: { redirect: target } });
      return;
    }
    router.push(target as never);
  };

  const UNAVAILABLE_ANSWER =
    "I don't have that information for this event. Please contact the organiser or our support team.";

  // Answers only from fields the organiser actually published on this event.
  const answerFor = (question: string): { text: string; support?: boolean } => {
    const q = question.toLowerCase();
    const unavailable = { text: UNAVAILABLE_ANSWER, support: true };

    if (q.includes('kid') || q.includes('child')) {
      if (event.guide.is_kid_friendly === undefined) return unavailable;
      if (!event.guide.is_kid_friendly) {
        return { text: 'This event is not marked as kid friendly.' };
      }
      return {
        text:
          ticketAgeValue > 0
            ? `Yes, this event is kid friendly. A ticket is required for ages ${ticketAgeValue} and above.`
            : 'Yes, this event is kid friendly.',
      };
    }
    if (q.includes('age')) {
      const parts: string[] = [];
      if (minAgeValue > 0) parts.push(`Entry is allowed for ages ${minAgeValue}+`);
      if (ticketAgeValue > 0) parts.push(`Tickets are required for ages ${ticketAgeValue} and above`);
      if (parts.length === 0) return unavailable;
      return { text: `${parts.join('. ')}.` };
    }
    if (q.includes('pet') || q.includes('dog')) {
      if (event.guide.is_pet_friendly === undefined) return unavailable;
      return {
        text: event.guide.is_pet_friendly
          ? 'Yes, pets are allowed at this event.'
          : 'Pets are not allowed at this event.',
      };
    }
    if (
      q.includes('gate') ||
      q.includes('time') ||
      q.includes('start') ||
      q.includes('schedule')
    ) {
      const parts: string[] = [];
      if (gatesOpenBeforeValue > 0) parts.push(`Gates open at ${gates}`);
      if (event.time) parts.push(`The event starts at ${formatTime12h(event.time)}`);
      if (event.duration) parts.push(`It runs for about ${event.duration}`);
      if (parts.length === 0) return unavailable;
      return { text: `${parts.join('. ')}.` };
    }
    if (
      q.includes('venue') ||
      q.includes('where') ||
      q.includes('location') ||
      q.includes('address') ||
      q.includes('direction')
    ) {
      const place = [event.venue_name, event.venue_address, event.city]
        .filter(Boolean)
        .join(', ');
      if (!place) return unavailable;
      return { text: `${place}. You can tap the venue row on this page for directions.` };
    }
    if (q.includes('price') || q.includes('cost') || q.includes('ticket')) {
      const categoriesText = event.ticket_categories
        .map((c) => `${c.name} (₹${c.price})`)
        .join(', ');
      const parts: string[] = [];
      if (event.price_starts_from > 0) parts.push(`Tickets start at ₹${event.price_starts_from}`);
      if (categoriesText) parts.push(`Categories available: ${categoriesText}`);
      if (parts.length === 0) return unavailable;
      return { text: `${parts.join('. ')}.` };
    }
    if (
      q.includes('facilit') ||
      q.includes('amenit') ||
      q.includes('food') ||
      q.includes('drink') ||
      q.includes('parking') ||
      q.includes('washroom') ||
      q.includes('wifi') ||
      q.includes('wi-fi')
    ) {
      if (facilities.length === 0) return unavailable;
      return { text: `Facilities listed for this event: ${facilities.join(', ')}.` };
    }
    if (
      q.includes('refund') ||
      q.includes('cancel') ||
      q.includes('term') ||
      q.includes('instruction')
    ) {
      if (!event.terms && !event.event_instructions) return unavailable;
      return {
        text: `The organiser's terms for this event are in the "Event Terms & Conditions" section on this page.`,
      };
    }
    return unavailable;
  };

  const sendMessage = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const userMsg = { id: nextMessageId('u'), from: 'user' as const, text: trimmed };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setThinking(true);
    setTimeout(() => {
      const answer = answerFor(trimmed);
      setThinking(false);
      setMessages((prev) => [
        ...prev,
        { id: nextMessageId('a'), from: 'ai' as const, text: answer.text, support: answer.support },
      ]);
    }, 700);
  };

  const suggestions = [
    'What are the ticket prices?',
    event.venue_name || event.venue_address || event.city ? 'Where is the venue?' : null,
    event.time ? 'What time does the event start?' : null,
    gatesOpenBeforeValue > 0 ? 'What time do gates open?' : null,
    facilities.length > 0 ? 'What facilities are available?' : null,
    event.guide.is_kid_friendly !== undefined ? 'Is this event kid friendly?' : null,
  ].filter((q): q is string => q !== null);

  return (
    <View style={styles.root}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 130 }}>
        <View style={styles.hero}>
          {imgSource(event.portrait_image_url || event.landscape_image_url) ? (
            <Image
              source={imgSource(event.portrait_image_url || event.landscape_image_url)}
              style={styles.heroImage}
              resizeMode="cover"
            />
          ) : (
            <FestivalPoster />
          )}

          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/events'))}
            accessibilityRole="button"
            accessibilityLabel="Go back"
            style={[styles.heroBtn, { left: 16, top: insets.top + 12 }]}
          >
            <ChevronLeft size={20} color={colors.black} />
          </Pressable>

          <View style={[styles.heroRight, { top: insets.top + 12 }]}>
            <Pressable onPress={toggleLikeHandler} style={styles.heroIcon}>
              <Heart
                size={16}
                color={liked ? '#E11D48' : colors.black}
                fill={liked ? '#E11D48' : 'transparent'}
              />
            </Pressable>
            <Pressable onPress={share} accessibilityRole="button" accessibilityLabel="Share event" style={styles.heroIcon}>
              <Share2 size={15} color={colors.black} />
            </Pressable>
          </View>
        </View>

        <View style={styles.content}>
          <View style={{ marginBottom: 24 }}>
            <T w="semibold" size={20} style={{ lineHeight: 24 }}>
              {event.name}
            </T>
            <T w="medium" size={15} color={colors.purple} style={{ lineHeight: 18, marginTop: 4 }}>
              {formatEventDate(event.date, event.time)}
            </T>
          </View>

          <View style={{ gap: 16, marginBottom: 24 }}>
            <Pressable
              onPress={() =>
                Linking.openURL(
                  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(event.venue_address ?? event.venue_name ?? event.city ?? '')}`,
                ).catch(() => {})
              }
              style={styles.rowBetween}
            >
              <View style={styles.rowLeft}>
                <View style={styles.iconBox}>
                  <MapPin size={20} color="rgba(0,0,0,0.7)" />
                </View>
                <View style={{ flex: 1 }}>
                  <T w="medium" size={15} style={{ lineHeight: 18 }}>
                    {event.venue_name}
                  </T>
                  <T w="medium" size={10} color={colors.muted} style={{ marginTop: 4, letterSpacing: 0.4 }}>
                    {event.venue_address || event.city}
                  </T>
                </View>
              </View>
              <ChevronRight size={18} color={colors.muted} style={{ marginTop: 10 }} />
            </Pressable>

            <View style={styles.hairline} />

            <Pressable onPress={() => setTimelineOpen(true)} style={styles.rowBetween}>
              <View style={styles.rowLeft}>
                <View style={styles.iconBox}>
                  <Clock size={20} color="rgba(0,0,0,0.7)" />
                </View>
                <View style={{ flex: 1 }}>
                  <T w="medium" size={15}>
                    Gates open: {gates}
                  </T>
                  <T w="medium" size={10} color={colors.muted} style={{ marginTop: 4 }}>
                    View full schedule &amp; timeline
                  </T>
                </View>
              </View>
              <ChevronRight size={18} color={colors.muted} style={{ marginTop: 10 }} />
            </Pressable>
          </View>

          {offers.length > 0 ? (
            <View style={{ marginBottom: 30 }}>
              <T w="semibold" size={20} style={{ marginBottom: 12 }}>
                Offers for you
              </T>
              <View style={{ gap: 12 }}>
                {offers.map((offer) => (
                  <View key={offer.id} style={styles.offerCard}>
                    <View style={styles.offerBadge}>
                      <T w="bold" size={14} color={colors.white}>
                        {offer.discount_type === 'percent'
                          ? `${offer.discount_value}%`
                          : `₹${offer.discount_value}`}
                      </T>
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <T w="semibold" size={15} numberOfLines={1} style={{ flexShrink: 1 }}>
                          {offer.title}
                        </T>
                      </View>
                      <T w="regular" size={12} color={colors.muted} style={{ marginTop: 2 }}>
                        {offer.description}
                      </T>
                    </View>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          <View style={{ marginBottom: 30 }}>
            <T w="semibold" size={20} style={{ marginBottom: 8 }}>
              About the event
            </T>
            <T
              w="medium"
              size={14}
              color="#52525B"
              numberOfLines={showFullDesc ? undefined : 4}
              style={{ lineHeight: 22 }}
            >
              {plainDescription}
            </T>
            {plainDescription.length > 200 ? (
              <Pressable
                onPress={() => setShowFullDesc(!showFullDesc)}
                style={{ marginTop: 6, flexDirection: 'row', alignItems: 'center' }}
              >
                <T w="semibold" size={15}>
                  {showFullDesc ? 'Show less' : 'Read more'}
                </T>
                <ChevronRight size={12} color={colors.black} style={{ marginLeft: 4 }} />
              </Pressable>
            ) : null}
          </View>

          {event.artists.length > 0 ? (
            <View style={{ marginBottom: 30 }}>
              <T w="semibold" size={20} style={{ marginBottom: 12 }}>
                Artists
              </T>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 16 }}
              >
                {event.artists.map((artist, i) => (
                  <View key={`${artist.name}-${i}`} style={styles.artistItem}>
                    {imgSource(artist.image_url) ? (
                      <Image
                        source={imgSource(artist.image_url)}
                        style={styles.artistAvatar}
                        resizeMode="cover"
                      />
                    ) : (
                      <View style={styles.artistAvatar}>
                        <T w="bold" size={28} color={colors.purpleSoft}>
                          {artist.name.charAt(0).toUpperCase()}
                        </T>
                      </View>
                    )}
                    <T w="medium" size={12} center numberOfLines={2} style={{ marginTop: 8 }}>
                      {artist.name}
                    </T>
                  </View>
                ))}
              </ScrollView>
            </View>
          ) : null}

          <View style={{ marginBottom: 30 }}>
            <T w="semibold" size={20} style={{ marginBottom: 14 }}>
              Things to Know
            </T>
            <View style={{ gap: 14, marginBottom: 12 }}>
              {languages ? (
                <>
                  <View style={styles.rowLeft}>
                    <View style={styles.iconBox}>
                      <T w="bold" size={15} color="rgba(0,0,0,0.7)">
                        Aa
                      </T>
                    </View>
                    <T w="medium" size={15} style={{ flex: 1, alignSelf: 'center' }}>
                      {languages}
                    </T>
                  </View>
                  <View style={styles.hairline} />
                </>
              ) : null}

              {ticketAgeValue > 0 ? (
                <>
                  <View style={styles.rowLeft}>
                    <View style={styles.iconBox}>
                      <Ticket size={20} color="rgba(0,0,0,0.7)" />
                    </View>
                    <T w="medium" size={15} style={{ flex: 1, alignSelf: 'center' }}>
                      {`Ticket needed for ages ${ticketAgeValue} and above`}
                    </T>
                  </View>
                  <View style={styles.hairline} />
                </>
              ) : null}

              {minAgeValue > 0 ? (
                <View style={styles.rowLeft}>
                  <View style={styles.iconBox}>
                    <Ticket size={20} color="rgba(0,0,0,0.7)" />
                  </View>
                  <T w="medium" size={15} style={{ flex: 1, alignSelf: 'center' }}>
                    {`Entry allowed for ages ${minAgeValue}+`}
                  </T>
                </View>
              ) : null}
            </View>
            <Pressable
              onPress={() => setThingsOpen(true)}
              style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4 }}
            >
              <T w="semibold" size={12}>
                Read more
              </T>
              <ChevronRight size={12} color={colors.black} style={{ marginLeft: 4 }} />
            </Pressable>
          </View>

          <View style={{ gap: 14, marginBottom: 28 }}>
            <T w="semibold" size={20}>
              More
            </T>
            <Pressable onPress={() => setFaqOpen(true)} style={styles.moreBtn}>
              <T w="semibold" size={15}>
                Frequently Asked Questions
              </T>
              <ChevronRight size={18} color={colors.muted} />
            </Pressable>
            <Pressable onPress={() => setTermsOpen(true)} style={styles.moreBtn}>
              <T w="semibold" size={15}>
                Event Terms &amp; Conditions
              </T>
              <ChevronRight size={18} color={colors.muted} />
            </Pressable>
          </View>

          <View style={{ alignItems: 'center', marginBottom: 20 }}>
            <Pressable onPress={() => setAiOpen(true)} style={styles.aiButton}>
              <Sparkles size={16} color={colors.purpleSoft} />
              <T w="semibold" size={15} color={colors.purpleSoft} style={{ marginLeft: 6 }}>
                Event guide
              </T>
            </Pressable>
          </View>

          {gallery.length > 1 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 10 }}
              style={{ marginBottom: 8 }}
            >
              {gallery.map((img, i) => (
                <Image
                  key={i}
                  source={imgSource(img)}
                  style={styles.galleryThumb}
                  resizeMode="cover"
                />
              ))}
            </ScrollView>
          ) : null}
        </View>
      </ScrollView>

      <View style={[styles.footer, { bottom: Math.max(insets.bottom, 12) + 12 }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          {isCanceled ? (
            <T w="bold" size={18} color="#DC2626" upper>
              Cancelled
            </T>
          ) : soldOut ? (
            <T w="bold" size={18} color="#DC2626" upper>
              Sold out
            </T>
          ) : (
            <>
              <T w="semibold" size={18} upper>
                {event.price_starts_from > 0 ? `₹${event.price_starts_from}` : 'Free'}
              </T>
              <T w="medium" size={12} color={colors.muted} style={{ marginLeft: 6 }}>
                onwards
              </T>
            </>
          )}
        </View>
        <Pressable
          onPress={book}
          disabled={closed}
          style={({ pressed }) => [
            styles.bookBtn,
            closed ? styles.bookBtnClosed : null,
            pressed && !closed ? { transform: [{ scale: 0.97 }] } : null,
          ]}
        >
          <T
            w={closed ? 'bold' : 'medium'}
            size={closed ? 14 : 18}
            color={closed ? '#666666' : colors.white}
            center
          >
            {isCanceled ? 'CANCELLED' : soldOut ? 'SOLD OUT' : event.is_sales_paused ? 'Tickets closed' : 'Book tickets'}
          </T>
        </Pressable>
      </View>

      <Sheet visible={timelineOpen} onClose={() => setTimelineOpen(false)} title="Schedule and timeline">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 24 }}>
          <View style={styles.iconBox}>
            <Clock size={18} color="rgba(0,0,0,0.7)" />
          </View>
          <T w="semibold" size={16}>
            {formatDateWithDay(event.date, true)}
          </T>
        </View>

        <View style={{ paddingLeft: 4 }}>
          <View style={styles.timelineRow}>
            <View style={styles.timelineLineActive} />
            <View style={[styles.timelineDot, { backgroundColor: '#10B981' }]}>
              <Check size={14} color={colors.white} />
            </View>
            <View style={styles.timelineContent}>
              <T w="medium" size={16}>
                Gates open
              </T>
              <T w="semibold" size={16}>
                {gates}
              </T>
            </View>
          </View>

          <View style={styles.timelineRow}>
            <View style={styles.timelineLine} />
            <View style={styles.timelineDotOutline} />
            <View style={styles.timelineContent}>
              <T w="medium" size={16} color={colors.muted}>
                Event starts
              </T>
              <T w="semibold" size={16} color={colors.muted}>
                {formatTime12h(event.time)}
              </T>
            </View>
          </View>

          <View style={styles.timelineRow}>
            <View style={styles.timelineDotOutline} />
            <View style={styles.timelineContent}>
              <T w="medium" size={16} color={colors.muted}>
                Event ends
              </T>
              <T w="semibold" size={16} color={colors.muted}>
                {endTime}
              </T>
            </View>
          </View>
        </View>
      </Sheet>

      <Sheet visible={thingsOpen} onClose={() => setThingsOpen(false)} title="Things to know">
        <T w="bold" size={11} color="#A1A1AA" upper style={{ letterSpacing: 1, marginBottom: 10 }}>
          Event info
        </T>
        {ticketAgeValue > 0 ? (
          <View style={styles.sheetRow}>
            <Ticket size={20} color={colors.black} />
            <T w="medium" size={15} style={{ flex: 1, marginLeft: 14 }}>
              {`Ticket needed for ages ${ticketAgeValue} and above`}
            </T>
          </View>
        ) : null}
        {minAgeValue > 0 ? (
          <View style={styles.sheetRow}>
            <Ticket size={20} color={colors.black} />
            <T w="medium" size={15} style={{ flex: 1, marginLeft: 14 }}>
              {`Entry allowed for ages ${minAgeValue}+`}
            </T>
          </View>
        ) : null}
        {event.guide.is_kid_friendly !== undefined ? (
          <View style={styles.sheetRow}>
            <Sparkles size={20} color={colors.black} />
            <T w="medium" size={15} style={{ flex: 1, marginLeft: 14 }}>
              {event.guide.is_kid_friendly ? 'Kid friendly' : 'Not kid friendly'}
            </T>
          </View>
        ) : null}
        {event.guide.is_pet_friendly !== undefined ? (
          <View style={styles.sheetRow}>
            <Check size={20} color={colors.black} />
            <T w="medium" size={15} style={{ flex: 1, marginLeft: 14 }}>
              {event.guide.is_pet_friendly ? 'Pets allowed' : 'Pets not allowed'}
            </T>
          </View>
        ) : null}
        {languages ? (
          <View style={styles.sheetRow}>
            <T w="bold" size={16} color={colors.black}>
              Aa
            </T>
            <T w="medium" size={15} style={{ flex: 1, marginLeft: 14 }}>
              Language: {languages}
            </T>
          </View>
        ) : null}

        {facilities.length > 0 ? (
          <>
            <T
              w="bold"
              size={11}
              color="#A1A1AA"
              upper
              style={{ letterSpacing: 1, marginTop: 20, marginBottom: 10 }}
            >
              Amenities
            </T>
            {facilities.map((f) => (
              <View key={f} style={styles.sheetRow}>
                {amenityIcon(f)}
                <T w="medium" size={15} style={{ flex: 1, marginLeft: 14 }}>
                  {f}
                </T>
              </View>
            ))}
          </>
        ) : null}
      </Sheet>

      <Sheet visible={faqOpen} onClose={() => setFaqOpen(false)} title="Frequently Asked Questions">
        {event.faqs.length > 0 ? (
          <View style={{ gap: 14 }}>
            {event.faqs.map((faq, i) => (
              <View key={i} style={styles.faqCard}>
                <T w="bold" size={15} style={{ marginBottom: 6 }}>
                  {faq.question}
                </T>
                <T w="medium" size={14} color="#52525B" style={{ lineHeight: 21 }}>
                  {faq.answer}
                </T>
              </View>
            ))}
          </View>
        ) : (
          <T w="medium" size={14} color="#52525B" style={{ lineHeight: 22 }}>
            No FAQs available for this event.
          </T>
        )}
      </Sheet>

      <Sheet visible={termsOpen} onClose={() => setTermsOpen(false)} title="Event Terms & Conditions">
        <View style={styles.faqCard}>
          <T w="medium" size={14} color="#52525B" style={{ lineHeight: 22 }}>
            {event.terms ||
              event.event_instructions ||
              'Standard terms and conditions apply. Please check with the venue for specific rules.'}
          </T>
        </View>
      </Sheet>

      <Sheet visible={aiOpen} onClose={() => setAiOpen(false)} title="Event Guide" maxHeightRatio={0.88}>
        <View style={{ gap: 12, minHeight: 220 }}>
          <View style={styles.aiBubble}>
            <T w="medium" size={14} style={{ lineHeight: 20 }}>
              Hi! I can look up what the organiser published for {event.name} — tickets, venue,
              timing, age limits and listed facilities.
            </T>
          </View>

          {messages.map((msg) => (
            <View
              key={msg.id}
              style={{
                alignItems: msg.from === 'user' ? 'flex-end' : 'flex-start',
              }}
            >
              <View style={msg.from === 'user' ? styles.userBubble : styles.aiBubble}>
                <T
                  w="medium"
                  size={14}
                  color={msg.from === 'user' ? colors.white : colors.black}
                  style={{ lineHeight: 20 }}
                >
                  {msg.text}
                </T>
              </View>
              {msg.support ? (
                <Pressable onPress={() => router.push('/chat-support')} style={{ marginTop: 6 }}>
                  <T w="semibold" size={13} color={colors.purple}>
                    Contact support →
                  </T>
                </Pressable>
              ) : null}
            </View>
          ))}

          {thinking ? (
            <View style={styles.aiBubble}>
              <T w="medium" size={14} color={colors.muted}>
                Thinking…
              </T>
            </View>
          ) : null}
        </View>

        <T w="bold" size={11} color="#A1A1AA" upper style={{ letterSpacing: 1, marginTop: 16, marginBottom: 8 }}>
          Suggested questions
        </T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {suggestions.map((q) => (
            <Pressable key={q} onPress={() => sendMessage(q)} style={styles.suggestion}>
              <T w="semibold" size={13} color="#3F3F46">
                {q}
              </T>
            </Pressable>
          ))}
        </View>

        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.aiInputRow}>
            <TextInput
              value={input}
              onChangeText={setInput}
              placeholder="Ask about this event..."
              placeholderTextColor="#A1A1AA"
              style={styles.aiInput}
              onSubmitEditing={() => sendMessage(input)}
              returnKeyType="send"
            />
            <Pressable onPress={() => sendMessage(input)} style={styles.aiSend}>
              <ChevronUp size={20} color={colors.white} />
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.white },
  hero: {
    width: '100%',
    aspectRatio: 3 / 4,
    backgroundColor: colors.bgPurple,
    overflow: 'hidden',
  },
  heroImage: { width: '100%', height: '100%' },
  heroBtn: {
    position: 'absolute',
    top: 24,
    width: 31,
    height: 31,
    borderRadius: 16,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.soft,
  },
  heroRight: {
    position: 'absolute',
    top: 24,
    right: 16,
    flexDirection: 'row',
    gap: 12,
  },
  heroIcon: {
    width: 31,
    height: 31,
    borderRadius: 16,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.soft,
  },
  content: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 15,
    borderTopRightRadius: 15,
    marginTop: -14,
    paddingHorizontal: 24,
    paddingTop: 24,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  rowLeft: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 16,
    flex: 1,
    paddingRight: 8,
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: colors.bgImage,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hairline: { height: 0.5, backgroundColor: colors.border },
  offerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#DDD1FF',
    backgroundColor: colors.purpleTintSoft,
    padding: 16,
  },
  offerBadge: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: colors.purpleSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreBtn: {
    height: 61,
    borderWidth: 0.5,
    borderColor: '#686868',
    borderRadius: 15,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    backgroundColor: colors.white,
  },
  offerBannerFigma: {
    height: 120,
    borderRadius: 8,
    padding: 20,
    justifyContent: 'center',
  },
  aiButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 39,
    width: 138,
    borderRadius: 39,
    borderWidth: 1,
    borderColor: '#866BFF',
    backgroundColor: colors.white,
  },
  galleryThumb: {
    width: 110,
    height: 110,
    borderRadius: 12,
    backgroundColor: colors.purplePale,
  },
  artistItem: {
    width: 84,
    alignItems: 'center',
  },
  artistAvatar: {
    width: 84,
    height: 84,
    borderRadius: 42,
    backgroundColor: colors.purpleTint,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  footer: {
    position: 'absolute',
    left: 21,
    right: 21,
    height: 83,
    borderRadius: 40,
    backgroundColor: '#F5F5F5',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    ...shadow.soft,
  },
  bookBtn: {
    width: 138,
    height: 51,
    borderRadius: 40,
    backgroundColor: colors.black,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  bookBtnClosed: {
    backgroundColor: '#CCCCCC',
    width: 150,
  },
  timelineRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingBottom: 30,
    gap: 16,
  },
  timelineLine: {
    position: 'absolute',
    top: 24,
    bottom: 0,
    left: 11,
    width: 2,
    backgroundColor: '#E4E4E7',
  },
  timelineLineActive: {
    position: 'absolute',
    top: 24,
    bottom: 0,
    left: 11,
    width: 2,
    backgroundColor: '#10B981',
  },
  timelineDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timelineDotOutline: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#A1A1AA',
    backgroundColor: colors.white,
  },
  timelineContent: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 8,
  },
  sheetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#F4F4F5',
  },
  faqCard: {
    backgroundColor: colors.bgGray,
    borderRadius: 15,
    padding: 20,
  },
  aiBubble: {
    backgroundColor: '#F2F2F7',
    borderRadius: 20,
    borderTopLeftRadius: 4,
    paddingHorizontal: 16,
    paddingVertical: 12,
    maxWidth: '85%',
  },
  userBubble: {
    backgroundColor: colors.purpleSoft,
    borderRadius: 20,
    borderTopRightRadius: 4,
    paddingHorizontal: 16,
    paddingVertical: 12,
    maxWidth: '85%',
  },
  suggestion: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E4E4E7',
    backgroundColor: '#FAFAFA',
  },
  aiInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E4E4E7',
    borderRadius: 999,
    padding: 4,
    paddingLeft: 16,
    backgroundColor: '#FAFAFA',
    marginTop: 16,
  },
  aiInput: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.black,
    paddingVertical: 6,
  },
  aiSend: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.purpleSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
