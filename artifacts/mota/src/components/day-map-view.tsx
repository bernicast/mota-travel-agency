import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { extractPlaceName, TIMED_ACTIVITY_RE, ActivityInfoSheet } from "./activity-info-sheet";

interface PlaceData {
  activityText: string;
  placeName: string;
  index: number;
}

interface DayMapViewProps {
  activities: string[];
  destinations: string;
}

const MAX_STOPS = 10;

export function DayMapView({ activities, destinations }: DayMapViewProps) {
  const [activeActivity, setActiveActivity] = useState<string | null>(null);

  const timedActivities = activities.filter((a) => TIMED_ACTIVITY_RE.test(a.trim()));

  const places: PlaceData[] = timedActivities
    .flatMap((actText) => {
      const place = extractPlaceName(actText);
      return place ? [{ activityText: actText, placeName: place, index: 0 }] : [];
    })
    .slice(0, MAX_STOPS)
    .map((p, i) => ({ ...p, index: i + 1 }));

  if (places.length === 0) return null;

  // Embed: anchor on the first place of the day — same ?q= format as the activity sheet (works without API key)
  const firstQuery = encodeURIComponent(`${places[0].placeName} ${destinations}`);
  const mapSrc = `https://maps.google.com/maps?q=${firstQuery}&output=embed&hl=es&z=14`;

  // Full route URL: opens in new tab with all stops; users can send it to Google Maps app
  const routeSegments = places
    .map((p) => encodeURIComponent(`${p.placeName} ${destinations}`))
    .join("/");
  const routeUrl = `https://www.google.com/maps/dir/${routeSegments}/`;

  return (
    <div className="print:hidden mt-3 mb-1">
      <div className="rounded-xl overflow-hidden border border-border" style={{ height: 260 }}>
        <iframe
          src={mapSrc}
          width="100%"
          height="100%"
          style={{ border: 0 }}
          title="Mapa del día"
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
        />
      </div>

      {/* Route link */}
      <a
        href={routeUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-2 flex items-center gap-1.5 text-xs text-blue-600 hover:text-blue-700 font-medium w-fit"
      >
        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
        Ver ruta completa en Google Maps
      </a>

      {/* Legend */}
      <ol className="mt-2 mb-1 space-y-1">
        {places.map((place) => (
          <li
            key={place.index}
            className="flex items-start gap-2 text-xs text-foreground/80 cursor-pointer hover:text-foreground transition-colors"
            onClick={() => setActiveActivity(place.activityText)}
          >
            <span className="shrink-0 w-5 h-5 rounded-full bg-blue-600 text-white font-bold flex items-center justify-center text-[10px] mt-0.5">
              {place.index}
            </span>
            <span className="leading-snug">
              <span className="font-medium">{place.placeName}</span>
              {" — "}
              <span className="text-foreground/60">
                {place.activityText
                  .replace(/^\*?\*?\d{1,2}[:.h]\d{2}[-–\s—]*/, "")
                  .replace(/\*\*/g, "")
                  .trim()
                  .slice(0, 60)}
                {place.activityText.length > 80 ? "…" : ""}
              </span>
            </span>
          </li>
        ))}
      </ol>

      {activeActivity && (
        <ActivityInfoSheet
          activityText={activeActivity}
          destinations={destinations}
          open={!!activeActivity}
          onClose={() => setActiveActivity(null)}
          enableAlternatives
        />
      )}
    </div>
  );
}
