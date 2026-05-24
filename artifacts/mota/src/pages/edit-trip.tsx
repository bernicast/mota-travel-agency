import { useState, useEffect, useMemo } from "react";
import { useLocation, useParams } from "wouter";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  useUpdateTrip,
  useGetTrip,
  getGetTripQueryKey,
  getListTripsQueryKey,
  getGetTripsSummaryQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  MapPin,
  Users,
  Wallet,
  Heart,
  Train,
  Hotel,
  Utensils,
  AlertCircle,
  PawPrint,
  Plus,
  Route,
  X,
  Pencil,
} from "lucide-react";

interface Stage {
  id: string;
  location: string;
  nights: number;
  specificAccommodation: string;
  accommodationLocationPrefs: string[];
  accommodationNeighborhood: string;
}

const STEPS = [
  { title: "Destinos y fechas", icon: MapPin },
  { title: "Viajeros y presupuesto", icon: Users },
  { title: "Mascotas", icon: PawPrint },
  { title: "Intereses y transporte", icon: Heart },
  { title: "Alojamiento y restaurantes", icon: Hotel },
  { title: "Datos de salud", icon: AlertCircle },
];

const INTERESTS = ["Museos", "Arte", "Naturaleza", "Senderismo", "Playa", "Gastronomía", "Fotografía", "Historia", "Arquitectura", "Vida nocturna", "Compras", "Deportes", "Música", "Religión", "Ciencia"];
const TRANSPORTS = ["Avión", "Tren", "Autobús", "Metro", "Bicicleta", "A pie", "Ferry", "Taxi / Uber"];
const OWN_VEHICLES = ["Coche propio", "Moto propia", "Autocaravana", "Caravana / Remolque"];
const ACCOMMODATIONS = ["Hotel", "Pensión", "Albergue (hostel)", "Apartamento", "Casa rural", "Camping", "Boutique hotel", "Con familiares o amigos"];
const ACC_REQUIREMENTS = ["Wifi incluido", "Desayuno incluido", "Cena incluida", "Baño privado", "Accesible (movilidad reducida)", "Cerca de hospital", "Parking", "Admite mascotas"];
const ACC_LOCATION_PREFS = ["Centro ciudad", "Cerca de estación de tren", "Cerca del aeropuerto", "Cerca del puerto", "Barrio específico"];
const RESTAURANT_TYPES = ["Típico del lugar", "Menú del día", "Vegetariano / Vegano", "Asiático", "Italiano", "Comida rápida", "Mercado local", "Alta cocina", "Sin gluten", "Halal / Kosher"];
const TRAVELER_RELATIONSHIPS = ["Solo", "Pareja", "Familia con niños", "Familia adultos", "Amigos", "Grupo grande", "Viaje de empresa"];
const PET_SPECIES = ["Perro", "Gato", "Otro"];

function ToggleChip({ label, selected, onToggle, testId }: { label: string; selected: boolean; onToggle: () => void; testId: string }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      data-testid={testId}
      className={`px-3 py-1.5 rounded-full text-sm font-medium border transition-colors ${
        selected
          ? "bg-primary text-primary-foreground border-primary"
          : "bg-background text-muted-foreground border-border hover:border-primary/50 hover:text-foreground"
      }`}
    >
      {label}
    </button>
  );
}

const RELATIONSHIP_TRAVELER_COUNT: Record<string, number> = {
  Solo: 1,
  Pareja: 2,
};

const step1Schema = z.object({
  title: z.string().min(2, "El título es obligatorio"),
  destinations: z.string().min(2, "Indica al menos un destino"),
  departureLocation: z.string().optional(),
  departureTime: z.string().optional(),
  returnTime: z.string().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
});

const step2Schema = z.object({
  numTravelers: z.coerce.number().min(1, "Al menos 1 viajero"),
  budgetPerPerson: z.coerce.number().min(0).optional().or(z.literal("")),
  currency: z.string().optional(),
});

type Step1 = z.infer<typeof step1Schema>;
type Step2 = z.infer<typeof step2Schema>;

function safeArr(s: string | null | undefined): string[] {
  try { return s ? JSON.parse(s) : []; } catch { return []; }
}

export default function EditTripPage() {
  const { id } = useParams<{ id: string }>();
  const tripId = Number(id);
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const updateTrip = useUpdateTrip();

  const { data: trip, isLoading } = useGetTrip(tripId, {
    query: { enabled: !!tripId, queryKey: getGetTripQueryKey(tripId) },
  });

  const [prefilled, setPrefilled] = useState(false);
  const [step, setStep] = useState(0);
  const [interests, setInterests] = useState<string[]>([]);
  const [transports, setTransports] = useState<string[]>([]);
  const [ownVehicle, setOwnVehicle] = useState<string[]>([]);
  const [accommodation, setAccommodation] = useState("");
  const [specificAccommodation, setSpecificAccommodation] = useState("");
  const [accommodationLocationPrefs, setAccommodationLocationPrefs] = useState<string[]>([]);
  const [accommodationNeighborhood, setAccommodationNeighborhood] = useState("");
  const [accReqs, setAccReqs] = useState<string[]>([]);
  const [restaurantPrefs, setRestaurantPrefs] = useState<string[]>([]);
  const [relationship, setRelationship] = useState("");
  const [travelerDetails, setTravelerDetails] = useState("");
  const [mustSeeLocations, setMustSeeLocations] = useState("");
  const [tripMode, setTripMode] = useState<"single" | "stages">("single");
  const [stages, setStages] = useState<Stage[]>([]);
  const [stagesError, setStagesError] = useState("");

  const [travelWithPets, setTravelWithPets] = useState(false);
  const [petSpecies, setPetSpecies] = useState("");
  const [petCount, setPetCount] = useState(1);
  const [petWeight, setPetWeight] = useState("");
  const [petOtherDetails, setPetOtherDetails] = useState("");

  const form1 = useForm<Step1>({
    resolver: zodResolver(step1Schema),
    defaultValues: { title: "", destinations: "", departureLocation: "", departureTime: "", returnTime: "", startDate: "", endDate: "" },
  });

  const watchedStartDate = form1.watch("startDate");
  const watchedEndDate = form1.watch("endDate");
  const calculatedNights = useMemo(() => {
    if (!watchedStartDate || !watchedEndDate) return null;
    const start = new Date(watchedStartDate);
    const end = new Date(watchedEndDate);
    const diff = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
    return diff > 0 ? diff : null;
  }, [watchedStartDate, watchedEndDate]);
  const form2 = useForm<Step2>({
    resolver: zodResolver(step2Schema),
    defaultValues: { numTravelers: 1, budgetPerPerson: "", currency: "EUR" },
  });

  useEffect(() => {
    if (!trip || prefilled) return;
    form1.reset({
      title: trip.title,
      destinations: trip.destinations,
      departureLocation: trip.departureLocation ?? "",
      departureTime: (() => {
        const dt = trip.departureTime ?? "";
        const m = dt.match(/Salida:\s*(\d{1,2}:\d{2})/);
        return m ? m[1] : dt;
      })(),
      returnTime: (() => {
        const dt = trip.departureTime ?? "";
        const m = dt.match(/Llegada de vuelta:\s*(\d{1,2}:\d{2})/);
        return m ? m[1] : "";
      })(),
      startDate: trip.startDate ?? "",
      endDate: trip.endDate ?? "",
    });
    form2.reset({
      numTravelers: trip.numTravelers,
      budgetPerPerson: trip.budgetPerPerson ?? ("" as const),
      currency: trip.currency ?? "EUR",
    });
    const parsedStages: Array<{ location?: string; nights?: number; specificAccommodation?: string; accommodationLocationPrefs?: string[] }> = trip.stages
      ? (() => { try { return JSON.parse(trip.stages!); } catch { return []; } })()
      : [];
    if (parsedStages.length > 0) {
      setTripMode("stages");
      setStages(parsedStages.map((s) => {
        const rawPrefs: string[] = s.accommodationLocationPrefs ?? [];
        const neighborhood = rawPrefs.find((p) => p.startsWith("Barrio específico:"))?.replace("Barrio específico:", "").trim() ?? "";
        const prefs = rawPrefs.map((p) => p.startsWith("Barrio específico:") ? "Barrio específico" : p);
        return {
          id: crypto.randomUUID(),
          location: s.location ?? "",
          nights: s.nights ?? 1,
          specificAccommodation: s.specificAccommodation ?? "",
          accommodationLocationPrefs: prefs,
          accommodationNeighborhood: neighborhood,
        };
      }));
    }
    setInterests(safeArr(trip.interests));
    setTransports(safeArr(trip.transportModes));
    setOwnVehicle(safeArr(trip.ownVehicle));
    setAccReqs(safeArr(trip.accommodationRequirements));
    setRestaurantPrefs(safeArr(trip.restaurantPreferences));
    setAccommodation(trip.accommodationType ?? "");
    setSpecificAccommodation(trip.specificAccommodation ?? "");
    const locPrefs = safeArr(trip.accommodationLocationPrefs);
    const neighborhood = locPrefs.find((p: string) => p.startsWith("Barrio específico:"))?.replace("Barrio específico:", "").trim() ?? "";
    const cleanedLocPrefs = locPrefs.map((p: string) => p.startsWith("Barrio específico:") ? "Barrio específico" : p);
    setAccommodationLocationPrefs(cleanedLocPrefs);
    setAccommodationNeighborhood(neighborhood);
    setRelationship(trip.travelerRelationship ?? "");
    setTravelerDetails(trip.travelerDetails ?? "");
    setMustSeeLocations(trip.mustSeeLocations ?? "");
    setTravelWithPets(trip.travelWithPets);
    if (trip.travelWithPets && trip.petsDetails) {
      setPetOtherDetails(trip.petsDetails);
    }
    setPrefilled(true);
  }, [trip, prefilled, form1, form2]);

  const toggle = (arr: string[], val: string, setter: (v: string[]) => void) => {
    setter(arr.includes(val) ? arr.filter((x) => x !== val) : [...arr, val]);
  };

  const addStage = () => setStages(prev => [...prev, { id: crypto.randomUUID(), location: "", nights: 2, specificAccommodation: "", accommodationLocationPrefs: [], accommodationNeighborhood: "" }]);
  const removeStage = (id: string) => setStages(prev => prev.filter(s => s.id !== id));
  const updateStage = (id: string, updates: Partial<Omit<Stage, "id">>) => setStages(prev => prev.map(s => s.id === id ? { ...s, ...updates } : s));
  const toggleStageLocPref = (stageId: string, pref: string) => setStages(prev => prev.map(s => {
    if (s.id !== stageId) return s;
    const prefs = s.accommodationLocationPrefs.includes(pref)
      ? s.accommodationLocationPrefs.filter(p => p !== pref)
      : [...s.accommodationLocationPrefs, pref];
    return { ...s, accommodationLocationPrefs: prefs };
  }));

  const handleRelationshipSelect = (r: string) => {
    const newRel = relationship === r ? "" : r;
    setRelationship(newRel);
    if (newRel && RELATIONSHIP_TRAVELER_COUNT[newRel] !== undefined) {
      form2.setValue("numTravelers", RELATIONSHIP_TRAVELER_COUNT[newRel]);
    }
  };

  const handleNext = async () => {
    if (step === 0) {
      if (tripMode === "stages") {
        if (stages.length === 0) { setStagesError("Añade al menos una etapa"); return; }
        if (stages.some(s => !s.location.trim())) { setStagesError("Todas las etapas deben tener un destino"); return; }
        setStagesError("");
        form1.setValue("destinations", stages.map(s => s.location).join(", "));
      }
      const ok = await form1.trigger();
      if (!ok) return;
    }
    if (step === 1) {
      const ok = await form2.trigger();
      if (!ok) return;
    }
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  };

  const buildStagesJson = () => {
    if (tripMode !== "stages" || stages.length === 0) return undefined;
    return JSON.stringify(stages.map(s => {
      const prefs = [...s.accommodationLocationPrefs];
      if (prefs.includes("Barrio específico") && s.accommodationNeighborhood) {
        prefs[prefs.indexOf("Barrio específico")] = `Barrio específico: ${s.accommodationNeighborhood}`;
      }
      return {
        location: s.location,
        nights: s.nights,
        ...(s.specificAccommodation ? { specificAccommodation: s.specificAccommodation } : {}),
        ...(prefs.length ? { accommodationLocationPrefs: prefs } : {}),
      };
    }));
  };

  const buildPetsDetails = () => {
    if (!travelWithPets) return undefined;
    const parts: string[] = [];
    if (petSpecies) parts.push(`Especie: ${petSpecies}`);
    parts.push(`Número: ${petCount}`);
    if (petSpecies === "Perro" && petWeight) parts.push(`Peso: ${petWeight} kg`);
    if (petOtherDetails) parts.push(petOtherDetails);
    return parts.join(". ");
  };

  const handleSubmit = async () => {
    const s1 = form1.getValues();
    const s2 = form2.getValues();
    const combinedDepartureTime = s1.departureTime && s1.returnTime
      ? `Salida: ${s1.departureTime} / Llegada de vuelta: ${s1.returnTime}`
      : s1.departureTime && !s1.returnTime
      ? s1.departureTime
      : undefined;
    updateTrip.mutate(
      {
        id: tripId,
        data: {
          title: s1.title,
          destinations: tripMode === "stages" && stages.length > 0 ? stages.map(s => s.location).join(" → ") : s1.destinations,
          stages: buildStagesJson(),
          departureLocation: s1.departureLocation || undefined,
          departureTime: combinedDepartureTime,
          startDate: s1.startDate || undefined,
          endDate: s1.endDate || undefined,
          numDays: (s1.startDate && s1.endDate) ? null : undefined,
          numTravelers: Number(s2.numTravelers),
          travelerRelationship: relationship || undefined,
          budgetPerPerson: s2.budgetPerPerson ? Number(s2.budgetPerPerson) : undefined,
          currency: s2.currency || "EUR",
          interests: interests.length ? JSON.stringify(interests) : undefined,
          transportModes: transports.length ? JSON.stringify(transports) : undefined,
          ownVehicle: ownVehicle.length ? JSON.stringify(ownVehicle) : undefined,
          accommodationType: accommodation || undefined,
          accommodationRequirements: accReqs.length ? JSON.stringify(accReqs) : undefined,
          restaurantPreferences: restaurantPrefs.length ? JSON.stringify(restaurantPrefs) : undefined,
          travelerDetails: travelerDetails || undefined,
          travelWithPets,
          petsDetails: buildPetsDetails(),
          mustSeeLocations: mustSeeLocations || undefined,
          specificAccommodation: tripMode !== "stages" ? (specificAccommodation || undefined) : undefined,
          accommodationLocationPrefs: tripMode !== "stages" ? (() => {
            const prefs = [...accommodationLocationPrefs];
            if (prefs.includes("Barrio específico") && accommodationNeighborhood) {
              const idx = prefs.indexOf("Barrio específico");
              prefs[idx] = `Barrio específico: ${accommodationNeighborhood}`;
            }
            return prefs.length ? JSON.stringify(prefs) : undefined;
          })() : undefined,
        },
      },
      {
        onSuccess: () => {
          qc.invalidateQueries({ queryKey: getGetTripQueryKey(tripId) });
          qc.invalidateQueries({ queryKey: getListTripsQueryKey() });
          qc.invalidateQueries({ queryKey: getGetTripsSummaryQueryKey() });
          toast({ title: "Viaje actualizado", description: "Los cambios se han guardado correctamente." });
          navigate(`/trips/${tripId}`);
        },
        onError: (err) => toast({
          title: "Error al guardar",
          description: err instanceof Error ? err.message : "Inténtalo de nuevo.",
          variant: "destructive",
        }),
      }
    );
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="space-y-4 w-80">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-40 rounded-xl" />
        </div>
      </div>
    );
  }

  if (!trip) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <p className="text-muted-foreground">Viaje no encontrado.</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-40 bg-background/90 backdrop-blur-sm border-b border-border">
        <div className="max-w-3xl mx-auto px-6 h-16 flex items-center gap-4">
          <button
            onClick={() => navigate(`/trips/${tripId}`)}
            className="text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2">
            <Pencil className="w-4 h-4 text-primary" />
            <span className="font-serif text-lg font-semibold text-foreground">Editar viaje</span>
          </div>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-6 py-10">
        <div className="flex items-center gap-2 mb-10 overflow-x-auto pb-2">
          {STEPS.map((s, i) => (
            <div key={s.title} className="flex items-center gap-2 flex-shrink-0">
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-semibold border-2 transition-colors ${
                  i < step
                    ? "bg-primary border-primary text-primary-foreground"
                    : i === step
                    ? "bg-background border-primary text-primary"
                    : "bg-background border-border text-muted-foreground"
                }`}
              >
                {i < step ? <Check className="w-3.5 h-3.5" /> : i + 1}
              </div>
              <span className={`text-sm hidden sm:block ${i === step ? "text-foreground font-medium" : "text-muted-foreground"}`}>
                {s.title}
              </span>
              {i < STEPS.length - 1 && <div className="w-6 h-px bg-border" />}
            </div>
          ))}
        </div>

        <div className="bg-card border border-border rounded-2xl p-8">
          <div className="flex items-center gap-3 mb-8">
            {(() => { const Icon = STEPS[step].icon; return <Icon className="w-5 h-5 text-primary" />; })()}
            <h2 className="font-serif text-xl font-semibold text-foreground">{STEPS[step].title}</h2>
          </div>

          {/* STEP 0 — Destinos y fechas */}
          {step === 0 && (
            <div className="space-y-6">

              {/* Nombre del viaje */}
              <div>
                <Label htmlFor="title" className="mb-1.5 block">Nombre del viaje *</Label>
                <Input id="title" placeholder="Ej. Verano en Portugal" {...form1.register("title")} />
                {form1.formState.errors.title && <p className="text-xs text-destructive mt-1">{form1.formState.errors.title.message}</p>}
              </div>

              {/* Indicador de modo con opción de cambiar */}
              <div className="flex items-center gap-2 text-sm">
                <span className="font-medium text-foreground">
                  {tripMode === "single"
                    ? <><MapPin className="w-4 h-4 inline mr-1 text-primary" />Destino único</>
                    : <><Route className="w-4 h-4 inline mr-1 text-primary" />Viaje en etapas</>}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setTripMode(tripMode === "single" ? "stages" : "single");
                    setStagesError("");
                    if (tripMode === "single" && stages.length === 0) addStage();
                  }}
                  className="ml-auto text-xs text-muted-foreground underline hover:text-foreground transition-colors"
                >
                  Cambiar a {tripMode === "single" ? "etapas" : "destino único"}
                </button>
              </div>

              {/* ── MODO DESTINO ÚNICO ── */}
              {tripMode === "single" && (
                <>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <Label htmlFor="startDate" className="mb-1.5 block">Fecha de salida</Label>
                      <Input id="startDate" type="date" {...form1.register("startDate")} />
                    </div>
                    <div>
                      <Label htmlFor="endDate" className="mb-1.5 block">Fecha de regreso</Label>
                      <Input id="endDate" type="date" {...form1.register("endDate")} />
                    </div>
                  </div>

                  {calculatedNights !== null && (
                    <div className="flex items-center gap-2 rounded-lg bg-primary/5 border border-primary/20 px-4 py-2.5">
                      <span className="text-sm text-muted-foreground">Número de noches:</span>
                      <span className="text-sm font-semibold text-primary">{calculatedNights} noches</span>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <Label htmlFor="departureTime" className="mb-1.5 block">Hora de salida</Label>
                      <Input id="departureTime" type="time" {...form1.register("departureTime")} />
                    </div>
                    <div>
                      <Label htmlFor="returnTime" className="mb-1.5 block">Hora de llegada de vuelta</Label>
                      <Input id="returnTime" type="time" {...form1.register("returnTime")} />
                    </div>
                  </div>

                  <div>
                    <Label htmlFor="destinations" className="mb-1.5 block">Destino/s *</Label>
                    <Textarea
                      id="destinations"
                      rows={3}
                      placeholder="Ej. París 3 noches, Reims 2 noches, Estrasburgo 2 noches"
                      {...form1.register("destinations")}
                    />
                    <p className="text-xs text-muted-foreground mt-1">Puedes indicar una ciudad o varias con los días que quieras estar en cada una</p>
                    {form1.formState.errors.destinations && <p className="text-xs text-destructive mt-1">{form1.formState.errors.destinations.message}</p>}
                  </div>

                  <div>
                    <Label htmlFor="departureLocation" className="mb-1.5 block">Lugar de salida</Label>
                    <Input id="departureLocation" placeholder="Ej. Madrid, Barajas T4" {...form1.register("departureLocation")} />
                  </div>

                  <div>
                    <Label htmlFor="mustSeeLocations" className="mb-1.5 block">Lugares o eventos que no quieres perderte</Label>
                    <Textarea
                      id="mustSeeLocations"
                      rows={3}
                      placeholder="Ej. La Sagrada Familia, cenar en el Barrio Gótico, ver un flamenco en directo..."
                      value={mustSeeLocations}
                      onChange={(e) => setMustSeeLocations(e.target.value)}
                    />
                    <p className="text-xs text-muted-foreground mt-1">La IA los incluirá en el itinerario con visita planificada</p>
                  </div>
                </>
              )}

              {/* ── MODO ETAPAS ── */}
              {tripMode === "stages" && (
                <>
                  <input type="hidden" {...form1.register("destinations")} />
                  <div className="space-y-3">
                    {stages.map((stage, idx) => (
                      <div key={stage.id} className="border border-border rounded-xl p-4 space-y-4 bg-muted/20">
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-semibold text-foreground">Etapa {idx + 1}</span>
                          {stages.length > 1 && (
                            <button type="button" onClick={() => removeStage(stage.id)} className="text-muted-foreground hover:text-destructive transition-colors">
                              <X className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-3 gap-3">
                          <div className="col-span-2">
                            <Label className="mb-1 block text-xs">Destino *</Label>
                            <Input placeholder="Ej. Barcelona" value={stage.location} onChange={e => updateStage(stage.id, { location: e.target.value })} />
                          </div>
                          <div>
                            <Label className="mb-1 block text-xs">Noches</Label>
                            <Input type="number" min="1" value={stage.nights} onChange={e => updateStage(stage.id, { nights: Math.max(1, Number(e.target.value)) })} />
                          </div>
                        </div>
                        <div>
                          <Label className="mb-1 block text-xs">Alojamiento concreto (opcional)</Label>
                          <Input placeholder="Ej. Hotel Arts..." value={stage.specificAccommodation} onChange={e => updateStage(stage.id, { specificAccommodation: e.target.value })} />
                        </div>
                        <div>
                          <Label className="mb-1.5 block text-xs">Ubicación preferida del alojamiento</Label>
                          <div className="flex flex-wrap gap-1.5">
                            {ACC_LOCATION_PREFS.map(p => (
                              <ToggleChip key={p} label={p} selected={stage.accommodationLocationPrefs.includes(p)} onToggle={() => toggleStageLocPref(stage.id, p)} testId={`stage-${idx}-loc-${p}`} />
                            ))}
                          </div>
                          {stage.accommodationLocationPrefs.includes("Barrio específico") && (
                            <Input className="mt-2" placeholder="¿Qué barrio? Ej. Gràcia..." value={stage.accommodationNeighborhood} onChange={e => updateStage(stage.id, { accommodationNeighborhood: e.target.value })} />
                          )}
                        </div>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={addStage}
                      className="flex items-center gap-2 w-full rounded-xl border border-dashed border-border px-4 py-3 text-sm text-muted-foreground hover:border-primary/50 hover:text-foreground transition-colors"
                    >
                      <Plus className="w-4 h-4" />
                      Añadir etapa
                    </button>
                    {stagesError && <p className="text-xs text-destructive">{stagesError}</p>}
                  </div>

                  <div>
                    <Label htmlFor="departureLocation" className="mb-1.5 block">Lugar de salida</Label>
                    <Input id="departureLocation" placeholder="Ej. Madrid, Barajas T4" {...form1.register("departureLocation")} />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <Label htmlFor="departureTime" className="mb-1.5 block">Hora de salida</Label>
                      <Input id="departureTime" type="time" {...form1.register("departureTime")} />
                    </div>
                    <div>
                      <Label htmlFor="returnTime" className="mb-1.5 block">Hora de llegada de vuelta</Label>
                      <Input id="returnTime" type="time" {...form1.register("returnTime")} />
                    </div>
                  </div>

                  <div>
                    <Label htmlFor="mustSeeLocations" className="mb-1.5 block">Lugares o eventos que no quieres perderte</Label>
                    <Textarea
                      id="mustSeeLocations"
                      rows={3}
                      placeholder="Ej. La Sagrada Familia, cenar en el Barrio Gótico, ver un flamenco en directo..."
                      value={mustSeeLocations}
                      onChange={(e) => setMustSeeLocations(e.target.value)}
                    />
                    <p className="text-xs text-muted-foreground mt-1">La IA los incluirá en el itinerario con visita planificada</p>
                  </div>
                </>
              )}
            </div>
          )}

          {/* STEP 1 — Viajeros y presupuesto */}
          {step === 1 && (
            <div className="space-y-6">
              <div>
                <Label className="mb-2 block">Relación entre viajeros</Label>
                <div className="flex flex-wrap gap-2">
                  {TRAVELER_RELATIONSHIPS.map((r) => (
                    <ToggleChip key={r} label={r} selected={relationship === r} onToggle={() => handleRelationshipSelect(r)} testId={`rel-${r}`} />
                  ))}
                </div>
              </div>
              <div>
                <Label htmlFor="numTravelers" className="mb-1.5 block">Número de viajeros *</Label>
                <Input id="numTravelers" type="number" min="1" max="50" {...form2.register("numTravelers")} />
                {form2.formState.errors.numTravelers && <p className="text-xs text-destructive mt-1">{form2.formState.errors.numTravelers.message}</p>}
              </div>
              <div className="grid grid-cols-3 gap-4">
                <div className="col-span-2">
                  <Label htmlFor="budgetPerPerson" className="mb-1.5 block">Presupuesto por persona</Label>
                  <Input id="budgetPerPerson" type="number" min="0" placeholder="1500" {...form2.register("budgetPerPerson")} />
                </div>
                <div>
                  <Label htmlFor="currency" className="mb-1.5 block">Moneda</Label>
                  <Input id="currency" placeholder="EUR" {...form2.register("currency")} />
                </div>
              </div>
            </div>
          )}

          {/* STEP 2 — Mascotas */}
          {step === 2 && (
            <div className="space-y-6">
              <p className="text-sm text-muted-foreground">Si viajas con mascotas, podemos tener en cuenta sus necesidades.</p>
              <div>
                <Label className="mb-3 block">¿Viajas con mascotas?</Label>
                <div className="flex gap-3">
                  <button type="button" onClick={() => setTravelWithPets(true)} className={`px-5 py-2.5 rounded-xl text-sm font-medium border-2 transition-colors ${travelWithPets ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:border-primary/50"}`}>
                    Sí, con mascotas
                  </button>
                  <button type="button" onClick={() => { setTravelWithPets(false); setPetSpecies(""); }} className={`px-5 py-2.5 rounded-xl text-sm font-medium border-2 transition-colors ${!travelWithPets ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:border-primary/50"}`}>
                    No, sin mascotas
                  </button>
                </div>
              </div>
              {travelWithPets && (
                <div className="space-y-5 bg-primary/5 border border-primary/20 rounded-xl p-5">
                  <div>
                    <Label className="mb-2 block">Especie</Label>
                    <div className="flex gap-2 flex-wrap">
                      {PET_SPECIES.map((s) => (
                        <ToggleChip key={s} label={s} selected={petSpecies === s} onToggle={() => setPetSpecies(petSpecies === s ? "" : s)} testId={`pet-species-${s}`} />
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <Label className="mb-1.5 block">Número de animales</Label>
                      <Input type="number" min="1" max="10" value={petCount} onChange={(e) => setPetCount(Number(e.target.value))} />
                    </div>
                    {petSpecies === "Perro" && (
                      <div>
                        <Label className="mb-1.5 block">Peso aproximado (kg)</Label>
                        <Input type="number" min="0" value={petWeight} onChange={(e) => setPetWeight(e.target.value)} />
                      </div>
                    )}
                  </div>
                  <div>
                    <Label className="mb-1.5 block">Detalles adicionales</Label>
                    <Input placeholder="Ej. Labrador castrado, muy tranquilo" value={petOtherDetails} onChange={(e) => setPetOtherDetails(e.target.value)} />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STEP 3 — Intereses y transporte */}
          {step === 3 && (
            <div className="space-y-8">
              <div>
                <Label className="mb-3 block text-base font-semibold">Intereses</Label>
                <div className="flex flex-wrap gap-2">
                  {INTERESTS.map((i) => (
                    <ToggleChip key={i} label={i} selected={interests.includes(i)} onToggle={() => toggle(interests, i, setInterests)} testId={`interest-${i}`} />
                  ))}
                </div>
              </div>
              <div>
                <Label className="mb-3 block text-base font-semibold">Medios de transporte preferidos</Label>
                <div className="flex flex-wrap gap-2">
                  {TRANSPORTS.map((t) => (
                    <ToggleChip key={t} label={t} selected={transports.includes(t)} onToggle={() => toggle(transports, t, setTransports)} testId={`transport-${t}`} />
                  ))}
                </div>
              </div>
              <div>
                <Label className="mb-3 block text-base font-semibold">Vehículo propio</Label>
                <div className="flex flex-wrap gap-2">
                  {OWN_VEHICLES.map((v) => (
                    <ToggleChip key={v} label={v} selected={ownVehicle.includes(v)} onToggle={() => toggle(ownVehicle, v, setOwnVehicle)} testId={`vehicle-${v}`} />
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* STEP 4 — Alojamiento y restaurantes */}
          {step === 4 && (
            <div className="space-y-8">
              <div>
                <Label className="mb-3 block text-base font-semibold">Tipo de alojamiento preferido</Label>
                <div className="flex flex-wrap gap-2">
                  {ACCOMMODATIONS.map((a) => (
                    <ToggleChip key={a} label={a} selected={accommodation === a} onToggle={() => setAccommodation(accommodation === a ? "" : a)} testId={`acc-${a}`} />
                  ))}
                </div>
              </div>
              {accommodation !== "Con familiares o amigos" && (
                tripMode === "stages" ? (
                  <div className="rounded-xl border border-primary/20 bg-primary/5 px-4 py-3 flex items-start gap-3">
                    <Route className="w-4 h-4 text-primary mt-0.5 flex-shrink-0" />
                    <p className="text-sm text-muted-foreground">Viaje por etapas: el alojamiento se configura por etapa en el Paso 1.</p>
                  </div>
                ) : (
                  <>
                    <div>
                      <Label htmlFor="specificAccommodation" className="mb-1.5 block text-base font-semibold">¿Ya tienes alojamiento reservado?</Label>
                      <Input id="specificAccommodation" placeholder="Ej. Hotel Arts Barcelona..." value={specificAccommodation} onChange={(e) => setSpecificAccommodation(e.target.value)} />
                    </div>
                    <div>
                      <Label className="mb-2 block text-base font-semibold">Preferencia de ubicación</Label>
                      <div className="flex flex-wrap gap-2">
                        {ACC_LOCATION_PREFS.map((p) => (
                          <ToggleChip key={p} label={p} selected={accommodationLocationPrefs.includes(p)} onToggle={() => toggle(accommodationLocationPrefs, p, setAccommodationLocationPrefs)} testId={`acc-loc-${p}`} />
                        ))}
                      </div>
                      {accommodationLocationPrefs.includes("Barrio específico") && (
                        <div className="mt-3">
                          <Input placeholder="¿Qué barrio?" value={accommodationNeighborhood} onChange={(e) => setAccommodationNeighborhood(e.target.value)} />
                        </div>
                      )}
                    </div>
                  </>
                )
              )}
              <div>
                <Label className="mb-3 block text-base font-semibold">Requisitos del alojamiento</Label>
                <div className="flex flex-wrap gap-2">
                  {ACC_REQUIREMENTS.map((r) => (
                    <ToggleChip key={r} label={r} selected={accReqs.includes(r)} onToggle={() => toggle(accReqs, r, setAccReqs)} testId={`acc-req-${r}`} />
                  ))}
                </div>
              </div>
              <div>
                <Label className="mb-3 block text-base font-semibold">Tipos de restaurantes preferidos</Label>
                <div className="flex flex-wrap gap-2">
                  {RESTAURANT_TYPES.map((r) => (
                    <ToggleChip key={r} label={r} selected={restaurantPrefs.includes(r)} onToggle={() => toggle(restaurantPrefs, r, setRestaurantPrefs)} testId={`restaurant-${r}`} />
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* STEP 5 — Datos de salud */}
          {step === 5 && (
            <div className="space-y-6">
              <p className="text-sm text-muted-foreground leading-relaxed">
                Indica edades, condiciones de movilidad, alergias u otras consideraciones relevantes para el viaje.
              </p>
              <div>
                <Label htmlFor="travelerDetails" className="mb-1.5 block">Datos de salud y movilidad</Label>
                <Textarea id="travelerDetails" rows={6} placeholder="Ej. Viajero 1 (65 años): artritis leve..." value={travelerDetails} onChange={(e) => setTravelerDetails(e.target.value)} />
              </div>
            </div>
          )}

          <div className="flex justify-between mt-10 pt-6 border-t border-border">
            <Button
              variant="outline"
              onClick={() => step === 0 ? navigate(`/trips/${tripId}`) : setStep((s) => s - 1)}
              className="gap-2"
            >
              <ArrowLeft className="w-4 h-4" />
              {step === 0 ? "Cancelar" : "Anterior"}
            </Button>
            {step < STEPS.length - 1 ? (
              <Button onClick={handleNext} className="gap-2">
                Siguiente
                <ArrowRight className="w-4 h-4" />
              </Button>
            ) : (
              <Button onClick={handleSubmit} disabled={updateTrip.isPending} className="gap-2">
                {updateTrip.isPending ? "Guardando..." : "Guardar cambios"}
                <Check className="w-4 h-4" />
              </Button>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
