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
import { GlassSurface } from '@/components/GlassSurface';
import { LiquidBackdrop } from '@/components/LiquidBackdrop';
import { MarkupOverlay } from '@/components/MarkupCanvas';
import { TripTagModal } from '@/components/TripTagModal';
import { VoiceNoteRecorderCard } from '@/components/VoiceAudioBar';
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
  type MarkupDocument,
  type MarkupStroke,
  type MarkupTextSize,
  type MarkupTool,
} from '@/domain/markup';
import {
  appendPhotosToMediaList,
  parseScrapbookMediaList,
  removePhotoFromMediaList,
  serializeScrapbookMediaList,
  type ScrapbookPhotoItem,
} from '@/domain/scrapbookMedia';
import { VIBE_TAGS } from '@/domain/tripInsights';
import { detectCurrentLocation } from '@/services/location';
import {
  pickImageFromCamera,
  pickMultipleImagesFromGallery,
} from '@/services/media';
import { startVoiceDictation } from '@/services/voice';
import { useAppTheme } from '@/theme/ThemeProvider';
import { useResponsive } from '@/theme/responsive';
import { RADII } from '@/theme/tokens';

const MARKUP_COLORS = ['#FBBF24', '#34D399', '#FB7185', '#60A5FA', '#FFFFFF'];

const TOOLS: { id: MarkupTool; icon: string; label: string }[] = [
  { id: 'pen', icon: '✏️', label: 'Pen' },
  { id: 'highlighter', icon: '🖍️', label: 'Glow' },
  { id: 'arrow', icon: '↗️', label: 'Arrow' },
  { id: 'circle', icon: '⭕', label: 'Circle' },
  { id: 'text', icon: '🔤', label: 'Text' },
  { id: 'pin', icon: '📌', label: 'Pin' },
];

export default function MarkupStudioScreen() {
  const { palette, themeSpec } = useAppTheme();
  const useGlass = themeSpec.surface.useBlur;
  const { formMaxWidth, horizontalPadding, isShortScreen, isCompactPhone } =
    useResponsive();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();

  const [entry, setEntry] = useState<ScrapbookEntry | null>(null);
  const [trips, setTrips] = useState<Trip[]>([]);
  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [locationLabel, setLocationLabel] = useState('');
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [locationManualMode, setLocationManualMode] = useState(false);
  const [locatingGps, setLocatingGps] = useState(false);
  const [selectedTripId, setSelectedTripId] = useState<string | null>(null);
  const [mediaItems, setMediaItems] = useState<ScrapbookPhotoItem[]>([]);
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);
  const [audioUri, setAudioUri] = useState<string | null>(null);
  const [audioDurationSec, setAudioDurationSec] = useState<number | null>(null);
  const [isFavorite, setIsFavorite] = useState(false);
  const [vibeTag, setVibeTag] = useState<string | null>(null);
  const [addPhotoModalOpen, setAddPhotoModalOpen] = useState(false);

  const [doc, setDoc] = useState<MarkupDocument>(EMPTY_MARKUP_DOC);
  const [undoStack, setUndoStack] = useState<MarkupDocument[]>([]);
  const [redoStack, setRedoStack] = useState<MarkupDocument[]>([]);
  const [draftStroke, setDraftStroke] = useState<MarkupStroke | null>(null);
  const [tool, setTool] = useState<MarkupTool>('pen');
  const [color, setColor] = useState(MARKUP_COLORS[0]);
  const [canvasSize, setCanvasSize] = useState({ width: 320, height: 320 });

  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [modalKind, setModalKind] = useState<'pin' | 'text'>('pin');
  const [editingPinId, setEditingPinId] = useState<string | null>(null);
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  const [selectedTextId, setSelectedTextId] = useState<string | null>(null);
  const [textSize, setTextSize] = useState<MarkupTextSize>('md');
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
  const draggingTextIdRef = useRef<string | null>(null);
  const dragSnapshotRef = useRef<MarkupDocument | null>(null);
  const draftStrokeRef = useRef<MarkupStroke | null>(null);

  toolRef.current = tool;
  colorRef.current = color;
  canvasSizeRef.current = canvasSize;
  docRef.current = doc;
  selectedPinRef.current = selectedPinId;
  const selectedTextRef = useRef(selectedTextId);
  selectedTextRef.current = selectedTextId;

  const activeIdxRef = useRef(activePhotoIdx);
  activeIdxRef.current = activePhotoIdx;

  const commitDoc = (updater: (prev: MarkupDocument) => MarkupDocument) => {
    setDoc((prev) => {
      const next = updater(prev);
      setUndoStack((u) => [...u, prev]);
      setRedoStack([]);
      setMediaItems((items) =>
        items.map((item, idx) =>
          idx === activeIdxRef.current ? { ...item, markups: next } : item
        )
      );
      return next;
    });
  };

  useEffect(() => {
    if (!id) return;
    Promise.all([getScrapbookEntry(id), listTrips()]).then(([loaded, tripRows]) => {
      setTrips(tripRows);
      if (!loaded) return;
      const list = parseScrapbookMediaList(loaded);
      setEntry(loaded);
      setTitle(loaded.title);
      setCaption(loaded.caption ?? '');
      setLocationLabel(loaded.locationLabel ?? '');
      setLatitude(loaded.latitude ?? null);
      setLongitude(loaded.longitude ?? null);
      setSelectedTripId(loaded.tripId);
      setAudioUri(loaded.audioUri ?? null);
      setAudioDurationSec(loaded.audioDurationSec ?? null);
      setIsFavorite(loaded.isFavorite);
      setVibeTag(loaded.vibeTag ?? null);
      setMediaItems(list);
      setActivePhotoIdx(0);
      setDoc(list[0]?.markups ?? parseMarkupDocument(loaded.markupsJson));

      if (!loaded.locationLabel && loaded.latitude == null) {
        setLocatingGps(true);
        detectCurrentLocation().then((loc) => {
          setLocatingGps(false);
          if (loc.granted) {
            setLatitude(loc.latitude);
            setLongitude(loc.longitude);
            if (loc.label) setLocationLabel(loc.label);
            setLocationManualMode(false);
          } else {
            setLocationManualMode(true);
          }
        });
      }
    });
  }, [id]);

  const handleSelectPhoto = (nextIdx: number) => {
    if (nextIdx < 0 || nextIdx >= mediaItems.length || nextIdx === activePhotoIdx) return;
    const synced = mediaItems.map((item, idx) =>
      idx === activePhotoIdx ? { ...item, markups: doc } : item
    );
    setMediaItems(synced);
    setActivePhotoIdx(nextIdx);
    setDoc(synced[nextIdx].markups);
    setSelectedPinId(null);
    setUndoStack([]);
    setRedoStack([]);
  };

  const handleAddExtraPhotos = async (source: 'camera' | 'gallery') => {
    setAddPhotoModalOpen(false);
    try {
      const newUris =
        source === 'camera'
          ? await pickImageFromCamera().then((u) => (u ? [u] : []))
          : await pickMultipleImagesFromGallery(10);
      if (newUris.length === 0) return;
      const synced = mediaItems.map((item, idx) =>
        idx === activePhotoIdx ? { ...item, markups: doc } : item
      );
      const nextList = appendPhotosToMediaList(
        synced,
        newUris,
        (i) => createId(`ph${i}`)
      );
      setMediaItems(nextList);
      const targetIdx = synced.length;
      setActivePhotoIdx(targetIdx);
      setDoc(nextList[targetIdx].markups);
      setSelectedPinId(null);
      setUndoStack([]);
      setRedoStack([]);
    } catch (err) {
      setConfirmDialog({
        title: 'Photo Error',
        message: err instanceof Error ? err.message : 'Unable to attach extra photos.',
        hideCancel: true,
      });
    }
  };

  const handleRemoveCurrentPhoto = () => {
    if (mediaItems.length <= 1) return;
    const target = mediaItems[activePhotoIdx];
    const nextList = removePhotoFromMediaList(mediaItems, target.id);
    const nextIdx = Math.min(activePhotoIdx, nextList.length - 1);
    setMediaItems(nextList);
    setActivePhotoIdx(nextIdx);
    setDoc(nextList[nextIdx].markups);
    setSelectedPinId(null);
  };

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

          // Check near existing text item to drag/select
          const nearText = (docRef.current.texts ?? []).find(
            (t) => Math.abs(t.x - pt.x) < 0.14 && Math.abs(t.y - pt.y) < 0.09
          );
          if (nearText && (selectedTextRef.current === nearText.id || toolRef.current === 'text')) {
            draggingTextIdRef.current = nearText.id;
            dragSnapshotRef.current = docRef.current;
            setSelectedTextId(nearText.id);
            setSelectedPinId(null);
            return;
          }

          setSelectedPinId(null);
          setSelectedTextId(null);

          if (toolRef.current === 'pin' || toolRef.current === 'text') {
            setModalKind(toolRef.current === 'text' ? 'text' : 'pin');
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

          if (draggingTextIdRef.current) {
            const dragId = draggingTextIdRef.current;
            setDoc((prev) => ({
              ...prev,
              texts: (prev.texts ?? []).map((t) =>
                t.id === dragId ? { ...t, x: pt.x, y: pt.y } : t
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
          if (draggingPinIdRef.current || draggingTextIdRef.current) {
            const snapshot = dragSnapshotRef.current;
            draggingPinIdRef.current = null;
            draggingTextIdRef.current = null;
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
    const synced = mediaItems.map((item, idx) =>
      idx === activePhotoIdx ? { ...item, markups: doc } : item
    );
    const packed = serializeScrapbookMediaList(
      synced.length > 0
        ? synced
        : [{ id: 'cover', uri: entry.imageUri, markups: doc }]
    );
    await updateScrapbookEntry(entry.id, {
      title,
      caption,
      locationLabel,
      tripId: selectedTripId,
      imageUri: packed.imageUri,
      markupsJson: packed.markupsJson,
      mediaJson: packed.mediaJson,
      audioUri,
      audioDurationSec,
      isFavorite,
      vibeTag,
      latitude,
      longitude,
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
      <LiquidBackdrop />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior="padding"
        keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 16}
      >
        <View
          style={[
            styles.topBar,
            boundStyle,
            { paddingHorizontal: horizontalPadding },
          ]}
        >
          <Pressable onPress={() => router.back()}>
            <GlassSurface borderRadius={999} style={styles.pillBtn}>
              <Text style={[styles.pillBtnText, { color: palette.ink }]}>← Back</Text>
            </GlassSurface>
          </Pressable>

          <View style={styles.topActions}>
            <Pressable onPress={handleUndo}>
              <GlassSurface borderRadius={999} style={styles.pillBtn}>
                <Text style={[styles.pillBtnText, { color: palette.ink }]}>
                  {isCompactPhone ? '↩' : '↩'}
                </Text>
              </GlassSurface>
            </Pressable>
            <Pressable
              onPress={handleRedo}
              disabled={redoStack.length === 0}
              style={{ opacity: redoStack.length === 0 ? 0.45 : 1 }}
            >
              <GlassSurface borderRadius={999} style={styles.pillBtn}>
                <Text style={[styles.pillBtnText, { color: palette.ink }]}>↪</Text>
              </GlassSurface>
            </Pressable>
            <Pressable onPress={handleClearMarkups}>
              <GlassSurface borderRadius={999} style={styles.pillBtn}>
                <Text style={[styles.pillBtnText, { color: palette.danger }]}>Clear</Text>
              </GlassSurface>
            </Pressable>
            <Pressable onPress={handleDelete}>
              <GlassSurface
                borderRadius={999}
                style={[styles.pillBtn, { backgroundColor: palette.dangerSoft, borderColor: palette.danger }]}
              >
                <Text style={[styles.pillBtnText, { color: palette.danger }]}>🗑️</Text>
              </GlassSurface>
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
            {mediaItems[activePhotoIdx]?.uri || entry?.imageUri ? (
              <Image
                source={{ uri: mediaItems[activePhotoIdx]?.uri ?? entry?.imageUri }}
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
              onSelectPin={(pid) => {
                setSelectedPinId(pid);
                setSelectedTextId(null);
              }}
              selectedTextId={selectedTextId}
              onSelectText={(tid) => {
                setSelectedTextId(tid);
                setSelectedPinId(null);
              }}
            />

            {selectedPinId || selectedTextId ? (
              <View style={styles.pinBar}>
                <Text style={styles.pinBarHint}>
                  {selectedTextId ? 'Drag text or:' : 'Drag pin or:'}
                </Text>
                <Pressable
                  onPress={() => {
                    if (selectedTextId) {
                      const target = (doc.texts ?? []).find((t) => t.id === selectedTextId);
                      if (!target) return;
                      setModalKind('text');
                      setEditingPinId(target.id);
                      setPinText(target.text);
                      setTextSize(target.size);
                      setPinModalOpen(true);
                      return;
                    }
                    const target = doc.pins.find((p) => p.id === selectedPinId);
                    if (!target) return;
                    setModalKind('pin');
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
                    if (selectedTextId) {
                      const delId = selectedTextId;
                      setSelectedTextId(null);
                      commitDoc((prev) => ({
                        ...prev,
                        texts: (prev.texts ?? []).filter((t) => t.id !== delId),
                      }));
                      return;
                    }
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
          </View>

          {/* Docked Markup Toolbar BELOW Photo (100% Uncovered Image) */}
          <GlassSurface variant="card" borderRadius={16} style={styles.dockedToolbar}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.toolRow}
            >
              {TOOLS.map((t) => {
                const active = tool === t.id;
                return (
                  <Pressable
                    key={t.id}
                    onPress={() => setTool(t.id)}
                    style={[
                      styles.toolBtnDocked,
                      {
                        backgroundColor: active ? palette.accent : palette.tile,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.toolTextDocked,
                        { color: active ? palette.accentInk : palette.ink },
                      ]}
                    >
                      {t.icon} {t.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            <View style={styles.colorRowDocked}>
              {MARKUP_COLORS.map((c) => (
                <Pressable
                  key={c}
                  onPress={() => setColor(c)}
                  style={[
                    styles.swatch,
                    {
                      backgroundColor: c,
                      borderWidth: color === c ? 2.5 : 1,
                      borderColor: color === c ? palette.accent : palette.border,
                    },
                  ]}
                />
              ))}
              {tool === 'text' ? (
                <View style={styles.sizeRow}>
                  {(['sm', 'md', 'lg'] as MarkupTextSize[]).map((sz) => (
                    <Pressable
                      key={sz}
                      onPress={() => setTextSize(sz)}
                      style={[
                        styles.sizeChip,
                        {
                          backgroundColor: textSize === sz ? palette.accent : palette.tile,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: 10,
                          fontWeight: '800',
                          color: textSize === sz ? palette.accentInk : palette.ink,
                        }}
                      >
                        {sz.toUpperCase()}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </View>
          </GlassSurface>

          {/* Multi-Photo Filmstrip */}
          <View style={styles.filmstripSection}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filmstripRow}
            >
              {mediaItems.map((photo, idx) => {
                const active = idx === activePhotoIdx;
                return (
                  <Pressable
                    key={photo.id}
                    onPress={() => handleSelectPhoto(idx)}
                    style={[
                      styles.thumbItem,
                      {
                        borderColor: active ? palette.accent : palette.border,
                        borderWidth: active ? 2 : 1,
                        backgroundColor: palette.card,
                      },
                    ]}
                  >
                    <Image source={{ uri: photo.uri }} style={styles.thumbImg} resizeMode="cover" />
                    <Text style={styles.thumbNum}>#{idx + 1}</Text>
                  </Pressable>
                );
              })}

              <Pressable
                onPress={() => setAddPhotoModalOpen(true)}
                style={[
                  styles.addPhotoBtn,
                  {
                    backgroundColor: palette.accentSoft,
                    borderColor: palette.accent,
                  },
                ]}
              >
                <Text style={[styles.addPhotoText, { color: palette.accent }]}>
                  + Add{'\n'}Photos
                </Text>
              </Pressable>

              {mediaItems.length > 1 ? (
                <Pressable
                  onPress={handleRemoveCurrentPhoto}
                  style={[
                    styles.addPhotoBtn,
                    {
                      backgroundColor: palette.dangerSoft,
                      borderColor: palette.danger,
                    },
                  ]}
                >
                  <Text style={[styles.addPhotoText, { color: palette.danger }]}>
                    ✕ Del{'\n'}#{activePhotoIdx + 1}
                  </Text>
                </Pressable>
              ) : null}
            </ScrollView>
          </View>

          {/* Details & Shortcuts Panel */}
          <View style={styles.details}>
            <Pressable onPress={() => setTripModalOpen(true)}>
              <GlassSurface variant="card" borderRadius={14} style={styles.tripLinkRow}>
                <Text style={[styles.tripLinkLabel, { color: palette.sub }]}>
                  Tag to Trip
                </Text>
                <Text
                  style={[styles.tripLinkVal, { color: palette.accent }]}
                  numberOfLines={1}
                >
                  {linkedTrip ? `${linkedTrip.emoji} ${linkedTrip.title} ▾` : 'No Trip Linked ▾'}
                </Text>
              </GlassSurface>
            </Pressable>

            <GlassSurface variant="card" borderRadius={14} style={styles.inputWithMic}>
              <TextInput
                value={title}
                onChangeText={setTitle}
                placeholder="Title (e.g. Corner Coffee Bar)"
                placeholderTextColor={palette.muted}
                style={[styles.flexInput, { color: palette.ink }]}
              />
              <Pressable
                onPress={() =>
                  startVoiceDictation({
                    onTranscript: (txt) => setTitle(txt),
                    onError: (msg) =>
                      setConfirmDialog({
                        title: 'Voice Dictation',
                        message: msg,
                        hideCancel: true,
                      }),
                  })
                }
                style={[styles.micBadge, { backgroundColor: useGlass ? palette.glassStrong : palette.tile }]}
              >
                <Text style={styles.micGlyph}>🎙️</Text>
              </Pressable>
            </GlassSurface>

            <GlassSurface variant="card" borderRadius={14} style={styles.commentCard}>
              <View style={styles.commentHead}>
                <Text style={[styles.commentHeadLabel, { color: palette.sub }]}>
                  Notes / Comments (Type or Speak)
                </Text>
                <Pressable
                  onPress={() =>
                    startVoiceDictation({
                      onTranscript: (txt, isFinal) => {
                        if (!isFinal) return;
                        setCaption((prev) => (prev.trim() ? `${prev.trim()} ${txt}` : txt));
                      },
                      onError: (msg) =>
                        setConfirmDialog({
                          title: 'Voice Dictation',
                          message: msg,
                          hideCancel: true,
                        }),
                    })
                  }
                  style={[styles.dictateChip, { backgroundColor: palette.accentSoft }]}
                >
                  <Text style={[styles.dictateText, { color: palette.accent }]}>
                    🎙️ Dictate
                  </Text>
                </Pressable>
              </View>
              <TextInput
                value={caption}
                onChangeText={setCaption}
                placeholder="Write comments or tap 🎙️ Dictate..."
                placeholderTextColor={palette.muted}
                multiline
                style={[styles.commentInput, { color: palette.ink }]}
              />
            </GlassSurface>

            <VoiceNoteRecorderCard
              audioUri={audioUri}
              durationSec={audioDurationSec}
              onChange={(uri, dur) => {
                setAudioUri(uri);
                setAudioDurationSec(dur);
              }}
              onError={(msg) =>
                setConfirmDialog({
                  title: 'Voice Note',
                  message: msg,
                  hideCancel: true,
                })
              }
            />

            {/* Auto-GPS Location (Shows manual input only if denied or requested) */}
            <GlassSurface variant="card" borderRadius={14} style={styles.gpsBar}>
              <Text style={[styles.gpsText, { color: palette.ink }]} numberOfLines={1}>
                📍{' '}
                {locatingGps
                  ? 'Detecting location...'
                  : locationLabel
                  ? locationLabel
                  : 'Location unavailable'}
              </Text>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                <Pressable
                  onPress={async () => {
                    setLocatingGps(true);
                    const loc = await detectCurrentLocation();
                    setLocatingGps(false);
                    if (loc.granted) {
                      setLatitude(loc.latitude);
                      setLongitude(loc.longitude);
                      if (loc.label) setLocationLabel(loc.label);
                      setLocationManualMode(false);
                    } else {
                      setLocationManualMode(true);
                    }
                  }}
                  style={[styles.gpsBtn, { backgroundColor: palette.accentSoft }]}
                >
                  <Text style={[styles.gpsBtnText, { color: palette.accent }]}>
                    GPS
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setLocationManualMode((m) => !m)}
                  style={[styles.gpsBtn, { backgroundColor: useGlass ? palette.glassStrong : palette.tile }]}
                >
                  <Text style={[styles.gpsBtnText, { color: palette.sub }]}>
                    {locationManualMode ? 'Done' : 'Edit'}
                  </Text>
                </Pressable>
              </View>
            </GlassSurface>

            {locationManualMode ? (
              <TextInput
                value={locationLabel}
                onChangeText={setLocationLabel}
                placeholder="📍 Enter location manually (e.g. Indiranagar)"
                placeholderTextColor={palette.muted}
                style={[
                  styles.input,
                  { backgroundColor: palette.card, color: palette.ink, borderColor: palette.border },
                ]}
              />
            ) : null}

            {/* Favorite + Vibe Tags */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.vibePickerRow}
            >
              <Pressable
                onPress={() => setIsFavorite((f) => !f)}
                style={[
                  styles.vibePickerChip,
                  {
                    backgroundColor: isFavorite ? palette.warmSoft : palette.card,
                    borderColor: isFavorite ? palette.warm : palette.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.vibePickerText,
                    { color: isFavorite ? palette.warm : palette.ink },
                  ]}
                >
                  {isFavorite ? '★ Favorite' : '☆ Favorite'}
                </Text>
              </Pressable>
              {VIBE_TAGS.map((v) => {
                const active = vibeTag === v.id;
                return (
                  <Pressable
                    key={v.id}
                    onPress={() => setVibeTag((prev) => (prev === v.id ? null : v.id))}
                    style={[
                      styles.vibePickerChip,
                      {
                        backgroundColor: active ? palette.accentSoft : palette.card,
                        borderColor: active ? palette.accent : palette.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.vibePickerText,
                        { color: active ? palette.accent : palette.sub },
                      ]}
                    >
                      {v.emoji} {v.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <View style={styles.shortcutRow}>
              <Pressable
                onPress={async () => {
                  await persistChanges();
                  router.push({
                    pathname: '/reminder',
                    params: { targetType: 'scrapbook', targetId: id },
                  });
                }}
                style={{ flex: 1 }}
              >
                <GlassSurface variant="card" borderRadius={14} style={styles.shortcutBtn}>
                  <Text style={[styles.shortcutText, { color: palette.warm }]} numberOfLines={1}>
                    ⏰ Remind Me
                  </Text>
                </GlassSurface>
              </Pressable>

              <Pressable
                onPress={async () => {
                  await persistChanges();
                  router.push({
                    pathname: '/scrapbook/postcard',
                    params: { entryId: id, photoIdx: String(activePhotoIdx) },
                  });
                }}
                style={{ flex: 1 }}
              >
                <GlassSurface variant="card" borderRadius={14} style={styles.shortcutBtn}>
                  <Text style={[styles.shortcutText, { color: palette.accent }]} numberOfLines={1}>
                    📤 Share Postcard
                  </Text>
                </GlassSurface>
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
        <KeyboardAvoidingView style={styles.modalBackdrop} behavior="padding">
          <Pressable style={styles.modalBackdrop} onPress={() => setPinModalOpen(false)}>
          <Pressable
            style={[styles.modalCard, { backgroundColor: palette.card, borderColor: palette.border }]}
            onPress={(e) => e.stopPropagation()}
          >
            <Text style={[styles.modalTitle, { color: palette.ink }]}>
              {modalKind === 'text'
                ? editingPinId
                  ? 'Edit Photo Text 🔤'
                  : 'Add Text on Photo 🔤'
                : editingPinId
                ? 'Edit Text Pin 📌'
                : 'Add Text Pin 📌'}
            </Text>
            <TextInput
              value={pinText}
              onChangeText={setPinText}
              placeholder={modalKind === 'text' ? 'e.g. Manali 2026 ✨' : 'e.g. Best espresso!'}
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
                  if (modalKind === 'text') {
                    if (editingPinId) {
                      const targetId = editingPinId;
                      commitDoc((prev) => ({
                        ...prev,
                        texts: (prev.texts ?? []).map((t) =>
                          t.id === targetId
                            ? { ...t, text: pinText.trim(), color, size: textSize }
                            : t
                        ),
                      }));
                    } else {
                      const newId = createId('txt');
                      commitDoc((prev) => ({
                        ...prev,
                        texts: [
                          ...(prev.texts ?? []),
                          {
                            id: newId,
                            text: pinText.trim(),
                            x: pendingPinCoords.x,
                            y: pendingPinCoords.y,
                            color,
                            size: textSize,
                          },
                        ],
                      }));
                      setSelectedTextId(newId);
                    }
                  } else if (editingPinId) {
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
                {modalKind === 'text'
                  ? editingPinId
                    ? 'Save Text'
                    : 'Place Text'
                  : editingPinId
                  ? 'Save Pin'
                  : 'Drop Pin'}
              </Text>
            </Pressable>
          </Pressable>
        </Pressable>
        </KeyboardAvoidingView>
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

      {/* Add Extra Photos Modal */}
      <Modal
        visible={addPhotoModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setAddPhotoModalOpen(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setAddPhotoModalOpen(false)}>
          <Pressable
            style={[styles.modalCard, { backgroundColor: palette.card, borderColor: palette.border }]}
            onPress={(e) => e.stopPropagation()}
          >
            <Text style={[styles.modalTitle, { color: palette.ink }]}>
              Add More Photos
            </Text>
            <Pressable
              onPress={() => handleAddExtraPhotos('camera')}
              style={[styles.tripOpt, { backgroundColor: palette.tile }]}
            >
              <Text style={[styles.tripOptText, { color: palette.ink }]}>
                📸 Snap with Camera
              </Text>
            </Pressable>
            <Pressable
              onPress={() => handleAddExtraPhotos('gallery')}
              style={[styles.tripOpt, { backgroundColor: palette.accentSoft }]}
            >
              <Text style={[styles.tripOptText, { color: palette.accent }]}>
                🖼️ Pick Multiple from Gallery
              </Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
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
  pillBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12 },
  pillBtnText: { fontSize: 12, fontWeight: '700' },
  scrollBody: { flexGrow: 1, paddingBottom: 14, gap: 10 },
  canvasWrap: {
    flex: 1,
    borderRadius: 18,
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
  filmstripSection: { paddingVertical: 2 },
  filmstripRow: { gap: 8, alignItems: 'center' },
  thumbItem: {
    width: 56,
    height: 56,
    borderRadius: 12,
    overflow: 'hidden',
    position: 'relative',
  },
  thumbImg: { width: '100%', height: '100%' },
  thumbNum: {
    position: 'absolute',
    bottom: 2,
    right: 4,
    fontSize: 10,
    fontWeight: '900',
    color: '#FFFFFF',
    backgroundColor: 'rgba(0,0,0,0.65)',
    paddingHorizontal: 4,
    borderRadius: 4,
  },
  addPhotoBtn: {
    width: 58,
    height: 56,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  addPhotoText: { fontSize: 10, fontWeight: '800', textAlign: 'center' },
  inputWithMic: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  flexInput: { flex: 1, minWidth: 0, fontSize: 13, fontWeight: '600', paddingVertical: 4 },
  micBadge: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  micGlyph: { fontSize: 14 },
  commentCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    gap: 6,
  },
  commentHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  commentHeadLabel: { fontSize: 11, fontWeight: '700' },
  dictateChip: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: RADII.pill },
  dictateText: { fontSize: 11, fontWeight: '800' },
  commentInput: { fontSize: 13, fontWeight: '600', minHeight: 42, padding: 0 },
  vibePickerRow: { gap: 8, paddingVertical: 2 },
  vibePickerChip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  vibePickerText: { fontSize: 11.5, fontWeight: '800' },
  dockedToolbar: {
    marginHorizontal: 14,
    marginTop: 8,
    borderRadius: 16,
    borderWidth: 1,
    padding: 8,
    gap: 8,
  },
  toolBtnDocked: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10 },
  toolTextDocked: { fontSize: 11.5, fontWeight: '800' },
  colorRowDocked: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 2 },
  sizeRow: { flexDirection: 'row', gap: 4, marginLeft: 'auto' },
  sizeChip: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  gpsBar: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  gpsText: { flex: 1, minWidth: 0, fontSize: 12.5, fontWeight: '700' },
  gpsBtn: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: RADII.pill },
  gpsBtnText: { fontSize: 11, fontWeight: '800' },
});
