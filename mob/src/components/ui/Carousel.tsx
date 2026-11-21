import React, { useMemo, useRef, useState } from 'react';
import { Animated, Dimensions, StyleSheet } from 'react-native';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

interface CarouselProps<T> {
  data: T[];
  cardWidth: number;
  gap?: number;
  padding?: number;
  maxScale?: number;
  minScale?: number;
  minOpacity?: number;
  verticalPadding?: number;
  renderItem: (item: T, index: number) => React.ReactNode;
}

/**
 * Horizontal snap carousel that mirrors the mobile web behaviour:
 * centre card scales up, side cards shrink and fade, and the list loops
 * seamlessly by tripling the dataset when there are enough items.
 */
export function Carousel<T>({
  data,
  cardWidth,
  gap = 24,
  padding = 24,
  maxScale = 1.1,
  minScale = 1.0,
  minOpacity = 1,
  verticalPadding = 16,
  renderItem,
}: CarouselProps<T>) {
  const [scrollX] = useState(() => new Animated.Value(0));
  const scrollRef = useRef<any>(null);

  const looping = data.length >= 3;
  const items = useMemo(
    () => (looping ? [...data, ...data, ...data] : data),
    [data, looping],
  );
  const stride = cardWidth + gap;
  const loopWidth = stride * data.length;

  const offsets = useMemo(() => {
    return items.map((_, index) => {
      const cardCenter = index * stride + cardWidth / 2 + padding;
      return cardCenter - SCREEN_WIDTH / 2;
    });
  }, [items, stride, cardWidth, padding]);

  const onMomentumEnd = (event: any) => {
    if (!looping) return;
    const x = event.nativeEvent.contentOffset.x;
    if (x < loopWidth * 0.5) {
      scrollRef.current?.scrollTo({ x: x + loopWidth, animated: false });
    } else if (x > loopWidth * 1.5) {
      scrollRef.current?.scrollTo({ x: x - loopWidth, animated: false });
    }
  };

  return (
    <Animated.ScrollView
      ref={scrollRef as any}
      horizontal
      showsHorizontalScrollIndicator={false}
      snapToInterval={stride}
      decelerationRate="fast"
      scrollEventThrottle={16}
      contentOffset={{ x: looping ? loopWidth : 0, y: 0 }}
      onMomentumScrollEnd={onMomentumEnd}
      onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], {
        useNativeDriver: true,
      })}
      contentContainerStyle={{
        paddingHorizontal: padding,
        paddingVertical: verticalPadding,
        gap,
        alignItems: 'center',
      }}
      style={styles.scroll}
    >
      {items.map((item, index) => {
        const center = offsets[index] ?? 0;
        const inputRange = [center - stride, center, center + stride];
        const scale = scrollX.interpolate({
          inputRange,
          outputRange: [minScale, maxScale, minScale],
          extrapolate: 'clamp',
        });
        const opacity = scrollX.interpolate({
          inputRange,
          outputRange: [minOpacity, 1, minOpacity],
          extrapolate: 'clamp',
        });

        return (
          <Animated.View
            key={index}
            style={{
              transform: [{ scale }],
              opacity,
            }}
          >
            {renderItem(item, index)}
          </Animated.View>
        );
      })}
    </Animated.ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexGrow: 0,
  },
});
