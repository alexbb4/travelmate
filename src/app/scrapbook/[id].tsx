import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ConfirmDialog, type ConfirmDialogState } from '@/components/ConfirmDialog';
import { MarkupOverlay } from '@/components/MarkupCanvas';
import { TripTagModal } from '@/components/TripTagModal';
import {
  createId,
  deleteScrapbookEntry,
  getScrapbookEntry,
  listTrips,
  updateScrapbookEntry,
  type ScrapbookEntry,
  type Trip,
} from '@/db/repository';
import {
  EMPTY_MARKUP_DOC,
  parseMarkupDocument,
  serializeMarkupDocument,
  type MarkupDocument,
  type MarkupStroke,
  type MarkupTool,
} from '@/domain/markup';
import { useAppTheme } from '@/theme/ThemeProvider';
import { useResponsive } from '@/theme/responsive';
import { RADII } from '@/theme/tokens';

const MARKUP_COLORS = ['#FBBF24', '#34D399', '#FB7185', '#60A5FA', '#FFFFFF'];

const TOOLS: { id: MarkupTool; icon: string; label: string }[] = [
  { id: 'pen', icon: '✏️', label: 'Pen' },
  { id: 'highlighter', icon: '🖍️', label: 'Glow' },
  { id: 'arrow', icon: '↗️', label: 'Arrow' },
  { id: 'circle', icon: '⭕', label: 'Circle' },
  { id: 'pin', icon: '📌', label: 'Pin' },
];

export default function MarkupStudioScreen() {
  const { palette } = useAppTheme();
  const { formMaxWidth, horizontalPadding, isShortScreen, isCompactPhone } =
    useResponsive();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();

  const [entry, setEntry] = useState<ScrapbookEntry | null>(null);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [locationLabel, setLocationLabel] = useState('');
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);

  const [doc, setDoc] = useState<MarkupDocument>(EMPTY_MARKUP_DOC);
  const [undoStack, setUndoStack] = useState<MarkupDocument[]>([]);
  const [redoStack, setRedoStack] = useState<MarkupDocument[]>([]);
  const [draftStroke, setDraftStroke] = useState<MarkupStroke | null>(null);
  const [tool, setTool] = useState<MarkupTool>('pen');
  const [color, setColor] = useState(MARKUP_COLORS[0]);
  const [canvasSize, setCanvasSize] = useState({ width: 320, height: 320 });

  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [editingPinId, setEditingPinId] = useState<string | null>(null);
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  const [pendingPinCoords, setPendingPinCoords] = useState({ x: 0.4, y: 0.4 });
  const [pinText, setPinText] = useState('');
  const [tripModalOpen, setTripModalOpen] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);

  const toolRef = useRef(tool);
  const colorRef = useRef(color);
  const canvasSizeRef = useRef(canvasSize);
  const docRef = useRef(doc);
  const selectedPinRef = useRef(selectedPinId);
  const draggingPinIdRef = useRef<string | null>(null);
  const dragSnapshotRef = useRef<MarkupDocument | null>(null);
  const draftStrokeRef = useRef<MarkupStroke | null>(null);

  toolRef.current = tool;
  colorRef.current = color;
  canvasSizeRef.current = canvasSize;
  docRef.current = doc;
  selectedPinRef.current = selectedPinId;

  const commitDoc = (updater: (prev: MarkupDocument) => MarkupDocument) => {
    setDoc((prev) => {
      const next = updater(prev);
      setUndoStack((u) => [...u, prev]);
      setRedoStack([]);
      return next;
    });
  };

  useEffect(() => {
    if (!id) return;
    Promise.all([getScrapbookEntry(id), listTrips()]).then(([loaded, tripRows]) => {
      setTrips(tripRows);
      if (!loaded) return;
      setEntry(loaded);
      setTitle(loaded.title);
      setCaption(loaded.caption ?? '');
      setLocationLabel(loaded.locationLabel ?? '');
      setSelectedTripId(loaded.tripId);
      setDoc(parseMarkupDocument(loaded.markupsJson));
    });
  }, [id]);

  const toNorm = (lx: number, ly: number) => {
    const { width, height } = canvasSizeRef.current;
    return {
      x: Math.max(0, Math.min(1, lx / Math.max(1, width))),
      y: Math.max(0, Math.min(1, ly / Math.max(1, height))),
    };
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (evt) => {
          const { locationX, locationY } = evt.nativeEvent;
          const pt = toNorm(locationX, locationY);

          // If touching near an existing pin (or dragging the selected pin), reposition it
          const nearPin = docRef.current.pins.find(
            (p) => Math.abs(p.x - pt.x) < 0.12 && Math.abs(p.y - pt.y) < 0.09
          );
          if (nearPin && (selectedPinRef.current === nearPin.id || toolRef.current === 'pin')) {
            draggingPinIdRef.current = nearPin.id;
            dragSnapshotRef.current = docRef.current;
            setSelectedPinId(nearPin.id);
            return;
          }

          setSelectedPinId(null);

          if (toolRef.current === 'pin') {
            setEditingPinId(null);
            setPendingPinCoords(pt);
            setPinText('');
            setPinModalOpen(true);
            return;
          }
          const stroke: MarkupStroke = {
            id: createId('stk'),
            kind: toolRef.current,
            color: colorRef.current,
            width: 4,
            points: [pt],
          };
          draftStrokeRef.current = stroke;
          setDraftStroke(stroke);
        },
        onPanResponderMove: (evt) => {
          const { locationX, locationY } = evt.nativeEvent;
          const pt = toNorm(locationX, locationY);

          if (draggingPinIdRef.current) {
            const dragId = draggingPinIdRef.current;
            setDoc((prev) => ({
              ...prev,
              pins: prev.pins.map((p) =>
                p.id === dragId ? { ...p, x: pt.x, y: pt.y } : p
              ),
            }));
            return;
          }

          if (!draftStrokeRef.current) return;
          const current = draftStrokeRef.current;
          const updated: MarkupStroke =
            current.kind === 'arrow' || current.kind === 'circle'
              ? { ...current, points: [current.points[0], pt] }
              : { ...current, points: [...current.points, pt] };
          draftStrokeRef.current = updated;
          setDraftStroke(updated);
        },
        onPanResponderRelease: () => {
          if (draggingPinIdRef.current) {
            const snapshot = dragSnapshotRef.current;
            draggingPinIdRef.current = null;
            dragSnapshotRef.current = null;
            if (snapshot) {
              setUndoStack((u) => [...u, snapshot]);
              setRedoStack([]);
            }
            return;
          }

          const finished = draftStrokeRef.current;
          draftStrokeRef.current = null;
          setDraftStroke(null);
          if (!finished) return;
          commitDoc((prev) => ({
            ...prev,
            strokes: [...prev.strokes, finished],
          }));
        },
      }),
    []
  );

  const handleUndo = () => {
    if (undoStack.length > 0) {
      const previous = undoStack[undoStack.length - 1];
      setUndoStack((u) => u.slice(0, -1));
      setRedoStack((r) => [...r, doc]);
      setDoc(previous);
      setSelectedPinId(null);
      return;
    }
    setDoc((prev) => {
      if (prev.strokes.length > 0) {
        setRedoStack((r) => [...r, prev]);
        return { ...prev, strokes: prev.strokes.slice(0, -1) };
      }
      if (prev.pins.length > 0) {
        setRedoStack((r) => [...r, prev]);
        return { ...prev, pins: prev.pins.slice(0, -1) };
      }
      return prev;
    });
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u, doc]);
    setDoc(next);
  };

  const handleClearMarkups = () => {
    if (doc.strokes.length === 0 && doc.pins.length === 0) return;
    setConfirmDialog({
      title: 'Clear All Markups?',
      message: 'Remove all strokes and pins from this photo?',
      confirmLabel: 'Clear All',
      destructive: true,
      onConfirm: () => {
        setSelectedPinId(null);
        commitDoc(() => EMPTY_MARKUP_DOC);
      },
    });
  };

  const persistChanges = async () => {
    if (!entry) return;
    await updateScrapbookEntry(entry.id, {
      title,
      caption,
      locationLabel,
      tripId: selectedTripId,
      markupsJson: serializeMarkupDocument(doc),
    });
  };

  const handleSave = async () => {
    await persistChanges();
    router.back();
  };

  const handleDelete = () => {
    if (!entry) return;
    setConfirmDialog({
      title: 'Delete Snap?',
      message: 'This photo entry will be removed from your Scrapbook.',
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: async () => {
        await deleteScrapbookEntry(entry.id);
        router.replace('/(tabs)');
      },
    });
  };

  const linkedTrip = trips.find((t) => t.id === selectedTripId);
  const boundStyle = {
    width: '100%' as const,
    maxWidth: formMaxWidth + 60,
    alignSelf: 'center' as const,
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.bg }]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View
          style={[
            styles.topBar,
            boundStyle,
            { paddingHorizontal: horizontalPadding },
          ]}
        >
          <Pressable
            onPress={() => router.back()}
            style={[styles.pillBtn, { backgroundColor: palette.tile }]}
          >
            <Text style={[styles.pillBtnText, { color: palette.ink }]}>← Back</Text>
          </Pressable>

          <View style={styles.topActions}>
            <Pressable
              onPress={handleUndo}
              style={[styles.pillBtn, { backgroundColor: palette.tile }]}
            >
              <Text style={[styles.pillBtnText, { color: palette.ink }]}>
                {isCompactPhone ? '↩' : '↩'}
              </Text>
            </Pressable>
            <Pressable
              onPress={handleRedo}
              disabled={redoStack.length === 0}
              style={[
                styles.pillBtn,
                { backgroundColor: palette.tile, opacity: redoStack.length === 0 ? 0.45 : 1 },
              ]}
            >
              <Text style={[styles.pillBtnText, { color: palette.ink }]}>↪</Text>
            </Pressable>
            <Pressable
              onPress={handleClearMarkups}
              style={[styles.pillBtn, { backgroundColor: palette.tile }]}
            >
              <Text style={[styles.pillBtnText, { color: palette.danger }]}>Clear</Text>
            </Pressable>
            <Pressable
              onPress={handleDelete}
              style={[styles.pillBtn, { backgroundColor: palette.dangerSoft }]}
            >
              <Text style={[styles.pillBtnText, { color: palette.danger }]}>🗑️</Text>
            </Pressable>
            <Pressable
              onPress={handleSave}
              style={[styles.pillBtn, { backgroundColor: palette.accent }]}
            >
              <Text style={[styles.pillBtnText, { color: palette.accentInk }]}>Save</Text>
            </Pressable>
          </View>
        </View>

        <ScrollView
          contentContainerStyle={[
            styles.scrollBody,
            boundStyle,
            { paddingHorizontal: horizontalPadding },
          ]}
          keyboardShouldPersistTaps="handled"
        >
          {/* Interactive Photo Markup Canvas */}
          <View
            style={[
              styles.canvasWrap,
              { minHeight: isShortScreen ? 210 : 280 },
            ]}
            onLayout={(e) => {
              const { width, height } = e.nativeEvent.layout;
              setCanvasSize({ width, height });
            }}
            {...panResponder.panHandlers}
          >
            {entry ? (
              <Image
                source={{ uri: entry.imageUri }}
                style={styles.canvasImage}
                resizeMode="contain"
              />
            ) : null}
            <MarkupOverlay
              doc={doc}
              width={canvasSize.width}
              height={canvasSize.height}
              draftStroke={draftStroke}
              selectedPinId={selectedPinId}
              onSelectPin={(pid) => setSelectedPinId(pid)}
            />

            {selectedPinId ? (
              <View style={styles.pinBar}>
                <Text style={styles.pinBarHint}>Drag pin or:</Text>
                <Pressable
                  onPress={() => {
                    const target = doc.pins.find((p) => p.id === selectedPinId);
                    if (!target) return;
                    setEditingPinId(target.id);
                    setPinText(target.text);
                    setPinModalOpen(true);
                  }}
                  style={[styles.pinBarBtn, { backgroundColor: palette.accent }]}
                >
                  <Text style={[styles.pinBarBtnText, { color: palette.accentInk }]}>
                    ✏️ Edit
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    const delId = selectedPinId;
                    setSelectedPinId(null);
                    commitDoc((prev) => ({
                      ...prev,
                      pins: prev.pins.filter((p) => p.id !== delId),
                    }));
                  }}
                  style={[styles.pinBarBtn, { backgroundColor: palette.danger }]}
                >
                  <Text style={[styles.pinBarBtnText, { color: '#FFFFFF' }]}>✕ Del</Text>
                </Pressable>
              </View>
            ) : null}

            {/* Floating Markup Toolbar */}
            <View style={styles.toolbar}>
              <View style={styles.toolRow}>
                {TOOLS.map((t) => {
                  const active = tool === t.id;
                  return (
                    <Pressable
                      key={t.id}
                      onPress={() => setTool(t.id)}
                      style={[
                        styles.toolBtn,
                        active && { backgroundColor: palette.accent },
                      ]}
                    >
                      <Text
                        style={[
                          styles.toolText,
                          { color: active ? palette.accentInk : '#FFFFFF' },
                        ]}
                      >
                        {t.icon}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <View style={styles.colorRow}>
                {MARKUP_COLORS.map((c) => (
                  <Pressable
                    key={c}
                    onPress={() => setColor(c)}
                    style={[
                      styles.swatch,
                      {
                        backgroundColor: c,
                        borderWidth: color === c ? 2.5 : 0,
                        borderColor: '#FFFFFF',
                      },
                    ]}
                  />
                ))}
              </View>
            </View>
          </View>

          {/* Details & Shortcuts Panel */}
          <View style={styles.details}>
            <Pressable
              onPress={() => setTripModalOpen(true)}
              style={[
                styles.tripLinkRow,
                { backgroundColor: palette.card, borderColor: palette.border },
              ]}
            >
              <Text style={[styles.tripLinkLabel, { color: palette.sub }]}>
                Tag to Trip
              </Text>
              <Text
                style={[styles.tripLinkVal, { color: palette.accent }]}
                numberOfLines={1}
              >
                {linkedTrip ? `${linkedTrip.emoji} ${linkedTrip.title} ▾` : 'Everyday (None) ▾'}
              </Text>
            </Pressable>

            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="Title (e.g. Corner Coffee Bar)"
              placeholderTextColor={palette.muted}
              style={[
                styles.input,
                { backgroundColor: palette.card, color: palette.ink, borderColor: palette.border },
              ]}
            />
            <TextInput
              value={caption}
              onChangeText={setCaption}
              placeholder="Add notes or comments..."
              placeholderTextColor={palette.muted}
              style={[
                styles.input,
                { backgroundColor: palette.card, color: palette.ink, borderColor: palette.border },
              ]}
            />
            <TextInput
              value={locationLabel}
              onChangeText={setLocationLabel}
              placeholder="📍 Location (optional, e.g. Indiranagar)"
              placeholderTextColor={palette.muted}
              style={[
                styles.input,
                { backgroundColor: palette.card, color: palette.ink, borderColor: palette.border },
              ]}
            />

            <View style={styles.shortcutRow}>
              <Pressable
                onPress={async () => {
                  await persistChanges();
                  router.push({
                    pathname: '/reminder',
                    params: { targetType: 'scrapbook', targetId: id },
                  });
                }}
                style={[
                  styles.shortcutBtn,
                  { backgroundColor: palette.card, borderColor: palette.border },
                ]}
              >
                <Text style={[styles.shortcutText, { color: palette.warm }]} numberOfLines={1}>
                  ⏰ Remind Me
                </Text>
              </Pressable>

              <Pressable
                onPress={async () => {
                  await persistChanges();
                  router.push({
                    pathname: '/scrapbook/postcard',
                    params: { entryId: id },
                  });
                }}
                style={[
                  styles.shortcutBtn,
                  { backgroundColor: palette.card, borderColor: palette.border },
                ]}
              >
                <Text style={[styles.shortcutText, { color: palette.accent }]} numberOfLines={1}>
                  📤 Share Postcard
                </Text>
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Pin Text Modal */}
      <Modal
        visible={pinModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setPinModalOpen(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setPinModalOpen(false)}>
          <Pressable
            style={[styles.modalCard, { backgroundColor: palette.card, borderColor: palette.border }]}
            onPress={(e) => e.stopPropagation()}
          >
            <Text style={[styles.modalTitle, { color: palette.ink }]}>
              {editingPinId ? 'Edit Text Pin 📌' : 'Add Text Pin 📌'}
            </Text>
            <TextInput
              value={pinText}
              onChangeText={setPinText}
              placeholder="e.g. Best espresso!"
              placeholderTextColor={palette.muted}
              autoFocus
              style={[
                styles.input,
                { backgroundColor: palette.tile, color: palette.ink, borderColor: palette.border },
              ]}
            />
            <Pressable
              onPress={() => {
                if (pinText.trim()) {
                  if (editingPinId) {
                    const targetId = editingPinId;
                    commitDoc((prev) => ({
                      ...prev,
                      pins: prev.pins.map((p) =>
                        p.id === targetId ? { ...p, text: pinText.trim() } : p
                      ),
                    }));
                  } else {
                    const newPinId = createId('pin');
                    commitDoc((prev) => ({
                      ...prev,
                      pins: [
                        ...prev.pins,
                        {
                          id: newPinId,
                          text: pinText.trim(),
                          x: pendingPinCoords.x,
                          y: pendingPinCoords.y,
                          color: '#FBBF24',
                        },
                      ],
                    }));
                    setSelectedPinId(newPinId);
                  }
                }
                setEditingPinId(null);
                setPinModalOpen(false);
              }}
              style={[styles.modalBtn, { backgroundColor: palette.accent }]}
            >
              <Text style={[styles.modalBtnText, { color: palette.accentInk }]}>
                {editingPinId ? 'Save Pin' : 'Drop Pin'}
              </Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Link Trip Modal */}
      <TripTagModal
        visible={tripModalOpen}
        trips={trips}
        selectedTripId={selectedTripId}
        entryTitle={title.trim() || entry?.title}
        onClose={() => setTripModalOpen(false)}
        onSelect={async (nextTripId) => {
          setSelectedTripId(nextTripId);
          setTripModalOpen(false);
          if (entry) {
            await updateScrapbookEntry(entry.id, { tripId: nextTripId });
          }
        }}
      />

      <ConfirmDialog dialog={confirmDialog} onClose={() => setConfirmDialog(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  topBar: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topActions: { flexDirection: 'row', gap: 6 },
  pillBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: RADII.pill },
  pillBtnText: { fontSize: 12, fontWeight: '800' },
  scrollBody: { flexGrow: 1, paddingBottom: 14, gap: 10 },
  canvasWrap: {
    flex: 1,
    borderRadius: RADII.card,
    overflow: 'hidden',
    backgroundColor: '#141413',
  },
  canvasImage: { width: '100%', height: '100%' },
  toolbar: {
    position: 'absolute',
    bottom: 10,
    left: 10,
    right: 10,
    backgroundColor: 'rgba(0,0,0,0.78)',
    borderRadius: 18,
    paddingHorizontal: 10,
    paddingVertical: 8,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  toolRow: { flexDirection: 'row', gap: 4 },
  toolBtn: { paddingHorizontal: 8, paddingVertical: 5, borderRadius: 10 },
  toolText: { fontSize: 14 },
  colorRow: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  swatch: { width: 18, height: 18, borderRadius: 9 },
  pinBar: {
    position: 'absolute',
    top: 10,
    left: 10,
    backgroundColor: 'rgba(0,0,0,0.85)',
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pinBarHint: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  pinBarBtn: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  pinBarBtnText: { fontSize: 11, fontWeight: '800' },
  details: { gap: 8 },
  input: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    fontWeight: '600',
  },
  shortcutRow: { flexDirection: 'row', gap: 8 },
  shortcutBtn: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 10,
    alignItems: 'center',
  },
  shortcutText: { fontSize: 12, fontWeight: '800' },
  tripLinkRow: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  tripLinkLabel: { fontSize: 12, fontWeight: '700' },
  tripLinkVal: { fontSize: 12, fontWeight: '800' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    borderRadius: RADII.card,
    borderWidth: 1,
    padding: 18,
    gap: 12,
  },
  modalTitle: { fontSize: 16, fontWeight: '800' },
  modalBtn: { paddingVertical: 12, borderRadius: RADII.tile, alignItems: 'center' },
  modalBtnText: { fontSize: 13, fontWeight: '800' },
  tripOpt: { padding: 12, borderRadius: 12, marginBottom: 8 },
  tripOptText: { fontSize: 13, fontWeight: '700' },
});
