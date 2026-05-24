import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  Modal,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Linking,
  Animated,
  Dimensions,
  Platform,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useColors } from "@/hooks/useColors";

const SCREEN_HEIGHT = Dimensions.get("window").height;

interface PlaceInfo {
  openingHours: string | null;
  website: string | null;
  phone: string | null;
}

export const geocodeCache = new Map<string, { lat: number; lon: number } | null>();

export async function geocodePlace(query: string): Promise<{ lat: number; lon: number } | null> {
  if (geocodeCache.has(query)) {
    return geocodeCache.get(query) ?? null;
  }
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=1`,
      { headers: { "User-Agent": "MOTA-Mobile/1.0" } }
    );
    const data: Array<{ lat: string; lon: string }> = await res.json();
    const result = data[0] ? { lat: parseFloat(data[0].lat), lon: parseFloat(data[0].lon) } : null;
    geocodeCache.set(query, result);
    return result;
  } catch {
    geocodeCache.set(query, null);
    return null;
  }
}

const placeInfoCache = new Map<string, PlaceInfo | null>();

async function fetchPlaceInfo(
  placeName: string,
  lat: number,
  lon: number,
  domain: string
): Promise<PlaceInfo | null> {
  const key = `${placeName}|${lat}|${lon}`;
  if (placeInfoCache.has(key)) return placeInfoCache.get(key) ?? null;
  try {
    const res = await fetch(`https://${domain}/api/trips/place-info`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ placeName, lat, lon }),
    });
    if (!res.ok) {
      placeInfoCache.set(key, null);
      return null;
    }
    const data: PlaceInfo = await res.json();
    const hasData = data.openingHours || data.website || data.phone;
    const result = hasData ? data : null;
    placeInfoCache.set(key, result);
    return result;
  } catch {
    placeInfoCache.set(key, null);
    return null;
  }
}

const STARTS_WITH_TIME = /^\d{1,2}[:.h]\d{2}/;

export function extractPlaceName(activityText: string): string {
  const boldSegments = [...activityText.matchAll(/\*\*(.+?)\*\*/g)].map((m) => m[1].trim());
  for (const bold of boldSegments) {
    if (!STARTS_WITH_TIME.test(bold)) return bold;
    const afterTime = bold.replace(/^\d{1,2}[:.h]\d{2}[-–\s—]*/, "").trim();
    if (afterTime && !STARTS_WITH_TIME.test(afterTime)) return afterTime;
  }
  const withoutTime = activityText
    .replace(/^\*?\*?\d{1,2}[:.h]\d{2}[-–\s—]*\*?\*?/, "")
    .replace(/^[\s\-–:]+/, "")
    .trim();
  const firstChunk = withoutTime.split(/[:—\n]/)[0].replace(/\*\*/g, "").trim();
  return firstChunk.slice(0, 80);
}

export function detectPlaceType(text: string): "restaurant" | "hotel" | "museum" | "monument" | "other" {
  const t = text.toLowerCase();
  if (/restaurante|restauraci[oó]n|gastro|cena\b|almuerzo|desayuno|caf[eé]|cafeter[ií]a|\bbar\b|tapas|bodega|tasca|taberna|marisquer|terraza/.test(t)) return "restaurant";
  if (/hotel|hostal|alojamiento|apartamento|b&b|posada|parador|check.?in|check.?out/.test(t)) return "hotel";
  if (/museo|galer[ií]a|exposici[oó]n/.test(t)) return "museum";
  if (/catedral|iglesia|bas[ií]lica|monasterio|convento|templo|palacio|castillo|fortaleza|ermita/.test(t)) return "monument";
  return "other";
}

function getOpenStatus(openingHours: string): "open" | "closed" | null {
  const h = openingHours.trim().toLowerCase();
  if (h === "24/7") return "open";
  const now = new Date();
  const dayIndex = now.getDay();
  const osmDayNames = ["su", "mo", "tu", "we", "th", "fr", "sa"];
  const todayCode = osmDayNames[dayIndex];
  const timeRangeRe = /(\d{1,2}):(\d{2})-(\d{1,2}):(\d{2})/;
  const rules = openingHours.split(";").map((r) => r.trim());
  for (const rule of rules) {
    const match = rule.match(timeRangeRe);
    if (!match) continue;
    const [, shStr, smStr, ehStr, emStr] = match;
    const startMins = parseInt(shStr) * 60 + parseInt(smStr);
    const endMins = parseInt(ehStr) * 60 + parseInt(emStr);
    const nowMins = now.getHours() * 60 + now.getMinutes();
    const dayPart = rule.slice(0, rule.indexOf(match[0])).toLowerCase().trim();
    let appliesToday = false;
    if (!dayPart) {
      appliesToday = true;
    } else {
      const daySpecs = dayPart.split(",").map((d) => d.trim());
      for (const spec of daySpecs) {
        const rangeMatch = spec.match(/^([a-z]{2})-([a-z]{2})$/);
        if (rangeMatch) {
          const startIdx = osmDayNames.indexOf(rangeMatch[1]);
          const endIdx = osmDayNames.indexOf(rangeMatch[2]);
          if (startIdx !== -1 && endIdx !== -1) {
            if (startIdx <= endIdx) { if (dayIndex >= startIdx && dayIndex <= endIdx) appliesToday = true; }
            else { if (dayIndex >= startIdx || dayIndex <= endIdx) appliesToday = true; }
          }
        } else if (osmDayNames.includes(spec)) {
          if (spec === todayCode) appliesToday = true;
        }
      }
    }
    if (appliesToday) return nowMins >= startMins && nowMins < endMins ? "open" : "closed";
  }
  return null;
}

function formatOpeningHours(raw: string): string {
  return raw
    .replace(/\bMo\b/g, "Lu").replace(/\bTu\b/g, "Ma").replace(/\bWe\b/g, "Mi")
    .replace(/\bTh\b/g, "Ju").replace(/\bFr\b/g, "Vi").replace(/\bSa\b/g, "Sá")
    .replace(/\bSu\b/g, "Do").replace(/;/g, " · ");
}

interface ActivitySheetProps {
  visible: boolean;
  activityText: string;
  destinations: string;
  onClose: () => void;
}

export function ActivitySheet({ visible, activityText, destinations, onClose }: ActivitySheetProps) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const slideAnim = useRef(new Animated.Value(SCREEN_HEIGHT)).current;

  const [coords, setCoords] = useState<{ lat: number; lon: number } | null>(null);
  const [geocoding, setGeocoding] = useState(false);
  const [placeInfo, setPlaceInfo] = useState<PlaceInfo | null>(null);
  const [loadingInfo, setLoadingInfo] = useState(false);
  const loadedKey = useRef("");

  const placeName = extractPlaceName(activityText);
  const placeType = detectPlaceType(activityText);
  const domain = process.env.EXPO_PUBLIC_DOMAIN ?? "";

  const cleanText = activityText.replace(/\*\*(.+?)\*\*/g, "$1").replace(/\*(.+?)\*/g, "$1").trim();

  useEffect(() => {
    if (visible) {
      Animated.spring(slideAnim, {
        toValue: 0,
        useNativeDriver: true,
        tension: 65,
        friction: 11,
      }).start();
    } else {
      Animated.timing(slideAnim, {
        toValue: SCREEN_HEIGHT,
        duration: 250,
        useNativeDriver: true,
      }).start();
    }
  }, [visible, slideAnim]);

  useEffect(() => {
    if (!visible) {
      loadedKey.current = "";
      setCoords(null);
      setPlaceInfo(null);
      return;
    }
    const key = `${placeName}|${destinations}`;
    if (loadedKey.current === key) return;
    loadedKey.current = key;
    setCoords(null);
    setPlaceInfo(null);
    if (!placeName) return;
    setGeocoding(true);
    geocodePlace(`${placeName}, ${destinations}`).then((result) => {
      setCoords(result);
      setGeocoding(false);
      if (result && domain) {
        setLoadingInfo(true);
        fetchPlaceInfo(placeName, result.lat, result.lon, domain).then((info) => {
          setPlaceInfo(info);
          setLoadingInfo(false);
        });
      }
    });
  }, [visible, placeName, destinations, domain]);

  const gmapsUrl = placeName
    ? `https://www.google.com/maps/search/${encodeURIComponent(`${placeName} ${destinations}`)}`
    : null;
  const webUrl = `https://www.google.com/search?q=${encodeURIComponent(`${placeName} ${destinations}`)}`;

  const [bookingUrl, bookingLabel] =
    placeType === "restaurant"
      ? [`https://www.thefork.es/buscar?searchQuery=${encodeURIComponent(placeName)}`, "Buscar reserva"]
      : placeType === "hotel"
        ? [`https://www.booking.com/search.html?ss=${encodeURIComponent(`${placeName} ${destinations}`)}`, "Ver disponibilidad"]
        : placeType === "museum" || placeType === "monument"
          ? [`https://www.google.com/search?q=${encodeURIComponent(`${placeName} entradas tickets`)}`, "Comprar entradas"]
          : [null, null];

  const placeIcon =
    placeType === "restaurant" ? "restaurant-outline"
      : placeType === "hotel" ? "bed-outline"
        : placeType === "museum" ? "book-outline"
          : placeType === "monument" ? "business-outline"
            : "location-outline";

  const openStatus = placeInfo?.openingHours ? getOpenStatus(placeInfo.openingHours) : null;
  const isWeb = Platform.OS === "web";
  const st = sheetStyles(colors, insets);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={st.overlay}>
        <TouchableOpacity style={st.backdrop} onPress={onClose} activeOpacity={1} />
        <Animated.View
          style={[st.sheet, { transform: [{ translateY: slideAnim }], paddingBottom: isWeb ? insets.bottom + 34 : insets.bottom + 16 }]}
        >
          <View style={st.handle} />

          <View style={st.sheetHeader}>
            <View style={st.sheetTitleRow}>
              <Ionicons name={placeIcon as "location-outline"} size={18} color={colors.primary} />
              <Text style={st.sheetTitle} numberOfLines={2}>{placeName || "Actividad"}</Text>
              <TouchableOpacity onPress={onClose} style={st.closeBtn}>
                <Ionicons name="close" size={20} color={colors.mutedForeground} />
              </TouchableOpacity>
            </View>
            <Text style={st.sheetDesc} numberOfLines={3}>{cleanText}</Text>
          </View>

          <ScrollView style={st.sheetBody} showsVerticalScrollIndicator={false}>
            {geocoding ? (
              <View style={st.geocodingRow}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text style={st.geocodingText}>Buscando ubicación…</Text>
              </View>
            ) : coords ? (
              <TouchableOpacity
                style={st.mapBtn}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  if (gmapsUrl) Linking.openURL(gmapsUrl);
                }}
                activeOpacity={0.8}
              >
                <View style={st.mapPlaceholder}>
                  <Ionicons name="map-outline" size={32} color={colors.primary} style={{ opacity: 0.7 }} />
                  <Text style={st.mapPlaceholderText}>
                    {coords.lat.toFixed(4)}, {coords.lon.toFixed(4)}
                  </Text>
                  <View style={st.openMapsChip}>
                    <Ionicons name="open-outline" size={12} color={colors.primaryForeground} />
                    <Text style={st.openMapsChipText}>Abrir en Maps</Text>
                  </View>
                </View>
              </TouchableOpacity>
            ) : (
              <View style={st.noLocationBox}>
                <Ionicons name="location-outline" size={24} color={colors.mutedForeground} style={{ opacity: 0.4 }} />
                <Text style={st.noLocationText}>Ubicación no encontrada</Text>
              </View>
            )}

            {coords && (loadingInfo || placeInfo) ? (
              <View style={st.infoBox}>
                {loadingInfo ? (
                  <View style={st.infoLoadRow}>
                    <ActivityIndicator size="small" color={colors.mutedForeground} />
                    <Text style={st.infoLoadText}>Buscando horarios…</Text>
                  </View>
                ) : placeInfo ? (
                  <>
                    {placeInfo.openingHours ? (
                      <View style={st.infoRow}>
                        <Ionicons name="time-outline" size={16} color={colors.mutedForeground} />
                        <View style={{ flex: 1, gap: 4 }}>
                          <Text style={st.infoText}>{formatOpeningHours(placeInfo.openingHours)}</Text>
                          {openStatus === "open" ? (
                            <View style={[st.statusChip, { backgroundColor: "#22c55e20" }]}>
                              <Text style={[st.statusChipText, { color: "#16a34a" }]}>Abierto ahora</Text>
                            </View>
                          ) : openStatus === "closed" ? (
                            <View style={[st.statusChip, { backgroundColor: colors.destructive + "20" }]}>
                              <Text style={[st.statusChipText, { color: colors.destructive }]}>Cerrado ahora</Text>
                            </View>
                          ) : null}
                        </View>
                      </View>
                    ) : null}
                    {placeInfo.phone ? (
                      <TouchableOpacity
                        style={st.infoRow}
                        onPress={() => Linking.openURL(`tel:${placeInfo.phone}`)}
                      >
                        <Ionicons name="call-outline" size={16} color={colors.mutedForeground} />
                        <Text style={[st.infoText, { color: colors.primary }]}>{placeInfo.phone}</Text>
                      </TouchableOpacity>
                    ) : null}
                    {placeInfo.website ? (
                      <TouchableOpacity
                        style={st.infoRow}
                        onPress={() => Linking.openURL(placeInfo.website!)}
                      >
                        <Ionicons name="globe-outline" size={16} color={colors.mutedForeground} />
                        <Text style={[st.infoText, { color: colors.primary, flex: 1 }]} numberOfLines={1}>
                          {placeInfo.website.replace(/^https?:\/\/(www\.)?/, "")}
                        </Text>
                      </TouchableOpacity>
                    ) : null}
                  </>
                ) : null}
              </View>
            ) : null}

            <View style={st.actionBtns}>
              {gmapsUrl ? (
                <TouchableOpacity
                  style={st.actionBtn}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    Linking.openURL(gmapsUrl);
                  }}
                  activeOpacity={0.8}
                >
                  <Ionicons name="navigate-outline" size={18} color={colors.foreground} />
                  <Text style={st.actionBtnText}>Google Maps</Text>
                  <Ionicons name="open-outline" size={14} color={colors.mutedForeground} style={st.actionBtnArrow} />
                </TouchableOpacity>
              ) : null}

              <TouchableOpacity
                style={st.actionBtn}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  Linking.openURL(webUrl);
                }}
                activeOpacity={0.8}
              >
                <Ionicons name="search-outline" size={18} color={colors.foreground} />
                <Text style={st.actionBtnText}>Buscar en la web</Text>
                <Ionicons name="open-outline" size={14} color={colors.mutedForeground} style={st.actionBtnArrow} />
              </TouchableOpacity>

              {bookingUrl && bookingLabel ? (
                <TouchableOpacity
                  style={st.actionBtn}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    Linking.openURL(bookingUrl);
                  }}
                  activeOpacity={0.8}
                >
                  <Ionicons name="ticket-outline" size={18} color={colors.foreground} />
                  <Text style={st.actionBtnText}>{bookingLabel}</Text>
                  <Ionicons name="open-outline" size={14} color={colors.mutedForeground} style={st.actionBtnArrow} />
                </TouchableOpacity>
              ) : null}
            </View>
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

function sheetStyles(colors: ReturnType<typeof import("@/hooks/useColors").useColors>, insets: { bottom: number }) {
  return StyleSheet.create({
    overlay: {
      flex: 1,
      justifyContent: "flex-end",
    },
    backdrop: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: "rgba(0,0,0,0.45)",
    },
    sheet: {
      backgroundColor: colors.background,
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      maxHeight: SCREEN_HEIGHT * 0.85,
      minHeight: 300,
    },
    handle: {
      width: 36,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.border,
      alignSelf: "center",
      marginTop: 10,
      marginBottom: 4,
    },
    sheetHeader: {
      paddingHorizontal: 20,
      paddingVertical: 14,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      gap: 6,
    },
    sheetTitleRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 8,
    },
    sheetTitle: {
      flex: 1,
      fontSize: 17,
      fontFamily: "Inter_600SemiBold",
      color: colors.foreground,
    },
    closeBtn: {
      padding: 2,
    },
    sheetDesc: {
      fontSize: 13,
      fontFamily: "Inter_400Regular",
      color: colors.mutedForeground,
      lineHeight: 18,
    },
    sheetBody: {
      paddingHorizontal: 20,
      paddingTop: 16,
    },
    geocodingRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingVertical: 20,
      justifyContent: "center",
    },
    geocodingText: {
      fontSize: 14,
      fontFamily: "Inter_400Regular",
      color: colors.mutedForeground,
    },
    mapBtn: {
      borderRadius: colors.radius,
      overflow: "hidden",
      marginBottom: 16,
    },
    mapPlaceholder: {
      height: 140,
      backgroundColor: colors.muted,
      borderRadius: colors.radius,
      borderWidth: 1,
      borderColor: colors.border,
      justifyContent: "center",
      alignItems: "center",
      gap: 8,
    },
    mapPlaceholderText: {
      fontSize: 12,
      fontFamily: "Inter_400Regular",
      color: colors.mutedForeground,
    },
    openMapsChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      backgroundColor: colors.primary,
      borderRadius: 12,
      paddingHorizontal: 10,
      paddingVertical: 4,
    },
    openMapsChipText: {
      fontSize: 12,
      fontFamily: "Inter_500Medium",
      color: colors.primaryForeground,
    },
    noLocationBox: {
      height: 100,
      justifyContent: "center",
      alignItems: "center",
      gap: 8,
      backgroundColor: colors.muted,
      borderRadius: colors.radius,
      marginBottom: 16,
    },
    noLocationText: {
      fontSize: 13,
      fontFamily: "Inter_400Regular",
      color: colors.mutedForeground,
    },
    infoBox: {
      backgroundColor: colors.card,
      borderRadius: colors.radius,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 14,
      marginBottom: 16,
      gap: 12,
    },
    infoRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 10,
    },
    infoText: {
      flex: 1,
      fontSize: 13,
      fontFamily: "Inter_400Regular",
      color: colors.foreground,
      lineHeight: 18,
    },
    statusChip: {
      alignSelf: "flex-start",
      borderRadius: 6,
      paddingHorizontal: 8,
      paddingVertical: 3,
    },
    statusChipText: {
      fontSize: 11,
      fontFamily: "Inter_500Medium",
    },
    infoLoadRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    infoLoadText: {
      fontSize: 13,
      fontFamily: "Inter_400Regular",
      color: colors.mutedForeground,
    },
    actionBtns: {
      gap: 10,
      marginBottom: 8,
    },
    actionBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      backgroundColor: colors.muted,
      borderRadius: colors.radius,
      borderWidth: 1,
      borderColor: colors.border,
      paddingVertical: 13,
      paddingHorizontal: 16,
    },
    actionBtnText: {
      flex: 1,
      fontSize: 15,
      fontFamily: "Inter_500Medium",
      color: colors.foreground,
    },
    actionBtnArrow: {
      opacity: 0.5,
    },
  });
}
