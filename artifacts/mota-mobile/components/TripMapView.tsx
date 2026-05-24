import React, { useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  Platform,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useColors } from "@/hooks/useColors";
import { extractPlaceName, geocodePlace } from "@/components/ActivitySheet";

type DaySection = {
  title: string;
  content: string;
  dayNum: number;
};

interface GeocodedActivity {
  text: string;
  placeName: string;
  dayNum: number;
  lat: number;
  lon: number;
}

interface TripMapViewProps {
  days: DaySection[];
  destinations: string;
  onActivityPress: (text: string) => void;
}

const DAY_COLORS = [
  "#3B82F6",
  "#10B981",
  "#F59E0B",
  "#EF4444",
  "#8B5CF6",
  "#EC4899",
  "#14B8A6",
  "#F97316",
  "#06B6D4",
  "#84CC16",
];

function getDayColor(dayNum: number): string {
  return DAY_COLORS[(dayNum - 1) % DAY_COLORS.length];
}

const TIMED_ACTIVITY_RE = /^(\*\*)?(\d{1,2})[:.h]\d{2}/;

function parseActivities(dayContent: string): string[] {
  return dayContent
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => TIMED_ACTIVITY_RE.test(l) || l.startsWith("- **") || l.startsWith("* **"));
}

export function TripMapView({ days, destinations, onActivityPress }: TripMapViewProps) {
  const colors = useColors();
  const [geocoded, setGeocoded] = useState<GeocodedActivity[]>([]);
  const [loading, setLoading] = useState(true);
  const prevKeyRef = useRef<string>("");

  useEffect(() => {
    const key = `${destinations}|${days.map((d) => d.dayNum + d.content.length).join(",")}`;
    if (prevKeyRef.current === key) return;
    prevKeyRef.current = key;

    setLoading(true);
    setGeocoded([]);

    const allActivities: { text: string; placeName: string; dayNum: number }[] = [];
    for (const day of days) {
      const acts = parseActivities(day.content);
      for (const act of acts) {
        const name = extractPlaceName(act);
        if (name) allActivities.push({ text: act, placeName: name, dayNum: day.dayNum });
      }
    }

    if (allActivities.length === 0) {
      setLoading(false);
      return;
    }

    Promise.all(
      allActivities.map(async (a) => {
        const coords = await geocodePlace(`${a.placeName}, ${destinations}`);
        if (!coords) return null;
        return { ...a, lat: coords.lat, lon: coords.lon } as GeocodedActivity;
      })
    ).then((results) => {
      setGeocoded(results.filter((r): r is GeocodedActivity => r !== null));
      setLoading(false);
    });
  }, [days, destinations]);

  if (Platform.OS === "web") {
    return (
      <View style={[styles.center, { backgroundColor: colors.muted }]}>
        <Ionicons name="map-outline" size={48} color={colors.mutedForeground} style={{ opacity: 0.4 }} />
        <Text style={{ fontSize: 15, fontFamily: "Inter_500Medium", color: colors.mutedForeground, marginTop: 12 }}>
          El mapa sólo está disponible en la app móvil
        </Text>
      </View>
    );
  }

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.primary} size="large" />
        <Text style={{ fontSize: 14, fontFamily: "Inter_400Regular", color: colors.mutedForeground, marginTop: 12 }}>
          Geocodificando actividades…
        </Text>
      </View>
    );
  }

  if (geocoded.length === 0) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <Ionicons name="location-outline" size={48} color={colors.mutedForeground} style={{ opacity: 0.4 }} />
        <Text style={{ fontSize: 15, fontFamily: "Inter_500Medium", color: colors.foreground, marginTop: 12 }}>
          Sin ubicaciones
        </Text>
        <Text style={{ fontSize: 13, fontFamily: "Inter_400Regular", color: colors.mutedForeground, marginTop: 6, textAlign: "center", paddingHorizontal: 32 }}>
          No se encontraron coordenadas para las actividades de este itinerario.
        </Text>
      </View>
    );
  }

  const lats = geocoded.map((g) => g.lat);
  const lons = geocoded.map((g) => g.lon);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLon = Math.min(...lons);
  const maxLon = Math.max(...lons);
  const centerLat = (minLat + maxLat) / 2;
  const centerLon = (minLon + maxLon) / 2;
  const latDelta = Math.max((maxLat - minLat) * 1.4, 0.05);
  const lonDelta = Math.max((maxLon - minLon) * 1.4, 0.05);

  const byDay = new Map<number, GeocodedActivity[]>();
  for (const g of geocoded) {
    if (!byDay.has(g.dayNum)) byDay.set(g.dayNum, []);
    byDay.get(g.dayNum)!.push(g);
  }

  return (
    <NativeMapView
      colors={colors}
      geocoded={geocoded}
      byDay={byDay}
      centerLat={centerLat}
      centerLon={centerLon}
      latDelta={latDelta}
      lonDelta={lonDelta}
      onActivityPress={onActivityPress}
    />
  );
}

function NativeMapView({
  colors,
  byDay,
  centerLat,
  centerLon,
  latDelta,
  lonDelta,
  onActivityPress,
}: {
  colors: ReturnType<typeof import("@/hooks/useColors").useColors>;
  geocoded: GeocodedActivity[];
  byDay: Map<number, GeocodedActivity[]>;
  centerLat: number;
  centerLon: number;
  latDelta: number;
  lonDelta: number;
  onActivityPress: (text: string) => void;
}) {
  const MapView = require("react-native-maps").default;
  const { Marker, Polyline } = require("react-native-maps");

  return (
    <View style={{ flex: 1 }}>
      <MapView
        style={{ flex: 1 }}
        initialRegion={{
          latitude: centerLat,
          longitude: centerLon,
          latitudeDelta: latDelta,
          longitudeDelta: lonDelta,
        }}
        showsUserLocation={false}
        showsCompass
        showsScale
      >
        {Array.from(byDay.entries()).map(([dayNum, activities]) => {
          const color = getDayColor(dayNum);
          const coords = activities.map((a) => ({ latitude: a.lat, longitude: a.lon }));
          return (
            <React.Fragment key={dayNum}>
              {coords.length > 1 && (
                <Polyline
                  coordinates={coords}
                  strokeColor={color}
                  strokeWidth={2.5}
                  lineDashPattern={[6, 4]}
                />
              )}
              {activities.map((activity, idx) => (
                <Marker
                  key={`${dayNum}-${idx}`}
                  coordinate={{ latitude: activity.lat, longitude: activity.lon }}
                  pinColor={color}
                  title={activity.placeName}
                  description={`Día ${activity.dayNum}`}
                  onPress={() => onActivityPress(activity.text)}
                />
              ))}
            </React.Fragment>
          );
        })}
      </MapView>

      <View style={legend(colors).container}>
        {Array.from(byDay.keys()).sort((a, b) => a - b).map((dayNum) => (
          <View key={dayNum} style={legend(colors).item}>
            <View style={[legend(colors).dot, { backgroundColor: getDayColor(dayNum) }]} />
            <Text style={legend(colors).label}>Día {dayNum}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
});

const legend = (colors: ReturnType<typeof import("@/hooks/useColors").useColors>) =>
  StyleSheet.create({
    container: {
      position: "absolute",
      top: 12,
      right: 12,
      backgroundColor: colors.background + "F0",
      borderRadius: 10,
      paddingHorizontal: 10,
      paddingVertical: 8,
      gap: 6,
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.1,
      shadowRadius: 4,
      elevation: 4,
    },
    item: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    dot: {
      width: 10,
      height: 10,
      borderRadius: 5,
    },
    label: {
      fontSize: 11,
      fontFamily: "Inter_500Medium",
      color: colors.foreground,
    },
  });
