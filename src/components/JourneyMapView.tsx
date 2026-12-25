import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useColorScheme,
  useWindowDimensions,
  View,
} from 'react-native';
import DateTimePicker, {
  DateTimePickerAndroid,
} from '@react-native-community/datetimepicker';
import { File, Paths } from 'expo-file-system';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, Line, Path, Pattern, Rect } from 'react-native-svg';
import { WebView } from 'react-native-webview';

import { GlassSurface } from '@/components/GlassSurface';
import { MonthCalendar } from '@/components/MonthCalendar';
import { ScrapbookViewSwitcher } from '@/components/ScrapbookViewSwitcher';
import { listMapEntriesPage, type ScrapbookEntry } from '@/db/repository';
import type { ScrapbookViewMode } from '@/domain/scrapbookTimeline';
import {
  buildMapPathSummary,
  clusterScreenPoints,
  getPresetDateRange,
  type MapDatePreset,
  type MapStop,
} from '@/domain/mapPath';
import { parseScrapbookMediaList } from '@/domain/scrapbookMedia';
import { VIBE_TAGS, toLocalDateKey } from '@/domain/tripInsights';
import {
  computeTripTileList,
  countCachedMapTiles,
  downloadMapTilesForStops,
  getMapTilesBaseUri,
} from '@/services/mapTiles';
import { useAppTheme } from '@/theme/ThemeProvider';
import { RADII } from '@/theme/tokens';

interface JourneyMapViewProps {
  tripId?: string;
  favoritesOnly?: boolean;
  vibeFilter?: string | null;
  searchQuery?: string;
  refreshNonce?: number;
  viewMode?: ScrapbookViewMode;
  onChangeViewMode?: (next: ScrapbookViewMode) => void;
  onOpenEntry: (entry: ScrapbookEntry) => void;
}

const MAP_PAGE_SIZE = 30;

const PRESET_CHIPS: { id: MapDatePreset; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: '7d', label: '7D' },
  { id: '1m', label: '1M' },
  { id: '1y', label: '1Y' },
  { id: 'all', label: 'All' },
  { id: 'custom', label: 'Custom' },
];

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

type SavedMapViewState = {
  filterKey: string;
  focusedEntryId: string | null;
  viewport: { lat: number; lon: number; zoom: number } | null;
};

const savedMapViewState: SavedMapViewState = {
  filterKey: '',
  focusedEntryId: null,
  viewport: null,
};

function getVibeEmoji(vibeTag: string | null): string {
  return VIBE_TAGS.find((v) => v.id === vibeTag)?.emoji ?? '📷';
}

function getFirstSnapPhotoUri(entry: ScrapbookEntry): string {
  const media = parseScrapbookMediaList(entry);
  return media[0]?.uri || entry.imageUri || '';
}

function buildLeafletHtml(
  stops: MapStop<ScrapbookEntry>[],
  activeIdx: number,
  isDark: boolean,
  initialView: { lat: number; lon: number; zoom: number } | null,
  cachedTileBaseUri: string | null
): string {
  const osmTileUrl = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  const esriTileUrl =
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}';

  const serializedStops = stops.map((s, idx) => ({
    id: s.entry.id,
    idx,
    lat: s.latitude,
    lon: s.longitude,
    title: s.entry.title.slice(0, 18),
    time: s.adaptiveTimeLabel,
    emoji: getVibeEmoji(s.entry.vibeTag),
    imageUri: getFirstSnapPhotoUri(s.entry),
    gap: s.gapFromPrevLabel,
  }));

  return `<!DOCTYPE html>
<html>
<head>
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
<style>
  html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; background: ${
    isDark ? '#0B0F17' : '#F1F5F9'
  }; font-family: -apple-system, BlinkMacSystemFont, sans-serif; }
  ${
    isDark
      ? '.leaflet-tile-pane { filter: invert(92%) hue-rotate(180deg) brightness(95%) contrast(90%); }'
      : ''
  }
  .story-pin { position: relative; display: flex; flex-direction: column; align-items: center; gap: 3px; cursor: pointer; }
  .story-pin-active { position: relative; display: flex; flex-direction: column; align-items: center; cursor: pointer; }
  .jump-float { position: relative; z-index: 3; display: flex; flex-direction: column; align-items: center; gap: 4px; animation: tmPinBounce 0.65s ease-in-out 3 forwards; }
  @keyframes tmPinBounce {
    0%, 100% { transform: translateY(0px); }
    50% { transform: translateY(-10px); }
  }
  .pin-teardrop { width: 48px; height: 48px; border-radius: 50% 50% 50% 4px; transform: rotate(-45deg); padding: 3px; background: linear-gradient(135deg,#F59E0B,#10B981); box-shadow: 0 8px 22px rgba(245,158,11,0.55); display: flex; align-items: center; justify-content: center; margin-bottom: 5px; }
  .pin-teardrop.idle { width: 36px; height: 36px; padding: 2.5px; background: linear-gradient(135deg,#10B981,#38BDF8); box-shadow: 0 4px 12px rgba(0,0,0,0.45); margin-bottom: 3px; }
  .pin-teardrop-inner { width: 100%; height: 100%; border-radius: 50%; transform: rotate(45deg); overflow: hidden; background: #0F172A; border: 2px solid #0B0F17; display: flex; align-items: center; justify-content: center; font-size: 16px; position: relative; }
  .pin-teardrop.idle .pin-teardrop-inner { border-width: 1.5px; font-size: 13px; }
  .pin-photo { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; z-index: 2; background: #0F172A; }
  .light-beam { position: relative; z-index: 1; width: 38px; height: 26px; margin-top: -2px; margin-bottom: -7px; background: linear-gradient(to top, rgba(245,158,11,0.34), rgba(16,185,129,0.03)); clip-path: polygon(30% 100%, 70% 100%, 100% 0%, 0% 0%); pointer-events: none; }
  .ground-anchor { position: relative; z-index: 2; width: 22px; height: 22px; display: flex; align-items: center; justify-content: center; pointer-events: none; }
  .ground-dot { position: relative; z-index: 4; width: 14px; height: 10px; border-radius: 999px; background: #10B981; border: 2px solid #F59E0B; box-shadow: 0 0 14px rgba(245,158,11,0.88); }
  .ground-static-halo { position: absolute; width: 38px; height: 20px; border-radius: 999px; border: 1px solid rgba(245,158,11,0.45); background: rgba(16,185,129,0.12); pointer-events: none; }
  .ground-ripple { position: absolute; width: 46px; height: 24px; border-radius: 999px; border: 1.5px solid rgba(16,185,129,0.72); animation: tmGroundRipple 0.85s cubic-bezier(0.22,1,0.36,1) 3 forwards; pointer-events: none; }
  .ground-ripple-2 { position: absolute; width: 64px; height: 34px; border-radius: 999px; border: 1px solid rgba(245,158,11,0.55); animation: tmGroundRipple 0.85s cubic-bezier(0.22,1,0.36,1) 0.18s 3 forwards; pointer-events: none; }
  .ground-ripple-3 { position: absolute; width: 82px; height: 42px; border-radius: 999px; border: 1px solid rgba(56,189,248,0.38); animation: tmGroundRipple 0.85s cubic-bezier(0.22,1,0.36,1) 0.36s 3 forwards; pointer-events: none; }
  @keyframes tmGroundRipple {
    0% { transform: scale(0.45); opacity: 0.95; }
    100% { transform: scale(1.32); opacity: 0; }
  }
  .story-ring { position: relative; z-index: 2; width: 34px; height: 34px; border-radius: 17px; padding: 2px; background: linear-gradient(135deg,#10B981,#38BDF8); box-shadow: 0 4px 12px rgba(0,0,0,0.45); }
  .story-inner { width: 100%; height: 100%; border-radius: 15px; background: #0F172A; border: 1.5px solid #0B0F17; display: flex; align-items: center; justify-content: center; font-size: 14px; overflow: hidden; position: relative; }
  .story-callout { background: linear-gradient(135deg,#F59E0B,#D97706); color: #0B0F17; font-size: 9.5px; font-weight: 900; padding: 3px 9px; border-radius: 999px; white-space: nowrap; box-shadow: 0 4px 12px rgba(0,0,0,0.45); letter-spacing: 0.2px; margin-bottom: 4px; }
  .story-pill { position: relative; z-index: 2; background: rgba(15,23,42,0.88); border: 1px solid rgba(52,211,153,0.4); padding: 2px 7px; border-radius: 999px; text-align: center; white-space: nowrap; }
  .story-pill.active { border-color: rgba(245,158,11,0.85); box-shadow: 0 4px 12px rgba(245,158,11,0.35); }
  .story-t { font-size: 10px; font-weight: 800; color: #F8FAFC; }
  .story-tm { font-size: 8.5px; font-weight: 700; color: #6EE7B7; }
  .story-pill.active .story-tm { color: #FCD34D; }
  .gap-pill { background: rgba(11,15,23,0.92); border: 1px solid rgba(251,191,36,0.5); color: #FCD34D; padding: 2px 7px; border-radius: 999px; font-size: 9px; font-weight: 800; white-space: nowrap; }
  .cluster-pill { background: linear-gradient(135deg,#059669,#0284C7); border: 2px solid #ECFDF5; color: #FFF; padding: 5px 10px; border-radius: 999px; font-size: 10.5px; font-weight: 900; white-space: nowrap; box-shadow: 0 6px 14px rgba(0,0,0,0.45); cursor: pointer; }
</style>
</head>
<body>
<div id="map"></div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
  function postToHost(payload) {
    var raw = JSON.stringify(payload);
    if (window.ReactNativeWebView) {
      window.ReactNativeWebView.postMessage(raw);
    } else if (window.parent && window.parent !== window) {
      window.parent.postMessage(raw, '*');
    }
  }
  try {
    if (typeof L === 'undefined') {
      postToHost({ type: 'offline' });
    } else {
      var stops = ${JSON.stringify(serializedStops)};
      var activeIdx = ${activeIdx};
      var map = L.map('map', { zoomControl: false, attributionControl: false });
      var osmTiles = L.tileLayer('${osmTileUrl}', { maxZoom: 19 });
      var esriTiles = L.tileLayer('${esriTileUrl}', { maxZoom: 19 });
      var cachedBase = ${JSON.stringify(cachedTileBaseUri)};
      var localTiles = cachedBase ? L.tileLayer(cachedBase + '/{z}/{x}/{y}.png', { maxZoom: 15 }) : null;
      var osmErrCount = 0;
      var esriErrCount = 0;
      var localErrCount = 0;
      var usingFallback = false;
      var usingLocal = false;

      osmTiles.on('tileerror', function() {
        osmErrCount++;
        if (osmErrCount >= 4 && !usingFallback) {
          usingFallback = true;
          map.removeLayer(osmTiles);
          esriTiles.addTo(map);
        }
      });
      esriTiles.on('tileerror', function() {
        esriErrCount++;
        if (esriErrCount >= 4) {
          if (localTiles && !usingLocal) {
            usingLocal = true;
            map.removeLayer(esriTiles);
            localTiles.addTo(map);
          } else {
            postToHost({ type: 'offline' });
          }
        }
      });
      if (localTiles) {
        localTiles.on('tileerror', function() {
          localErrCount++;
          if (localErrCount >= 6) {
            postToHost({ type: 'offline' });
          }
        });
      }
      osmTiles.addTo(map);

      if (stops.length > 0) {
        var latlngs = stops.map(function(s) { return [s.lat, s.lon]; });
        if (latlngs.length > 1) {
          L.polyline(latlngs, { color: '#0D47A1', weight: 6.5, opacity: 0.32, lineCap: 'round', lineJoin: 'round' }).addTo(map);
          L.polyline(latlngs, { color: '#4285F4', weight: 4, opacity: 0.96, lineCap: 'round', lineJoin: 'round' }).addTo(map);
        }
        var markerLayer = L.layerGroup().addTo(map);

        function renderDeclutteredPins() {
          markerLayer.clearLayers();
          var clusters = [];
          var tSq = 54 * 54;
          stops.forEach(function(s, i) {
            var pt = map.latLngToContainerPoint([s.lat, s.lon]);
            if (i === activeIdx) {
              clusters.push({ x: pt.x, y: pt.y, items: [{ s: s, i: i }] });
              return;
            }
            var matched = null;
            for (var c = 0; c < clusters.length; c++) {
              if (clusters[c].items.length === 1 && clusters[c].items[0].i === activeIdx) continue;
              var dx = pt.x - clusters[c].x;
              var dy = pt.y - clusters[c].y;
              if (dx * dx + dy * dy <= tSq) {
                matched = clusters[c];
                break;
              }
            }
            if (matched) {
              var n = matched.items.length;
              matched.x = (matched.x * n + pt.x) / (n + 1);
              matched.y = (matched.y * n + pt.y) / (n + 1);
              matched.items.push({ s: s, i: i });
            } else {
              clusters.push({ x: pt.x, y: pt.y, items: [{ s: s, i: i }] });
            }
          });

          var occupiedPts = clusters.map(function(cl) {
            return { x: cl.x, y: cl.y, rx: cl.items.length > 1 ? 68 : 62, ry: cl.items.length > 1 ? 30 : 52 };
          });

          stops.forEach(function(s, i) {
            if (i > 0 && s.gap) {
              var prev = stops[i - 1];
              var p1 = map.latLngToContainerPoint([prev.lat, prev.lon]);
              var p2 = map.latLngToContainerPoint([s.lat, s.lon]);
              if (Math.hypot(p2.x - p1.x, p2.y - p1.y) > 120) {
                var midX = (p1.x + p2.x) / 2;
                var midY = (p1.y + p2.y) / 2;
                var collides = false;
                for (var o = 0; o < occupiedPts.length; o++) {
                  var box = occupiedPts[o];
                  if (Math.abs(midX - box.x) < box.rx + 26 && Math.abs(midY - box.y) < box.ry + 10) {
                    collides = true;
                    break;
                  }
                }
                if (collides) return;
                var midLat = (prev.lat + s.lat) / 2;
                var midLon = (prev.lon + s.lon) / 2;
                occupiedPts.push({ x: midX, y: midY, rx: 40, ry: 14 });
                L.marker([midLat, midLon], {
                  interactive: false,
                  icon: L.divIcon({
                    className: '',
                    html: '<div class="gap-pill">⏳ ' + s.gap + '</div>',
                    iconSize: [70, 20],
                    iconAnchor: [35, 10]
                  })
                }).addTo(markerLayer);
              }
            }
          });

          clusters.forEach(function(cl) {
            if (cl.items.length > 1) {
              var avgLat = cl.items.reduce(function(acc, it) { return acc + it.s.lat; }, 0) / cl.items.length;
              var avgLon = cl.items.reduce(function(acc, it) { return acc + it.s.lon; }, 0) / cl.items.length;
              var clusterMarker = L.marker([avgLat, avgLon], {
                icon: L.divIcon({
                  className: '',
                  html: '<div class="cluster-pill">📍 ' + cl.items.length + ' stops</div>',
                  iconSize: [86, 28],
                  iconAnchor: [43, 14]
                })
              }).addTo(markerLayer);
              clusterMarker.on('click', function() {
                var b = cl.items.map(function(it) { return [it.s.lat, it.s.lon]; });
                map.fitBounds(b, { padding: [60, 60], maxZoom: 16 });
              });
              return;
            }
            var item = cl.items[0];
            var s = item.s;
            var i = item.i;
            var isActive = i === activeIdx;
            var innerContent = s.imageUri
              ? '<img class="pin-photo" src="' + s.imageUri.replace(/"/g, '&quot;') + '" onerror="this.style.display=\\'none\\';var e=this.nextElementSibling;if(e)e.style.display=\\'flex\\';" /><span style="display:none;align-items:center;justify-content:center;width:100%;height:100%;">' + s.emoji + '</span>'
              : s.emoji;
            var html = isActive
              ? '<div class="story-pin-active">' +
                  '<div class="jump-float">' +
                    '<div class="story-callout">Tap pin to open ›</div>' +
                    '<div class="pin-teardrop"><div class="pin-teardrop-inner">' + innerContent + '</div></div>' +
                    '<div class="story-pill active"><div class="story-t">${escapeHtml('__T__')}</div><div class="story-tm">${escapeHtml('__TM__')}</div></div>' +
                  '</div>' +
                  '<div class="light-beam"></div>' +
                  '<div class="ground-anchor"><div class="ground-static-halo"></div><div class="ground-ripple"></div><div class="ground-ripple-2"></div><div class="ground-ripple-3"></div><div class="ground-dot"></div></div>' +
                '</div>'
              : '<div class="story-pin">' +
                  '<div class="pin-teardrop idle"><div class="pin-teardrop-inner">' + innerContent + '</div></div>' +
                  '<div class="story-pill"><div class="story-t">${escapeHtml('__T__')}</div><div class="story-tm">${escapeHtml('__TM__')}</div></div>' +
                '</div>';
            html = html.replace('__T__', s.title).replace('__TM__', s.time);
            var marker = L.marker([s.lat, s.lon], {
              zIndexOffset: isActive ? 1000 : 0,
              icon: L.divIcon({
                className: '',
                html: html,
                iconSize: isActive ? [134, 150] : [110, 74],
                iconAnchor: isActive ? [67, 139] : [55, 38]
              })
            }).addTo(markerLayer);
            marker.on('click', function() {
              postToHost({ type: 'open', id: s.id, idx: i });
            });
          });
        }

        var initialView = ${JSON.stringify(initialView)};
        if (initialView && typeof initialView.lat === 'number' && typeof initialView.lon === 'number') {
          map.setView([initialView.lat, initialView.lon], initialView.zoom || 14);
        } else if (latlngs.length === 1) {
          map.setView(latlngs[0], 14);
        } else {
          map.fitBounds(latlngs, { paddingTopLeft: [44, 112], paddingBottomRight: [44, 188] });
        }
        renderDeclutteredPins();
        map.on('moveend', function() {
          renderDeclutteredPins();
          var c = map.getCenter();
          postToHost({ type: 'viewport', lat: c.lat, lon: c.lng, zoom: map.getZoom() });
        });

        function handleHostMessage(ev) {
          try {
            var data = typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data;
            if (data && data.type === 'focusStop' && typeof data.idx === 'number') {
              var target = stops[data.idx];
              if (!target) return;
              activeIdx = data.idx;
              var targetZoom = Math.max(map.getZoom(), 14);
              var dist = map.getCenter().distanceTo([target.lat, target.lon]);
              if (dist > 20 || map.getZoom() < 14) {
                map.flyTo([target.lat, target.lon], targetZoom, { duration: 0.45 });
              } else {
                renderDeclutteredPins();
              }
            }
          } catch (err) {}
        }
        window.addEventListener('message', handleHostMessage);
        document.addEventListener('message', handleHostMessage);
      } else {
        map.setView([10.85, 76.27], 6);
      }
    }
  } catch (e) {
    postToHost({ type: 'offline' });
  }
</script>
</body>
</html>`;
}

export function JourneyMapView({
  tripId = 'all',
  favoritesOnly = false,
  vibeFilter = null,
  searchQuery = '',
  refreshNonce = 0,
  viewMode = 'map',
  onChangeViewMode,
  onOpenEntry,
}: JourneyMapViewProps) {
  const { palette, themeMode, themeSpec } = useAppTheme();
  const insets = useSafeAreaInsets();
  const systemScheme = useColorScheme();
  const { width: winWidth, height: winHeight } = useWindowDimensions();
  const isDark = themeMode === 'dark' || (themeMode === 'system' && systemScheme === 'dark');
  const isLiquid = Boolean(themeSpec.surface.liquidGlass);
  const isFloatingDock = themeSpec.chrome.dockMode === 'floating-overlay';
  const [canvasLayout, setCanvasLayout] = useState({ width: 0, height: 0 });

  const [preset, setPreset] = useState<MapDatePreset>('all');
  const [customFrom, setCustomFrom] = useState<Date>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    d.setHours(0, 0, 0, 0);
    return d;
  });
  const [customTo, setCustomTo] = useState<Date>(() => {
    const d = new Date();
    d.setHours(23, 59, 59, 999);
    return d;
  });
  const [mapEntries, setMapEntries] = useState<ScrapbookEntry[]>([]);
  const [totalGpsStops, setTotalGpsStops] = useState(0);
  const [missingGpsCount, setMissingGpsCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [activeStopIdx, setActiveStopIdx] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [offlineMode, setOfflineMode] = useState(false);
  const [tileModalOpen, setTileModalOpen] = useState(false);
  const [tileDownloading, setTileDownloading] = useState(false);
  const [tileProgress, setTileProgress] = useState<{ done: number; total: number } | null>(null);
  const [cachedTileCount, setCachedTileCount] = useState(0);
  const [stopsExpanded, setStopsExpanded] = useState(false);
  const [replayActive, setReplayActive] = useState(false);
  const [replayPlaying, setReplayPlaying] = useState(false);
  const [replaySpeed, setReplaySpeed] = useState<1 | 2>(1);
  const [presetMenuOpen, setPresetMenuOpen] = useState(false);
  const [customPickerOpen, setCustomPickerOpen] = useState(false);
  const [draftFrom, setDraftFrom] = useState<Date>(() => new Date(customFrom));
  const [draftTo, setDraftTo] = useState<Date>(() => new Date(customTo));
  const [draftStartKey, setDraftStartKey] = useState<string>(() => toLocalDateKey(customFrom));
  const [draftEndKey, setDraftEndKey] = useState<string>(() => toLocalDateKey(customTo));
  const [editingTimeWhich, setEditingTimeWhich] = useState<'from' | 'to' | null>(null);
  const [iosPickerTarget, setIosPickerTarget] = useState<{
    which: 'from' | 'to';
    mode: 'date' | 'time';
  } | null>(null);

  const scrubberRef = useRef<any>(null);
  const iframeRef = useRef<any>(null);
  const webViewRef = useRef<any>(null);
  const bounceAnim = useRef(new Animated.Value(0)).current;

  const { fromMs, toMs } = useMemo(() => {
    if (preset === 'custom') {
      return { fromMs: customFrom.getTime(), toMs: customTo.getTime() };
    }
    const { fromDate, toDate } = getPresetDateRange(preset);
    return {
      fromMs: fromDate ? fromDate.getTime() : null,
      toMs: toDate ? toDate.getTime() : null,
    };
  }, [preset, customFrom, customTo]);

  const fromIso = fromMs !== null ? new Date(fromMs).toISOString() : null;
  const toIso = toMs !== null ? new Date(toMs).toISOString() : null;
  const filterKey = `${tripId}|${favoritesOnly}|${vibeFilter ?? ''}|${searchQuery}|${preset}|${fromIso ?? ''}|${toIso ?? ''}`;

  const fetchFirstMapPage = useCallback(async () => {
    const isFilterChange = savedMapViewState.filterKey !== filterKey;
    if (isFilterChange) {
      savedMapViewState.filterKey = filterKey;
      savedMapViewState.focusedEntryId = null;
      savedMapViewState.viewport = null;
      setActiveStopIdx(null);
    }
    if (isFilterChange || mapEntries.length === 0) {
      setLoading(true);
    }
    try {
      const res = await listMapEntriesPage({
        limit: MAP_PAGE_SIZE,
        offset: 0,
        tripId,
        favoritesOnly,
        vibeTag: vibeFilter,
        search: searchQuery,
        fromIso,
        toIso,
      });
      setMapEntries(res.items);
      setTotalGpsStops(res.totalGpsStops);
      setMissingGpsCount(res.missingGpsCount);
      if (isFilterChange || !savedMapViewState.focusedEntryId) {
        setActiveStopIdx(null);
      } else {
        const nextStops = buildMapPathSummary(res.items, { fromMs, toMs }).stops;
        const matchIdx = nextStops.findIndex(
          (st) => st.entry.id === savedMapViewState.focusedEntryId
        );
        setActiveStopIdx(matchIdx >= 0 ? matchIdx : null);
      }
    } finally {
      setLoading(false);
    }
  }, [tripId, favoritesOnly, vibeFilter, searchQuery, fromIso, toIso, filterKey, fromMs, toMs, refreshNonce]);

  useEffect(() => {
    fetchFirstMapPage();
  }, [fetchFirstMapPage]);

  const handleLoadMoreStops = async () => {
    if (loadingMore || mapEntries.length >= totalGpsStops) return;
    setLoadingMore(true);
    try {
      const res = await listMapEntriesPage({
        limit: MAP_PAGE_SIZE,
        offset: mapEntries.length,
        tripId,
        favoritesOnly,
        vibeTag: vibeFilter,
        search: searchQuery,
        fromIso,
        toIso,
      });
      setMapEntries((prev) => [...prev, ...res.items]);
      setTotalGpsStops(res.totalGpsStops);
      setMissingGpsCount(res.missingGpsCount);
    } finally {
      setLoadingMore(false);
    }
  };

  const summary = useMemo(
    () => buildMapPathSummary(mapEntries, { fromMs, toMs }),
    [mapEntries, fromMs, toMs]
  );
  const effectiveMissingGps = Math.max(missingGpsCount, summary.missingGpsCount);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onWebMsg = (event: MessageEvent) => {
      if (typeof event.data !== 'string') return;
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === 'offline') {
          setOfflineMode(true);
        } else if (msg.type === 'viewport' && typeof msg.lat === 'number' && typeof msg.lon === 'number') {
          savedMapViewState.viewport = {
            lat: msg.lat,
            lon: msg.lon,
            zoom: typeof msg.zoom === 'number' ? msg.zoom : 14,
          };
        } else if (msg.type === 'open' && typeof msg.idx === 'number') {
          const target = summary.stops[msg.idx];
          if (target) {
            savedMapViewState.focusedEntryId = target.entry.id;
            setActiveStopIdx(msg.idx);
            onOpenEntry(target.entry);
          }
        }
      } catch {
        // Ignore unrelated window messages
      }
    };
    window.addEventListener('message', onWebMsg);
    return () => window.removeEventListener('message', onWebMsg);
  });

  const safeActiveIdx =
    activeStopIdx !== null && summary.stops.length > 0
      ? Math.min(activeStopIdx, summary.stops.length - 1)
      : -1;

  useEffect(() => {
    const activeStop = safeActiveIdx >= 0 ? summary.stops[safeActiveIdx] : undefined;
    if (activeStop) {
      savedMapViewState.focusedEntryId = activeStop.entry.id;
    }
  }, [safeActiveIdx, summary.stops]);

  useEffect(() => {
    if (!playing || summary.stops.length <= 1) return;
    const timer = setInterval(() => {
      setActiveStopIdx((prev) => {
        const next = ((prev ?? -1) + 1) % summary.stops.length;
        scrubberRef.current?.scrollTo({ x: Math.max(0, next * 160 - 40), animated: true });
        return next;
      });
    }, 1800);
    return () => clearInterval(timer);
  }, [playing, summary.stops.length]);

  const openCustomRangeModal = () => {
    setDraftFrom(new Date(customFrom));
    setDraftTo(new Date(customTo));
    setDraftStartKey(toLocalDateKey(customFrom));
    setDraftEndKey(toLocalDateKey(customTo));
    setEditingTimeWhich(null);
    setIosPickerTarget(null);
    setCustomPickerOpen(true);
  };

  const applyTapTimePart = (which: 'from' | 'to', hour24: number, minute: number) => {
    if (which === 'from') {
      const next = new Date(draftFrom);
      next.setHours(hour24, minute, 0, 0);
      setDraftFrom(next);
      if (next.getTime() > draftTo.getTime()) setDraftTo(new Date(next));
    } else {
      const next = new Date(draftTo);
      next.setHours(hour24, minute, 59, 999);
      setDraftTo(next);
      if (next.getTime() < draftFrom.getTime()) setDraftFrom(new Date(next));
    }
  };

  const applyCustomDatePart = (which: 'from' | 'to', picked: Date) => {
    if (which === 'from') {
      const nextFrom = new Date(draftFrom);
      nextFrom.setFullYear(picked.getFullYear(), picked.getMonth(), picked.getDate());
      setDraftFrom(nextFrom);
      if (nextFrom.getTime() > draftTo.getTime()) {
        const nextTo = new Date(nextFrom);
        nextTo.setHours(23, 59, 59, 999);
        setDraftTo(nextTo);
      }
    } else {
      const nextTo = new Date(draftTo);
      nextTo.setFullYear(picked.getFullYear(), picked.getMonth(), picked.getDate());
      setDraftTo(nextTo);
      if (nextTo.getTime() < draftFrom.getTime()) {
        const nextFrom = new Date(nextTo);
        nextFrom.setHours(0, 0, 0, 0);
        setDraftFrom(nextFrom);
      }
    }
  };

  const applyCustomTimePart = (which: 'from' | 'to', picked: Date) => {
    if (which === 'from') {
      const nextFrom = new Date(draftFrom);
      nextFrom.setHours(picked.getHours(), picked.getMinutes(), 0, 0);
      setDraftFrom(nextFrom);
      if (nextFrom.getTime() > draftTo.getTime()) {
        setDraftTo(new Date(nextFrom));
      }
    } else {
      const nextTo = new Date(draftTo);
      nextTo.setHours(picked.getHours(), picked.getMinutes(), 59, 999);
      setDraftTo(nextTo);
      if (nextTo.getTime() < draftFrom.getTime()) {
        setDraftFrom(new Date(nextTo));
      }
    }
  };

  const openNativeCustomPicker = (which: 'from' | 'to', mode: 'date' | 'time') => {
    const current = which === 'from' ? draftFrom : draftTo;
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: current,
        mode,
        is24Hour: false,
        onChange: (event, selected) => {
          if (event.type !== 'set' || !selected) return;
          if (mode === 'date') applyCustomDatePart(which, selected);
          else applyCustomTimePart(which, selected);
        },
      });
      return;
    }
    if (Platform.OS === 'ios') {
      setIosPickerTarget((cur) =>
        cur && cur.which === which && cur.mode === mode ? null : { which, mode }
      );
    }
  };

  const toDateTimeLocalVal = (d: Date) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${y}-${m}-${day}T${hh}:${mm}`;
  };

  const mapHeight = isLiquid
    ? canvasLayout.height > 0
      ? canvasLayout.height
      : Math.max(460, winHeight - 150)
    : Math.max(270, Math.min(winHeight * 0.44, 420));
  const mapWidth = isLiquid
    ? canvasLayout.width > 0
      ? canvasLayout.width
      : Math.max(300, winWidth)
    : Math.max(280, winWidth - 32);

  // Normalized coordinates for Offline SVG Coordinate Track
  const svgPoints = useMemo(() => {
    if (summary.stops.length === 0) return [];
    const lats = summary.stops.map((s) => s.latitude);
    const lons = summary.stops.map((s) => s.longitude);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLon = Math.min(...lons);
    const maxLon = Math.max(...lons);
    const latSpan = Math.max(0.002, maxLat - minLat);
    const lonSpan = Math.max(0.002, maxLon - minLon);
    const padX = 52;
    const padTop = isLiquid ? 116 : 58;
    const padBottom = isLiquid ? 196 : 58;
    const w = mapWidth - padX * 2;
    const h = Math.max(120, mapHeight - padTop - padBottom);

    return summary.stops.map((s) => {
      const x =
        summary.stops.length === 1
          ? mapWidth / 2
          : padX + ((s.longitude - minLon) / lonSpan) * w;
      const y =
        summary.stops.length === 1
          ? padTop + h / 2
          : padTop + (1 - (s.latitude - minLat) / latSpan) * h;
      return { stop: s, x, y };
    });
  }, [summary.stops, mapWidth, mapHeight, isLiquid]);

  const svgPathD = useMemo(() => {
    if (svgPoints.length < 2) return '';
    return svgPoints
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(' ');
  }, [svgPoints]);

  const tileEstimate = useMemo(
    () => computeTripTileList(summary.stops, 11, 14),
    [summary.stops]
  );

  useEffect(() => {
    if (tileModalOpen) {
      setCachedTileCount(countCachedMapTiles(tileEstimate.tiles));
    }
  }, [tileModalOpen, tileEstimate.tiles]);

  const cachedTileBaseUri = useMemo(() => getMapTilesBaseUri(), []);
  const [failedPinUris, setFailedPinUris] = useState<Record<string, boolean>>({});
  const [nativeMapFileUri, setNativeMapFileUri] = useState<string | null>(null);

  const leafletHtml = useMemo(
    () =>
      buildLeafletHtml(
        summary.stops,
        safeActiveIdx,
        isDark,
        savedMapViewState.filterKey === filterKey ? savedMapViewState.viewport : null,
        cachedTileBaseUri
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [summary.stops, isDark, cachedTileBaseUri]
  );

  // Write the compact Leaflet HTML (< 20 KB) to cache on native so WebView loads
  // local file:// snap photos directly with zero base64 memory bloat.
  useEffect(() => {
    if (Platform.OS === 'web' || summary.stops.length === 0) {
      setNativeMapFileUri(null);
      return;
    }
    let cancelled = false;
    try {
      const htmlFile = new File(Paths.cache, 'journey-map.html');
      htmlFile.create({ intermediates: true, overwrite: true });
      htmlFile.write(leafletHtml);
      if (!cancelled) {
        setNativeMapFileUri(`${htmlFile.uri}?v=${Date.now()}`);
      }
    } catch {
      if (!cancelled) {
        setOfflineMode(true);
      }
    }
    return () => {
      cancelled = true;
    };
  }, [leafletHtml, summary.stops.length]);

  useEffect(() => {
    if (summary.stops.length === 0 || safeActiveIdx < 0) return;
    bounceAnim.setValue(0);
    Animated.sequence([
      Animated.timing(bounceAnim, { toValue: -10, duration: 280, useNativeDriver: true }),
      Animated.timing(bounceAnim, { toValue: 0, duration: 280, useNativeDriver: true }),
      Animated.timing(bounceAnim, { toValue: -10, duration: 280, useNativeDriver: true }),
      Animated.timing(bounceAnim, { toValue: 0, duration: 280, useNativeDriver: true }),
      Animated.timing(bounceAnim, { toValue: -10, duration: 280, useNativeDriver: true }),
      Animated.timing(bounceAnim, { toValue: 0, duration: 280, useNativeDriver: true }),
    ]).start();
    const payload = JSON.stringify({ type: 'focusStop', idx: safeActiveIdx });
    if (Platform.OS === 'web') {
      try {
        iframeRef.current?.contentWindow?.postMessage(payload, '*');
      } catch {}
    } else {
      try {
        webViewRef.current?.postMessage(payload);
      } catch {}
    }
  }, [safeActiveIdx, summary.stops.length, bounceAnim]);

  const offlineClusters = useMemo(() => {
    const raw = clusterScreenPoints(
      svgPoints.map((pt) => ({ item: pt, x: pt.x, y: pt.y })),
      48
    );
    const out: typeof raw = [];
    for (const cl of raw) {
      if (cl.items.length > 1) {
        const activeItem = cl.items.find((it) => it.stop.index === safeActiveIdx);
        if (activeItem) {
          const rest = cl.items.filter((it) => it.stop.index !== safeActiveIdx);
          if (rest.length > 0) {
            out.push({ x: cl.x, y: cl.y, items: rest });
          }
          out.push({ x: activeItem.x, y: activeItem.y, items: [activeItem] });
          continue;
        }
      }
      out.push(cl);
    }
    return out;
  }, [svgPoints, safeActiveIdx]);

  const activePresetLabel =
    PRESET_CHIPS.find((c) => c.id === preset)?.label ?? 'All';

  const renderSlimTopBar = () => (
    <View
      style={[styles.slimTopWrap, { top: Math.max(10, insets.top + 8) }]}
      pointerEvents="box-none"
    >
      <GlassSurface variant="dock" borderRadius={RADII.pill} style={styles.slimTopBar}>
        <Pressable
          onPress={() => setPresetMenuOpen((o) => !o)}
          style={[
            styles.presetDropdownBtn,
            {
              backgroundColor: isDark
                ? 'rgba(255,255,255,0.10)'
                : 'rgba(15,23,42,0.06)',
            },
          ]}
        >
          <Text style={[styles.chipText, { color: palette.ink }]}>
            {activePresetLabel} ▾
          </Text>
        </Pressable>

        <View style={styles.slimRightRow}>
          {onChangeViewMode ? (
            <ScrapbookViewSwitcher
              mode={viewMode}
              variant="compact"
              onChange={onChangeViewMode}
            />
          ) : null}
          {summary.stops.length > 0 ? (
            <Pressable
              onPress={() => setTileModalOpen(true)}
              style={styles.slimIconBtn}
              accessibilityLabel="Offline Map Cache"
            >
              <Text style={{ fontSize: 13, color: palette.ink }}>📥</Text>
            </Pressable>
          ) : null}
        </View>
      </GlassSurface>

      {presetMenuOpen ? (
        <GlassSurface variant="modal" borderRadius={16} style={styles.presetPopover}>
          <View style={styles.presetPopoverGrid}>
            {PRESET_CHIPS.map((c) => {
              const active = preset === c.id;
              return (
                <Pressable
                  key={c.id}
                  onPress={() => {
                    setPlaying(false);
                    setPresetMenuOpen(false);
                    if (c.id === 'custom') {
                      openCustomRangeModal();
                    } else {
                      setPreset(c.id);
                    }
                  }}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? palette.accent : isDark ? '#1E293B' : '#F1F5F9',
                      borderColor: active ? palette.accent : 'transparent',
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      { color: active ? palette.accentInk : palette.ink },
                    ]}
                  >
                    {c.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <View style={styles.presetExtraRow}>
            <Pressable
              onPress={() => {
                setOfflineMode((o) => !o);
                setPresetMenuOpen(false);
              }}
              style={[
                styles.chip,
                { backgroundColor: offlineMode ? palette.warmSoft : isDark ? '#1E293B' : '#F1F5F9', borderColor: 'transparent' },
              ]}
            >
              <Text style={[styles.chipText, { color: offlineMode ? palette.warm : palette.ink }]}>
                {offlineMode ? '📡 Offline Grid' : '🌐 Street Map'}
              </Text>
            </Pressable>
            {summary.stops.length > 1 ? (
              <Pressable
                onPress={() => {
                  setPlaying((p) => !p);
                  setPresetMenuOpen(false);
                }}
                style={[styles.chip, { backgroundColor: palette.accentSoft, borderColor: 'transparent' }]}
              >
                <Text style={[styles.chipText, { color: palette.accent }]}>
                  {playing ? '❚❚ Stop Play' : '▶ Play Route'}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </GlassSurface>
      ) : null}
    </View>
  );

  const renderControls = () => renderSlimTopBar();

  useEffect(() => {
    if (!replayActive || !replayPlaying || summary.stops.length < 2) return;
    const ms = replaySpeed === 2 ? 1200 : 2200;
    const timer = setInterval(() => {
      setActiveStopIdx((prev) => {
        const next = (prev ?? 0) + 1;
        if (next >= summary.stops.length) {
          setReplayPlaying(false);
          return summary.stops.length - 1;
        }
        return next;
      });
    }, ms);
    return () => clearInterval(timer);
  }, [replayActive, replayPlaying, replaySpeed, summary.stops.length]);

  const startJourneyReplay = () => {
    if (summary.stops.length === 0) return;
    setStopsExpanded(false);
    setActiveStopIdx(0);
    setReplayActive(true);
    setReplayPlaying(true);
  };

  const renderScrubber = () => {
    if (summary.stops.length === 0) return null;

    if (replayActive) {
      const currentStop = summary.stops[Math.max(0, Math.min(safeActiveIdx, summary.stops.length - 1))];
      const firstPhoto = currentStop ? getFirstSnapPhotoUri(currentStop.entry) : '';
      const pct = Math.round(((safeActiveIdx + 1) / Math.max(1, summary.stops.length)) * 100);
      return (
        <View
          style={[
            styles.floatingBottomWrap,
            { bottom: isFloatingDock ? Math.max(86, insets.bottom + 80) : 12, gap: 10 },
          ]}
          pointerEvents="box-none"
        >
          {currentStop ? (
            <Pressable
              onPress={() => onOpenEntry(currentStop.entry)}
              style={{
                alignSelf: 'center',
                width: 224,
                backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
                borderRadius: 16,
                padding: 7,
                borderWidth: 1,
                borderColor: palette.border,
                shadowColor: '#000',
                shadowOpacity: 0.22,
                shadowRadius: 10,
                shadowOffset: { width: 0, height: 6 },
                elevation: 6,
                transform: [{ rotate: safeActiveIdx % 2 === 0 ? '-1.5deg' : '1.5deg' }],
              }}
            >
              {firstPhoto ? (
                <Image
                  source={{ uri: firstPhoto }}
                  style={{ width: '100%', height: 112, borderRadius: 11, backgroundColor: '#1E293B' }}
                  resizeMode="cover"
                />
              ) : null}
              <Text
                style={{ fontSize: 12.5, fontWeight: '800', color: palette.ink, marginTop: 6 }}
                numberOfLines={1}
              >
                {currentStop.entry.title}
              </Text>
              <Text style={{ fontSize: 10.5, fontWeight: '600', color: palette.sub }}>
                Stop {safeActiveIdx + 1} of {summary.stops.length} • {currentStop.adaptiveTimeLabel}
              </Text>
            </Pressable>
          ) : null}

          <GlassSurface variant="modal" borderRadius={20} style={{ padding: 12, gap: 8 }}>
            <View style={{ height: 5, borderRadius: 3, backgroundColor: palette.tile, overflow: 'hidden' }}>
              <View style={{ height: 5, borderRadius: 3, width: `${pct}%`, backgroundColor: '#4285F4' }} />
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <Pressable
                onPress={() => {
                  if (!replayPlaying && safeActiveIdx >= summary.stops.length - 1) {
                    setActiveStopIdx(0);
                  }
                  setReplayPlaying((p) => !p);
                }}
                style={{
                  backgroundColor: palette.accent,
                  paddingHorizontal: 14,
                  paddingVertical: 7,
                  borderRadius: 999,
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: '800', color: palette.accentInk }}>
                  {replayPlaying ? '⏸ Pause' : '▶ Play'}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setReplaySpeed((s) => (s === 1 ? 2 : 1))}
                style={{
                  backgroundColor: palette.tile,
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  borderRadius: 999,
                }}
              >
                <Text style={{ fontSize: 11.5, fontWeight: '800', color: palette.ink }}>
                  {replaySpeed}x
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setReplayPlaying(false);
                  setReplayActive(false);
                }}
                style={{
                  backgroundColor: palette.dangerSoft,
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  borderRadius: 999,
                }}
              >
                <Text style={{ fontSize: 11.5, fontWeight: '800', color: palette.danger }}>
                  ✕ Exit
                </Text>
              </Pressable>
            </View>
          </GlassSurface>
        </View>
      );
    }
    const innerContent = (
      <>
        <View style={styles.scrubberHead}>
          <Text style={[styles.scrubberHint, { color: palette.muted }]}>
            {totalGpsStops > summary.stops.length
              ? `${summary.stops.length} of ${totalGpsStops} stops`
              : 'Tap card to focus • Tap pin to open'}
          </Text>
          <Text style={[styles.scrubberKm, { color: palette.accent }]}>
            {summary.totalDistanceKm} km total
          </Text>
        </View>

        <ScrollView
          ref={scrubberRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.strip}
        >
          {summary.stops.map((stop, idx) => {
            const active = idx === safeActiveIdx;
            return (
              <React.Fragment key={stop.entry.id}>
                {idx > 0 && stop.gapFromPrevLabel ? (
                  <View
                    style={[
                      styles.gapConn,
                      {
                        backgroundColor: palette.warmSoft,
                        borderColor: isDark ? 'rgba(251, 191, 36, 0.4)' : 'rgba(180, 83, 9, 0.30)',
                        borderWidth: 1,
                      },
                    ]}
                  >
                    <Text style={[styles.gapConnText, { color: isDark ? '#FCD34D' : '#92400E' }]}>
                      {stop.gapFromPrevLabel}
                    </Text>
                  </View>
                ) : null}
                <Pressable
                  onPress={() => {
                    setPlaying(false);
                    setActiveStopIdx(idx);
                  }}
                  style={[
                    styles.stopMini,
                    {
                      backgroundColor: active
                        ? palette.warmSoft
                        : isLiquid
                          ? palette.glassStrong
                          : palette.tile,
                      borderColor: active ? palette.warm : isLiquid ? palette.glassBorder : palette.border,
                    },
                  ]}
                >
                  <Image source={{ uri: stop.entry.imageUri }} style={styles.smThumb} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[styles.smTitle, { color: palette.ink }]} numberOfLines={1}>
                      {stop.entry.title}
                    </Text>
                    <Text style={[styles.smDate, { color: active ? palette.warm : palette.accent }]} numberOfLines={1}>
                      {stop.adaptiveTimeLabel}
                    </Text>
                  </View>
                </Pressable>
              </React.Fragment>
            );
          })}

          {totalGpsStops > mapEntries.length ? (
            <Pressable
              onPress={handleLoadMoreStops}
              disabled={loadingMore}
              style={[
                styles.loadMoreCard,
                { backgroundColor: palette.accentSoft, borderColor: palette.accent },
              ]}
            >
              {loadingMore ? (
                <ActivityIndicator size="small" color={palette.accent} />
              ) : (
                <Text style={[styles.loadMoreCardText, { color: palette.accent }]}>
                  + Load {Math.min(MAP_PAGE_SIZE, totalGpsStops - mapEntries.length)} more{'\n'}
                  ({totalGpsStops - mapEntries.length} left) ▾
                </Text>
              )}
            </Pressable>
          ) : null}
        </ScrollView>
      </>
    );

    if (!stopsExpanded) {
      return (
        <View
          style={[
            styles.collapsedStopWrap,
            {
              bottom: isFloatingDock ? Math.max(88, insets.bottom + 82) : 14,
              flexDirection: 'row',
              gap: 8,
              alignItems: 'center',
            },
          ]}
          pointerEvents="box-none"
        >
          <Pressable onPress={() => setStopsExpanded(true)}>
            <GlassSurface variant="dock" borderRadius={RADII.pill} style={styles.collapsedStopPill}>
              <Text style={[styles.collapsedStopText, { color: palette.ink }]}>
                📍 {totalGpsStops > summary.stops.length ? `${summary.stops.length}/${totalGpsStops}` : summary.stops.length}{' '}
                {summary.stops.length === 1 ? 'Stop' : 'Stops'} • {summary.totalDistanceKm} km
              </Text>
              <Text style={[styles.collapsedStopCaret, { color: palette.sub }]}>
                ▲ Stops
              </Text>
            </GlassSurface>
          </Pressable>
          {summary.stops.length >= 2 ? (
            <Pressable onPress={startJourneyReplay}>
              <GlassSurface
                variant="dock"
                borderRadius={RADII.pill}
                style={[styles.collapsedStopPill, { backgroundColor: palette.accent }]}
              >
                <Text style={{ fontSize: 12, fontWeight: '800', color: palette.accentInk }}>
                  ▶ Replay
                </Text>
              </GlassSurface>
            </Pressable>
          ) : null}
        </View>
      );
    }

    return (
      <View
        style={[
          styles.floatingBottomWrap,
          { bottom: isFloatingDock ? Math.max(86, insets.bottom + 80) : 10 },
        ]}
      >
        <GlassSurface variant="modal" borderRadius={20} style={styles.scrubberGlass}>
          <Pressable
            onPress={() => setStopsExpanded(false)}
            style={styles.collapseHeaderTap}
          >
            <Text style={[styles.collapsedStopCaret, { color: palette.sub }]}>
              ▼ Hide Stops
            </Text>
          </Pressable>
          {innerContent}
        </GlassSurface>
      </View>
    );
  };

  return (
    <View style={styles.rootFullBleed}>
      {/* Map Canvas (Online Leaflet OR Offline SVG Coordinate Track) */}
      <View
        onLayout={(e) => {
          const { width, height } = e.nativeEvent.layout;
          if (width > 0 && height > 0 && (Math.abs(width - canvasLayout.width) > 2 || Math.abs(height - canvasLayout.height) > 2)) {
            setCanvasLayout({ width, height });
          }
        }}
        style={[
          styles.canvasFullBleed,
          { backgroundColor: isDark ? '#0B0F17' : '#E2E8F0' },
        ]}
      >
        {loading ? (
          <View style={styles.centerState}>
            <ActivityIndicator size="large" color={palette.accent} />
            <Text style={[styles.stateText, { color: palette.sub }]}>Loading journey map...</Text>
          </View>
        ) : summary.stops.length === 0 ? (
          <View style={styles.centerState}>
            <Text style={{ fontSize: 30 }}>🗺️</Text>
            <Text style={[styles.stateTitle, { color: palette.ink }]}>No Mapped Stops in This Range</Text>
            <Text style={[styles.stateText, { color: palette.sub }]}>
              {effectiveMissingGps > 0
                ? `${effectiveMissingGps} memories in this range have no location data.`
                : 'Enable location when capturing memories to see your route here.'}
            </Text>
          </View>
        ) : !offlineMode && Platform.OS === 'web' ? (
          React.createElement('iframe', {
            ref: iframeRef,
            srcDoc: leafletHtml,
            style: { width: '100%', height: '100%', border: 'none' },
            title: 'Travelmate Journey Map',
          })
        ) : !offlineMode && !nativeMapFileUri ? (
          <View style={styles.centerState}>
            <ActivityIndicator size="large" color={palette.accent} />
            <Text style={[styles.stateText, { color: palette.sub }]}>Loading map...</Text>
          </View>
        ) : !offlineMode ? (
          <WebView
            ref={webViewRef}
            source={{ uri: nativeMapFileUri! }}
            style={styles.webview}
            originWhitelist={['*']}
            javaScriptEnabled
            domStorageEnabled
            allowFileAccess
            allowFileAccessFromFileURLs
            allowUniversalAccessFromFileURLs
            allowingReadAccessToURL={Paths.document.uri}
            mixedContentMode="always"
            onError={() => setOfflineMode(true)}
            onRenderProcessGone={() => setOfflineMode(true)}
            onMessage={(e) => {
              try {
                const msg = JSON.parse(e.nativeEvent.data);
                if (msg.type === 'offline') {
                  setOfflineMode(true);
                } else if (
                  msg.type === 'viewport' &&
                  typeof msg.lat === 'number' &&
                  typeof msg.lon === 'number'
                ) {
                  savedMapViewState.viewport = {
                    lat: msg.lat,
                    lon: msg.lon,
                    zoom: typeof msg.zoom === 'number' ? msg.zoom : 14,
                  };
                } else if (msg.type === 'open' && typeof msg.idx === 'number') {
                  const target = summary.stops[msg.idx];
                  if (target) {
                    savedMapViewState.focusedEntryId = target.entry.id;
                    setActiveStopIdx(msg.idx);
                    onOpenEntry(target.entry);
                  }
                }
              } catch {
                // Ignore malformed WebView message
              }
            }}
          />
        ) : (
          <View style={[styles.offlineCanvas, { backgroundColor: isDark ? '#0D131F' : '#F1F5F9' }]}>
            <Svg width={mapWidth} height={mapHeight} style={StyleSheet.absoluteFill}>
              <Defs>
                <Pattern id="offGrid" width="32" height="32" patternUnits="userSpaceOnUse">
                  <Path
                    d="M 32 0 L 0 0 0 32"
                    fill="none"
                    stroke={isDark ? 'rgba(148,163,184,0.1)' : 'rgba(15,23,42,0.08)'}
                    strokeWidth="1"
                  />
                </Pattern>
              </Defs>
              <Rect width={mapWidth} height={mapHeight} fill="url(#offGrid)" />
              {svgPathD ? (
                <>
                  <Path
                    d={svgPathD}
                    fill="none"
                    stroke="rgba(66,133,244,0.28)"
                    strokeWidth={8}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <Path
                    d={svgPathD}
                    fill="none"
                    stroke="#4285F4"
                    strokeWidth={3.5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </>
              ) : null}
              {svgPoints.map((pt, i) => (
                <Circle
                  key={`c_${pt.stop.entry.id}`}
                  cx={pt.x}
                  cy={pt.y}
                  r={i === safeActiveIdx ? 7 : 4}
                  fill={i === safeActiveIdx ? '#F59E0B' : '#10B981'}
                />
              ))}
            </Svg>

            {/* Interactive Elapsed Gap Pills */}
            {svgPoints.map((pt, i) => {
              if (i === 0 || !pt.stop.gapFromPrevLabel) return null;
              const prev = svgPoints[i - 1];
              const midX = (prev.x + pt.x) / 2;
              const midY = (prev.y + pt.y) / 2;
              return (
                <View
                  key={`gap_${pt.stop.entry.id}`}
                  style={[styles.offGapPill, { left: midX - 36, top: midY - 10 }]}
                >
                  <Text style={styles.offGapText}>
                    {pt.stop.gapFromPrevLabel} • {pt.stop.distanceFromPrevKm} km
                  </Text>
                </View>
              );
            })}

            {/* Interactive 1-Tap Decluttered Story Ring Pins */}
            {offlineClusters.map((cl, cIdx) => {
              if (cl.items.length > 1) {
                const firstEntry = cl.items[0].stop.entry;
                return (
                  <Pressable
                    key={`cl_${cIdx}_${firstEntry.id}`}
                    onPress={() => onOpenEntry(firstEntry)}
                    style={[
                      styles.offClusterPill,
                      { left: Math.max(8, Math.min(mapWidth - 96, cl.x - 42)), top: Math.max(8, cl.y - 14) },
                    ]}
                  >
                    <Text style={styles.offClusterText}>📍 {cl.items.length} nearby</Text>
                  </Pressable>
                );
              }
              const pt = cl.items[0];
              const isActive = pt.stop.index === safeActiveIdx;
              const entry = pt.stop.entry;
              return (
                <Pressable
                  key={`pin_${entry.id}`}
                  onPress={() => onOpenEntry(entry)}
                  style={[
                    styles.offPinWrap,
                    {
                      left: Math.max(8, Math.min(mapWidth - 106, pt.x - 48)),
                      top: Math.max(8, isActive ? pt.y - 118 : pt.y - 24),
                      zIndex: isActive ? 30 : 5,
                    },
                  ]}
                >
                  {isActive ? (
                    <Animated.View
                      style={{ alignItems: 'center', transform: [{ translateY: bounceAnim }] }}
                    >
                      <View style={styles.offCallout}>
                        <Text style={styles.offCalloutText}>Tap pin to open ›</Text>
                      </View>
                      <View style={styles.offTeardrop}>
                        <View style={styles.offTeardropInner}>
                          {(() => {
                            const thumbUri = getFirstSnapPhotoUri(entry);
                            if (thumbUri && !failedPinUris[thumbUri]) {
                              return (
                                <Image
                                  source={{ uri: thumbUri }}
                                  style={styles.offTeardropImg}
                                  resizeMode="cover"
                                  onError={() =>
                                    setFailedPinUris((prev) => ({ ...prev, [thumbUri]: true }))
                                  }
                                />
                              );
                            }
                            return (
                              <Text style={styles.offPinEmoji}>
                                {getVibeEmoji(entry.vibeTag)}
                              </Text>
                            );
                          })()}
                        </View>
                      </View>
                      <View style={[styles.offPill, { borderColor: '#F59E0B', borderRadius: 999 }]}>
                        <Text style={styles.offPinTitle} numberOfLines={1}>
                          {entry.title}
                        </Text>
                        <Text style={[styles.offPinTime, { color: '#FCD34D' }]}>
                          {pt.stop.adaptiveTimeLabel}
                        </Text>
                      </View>
                    </Animated.View>
                  ) : (
                    <>
                      <View style={styles.offTeardropIdle}>
                        <View style={styles.offTeardropInner}>
                          {(() => {
                            const thumbUri = getFirstSnapPhotoUri(entry);
                            if (thumbUri && !failedPinUris[thumbUri]) {
                              return (
                                <Image
                                  source={{ uri: thumbUri }}
                                  style={styles.offTeardropImg}
                                  resizeMode="cover"
                                  onError={() =>
                                    setFailedPinUris((prev) => ({ ...prev, [thumbUri]: true }))
                                  }
                                />
                              );
                            }
                            return (
                              <Text style={[styles.offPinEmoji, { fontSize: 13 }]}>
                                {getVibeEmoji(entry.vibeTag)}
                              </Text>
                            );
                          })()}
                        </View>
                      </View>
                      <View style={styles.offPill}>
                        <Text style={styles.offPinTitle} numberOfLines={1}>
                          {entry.title}
                        </Text>
                        <Text style={styles.offPinTime}>{pt.stop.adaptiveTimeLabel}</Text>
                      </View>
                    </>
                  )}
                  {isActive ? (
                    <>
                      <View style={styles.offLightBeam} />
                      <View style={styles.offGroundAnchor}>
                        <View style={styles.offRadarOuter} />
                        <View style={styles.offRadarMid} />
                        <View style={styles.offRadarInner} />
                        <View style={styles.offGroundDot} />
                      </View>
                    </>
                  ) : null}
                </Pressable>
              );
            })}

            <View style={[styles.offModeBadge, isLiquid && { top: 102 }]}>
              <Text style={styles.offModeText}>📡 Offline Route Map</Text>
            </View>
          </View>
        )}

        {!isLiquid && effectiveMissingGps > 0 && summary.stops.length > 0 ? (
          <View
            style={[
              styles.missingGpsPill,
              {
                backgroundColor: palette.warmSoft,
                borderColor: palette.warm,
              },
            ]}
          >
            <Text style={[styles.missingGpsText, { color: isDark ? '#FCD34D' : '#92400E' }]}>
              {effectiveMissingGps} no GPS
            </Text>
          </View>
        ) : null}
      </View>

      {renderControls()}
      {renderScrubber()}

      <Modal
        visible={customPickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setCustomPickerOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setCustomPickerOpen(false)} />
          <GlassSurface variant="modal" borderRadius={22} style={styles.modalCard}>
            <Text style={[styles.modalTitle, { color: palette.ink }]}>
              Select Date & Time Range
            </Text>
            <Text style={[styles.modalHint, { color: palette.muted }]}>
              1st tap: Start date • 2nd tap: End date
            </Text>

            <View style={styles.rangeBadgeRow}>
              <View style={[styles.rangeBadge, { backgroundColor: palette.tile, borderColor: palette.accent }]}>
                <Text style={[styles.pkLbl, { color: palette.muted, width: 'auto' }]}>START</Text>
                <Text style={[styles.pkBtnText, { color: palette.ink }]}>
                  {draftFrom.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: '2-digit' })}
                </Text>
              </View>
              <View
                style={[
                  styles.rangeBadge,
                  {
                    backgroundColor: palette.tile,
                    borderColor: draftEndKey ? palette.accent : palette.warm,
                  },
                ]}
              >
                <Text style={[styles.pkLbl, { color: palette.muted, width: 'auto' }]}>END</Text>
                <Text style={[styles.pkBtnText, { color: draftEndKey ? palette.ink : palette.warm }]}>
                  {draftEndKey
                    ? draftTo.toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: '2-digit' })
                    : 'Tap end date'}
                </Text>
              </View>
            </View>

            <MonthCalendar
              mode="range"
              startDate={draftStartKey}
              endDate={draftEndKey}
              onChangeRange={(nextStart, nextEnd) => {
                setDraftStartKey(nextStart);
                setDraftEndKey(nextEnd);
                if (nextStart) {
                  const [sy, sm, sd] = nextStart.split('-').map(Number);
                  if (Number.isFinite(sy) && Number.isFinite(sm) && Number.isFinite(sd)) {
                    const nf = new Date(draftFrom);
                    nf.setFullYear(sy, sm - 1, sd);
                    setDraftFrom(nf);
                  }
                }
                if (nextEnd) {
                  const [ey, em, ed] = nextEnd.split('-').map(Number);
                  if (Number.isFinite(ey) && Number.isFinite(em) && Number.isFinite(ed)) {
                    const nt = new Date(draftTo);
                    nt.setFullYear(ey, em - 1, ed);
                    setDraftTo(nt);
                  }
                }
              }}
            />

            <View style={styles.timeSummaryRow}>
              {(
                [
                  { key: 'from' as const, label: 'FROM TIME', date: draftFrom },
                  { key: 'to' as const, label: 'TO TIME', date: draftTo },
                ]
              ).map((row) => {
                const active = editingTimeWhich === row.key;
                return (
                  <Pressable
                    key={row.key}
                    onPress={() => {
                      if (Platform.OS === 'android' || Platform.OS === 'ios') {
                        openNativeCustomPicker(row.key, 'time');
                      } else {
                        setEditingTimeWhich((cur) => (cur === row.key ? null : row.key));
                      }
                    }}
                    style={[
                      styles.timePillBtn,
                      {
                        backgroundColor: palette.tile,
                        borderColor: active ? palette.accent : palette.border,
                      },
                    ]}
                  >
                    <Text style={[styles.pkLbl, { color: palette.muted, width: 'auto' }]}>
                      {row.label}
                    </Text>
                    <Text style={[styles.pkBtnText, { color: palette.ink }]}>
                      🕒{' '}
                      {row.date.toLocaleTimeString(undefined, {
                        hour: 'numeric',
                        minute: '2-digit',
                      })}{' '}
                      ▾
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {editingTimeWhich ? (() => {
              const targetDate = editingTimeWhich === 'from' ? draftFrom : draftTo;
              const curH24 = targetDate.getHours();
              const isPm = curH24 >= 12;
              const curH12 = curH24 % 12 === 0 ? 12 : curH24 % 12;
              const curMin = targetDate.getMinutes();
              return (
                <View style={[styles.timeGridBox, { backgroundColor: palette.tile }]}>
                  <View style={styles.timeGridRow}>
                    {[12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((h12) => {
                      const sel = curH12 === h12;
                      return (
                        <Pressable
                          key={h12}
                          onPress={() => {
                            const h24 = isPm ? (h12 === 12 ? 12 : h12 + 12) : (h12 === 12 ? 0 : h12);
                            applyTapTimePart(editingTimeWhich, h24, curMin);
                          }}
                          style={[
                            styles.timeChip,
                            { backgroundColor: sel ? palette.accent : palette.card },
                          ]}
                        >
                          <Text
                            style={[
                              styles.timeChipText,
                              { color: sel ? palette.accentInk : palette.ink },
                            ]}
                          >
                            {h12}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  <View style={styles.timeGridBottom}>
                    <View style={styles.timeMinGroup}>
                      {[0, 15, 30, 45].map((m) => {
                        const sel = Math.floor(curMin / 15) * 15 === m;
                        return (
                          <Pressable
                            key={m}
                            onPress={() => applyTapTimePart(editingTimeWhich, curH24, m)}
                            style={[
                              styles.timeChipWide,
                              { backgroundColor: sel ? palette.accent : palette.card },
                            ]}
                          >
                            <Text
                              style={[
                                styles.timeChipText,
                                { color: sel ? palette.accentInk : palette.ink },
                              ]}
                            >
                              :{String(m).padStart(2, '0')}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                    <View style={styles.timeMinGroup}>
                      {(['AM', 'PM'] as const).map((mer) => {
                        const sel = (mer === 'PM') === isPm;
                        return (
                          <Pressable
                            key={mer}
                            onPress={() => {
                              const nextH24 =
                                mer === 'PM'
                                  ? curH12 === 12 ? 12 : curH12 + 12
                                  : curH12 === 12 ? 0 : curH12;
                              applyTapTimePart(editingTimeWhich, nextH24, curMin);
                            }}
                            style={[
                              styles.timeChipWide,
                              { backgroundColor: sel ? palette.warm : palette.card },
                            ]}
                          >
                            <Text
                              style={[
                                styles.timeChipText,
                                { color: sel ? '#141413' : palette.ink },
                              ]}
                            >
                              {mer}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                </View>
              );
            })() : null}

            {Platform.OS === 'ios' && iosPickerTarget ? (
              <View style={[styles.pkRow, { backgroundColor: palette.tile, justifyContent: 'center' }]}>
                <DateTimePicker
                  value={iosPickerTarget.which === 'from' ? draftFrom : draftTo}
                  mode={iosPickerTarget.mode}
                  display="spinner"
                  onChange={(_, selected) => {
                    if (!selected) return;
                    if (iosPickerTarget.mode === 'date') {
                      applyCustomDatePart(iosPickerTarget.which, selected);
                    } else {
                      applyCustomTimePart(iosPickerTarget.which, selected);
                    }
                  }}
                />
              </View>
            ) : null}

            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setCustomPickerOpen(false)}
                style={[styles.modalBtn, { backgroundColor: palette.tile }]}
              >
                <Text style={[styles.modalBtnText, { color: palette.sub }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  const finalFrom = new Date(draftFrom);
                  const finalTo = draftEndKey ? new Date(draftTo) : new Date(draftFrom);
                  if (!draftEndKey) {
                    finalTo.setHours(
                      draftTo.getHours(),
                      draftTo.getMinutes(),
                      59,
                      999
                    );
                  }
                  if (finalTo.getTime() < finalFrom.getTime()) {
                    finalTo.setTime(finalFrom.getTime());
                  }
                  setCustomFrom(finalFrom);
                  setCustomTo(finalTo);
                  setPreset('custom');
                  setCustomPickerOpen(false);
                }}
                style={[styles.modalBtn, { backgroundColor: palette.accent }]}
              >
                <Text style={[styles.modalBtnText, { color: palette.accentInk }]}>Apply Range</Text>
              </Pressable>
            </View>
          </GlassSurface>
        </View>
      </Modal>

      <Modal
        visible={tileModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!tileDownloading) setTileModalOpen(false);
        }}
      >
        <View style={styles.modalBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => !tileDownloading && setTileModalOpen(false)}
          />
          <GlassSurface variant="modal" borderRadius={22} style={styles.modalCard}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={[styles.modalTitle, { color: palette.ink }]}>
                Offline Map Cache
              </Text>
              {cachedTileCount > 0 && cachedTileCount >= tileEstimate.tiles.length ? (
                <View style={[styles.cacheReadyPill, { backgroundColor: palette.accentSoft }]}>
                  <Text style={[styles.cacheReadyText, { color: palette.accent }]}>
                    ✓ Ready without internet
                  </Text>
                </View>
              ) : null}
            </View>

            <Text style={[styles.modalHint, { color: palette.sub, marginTop: 0 }]}>
              Estimated size: {tileEstimate.estimatedMb} MB (Zoom 11–14) • {tileEstimate.tiles.length} tiles
            </Text>

            {tileProgress ? (
              <View style={{ gap: 6 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={[styles.pkBtnText, { color: palette.sub }]}>
                    {tileDownloading ? 'Downloading street tiles…' : 'Cache updated'}
                  </Text>
                  <Text style={[styles.pkBtnText, { color: palette.accent }]}>
                    {Math.round((tileProgress.done / Math.max(1, tileProgress.total)) * 100)}% (
                    {tileProgress.done} / {tileProgress.total})
                  </Text>
                </View>
                <View style={styles.cacheProgressTrack}>
                  <View
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round((tileProgress.done / Math.max(1, tileProgress.total)) * 100)
                      )}%`,
                      height: '100%',
                      backgroundColor: palette.accent,
                    }}
                  />
                </View>
              </View>
            ) : (
              <Text style={[styles.pkBtnText, { color: palette.muted }]}>
                Cached locally: {cachedTileCount} / {tileEstimate.tiles.length} tiles
              </Text>
            )}

            <View style={styles.modalActions}>
              <Pressable
                disabled={tileDownloading}
                onPress={() => setTileModalOpen(false)}
                style={[styles.modalBtn, { backgroundColor: palette.tile }]}
              >
                <Text style={[styles.modalBtnText, { color: palette.sub }]}>Close</Text>
              </Pressable>
              <Pressable
                disabled={tileDownloading || tileEstimate.tiles.length === 0}
                onPress={async () => {
                  setTileDownloading(true);
                  setTileProgress({ done: 0, total: tileEstimate.tiles.length });
                  try {
                    const res = await downloadMapTilesForStops(summary.stops, (p) =>
                      setTileProgress(p)
                    );
                    setTileProgress({ done: res.total, total: res.total });
                    setCachedTileCount(countCachedMapTiles(tileEstimate.tiles));
                  } finally {
                    setTileDownloading(false);
                  }
                }}
                style={[styles.modalBtn, { backgroundColor: palette.accent }]}
              >
                <Text style={[styles.modalBtnText, { color: palette.accentInk }]}>
                  {tileDownloading ? 'Downloading…' : '📥 Download Area'}
                </Text>
              </Pressable>
            </View>
          </GlassSurface>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 8, paddingBottom: 16 },
  rootFullBleed: { flex: 1, position: 'relative' },
  floatingTopWrap: {
    position: 'absolute',
    top: 8,
    left: 12,
    right: 12,
    zIndex: 20,
    gap: 6,
  },
  floatingBottomWrap: {
    position: 'absolute',
    left: 12,
    right: 12,
    zIndex: 20,
  },
  rangeTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  chipBarGlass: {
    flex: 1,
    paddingHorizontal: 4,
    paddingVertical: 4,
  },
  chipRow: { gap: 4, alignItems: 'center', paddingRight: 4 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  chipCompact: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderWidth: 0,
  },
  chipText: { fontSize: 11, fontWeight: '800' },
  topBtns: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  smallBtnGlass: {
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
  smallBtnInner: {
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  playBtnShadow: {
    paddingVertical: 7,
    shadowColor: '#059669',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 4,
  },
  bannerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  spanBannerGlass: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 7,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  missingGpsGlass: {
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  scrubberGlass: {
    padding: 10,
    gap: 7,
  },
  smallBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.pill,
    borderWidth: 1,
  },
  smallBtnText: { fontSize: 11, fontWeight: '800' },
  spanBanner: {
    borderRadius: 13,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  spanDates: { fontSize: 11.5, fontWeight: '800', flex: 1 },
  spanMeta: { fontSize: 11, fontWeight: '800' },
  pickerDrawer: {
    borderRadius: 16,
    borderWidth: 1.5,
    padding: 9,
    gap: 6,
  },
  pkRow: {
    borderRadius: 11,
    padding: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  pkLbl: { fontSize: 9.5, fontWeight: '800', width: 36 },
  pkPickerPair: { flex: 1, flexDirection: 'row', gap: 6, justifyContent: 'flex-end' },
  pkInputWrap: {
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 5,
    justifyContent: 'center',
  },
  pkBtnText: { fontSize: 10.5, fontWeight: '800' },
  canvas: {
    borderRadius: 22,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  canvasFullBleed: {
    flex: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  webview: { flex: 1, backgroundColor: 'transparent' },
  offlineCanvas: { flex: 1, position: 'relative' },
  centerState: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 6 },
  stateTitle: { fontSize: 14, fontWeight: '900' },
  stateText: { fontSize: 12, textAlign: 'center' },
  offGapPill: {
    position: 'absolute',
    backgroundColor: 'rgba(11,15,23,0.9)',
    borderWidth: 1,
    borderColor: 'rgba(251,191,36,0.45)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADII.pill,
  },
  offGapText: { color: '#FCD34D', fontSize: 8.5, fontWeight: '800' },
  offPinWrap: { position: 'absolute', width: 88, alignItems: 'center', gap: 2 },
  offRing: {
    width: 38,
    height: 38,
    borderRadius: 19,
    padding: 2,
    backgroundColor: '#10B981',
  },
  offRingActive: { backgroundColor: '#F59E0B', transform: [{ scale: 1.1 }] },
  offRingImg: { width: '100%', height: '100%', borderRadius: 17 },
  offPill: {
    backgroundColor: 'rgba(15,23,42,0.92)',
    borderWidth: 1,
    borderColor: 'rgba(52,211,153,0.4)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
    alignItems: 'center',
  },
  offPinTitle: { color: '#F8FAFC', fontSize: 9, fontWeight: '800' },
  offPinTime: { color: '#6EE7B7', fontSize: 8, fontWeight: '700' },
  offModeBadge: {
    position: 'absolute',
    top: 10,
    left: 10,
    backgroundColor: 'rgba(15,23,42,0.86)',
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.45)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: RADII.pill,
  },
  offModeText: { color: '#FCD34D', fontSize: 10, fontWeight: '800' },
  missingGpsPill: {
    position: 'absolute',
    top: 10,
    right: 10,
    backgroundColor: 'rgba(245,158,11,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(251,191,36,0.45)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADII.pill,
  },
  missingGpsText: { color: '#FCD34D', fontSize: 10, fontWeight: '800' },
  scrubber: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 10,
    gap: 8,
  },
  scrubberHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  scrubberHint: { fontSize: 9.5, fontWeight: '800', letterSpacing: 0.4 },
  scrubberKm: { fontSize: 10.5, fontWeight: '800' },
  strip: { gap: 6, alignItems: 'center' },
  gapConn: {
    backgroundColor: 'rgba(245,158,11,0.15)',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: RADII.pill,
  },
  gapConnText: { color: '#FCD34D', fontSize: 9, fontWeight: '800' },
  stopMini: {
    width: 146,
    borderRadius: 13,
    borderWidth: 1.5,
    padding: 7,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  smThumb: { width: 34, height: 34, borderRadius: 9 },
  smTitle: { fontSize: 11, fontWeight: '800' },
  smDate: { fontSize: 9.5, fontWeight: '700', marginTop: 1 },
  offClusterPill: {
    position: 'absolute',
    backgroundColor: '#059669',
    borderWidth: 2,
    borderColor: '#ECFDF5',
    borderRadius: RADII.pill,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  offTeardropIdle: {
    width: 36,
    height: 36,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderBottomRightRadius: 18,
    borderBottomLeftRadius: 4,
    transform: [{ rotate: '-45deg' }],
    padding: 2.5,
    backgroundColor: '#10B981',
    marginBottom: 3,
  },
  offTeardrop: {
    width: 46,
    height: 46,
    borderTopLeftRadius: 23,
    borderTopRightRadius: 23,
    borderBottomRightRadius: 23,
    borderBottomLeftRadius: 4,
    transform: [{ rotate: '-45deg' }],
    padding: 3,
    backgroundColor: '#F59E0B',
    marginBottom: 5,
  },
  offTeardropInner: {
    width: '100%',
    height: '100%',
    borderRadius: 20,
    transform: [{ rotate: '45deg' }],
    overflow: 'hidden',
    backgroundColor: '#0F172A',
    borderWidth: 2,
    borderColor: '#0B0F17',
    alignItems: 'center',
    justifyContent: 'center',
  },
  offPinEmoji: { fontSize: 16 },
  offTeardropImg: { width: '100%', height: '100%' },
  offLightBeam: {
    width: 28,
    height: 18,
    backgroundColor: 'rgba(245,158,11,0.28)',
    borderRadius: 6,
    marginTop: 1,
    marginBottom: -4,
  },
  offGroundAnchor: {
    width: 20,
    height: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  offGroundDot: {
    width: 12,
    height: 8,
    borderRadius: 6,
    backgroundColor: '#10B981',
    borderWidth: 2,
    borderColor: '#F59E0B',
  },
  offRadarOuter: {
    position: 'absolute',
    width: 72,
    height: 36,
    borderRadius: 36,
    borderWidth: 1,
    borderColor: 'rgba(56,189,248,0.38)',
  },
  offRadarMid: {
    position: 'absolute',
    width: 54,
    height: 27,
    borderRadius: 27,
    backgroundColor: 'rgba(16,185,129,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.55)',
  },
  offRadarInner: {
    position: 'absolute',
    width: 36,
    height: 18,
    borderRadius: 18,
    backgroundColor: 'rgba(245,158,11,0.20)',
    borderWidth: 1,
    borderColor: '#F59E0B',
  },
  offCallout: {
    backgroundColor: '#F59E0B',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: RADII.pill,
    marginBottom: 2,
  },
  offCalloutText: { color: '#0B0F17', fontSize: 8.5, fontWeight: '900' },
  offClusterText: { color: '#FFFFFF', fontSize: 10, fontWeight: '900' },
  loadMoreCard: {
    borderRadius: 13,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    paddingHorizontal: 12,
    paddingVertical: 8,
    minWidth: 112,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadMoreCardText: { fontSize: 10, fontWeight: '800', textAlign: 'center' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.56)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    padding: 16,
    gap: 10,
  },
  modalTitle: {
    fontSize: 15,
    fontWeight: '900',
  },
  modalHint: {
    fontSize: 11,
    fontWeight: '700',
    marginTop: -6,
  },
  rangeBadgeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  rangeBadge: {
    flex: 1,
    borderRadius: 11,
    borderWidth: 1.5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    gap: 1,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  modalBtn: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
  },
  modalBtnText: {
    fontSize: 13,
    fontWeight: '800',
  },
  timeSummaryRow: {
    flexDirection: 'row',
    gap: 8,
  },
  timePillBtn: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1.5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    gap: 2,
  },
  timeGridBox: {
    borderRadius: 12,
    padding: 8,
    gap: 8,
  },
  timeGridRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
    justifyContent: 'center',
  },
  timeGridBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 6,
  },
  timeMinGroup: {
    flexDirection: 'row',
    gap: 4,
  },
  timeChip: {
    width: 30,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeChipWide: {
    paddingHorizontal: 8,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeChipText: {
    fontSize: 11,
    fontWeight: '800',
  },
  cacheReadyPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: RADII.pill,
  },
  cacheReadyText: { fontSize: 10, fontWeight: '800' },
  cacheProgressTrack: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
    backgroundColor: 'rgba(148,163,184,0.24)',
  },
  slimTopWrap: {
    position: 'absolute',
    left: 12,
    right: 12,
    zIndex: 30,
    gap: 6,
  },
  slimTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    paddingVertical: 6,
    gap: 8,
  },
  presetDropdownBtn: {
    borderRadius: RADII.pill,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  slimRightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  slimIconBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetPopover: {
    padding: 10,
    gap: 8,
  },
  presetPopoverGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  presetExtraRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  collapsedStopWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 25,
  },
  collapsedStopPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  collapsedStopText: {
    fontSize: 12,
    fontWeight: '800',
  },
  collapsedStopCaret: {
    fontSize: 11,
    fontWeight: '800',
  },
  collapseHeaderTap: {
    alignSelf: 'center',
    paddingVertical: 2,
  },
});
