import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { listAllVisibleScrapbookEntries, type ScrapbookEntry } from '@/db/repository';

const WAVE_HEIGHTS = [12, 26, 18, 30, 22, 28, 14, 30, 20, 24, 16, 26, 19, 28, 13];

export default function VoiceStoryReelScreen() {
  const router = useRouter();
  const [slides, setSlides] = useState<ScrapbookEntry[]>([]);
  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState<1 | 1.5>(1);
  const kenBurns = useRef(new Animated.Value(1)).current;

  const load = useCallback(async () => {
    const all = await listAllVisibleScrapbookEntries();
    const withAudio = all.filter((s) => Boolean(s.audioUri));
    const ordered = [...withAudio, ...all.filter((s) => !s.audioUri)].slice(0, 10);
    setSlides(ordered);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!playing || slides.length === 0) return;
    kenBurns.setValue(1);
    const duration = Math.round(4500 / speed);
    const anim = Animated.timing(kenBurns, {
      toValue: 1.09,
      duration,
      useNativeDriver: true,
    });
    anim.start();

    const timer = setTimeout(() => {
      setIdx((prev) => (prev + 1) % slides.length);
    }, duration);

    return () => {
      anim.stop();
      clearTimeout(timer);
    };
  }, [idx, playing, speed, slides.length, kenBurns]);

  const current = slides[idx];

  return (
    <View style={styles.root}>
      {current?.imageUri ? (
        <Animated.Image
          source={{ uri: current.imageUri }}
          style={[styles.bgImg, { transform: [{ scale: kenBurns }] }]}
          resizeMode="cover"
        />
      ) : (
        <View style={[styles.bgImg, { backgroundColor: '#1E293B', alignItems: 'center', justifyContent: 'center' }]}>
          <Text style={{ fontSize: 54 }}>🎬</Text>
        </View>
      )}
      <View style={styles.scrim} />

      <SafeAreaView style={styles.overlay} edges={['top', 'bottom']}>
        {/* Progress bars & header */}
        <View style={styles.top}>
          <View style={styles.progressRow}>
            {slides.map((s, i) => (
              <View key={s.id} style={styles.segTrack}>
                <View
                  style={[
                    styles.segFill,
                    { width: i < idx ? '100%' : i === idx ? '60%' : '0%' },
                  ]}
                />
              </View>
            ))}
          </View>
          <View style={styles.topRow}>
            <View style={styles.placePill}>
              <Text style={styles.placeText} numberOfLines={1}>
                {current ? `${current.title} • ${current.locationLabel || current.createdAt.slice(0, 10)}` : 'Story Reel'}
              </Text>
            </View>
            <Pressable onPress={() => router.back()} style={styles.closeBtn}>
              <Text style={{ color: '#FFF', fontSize: 15, fontWeight: '900' }}>✕</Text>
            </Pressable>
          </View>
        </View>

        {/* Tap left/right to navigate */}
        <View style={styles.tapZone}>
          <Pressable
            style={{ flex: 1 }}
            onPress={() => setIdx((prev) => (prev - 1 + Math.max(1, slides.length)) % Math.max(1, slides.length))}
          />
          <Pressable
            style={{ flex: 1 }}
            onPress={() => setIdx((prev) => (prev + 1) % Math.max(1, slides.length))}
          />
        </View>

        {/* Lower Voice-Over Overlay */}
        <View style={styles.bottom}>
          {current?.caption ? (
            <Text style={styles.caption}>&ldquo;{current.caption}&rdquo;</Text>
          ) : null}

          <View style={styles.voiceCard}>
            <Pressable onPress={() => setPlaying((p) => !p)} style={styles.playBtn}>
              <Text style={{ color: '#FFF', fontSize: 14, fontWeight: '900' }}>
                {playing ? '❚❚' : '▶'}
              </Text>
            </Pressable>
            <View style={styles.waveRow}>
              {WAVE_HEIGHTS.map((h, i) => (
                <View
                  key={i}
                  style={[
                    styles.waveBar,
                    {
                      height: playing && !muted ? h : Math.max(6, Math.round(h * 0.4)),
                      backgroundColor: i % 2 === 0 ? '#34D399' : '#FFFFFF',
                    },
                  ]}
                />
              ))}
            </View>
            <Text style={styles.durText}>
              {current?.audioDurationSec ? `0:${String(current.audioDurationSec).padStart(2, '0')}` : 'Reel'}
            </Text>
          </View>

          <View style={styles.controlsRow}>
            <Pressable onPress={() => setMuted((m) => !m)}>
              <Text style={styles.ctrlText}>{muted ? '🔇 Muted' : '🔊 Sound On'}</Text>
            </Pressable>
            <Pressable onPress={() => setSpeed((s) => (s === 1 ? 1.5 : 1))}>
              <Text style={styles.ctrlText}>{speed}x Speed</Text>
            </Pressable>
            <Text style={styles.ctrlText}>
              {slides.length > 0 ? `${idx + 1} / ${slides.length}` : '0 / 0'}
            </Text>
          </View>
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#020617' },
  bgImg: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(2, 6, 23, 0.32)' },
  overlay: { flex: 1, justifyContent: 'space-between', padding: 14 },
  top: { gap: 10 },
  progressRow: { flexDirection: 'row', gap: 4 },
  segTrack: { flex: 1, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.3)', overflow: 'hidden' },
  segFill: { height: 3, backgroundColor: '#34D399' },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  placePill: { flexShrink: 1, backgroundColor: 'rgba(0,0,0,0.48)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  placeText: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '800' },
  closeBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center' },
  tapZone: { flex: 1, flexDirection: 'row' },
  bottom: { gap: 10 },
  caption: { color: '#FFFFFF', fontSize: 14, fontStyle: 'italic', paddingHorizontal: 4, textShadowColor: 'rgba(0,0,0,0.7)', textShadowRadius: 6 },
  voiceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: 'rgba(15,23,42,0.72)',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    padding: 12,
  },
  playBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#10B981', alignItems: 'center', justifyContent: 'center' },
  waveRow: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 32 },
  waveBar: { width: 3, borderRadius: 2 },
  durText: { color: '#FFFFFF', fontSize: 11.5, fontWeight: '700' },
  controlsRow: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 6, paddingBottom: 4 },
  ctrlText: { color: 'rgba(255,255,255,0.9)', fontSize: 12, fontWeight: '700' },
});
