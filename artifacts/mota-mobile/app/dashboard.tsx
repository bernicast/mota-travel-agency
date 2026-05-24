import { useAuth, useUser } from "@clerk/expo";
import { useRouter } from "expo-router";
import React, { useCallback } from "react";
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  Platform,
  ActivityIndicator,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useListTrips } from "@workspace/api-client-react";
import { useColors } from "@/hooks/useColors";

type Trip = {
  id: number;
  title: string;
  destinations: string;
  status: "draft" | "generating" | "ready";
  startDate?: string | null;
  endDate?: string | null;
  numDays?: number | null;
  numTravelers: number;
};

const STATUS_CONFIG: Record<string, { label: string; color: string }> = {
  draft: { label: "Borrador", color: "muted" },
  generating: { label: "Generando…", color: "accent" },
  ready: { label: "Listo", color: "primary" },
};

function TripCard({
  trip,
  onPress,
  colors,
}: {
  trip: Trip;
  onPress: () => void;
  colors: ReturnType<typeof import("@/hooks/useColors").useColors>;
}) {
  const statusCfg = STATUS_CONFIG[trip.status] ?? STATUS_CONFIG.draft;
  const statusColor =
    statusCfg.color === "primary"
      ? colors.primary
      : statusCfg.color === "accent"
        ? colors.accent
        : colors.mutedForeground;

  const dateStr =
    trip.startDate && trip.endDate
      ? `${trip.startDate} → ${trip.endDate}`
      : trip.numDays
        ? `${trip.numDays} días`
        : null;

  return (
    <TouchableOpacity
      style={styles(colors).card}
      onPress={onPress}
      activeOpacity={0.85}
      testID={`trip-card-${trip.id}`}
    >
      <View style={styles(colors).cardTop}>
        <View style={styles(colors).cardTitleRow}>
          <Text style={styles(colors).cardTitle} numberOfLines={1}>
            {trip.title}
          </Text>
          <View style={[styles(colors).statusBadge, { backgroundColor: statusColor + "20" }]}>
            <Text style={[styles(colors).statusText, { color: statusColor }]}>
              {statusCfg.label}
            </Text>
          </View>
        </View>
        <View style={styles(colors).cardMeta}>
          <Ionicons name="location-outline" size={14} color={colors.mutedForeground} />
          <Text style={styles(colors).cardDest} numberOfLines={1}>
            {trip.destinations}
          </Text>
        </View>
      </View>
      <View style={styles(colors).cardBottom}>
        <View style={styles(colors).cardDetail}>
          {dateStr ? (
            <>
              <Ionicons name="calendar-outline" size={13} color={colors.mutedForeground} />
              <Text style={styles(colors).cardDetailText}>{dateStr}</Text>
            </>
          ) : null}
          <Ionicons name="people-outline" size={13} color={colors.mutedForeground} />
          <Text style={styles(colors).cardDetailText}>
            {trip.numTravelers} viajero{trip.numTravelers !== 1 ? "s" : ""}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.mutedForeground} />
      </View>
    </TouchableOpacity>
  );
}

export default function DashboardScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { signOut } = useAuth();
  const { user } = useUser();

  const { data: trips, isLoading, refetch, isRefetching } = useListTrips();

  const handleSignOut = useCallback(async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    await signOut();
    router.replace("/sign-in");
  }, [signOut, router]);

  const isWeb = Platform.OS === "web";
  const topPad = isWeb ? insets.top + 67 : insets.top;
  const bottomPad = isWeb ? insets.bottom + 34 : insets.bottom + 16;

  const st = styles(colors);

  const readyCount = trips?.filter((t) => t.status === "ready").length ?? 0;
  const draftCount = trips?.filter((t) => t.status === "draft").length ?? 0;
  const genCount = trips?.filter((t) => t.status === "generating").length ?? 0;

  const ListHeader = () => (
    <View style={{ paddingTop: topPad }}>
      <View style={st.topBar}>
        <View>
          <Text style={st.brandName}>MOTA</Text>
          <Text style={st.greeting}>
            Hola, {user?.firstName ?? "viajero"} 👋
          </Text>
        </View>
        <TouchableOpacity onPress={handleSignOut} style={st.signOutBtn} testID="sign-out-btn">
          <Ionicons name="log-out-outline" size={22} color={colors.mutedForeground} />
        </TouchableOpacity>
      </View>

      {trips && trips.length > 0 ? (
        <View style={st.statsRow}>
          <View style={st.statCard}>
            <Text style={st.statNum}>{trips.length}</Text>
            <Text style={st.statLabel}>Total</Text>
          </View>
          <View style={st.statCard}>
            <Text style={[st.statNum, { color: colors.primary }]}>{readyCount}</Text>
            <Text style={st.statLabel}>Listos</Text>
          </View>
          <View style={st.statCard}>
            <Text style={[st.statNum, { color: colors.accent }]}>{genCount}</Text>
            <Text style={st.statLabel}>En proceso</Text>
          </View>
          <View style={st.statCard}>
            <Text style={st.statNum}>{draftCount}</Text>
            <Text style={st.statLabel}>Borradores</Text>
          </View>
        </View>
      ) : null}

      <Text style={st.sectionTitle}>
        {trips && trips.length > 0 ? "Mis viajes" : ""}
      </Text>
    </View>
  );

  if (isLoading) {
    return (
      <View style={[st.root, { justifyContent: "center", alignItems: "center" }]}>
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }

  return (
    <View style={st.root}>
      <FlatList
        data={trips ?? []}
        keyExtractor={(item) => String(item.id)}
        renderItem={({ item }) => (
          <TripCard
            trip={item as Trip}
            colors={colors}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              router.push(`/trip/${item.id}`);
            }}
          />
        )}
        ListHeaderComponent={<ListHeader />}
        ListEmptyComponent={
          <View style={st.emptyState}>
            <Ionicons name="compass-outline" size={56} color={colors.mutedForeground} style={{ opacity: 0.5 }} />
            <Text style={st.emptyTitle}>Sin viajes aún</Text>
            <Text style={st.emptyBody}>
              Usa la app web de MOTA para planificar tu primer viaje y aparecerá aquí.
            </Text>
          </View>
        }
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: bottomPad, flexGrow: 1 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefetching}
            onRefresh={refetch}
            tintColor={colors.primary}
          />
        }
        scrollEnabled={!!trips?.length}
      />
    </View>
  );
}

function styles(colors: ReturnType<typeof import("@/hooks/useColors").useColors>) {
  return StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: colors.background,
    },
    topBar: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "flex-start",
      paddingVertical: 16,
    },
    brandName: {
      fontSize: 26,
      fontFamily: "Inter_700Bold",
      color: colors.primary,
      letterSpacing: -0.5,
    },
    greeting: {
      fontSize: 14,
      fontFamily: "Inter_400Regular",
      color: colors.mutedForeground,
      marginTop: 2,
    },
    signOutBtn: {
      padding: 8,
      marginTop: 4,
    },
    statsRow: {
      flexDirection: "row",
      gap: 10,
      marginBottom: 24,
    },
    statCard: {
      flex: 1,
      backgroundColor: colors.card,
      borderRadius: colors.radius,
      borderWidth: 1,
      borderColor: colors.border,
      paddingVertical: 12,
      alignItems: "center",
    },
    statNum: {
      fontSize: 22,
      fontFamily: "Inter_700Bold",
      color: colors.foreground,
    },
    statLabel: {
      fontSize: 11,
      fontFamily: "Inter_400Regular",
      color: colors.mutedForeground,
      marginTop: 2,
    },
    sectionTitle: {
      fontSize: 17,
      fontFamily: "Inter_600SemiBold",
      color: colors.foreground,
      marginBottom: 12,
    },
    card: {
      backgroundColor: colors.card,
      borderRadius: colors.radius,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 16,
      marginBottom: 12,
    },
    cardTop: {
      marginBottom: 12,
      gap: 6,
    },
    cardTitleRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    cardTitle: {
      flex: 1,
      fontSize: 16,
      fontFamily: "Inter_600SemiBold",
      color: colors.foreground,
    },
    statusBadge: {
      borderRadius: 6,
      paddingHorizontal: 8,
      paddingVertical: 3,
    },
    statusText: {
      fontSize: 11,
      fontFamily: "Inter_500Medium",
    },
    cardMeta: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
    },
    cardDest: {
      flex: 1,
      fontSize: 13,
      fontFamily: "Inter_400Regular",
      color: colors.mutedForeground,
    },
    cardBottom: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      borderTopWidth: 1,
      borderTopColor: colors.border,
      paddingTop: 12,
    },
    cardDetail: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      flex: 1,
    },
    cardDetailText: {
      fontSize: 12,
      fontFamily: "Inter_400Regular",
      color: colors.mutedForeground,
      marginRight: 8,
    },
    emptyState: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 32,
      paddingTop: 60,
      gap: 12,
    },
    emptyTitle: {
      fontSize: 18,
      fontFamily: "Inter_600SemiBold",
      color: colors.foreground,
      textAlign: "center",
    },
    emptyBody: {
      fontSize: 14,
      fontFamily: "Inter_400Regular",
      color: colors.mutedForeground,
      textAlign: "center",
      lineHeight: 20,
    },
  });
}
