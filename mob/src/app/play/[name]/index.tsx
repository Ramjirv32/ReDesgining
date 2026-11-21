import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ChevronDown,
  ChevronLeft,
  Heart,
  MapPin,
  Phone,
  Share2,
} from 'lucide-react-native';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  Image,
  Linking,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Sheet } from '../../../components/ui/Sheet';
import { T } from '../../../components/ui/Text';
import { fetchPlayDetail, resolvePlayByName } from '../../../lib/api/endpoints';
import { imgSource } from '../../../lib/images';
import { slugify } from '../../../lib/format';
import { useQuery } from '../../../lib/useQuery';
import { useApp } from '../../../store/AppContext';
import { colors, shadow } from '../../../theme';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

export default function PlayDetailsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ name: string }>();
  const { session, isLiked, toggleLike, showToast } = useApp();

  const { data, loading, error, retry } = useQuery(
    async (signal) => {
      const resolved = await resolvePlayByName(String(params.name), signal);
      if (!resolved) throw new Error('Venue not found');
      return fetchPlayDetail(resolved.id, signal);
    },
    [params.name],
  );

  const [faqOpen, setFaqOpen] = useState(false);
  const [termsOpen, setTermsOpen] = useState(false);

  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.black} />
      </View>
    );
  }

  if (error || !data) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <T w="semibold" size={17} center>
          {error ?? 'Venue not found'}
        </T>
        <Pressable onPress={retry} style={{ marginTop: 14 }}>
          <T w="semibold" size={14} color={colors.purple}>
            Try again
          </T>
        </Pressable>
      </View>
    );
  }

  const venue = data.play;
  const offer = data.offers[0];
  const liked = isLiked('play', venue.id);
  const gallery = venue.gallery_urls ?? [];
  const thumbWidth = (SCREEN_WIDTH - 44) / 3;

  const handleLike = () => {
    if (!session) {
      router.push({
        pathname: '/login',
        params: { redirect: `/play/${encodeURIComponent(venue.name)}` },
      });
      return;
    }
    void toggleLike('play', venue.id);
  };

  const shareVenue = async () => {
    if (!venue) return;
    const slug = slugify(venue.name);
    const url = `https://ticpin.in/play/${encodeURIComponent(slug)}`;
    try {
      await Share.share({
        title: venue.name,
        message: `Check out ${venue.name} on Ticpin! ${url}`,
        url,
      });
    } catch {
      showToast('Could not share venue', 'error');
    }
  };

  /**
   * `models.Play` has no `phone` / `contactPhone` column: the venue's number
   * lives on `points_of_contact[].mobile`. Never fall back to an invented
   * number — a wrong number is worse than no number.
   */
  const callVenue = () => {
    if (!venue) return;
    const contacts = (venue as unknown as { points_of_contact?: { mobile?: string }[] })
      .points_of_contact ?? [];
    const phone = contacts.map((contact) => (contact.mobile ?? '').trim()).find(Boolean);
    if (!phone) {
      showToast('This venue has not shared a contact number', 'warning');
      return;
    }
    void Linking.openURL(`tel:${phone}`).catch(() => {
      showToast('Could not place phone call', 'error');
    });
  };

  const book = () => {
    const target = `/play/${slugify(venue.name)}/book`;
    if (!session) {
      router.push({ pathname: '/login', params: { redirect: target } });
      return;
    }
    router.push(target);
  };

  return (
    <View style={styles.root}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 150 }}>
        <View style={styles.hero}>
          <Image
            source={imgSource(venue.landscape_image_url || venue.portrait_image_url)}
            style={{ width: '100%', height: '100%' }}
            resizeMode="cover"
          />

          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/play'))}
            accessibilityRole="button"
            accessibilityLabel="Go back"
            style={[styles.heroBtn, { left: 15, top: insets.top + 10 }]}
          >
            <ChevronLeft size={18} color={colors.black} />
          </Pressable>

          <Pressable onPress={handleLike} accessibilityRole="button" accessibilityLabel={liked ? 'Remove from Ticlists' : 'Save to Ticlists'} style={[styles.heroBtn, { right: 56, top: insets.top + 10 }]}>
            <Heart
              size={16}
              color={liked ? colors.purpleSoft : colors.black}
              fill={liked ? colors.purpleSoft : 'transparent'}
            />
          </Pressable>

          <Pressable
            onPress={shareVenue}
            accessibilityRole="button"
            accessibilityLabel="Share venue"
            style={[styles.heroBtn, { right: 15, top: insets.top + 10 }]}
          >
            <Share2 size={14} color={colors.black} />
          </Pressable>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 10, paddingHorizontal: 12, marginTop: 10 }}
        >
          {(gallery.length > 0 ? gallery.slice(0, 3) : [null, null, null]).map((img, i) => (
            <View key={i} style={[styles.thumb, { width: thumbWidth, height: thumbWidth }]}>
              {imgSource(img) ? (
                <Image
                  source={imgSource(img)}
                  style={{ width: '100%', height: '100%' }}
                  resizeMode="cover"
                />
              ) : null}
            </View>
          ))}
        </ScrollView>

        <View style={styles.content}>
          <View style={styles.contentDivider} />

          <View style={styles.titleRow}>
            <T w="semibold" size={20} upper style={{ lineHeight: 23, maxWidth: 280, flex: 1 }}>
              {venue.name}
            </T>
          </View>

          <T w="medium" size={15} color={colors.purple} style={{ marginBottom: 8 }}>
            {venue.city}
          </T>

          {/* `models.Play` has no `opening_time` / `closing_time` columns, so the
              hours are deliberately not rendered here. */}
          <View style={{ height: 24 }} />

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8, paddingBottom: 4, marginBottom: 36 }}
          >
            <Pressable
              onPress={() =>
                Linking.openURL(
                  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(venue.venue_address ?? venue.city ?? '')}`,
                ).catch(() => {})
              }
              style={styles.actionBtn}
            >
              <MapPin size={16} color={colors.black} />
              <T w="medium" size={17} style={{ marginLeft: 8 }}>
                Directions
              </T>
            </Pressable>

            <Pressable onPress={callVenue} style={styles.actionBtn}>
              <Phone size={17} color={colors.black} />
              <T w="medium" size={17} style={{ marginLeft: 8 }}>
                Call
              </T>
            </Pressable>
          </ScrollView>

          <View style={{ marginBottom: 32 }}>
            <T w="semibold" size={20} style={{ marginBottom: 14 }}>
              Sport Available
            </T>
            <View style={{ gap: 12 }}>
              {venue.courts.map((court) => (
                <View key={court.id} style={styles.courtCard}>
                  <View style={styles.courtImage}>
                    <Image
                      source={imgSource(court.image_url || venue.landscape_image_url)}
                      style={{ width: '100%', height: '100%' }}
                      resizeMode="cover"
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <T w="semibold" size={16} upper style={{ lineHeight: 18 }}>
                      {court.name}
                    </T>
                    <T w="medium" size={12} color={colors.muted} style={{ marginTop: 2 }}>
                      {court.type}
                    </T>
                  </View>
                  <T w="bold" size={16}>
                    ₹{court.price}
                    <T w="medium" size={12} color={colors.muted}>
                      /hr
                    </T>
                  </T>
                </View>
              ))}
            </View>
          </View>

          {offer ? (
            <View style={{ marginBottom: 32 }}>
              <T w="semibold" size={20} style={{ marginBottom: 14 }}>
                Offers for you
              </T>
              <View style={styles.offerCard}>
                <T w="bold" size={15} color={colors.white}>
                  {offer.title}
                </T>
                <T w="regular" size={13} color="rgba(255,255,255,0.85)" style={{ marginTop: 4 }}>
                  {offer.description}
                </T>
              </View>
            </View>
          ) : null}

          <View style={{ marginBottom: 32 }}>
            <T w="semibold" size={20} style={{ marginBottom: 14 }}>
              Gallery
            </T>
            <View style={styles.galleryGrid}>
              {[0, 1, 2, 3].map((idx) => {
                const img = gallery[idx];
                return (
                  <View key={idx} style={styles.galleryBox}>
                    {img ? (
                      <Image
                        source={imgSource(img)}
                        style={{ width: '100%', height: '100%' }}
                        resizeMode="cover"
                      />
                    ) : (
                      <View style={{ flex: 1, backgroundColor: colors.purplePale }} />
                    )}
                  </View>
                );
              })}
            </View>
          </View>

          {venue.guide.facilities.length > 0 ? (
            <View style={{ marginBottom: 32 }}>
              <T w="semibold" size={20} style={{ marginBottom: 14 }}>
                Amenities Available
              </T>
              <View style={styles.facilitiesGrid}>
                {venue.guide.facilities.map((f) => (
                  <T key={f} w="medium" size={12} color={colors.black} style={{ width: '50%', marginBottom: 10 }}>
                    {f}
                  </T>
                ))}
              </View>
            </View>
          ) : null}

          <View style={{ marginBottom: 28 }}>
            <T w="semibold" size={20} style={{ marginBottom: 14 }}>
              More
            </T>
            <View style={{ gap: 14 }}>
              <Pressable onPress={() => setFaqOpen(true)} style={styles.moreBtn}>
                <T w="semibold" size={15}>
                  Frequently Asked Questions
                </T>
                <ChevronDown size={18} color={colors.muted} />
              </Pressable>
              <Pressable onPress={() => setTermsOpen(true)} style={styles.moreBtn}>
                <T w="semibold" size={15}>
                  Venue Terms &amp; Conditions
                </T>
                <ChevronDown size={18} color={colors.muted} />
              </Pressable>
            </View>
          </View>
        </View>
      </ScrollView>

      <View style={[styles.footer, { bottom: Math.max(insets.bottom, 12) + 10 }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <T w="semibold" size={18} upper>
            ₹{venue.price_starts_from}
          </T>
          <T w="medium" size={12} color={colors.muted} style={{ marginLeft: 5 }}>
            /hr onwards
          </T>
        </View>
        <Pressable
          onPress={book}
          style={({ pressed }) => [styles.bookBtn, pressed ? { transform: [{ scale: 0.97 }] } : null]}
        >
          <T w="medium" size={18} color={colors.white}>
            Book slots
          </T>
        </Pressable>
      </View>

      <Sheet visible={faqOpen} onClose={() => setFaqOpen(false)} title="Frequently Asked Questions">
        <View style={{ gap: 14 }}>
          {venue.faqs.map((faq, i) => (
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
      </Sheet>

      <Sheet visible={termsOpen} onClose={() => setTermsOpen(false)} title="Venue Terms & Conditions">
        <View style={styles.faqCard}>
          <T w="medium" size={14} color="#52525B" style={{ lineHeight: 22 }}>
            {venue.terms}
          </T>
        </View>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.white },
  hero: {
    width: '100%',
    height: 225,
    backgroundColor: colors.bgImage,
  },
  heroBtn: {
    position: 'absolute',
    top: 18,
    width: 31,
    height: 31,
    borderRadius: 16,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.soft,
  },
  thumb: {
    borderRadius: 15,
    backgroundColor: colors.purplePale,
    overflow: 'hidden',
  },
  content: {
    marginTop: 1,
    paddingHorizontal: 21,
    paddingTop: 40,
  },
  contentDivider: {
    position: 'absolute',
    top: 25,
    left: 0,
    right: 0,
    height: 0.5,
    backgroundColor: colors.border,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 6,
    gap: 10,
  },
  actionBtn: {
    height: 39,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
  },
  courtCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E4E4E7',
    backgroundColor: colors.white,
    ...shadow.soft,
  },
  courtImage: {
    width: 80,
    height: 60,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: colors.borderFaint,
  },
  offerCard: {
    height: 120,
    borderRadius: 8,
    backgroundColor: colors.purplePale,
    padding: 16,
    justifyContent: 'center',
  },
  galleryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  galleryBox: {
    width: (SCREEN_WIDTH - 54) / 2,
    height: 100,
    borderRadius: 13,
    backgroundColor: colors.purplePale,
    overflow: 'hidden',
  },
  facilitiesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: colors.bgImage,
    alignItems: 'center',
    justifyContent: 'center',
  },
  softDivider: { height: 1, backgroundColor: colors.borderFaint },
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
    width: 150,
    height: 51,
    borderRadius: 40,
    backgroundColor: colors.black,
    alignItems: 'center',
    justifyContent: 'center',
  },
  faqCard: {
    backgroundColor: colors.bgGray,
    borderRadius: 15,
    padding: 20,
  },
});
