import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  Platform,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useGetTrip, useGetTripItinerary } from "@workspace/api-client-react";
import { useColors } from "@/hooks/useColors";
import { ActivitySheet, extractPlaceName } from "@/components/ActivitySheet";
import { TripMapView } from "@/components/TripMapView";

type ActiveTab = "itinerary" | "map";

type DaySection = {
  title: string;
  content: string;
  dayNum: number;
};

type ParsedItinerary = {
  preamble: string;
  postamble: string;
  days: DaySection[];
};

function parseDays(content: string): ParsedItinerary {
  const dayRegex = /^(#{1,3}\s*(?:DÍA|Día|Day)\s+(\d+)[^\n]*)/gim;
  const positions: Array<{ index: number; header: string; dayNum: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = dayRegex.exec(content)) !== null) {
    positions.push({ index: m.index, header: m[1], dayNum: parseInt(m[2]) });
  }
  if (positions.length === 0) return { preamble: content, postamble: "", days: [] };
  const preamble = content.slice(0, positions[0].index);
  const days = positions.map((pos, i) => {
    const isLast = i + 1 >= positions.length;
    const end = isLast ? content.length : positions[i + 1].index;
    return { title: pos.header, dayNum: pos.dayNum, content: content.slice(pos.index, end) };
  });
  return { preamble, postamble: "", days };
}

const TIMED_ACTIVITY_RE = /^(\*\*)?(\d{1,2})[:.h]\d{2}/;

function parseActivities(dayContent: string): string[] {
  return dayContent
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => TIMED_ACTIVITY_RE.test(l) || l.startsWith("- **") || l.startsWith("* **"));
}

function renderMarkdownLine(line: string, colors: ReturnType<typeof import("@/hooks/useColors").useColors>): React.ReactNode {
  if (!line.trim()) return null;
  const cleanLine = line
    .replace(/^#{1,6}\s*/, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/\*(.+?)\*/g, "$1")
    .replace(/^[-*]\s/, "• ")
    .trim();
  const isHeading = /^#{1,6}\s/.test(line);
  const isBullet = /^[-*]\s/.test(line);
  const hasTime = TIMED_ACTIVITY_RE.test(line.trim());
  if (isHeading) {
    return (
      <Text style={[
        { fontSize: 15, fontFamily: "Inter_600SemiBold", color: colors.foreground, marginTop: 14, marginBottom: 4 },
      ]}>
        {cleanLine}
      </Text>
    );
  }
  if (hasTime || isBullet) {
    return (
      <Text style={{ fontSize: 14, fontFamily: "Inter_400Regular", color: colors.foreground, lineHeight: 20, marginBottom: 4, paddingLeft: 8 }}>
        {cleanLine}
      </Text>
    );
  }
  return (
    <Text style={{ fontSize: 14, fontFamily: "Inter_400Regular", color: colors.foreground + "CC", lineHeight: 20, marginBottom: 4 }}>
      {cleanLine}
    </Text>
  );
}

function DaySection({
  day,
  colors,
  onActivityPress,
}: {
  day: DaySection;
  colors: ReturnType<typeof import("@/hooks/useColors").useColors>;
  onActivityPress: (text: string) => void;
}) {
  const [expanded, setExpanded] = useState(true);
  const activities = parseActivities(day.content);
  const dayTitle = day.title.replace(/^#{1,6}\s*/, "").trim();

  return (
    <View style={dayStyles(colors).container}>
      <TouchableOpacity
        style={dayStyles(colors).header}
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          setExpanded(!expanded);
        }}
        activeOpacity={0.8}
      >
        <View style={dayStyles(colors).dayNumBadge}>
          <Text style={dayStyles(colors).dayNumText}>{day.dayNum}</Text>
        </View>
        <Text style={dayStyles(colors).dayTitle} numberOfLines={2}>{dayTitle.replace(/^(?:DÍA|Día|Day)\s+\d+\s*[–-]?\s*/i, "")}</Text>
        <Ionicons name={expanded ? "chevron-up" : "chevron-down"} size={18} color={colors.mutedForeground} />
      </TouchableOpacity>

      {expanded ? (
        <View style={dayStyles(colors).body}>
          {activities.length > 0 ? (
            activities.map((activity, idx) => {
              const name = extractPlaceName(activity);
              const cleanLine = activity
                .replace(/\*\*(.+?)\*\*/g, "$1")
                .replace(/^[-*]\s/, "")
                .trim();
              return (
                <TouchableOpacity
                  key={idx}
                  style={dayStyles(colors).activityRow}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                    onActivityPress(activity);
                  }}
                  activeOpacity={0.75}
                  testID={`activity-${idx}`}
                >
                  <View style={dayStyles(colors).activityDot} />
                  <View style={{ flex: 1 }}>
                    {name ? (
                      <Text style={dayStyles(colors).activityName}>{name}</Text>
                    ) : null}
                    <Text style={dayStyles(colors).activityText} numberOfLines={2}>
                      {cleanLine}
                    </Text>
                  </View>
                  <Ionicons name="information-circle-outline" size={18} color={colors.primary} style={{ opacity: 0.7 }} />
                </TouchableOpacity>
              );
            })
          ) : (
            <View style={dayStyles(colors).contentBlock}>
              {day.content.split("\n").filter(l => l.trim()).slice(1).map((line, idx) => (
                <React.Fragment key={idx}>
                  {renderMarkdownLine(line, colors)}
                </React.Fragment>
              ))}
            </View>
          )}
        </View>
      ) : null}
    </View>
  );
}

const dayStyles = (colors: ReturnType<typeof import("@/hooks/useColors").useColors>) =>
  StyleSheet.create({
    container: {
      backgroundColor: colors.card,
      borderRadius: colors.radius,
      borderWidth: 1,
      borderColor: colors.border,
      marginBottom: 12,
      overflow: "hidden",
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      padding: 14,
    },
    dayNumBadge: {
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: colors.primary,
      justifyContent: "center",
      alignItems: "center",
    },
    dayNumText: {
      fontSize: 14,
      fontFamily: "Inter_700Bold",
      color: colors.primaryForeground,
    },
    dayTitle: {
      flex: 1,
      fontSize: 15,
      fontFamily: "Inter_600SemiBold",
      color: colors.foreground,
    },
    body: {
      borderTopWidth: 1,
      borderTopColor: colors.border,
      paddingHorizontal: 14,
      paddingVertical: 12,
      gap: 2,
    },
    activityRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingVertical: 10,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    activityDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: colors.primary,
      opacity: 0.7,
    },
    activityName: {
      fontSize: 14,
      fontFamily: "Inter_600SemiBold",
      color: colors.foreground,
      marginBottom: 2,
    },
    activityText: {
      fontSize: 13,
      fontFamily: "Inter_400Regular",
      color: colors.mutedForeground,
      lineHeight: 18,
    },
    contentBlock: {
      gap: 2,
    },
  });

const STATUS_LABELS: Record<string, string> = {
  draft: "Borrador",
  generating: "Generando…",
  ready: "Listo",
};

export default function TripDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const tripId = Number(id);
  const router = useRouter();
  const colors = useColors();
  const insets = useSafeAreaInsets();

  const { data: trip, isLoading: tripLoading, refetch: refetchTrip } = useGetTrip(tripId);

  const { data: itinerary, isLoading: itineraryLoading, refetch: refetchItinerary } = useGetTripItinerary(tripId);

  const [selectedActivity, setSelectedActivity] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState<ActiveTab>("itinerary");

  const parsed = useMemo<ParsedItinerary>(() => {
    if (!itinerary?.content) return { preamble: "", postamble: "", days: [] };
    return parseDays(itinerary.content);
  }, [itinerary?.content]);

  const isWeb = Platform.OS === "web";
  const topPad = isWeb ? insets.top + 67 : insets.top;
  const bottomPad = isWeb ? insets.bottom + 34 : insets.bottom + 16;

  const handleRefresh = async () => {
    setRefreshing(true);
    await Promise.all([refetchTrip(), refetchItinerary()]);
    setRefreshing(false);
  };

  const st = tripStyles(colors);

  if (tripLoading) {
    return (
      <View style={[st.root, { justifyContent: "center", alignItems: "center" }]}>
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }

  if (!trip) {
    return (
      <View style={[st.root, { paddingTop: topPad }]}>
        <TouchableOpacity style={st.backBtn} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={22} color={colors.foreground} />
        </TouchableOpacity>
        <View style={st.emptyCenter}>
          <Ionicons name="alert-circle-outline" size={48} color={colors.mutedForeground} style={{ opacity: 0.5 }} />
          <Text style={st.emptyTitle}>Viaje no encontrado</Text>
        </View>
      </View>
    );
  }

  const statusLabel = STATUS_LABELS[trip.status] ?? "Borrador";
  const statusColor =
    trip.status === "ready" ? colors.primary
      : trip.status === "generating" ? colors.accent
        : colors.mutedForeground;

  const hasItinerary = !!itinerary && parsed.days.length > 0;

  return (
    <View style={st.root}>
      <View style={[st.header, { paddingTop: topPad + 12 }]}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={st.backBtn}
          testID="back-btn"
        >
          <Ionicons name="arrow-back" size={22} color={colors.foreground} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={st.headerTitle} numberOfLines={1}>{trip.title}</Text>
          <View style={st.statusRow}>
            <Ionicons name="location-outline" size={13} color={colors.mutedForeground} />
            <Text style={st.headerDest} numberOfLines={1}>{trip.destinations}</Text>
            <View style={[st.statusBadge, { backgroundColor: statusColor + "20" }]}>
              <Text style={[st.statusText, { color: statusColor }]}>{statusLabel}</Text>
            </View>
          </View>
        </View>
      </View>

      <View style={st.tabBar}>
        <TouchableOpacity
          style={[st.tabItem, activeTab === "itinerary" && st.tabItemActive]}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            setActiveTab("itinerary");
          }}
          activeOpacity={0.8}
          testID="tab-itinerary"
        >
          <Ionicons
            name="list-outline"
            size={16}
            color={activeTab === "itinerary" ? colors.primary : colors.mutedForeground}
          />
          <Text style={[st.tabLabel, activeTab === "itinerary" && st.tabLabelActive]}>
            Itinerario
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[st.tabItem, activeTab === "map" && st.tabItemActive]}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            setActiveTab("map");
          }}
          activeOpacity={0.8}
          testID="tab-map"
        >
          <Ionicons
            name="map-outline"
            size={16}
            color={activeTab === "map" ? colors.primary : colors.mutedForeground}
          />
          <Text style={[st.tabLabel, activeTab === "map" && st.tabLabelActive]}>
            Mapa
          </Text>
        </TouchableOpacity>
      </View>

      {activeTab === "map" ? (
        hasItinerary ? (
          <TripMapView
            days={parsed.days}
            destinations={trip.destinations ?? ""}
            onActivityPress={(text) => setSelectedActivity(text)}
          />
        ) : (
          <View style={[st.noItineraryBox, { flex: 1 }]}>
            <Ionicons name="map-outline" size={40} color={colors.mutedForeground} style={{ opacity: 0.4 }} />
            <Text style={st.noItineraryTitle}>Sin itinerario aún</Text>
            <Text style={st.noItineraryBody}>
              El mapa aparece cuando el itinerario está generado.
            </Text>
          </View>
        )
      ) : (
        <ScrollView
          contentContainerStyle={[st.scrollContent, { paddingBottom: bottomPad }]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={colors.primary}
            />
          }
        >
          {(trip.startDate || trip.endDate || trip.numDays || trip.numTravelers) ? (
            <View style={st.metaRow}>
              {trip.startDate && trip.endDate ? (
                <View style={st.metaChip}>
                  <Ionicons name="calendar-outline" size={14} color={colors.mutedForeground} />
                  <Text style={st.metaChipText}>{trip.startDate} → {trip.endDate}</Text>
                </View>
              ) : trip.numDays ? (
                <View style={st.metaChip}>
                  <Ionicons name="calendar-outline" size={14} color={colors.mutedForeground} />
                  <Text style={st.metaChipText}>{trip.numDays} días</Text>
                </View>
              ) : null}
              {trip.numTravelers ? (
                <View style={st.metaChip}>
                  <Ionicons name="people-outline" size={14} color={colors.mutedForeground} />
                  <Text style={st.metaChipText}>
                    {trip.numTravelers} viajero{trip.numTravelers !== 1 ? "s" : ""}
                  </Text>
                </View>
              ) : null}
            </View>
          ) : null}

          {trip.status === "generating" ? (
            <View style={st.generatingBox}>
              <ActivityIndicator color={colors.accent} />
              <Text style={st.generatingText}>
                El itinerario se está generando en la app web…
              </Text>
            </View>
          ) : null}

          {itineraryLoading && !itinerary ? (
            <View style={st.loadingBox}>
              <ActivityIndicator color={colors.primary} />
              <Text style={st.loadingText}>Cargando itinerario…</Text>
            </View>
          ) : !itinerary ? (
            <View style={st.noItineraryBox}>
              <Ionicons name="document-outline" size={40} color={colors.mutedForeground} style={{ opacity: 0.4 }} />
              <Text style={st.noItineraryTitle}>Sin itinerario aún</Text>
              <Text style={st.noItineraryBody}>
                Genera el itinerario desde la app web de MOTA y aparecerá aquí.
              </Text>
            </View>
          ) : (
            <>
              {parsed.preamble.trim() ? (
                <View style={st.preambleBox}>
                  {parsed.preamble.split("\n").filter(l => l.trim()).map((line, idx) => (
                    <React.Fragment key={idx}>
                      {renderMarkdownLine(line, colors)}
                    </React.Fragment>
                  ))}
                </View>
              ) : null}

              {parsed.days.length > 0 ? (
                <View>
                  <Text style={st.sectionTitle}>
                    {parsed.days.length} día{parsed.days.length !== 1 ? "s" : ""}
                  </Text>
                  {parsed.days.map((day) => (
                    <DaySection
                      key={day.dayNum}
                      day={day}
                      colors={colors}
                      onActivityPress={(text) => setSelectedActivity(text)}
                    />
                  ))}
                </View>
              ) : (
                <View style={st.preambleBox}>
                  {itinerary.content.split("\n").map((line, idx) => (
                    <React.Fragment key={idx}>
                      {renderMarkdownLine(line, colors)}
                    </React.Fragment>
                  ))}
                </View>
              )}
            </>
          )}
        </ScrollView>
      )}

      <ActivitySheet
        visible={selectedActivity !== null}
        activityText={selectedActivity ?? ""}
        destinations={trip.destinations ?? ""}
        onClose={() => setSelectedActivity(null)}
      />
    </View>
  );
}

const tripStyles = (colors: ReturnType<typeof import("@/hooks/useColors").useColors>) =>
  StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: colors.background,
    },
    header: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 12,
      paddingHorizontal: 20,
      paddingBottom: 14,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      backgroundColor: colors.background,
    },
    backBtn: {
      padding: 4,
      marginTop: 2,
    },
    headerTitle: {
      fontSize: 18,
      fontFamily: "Inter_600SemiBold",
      color: colors.foreground,
    },
    statusRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      marginTop: 3,
    },
    headerDest: {
      flex: 1,
      fontSize: 13,
      fontFamily: "Inter_400Regular",
      color: colors.mutedForeground,
    },
    statusBadge: {
      borderRadius: 6,
      paddingHorizontal: 7,
      paddingVertical: 2,
    },
    statusText: {
      fontSize: 11,
      fontFamily: "Inter_500Medium",
    },
    scrollContent: {
      paddingHorizontal: 20,
      paddingTop: 16,
    },
    metaRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
      marginBottom: 16,
    },
    metaChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      backgroundColor: colors.muted,
      borderRadius: 8,
      paddingHorizontal: 10,
      paddingVertical: 6,
    },
    metaChipText: {
      fontSize: 13,
      fontFamily: "Inter_400Regular",
      color: colors.mutedForeground,
    },
    generatingBox: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      backgroundColor: colors.accent + "18",
      borderRadius: colors.radius,
      padding: 14,
      marginBottom: 16,
    },
    generatingText: {
      flex: 1,
      fontSize: 13,
      fontFamily: "Inter_400Regular",
      color: colors.accent,
    },
    loadingBox: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 12,
      paddingVertical: 40,
    },
    loadingText: {
      fontSize: 14,
      fontFamily: "Inter_400Regular",
      color: colors.mutedForeground,
    },
    noItineraryBox: {
      alignItems: "center",
      justifyContent: "center",
      paddingVertical: 48,
      gap: 12,
    },
    noItineraryTitle: {
      fontSize: 18,
      fontFamily: "Inter_600SemiBold",
      color: colors.foreground,
      textAlign: "center",
    },
    noItineraryBody: {
      fontSize: 14,
      fontFamily: "Inter_400Regular",
      color: colors.mutedForeground,
      textAlign: "center",
      lineHeight: 20,
      paddingHorizontal: 16,
    },
    preambleBox: {
      backgroundColor: colors.card,
      borderRadius: colors.radius,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 14,
      marginBottom: 16,
    },
    sectionTitle: {
      fontSize: 12,
      fontFamily: "Inter_600SemiBold",
      color: colors.mutedForeground,
      marginBottom: 12,
      textTransform: "uppercase",
      letterSpacing: 0.5,
    } as object,
    emptyCenter: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      gap: 12,
    },
    emptyTitle: {
      fontSize: 18,
      fontFamily: "Inter_600SemiBold",
      color: colors.foreground,
    },
    tabBar: {
      flexDirection: "row",
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      backgroundColor: colors.background,
    },
    tabItem: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      paddingVertical: 11,
      borderBottomWidth: 2,
      borderBottomColor: "transparent",
    },
    tabItemActive: {
      borderBottomColor: colors.primary,
    },
    tabLabel: {
      fontSize: 14,
      fontFamily: "Inter_500Medium",
      color: colors.mutedForeground,
    },
    tabLabelActive: {
      color: colors.primary,
      fontFamily: "Inter_600SemiBold",
    },
  });
