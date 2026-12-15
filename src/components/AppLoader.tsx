import React from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { useAppTheme } from '@/theme/ThemeProvider';
import { RADII } from '@/theme/tokens';

interface AppLoadingOverlayProps {
  visible: boolean;
  label?: string;
  sublabel?: string;
}

/** Branded modal spinner shown while saving snaps, exporting files, or syncing backups. */
export function AppLoadingOverlay({
  visible,
  label = 'Saving...',
  sublabel,
}: AppLoadingOverlayProps) {
  const { palette } = useAppTheme();
  if (!visible) return null;

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent>
      <View style={styles.backdrop}>
        <View
          style={[
            styles.card,
            { backgroundColor: palette.card, borderColor: palette.accent },
          ]}
        >
          <ActivityIndicator size="large" color={palette.accent} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[styles.title, { color: palette.ink }]}>{label}</Text>
            {sublabel ? (
              <Text style={[styles.sub, { color: palette.sub }]}>{sublabel}</Text>
            ) : null}
          </View>
        </View>
      </View>
    </Modal>
  );
}

/** Clean skeleton placeholder cards shown while initial paginated data loads. */
export function FeedSkeletonLoader({ count = 3 }: { count?: number }) {
  const { palette } = useAppTheme();

  return (
    <View style={styles.skeletonList}>
      {Array.from({ length: count }).map((_, idx) => (
        <View
          key={idx}
          style={[
            styles.skeletonCard,
            { backgroundColor: palette.card, borderColor: palette.border },
          ]}
        >
          <View style={[styles.skeletonThumb, { backgroundColor: palette.tile }]} />
          <View style={{ flex: 1, gap: 8 }}>
            <View style={[styles.skeletonLineLg, { backgroundColor: palette.tile }]} />
            <View style={[styles.skeletonLineSm, { backgroundColor: palette.tile }]} />
          </View>
        </View>
      ))}
    </View>
  );
}

interface LoadMoreFooterProps {
  loadedCount: number;
  totalCount: number;
  loadingMore: boolean;
  onLoadMore: () => void;
  itemNoun?: string;
}

/** Pagination footer pill showing loaded/total count and triggering next page fetch. */
export function LoadMoreFooter({
  loadedCount,
  totalCount,
  loadingMore,
  onLoadMore,
  itemNoun = 'memories',
}: LoadMoreFooterProps) {
  const { palette } = useAppTheme();
  if (totalCount <= loadedCount) return null;

  const remaining = totalCount - loadedCount;

  return (
    <View style={styles.footerWrap}>
      <Pressable
        onPress={onLoadMore}
        disabled={loadingMore}
        style={[
          styles.loadMoreBtn,
          { backgroundColor: palette.card, borderColor: palette.accent },
        ]}
      >
        {loadingMore ? (
          <ActivityIndicator size="small" color={palette.accent} />
        ) : (
          <Text style={[styles.loadMoreText, { color: palette.accent }]}>
            Showing {loadedCount} of {totalCount} {itemNoun} • Load {Math.min(24, remaining)} more ▾
          </Text>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.68)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 320,
    borderRadius: RADII.card,
    borderWidth: 1.5,
    padding: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  title: { fontSize: 14, fontWeight: '800' },
  sub: { fontSize: 11.5 },
  skeletonList: { gap: 10, paddingVertical: 8 },
  skeletonCard: {
    borderRadius: RADII.card,
    borderWidth: 1,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  skeletonThumb: { width: 58, height: 58, borderRadius: 14 },
  skeletonLineLg: { height: 13, borderRadius: 7, width: '72%' },
  skeletonLineSm: { height: 10, borderRadius: 6, width: '46%' },
  footerWrap: { paddingVertical: 14, alignItems: 'center' },
  loadMoreBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: RADII.pill,
    borderWidth: 1.5,
  },
  loadMoreText: { fontSize: 12, fontWeight: '800' },
});
