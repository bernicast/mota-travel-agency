import { useState, useEffect, useRef } from "react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  ExternalLink,
  Globe,
  Loader2,
  MapPin,
  Utensils,
  BedDouble,
  BookOpen,
  Landmark,
  Sparkles,
  Ticket,
  Clock,
  Phone,
} from "lucide-react";

const TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

interface CacheEntry<T> {
  value: T;
  expiry: number;
}

function lsGet<T>(key: string): T | undefined {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return undefined;
    const entry: CacheEntry<T> = JSON.parse(raw);
    if (Date.now() > entry.expiry) {
      localStorage.removeItem(key);
      return undefined;
    }
    return entry.value;
  } catch {
    return undefined;
  }
}

function lsSet<T>(key: string, value: T): void {
  try {
    const entry: CacheEntry<T> = { value, expiry: Date.now() + TTL_MS };
    localStorage.setItem(key, JSON.stringify(entry));
  } catch {
    // localStorage may be unavailable (private mode, quota exceeded) — ignore
  }
}

// In-memory layer for within-session deduplication (avoids JSON parse overhead)
const geocodeMemCache = new Map<string, { lat: number; lon: number } | null>();
const LS_GEOCODE_PREFIX = "mota_geocode_v3_";

const geocodeCache = {
  has(key: string): boolean {
    if (geocodeMemCache.has(key)) return true;
    return lsGet(`${LS_GEOCODE_PREFIX}${key}`) !== undefined;
  },
  get(key: string): { lat: number; lon: number } | null | undefined {
    if (geocodeMemCache.has(key)) return geocodeMemCache.get(key);
    const val = lsGet<{ lat: number; lon: number } | null>(`${LS_GEOCODE_PREFIX}${key}`);
    if (val !== undefined) geocodeMemCache.set(key, val);
    return val;
  },
  set(key: string, value: { lat: number; lon: number } | null): void {
    geocodeMemCache.set(key, value);
    lsSet(`${LS_GEOCODE_PREFIX}${key}`, value);
  },
};

interface PhotonResult {
  type: string;
  features: Array<{
    geometry: { type: string; coordinates: [number, number] };
    properties: Record<string, unknown>;
  }>;
}

// Photon (komoot) — free OSM geocoder with fuzzy matching, much better than Nominatim
// for finding local landmarks, parks, and restaurants.
// countrycodes "es,ad" → bias towards Spain center (Photon uses location bias, not hard filters)
const SPAIN_BIAS = { lat: "40.4", lon: "-3.7" };

export async function geocodePlace(
  query: string,
  countrycodes?: string,
): Promise<{ lat: number; lon: number } | null> {
  const cacheKey = countrycodes ? `${query}|cc=${countrycodes}` : query;
  if (geocodeCache.has(cacheKey)) {
    const cached = geocodeCache.get(cacheKey);
    return cached ?? null;
  }
  try {
    const useSpainBias = !!countrycodes && countrycodes.includes("es");
    const params = new URLSearchParams({ q: query, limit: "1", lang: "es" });
    if (useSpainBias) {
      params.set("lat", SPAIN_BIAS.lat);
      params.set("lon", SPAIN_BIAS.lon);
    }
    const res = await fetch(`https://photon.komoot.io/api/?${params}`, {
      headers: { "User-Agent": "MOTA-Travel-App/1.0" },
    });
    const data: PhotonResult = await res.json();
    const feature = data.features?.[0];
    const result = feature
      ? { lon: feature.geometry.coordinates[0], lat: feature.geometry.coordinates[1] }
      : null;
    geocodeCache.set(cacheKey, result);
    return result;
  } catch {
    geocodeCache.set(cacheKey, null);
    return null;
  }
}

interface PlaceInfo {
  openingHours: string | null;
  website: string | null;
  phone: string | null;
}

const placeInfoMemCache = new Map<string, PlaceInfo | null>();
const LS_PLACEINFO_PREFIX = "mota_placeinfo_v1_";

const placeInfoCache = {
  has(key: string): boolean {
    if (placeInfoMemCache.has(key)) return true;
    return lsGet(`${LS_PLACEINFO_PREFIX}${key}`) !== undefined;
  },
  get(key: string): PlaceInfo | null | undefined {
    if (placeInfoMemCache.has(key)) return placeInfoMemCache.get(key);
    const val = lsGet<PlaceInfo | null>(`${LS_PLACEINFO_PREFIX}${key}`);
    if (val !== undefined) placeInfoMemCache.set(key, val);
    return val;
  },
  set(key: string, value: PlaceInfo | null): void {
    placeInfoMemCache.set(key, value);
    lsSet(`${LS_PLACEINFO_PREFIX}${key}`, value);
  },
};

const placePhotoMemCache = new Map<string, string | null>();
const LS_PLACEPHOTO_PREFIX = "mota_placephoto_v1_";

const placePhotoCache = {
  has(key: string): boolean {
    if (placePhotoMemCache.has(key)) return true;
    return lsGet(`${LS_PLACEPHOTO_PREFIX}${key}`) !== undefined;
  },
  get(key: string): string | null | undefined {
    if (placePhotoMemCache.has(key)) return placePhotoMemCache.get(key);
    const val = lsGet<string | null>(`${LS_PLACEPHOTO_PREFIX}${key}`);
    if (val !== undefined) placePhotoMemCache.set(key, val);
    return val;
  },
  set(key: string, value: string | null): void {
    placePhotoMemCache.set(key, value);
    lsSet(`${LS_PLACEPHOTO_PREFIX}${key}`, value);
  },
};

async function fetchPlacePhoto(placeName: string, base: string): Promise<string | null> {
  if (placePhotoCache.has(placeName)) return placePhotoCache.get(placeName) ?? null;
  try {
    const res = await fetch(`${base}/api/trips/place-photo`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ placeName }),
    });
    if (!res.ok) {
      placePhotoCache.set(placeName, null);
      return null;
    }
    const data: { photoUrl: string | null } = await res.json();
    placePhotoCache.set(placeName, data.photoUrl ?? null);
    return data.photoUrl ?? null;
  } catch {
    placePhotoCache.set(placeName, null);
    return null;
  }
}

async function fetchPlaceInfo(
  placeName: string,
  lat: number,
  lon: number,
  base: string,
): Promise<PlaceInfo | null> {
  const key = `${placeName}|${lat}|${lon}`;
  if (placeInfoCache.has(key)) return placeInfoCache.get(key) ?? null;

  try {
    const res = await fetch(`${base}/api/trips/place-info`, {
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

/**
 * Determine open/closed status from an OSM opening_hours string.
 * Returns "open" | "closed" | null (null = cannot parse).
 */
function getOpenStatus(openingHours: string): "open" | "closed" | null {
  const h = openingHours.trim().toLowerCase();
  if (h === "24/7") return "open";

  const now = new Date();
  const dayIndex = now.getDay(); // 0 = Sun, 1 = Mon … 6 = Sat
  const osmDayNames = ["su", "mo", "tu", "we", "th", "fr", "sa"];
  const todayCode = osmDayNames[dayIndex];

  // Match simple patterns: "HH:MM-HH:MM" (applies all days)
  // or "Mo-Fr HH:MM-HH:MM" / "Mo,We,Fr HH:MM-HH:MM"
  const timeRangeRe = /(\d{1,2}):(\d{2})-(\d{1,2}):(\d{2})/;

  // Split by semicolons for rule sets, check if today matches any rule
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
      // No day prefix — applies every day
      appliesToday = true;
    } else {
      // Check each comma-separated day spec
      const daySpecs = dayPart.split(",").map((d) => d.trim());
      for (const spec of daySpecs) {
        // Range like "mo-fr"
        const rangeMatch = spec.match(/^([a-z]{2})-([a-z]{2})$/);
        if (rangeMatch) {
          const startIdx = osmDayNames.indexOf(rangeMatch[1]);
          const endIdx = osmDayNames.indexOf(rangeMatch[2]);
          if (startIdx !== -1 && endIdx !== -1) {
            // Handle wrap-around (e.g. Fr-Su)
            if (startIdx <= endIdx) {
              if (dayIndex >= startIdx && dayIndex <= endIdx) appliesToday = true;
            } else {
              if (dayIndex >= startIdx || dayIndex <= endIdx) appliesToday = true;
            }
          }
        } else if (osmDayNames.includes(spec)) {
          if (spec === todayCode) appliesToday = true;
        } else {
          // Full word day names (some OSM entries use "monday" etc.)
          const fullNames = ["sunday","monday","tuesday","wednesday","thursday","friday","saturday"];
          const fi = fullNames.indexOf(spec);
          if (fi === dayIndex) appliesToday = true;
        }
      }
    }

    if (appliesToday) {
      return nowMins >= startMins && nowMins < endMins ? "open" : "closed";
    }
  }
  return null;
}

export function detectPlaceType(
  text: string,
): "restaurant" | "hotel" | "museum" | "monument" | "other" {
  const t = text.toLowerCase();
  if (
    /restaurante|restauraci[oó]n|gastro|cena\b|almuerzo|desayuno|caf[eé]|cafeter[ií]a|\bbar\b|tapas|bodega|tasca|taberna|marisquer|terraza/.test(
      t,
    )
  )
    return "restaurant";
  if (/hotel|hostal|alojamiento|apartamento|b&b|posada|parador|check.?in|check.?out/.test(t))
    return "hotel";
  if (/museo|galer[ií]a|exposici[oó]n/.test(t)) return "museum";
  if (/catedral|iglesia|bas[ií]lica|monasterio|convento|templo|palacio|castillo|fortaleza|ermita/.test(t))
    return "monument";
  return "other";
}

const STARTS_WITH_TIME = /^\d{1,2}[:.h]\d{2}/;

// Bold text that describes an action rather than a place name
const BOLD_IS_ACTION_RE = /^(?:Salida|Llegada|Check.?(?:in|out)|Almuerzo|Cena|Desayuno|Paseo|Parada|Regreso|Traslado|Recogida|Partida|Visita|Vuelta|Inicio|Fin\b)/i;

// Capitalized place name following a Spanish preposition
const PLACE_AFTER_PREP_RE = /\b(?:desde|hacia|hasta|al?|en|por)\s+(?:el\s+|la\s+|los\s+|las\s+)?([A-ZÁÉÍÓÚÜÑ][^*.,\n]{1,50})/;

export function extractPlaceName(activityText: string): string {
  const boldSegments = [...activityText.matchAll(/\*\*(.+?)\*\*/g)].map((m) => m[1].trim());

  for (const bold of boldSegments) {
    // Bold starts with a time → extract the text after the time
    if (STARTS_WITH_TIME.test(bold)) {
      const afterTime = bold.replace(/^\d{1,2}[:.h]\d{2}[-–\s—]*/, "").trim();
      if (afterTime && !STARTS_WITH_TIME.test(afterTime)) {
        return afterTime;
      }
      continue;
    }

    // Bold is an action description (e.g. "Salida desde Bellaterra.") →
    // try to extract the place name from within it using prepositions
    if (BOLD_IS_ACTION_RE.test(bold)) {
      const m = bold.match(PLACE_AFTER_PREP_RE);
      if (m) {
        return m[1].replace(/[.,]+$/, "").trim();
      }
      // No place found inside this action bold — skip it, try the next bold
      continue;
    }

    // Bold is neither a time nor an action → it's a place name
    return bold;
  }

  // Fallback: strip the leading time and return the first meaningful chunk
  const withoutTime = activityText
    .replace(/^\*?\*?\d{1,2}[:.h]\d{2}[-–\s—]*\*?\*?/, "")
    .replace(/^[\s\-–:]+/, "")
    .trim();
  const firstChunk = withoutTime.split(/[:—\n]/)[0].replace(/\*\*/g, "").trim();
  return firstChunk.slice(0, 80);
}

export const TIMED_ACTIVITY_RE = /^(\*\*)?(\d{1,2})[:.h]\d{2}/;

/**
 * Builds the best Nominatim query for an activity line.
 * Prefers local context found in the activity text (e.g. a city mentioned as a
 * secondary bold) over the broader trip `destinations` string.
 */
export function buildGeocodingQuery(activityText: string, destinations: string): string {
  const placeName = extractPlaceName(activityText);
  if (!placeName) return destinations;

  // Collect all non-action, non-time bold segments
  const nonActionBolds = [...activityText.matchAll(/\*\*(.+?)\*\*/g)]
    .map((m) => m[1].trim())
    .filter((b) => !STARTS_WITH_TIME.test(b) && !BOLD_IS_ACTION_RE.test(b));

  // If there are two or more, the last one often names the local city/landmark
  if (nonActionBolds.length >= 2) {
    const localContext = nonActionBolds[nonActionBolds.length - 1];
    if (localContext !== placeName) {
      return `${placeName}, ${localContext}`;
    }
  }

  return `${placeName}, ${destinations}`;
}

interface ActivityInfoSheetProps {
  activityText: string;
  destinations: string;
  open: boolean;
  onClose: () => void;
  enableAlternatives?: boolean;
}

export function ActivityInfoSheet({
  activityText,
  destinations,
  open,
  onClose,
  enableAlternatives = false,
}: ActivityInfoSheetProps) {
  const [coords, setCoords] = useState<{ lat: number; lon: number } | null>(null);
  const [geocoding, setGeocoding] = useState(false);
  const [alternatives, setAlternatives] = useState<string[]>([]);
  const [loadingAlts, setLoadingAlts] = useState(false);
  const [placeInfo, setPlaceInfo] = useState<PlaceInfo | null>(null);
  const [loadingInfo, setLoadingInfo] = useState(false);
  const [placePhoto, setPlacePhoto] = useState<string | null>(null);
  const [loadingPhoto, setLoadingPhoto] = useState(false);
  const loadedKey = useRef<string>("");

  const placeName = extractPlaceName(activityText);
  const placeType = detectPlaceType(activityText);

  useEffect(() => {
    if (!open) {
      loadedKey.current = "";
      setAlternatives([]);
      setPlaceInfo(null);
      setPlacePhoto(null);
      return;
    }
    const key = `${placeName}|${destinations}`;
    if (loadedKey.current === key) return;
    loadedKey.current = key;
    setCoords(null);
    setPlaceInfo(null);
    setPlacePhoto(null);
    if (!placeName) return;

    const base = import.meta.env.BASE_URL.replace(/\/$/, "");

    // Fetch photo independently (doesn't need coords)
    setLoadingPhoto(true);
    fetchPlacePhoto(placeName, base).then((url) => {
      setPlacePhoto(url);
      setLoadingPhoto(false);
    });

    setGeocoding(true);
    geocodePlace(`${placeName}, ${destinations}`, "es,ad")
      .then((result) => (result ? result : geocodePlace(placeName, "es,ad")))
      .then((result) => (result ? result : geocodePlace(placeName)))
      .then((result) => {
        setCoords(result);
        setGeocoding(false);

        if (result) {
          setLoadingInfo(true);
          fetchPlaceInfo(placeName, result.lat, result.lon, base).then((info) => {
            setPlaceInfo(info);
            setLoadingInfo(false);
          });
        }
      });
  }, [open, placeName, destinations]);

  const handleAlternatives = async () => {
    setLoadingAlts(true);
    try {
      const base = import.meta.env.BASE_URL.replace(/\/$/, "");
      const res = await fetch(`${base}/api/trips/alternatives`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ placeName, placeType, destinations }),
      });
      if (res.ok) {
        const data: { alternatives?: string[] } = await res.json();
        setAlternatives(data.alternatives ?? []);
      }
    } catch {
      /* silent */
    } finally {
      setLoadingAlts(false);
    }
  };

  // Google Maps embed — works without API key; always resolves correctly even when
  // OSM geocoding fails (e.g. local parks, rural landmarks).
  const gmapsEmbedQuery = placeName
    ? `${placeName} ${destinations}`.trim()
    : null;
  const mapSrc = gmapsEmbedQuery
    ? `https://maps.google.com/maps?q=${encodeURIComponent(gmapsEmbedQuery)}&output=embed&hl=es&z=15`
    : null;

  const gmapsUrl = placeName
    ? `https://www.google.com/maps/search/${encodeURIComponent(`${placeName} ${destinations}`)}`
    : null;
  const webUrl = `https://www.google.com/search?q=${encodeURIComponent(`${placeName} ${destinations}`)}`;

  const [bookingUrl, bookingLabel] =
    placeType === "restaurant"
      ? [
          `https://www.thefork.es/buscar?searchQuery=${encodeURIComponent(placeName)}`,
          "Buscar reserva",
        ]
      : placeType === "hotel"
        ? [
            `https://www.booking.com/search.html?ss=${encodeURIComponent(`${placeName} ${destinations}`)}`,
            "Ver disponibilidad",
          ]
        : placeType === "museum" || placeType === "monument"
          ? [
              `https://www.google.com/search?q=${encodeURIComponent(`${placeName} entradas tickets`)}`,
              "Comprar entradas",
            ]
          : [null, null];

  const PlaceIcon =
    placeType === "restaurant"
      ? Utensils
      : placeType === "hotel"
        ? BedDouble
        : placeType === "museum"
          ? BookOpen
          : placeType === "monument"
            ? Landmark
            : MapPin;

  const cleanText = activityText
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/\*(.+?)\*/g, "$1")
    .trim();

  const showAltsBtn = enableAlternatives && (placeType === "restaurant" || placeType === "hotel");

  const openStatus = placeInfo?.openingHours ? getOpenStatus(placeInfo.openingHours) : null;

  // Format opening hours: replace OSM abbreviations with readable Spanish
  function formatOpeningHours(raw: string): string {
    return raw
      .replace(/\bMo\b/g, "Lu")
      .replace(/\bTu\b/g, "Ma")
      .replace(/\bWe\b/g, "Mi")
      .replace(/\bTh\b/g, "Ju")
      .replace(/\bFr\b/g, "Vi")
      .replace(/\bSa\b/g, "Sá")
      .replace(/\bSu\b/g, "Do")
      .replace(/;/g, " · ");
  }

  return (
    <Sheet open={open} onOpenChange={(v) => !v && onClose()}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-md flex flex-col gap-0 p-0 overflow-hidden"
      >
        <SheetHeader className="px-6 pt-6 pb-4 border-b border-border shrink-0">
          <div className="flex items-center gap-2">
            <PlaceIcon className="w-4 h-4 text-primary shrink-0" />
            <SheetTitle className="text-base font-semibold text-left leading-snug">
              {placeName || "Actividad"}
            </SheetTitle>
          </div>
          <SheetDescription className="text-left text-sm text-foreground/70 leading-relaxed line-clamp-3">
            {cleanText}
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {/* Place photo */}
          {(loadingPhoto || placePhoto) && (
            <div className="rounded-xl overflow-hidden border border-border bg-muted aspect-video relative">
              {loadingPhoto && !placePhoto ? (
                <div className="absolute inset-0 flex items-center justify-center">
                  <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
                </div>
              ) : placePhoto ? (
                <img
                  src={placePhoto}
                  alt={placeName}
                  className="w-full h-full object-cover"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).parentElement!.style.display = "none";
                  }}
                />
              ) : null}
            </div>
          )}

          {/* Map — Google Maps embed, no API key needed */}
          <div className="rounded-xl overflow-hidden border border-border bg-muted aspect-video relative">
            {mapSrc ? (
              <iframe
                src={mapSrc}
                width="100%"
                height="100%"
                style={{ border: 0 }}
                title={`Mapa de ${placeName}`}
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              />
            ) : (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-muted-foreground">
                <MapPin className="w-6 h-6 opacity-40" />
                <p className="text-xs">Ubicación no encontrada</p>
              </div>
            )}
          </div>

          {/* Real place info from OpenStreetMap */}
          {coords && (loadingInfo || placeInfo) && (
            <div className="rounded-xl border border-border bg-card px-4 py-3 space-y-2.5">
              {loadingInfo ? (
                <div className="flex items-center gap-2 text-muted-foreground text-sm">
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span>Buscando horarios e información…</span>
                </div>
              ) : placeInfo ? (
                <>
                  {placeInfo.openingHours && (
                    <div className="flex items-start gap-2 text-sm">
                      <Clock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-muted-foreground" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-foreground/80 break-words">
                            {formatOpeningHours(placeInfo.openingHours)}
                          </span>
                          {openStatus === "open" && (
                            <Badge
                              variant="outline"
                              className="text-xs border-green-500 text-green-600 dark:text-green-400 shrink-0"
                            >
                              Abierto ahora
                            </Badge>
                          )}
                          {openStatus === "closed" && (
                            <Badge
                              variant="outline"
                              className="text-xs border-red-400 text-red-500 shrink-0"
                            >
                              Cerrado ahora
                            </Badge>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                  {placeInfo.phone && (
                    <div className="flex items-center gap-2 text-sm">
                      <Phone className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />
                      <a
                        href={`tel:${placeInfo.phone}`}
                        className="text-foreground/80 hover:text-primary transition-colors"
                      >
                        {placeInfo.phone}
                      </a>
                    </div>
                  )}
                  {placeInfo.website && (
                    <div className="flex items-center gap-2 text-sm">
                      <Globe className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />
                      <a
                        href={placeInfo.website}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary hover:underline truncate"
                      >
                        {placeInfo.website.replace(/^https?:\/\/(www\.)?/, "")}
                      </a>
                    </div>
                  )}
                </>
              ) : null}
            </div>
          )}

          <div className="flex flex-col gap-2">
            {gmapsUrl && (
              <a href={gmapsUrl} target="_blank" rel="noopener noreferrer" className="block">
                <Button variant="outline" size="sm" className="w-full gap-2 justify-start">
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  Abrir en Google Maps
                  <ExternalLink className="w-3 h-3 ml-auto opacity-50" />
                </Button>
              </a>
            )}
            <a href={webUrl} target="_blank" rel="noopener noreferrer" className="block">
              <Button variant="outline" size="sm" className="w-full gap-2 justify-start">
                <Globe className="w-3.5 h-3.5 shrink-0" />
                Buscar en la web
                <ExternalLink className="w-3 h-3 ml-auto opacity-50" />
              </Button>
            </a>
            {bookingUrl && bookingLabel && (
              <a href={bookingUrl} target="_blank" rel="noopener noreferrer" className="block">
                <Button variant="outline" size="sm" className="w-full gap-2 justify-start">
                  <Ticket className="w-3.5 h-3.5 shrink-0" />
                  {bookingLabel}
                  <ExternalLink className="w-3 h-3 ml-auto opacity-50" />
                </Button>
              </a>
            )}
          </div>

          {showAltsBtn && (
            <div className="pt-2 border-t border-border">
              {alternatives.length === 0 ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="w-full text-muted-foreground gap-2"
                  onClick={handleAlternatives}
                  disabled={loadingAlts}
                >
                  {loadingAlts ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> Buscando alternativas...
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5" /> Ver alternativas cercanas
                    </>
                  )}
                </Button>
              ) : (
                <div className="space-y-2">
                  <p className="text-xs font-medium text-muted-foreground">Alternativas cercanas</p>
                  {alternatives.map((alt, i) => (
                    <div
                      key={i}
                      className="text-sm text-foreground/80 bg-muted/50 rounded-lg px-3 py-2 leading-snug"
                    >
                      {alt}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
