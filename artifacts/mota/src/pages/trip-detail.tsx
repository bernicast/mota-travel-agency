import { useState, useRef, useCallback, useMemo, useEffect } from "react";
import { MarkdownContent } from "@/components/markdown-content";
import { DayMapView } from "@/components/day-map-view";
import { TIMED_ACTIVITY_RE } from "@/components/activity-info-sheet";
import { useLocation, useParams } from "wouter";
import { UserButton } from "@clerk/react";
import {
  useGetTrip,
  useGetTripItinerary,
  useShareTrip,
  useUnshareTrip,
  useListTripItineraries,
  useRateItinerary,
  useApproveDays,
  useDeleteItinerary,
  useListStageItineraries,
  useApproveStage,
  getGetTripQueryKey,
  getGetTripItineraryQueryKey,
  getListTripsQueryKey,
  getGetTripsSummaryQueryKey,
  getListTripItinerariesQueryKey,
  getListStageItinerariesQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import {
  ArrowLeft,
  ArrowRight,
  Sparkles,
  Map,
  MapPin,
  Users,
  Wallet,
  Calendar,
  CalendarPlus,
  RefreshCw,
  Download,
  Share2,
  Copy,
  Check,
  Link,
  X,
  Navigation,
  Car,
  PawPrint,
  Star,
  ThumbsUp,
  ThumbsDown,
  Pencil,
  History,
  DollarSign,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  Circle,
  MessageSquarePlus,
  Send,
  Save,
  BookmarkCheck,
  Trash2,
} from "lucide-react";

const STATUS_LABELS: Record<string, { label: string; variant: "default" | "secondary" | "outline" }> = {
  draft: { label: "Borrador", variant: "outline" },
  generating: { label: "Generando...", variant: "secondary" },
  ready: { label: "Listo", variant: "default" },
};

function safeParseJson(str: string | null | undefined): string[] {
  if (!str) return [];
  try { return JSON.parse(str); } catch { return [str]; }
}


function parseDays(content: string): { preamble: string; postamble: string; days: Array<{ title: string; content: string; dayNum: number }> } {
  const dayRegex = /^(#{1,3}\s*(?:DÍA|Día|Day)\s+(\d+)[^\n]*)/gim;
  const positions: Array<{ index: number; header: string; dayNum: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = dayRegex.exec(content)) !== null) {
    positions.push({ index: m.index, header: m[1], dayNum: parseInt(m[2]) });
  }
  if (positions.length === 0) return { preamble: content, postamble: "", days: [] };
  const preamble = content.slice(0, positions[0].index);

  // Detect postamble: any non-day heading (## / ###) that appears after the last day's opening line
  let postamble = "";
  const lastPos = positions[positions.length - 1];
  const lastDayRaw = content.slice(lastPos.index);
  const firstNl = lastDayRaw.indexOf("\n");
  const afterFirstLine = lastDayRaw.slice(firstNl + 1);
  const nonDayHeading = /^#{1,3}\s+(?!(?:DÍA|Día|Day)\s+\d)/im;
  const postambleMatch = nonDayHeading.exec(afterFirstLine);

  const days = positions.map((pos, i) => {
    const isLast = i + 1 >= positions.length;
    let end = isLast ? content.length : positions[i + 1].index;
    if (isLast && postambleMatch) {
      const postambleOffset = lastPos.index + firstNl + 1 + postambleMatch.index;
      end = postambleOffset;
      postamble = content.slice(postambleOffset);
    }
    return { title: pos.header, dayNum: pos.dayNum, content: content.slice(pos.index, end) };
  });

  return { preamble, postamble, days };
}

export default function TripDetailPage() {
  const { id } = useParams<{ id: string }>();
  const tripId = Number(id);
  const [, navigate] = useLocation();
  const qc = useQueryClient();
  const { toast } = useToast();

  const { data: trip, isLoading: tripLoading } = useGetTrip(tripId, {
    query: {
      enabled: !!tripId,
      queryKey: getGetTripQueryKey(tripId),
      refetchInterval: (query) =>
        query.state.data?.status === "generating" ? 3000 : false,
    },
  });
  const { data: itinerary, isLoading: itineraryLoading } = useGetTripItinerary(tripId, {
    query: {
      enabled: !!tripId,
      queryKey: getGetTripItineraryQueryKey(tripId),
      refetchInterval: (query) => {
        const tripStatus = trip?.status;
        return tripStatus === "generating" && !query.state.data ? 3000 : false;
      },
    },
  });

  const shareTrip = useShareTrip();
  const unshareTrip = useUnshareTrip();
  const rateItinerary = useRateItinerary();
  const approveDaysApi = useApproveDays();
  const deleteItineraryApi = useDeleteItinerary();
  const approveStageApi = useApproveStage();

  const { data: itineraryVersions } = useListTripItineraries(tripId, {
    query: { enabled: !!tripId, queryKey: getListTripItinerariesQueryKey(tripId) },
  });

  const { data: stageItineraries } = useListStageItineraries(tripId, {
    query: {
      enabled: !!tripId && !!trip?.stages,
      queryKey: getListStageItinerariesQueryKey(tripId),
      refetchInterval: (query) => {
        const data = query.state.data ?? [];
        return (data as Array<{ status: string }>).some(s => s.status === "generating") ? 3000 : false;
      },
    },
  });

  const [streaming, setStreaming] = useState(false);
  const [streamContent, setStreamContent] = useState("");
  const [wasTruncated, setWasTruncated] = useState(false);
  const streamRef = useRef<string>("");
  const [showShareModal, setShowShareModal] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [viewingItineraryId, setViewingItineraryId] = useState<number | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [deletingVersionId, setDeletingVersionId] = useState<number | null>(null);
  const [confirmClearHistory, setConfirmClearHistory] = useState(false);
  const [showBudget, setShowBudget] = useState(false);
  const [showFeedbackBox, setShowFeedbackBox] = useState(false);
  const [feedbackText, setFeedbackText] = useState("");

  const [streamingStageIndex, setStreamingStageIndex] = useState<number | null>(null);
  const [stageStreamContent, setStageStreamContent] = useState("");
  const stageStreamRef = useRef<string>("");
  const [expandedStageIndex, setExpandedStageIndex] = useState<number | null>(null);
  const [stageFeedbackOpen, setStageFeedbackOpen] = useState<number | null>(null);
  const [stageFeedbackText, setStageFeedbackText] = useState<Record<number, string>>({});

  const [dayApprovals, setDayApprovals] = useState<Set<number>>(new Set());
  const [tripSaved, setTripSaved] = useState(false);

  useEffect(() => {
    const raw = itinerary?.approvedDays;
    if (!raw) { setDayApprovals(new Set()); setTripSaved(false); return; }
    try {
      const arr: unknown = typeof raw === "string" ? JSON.parse(raw) : raw;
      setDayApprovals(new Set(Array.isArray(arr) ? (arr as number[]) : []));
    } catch {
      setDayApprovals(new Set());
    }
    setTripSaved(false);
  }, [itinerary?.id]);

  const [openMapDayIndex, setOpenMapDayIndex] = useState<number | null>(null);
  const [openMapStageIndex, setOpenMapStageIndex] = useState<number | null>(null);

  const [suggestingDay, setSuggestingDay] = useState<number | null>(null);
  const [daySuggestions, setDaySuggestions] = useState<Record<number, string>>({});
  const [regeneratingDay, setRegeneratingDay] = useState<number | null>(null);
  const [regeneratingDayTitle, setRegeneratingDayTitle] = useState<string | null>(null);
  const [dayStreamContent, setDayStreamContent] = useState("");

  const runGenerateStream = async (body: Record<string, unknown>, initialContent = "") => {
    const base = import.meta.env.BASE_URL.replace(/\/$/, "");
    const response = await fetch(`${base}/api/trips/${tripId}/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    if (!response.ok || !response.body) throw new Error("Error al generar");

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    streamRef.current = initialContent;
    setStreamContent(initialContent);
    setWasTruncated(false);

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const text = decoder.decode(value, { stream: true });
      for (const line of text.split("\n")) {
        if (line.startsWith("data: ")) {
          try {
            const data = JSON.parse(line.slice(6));
            if (data.content) {
              streamRef.current += data.content;
              setStreamContent(streamRef.current);
            }
            if (data.truncated) {
              setWasTruncated(true);
            }
            if (data.done) {
              qc.invalidateQueries({ queryKey: getGetTripQueryKey(tripId) });
              qc.invalidateQueries({ queryKey: getGetTripItineraryQueryKey(tripId) });
              qc.invalidateQueries({ queryKey: getListTripItinerariesQueryKey(tripId) });
              qc.invalidateQueries({ queryKey: getListTripsQueryKey() });
              qc.invalidateQueries({ queryKey: getGetTripsSummaryQueryKey() });
            }
          } catch {}
        }
      }
    }
  };

  const handleGenerate = async (feedback?: string) => {
    setStreaming(true);
    setStreamContent("");
    streamRef.current = "";
    setViewingItineraryId(null);
    setShowFeedbackBox(false);
    setFeedbackText("");

    try {
      await runGenerateStream(feedback ? { feedback } : {});
    } catch {
      // silent — query refresh reflects real state
    } finally {
      setStreaming(false);
    }
  };

  const handleContinue = async () => {
    const existingContent = displayedItinerary?.content ?? itinerary?.content ?? "";
    setStreaming(true);
    setWasTruncated(false);
    setViewingItineraryId(null);
    try {
      await runGenerateStream({ continuation: true }, existingContent);
    } catch {
      // silent
    } finally {
      setStreaming(false);
    }
  };

  // Numbers of days that have started appearing in the stream (for the progress counter)
  const streamDayNums = useMemo(() => {
    const matches = [...streamContent.matchAll(/^#{1,3}\s*(?:DÍA|Día|Day)\s+(\d+)/gim)];
    return matches.map(m => parseInt(m[1]));
  }, [streamContent]);

  const handleRegenerateDay = async (dayIdx: number, day: { title: string; content: string; dayNum: number }) => {
    const suggestion = daySuggestions[dayIdx] ?? "";
    if (!suggestion.trim() || !itinerary) return;

    const cleanTitle = day.title.replace(/^#+\s*/, "");
    setRegeneratingDay(dayIdx);
    setRegeneratingDayTitle(cleanTitle);
    setDayStreamContent("");

    try {
      const base = import.meta.env.BASE_URL.replace(/\/$/, "");
      const response = await fetch(`${base}/api/trips/${tripId}/regenerate-day`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itineraryId: itinerary.id,
          dayNum: day.dayNum,
          dayContent: day.content,
          suggestion,
        }),
      });

      if (!response.ok || !response.body) throw new Error("Error al regenerar");

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let accumulated = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const text = decoder.decode(value, { stream: true });
        for (const line of text.split("\n")) {
          if (line.startsWith("data: ")) {
            try {
              const data = JSON.parse(line.slice(6));
              if (data.content) {
                accumulated += data.content;
                setDayStreamContent(accumulated);
              }
              if (data.done) {
                qc.invalidateQueries({ queryKey: getGetTripItineraryQueryKey(tripId) });
                qc.invalidateQueries({ queryKey: getListTripItinerariesQueryKey(tripId) });
                setDaySuggestions(prev => { const n = { ...prev }; delete n[dayIdx]; return n; });
                setDayApprovals(prev => { const n = new Set(prev); n.delete(day.dayNum); return n; });
                setSuggestingDay(null);
              }
            } catch { /* ignore */ }
          }
        }
      }
    } catch {
      toast({ title: "Error al regenerar el día", description: "Inténtalo de nuevo.", variant: "destructive" });
    } finally {
      setRegeneratingDay(null);
      setRegeneratingDayTitle(null);
      setDayStreamContent("");
    }
  };

  const handleDeleteVersion = async (iid: number) => {
    setDeletingVersionId(iid);
    try {
      await deleteItineraryApi.mutateAsync({ id: tripId, iid });
      if (viewingItineraryId === iid) setViewingItineraryId(null);
      qc.invalidateQueries({ queryKey: getListTripItinerariesQueryKey(tripId) });
    } catch {
      toast({ title: "No se pudo eliminar la versión", description: "Inténtalo de nuevo.", variant: "destructive" });
    } finally {
      setDeletingVersionId(null);
    }
  };

  const handleClearHistory = async () => {
    if (!itineraryVersions || itineraryVersions.length <= 1) return;
    const oldVersions = itineraryVersions.slice(1); // skip index 0 (most recent)
    setConfirmClearHistory(false);
    for (const v of oldVersions) {
      await handleDeleteVersion(v.id);
    }
    setShowHistory(false);
  };

  const handlePrint = useCallback(() => {
    window.print();
  }, []);

  const handleGenerateStage = async (stageIndex: number, feedback?: string) => {
    setStreamingStageIndex(stageIndex);
    setStageStreamContent("");
    stageStreamRef.current = "";
    setExpandedStageIndex(stageIndex);
    setStageFeedbackOpen(null);
    try {
      const base = import.meta.env.BASE_URL.replace(/\/$/, "");
      const body: Record<string, unknown> = {};
      if (feedback && feedback.trim()) body.feedback = feedback.trim();
      const response = await fetch(`${base}/api/trips/${tripId}/stages/${stageIndex}/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok || !response.body) throw new Error("Error al generar etapa");
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const text = decoder.decode(value, { stream: true });
        for (const line of text.split("\n")) {
          if (line.startsWith("data: ")) {
            try {
              const data = JSON.parse(line.slice(6));
              if (data.content) {
                stageStreamRef.current += data.content;
                setStageStreamContent(stageStreamRef.current);
              }
              if (data.done) {
                qc.invalidateQueries({ queryKey: getListStageItinerariesQueryKey(tripId) });
              }
            } catch {}
          }
        }
      }
    } catch {
      toast({ title: "Error al generar la etapa", description: "Inténtalo de nuevo.", variant: "destructive" });
    } finally {
      setStreamingStageIndex(null);
      setStageStreamContent("");
      stageStreamRef.current = "";
    }
  };

  const handleApproveStage = async (stageIndex: number) => {
    try {
      await approveStageApi.mutateAsync({ id: tripId, stageIndex });
      qc.invalidateQueries({ queryKey: getListStageItinerariesQueryKey(tripId) });
    } catch {
      toast({ title: "Error al aprobar la etapa", description: "Inténtalo de nuevo.", variant: "destructive" });
    }
  };

  const handleShare = async () => {
    try {
      const result = await shareTrip.mutateAsync({ id: tripId });
      setShareUrl(buildShareUrl(result.shareToken));
      setShowShareModal(true);
      qc.invalidateQueries({ queryKey: getGetTripQueryKey(tripId) });
    } catch {
      toast({ title: "No se pudo compartir", description: "Inténtalo de nuevo.", variant: "destructive" });
    }
  };

  const handleUnshare = async () => {
    try {
      await unshareTrip.mutateAsync({ id: tripId });
      setShareUrl(null);
      setShowShareModal(false);
      qc.invalidateQueries({ queryKey: getGetTripQueryKey(tripId) });
      toast({ title: "Enlace desactivado", description: "El itinerario ya no es público." });
    } catch {
      toast({ title: "No se pudo desactivar", description: "Inténtalo de nuevo.", variant: "destructive" });
    }
  };

  const handleCopyLink = async () => {
    const url = shareUrl ?? (trip?.shareToken ? buildShareUrl(trip.shareToken) : null);
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      toast({ title: "No se pudo copiar", description: url });
    }
  };

  const buildShareUrl = (token: string) => {
    return `${window.location.origin}/shared/${token}`;
  };

  const status = trip ? (STATUS_LABELS[trip.status] ?? STATUS_LABELS.draft) : null;
  const interests = safeParseJson(trip?.interests);
  const transports = safeParseJson(trip?.transportModes);
  const ownVehicles = safeParseJson(trip?.ownVehicle);
  const accReqs = safeParseJson(trip?.accommodationRequirements);
  const restaurants = safeParseJson(trip?.restaurantPreferences);

  const displayedItinerary = viewingItineraryId
    ? itineraryVersions?.find((v) => v.id === viewingItineraryId)
    : itinerary;

  const contentToShow = streaming ? streamContent : displayedItinerary?.content;
  const hasItinerary = !!contentToShow;

  // Parse the saved itinerary into individual day sections for the review UI
  const parsedItineraryDays = useMemo(() => {
    const content = displayedItinerary?.content ?? itinerary?.content ?? "";
    return content ? parseDays(content) : { preamble: "", postamble: "", days: [] };
  }, [displayedItinerary, itinerary]);

  const parsedStages = useMemo(() => {
    if (!trip?.stages) return [];
    try {
      return JSON.parse(trip.stages) as Array<{ location: string; nights: number; startDate?: string; origin?: string; specificAccommodation?: string; accommodationLocationPrefs?: string[] }>;
    } catch { return []; }
  }, [trip?.stages]);
  const isStagesMode = parsedStages.length > 0;

  const approvedStages = useMemo(() =>
    (stageItineraries ?? []).filter(s => s.status === "approved"),
    [stageItineraries],
  );

  const handleExportCalendar = useCallback(() => {
    if (!trip) return;

    const days = parsedItineraryDays.days;
    if (days.length === 0) return;

    // ── ICS helpers ────────────────────────────────────────────────────────

    const escapeICS = (str: string) =>
      str.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");

    const foldLine = (line: string): string => {
      if (line.length <= 75) return line;
      const chunks: string[] = [];
      let remaining = line;
      chunks.push(remaining.slice(0, 75));
      remaining = remaining.slice(75);
      while (remaining.length > 0) {
        chunks.push(" " + remaining.slice(0, 74));
        remaining = remaining.slice(74);
      }
      return chunks.join("\r\n");
    };

    const stripMarkdown = (md: string): string =>
      md
        .replace(/^#{1,6}\s+/gm, "")
        .replace(/\*\*(.+?)\*\*/g, "$1")
        .replace(/\*(.+?)\*/g, "$1")
        .replace(/`(.+?)`/g, "$1")
        .replace(/!\[.*?\]\(.*?\)/g, "")
        .replace(/\[(.+?)\]\(.*?\)/g, "$1")
        .replace(/^\s*[-*+]\s+/gm, "")
        .replace(/\r?\n{3,}/g, "\n\n")
        .trim();

    const dateYMD = (isoDate: string, offsetDays: number): string => {
      const d = new Date(isoDate + "T12:00:00");
      d.setDate(d.getDate() + offsetDays);
      return (
        d.getFullYear() +
        String(d.getMonth() + 1).padStart(2, "0") +
        String(d.getDate()).padStart(2, "0")
      );
    };

    const addMinutes = (hhmm: string, minutes: number): string => {
      const [h, m] = hhmm.split(":").map(Number);
      const total = h * 60 + m + minutes;
      const nh = Math.min(Math.floor(total / 60), 23);
      const nm = total % 60;
      return String(nh).padStart(2, "0") + String(nm).padStart(2, "0") + "00";
    };

    const hhmmToICS = (hhmm: string): string => {
      const [h, m] = hhmm.split(":").map(Number);
      return String(h).padStart(2, "0") + String(m).padStart(2, "0") + "00";
    };

    // ── Activity parser ─────────────────────────────────────────────────────
    // Matches lines like:
    //   **09:00** — Desayuno en Café...
    //   - **09:00 - 10:30** Visita al Prado
    //   09:00 Desayuno en...
    //   09:00 - 10:30: Almuerzo
    const activityRegex =
      /^\s*(?:[-*•]\s*)?(?:\*{1,2})?(\d{1,2}:\d{2})(?:\s*[-–]\s*(\d{1,2}:\d{2}))?(?:\*{1,2})?[\s:–—·\-]*(.+)/;

    const parseActivities = (
      content: string
    ): Array<{ time: string; endTime: string | null; text: string }> => {
      const results: Array<{ time: string; endTime: string | null; text: string }> = [];
      for (const raw of content.split("\n")) {
        const m = activityRegex.exec(raw);
        if (!m) continue;
        const hour = parseInt(m[1].split(":")[0]);
        if (hour < 0 || hour > 23) continue;
        const text = m[3].replace(/\*\*/g, "").replace(/\[.*?\]\(.*?\)/g, "").trim();
        if (!text || text.length < 3) continue;
        results.push({ time: m[1], endTime: m[2] ?? null, text });
      }
      return results;
    };

    // ── Timestamps ─────────────────────────────────────────────────────────

    const now = new Date();
    const dtstamp =
      now.getUTCFullYear() +
      String(now.getUTCMonth() + 1).padStart(2, "0") +
      String(now.getUTCDate()).padStart(2, "0") +
      "T" +
      String(now.getUTCHours()).padStart(2, "0") +
      String(now.getUTCMinutes()).padStart(2, "0") +
      String(now.getUTCSeconds()).padStart(2, "0") +
      "Z";

    const hasStartDate = !!trip.startDate;

    // ── Build events ───────────────────────────────────────────────────────

    const allEvents: string[] = [];

    for (const day of days) {
      const dayTitle = day.title.replace(/^#{1,3}\s*/, "").trim();
      const offsetDays = day.dayNum - 1;
      const activities = parseActivities(day.content);

      if (activities.length > 0) {
        activities.forEach((act, idx) => {
          const lines: string[] = ["BEGIN:VEVENT"];
          lines.push(`DTSTAMP:${dtstamp}`);
          lines.push(`UID:mota-trip-${trip.id}-day-${day.dayNum}-act-${idx}@mota.app`);

          if (hasStartDate) {
            const ymd = dateYMD(trip.startDate!, offsetDays);
            const startT = hhmmToICS(act.time);
            const endT = act.endTime ? hhmmToICS(act.endTime) : addMinutes(act.time, 60);
            lines.push(`DTSTART:${ymd}T${startT}`);
            lines.push(`DTEND:${ymd}T${endT}`);
          } else {
            // No trip startDate — use today + offsetDays as the day base, keep the activity time
            const base = new Date(now);
            base.setDate(base.getDate() + offsetDays);
            const ymd =
              base.getFullYear() +
              String(base.getMonth() + 1).padStart(2, "0") +
              String(base.getDate()).padStart(2, "0");
            const startT = hhmmToICS(act.time);
            const endT = act.endTime ? hhmmToICS(act.endTime) : addMinutes(act.time, 60);
            lines.push(`DTSTART:${ymd}T${startT}`);
            lines.push(`DTEND:${ymd}T${endT}`);
          }

          lines.push(foldLine(`SUMMARY:${escapeICS(act.text.slice(0, 200))}`));
          if (trip.destinations) {
            lines.push(foldLine(`LOCATION:${escapeICS(trip.destinations)}`));
          }
          lines.push(foldLine(`DESCRIPTION:${escapeICS(`${dayTitle} · ${act.text}`)}`));
          lines.push("END:VEVENT");
          allEvents.push(lines.join("\r\n"));
        });
      } else {
        // Fallback: one all-day event per day
        const lines: string[] = ["BEGIN:VEVENT"];
        lines.push(`DTSTAMP:${dtstamp}`);
        lines.push(`UID:mota-trip-${trip.id}-day-${day.dayNum}@mota.app`);

        if (hasStartDate) {
          lines.push(`DTSTART;VALUE=DATE:${dateYMD(trip.startDate!, offsetDays)}`);
          lines.push(`DTEND;VALUE=DATE:${dateYMD(trip.startDate!, offsetDays + 1)}`);
        } else {
          const startD = new Date(now);
          startD.setDate(startD.getDate() + offsetDays);
          const endD = new Date(startD);
          endD.setDate(endD.getDate() + 1);
          const fmt = (d: Date) =>
            d.getUTCFullYear() +
            String(d.getUTCMonth() + 1).padStart(2, "0") +
            String(d.getUTCDate()).padStart(2, "0");
          lines.push(`DTSTART;VALUE=DATE:${fmt(startD)}`);
          lines.push(`DTEND;VALUE=DATE:${fmt(endD)}`);
        }

        lines.push(foldLine(`SUMMARY:${escapeICS(dayTitle)}`));
        lines.push(foldLine(`DESCRIPTION:${escapeICS(stripMarkdown(day.content))}`));
        if (trip.destinations) {
          lines.push(foldLine(`LOCATION:${escapeICS(trip.destinations)}`));
        }
        lines.push("END:VEVENT");
        allEvents.push(lines.join("\r\n"));
      }
    }

    const icsContent = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//MOTA//Travel Itinerary//ES",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      `X-WR-CALNAME:${escapeICS(trip.title)}`,
      ...allEvents,
      "END:VCALENDAR",
    ].join("\r\n");

    const blob = new Blob([icsContent], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${trip.title.replace(/[^a-z0-9]/gi, "_")}.ics`;
    a.click();
    URL.revokeObjectURL(url);
  }, [trip, parsedItineraryDays]);

  const MD_CLS = "prose prose-sm max-w-none text-foreground/80 leading-relaxed [&_h1]:font-serif [&_h1]:text-2xl [&_h1]:font-semibold [&_h1]:text-foreground [&_h1]:mt-8 [&_h1]:mb-2 [&_h2]:font-serif [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-foreground [&_h2]:mt-6 [&_h2]:mb-1.5 [&_h3]:font-semibold [&_h3]:text-foreground [&_h3]:mt-4 [&_h3]:mb-1 [&_h4]:font-semibold [&_h4]:text-foreground/90 [&_h4]:mt-3 [&_h4]:mb-0.5 [&_h5]:font-semibold [&_h5]:text-foreground/80 [&_h5]:mt-2 [&_h5]:mb-0.5 [&_h6]:font-medium [&_h6]:text-foreground/70 [&_h6]:mt-2 [&_h6]:mb-0.5 [&_ul]:my-2 [&_ul]:pl-5 [&_li]:list-disc [&_li]:text-foreground/90 [&_li]:leading-snug [&_li]:mb-1 [&_p]:mb-2 [&_p]:leading-relaxed";

  const handleRate = async (itineraryId: number, rating: "up" | "down", note?: string) => {
    await rateItinerary.mutateAsync({ id: tripId, iid: itineraryId, data: { rating, note } });
    qc.invalidateQueries({ queryKey: getGetTripItineraryQueryKey(tripId) });
    qc.invalidateQueries({ queryKey: getListTripItinerariesQueryKey(tripId) });
  };

  const printDate = new Date().toLocaleDateString("es-ES", {
    day: "numeric", month: "long", year: "numeric",
  });

  return (
    <>
      {/* ── Print region (hidden on screen, visible only when printing) ─────── */}
      <div id="mota-print-region" aria-hidden="true">
        {trip && (
          <>
            {/* Header */}
            <div className="print-header">
              <span className="print-header-brand">MOTA</span>
              <span className="print-header-meta">
                My Own Travel Agency<br />
                Generado el {printDate}
              </span>
            </div>

            {/* Trip title */}
            <div className="print-title">{trip.title}</div>
            <div className="print-subtitle">{trip.destinations}</div>

            {/* Trip info grid */}
            <div className="print-info-grid">
              {(trip.startDate && trip.endDate) ? (
                <div>
                  <div className="print-info-item-label">Fechas</div>
                  <div className="print-info-item-value">{trip.startDate} → {trip.endDate}</div>
                </div>
              ) : trip.numDays ? (
                <div>
                  <div className="print-info-item-label">Duración</div>
                  <div className="print-info-item-value">{trip.numDays} días</div>
                </div>
              ) : null}

              <div>
                <div className="print-info-item-label">Viajeros</div>
                <div className="print-info-item-value">
                  {trip.numTravelers} persona{trip.numTravelers > 1 ? "s" : ""}
                  {trip.travelerRelationship ? ` · ${trip.travelerRelationship}` : ""}
                </div>
              </div>

              {trip.budgetPerPerson && (
                <div>
                  <div className="print-info-item-label">Presupuesto / persona</div>
                  <div className="print-info-item-value">
                    {trip.budgetPerPerson} {trip.currency ?? "EUR"}
                  </div>
                </div>
              )}

              {trip.accommodationType && (
                <div>
                  <div className="print-info-item-label">Alojamiento</div>
                  <div className="print-info-item-value">{trip.accommodationType}</div>
                </div>
              )}
            </div>

            {/* Tags row */}
            {interests.length > 0 && (
              <>
                <div className="print-chip-label">Intereses</div>
                <div className="print-chips">
                  {interests.map((i) => <span key={i} className="print-chip">{i}</span>)}
                </div>
              </>
            )}
            {transports.length > 0 && (
              <>
                <div className="print-chip-label">Transporte</div>
                <div className="print-chips">
                  {transports.map((t) => <span key={t} className="print-chip">{t}</span>)}
                </div>
              </>
            )}
            {restaurants.length > 0 && (
              <>
                <div className="print-chip-label">Restaurantes</div>
                <div className="print-chips">
                  {restaurants.map((r) => <span key={r} className="print-chip">{r}</span>)}
                </div>
              </>
            )}
            {accReqs.length > 0 && (
              <>
                <div className="print-chip-label">Requisitos de alojamiento</div>
                <div className="print-chips">
                  {accReqs.map((r) => <span key={r} className="print-chip">{r}</span>)}
                </div>
              </>
            )}
            {trip.travelerDetails && (
              <>
                <div className="print-chip-label">Datos de salud y movilidad</div>
                <p style={{ fontSize: "9pt", color: "#4a3520", marginTop: "4pt" }}>
                  {trip.travelerDetails}
                </p>
              </>
            )}

            {/* Divider */}
            <hr className="print-divider" />

            {/* Itinerary */}
            {isStagesMode ? (
              approvedStages.length > 0 ? (
                <div className="print-itinerary">
                  {approvedStages.map((stage, idx) => (
                    <div key={stage.id}>
                      {idx > 0 && <div style={{ borderTop: "1.5px solid #c8a882", margin: "20pt 0" }} />}
                      <MarkdownContent content={stage.content} />
                    </div>
                  ))}
                </div>
              ) : (
                <p style={{ color: "#8a6f54", fontStyle: "italic" }}>
                  Ninguna etapa aprobada todavía. Aprueba al menos una etapa para poder descargar el PDF.
                </p>
              )
            ) : contentToShow ? (
              <div className="print-itinerary">
                <MarkdownContent content={contentToShow} />
              </div>
            ) : (
              <p style={{ color: "#8a6f54", fontStyle: "italic" }}>
                El itinerario aún no ha sido generado.
              </p>
            )}

            {/* Footer */}
            <div className="print-footer">
              <span>MOTA — My Own Travel Agency</span>
              <span>{trip.title} · {trip.destinations}</span>
            </div>
          </>
        )}
      </div>

      {/* ── Screen UI ──────────────────────────────────────────────────────── */}
      <div id="mota-screen-ui" className="min-h-screen bg-background">
        <header className="sticky top-0 z-40 bg-background/90 backdrop-blur-sm border-b border-border">
          <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <button
                onClick={() => navigate("/dashboard")}
                className="text-muted-foreground hover:text-foreground transition-colors"
                data-testid="back-to-dashboard"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              {trip && (
                <div className="flex items-center gap-2">
                  <span className="font-serif text-lg font-semibold text-foreground truncate max-w-xs">
                    {trip.title}
                  </span>
                  {status && (
                    <Badge variant={status.variant} className="text-xs">
                      {status.label}
                    </Badge>
                  )}
                </div>
              )}
            </div>
            <div className="flex items-center gap-3">
              {trip && !streaming && (
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-2"
                  onClick={() => navigate(`/trips/${tripId}/edit`)}
                  data-testid="btn-edit-trip"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Editar
                </Button>
              )}
              {(isStagesMode ? approvedStages.length > 0 && streamingStageIndex === null : hasItinerary && !streaming) && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-2"
                    onClick={() => {
                      if (trip?.isShared && trip?.shareToken) {
                        setShareUrl(buildShareUrl(trip.shareToken));
                        setShowShareModal(true);
                      } else {
                        handleShare();
                      }
                    }}
                    disabled={shareTrip.isPending}
                    data-testid="btn-share-trip"
                  >
                    {shareTrip.isPending ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Share2 className="w-3.5 h-3.5" />
                    )}
                    {trip?.isShared ? "Enlace activo" : "Compartir"}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-2"
                    onClick={handlePrint}
                    data-testid="btn-download-pdf"
                  >
                    <Download className="w-3.5 h-3.5" />
                    {isStagesMode ? "PDF completo" : "Descargar PDF"}
                  </Button>
                </>
              )}
              <UserButton />
            </div>
          </div>
        </header>

        <main className="max-w-5xl mx-auto px-6 py-10">
          {tripLoading ? (
            <div className="space-y-4">
              <Skeleton className="h-8 w-64" />
              <Skeleton className="h-32 rounded-xl" />
            </div>
          ) : !trip ? (
            <div className="text-center py-20">
              <p className="text-muted-foreground">Viaje no encontrado.</p>
              <Button
                variant="outline"
                className="mt-4"
                onClick={() => navigate("/dashboard")}
              >
                Volver
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
              {/* Sidebar */}
              <div className="lg:col-span-1 space-y-4">
                <div className="bg-card border border-border rounded-2xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-border bg-muted/30">
                    <h2 className="font-serif text-base font-semibold text-foreground">Detalles del viaje</h2>
                  </div>

                  <div className="p-5 space-y-4">
                    {/* Destinos o etapas */}
                    {parsedStages.length > 0 ? (
                      <div>
                        <p className="text-xs text-muted-foreground mb-2">Etapas del viaje</p>
                        <div className="space-y-2">
                          {parsedStages.map((s, i) => {
                            const si = stageItineraries?.find(x => x.stageIndex === i);
                            const stBadge = si?.status === "approved"
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-400 dark:border-emerald-800"
                              : si?.status === "ready"
                              ? "bg-primary/10 text-primary border-primary/30"
                              : si?.status === "generating"
                              ? "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/30 dark:text-blue-400 dark:border-blue-800"
                              : "bg-muted text-muted-foreground border-border";
                            const stLabel = si?.status === "approved" ? "✓" : si?.status === "ready" ? "↓" : si?.status === "generating" ? "…" : "–";
                            return (
                              <div key={i} className="rounded-lg border border-border bg-muted/30 px-3 py-2.5 space-y-1">
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <span className="text-xs font-semibold text-primary flex-shrink-0">{i + 1}</span>
                                    <MapPin className="w-3 h-3 text-muted-foreground flex-shrink-0" />
                                    <span className="text-sm font-medium text-foreground truncate">{s.location}</span>
                                  </div>
                                  <div className="flex items-center gap-1.5 flex-shrink-0">
                                    <span className={`text-[10px] px-1.5 py-0.5 rounded-full border font-medium ${stBadge}`}>{stLabel}</span>
                                    <span className="text-xs text-muted-foreground">{s.nights}n</span>
                                  </div>
                                </div>
                                {s.specificAccommodation && (
                                  <div className="flex items-center gap-1 pl-5">
                                    <Check className="w-3 h-3 text-primary flex-shrink-0" />
                                    <p className="text-xs text-foreground/80 truncate">{s.specificAccommodation}</p>
                                  </div>
                                )}
                                {s.accommodationLocationPrefs && s.accommodationLocationPrefs.length > 0 && (
                                  <div className="flex flex-wrap gap-1 pl-5">
                                    {s.accommodationLocationPrefs.map(l => (
                                      <span key={l} className="px-1.5 py-0.5 rounded-full bg-blue-50 text-blue-700 text-xs">{l}</span>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}
                    {!trip.stages && (
                      <div className="flex items-start gap-3">
                        <MapPin className="w-4 h-4 text-primary mt-0.5 flex-shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs text-muted-foreground mb-0.5">Destinos</p>
                          <p className="text-sm text-foreground leading-snug">{trip.destinations}</p>
                        </div>
                      </div>
                    )}

                    {/* Salida */}
                    {trip.departureLocation && (
                      <div className="flex items-start gap-3">
                        <Navigation className="w-4 h-4 text-primary mt-0.5 flex-shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs text-muted-foreground mb-0.5">Salida desde</p>
                          <p className="text-sm text-foreground">
                            {trip.departureLocation}
                            {trip.departureTime && <span className="text-muted-foreground"> · {trip.departureTime}</span>}
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Fechas */}
                    {(trip.startDate || trip.numDays) && (
                      <div className="flex items-start gap-3">
                        <Calendar className="w-4 h-4 text-primary mt-0.5 flex-shrink-0" />
                        <div>
                          <p className="text-xs text-muted-foreground mb-0.5">Fechas / Duración</p>
                          <p className="text-sm text-foreground">
                            {trip.startDate && trip.endDate
                              ? `${trip.startDate} → ${trip.endDate}`
                              : trip.numDays
                              ? `${trip.numDays} días`
                              : ""}
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Viajeros */}
                    <div className="flex items-start gap-3">
                      <Users className="w-4 h-4 text-primary mt-0.5 flex-shrink-0" />
                      <div>
                        <p className="text-xs text-muted-foreground mb-0.5">Viajeros</p>
                        <p className="text-sm text-foreground">
                          {trip.numTravelers} persona{trip.numTravelers > 1 ? "s" : ""}
                          {trip.travelerRelationship ? ` · ${trip.travelerRelationship}` : ""}
                        </p>
                      </div>
                    </div>

                    {/* Presupuesto */}
                    {trip.budgetPerPerson && (
                      <div className="flex items-start gap-3">
                        <Wallet className="w-4 h-4 text-primary mt-0.5 flex-shrink-0" />
                        <div>
                          <p className="text-xs text-muted-foreground mb-0.5">Presupuesto</p>
                          <p className="text-sm text-foreground">
                            {trip.budgetPerPerson} {trip.currency ?? "EUR"} / persona
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Mascotas */}
                    {trip.travelWithPets && trip.petsDetails && (
                      <div className="flex items-start gap-3">
                        <PawPrint className="w-4 h-4 text-primary mt-0.5 flex-shrink-0" />
                        <div>
                          <p className="text-xs text-muted-foreground mb-0.5">Mascotas</p>
                          <p className="text-sm text-foreground">{trip.petsDetails}</p>
                        </div>
                      </div>
                    )}

                    {/* Divider */}
                    {(interests.length > 0 || transports.length > 0 || ownVehicles.length > 0) && (
                      <div className="border-t border-border/60 pt-3 space-y-3">
                        {interests.length > 0 && (
                          <div>
                            <p className="text-xs text-muted-foreground mb-1.5">Intereses</p>
                            <div className="flex flex-wrap gap-1.5">
                              {interests.map((i) => (
                                <span key={i} className="px-2 py-0.5 rounded-full bg-primary/10 text-primary text-xs font-medium">{i}</span>
                              ))}
                            </div>
                          </div>
                        )}

                        {(transports.length > 0 || ownVehicles.length > 0) && (
                          <div>
                            <p className="text-xs text-muted-foreground mb-1.5">Transporte</p>
                            <div className="flex flex-wrap gap-1.5">
                              {transports.map((t) => (
                                <span key={t} className="px-2 py-0.5 rounded-full bg-accent/10 text-accent text-xs font-medium">{t}</span>
                              ))}
                              {ownVehicles.map((v) => (
                                <span key={v} className="px-2 py-0.5 rounded-full bg-orange-100 text-orange-700 text-xs font-medium flex items-center gap-1">
                                  <Car className="w-2.5 h-2.5" />{v}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Alojamiento y restaurantes */}
                    {(trip.accommodationType || trip.specificAccommodation || trip.accommodationLocationPrefs || accReqs.length > 0 || restaurants.length > 0) && (
                      <div className="border-t border-border/60 pt-3 space-y-3">
                        {(trip.accommodationType || trip.specificAccommodation || trip.accommodationLocationPrefs || accReqs.length > 0) && (
                          <div>
                            <p className="text-xs text-muted-foreground mb-1">Alojamiento</p>
                            {trip.accommodationType && (
                              <p className="text-sm text-foreground mb-1.5">{trip.accommodationType}</p>
                            )}
                            {trip.specificAccommodation && (
                              <div className="flex items-start gap-1.5 mb-1.5 bg-primary/5 border border-primary/20 rounded-lg px-2.5 py-1.5">
                                <Check className="w-3 h-3 text-primary mt-0.5 flex-shrink-0" />
                                <p className="text-xs text-foreground font-medium">{trip.specificAccommodation}</p>
                              </div>
                            )}
                            {trip.accommodationLocationPrefs && (() => {
                              const locPrefs = safeParseJson(trip.accommodationLocationPrefs);
                              return locPrefs.length > 0 ? (
                                <div className="flex flex-wrap gap-1.5 mb-1.5">
                                  {locPrefs.map((l: string) => (
                                    <span key={l} className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-xs">{l}</span>
                                  ))}
                                </div>
                              ) : null;
                            })()}
                            {accReqs.length > 0 && (
                              <div className="flex flex-wrap gap-1.5">
                                {accReqs.map((r) => (
                                  <span key={r} className="px-2 py-0.5 rounded-full bg-muted text-muted-foreground text-xs">{r}</span>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                        {restaurants.length > 0 && (
                          <div>
                            <p className="text-xs text-muted-foreground mb-1.5">Restaurantes</p>
                            <div className="flex flex-wrap gap-1.5">
                              {restaurants.map((r) => (
                                <span key={r} className="px-2 py-0.5 rounded-full bg-secondary text-secondary-foreground text-xs">{r}</span>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Imprescindibles */}
                    {trip.mustSeeLocations && (
                      <div className="border-t border-border/60 pt-3">
                        <div className="flex items-start gap-2">
                          <Star className="w-4 h-4 text-amber-500 mt-0.5 flex-shrink-0" />
                          <div>
                            <p className="text-xs text-muted-foreground mb-1">Imprescindibles</p>
                            <p className="text-xs text-foreground/80 leading-relaxed">{trip.mustSeeLocations}</p>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Salud */}
                    {trip.travelerDetails && (
                      <div className="border-t border-border/60 pt-3">
                        <p className="text-xs text-muted-foreground mb-1">Datos de salud</p>
                        <p className="text-xs text-foreground/80 leading-relaxed">{trip.travelerDetails}</p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Generate button — solo en modo viaje único */}
                {!isStagesMode && (
                  <>
                    <Button
                      onClick={() => handleGenerate()}
                      disabled={streaming}
                      className="w-full gap-2"
                      size="lg"
                      data-testid="btn-generate"
                    >
                      {streaming ? (
                        <>
                          <RefreshCw className="w-4 h-4 animate-spin" />
                          Generando itinerario...
                        </>
                      ) : itinerary ? (
                        <>
                          <RefreshCw className="w-4 h-4" />
                          Regenerar itinerario
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-4 h-4" />
                          Generar itinerario con IA
                        </>
                      )}
                    </Button>

                    {hasItinerary && !streaming && (
                      <Button
                        variant="outline"
                        onClick={handleContinue}
                        className="w-full gap-2"
                        data-testid="btn-continue-generation"
                      >
                        <ArrowRight className="w-4 h-4" />
                        Continuar generando
                      </Button>
                    )}

                    {hasItinerary && !streaming && (
                      <Button
                        variant="outline"
                        onClick={handlePrint}
                        className="w-full gap-2"
                        data-testid="btn-download-pdf-sidebar"
                      >
                        <Download className="w-4 h-4" />
                        Descargar como PDF
                      </Button>
                    )}
                  </>
                )}

                {/* Budget breakdown card */}
                {displayedItinerary?.budgetBreakdown && !streaming && (
                  <div className="bg-card border border-border rounded-2xl overflow-hidden">
                    <button
                      onClick={() => setShowBudget(!showBudget)}
                      className="w-full flex items-center gap-3 px-5 py-4 hover:bg-muted/30 transition-colors"
                    >
                      <DollarSign className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                      <span className="text-sm font-semibold text-foreground flex-1 text-left">
                        Presupuesto estimado
                      </span>
                      {showBudget ? (
                        <ChevronUp className="w-4 h-4 text-muted-foreground" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-muted-foreground" />
                      )}
                    </button>
                    {showBudget && (
                      <div className="px-5 pb-5 border-t border-border/60">
                        <MarkdownContent
                          content={displayedItinerary.budgetBreakdown}
                          className="prose prose-xs max-w-none text-foreground/80 [&_h1]:text-sm [&_h2]:text-sm [&_h3]:text-xs [&_h3]:font-semibold [&_h3]:text-foreground [&_p]:text-xs [&_li]:text-xs [&_li]:ml-3 [&_li]:list-disc mt-3"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Main: itinerary */}
              <div className="lg:col-span-2">
                {isStagesMode ? (
                  <div className="space-y-4">
                    {parsedStages.map((stage, idx) => {
                      const stageItin = stageItineraries?.find(s => s.stageIndex === idx);
                      const isCurrentlyStreaming = streamingStageIndex === idx;
                      const isAnyStreaming = streamingStageIndex !== null;
                      const isExpanded = expandedStageIndex === idx;
                      const status = isCurrentlyStreaming ? "generating" : (stageItin?.status ?? "pending");
                      const hasContent = !!stageItin?.content;
                      const stageContent = isCurrentlyStreaming ? stageStreamContent : stageItin?.content;
                      const STAGE_STATUS: Record<string, { label: string; cls: string }> = {
                        pending: { label: "Pendiente", cls: "bg-muted text-muted-foreground border-border" },
                        generating: { label: "Generando…", cls: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/30 dark:text-blue-400 dark:border-blue-800" },
                        ready: { label: "Generada", cls: "bg-primary/10 text-primary border-primary/30" },
                        approved: { label: "Aprobada ✓", cls: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-400 dark:border-emerald-800" },
                      };
                      const stStatus = STAGE_STATUS[status] ?? STAGE_STATUS.pending;
                      return (
                        <div key={idx} className="bg-card border border-border rounded-2xl overflow-hidden">
                          {/* Stage header */}
                          <button
                            className="w-full flex items-center gap-3 px-5 py-4 hover:bg-muted/30 transition-colors"
                            onClick={() => setExpandedStageIndex(isExpanded && !isCurrentlyStreaming ? null : idx)}
                          >
                            <span className="flex-shrink-0 w-6 h-6 rounded-full bg-primary/15 flex items-center justify-center text-xs font-bold text-primary">{idx + 1}</span>
                            <div className="flex-1 text-left min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-serif text-base font-semibold text-foreground">{stage.location}</span>
                                <span className="text-xs text-muted-foreground flex-shrink-0">{stage.nights} noche{stage.nights !== 1 ? "s" : ""}</span>
                                {stage.startDate && <span className="text-xs text-muted-foreground/60 flex-shrink-0">· {stage.startDate}</span>}
                                {stage.origin && <span className="text-xs text-muted-foreground/60 flex-shrink-0">· desde {stage.origin}</span>}
                              </div>
                            </div>
                            <span className={`flex-shrink-0 text-xs px-2 py-0.5 rounded-full border font-medium ${stStatus.cls}`}>{stStatus.label}</span>
                            {(hasContent || isCurrentlyStreaming) && (
                              isExpanded
                                ? <ChevronUp className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                                : <ChevronDown className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                            )}
                          </button>

                          {/* Stage body */}
                          {(isExpanded || isCurrentlyStreaming) && (
                            <div className="border-t border-border/60">
                              {/* Action bar */}
                              {(() => {
                                const isStageMapOpen = openMapStageIndex === idx;
                                const stageTimedActivities = stageContent
                                  ? stageContent.split("\n").map(l => l.replace(/^[-*]\s/, "").trim()).filter(l => TIMED_ACTIVITY_RE.test(l))
                                  : [];
                                return (
                                  <>
                                    <div className="px-5 py-3 flex items-center gap-2 border-b border-border/40 bg-muted/20 flex-wrap">
                                      {!isCurrentlyStreaming && stageItin?.status !== "approved" && (
                                        <Button
                                          size="sm"
                                          className="gap-1.5 h-8"
                                          onClick={() => handleGenerateStage(idx)}
                                          disabled={isAnyStreaming}
                                        >
                                          {hasContent
                                            ? <><RefreshCw className="w-3.5 h-3.5" />Regenerar etapa</>
                                            : <><Sparkles className="w-3.5 h-3.5" />Generar etapa</>
                                          }
                                        </Button>
                                      )}
                                      {!isCurrentlyStreaming && hasContent && stageItin?.status !== "approved" && (
                                        <Button
                                          size="sm"
                                          variant="outline"
                                          className={`gap-1.5 h-8 print:hidden ${stageFeedbackOpen === idx ? "bg-amber-50 border-amber-300 text-amber-700 hover:bg-amber-100 dark:bg-amber-950/30 dark:border-amber-700 dark:text-amber-400" : ""}`}
                                          onClick={() => setStageFeedbackOpen(stageFeedbackOpen === idx ? null : idx)}
                                          disabled={isAnyStreaming}
                                        >
                                          <MessageSquarePlus className="w-3.5 h-3.5" />
                                          Solicitar cambio
                                        </Button>
                                      )}
                                      {!isCurrentlyStreaming && stageItin?.status === "ready" && (
                                        <Button
                                          size="sm"
                                          variant="outline"
                                          className="gap-1.5 h-8 border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-700 dark:text-emerald-400"
                                          onClick={() => handleApproveStage(idx)}
                                          disabled={isAnyStreaming || approveStageApi.isPending}
                                        >
                                          <Circle className="w-3.5 h-3.5" />
                                          Aprobar etapa
                                        </Button>
                                      )}
                                      {!isCurrentlyStreaming && stageItin?.status === "approved" && (
                                        <Button
                                          size="sm"
                                          variant="outline"
                                          className="gap-1.5 h-8 bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/30 dark:border-emerald-800 dark:text-emerald-400"
                                          onClick={() => handleApproveStage(idx)}
                                          disabled={isAnyStreaming || approveStageApi.isPending}
                                        >
                                          <CheckCircle2 className="w-3.5 h-3.5" />
                                          Aprobada — desaprobar
                                        </Button>
                                      )}
                                      {!isCurrentlyStreaming && stageTimedActivities.length > 0 && (
                                        <button
                                          onClick={() => setOpenMapStageIndex(isStageMapOpen ? null : idx)}
                                          disabled={isAnyStreaming}
                                          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed print:hidden ${
                                            isStageMapOpen
                                              ? "bg-blue-50 border-blue-200 text-blue-700 dark:bg-blue-950/30 dark:border-blue-800 dark:text-blue-400"
                                              : "border-border text-muted-foreground hover:border-blue-300 hover:text-blue-600"
                                          }`}
                                        >
                                          <Map className="w-3.5 h-3.5" />
                                          {isStageMapOpen ? "Ocultar mapa" : "Ver mapa de la etapa"}
                                        </button>
                                      )}
                                    </div>

                                    {/* Inline feedback box */}
                                    {stageFeedbackOpen === idx && !isCurrentlyStreaming && (
                                      <div className="px-5 py-4 border-b border-border/40 bg-amber-50/40 dark:bg-amber-950/10 print:hidden">
                                        <p className="text-xs font-medium text-amber-800 dark:text-amber-300 mb-2">
                                          ¿Qué quieres cambiar en esta etapa?
                                        </p>
                                        <Textarea
                                          placeholder="Ej: cambia el alojamiento por algo más céntrico, añade más actividades gastronómicas, elimina el museo del día 2…"
                                          className="text-sm min-h-[80px] resize-none bg-white dark:bg-background border-amber-200 dark:border-amber-800 focus-visible:ring-amber-400"
                                          value={stageFeedbackText[idx] ?? ""}
                                          onChange={(e) => setStageFeedbackText(prev => ({ ...prev, [idx]: e.target.value }))}
                                          onKeyDown={(e) => {
                                            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                                              const text = stageFeedbackText[idx] ?? "";
                                              if (text.trim()) handleGenerateStage(idx, text);
                                            }
                                          }}
                                        />
                                        <div className="flex items-center justify-end gap-2 mt-2">
                                          <Button
                                            size="sm"
                                            variant="ghost"
                                            className="h-7 text-xs"
                                            onClick={() => setStageFeedbackOpen(null)}
                                          >
                                            Cancelar
                                          </Button>
                                          <Button
                                            size="sm"
                                            className="h-7 text-xs gap-1.5 bg-amber-600 hover:bg-amber-700 text-white"
                                            disabled={!(stageFeedbackText[idx] ?? "").trim() || isAnyStreaming}
                                            onClick={() => {
                                              const text = stageFeedbackText[idx] ?? "";
                                              if (text.trim()) handleGenerateStage(idx, text);
                                            }}
                                          >
                                            <Send className="w-3 h-3" />
                                            Aplicar cambios
                                          </Button>
                                        </div>
                                      </div>
                                    )}

                                    {/* Streaming indicator */}
                                    {isCurrentlyStreaming && (
                                      <div className="px-5 py-4">
                                        <div className="flex items-center gap-3 mb-4">
                                          <div className="w-2 h-2 rounded-full bg-primary animate-pulse" />
                                          <span className="text-sm font-medium text-muted-foreground">
                                            Generando itinerario de {stage.location}…
                                          </span>
                                        </div>
                                        {stageStreamContent && (
                                          <MarkdownContent content={stageStreamContent} className={MD_CLS} />
                                        )}
                                      </div>
                                    )}

                                    {/* Content */}
                                    {!isCurrentlyStreaming && stageContent && (
                                      <div className="px-5 py-5">
                                        <MarkdownContent content={stageContent} className={MD_CLS} destinations={stage.location} enableAlternatives />
                                        {isStageMapOpen && stageTimedActivities.length > 0 && (
                                          <DayMapView activities={stageTimedActivities} destinations={stage.location} />
                                        )}
                                      </div>
                                    )}
                                  </>
                                );
                              })()}

                              {/* Empty state */}
                              {!isCurrentlyStreaming && !stageContent && (
                                <div className="px-5 py-8 flex flex-col items-center text-center gap-2">
                                  <MapPin className="w-8 h-8 text-muted-foreground/30" />
                                  <p className="text-sm text-muted-foreground">
                                    Pulsa "Generar etapa" para crear el itinerario de {stage.location}.
                                  </p>
                                  {idx > 0 && !stageItineraries?.find(s => s.stageIndex === idx - 1)?.content && (
                                    <p className="text-xs text-muted-foreground/70">
                                      Recomendado: genera las etapas en orden para mantener continuidad narrativa.
                                    </p>
                                  )}
                                </div>
                              )}
                            </div>
                          )}

                          {/* Quick generate button when collapsed and pending */}
                          {!isExpanded && !isCurrentlyStreaming && status === "pending" && (
                            <div className="px-5 py-3 border-t border-border/40 bg-muted/10">
                              <Button
                                size="sm"
                                className="gap-1.5 h-8"
                                onClick={() => { setExpandedStageIndex(idx); handleGenerateStage(idx); }}
                                disabled={isAnyStreaming}
                              >
                                <Sparkles className="w-3.5 h-3.5" />
                                Generar etapa
                              </Button>
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {/* PDF summary banner */}
                    {approvedStages.length > 0 && streamingStageIndex === null && (
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/30 px-5 py-4 flex flex-col sm:flex-row sm:items-center gap-4">
                        <div className="flex items-center gap-3 flex-1">
                          <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <div>
                            <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-300">
                              {approvedStages.length === parsedStages.length
                                ? "¡Todas las etapas aprobadas!"
                                : `${approvedStages.length} de ${parsedStages.length} etapa${approvedStages.length !== 1 ? "s" : ""} aprobada${approvedStages.length !== 1 ? "s" : ""}`}
                            </p>
                            <p className="text-xs text-emerald-700 dark:text-emerald-400 mt-0.5">
                              Descarga el PDF completo con las etapas aprobadas.
                            </p>
                          </div>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          className="gap-1.5 border-emerald-300 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-700 dark:text-emerald-300"
                          onClick={handlePrint}
                        >
                          <Download className="w-3.5 h-3.5" />
                          PDF completo
                        </Button>
                      </div>
                    )}
                  </div>
                ) : !streaming && !itineraryLoading && trip.status === "generating" ? (
                  <div className="bg-card border border-border rounded-2xl p-8 flex flex-col items-center justify-center gap-5 min-h-64 text-center">
                    <div className="w-10 h-10 rounded-full border-4 border-primary/30 border-t-primary animate-spin" />
                    <div>
                      <p className="text-base font-semibold text-foreground">Generando tu itinerario…</p>
                      <p className="text-sm text-muted-foreground mt-1">Esto puede tardar un momento. La página se actualiza sola.</p>
                    </div>
                  </div>
                ) : streaming ? (
                  <div className="bg-card border border-border rounded-2xl p-8" data-testid="streaming-content">
                    <div className="flex items-center gap-3 mb-6">
                      <div className="w-2 h-2 rounded-full bg-primary animate-pulse" />
                      <span className="text-sm font-medium text-muted-foreground">
                        Generando tu itinerario personalizado...
                      </span>
                    </div>
                    <div className="space-y-2">
                      {streamDayNums.slice(0, -1).map(n => (
                        <div key={n} className="flex items-center gap-2.5 text-sm text-foreground/70">
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                          <span>Día {n} generado</span>
                        </div>
                      ))}
                      <div className="flex items-center gap-2.5 text-sm text-muted-foreground mt-1">
                        <div className="w-4 h-4 rounded-full border-2 border-primary/40 border-t-primary animate-spin shrink-0" />
                        <span>
                          {streamDayNums.length === 0
                            ? "Preparando itinerario..."
                            : `Generando Día ${streamDayNums.at(-1)}...`}
                        </span>
                      </div>
                    </div>
                    {wasTruncated && (
                      <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/30 px-5 py-4 flex flex-col sm:flex-row items-start sm:items-center gap-4">
                        <div className="flex-1">
                          <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">Itinerario incompleto — faltan días</p>
                          <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">El modelo llegó al límite. Pulsa para generar los días restantes con el mismo detalle.</p>
                        </div>
                        <Button
                          onClick={handleContinue}
                          className="gap-2 shrink-0 bg-amber-600 hover:bg-amber-700 text-white"
                          data-testid="btn-continue-truncated"
                        >
                          <ArrowRight className="w-4 h-4" />
                          Continuar generando
                        </Button>
                      </div>
                    )}
                  </div>
                ) : itineraryLoading ? (
                  <div className="space-y-3">
                    <Skeleton className="h-8 w-3/4" />
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-4 w-5/6" />
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-4 w-4/5" />
                  </div>
                ) : itinerary ? (
                  <>
                    <div
                      className="bg-card border border-border rounded-2xl p-8"
                      data-testid="itinerary-content"
                    >
                      <div className="flex items-center justify-between mb-6">
                        <div>
                          <h2 className="font-serif text-xl font-semibold text-foreground">
                            {viewingItineraryId && itineraryVersions
                              ? `Versión ${itineraryVersions.length - itineraryVersions.findIndex(v => v.id === viewingItineraryId)}`
                              : "Tu itinerario"}
                          </h2>
                          {viewingItineraryId && (
                            <button
                              onClick={() => setViewingItineraryId(null)}
                              className="text-xs text-primary hover:underline mt-0.5"
                            >
                              Ver versión más reciente
                            </button>
                          )}
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="text-xs text-muted-foreground">
                            Generado: {new Date(displayedItinerary?.generatedAt ?? itinerary.generatedAt).toLocaleDateString("es-ES")}
                          </span>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="gap-1.5 text-xs h-7 px-2"
                            onClick={handlePrint}
                            data-testid="btn-download-pdf-inline"
                          >
                            <Download className="w-3 h-3" />
                            PDF
                          </Button>
                        </div>
                      </div>
                      {/* Preamble — everything before first day heading */}
                      {parsedItineraryDays.preamble && (
                        <MarkdownContent content={parsedItineraryDays.preamble} className={MD_CLS} destinations={trip.destinations} enableAlternatives />
                      )}

                      {/* Fallback: no day headings parsed, render full content */}
                      {parsedItineraryDays.days.length === 0 && (
                        <MarkdownContent content={displayedItinerary?.content ?? itinerary.content} className={MD_CLS} destinations={trip.destinations} enableAlternatives />
                      )}

                      {/* Per-day sections with review buttons */}
                      {parsedItineraryDays.days.map((day, idx) => {
                        const isApproved = dayApprovals.has(day.dayNum);
                        const isRegenerating = regeneratingDay === idx;
                        const isSuggesting = suggestingDay === idx;
                        const isMapOpen = openMapDayIndex === idx;
                        const dayLines = day.content.split("\n").map(l => l.replace(/^[-*]\s/, "").trim()).filter(Boolean);
                        const timedActivities = dayLines.filter(l => TIMED_ACTIVITY_RE.test(l));
                        return (
                          <div key={idx} className="border-t border-border/40 mt-4 pt-4 first:border-0 first:mt-0 first:pt-0">
                            {isRegenerating ? (
                              <div>
                                <div className="flex items-center gap-2 text-sm text-muted-foreground mb-4">
                                  <div className="w-3.5 h-3.5 rounded-full border-2 border-primary/40 border-t-primary animate-spin shrink-0" />
                                  <span>Reescribiendo {day.title.replace(/^#+\s*/, "")}…</span>
                                </div>
                                {dayStreamContent && (
                                  <MarkdownContent content={dayStreamContent} className={MD_CLS} />
                                )}
                              </div>
                            ) : (
                              <MarkdownContent content={day.content} className={MD_CLS} destinations={trip.destinations} enableAlternatives />
                            )}

                            {!isRegenerating && isMapOpen && timedActivities.length > 0 && (
                              <DayMapView activities={timedActivities} destinations={trip.destinations} />
                            )}

                            {!isRegenerating && (
                              <div className="flex flex-wrap items-center gap-2 mt-3 mb-1 pl-0.5">
                                <button
                                  onClick={() => {
                                    const n = new Set(dayApprovals);
                                    if (n.has(day.dayNum)) {
                                      n.delete(day.dayNum);
                                      setTripSaved(false);
                                    } else {
                                      n.add(day.dayNum);
                                    }
                                    setDayApprovals(n);
                                    if (itinerary) {
                                      approveDaysApi.mutate({
                                        id: tripId,
                                        iid: itinerary.id,
                                        data: { approvedDays: [...n] },
                                      });
                                    }
                                  }}
                                  disabled={regeneratingDay !== null}
                                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                                    isApproved
                                      ? "bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-950/30 dark:border-emerald-800 dark:text-emerald-400"
                                      : "border-border text-muted-foreground hover:border-emerald-300 hover:text-emerald-600"
                                  }`}
                                >
                                  {isApproved
                                    ? <CheckCircle2 className="w-3.5 h-3.5" />
                                    : <Circle className="w-3.5 h-3.5" />}
                                  {isApproved ? "Aprobado ✓" : "Aprobar día"}
                                </button>
                                <button
                                  onClick={() => setSuggestingDay(isSuggesting ? null : idx)}
                                  disabled={regeneratingDay !== null}
                                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border text-xs font-medium text-muted-foreground hover:border-primary/60 hover:text-foreground transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                                >
                                  <MessageSquarePlus className="w-3.5 h-3.5" />
                                  Sugerir cambio
                                </button>
                                {timedActivities.length > 0 && (
                                  <button
                                    onClick={() => setOpenMapDayIndex(isMapOpen ? null : idx)}
                                    disabled={regeneratingDay !== null}
                                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed print:hidden ${
                                      isMapOpen
                                        ? "bg-blue-50 border-blue-200 text-blue-700 dark:bg-blue-950/30 dark:border-blue-800 dark:text-blue-400"
                                        : "border-border text-muted-foreground hover:border-blue-300 hover:text-blue-600"
                                    }`}
                                  >
                                    <Map className="w-3.5 h-3.5" />
                                    {isMapOpen ? "Ocultar mapa" : "Ver mapa del día"}
                                  </button>
                                )}
                              </div>
                            )}

                            {isSuggesting && !isRegenerating && (
                              <div className="mt-2 mb-2 space-y-2 pl-0.5">
                                <Textarea
                                  placeholder={`¿Qué cambiamos en el ${day.title.replace(/^#+\s*/, "")}? P.ej. "Añade una cena con vistas al mar"`}
                                  value={daySuggestions[idx] ?? ""}
                                  onChange={e => setDaySuggestions(prev => ({ ...prev, [idx]: e.target.value }))}
                                  rows={2}
                                  className="text-sm"
                                />
                                <div className="flex gap-2">
                                  <Button
                                    size="sm"
                                    className="gap-1.5"
                                    onClick={() => handleRegenerateDay(idx, day)}
                                    disabled={!daySuggestions[idx]?.trim()}
                                  >
                                    <Send className="w-3.5 h-3.5" />
                                    Aplicar cambio
                                  </Button>
                                  <Button size="sm" variant="ghost" onClick={() => setSuggestingDay(null)}>
                                    Cancelar
                                  </Button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}

                      {/* Postamble — trip-level summary section extracted from last day */}
                      {parsedItineraryDays.postamble && (
                        <div className="mt-4 pt-4 border-t border-border/40">
                          <MarkdownContent content={parsedItineraryDays.postamble} className={MD_CLS} destinations={trip.destinations} enableAlternatives />
                        </div>
                      )}

                      {/* All days approved → Guardar Viaje flow */}
                      {parsedItineraryDays.days.length > 0 && dayApprovals.size === parsedItineraryDays.days.length && (
                        <div className="mt-6">
                          {!tripSaved ? (
                            <div className="rounded-xl border border-emerald-200 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/30 px-5 py-4 flex flex-col sm:flex-row sm:items-center gap-4">
                              <div className="flex items-center gap-3 flex-1">
                                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                <div>
                                  <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-300">Todos los días aprobados</p>
                                  <p className="text-xs text-emerald-700 dark:text-emerald-400 mt-0.5">Has revisado el itinerario completo. Guárdalo para acceder a las opciones de descarga y compartir.</p>
                                </div>
                              </div>
                              <Button
                                onClick={() => setTripSaved(true)}
                                className="gap-2 shrink-0 bg-emerald-600 hover:bg-emerald-700 text-white"
                              >
                                <Save className="w-4 h-4" />
                                Guardar viaje
                              </Button>
                            </div>
                          ) : (
                            <div className="rounded-xl border border-emerald-200 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/30 px-5 py-5 space-y-4">
                              <div className="flex items-center gap-3">
                                <BookmarkCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-300">¡Viaje guardado! ¿Qué quieres hacer ahora?</p>
                              </div>
                              <div className="flex flex-wrap gap-2 pl-8">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="gap-1.5 border-emerald-300 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-700 dark:text-emerald-300"
                                  onClick={handlePrint}
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  Descargar PDF
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="gap-1.5 border-emerald-300 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-700 dark:text-emerald-300"
                                  onClick={handleExportCalendar}
                                >
                                  <CalendarPlus className="w-3.5 h-3.5" />
                                  Añadir al calendario
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="gap-1.5 border-emerald-300 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-700 dark:text-emerald-300"
                                  onClick={handleShare}
                                >
                                  <Share2 className="w-3.5 h-3.5" />
                                  Compartir viaje
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="gap-1.5 text-emerald-700 hover:bg-emerald-100 dark:text-emerald-400"
                                  onClick={() => navigate("/")}
                                >
                                  <ArrowLeft className="w-3.5 h-3.5" />
                                  Volver a mis viajes
                                </Button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Truncation banner — shown when itinerary was cut off by token limit */}
                      {wasTruncated && !streaming && (
                        <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/30 px-5 py-4 flex flex-col sm:flex-row items-start sm:items-center gap-4">
                          <div className="flex-1">
                            <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">El itinerario está incompleto</p>
                            <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">El modelo llegó al límite de longitud. Pulsa para generar los días restantes con el mismo nivel de detalle.</p>
                          </div>
                          <Button
                            onClick={handleContinue}
                            className="gap-2 shrink-0 bg-amber-600 hover:bg-amber-700 text-white"
                            data-testid="btn-continue-truncated"
                          >
                            <ArrowRight className="w-4 h-4" />
                            Continuar generando
                          </Button>
                        </div>
                      )}

                      {/* Rating UI */}
                      {displayedItinerary && (
                        <div className="border-t border-border/60 pt-5 mt-8">
                          <p className="text-xs text-muted-foreground mb-3">¿Qué te ha parecido este itinerario?</p>
                          <div className="flex items-center gap-3 flex-wrap">
                            <button
                              onClick={async () => {
                                const newRating = displayedItinerary.rating === "up" ? undefined : "up";
                                if (newRating) {
                                  setShowFeedbackBox(false);
                                  await handleRate(displayedItinerary.id, "up");
                                }
                              }}
                              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl border text-sm font-medium transition-colors ${
                                displayedItinerary.rating === "up"
                                  ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                                  : "border-border text-muted-foreground hover:border-emerald-300 hover:text-emerald-600"
                              }`}
                              data-testid="btn-rate-up"
                            >
                              <ThumbsUp className="w-4 h-4" />
                              Me gusta
                            </button>
                            <button
                              onClick={() => {
                                if (displayedItinerary.rating !== "down") {
                                  setShowFeedbackBox(!showFeedbackBox);
                                }
                              }}
                              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl border text-sm font-medium transition-colors ${
                                displayedItinerary.rating === "down"
                                  ? "bg-red-50 border-red-200 text-red-700"
                                  : "border-border text-muted-foreground hover:border-red-300 hover:text-red-600"
                              }`}
                              data-testid="btn-rate-down"
                            >
                              <ThumbsDown className="w-4 h-4" />
                              Mejorable
                            </button>
                            {displayedItinerary.rating === "down" && displayedItinerary.ratingNote && (
                              <span className="text-xs text-muted-foreground italic max-w-xs truncate">
                                "{displayedItinerary.ratingNote}"
                              </span>
                            )}
                          </div>

                          {showFeedbackBox && (
                            <div className="mt-4 space-y-3">
                              <Textarea
                                placeholder="¿Qué mejorarías? La IA lo tendrá en cuenta al regenerar..."
                                value={feedbackText}
                                onChange={(e) => setFeedbackText(e.target.value)}
                                rows={3}
                                className="text-sm"
                                data-testid="feedback-textarea"
                              />
                              <div className="flex gap-2 flex-wrap">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={async () => {
                                    await handleRate(displayedItinerary.id, "down", feedbackText || undefined);
                                    setShowFeedbackBox(false);
                                  }}
                                >
                                  Solo guardar valoración
                                </Button>
                                <Button
                                  size="sm"
                                  className="gap-2"
                                  onClick={async () => {
                                    await handleRate(displayedItinerary.id, "down", feedbackText || undefined);
                                    handleGenerate(feedbackText || undefined);
                                  }}
                                  data-testid="btn-regenerate-with-feedback"
                                >
                                  <RefreshCw className="w-3.5 h-3.5" />
                                  Regenerar con este feedback
                                </Button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* History panel */}
                    {(itineraryVersions?.length ?? 0) > 1 && (
                      <div className="bg-card border border-border rounded-2xl overflow-hidden mt-4">
                        <button
                          onClick={() => { setShowHistory(!showHistory); setConfirmClearHistory(false); }}
                          className="w-full flex items-center gap-3 px-5 py-4 hover:bg-muted/30 transition-colors"
                          data-testid="btn-history"
                        >
                          <History className="w-4 h-4 text-muted-foreground flex-shrink-0" />
                          <span className="text-sm font-semibold text-foreground flex-1 text-left">
                            Versiones anteriores ({(itineraryVersions?.length ?? 1) - 1})
                          </span>
                          {showHistory ? (
                            <ChevronUp className="w-4 h-4 text-muted-foreground" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-muted-foreground" />
                          )}
                        </button>
                        {showHistory && (
                          <div className="border-t border-border/60 p-4 space-y-2">
                            {itineraryVersions!.map((v, idx) => {
                              const isActive = viewingItineraryId === v.id || (!viewingItineraryId && idx === 0);
                              const isLatest = idx === 0;
                              const isDeleting = deletingVersionId === v.id;
                              return (
                                <div
                                  key={v.id}
                                  className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm transition-colors ${
                                    isActive ? "border-primary/40 bg-primary/5" : "border-border"
                                  }`}
                                >
                                  <button
                                    onClick={() => setViewingItineraryId(isLatest && !viewingItineraryId ? null : v.id)}
                                    className="flex items-center gap-3 flex-1 text-left min-w-0"
                                  >
                                    <span className="font-medium text-foreground truncate">
                                      Versión {itineraryVersions!.length - idx}
                                      {isLatest && <span className="ml-2 text-xs text-primary font-normal">(más reciente)</span>}
                                    </span>
                                    <span className="text-xs text-muted-foreground flex-shrink-0">
                                      {new Date(v.generatedAt).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" })}
                                    </span>
                                    {v.rating === "up" && <ThumbsUp className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />}
                                    {v.rating === "down" && <ThumbsDown className="w-3.5 h-3.5 text-red-500 flex-shrink-0" />}
                                  </button>
                                  {!isLatest && (
                                    <button
                                      onClick={() => handleDeleteVersion(v.id)}
                                      disabled={isDeleting || deletingVersionId !== null}
                                      title="Eliminar esta versión"
                                      className="flex-shrink-0 p-1.5 rounded-lg text-muted-foreground hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                                    >
                                      {isDeleting
                                        ? <div className="w-3.5 h-3.5 rounded-full border-2 border-red-400 border-t-transparent animate-spin" />
                                        : <Trash2 className="w-3.5 h-3.5" />}
                                    </button>
                                  )}
                                </div>
                              );
                            })}

                            {/* Limpiar historial */}
                            {(itineraryVersions?.length ?? 0) > 1 && (
                              <div className="pt-2 border-t border-border/40 mt-2">
                                {!confirmClearHistory ? (
                                  <button
                                    onClick={() => setConfirmClearHistory(true)}
                                    className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-red-500 transition-colors px-1 py-1"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    Limpiar historial (dejar solo la más reciente)
                                  </button>
                                ) : (
                                  <div className="flex items-center gap-3 flex-wrap">
                                    <span className="text-xs text-muted-foreground">¿Eliminar todas las versiones antiguas?</span>
                                    <div className="flex gap-2">
                                      <Button
                                        size="sm"
                                        variant="destructive"
                                        className="h-7 text-xs gap-1.5 px-3"
                                        onClick={handleClearHistory}
                                        disabled={deletingVersionId !== null}
                                      >
                                        <Trash2 className="w-3 h-3" />
                                        Sí, limpiar
                                      </Button>
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        className="h-7 text-xs px-3"
                                        onClick={() => setConfirmClearHistory(false)}
                                      >
                                        Cancelar
                                      </Button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="h-full min-h-64 bg-card border border-dashed border-border rounded-2xl flex flex-col items-center justify-center p-10 text-center">
                    <Sparkles className="w-10 h-10 text-muted-foreground/30 mb-4" />
                    <h3 className="font-serif text-lg font-semibold text-foreground mb-2">
                      Tu itinerario está listo para generarse
                    </h3>
                    <p className="text-sm text-muted-foreground max-w-sm">
                      Pulsa "Generar itinerario con IA" y nuestra inteligencia artificial creará
                      una ruta completamente personalizada para ti.
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* ── Day Regeneration Modal ─────────────────────────────────────────── */}
      {regeneratingDay !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-card border border-border rounded-2xl shadow-2xl w-full max-w-sm p-8 flex flex-col items-center gap-5 text-center">
            <div className="w-14 h-14 rounded-full border-4 border-primary/20 border-t-primary animate-spin" />
            <div className="space-y-1.5">
              <p className="font-serif text-lg font-semibold text-foreground">Aplicando cambios</p>
              <p className="text-sm text-muted-foreground">
                Reescribiendo{regeneratingDayTitle ? ` el ${regeneratingDayTitle}` : " el día"}…
              </p>
              <p className="text-xs text-muted-foreground/70 mt-1">
                La IA analiza el contexto del viaje para garantizar coherencia entre días.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Share Modal */}
      {showShareModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
          onClick={(e) => { if (e.target === e.currentTarget) setShowShareModal(false); }}
        >
          <div className="bg-card border border-border rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center">
                  <Share2 className="w-4 h-4 text-primary" />
                </div>
                <h2 className="font-serif text-lg font-semibold text-foreground">
                  Compartir itinerario
                </h2>
              </div>
              <button
                onClick={() => setShowShareModal(false)}
                className="text-muted-foreground hover:text-foreground transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-sm text-muted-foreground">
              Cualquier persona con este enlace podrá ver tu itinerario de solo lectura, sin necesidad de registrarse.
            </p>

            <div className="flex items-center gap-2 bg-muted rounded-xl px-4 py-3 border border-border">
              <Link className="w-4 h-4 text-muted-foreground shrink-0" />
              <span className="text-sm text-foreground truncate flex-1 font-mono select-all">
                {shareUrl ?? (trip?.shareToken ? buildShareUrl(trip.shareToken) : "")}
              </span>
            </div>

            <div className="flex gap-3">
              <Button
                className="flex-1 gap-2"
                onClick={handleCopyLink}
                data-testid="btn-copy-share-link"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Copiado
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copiar enlace
                  </>
                )}
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="gap-2 text-destructive hover:text-destructive border-destructive/30 hover:border-destructive/60"
                onClick={handleUnshare}
                disabled={unshareTrip.isPending}
                data-testid="btn-unshare-trip"
              >
                {unshareTrip.isPending ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <X className="w-3.5 h-3.5" />
                )}
                Desactivar
              </Button>
            </div>

            <p className="text-xs text-muted-foreground text-center">
              Puedes desactivar el enlace en cualquier momento.
            </p>
          </div>
        </div>
      )}
    </>
  );
}
