import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { GlassSurface } from '@/components/GlassSurface';
import { formatAudioDuration } from '@/domain/scrapbookMedia';
import { normalizeNativeFileUri, persistRecordedAudioUri } from '@/services/media';
import { useAppTheme } from '@/theme/ThemeProvider';
import { RADII } from '@/theme/tokens';

/** Compact tap-to-play/pause pill rendered inside Masonry, Timeline, Film Grid, and Gallery cards. */
export function VoicePlayPill({
  audioUri,
  durationSec,
  variant = 'pill',
  onError,
}: {
  audioUri: string;
  durationSec?: number | null;
  variant?: 'pill' | 'bar' | 'mini';
  onError?: (message: string) => void;
}) {
  const { palette } = useAppTheme();
  const playableUri = normalizeNativeFileUri(audioUri);
  const player = useAudioPlayer(playableUri);
  const status = useAudioPlayerStatus(player);

  useEffect(() => {
    if (!playableUri) return;
    try {
      player.replace(playableUri);
    } catch {
      // Ignore if initial source matches
    }
  }, [playableUri, player]);

  const toggle = async () => {
    try {
      if (status.playing) {
        player.pause();
        return;
      }
      await setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
      });
      if (
        status.didJustFinish ||
        (status.duration > 0 && status.currentTime >= status.duration - 0.15)
      ) {
        await player.seekTo(0);
      }
      player.play();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Unable to play this voice note.');
    }
  };

  const displaySec = status.playing
    ? Math.floor(status.currentTime)
    : durationSec ?? (status.duration > 0 ? Math.round(status.duration) : 0);
  const progressPct =
    status.duration > 0 ? Math.min(100, Math.round((status.currentTime / status.duration) * 100)) : 0;

  if (variant === 'mini') {
    return (
      <Pressable
        onPress={(e) => {
          e.stopPropagation();
          toggle();
        }}
        hitSlop={6}
        style={[
          styles.miniBtn,
          { backgroundColor: status.playing ? palette.warm : palette.accent },
        ]}
      >
        <Text style={[styles.miniText, { color: palette.accentInk }]}>
          {status.playing ? '❚❚🎤' : '▶🎤'}
        </Text>
      </Pressable>
    );
  }

  if (variant === 'bar') {
    return (
      <Pressable
        onPress={(e) => {
          e.stopPropagation();
          toggle();
        }}
        style={[
          styles.barRow,
          { backgroundColor: palette.tile, borderColor: palette.border },
        ]}
      >
        <View
          style={[
            styles.barPlayCircle,
            { backgroundColor: status.playing ? palette.warm : palette.accent },
          ]}
        >
          <Text style={styles.barPlayGlyph}>{status.playing ? '❚❚' : '▶'}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <Text style={[styles.barWave, { color: palette.ink }]} numberOfLines={1}>
            {status.playing ? '🔊 Playing Voice Story...' : '▂▄▆▃▇▅ Voice Story • Tap to play'}
          </Text>
          <View style={[styles.progressTrack, { backgroundColor: palette.border }]}>
            <View
              style={[
                styles.progressFill,
                { backgroundColor: palette.accent, width: `${progressPct}%` },
              ]}
            />
          </View>
        </View>
        <Text style={[styles.barDur, { color: palette.sub }]}>
          {formatAudioDuration(displaySec)}
        </Text>
      </Pressable>
    );
  }

  return (
    <Pressable
      onPress={(e) => {
        e.stopPropagation();
        toggle();
      }}
      hitSlop={6}
      style={[
        styles.pillBtn,
        { backgroundColor: status.playing ? palette.warm : palette.accent },
      ]}
    >
      <Text style={[styles.pillText, { color: palette.accentInk }]}>
        {status.playing ? '❚❚' : '▶'} {formatAudioDuration(displaySec)}
      </Text>
    </Pressable>
  );
}

/** Record / Play / Re-record voice memo card rendered inside Markup Studio alongside typed notes. */
export function VoiceNoteRecorderCard({
  audioUri,
  durationSec,
  onChange,
  onError,
}: {
  audioUri: string | null;
  durationSec: number | null;
  onChange: (uri: string | null, durationSec: number | null) => void;
  onError: (message: string) => void;
}) {
  const { palette } = useAppTheme();
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recState = useAudioRecorderState(recorder);

  const startRecording = async () => {
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        onError('Microphone permission is required to record a voice note.');
        return;
      }
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });
      await recorder.prepareToRecordAsync();
      recorder.record();
    } catch (err) {
      onError(
        err instanceof Error ? err.message : 'Microphone recording is unavailable on this device.'
      );
    }
  };

  const stopRecording = async () => {
    try {
      const elapsedSec = Math.max(1, Math.round(recState.durationMillis / 1000));
      await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      const rawUri = recorder.uri;
      if (!rawUri) {
        onError('No audio captured. Please try recording again.');
        return;
      }
      const persisted = await persistRecordedAudioUri(rawUri);
      onChange(persisted, elapsedSec);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Unable to save recorded audio.');
    }
  };

  if (recState.isRecording) {
    const secs = Math.max(0, Math.floor(recState.durationMillis / 1000));
    return (
      <View
        style={[
          styles.recCard,
          { backgroundColor: palette.dangerSoft, borderColor: palette.danger },
        ]}
      >
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[styles.recTitle, { color: palette.danger }]}>
            ● Recording Voice Note... {formatAudioDuration(secs)}
          </Text>
          <Text style={[styles.recSub, { color: palette.sub }]} numberOfLines={1}>
            Speak naturally — tap Stop when finished
          </Text>
        </View>
        <Pressable
          onPress={stopRecording}
          style={[styles.recActionBtn, { backgroundColor: palette.danger }]}
        >
          <Text style={styles.recActionWhite}>■ Stop</Text>
        </Pressable>
      </View>
    );
  }

  if (audioUri) {
    return (
      <GlassSurface variant="card" borderRadius={16} style={styles.recCard}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <VoicePlayPill
            audioUri={audioUri}
            durationSec={durationSec}
            variant="bar"
            onError={onError}
          />
        </View>
        <Pressable
          onPress={startRecording}
          style={[styles.smallChip, { backgroundColor: palette.tile }]}
        >
          <Text style={[styles.smallChipText, { color: palette.ink }]}>Re-rec</Text>
        </Pressable>
        <Pressable
          onPress={() => onChange(null, null)}
          style={[styles.smallChip, { backgroundColor: palette.dangerSoft }]}
        >
          <Text style={[styles.smallChipText, { color: palette.danger }]}>✕</Text>
        </Pressable>
      </GlassSurface>
    );
  }

  return (
    <GlassSurface variant="card" borderRadius={16} style={styles.recCard}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[styles.recTitle, { color: palette.ink }]}>
          🎤 Add Voice Note (Optional)
        </Text>
        <Text style={[styles.recSub, { color: palette.sub }]} numberOfLines={1}>
          Keep an audio memory alongside typed comments
        </Text>
      </View>
      <Pressable
        onPress={startRecording}
        style={[styles.recActionBtn, { backgroundColor: palette.accentSoft }]}
      >
        <Text style={[styles.recActionAccent, { color: palette.accent }]}>● Record</Text>
      </Pressable>
    </GlassSurface>
  );
}

const styles = StyleSheet.create({
  pillBtn: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: RADII.pill,
  },
  pillText: { fontSize: 10, fontWeight: '900' },
  miniBtn: {
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 6,
  },
  miniText: { fontSize: 10, fontWeight: '900' },
  barRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
  },
  barPlayCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  barPlayGlyph: { color: '#FFFFFF', fontSize: 10, fontWeight: '900' },
  barWave: { fontSize: 11, fontWeight: '700' },
  progressTrack: { height: 4, borderRadius: 999, overflow: 'hidden', width: '100%' },
  progressFill: { height: '100%', borderRadius: 999 },
  barDur: { fontSize: 11, fontWeight: '800', fontVariant: ['tabular-nums'] },
  recCard: {
    borderRadius: RADII.tile,
    borderWidth: 1,
    padding: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  recTitle: { fontSize: 12, fontWeight: '800' },
  recSub: { fontSize: 11, marginTop: 1 },
  recActionBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADII.pill,
    flexShrink: 0,
  },
  recActionWhite: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  recActionAccent: { fontSize: 11, fontWeight: '800' },
  smallChip: {
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    flexShrink: 0,
  },
  smallChipText: { fontSize: 11, fontWeight: '800' },
});
