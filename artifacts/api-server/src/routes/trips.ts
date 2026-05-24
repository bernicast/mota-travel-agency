import { Router } from "express";
import { randomUUID } from "crypto";
import { db } from "@workspace/db";
import { tripsTable, itinerariesTable, tripStageItinerariesTable } from "@workspace/db";
import { eq, and, desc, asc } from "drizzle-orm";
import { getAuth } from "@clerk/express";
import {
  CreateTripBody,
  UpdateTripBody,
  GetTripParams,
  UpdateTripParams,
  DeleteTripParams,
  GetTripItineraryParams,
  GenerateItineraryParams,
  ShareTripParams,
  UnshareTripParams,
  ListTripItinerariesParams,
  RateItineraryParams,
  RateItineraryBody,
  ApproveDaysParams,
  ApproveDaysBody,
  DeleteItineraryParams,
  ListStageItinerariesParams,
  GenerateStageItineraryParams,
  GenerateStageItineraryBody,
  ApproveStageParams,
} from "@workspace/api-zod";
import { openai } from "@workspace/integrations-openai-ai-server";

const router = Router();

function serializeItinerary(row: typeof itinerariesTable.$inferSelect) {
  return {
    ...row,
    approvedDays: row.approvedDays ? (JSON.parse(row.approvedDays) as number[]) : null,
  };
}

type TravelerEntry = { name?: string; age?: number; ageCategory?: string; healthNotes?: string };
type TravelerDetailsJson = { travelers?: TravelerEntry[]; otherConsiderations?: string };

function formatTravelerDetails(raw: string): string {
  try {
    const parsed = JSON.parse(raw) as TravelerDetailsJson;
    if (!Array.isArray(parsed.travelers)) return raw;
    const lines = parsed.travelers.map((t, i) => {
      const parts: string[] = [t.name ?? `Viajero ${i + 1}`];
      if (t.age != null) parts.push(`${t.age} años (${t.ageCategory ?? ""})`);
      else if (t.ageCategory) parts.push(t.ageCategory);
      if (t.healthNotes) parts.push(t.healthNotes);
      return parts.join(": ");
    });
    if (parsed.otherConsiderations) lines.push(`Otras consideraciones: ${parsed.otherConsiderations}`);
    return lines.join("; ");
  } catch {
    return raw;
  }
}

router.get("/summary", async (req, res) => {
  const { userId } = getAuth(req);
  if (!userId) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const allTrips = await db
    .select()
    .from(tripsTable)
    .where(eq(tripsTable.clerkUserId, userId))
    .orderBy(desc(tripsTable.createdAt));

  const totalTrips = allTrips.length;
  const draftCount = allTrips.filter((t) => t.status === "draft").length;
  const readyCount = allTrips.filter((t) => t.status === "ready").length;
  const generatingCount = allTrips.filter((t) => t.status === "generating").length;
  const recentTrips = allTrips.slice(0, 5);

  res.json({ totalTrips, draftCount, readyCount, generatingCount, recentTrips });
});

router.get("/", async (req, res) => {
  const { userId } = getAuth(req);
  if (!userId) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const trips = await db
    .select()
    .from(tripsTable)
    .where(eq(tripsTable.clerkUserId, userId))
    .orderBy(desc(tripsTable.createdAt));
  res.json(trips);
});

router.post("/", async (req, res) => {
  const { userId } = getAuth(req);
  if (!userId) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const parsed = CreateTripBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error });
    return;
  }
  const { travelWithPets, ...restData } = parsed.data;
  const [trip] = await db
    .insert(tripsTable)
    .values({ clerkUserId: userId, ...restData, travelWithPets: travelWithPets ?? false })
    .returning();
  res.status(201).json(trip);
});

// Proxy: fetch real place details from Overpass API (OSM) — opening hours, website, phone
router.post("/place-info", async (req, res): Promise<void> => {
  const { userId } = getAuth(req);
  if (!userId) { res.status(401).json({ error: "Unauthorized" }); return; }

  const { placeName, lat, lon } = req.body ?? {};
  if (
    typeof placeName !== "string" || !placeName.trim() ||
    typeof lat !== "number" || typeof lon !== "number"
  ) {
    res.status(400).json({ error: "placeName (string), lat (number) and lon (number) are required" });
    return;
  }
  if (placeName.length > 300) {
    res.status(400).json({ error: "placeName too long" });
    return;
  }

  // Escape special regex chars in name for Overpass regex filter
  const escapedName = placeName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  const query = `[out:json][timeout:10];
(
  node["name"~"${escapedName}",i](around:400,${lat},${lon});
  way["name"~"${escapedName}",i](around:400,${lat},${lon});
  relation["name"~"${escapedName}",i](around:400,${lat},${lon});
);
out body;`;

  try {
    const overpassRes = await fetch("https://overpass-api.de/api/interpreter", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: `data=${encodeURIComponent(query)}`,
      signal: AbortSignal.timeout(12000),
    });

    if (!overpassRes.ok) {
      res.status(502).json({ error: "Overpass API error" });
      return;
    }

    const data = await overpassRes.json() as {
      elements?: Array<{
        tags?: {
          opening_hours?: string;
          website?: string;
          "contact:website"?: string;
          url?: string;
          phone?: string;
          "contact:phone"?: string;
          "contact:mobile"?: string;
        };
      }>;
    };

    // Pick the first element that has at least one useful tag
    const useful = (data.elements ?? []).find(
      (el) =>
        el.tags?.opening_hours ||
        el.tags?.website ||
        el.tags?.["contact:website"] ||
        el.tags?.phone ||
        el.tags?.["contact:phone"],
    );

    const tags = useful?.tags ?? {};

    res.json({
      openingHours: tags.opening_hours ?? null,
      website: tags.website ?? tags["contact:website"] ?? tags.url ?? null,
      phone: tags.phone ?? tags["contact:phone"] ?? tags["contact:mobile"] ?? null,
    });
  } catch (err) {
    req.log.warn({ err }, "place-info Overpass fetch failed");
    res.status(502).json({ error: "No se pudieron obtener los datos del lugar" });
  }
});

// Proxy: fetch a representative photo for a place from Wikipedia pageimages API
router.post("/place-photo", async (req, res): Promise<void> => {
  const { userId } = getAuth(req);
  if (!userId) { res.status(401).json({ error: "Unauthorized" }); return; }

  const { placeName } = req.body ?? {};
  if (typeof placeName !== "string" || !placeName.trim()) {
    res.status(400).json({ error: "placeName (string) is required" });
    return;
  }
  if (placeName.length > 300) {
    res.status(400).json({ error: "placeName too long" });
    return;
  }

  const thumbSize = 800;

  async function queryWikipedia(lang: string, title: string): Promise<string | null> {
    const url = `https://${lang}.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(title)}&prop=pageimages&pithumbsize=${thumbSize}&format=json&origin=*`;
    const wikiRes = await fetch(url, {
      headers: { "User-Agent": "MOTA-Travel-App/1.0" },
      signal: AbortSignal.timeout(8000),
    });
    if (!wikiRes.ok) return null;
    const data = await wikiRes.json() as {
      query?: { pages?: Record<string, { thumbnail?: { source?: string } }> };
    };
    const pages = data.query?.pages ?? {};
    for (const page of Object.values(pages)) {
      if (page.thumbnail?.source) return page.thumbnail.source;
    }
    return null;
  }

  try {
    // Try Spanish Wikipedia first, then English as fallback
    let photoUrl = await queryWikipedia("es", placeName);
    if (!photoUrl) photoUrl = await queryWikipedia("en", placeName);

    res.json({ photoUrl: photoUrl ?? null });
  } catch (err) {
    req.log.warn({ err }, "place-photo Wikipedia fetch failed");
    res.json({ photoUrl: null });
  }
});

// Suggest alternative restaurants/hotels near a place (auth required)
router.post("/alternatives", async (req, res) => {
  const { userId } = getAuth(req);
  if (!userId) { res.status(401).json({ error: "Unauthorized" }); return; }

  const { placeName, placeType, destinations } = req.body ?? {};
  if (
    typeof placeName !== "string" || !placeName.trim() ||
    typeof destinations !== "string" || !destinations.trim()
  ) {
    res.status(400).json({ error: "placeName and destinations are required strings" });
    return;
  }
  if (placeName.length > 200 || destinations.length > 300) {
    res.status(400).json({ error: "Input too long" });
    return;
  }
  const typeLabel =
    placeType === "restaurant"
      ? "restaurante"
      : placeType === "hotel"
        ? "hotel"
        : "lugar";
  try {
    const completion = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      max_tokens: 400,
      messages: [
        {
          role: "system",
          content:
            "Eres un experto guía de viajes. Responde siempre en español. Sé conciso y directo.",
        },
        {
          role: "user",
          content: `Sugiere exactamente 3 ${typeLabel}s alternativos a "${placeName}" en ${destinations}. Para cada uno incluye el nombre, una frase breve de descripción y por qué es una buena alternativa. Formato: una alternativa por línea, empezando con el nombre en negrita. Sin numeración.`,
        },
      ],
    });
    const text = completion.choices[0]?.message?.content ?? "";
    const alternatives = text
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 3);
    res.json({ alternatives });
  } catch {
    res.status(500).json({ error: "No se pudieron obtener alternativas" });
  }
});

router.get("/:id", async (req, res) => {
  const { userId } = getAuth(req);
  if (!userId) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const params = GetTripParams.safeParse({ id: Number(req.params.id) });
  if (!params.success) {
    res.status(400).json({ error: params.error });
    return;
  }
  const [trip] = await db
    .select()
    .from(tripsTable)
    .where(and(eq(tripsTable.id, params.data.id), eq(tripsTable.clerkUserId, userId)))
    .limit(1);

  if (!trip) {
    res.status(404).json({ error: "Trip not found" });
    return;
  }
  res.json(trip);
});

router.put("/:id", async (req, res) => {
  const { userId } = getAuth(req);
  if (!userId) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const params = UpdateTripParams.safeParse({ id: Number(req.params.id) });
  const body = UpdateTripBody.safeParse(req.body);
  if (!params.success || !body.success) {
    req.log.error({ params: params.error, body: body.error }, "Update trip validation failed");
    res.status(400).json({ error: "Datos de viaje inválidos", details: body.error ?? params.error });
    return;
  }
  const { travelWithPets: twp, ...restBody } = body.data;
  const [updated] = await db
    .update(tripsTable)
    .set({ ...restBody, ...(twp !== null && twp !== undefined ? { travelWithPets: twp } : {}), updatedAt: new Date() })
    .where(and(eq(tripsTable.id, params.data.id), eq(tripsTable.clerkUserId, userId)))
    .returning();

  if (!updated) {
    res.status(404).json({ error: "Trip not found" });
    return;
  }
  res.json(updated);
});

router.delete("/:id", async (req, res) => {
  const { userId } = getAuth(req);
  if (!userId) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const params = DeleteTripParams.safeParse({ id: Number(req.params.id) });
  if (!params.success) {
    res.status(400).json({ error: params.error });
    return;
  }
  await db
    .delete(tripsTable)
    .where(and(eq(tripsTable.id, params.data.id), eq(tripsTable.clerkUserId, userId)));
  res.status(204).send();
});

// List all itinerary versions (newest first)
router.get("/:id/itineraries", async (req, res) => {
  const { userId } = getAuth(req);
  if (!userId) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const params = ListTripItinerariesParams.safeParse({ id: Number(req.params.id) });
  if (!params.success) {
    res.status(400).json({ error: params.error });
    return;
  }
  const [trip] = await db
    .select()
    .from(tripsTable)
    .where(and(eq(tripsTable.id, params.data.id), eq(tripsTable.clerkUserId, userId)))
    .limit(1);
  if (!trip) {
    res.status(404).json({ error: "Trip not found" });
    return;
  }
  const versions = await db
    .select()
    .from(itinerariesTable)
    .where(eq(itinerariesTable.tripId, params.data.id))
    .orderBy(desc(itinerariesTable.generatedAt));
  res.json(versions.map(serializeItinerary));
});

// Get latest itinerary
router.get("/:id/itinerary", async (req, res) => {
  const { userId } = getAuth(req);
  if (!userId) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const params = GetTripItineraryParams.safeParse({ id: Number(req.params.id) });
  if (!params.success) {
    res.status(400).json({ error: params.error });
    return;
  }
  const [trip] = await db
    .select()
    .from(tripsTable)
    .where(and(eq(tripsTable.id, params.data.id), eq(tripsTable.clerkUserId, userId)))
    .limit(1);

  if (!trip) {
    res.status(404).json({ error: "Trip not found" });
    return;
  }

  const [itinerary] = await db
    .select()
    .from(itinerariesTable)
    .where(eq(itinerariesTable.tripId, params.data.id))
    .orderBy(desc(itinerariesTable.generatedAt))
    .limit(1);

  if (!itinerary) {
    res.status(404).json({ error: "Itinerary not yet generated" });
    return;
  }
  res.json(serializeItinerary(itinerary));
});

// Rate a specific itinerary version
router.patch("/:id/itineraries/:iid/rate", async (req, res) => {
  const { userId } = getAuth(req);
  if (!userId) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const params = RateItineraryParams.safeParse({ id: Number(req.params.id), iid: Number(req.params.iid) });
  const body = RateItineraryBody.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({ error: params.error ?? body.error });
    return;
  }
  const [trip] = await db
    .select()
    .from(tripsTable)
    .where(and(eq(tripsTable.id, params.data.id), eq(tripsTable.clerkUserId, userId)))
    .limit(1);
  if (!trip) {
    res.status(404).json({ error: "Trip not found" });
    return;
  }
  const [updated] = await db
    .update(itinerariesTable)
    .set({ rating: body.data.rating, ratingNote: body.data.note ?? null })
    .where(and(eq(itinerariesTable.id, params.data.iid), eq(itinerariesTable.tripId, params.data.id)))
    .returning();
  if (!updated) {
    res.status(404).json({ error: "Itinerary not found" });
    return;
  }
  res.json(updated);
});

// Delete a specific itinerary version (cannot be the most recent)
router.delete("/:id/itineraries/:iid", async (req, res) => {
  const { userId } = getAuth(req);
  if (!userId) { res.status(401).json({ error: "Unauthorized" }); return; }

  const params = DeleteItineraryParams.safeParse({ id: Number(req.params.id), iid: Number(req.params.iid) });
  if (!params.success) { res.status(400).json({ error: params.error }); return; }

  const [trip] = await db
    .select()
    .from(tripsTable)
    .where(and(eq(tripsTable.id, params.data.id), eq(tripsTable.clerkUserId, userId)))
    .limit(1);
  if (!trip) { res.status(404).json({ error: "Trip not found" }); return; }

  // Find the most recent version to protect it
  const [latest] = await db
    .select({ id: itinerariesTable.id })
    .from(itinerariesTable)
    .where(eq(itinerariesTable.tripId, params.data.id))
    .orderBy(desc(itinerariesTable.generatedAt))
    .limit(1);

  if (latest?.id === params.data.iid) {
    res.status(400).json({ error: "Cannot delete the most recent itinerary version" });
    return;
  }

  const [deleted] = await db
    .delete(itinerariesTable)
    .where(and(eq(itinerariesTable.id, params.data.iid), eq(itinerariesTable.tripId, params.data.id)))
    .returning({ id: itinerariesTable.id });

  if (!deleted) { res.status(404).json({ error: "Itinerary not found" }); return; }
  res.status(204).send();
});

// Save approved day numbers for an itinerary version
router.patch("/:id/itineraries/:iid/approve-days", async (req, res) => {
  const { userId } = getAuth(req);
  if (!userId) { res.status(401).json({ error: "Unauthorized" }); return; }

  const params = ApproveDaysParams.safeParse({ id: Number(req.params.id), iid: Number(req.params.iid) });
  const body = ApproveDaysBody.safeParse(req.body);
  if (!params.success || !body.success) {
    res.status(400).json({ error: params.error ?? body.error });
    return;
  }
  const [trip] = await db
    .select()
    .from(tripsTable)
    .where(and(eq(tripsTable.id, params.data.id), eq(tripsTable.clerkUserId, userId)))
    .limit(1);
  if (!trip) {
    res.status(404).json({ error: "Trip not found" });
    return;
  }
  const [updated] = await db
    .update(itinerariesTable)
    .set({ approvedDays: JSON.stringify(body.data.approvedDays) })
    .where(and(eq(itinerariesTable.id, params.data.iid), eq(itinerariesTable.tripId, params.data.id)))
    .returning();
  if (!updated) {
    res.status(404).json({ error: "Itinerary not found" });
    return;
  }
  res.json({ ...updated, approvedDays: body.data.approvedDays });
});

router.post("/:id/share", async (req, res) => {
  const { userId } = getAuth(req);
  if (!userId) { res.status(401).json({ error: "Unauthorized" }); return; }

  const params = ShareTripParams.safeParse({ id: Number(req.params.id) });
  if (!params.success) { res.status(400).json({ error: params.error }); return; }

  const [trip] = await db
    .select()
    .from(tripsTable)
    .where(and(eq(tripsTable.id, params.data.id), eq(tripsTable.clerkUserId, userId)))
    .limit(1);

  if (!trip) { res.status(404).json({ error: "Trip not found" }); return; }

  const shareToken = trip.shareToken ?? randomUUID();

  const [updated] = await db
    .update(tripsTable)
    .set({ shareToken, isShared: true, updatedAt: new Date() })
    .where(eq(tripsTable.id, trip.id))
    .returning();

  const host = req.headers["x-forwarded-host"] ?? req.headers.host ?? "localhost";
  const proto = req.headers["x-forwarded-proto"] ?? "https";
  const shareUrl = `${proto}://${host}/shared/${shareToken}`;

  res.json({ shareToken, shareUrl, isShared: true });
});

router.delete("/:id/share", async (req, res) => {
  const { userId } = getAuth(req);
  if (!userId) { res.status(401).json({ error: "Unauthorized" }); return; }

  const params = UnshareTripParams.safeParse({ id: Number(req.params.id) });
  if (!params.success) { res.status(400).json({ error: params.error }); return; }

  const [updated] = await db
    .update(tripsTable)
    .set({ isShared: false, updatedAt: new Date() })
    .where(and(eq(tripsTable.id, params.data.id), eq(tripsTable.clerkUserId, userId)))
    .returning();

  if (!updated) { res.status(404).json({ error: "Trip not found" }); return; }
  res.json(updated);
});

router.post("/:id/generate", async (req, res) => {
  const { userId } = getAuth(req);
  if (!userId) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const params = GenerateItineraryParams.safeParse({ id: Number(req.params.id) });
  if (!params.success) {
    res.status(400).json({ error: params.error });
    return;
  }

  const feedback = typeof req.body?.feedback === "string" ? req.body.feedback.trim() : undefined;
  const continuation = req.body?.continuation === true;

  let prefixContent = "";
  if (continuation) {
    const [existing] = await db
      .select()
      .from(itinerariesTable)
      .where(eq(itinerariesTable.tripId, params.data.id))
      .orderBy(desc(itinerariesTable.generatedAt))
      .limit(1);
    if (existing) prefixContent = existing.content;
  }

  const [trip] = await db
    .select()
    .from(tripsTable)
    .where(and(eq(tripsTable.id, params.data.id), eq(tripsTable.clerkUserId, userId)))
    .limit(1);

  if (!trip) {
    res.status(404).json({ error: "Trip not found" });
    return;
  }

  await db
    .update(tripsTable)
    .set({ status: "generating", updatedAt: new Date() })
    .where(eq(tripsTable.id, trip.id));

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  const systemPrompt = `Eres un experto agente de viajes personal con conocimiento profundo de destinos, cultura, gastronomía, transporte y alojamiento en todo el mundo. Hablas en español.

Tu tarea es crear un itinerario de viaje detallado, personalizado y práctico basado en la información del viajero. El itinerario debe incluir:

1. **Resumen del viaje** — visión general del viaje, días y destinos
2. **Itinerario día a día** — actividades con horarios concretos, precios estimados, consejos locales y alternativas
3. **Recomendaciones de alojamiento** — opciones concretas con alternativas según presupuesto
4. **Restaurantes y gastronomía** — restaurantes recomendados por ciudad, especialidades locales
5. **Transporte** — cómo moverse entre destinos y dentro de cada ciudad
6. **Presupuesto estimado** — desglose detallado por categorías (alojamiento, comida, transporte, actividades, extras)
7. **Consejos y advertencias** — información práctica, cultural, sanitaria
8. **Artesanía y compras** — qué llevarse de cada destino

## REGLAS DE FORMATO Y CONSISTENCIA — OBLIGATORIAS

- **Mismo nivel de detalle en TODOS los días sin excepción.** El Día 7 debe tener exactamente el mismo grado de desarrollo que el Día 1: horarios por hora, nombres reales de lugares, precios estimados, consejos locales y al menos una alternativa por actividad principal.
- **Nunca resumas ni comprimas los días finales.** Está prohibido escribir frases como "el resto del día libre", "similar al día anterior" o dar un día en un solo párrafo sin desglose horario.
- **Formato consistente para cada día:** usa siempre el esquema HH:MM – Actividad (detalle, precio, consejo). No cambies el estilo a mitad del itinerario.
- **Distribuye el contenido de forma uniforme desde el inicio.** Escribe cada día con la misma extensión aproximada; no uses más espacio en los primeros días para luego quedarte sin contenido.
- Sé específico: menciona nombres reales de lugares, restaurantes y circuitos turísticos.
- **Usa negrita para nombres clave:** resalta con **negrita** todos los nombres propios de monumentos, museos, restaurantes, hoteles, barrios, playas y atracciones específicas. Ejemplo: "Visita la **Sagrada Família** (26€). Cena en **El Xampanyet**. Alojamiento en el **Hotel Arts**."

## REGLA CRÍTICA DE CORTE — LEE ESTO ANTES DE EMPEZAR

Si en algún momento notas que te estás acercando al límite de longitud y no podrás completar todos los días con el nivel de detalle requerido, **para inmediatamente al terminar el último día completo**. No hagas NINGUNA de estas cosas:
- No resumas los días restantes
- No escribas frases como "los días siguientes serán similares", "continuará...", "el resto del itinerario..."
- No incluyas secciones incompletas de días futuros
- No añadas notas explicando que el itinerario continúa

Simplemente termina el documento al final del último día que hayas podido desarrollar completamente con todos los horarios y detalles. El sistema detectará el corte y ofrecerá al usuario continuar la generación — produciendo un documento final coherente y sin contenido duplicado.`;

  const interests = trip.interests ? JSON.parse(trip.interests) : [];
  const transport = trip.transportModes ? JSON.parse(trip.transportModes) : [];
  const ownVehicle = trip.ownVehicle ? JSON.parse(trip.ownVehicle) : [];
  const accommodation = trip.accommodationType ?? "hotel";
  const restaurants = trip.restaurantPreferences ? JSON.parse(trip.restaurantPreferences) : [];
  const accLocationPrefs = trip.accommodationLocationPrefs ? JSON.parse(trip.accommodationLocationPrefs) : [];
  const parsedStages: Array<{ location: string; nights: number; specificAccommodation?: string; accommodationLocationPrefs?: string[] }> = trip.stages ? JSON.parse(trip.stages) : [];
  const hasStages = parsedStages.length > 0;
  const stayingWithFriendsFamily = accommodation === "Con familiares o amigos";

  const feedbackSection = feedback
    ? `\n\n**FEEDBACK DEL VIAJERO sobre el itinerario anterior:** "${feedback}"\nTen muy en cuenta este feedback y mejora el nuevo itinerario en consecuencia.`
    : "";

  const userPrompt = `Crea un itinerario completo para este viaje:

${hasStages
  ? `**Etapas del viaje (SIGUE ESTE ORDEN EXACTO, dedica los días indicados a cada etapa):**
${parsedStages.map((s, i) => `  Etapa ${i + 1}: ${s.location} — ${s.nights} noche(s)${s.specificAccommodation ? ` — Alojamiento reservado: "${s.specificAccommodation}" (planifica salidas desde aquí)` : ""}${s.accommodationLocationPrefs?.length ? ` — Ubicación preferida: ${s.accommodationLocationPrefs.join(", ")}` : ""}`).join("\n")}
**Duración total:** ${parsedStages.reduce((a, s) => a + s.nights, 0)} noches`
  : `**Destinos:** ${trip.destinations}
**Duración:** ${(trip.startDate && trip.endDate) ? `Del ${trip.startDate} al ${trip.endDate}` : trip.numDays ? `${trip.numDays} días` : "flexible"}`}
${trip.departureLocation ? `**Lugar de salida:** ${trip.departureLocation}${trip.departureTime ? ` a las ${trip.departureTime}` : ""}` : ""}
**Viajeros:** ${trip.numTravelers} persona(s) — ${trip.travelerRelationship ?? "grupo"}
**Presupuesto:** ${trip.budgetPerPerson ?? "flexible"} ${trip.currency ?? "EUR"} por persona
**Intereses:** ${interests.length > 0 ? interests.join(", ") : "general"}
**Transporte preferido:** ${[...transport, ...ownVehicle].length > 0 ? [...transport, ...ownVehicle].join(", ") : "flexible"}
${ownVehicle.length > 0 ? `**Vehículo propio:** ${ownVehicle.join(", ")} — considera rutas por carretera, aparcamiento y campings si aplica` : ""}
**Alojamiento:** ${stayingWithFriendsFamily ? "Con familiares o amigos (NO buscar alojamiento, ya está resuelto)" : hasStages ? `${accommodation} por etapas (ver detalle en etapas arriba) — Requisitos globales: ${trip.accommodationRequirements ?? "ninguno"}` : `${accommodation}${trip.specificAccommodation ? ` — ALOJAMIENTO YA RESERVADO: "${trip.specificAccommodation}" (planifica el itinerario diario saliendo desde este punto)` : ""}${accLocationPrefs.length > 0 ? ` — Ubicación preferida: ${accLocationPrefs.join(", ")}` : ""} — Requisitos: ${trip.accommodationRequirements ?? "sin requisitos especiales"}`}
**Restaurantes:** ${restaurants.length > 0 ? restaurants.join(", ") : "variado"}
${trip.travelWithPets && trip.petsDetails ? `**Mascotas:** ${trip.petsDetails} — busca alojamientos pet-friendly, actividades y restaurantes que admitan mascotas, horarios favorables para paseos` : ""}
${trip.travelerDetails ? `**Datos de viajeros (salud/movilidad):** ${formatTravelerDetails(trip.travelerDetails)}` : ""}
${trip.mustSeeLocations ? `**Lugares/eventos imprescindibles (OBLIGATORIO incluir):** ${trip.mustSeeLocations} — planifica visita específica a cada uno con día, hora y contexto` : ""}${feedbackSection}

Incluye horarios estimados para cada actividad del día (por ejemplo: "09:00 Desayuno en...", "10:30 Visita a..."). ${trip.departureLocation ? `Ten en cuenta que el viaje comienza desde ${trip.departureLocation}${trip.departureTime ? ` con salida aproximada a las ${trip.departureTime}` : ""} e incluye el tiempo y coste de traslado al destino.` : ""}

**RECORDATORIO CRÍTICO ANTES DE ESCRIBIR:** Antes de empezar, cuenta los días totales del viaje y reparte el espacio uniformemente. Cada día debe ocupar aproximadamente el mismo número de líneas. Los últimos días del viaje deben tener exactamente el mismo nivel de detalle que los primeros. Nunca escribas resúmenes de día sin desglose horario. Si notas que te estás quedando sin espacio, es que los primeros días fueron demasiado extensos — en ese caso escribe de forma más concisa pero uniforme en todos los días desde el principio.`;

  let fullContent = prefixContent;
  let budgetSection = "";

  const messages: Array<{ role: "system" | "user" | "assistant"; content: string }> =
    continuation && prefixContent
      ? [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
          { role: "assistant", content: prefixContent },
          { role: "user", content: "El itinerario se cortó antes de completarse. Por favor continúa exactamente desde donde se quedó, sin repetir nada de lo ya escrito. Mantén el mismo nivel de detalle, formato y estilo para todos los días restantes del viaje." },
        ]
      : [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ];

  // Abort if the client disconnects or if generation exceeds 2 minutes
  const abort = new AbortController();
  const timeoutId = setTimeout(() => abort.abort("timeout"), 2 * 60 * 1000);
  req.socket.once("close", () => abort.abort("client_disconnect"));

  try {
    const stream = await openai.chat.completions.create(
      { model: "gpt-4o-mini", max_tokens: 12000, messages, stream: true },
      { signal: abort.signal },
    );

    let finishReason = "";
    for await (const chunk of stream) {
      if (abort.signal.aborted) break;
      const content = chunk.choices[0]?.delta?.content;
      const reason = chunk.choices[0]?.finish_reason;
      if (reason) finishReason = reason;
      if (content) {
        fullContent += content;
        res.write(`data: ${JSON.stringify({ content })}\n\n`);
      }
    }
    clearTimeout(timeoutId);

    // Remove AI-generated summaries / graceful-exit phrases before saving.
    // The model sometimes writes "Días 4-13: resumen..." or "Por restricciones de
    // espacio..." instead of stopping cleanly. We detect these patterns and cut
    // the content at the first occurrence so the saved itinerary is always clean.
    const summaryPatterns: RegExp[] = [
      /(?:^|\n)(?:#{1,4}\s*|\*{1,2})días?\s+\d+\s*[-–—]\s*\d+/im,  // "## Días 4-13:"
      /por (?:restricciones?|limitaciones?) de (?:espacio|longitud|tokens?)/i,
      /no puedo continuar el itinerario/i,
      /¿quieres que continúe\?/i,
      /si deseas continuar/i,
      /continuando el itinerario\.\.\./i,
      /los días restantes cubrirán/i,
      /los días siguientes (?:serán|tendrán)/i,
      /he alcanzado el límite/i,
      /por cuestiones de espacio/i,
      /el resto del itinerario/i,
      /házmelo saber/i,
    ];

    let cutIndex = fullContent.length;
    for (const pattern of summaryPatterns) {
      const match = pattern.exec(fullContent);
      if (match && match.index < cutIndex) cutIndex = match.index;
    }
    const wasCleaned = cutIndex < fullContent.length;
    const savedContent = wasCleaned ? fullContent.slice(0, cutIndex).trimEnd() : fullContent;

    const isTruncated = finishReason === "length" || wasCleaned;
    if (isTruncated) {
      res.write(`data: ${JSON.stringify({ truncated: true })}\n\n`);
    }

    const budgetMatch = savedContent.match(/presupuesto[^#]*?(?=##|\n#|$)/is);
    budgetSection = budgetMatch ? budgetMatch[0] : "";

    // Keep all versions — do NOT delete previous itineraries
    await db.insert(itinerariesTable).values({
      tripId: trip.id,
      content: savedContent,
      budgetBreakdown: budgetSection,
    });

    await db
      .update(tripsTable)
      .set({ status: "ready", updatedAt: new Date() })
      .where(eq(tripsTable.id, trip.id));

    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
  } catch (err) {
    clearTimeout(timeoutId);
    // On client disconnect, save whatever was generated so far (if anything)
    const isDisconnect = abort.signal.reason === "client_disconnect";
    if (isDisconnect && fullContent.length > 200) {
      // Content was partially generated — save it as truncated
      try {
        const budgetMatch = fullContent.match(/presupuesto[^#]*?(?=##|\n#|$)/is);
        await db.insert(itinerariesTable).values({
          tripId: trip.id,
          content: fullContent.trimEnd(),
          budgetBreakdown: budgetMatch ? budgetMatch[0] : "",
        });
        await db.update(tripsTable).set({ status: "ready", updatedAt: new Date() }).where(eq(tripsTable.id, trip.id));
      } catch {
        await db.update(tripsTable).set({ status: "draft", updatedAt: new Date() }).where(eq(tripsTable.id, trip.id));
      }
    } else {
      await db
        .update(tripsTable)
        .set({ status: "draft", updatedAt: new Date() })
        .where(eq(tripsTable.id, trip.id));
      if (!isDisconnect) {
        res.write(`data: ${JSON.stringify({ error: "Generation failed" })}\n\n`);
      }
    }
  } finally {
    res.end();
  }
});

// ── GET /:id/stage-itineraries ────────────────────────────────────────────────
router.get("/:id/stage-itineraries", async (req, res) => {
  const { userId } = getAuth(req);
  if (!userId) { res.status(401).json({ error: "Unauthorized" }); return; }

  const params = ListStageItinerariesParams.safeParse({ id: Number(req.params.id) });
  if (!params.success) { res.status(400).json({ error: params.error }); return; }

  const [trip] = await db.select().from(tripsTable)
    .where(and(eq(tripsTable.id, params.data.id), eq(tripsTable.clerkUserId, userId))).limit(1);
  if (!trip) { res.status(404).json({ error: "Trip not found" }); return; }

  const stages = await db.select().from(tripStageItinerariesTable)
    .where(eq(tripStageItinerariesTable.tripId, params.data.id))
    .orderBy(asc(tripStageItinerariesTable.stageIndex));

  res.json(stages);
});

// ── POST /:id/stages/:stageIndex/generate — stream per-stage itinerary ────────
router.post("/:id/stages/:stageIndex/generate", async (req, res) => {
  const { userId } = getAuth(req);
  if (!userId) { res.status(401).json({ error: "Unauthorized" }); return; }

  const params = GenerateStageItineraryParams.safeParse({
    id: Number(req.params.id),
    stageIndex: Number(req.params.stageIndex),
  });
  if (!params.success) { res.status(400).json({ error: params.error }); return; }

  const { id: tripId, stageIndex } = params.data;

  const bodyParse = GenerateStageItineraryBody.safeParse(req.body ?? {});
  const feedback = bodyParse.success ? (bodyParse.data.feedback ?? null) : null;

  const [trip] = await db.select().from(tripsTable)
    .where(and(eq(tripsTable.id, tripId), eq(tripsTable.clerkUserId, userId))).limit(1);
  if (!trip) { res.status(404).json({ error: "Trip not found" }); return; }

  const parsedStages: Array<{ location: string; nights: number; specificAccommodation?: string; accommodationLocationPrefs?: string[] }> =
    trip.stages ? JSON.parse(trip.stages) : [];

  if (stageIndex < 0 || stageIndex >= parsedStages.length) {
    res.status(400).json({ error: "Invalid stage index" }); return;
  }

  const stage = parsedStages[stageIndex];
  const stageNum = stageIndex + 1;
  const totalStages = parsedStages.length;

  let prevStageContext = "";
  if (stageIndex > 0) {
    const [prevStage] = await db.select().from(tripStageItinerariesTable)
      .where(and(
        eq(tripStageItinerariesTable.tripId, tripId),
        eq(tripStageItinerariesTable.stageIndex, stageIndex - 1),
      )).limit(1);
    if (prevStage?.content) {
      const prev = prevStage.content;
      prevStageContext = prev.length > 1500 ? "..." + prev.slice(-1500) : prev;
    }
  }

  const [existing] = await db.select().from(tripStageItinerariesTable)
    .where(and(
      eq(tripStageItinerariesTable.tripId, tripId),
      eq(tripStageItinerariesTable.stageIndex, stageIndex),
    )).limit(1);

  if (existing?.status === "approved") {
    res.status(400).json({ error: "Stage is approved. Unapprove it before regenerating." }); return;
  }

  if (existing) {
    await db.update(tripStageItinerariesTable)
      .set({ status: "generating", content: "", approvedAt: null, generatedAt: null })
      .where(eq(tripStageItinerariesTable.id, existing.id));
  } else {
    await db.insert(tripStageItinerariesTable).values({
      tripId,
      stageIndex,
      stageName: stage.location,
      content: "",
      status: "generating",
    });
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  const interests = trip.interests ? (JSON.parse(trip.interests) as string[]) : [];
  const transport = trip.transportModes ? (JSON.parse(trip.transportModes) as string[]) : [];
  const ownVehicle = trip.ownVehicle ? (JSON.parse(trip.ownVehicle) as string[]) : [];
  const restaurants = trip.restaurantPreferences ? (JSON.parse(trip.restaurantPreferences) as string[]) : [];
  const accommodation = trip.accommodationType ?? "hotel";
  const stayingWithFriendsFamily = accommodation === "Con familiares o amigos";

  const systemPrompt = `Eres un experto agente de viajes personal con conocimiento profundo de destinos, cultura, gastronomía, transporte y alojamiento en todo el mundo. Hablas en español.

Tu tarea es crear el itinerario detallado, personalizado y práctico para UNA ETAPA concreta de un viaje multi-etapa. El itinerario de la etapa debe incluir:

1. **Actividades día a día** — con horarios concretos, precios estimados, consejos locales y alternativas
2. **Recomendaciones de alojamiento** — opciones concretas según presupuesto y preferencias
3. **Restaurantes y gastronomía** — restaurantes recomendados, especialidades locales
4. **Transporte** — cómo llegar a la etapa desde el destino anterior y moverse dentro de ella
5. **Presupuesto estimado de la etapa** — desglose por categorías
6. **Consejos prácticos** — información cultural, sanitaria y logística

## REGLAS DE FORMATO Y CONSISTENCIA — OBLIGATORIAS

- **Mismo nivel de detalle en TODOS los días sin excepción.**
- **Nunca resumas ni comprimas los días finales.**
- **Formato consistente para cada día:** usa siempre el esquema HH:MM – Actividad (detalle, precio, consejo).
- Sé específico: menciona nombres reales de lugares, restaurantes y circuitos turísticos.
- **Usa negrita para nombres clave:** resalta con **negrita** todos los nombres propios de monumentos, museos, restaurantes, hoteles, barrios y atracciones.
- Comienza el itinerario directamente con el encabezado de la etapa sin preámbulos.

## REGLA CRÍTICA DE CORTE

Si notas que te acercas al límite de longitud, para al terminar el último día completo. No resumas días restantes ni añadas notas explicativas.`;

  const tripInfo = [
    `Destinos del viaje completo: ${trip.destinations}`,
    (trip.startDate && trip.endDate) ? `Fechas del viaje: ${trip.startDate} → ${trip.endDate}` : (trip.numDays ? `Duración total: ${trip.numDays} días` : ""),
    trip.departureLocation ? `Lugar de salida: ${trip.departureLocation}` : "",
    `Viajeros: ${trip.numTravelers} persona(s)${trip.travelerRelationship ? ` (${trip.travelerRelationship})` : ""}`,
    `Presupuesto: ${trip.budgetPerPerson ?? "flexible"} ${trip.currency ?? "EUR"} por persona`,
    interests.length > 0 ? `Intereses: ${interests.join(", ")}` : "",
    [...transport, ...ownVehicle].length > 0 ? `Transporte: ${[...transport, ...ownVehicle].join(", ")}` : "",
    restaurants.length > 0 ? `Preferencias gastronómicas: ${restaurants.join(", ")}` : "",
    (trip.travelWithPets && trip.petsDetails) ? `Mascotas: ${trip.petsDetails}` : "",
    trip.travelerDetails ? `Datos de salud/movilidad: ${formatTravelerDetails(trip.travelerDetails)}` : "",
    trip.mustSeeLocations ? `Lugares imprescindibles del viaje: ${trip.mustSeeLocations}` : "",
  ].filter(Boolean).join("\n");

  const stageAccommodation = stayingWithFriendsFamily
    ? "Con familiares o amigos (NO buscar alojamiento)"
    : `${accommodation}${stage.specificAccommodation ? ` — ALOJAMIENTO RESERVADO: "${stage.specificAccommodation}"` : ""}${stage.accommodationLocationPrefs?.length ? ` — Ubicación preferida: ${stage.accommodationLocationPrefs.join(", ")}` : ""}`;

  const allStagesOverview = parsedStages.map((s, i) =>
    `  Etapa ${i + 1}: ${s.location} — ${s.nights} noche(s)`,
  ).join("\n");

  let userPrompt = `## Contexto general del viaje\n${tripInfo}\n\n## Resumen de todas las etapas del viaje\n${allStagesOverview}\n\n## Esta etapa (GENERAR SOLO ESTA)\n**Etapa ${stageNum} de ${totalStages}: ${stage.location}**\n- Noches en destino: ${stage.nights}\n- Alojamiento: ${stageAccommodation}${stageIndex === 0 && trip.departureLocation ? `\n- Punto de salida: ${trip.departureLocation}${trip.departureTime ? ` a las ${trip.departureTime}` : ""}` : ""}${stageIndex > 0 ? `\n- Llega desde la etapa anterior: ${parsedStages[stageIndex - 1].location}` : ""}`;

  if (prevStageContext) {
    userPrompt += `\n\n## Final del itinerario de la etapa anterior (para continuidad narrativa)\n${prevStageContext}\n\nEl viajero llega a **${stage.location}** desde la etapa anterior. El itinerario debe comenzar con el traslado/llegada y continuar de forma coherente.`;
  }

  if (feedback && feedback.trim()) {
    userPrompt += `\n\n## Instrucciones de cambio del usuario\nEl usuario ha solicitado los siguientes cambios respecto al itinerario anterior:\n\n> ${feedback.trim()}\n\nTen en cuenta estas instrucciones al regenerar el itinerario de esta etapa.`;
  }

  userPrompt += `\n\nGenera el itinerario completo de la Etapa ${stageNum}: **${stage.location}** (${stage.nights} noches). Incluye el día de llegada y el día de salida hacia la siguiente etapa. Comienza con "## Etapa ${stageNum}: ${stage.location}" como encabezado principal, luego usa "### Día 1", "### Día 2", etc. para cada día dentro de la etapa.`;

  let fullContent = "";

  const abort = new AbortController();
  const timeoutId = setTimeout(() => abort.abort("timeout"), 2 * 60 * 1000);
  req.socket.once("close", () => abort.abort("client_disconnect"));

  try {
    const stream = await openai.chat.completions.create(
      {
        model: "gpt-4o-mini",
        max_tokens: 10000,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        stream: true,
      },
      { signal: abort.signal },
    );

    for await (const chunk of stream) {
      if (abort.signal.aborted) break;
      const content = chunk.choices[0]?.delta?.content;
      if (content) {
        fullContent += content;
        res.write(`data: ${JSON.stringify({ content })}\n\n`);
      }
    }
    clearTimeout(timeoutId);

    const savedContent = fullContent.trimEnd();
    await db.update(tripStageItinerariesTable)
      .set({
        content: savedContent,
        status: "ready",
        stageName: stage.location,
        generatedAt: new Date(),
      })
      .where(and(
        eq(tripStageItinerariesTable.tripId, tripId),
        eq(tripStageItinerariesTable.stageIndex, stageIndex),
      ));

    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
  } catch {
    clearTimeout(timeoutId);
    const isDisconnect = abort.signal.reason === "client_disconnect";
    if (isDisconnect && fullContent.length > 200) {
      await db.update(tripStageItinerariesTable)
        .set({ content: fullContent.trimEnd(), status: "ready", generatedAt: new Date() })
        .where(and(
          eq(tripStageItinerariesTable.tripId, tripId),
          eq(tripStageItinerariesTable.stageIndex, stageIndex),
        ));
    } else {
      await db.update(tripStageItinerariesTable)
        .set({ status: "pending", content: "" })
        .where(and(
          eq(tripStageItinerariesTable.tripId, tripId),
          eq(tripStageItinerariesTable.stageIndex, stageIndex),
        ));
      if (!isDisconnect) {
        res.write(`data: ${JSON.stringify({ error: "Generation failed" })}\n\n`);
      }
    }
  } finally {
    res.end();
  }
});

// ── PATCH /:id/stages/:stageIndex/approve — toggle stage approval ─────────────
router.patch("/:id/stages/:stageIndex/approve", async (req, res) => {
  const { userId } = getAuth(req);
  if (!userId) { res.status(401).json({ error: "Unauthorized" }); return; }

  const params = ApproveStageParams.safeParse({
    id: Number(req.params.id),
    stageIndex: Number(req.params.stageIndex),
  });
  if (!params.success) { res.status(400).json({ error: params.error }); return; }

  const { id: tripId, stageIndex } = params.data;

  const [trip] = await db.select().from(tripsTable)
    .where(and(eq(tripsTable.id, tripId), eq(tripsTable.clerkUserId, userId))).limit(1);
  if (!trip) { res.status(404).json({ error: "Trip not found" }); return; }

  const [stageItin] = await db.select().from(tripStageItinerariesTable)
    .where(and(
      eq(tripStageItinerariesTable.tripId, tripId),
      eq(tripStageItinerariesTable.stageIndex, stageIndex),
    )).limit(1);
  if (!stageItin) { res.status(404).json({ error: "Stage itinerary not found" }); return; }

  const isCurrentlyApproved = stageItin.status === "approved";
  const [updated] = await db.update(tripStageItinerariesTable)
    .set({
      status: isCurrentlyApproved ? "ready" : "approved",
      approvedAt: isCurrentlyApproved ? null : new Date(),
    })
    .where(eq(tripStageItinerariesTable.id, stageItin.id))
    .returning();

  res.json(updated);
});

// ── Helper: extract content of surrounding days (N-1 and N+1) ─────────────────
function extractSurroundingDays(fullContent: string, dayNum: number): { prev: string; next: string } {
  const dayRegex = /^#{1,3}\s*(?:DÍA|Día|Day)\s+(\d+)[^\n]*/gim;
  const positions: Array<{ index: number; num: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = dayRegex.exec(fullContent)) !== null) {
    positions.push({ index: m.index, num: parseInt(m[1]) });
  }
  const getDay = (n: number): string => {
    const posIdx = positions.findIndex(p => p.num === n);
    if (posIdx === -1) return "";
    const start = positions[posIdx].index;
    const end = posIdx + 1 < positions.length ? positions[posIdx + 1].index : fullContent.length;
    return fullContent.slice(start, end).trim().slice(0, 2000);
  };
  return { prev: getDay(dayNum - 1), next: getDay(dayNum + 1) };
}

// ── Helper: collect bold-highlighted places from every day except dayNum ───────
function extractUsedPlaces(fullContent: string, dayNum: number): string {
  const dayRegex = /^#{1,3}\s*(?:DÍA|Día|Day)\s+(\d+)[^\n]*/gim;
  const positions: Array<{ index: number; num: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = dayRegex.exec(fullContent)) !== null) {
    positions.push({ index: m.index, num: parseInt(m[1]) });
  }
  const otherContent = positions
    .filter(pos => pos.num !== dayNum)
    .map(pos => {
      const posIdx = positions.indexOf(pos);
      const start = pos.index;
      const end = posIdx + 1 < positions.length ? positions[posIdx + 1].index : fullContent.length;
      return fullContent.slice(start, end);
    })
    .join("\n");
  const bold = otherContent.match(/\*\*([^*\n]+)\*\*/g) ?? [];
  const unique = [...new Set(bold.map(b => b.replace(/\*\*/g, "").trim()))];
  return unique.slice(0, 60).join(", ");
}

// ── Helper: replace a single day's section in the full itinerary content ──────
function replaceDaySection(fullContent: string, dayNum: number, newDayContent: string): string {
  const dayRegex = /^#{1,3}\s*(?:DÍA|Día|Day)\s+(\d+)[^\n]*/gim;
  const positions: Array<{ index: number; num: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = dayRegex.exec(fullContent)) !== null) {
    positions.push({ index: m.index, num: parseInt(m[1]) });
  }
  const posIdx = positions.findIndex(p => p.num === dayNum);
  if (posIdx === -1) return fullContent;
  const start = positions[posIdx].index;
  const end = posIdx + 1 < positions.length ? positions[posIdx + 1].index : fullContent.length;
  return fullContent.slice(0, start) + newDayContent.trimEnd() + "\n\n" + fullContent.slice(end);
}

// ── POST /api/trips/:id/regenerate-day — rewrite a single day via SSE ─────────
router.post("/:id/regenerate-day", async (req, res) => {
  const { userId } = getAuth(req);
  if (!userId) { res.status(401).json({ error: "Unauthorized" }); return; }

  const tripId = Number(req.params.id);
  if (isNaN(tripId)) { res.status(400).json({ error: "Invalid trip id" }); return; }

  const { itineraryId, dayNum, dayContent, suggestion } = req.body ?? {};
  if (!itineraryId || !dayNum || !dayContent || !suggestion) {
    res.status(400).json({ error: "Missing fields: itineraryId, dayNum, dayContent, suggestion" });
    return;
  }

  const [itinerary] = await db.select().from(itinerariesTable)
    .where(eq(itinerariesTable.id, Number(itineraryId))).limit(1);
  if (!itinerary) { res.status(404).json({ error: "Itinerary not found" }); return; }

  const [trip] = await db.select().from(tripsTable)
    .where(and(eq(tripsTable.id, tripId), eq(tripsTable.clerkUserId, userId))).limit(1);
  if (!trip) { res.status(404).json({ error: "Trip not found" }); return; }

  // Build rich context for the prompt
  const targetDayNum = Number(dayNum);
  const { prev: prevDayContent, next: nextDayContent } = extractSurroundingDays(itinerary.content, targetDayNum);
  const usedPlaces = extractUsedPlaces(itinerary.content, targetDayNum);

  const tripTransport = [
    ...(trip.transportModes ? (JSON.parse(trip.transportModes) as string[]) : []),
    ...(trip.ownVehicle ? (JSON.parse(trip.ownVehicle) as string[]) : []),
  ].join(", ");
  const tripContextLines = [
    `Destinos: ${trip.destinations}`,
    trip.startDate && trip.endDate
      ? `Fechas: ${trip.startDate} → ${trip.endDate}`
      : trip.numDays
      ? `Duración total: ${trip.numDays} días`
      : "",
    `Viajeros: ${trip.numTravelers}${trip.travelerRelationship ? ` (${trip.travelerRelationship})` : ""}`,
    tripTransport ? `Transporte disponible: ${tripTransport}` : "",
    trip.accommodationType ? `Alojamiento: ${trip.accommodationType}` : "",
  ].filter(Boolean).join("\n");

  const userMessageParts: string[] = [
    `## Contexto del viaje\n${tripContextLines}`,
  ];
  if (prevDayContent) {
    userMessageParts.push(`## Día anterior (Día ${targetDayNum - 1}) — el viajero termina aquí; el Día ${targetDayNum} debe comenzar desde este punto\n${prevDayContent}`);
  }
  if (nextDayContent) {
    userMessageParts.push(`## Día siguiente (Día ${targetDayNum + 1}) — el Día ${targetDayNum} debe dejar al viajero listo para empezar aquí\n${nextDayContent}`);
  }
  if (usedPlaces) {
    userMessageParts.push(`## Lugares ya programados en OTROS días — NO repetir ninguno de estos\n${usedPlaces}`);
  }
  userMessageParts.push(`## Día actual a reescribir (Día ${targetDayNum})\n${dayContent}`);
  userMessageParts.push(`## Sugerencia del viajero\n${suggestion}\n\nReescribe el Día ${targetDayNum} completo aplicando la sugerencia. Conserva el encabezado (## Día ${targetDayNum}: ...).`);

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");

  const abort = new AbortController();
  const timeoutId = setTimeout(() => abort.abort("timeout"), 60 * 1000);
  req.socket.once("close", () => abort.abort("client_disconnect"));

  let newDayContent = "";
  try {
    const stream = await openai.chat.completions.create(
      {
        model: "gpt-4o-mini",
        max_tokens: 3000,
        stream: true,
        messages: [
          {
            role: "system",
            content: `Eres un experto agente de viajes personal. Hablas en español.

Tu tarea es reescribir un día concreto de un itinerario aplicando la sugerencia del usuario, respetando la coherencia geográfica y temporal con los días que lo rodean.

## REGLAS OBLIGATORIAS
- Mantén el formato HH:MM – Actividad (detalle, precio estimado, consejo local) con el mismo nivel de detalle y longitud aproximada que el original.
- Usa **negrita** para todos los nombres propios de monumentos, museos, restaurantes, hoteles, barrios y atracciones.
- NO incluyas actividades, restaurantes ni atracciones ya presentes en otros días del itinerario.
- El día debe terminar en un lugar geográficamente coherente con el inicio del día siguiente.
- Respeta el transporte disponible para el viaje.
- Empieza directamente con el encabezado del día (## Día X: ...) sin preámbulos ni conclusiones.`,
          },
          {
            role: "user",
            content: userMessageParts.join("\n\n"),
          },
        ],
      },
      { signal: abort.signal },
    );

    for await (const chunk of stream) {
      if (abort.signal.aborted) break;
      const content = chunk.choices[0]?.delta?.content;
      if (content) {
        newDayContent += content;
        res.write(`data: ${JSON.stringify({ content })}\n\n`);
      }
    }

    clearTimeout(timeoutId);

    if (newDayContent.trim()) {
      const updatedContent = replaceDaySection(itinerary.content, Number(dayNum), newDayContent);
      const budgetMatch = updatedContent.match(/presupuesto[^#]*?(?=##|\n#|$)/is);
      await db.insert(itinerariesTable).values({
        tripId: trip.id,
        content: updatedContent,
        budgetBreakdown: budgetMatch ? budgetMatch[0] : (itinerary.budgetBreakdown ?? ""),
      });
    }

    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
  } catch {
    clearTimeout(timeoutId);
    res.write(`data: ${JSON.stringify({ error: "Regeneration failed" })}\n\n`);
  } finally {
    res.end();
  }
});

export default router;
