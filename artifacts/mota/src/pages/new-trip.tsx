import { useState, useMemo, useEffect } from "react";
import { useLocation } from "wouter";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useCreateTrip, useGetMyProfilePreferences, getListTripsQueryKey, getGetTripsSummaryQueryKey } from "@workspace/api-client-react";
import type { Profile } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { ArrowLeft, ArrowRight, Check, MapPin, Users, Wallet, Heart, Train, Hotel, Utensils, AlertCircle, PawPrint, Plus, Route, X } from "lucide-react";

interface Stage {
  id: string;
  location: string;
  nights: number;
  startDate: string;
  origin: string;
  specificAccommodation: string;
  accommodationLocationPrefs: string[];
  accommodationNeighborhood: string;
}

interface TravelerCard {
  ageMode: "exact" | "category";
  age: string;
  ageCategory: string;
  healthNotes: string;
}

const AGE_CATEGORIES = ["Bebé (<2 años)", "Niño (2-12)", "Adolescente (13-17)", "Adulto (18-64)", "Senior (65+)"];

function getAgeCategory(age: number): string {
  if (age < 2) return "Bebé (<2 años)";
  if (age <= 12) return "Niño (2-12)";
  if (age <= 17) return "Adolescente (13-17)";
  if (age <= 64) return "Adulto (18-64)";
  return "Senior (65+)";
}

function emptyTravelerCard(): TravelerCard {
  return { ageMode: "exact", age: "", ageCategory: "", healthNotes: "" };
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

export default function NewTripPage() {
  const [, navigate] = useLocation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const createTrip = useCreateTrip();

  const [step, setStep] = useState(0);
  const [profileBannerVisible, setProfileBannerVisible] = useState(false);

  const { data: savedProfile } = useGetMyProfilePreferences();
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
  const [travelerCards, setTravelerCards] = useState<TravelerCard[]>([emptyTravelerCard()]);
  const [otherConsiderations, setOtherConsiderations] = useState("");
  const [mustSeeLocations, setMustSeeLocations] = useState("");
  const [tripMode, setTripMode] = useState<"single" | "stages" | null>(null);
  const [stages, setStages] = useState<Stage[]>([]);
  const [stagesError, setStagesError] = useState("");

  // Pets state
  const [travelWithPets, setTravelWithPets] = useState(false);
  const [petSpecies, setPetSpecies] = useState("");
  const [petCount, setPetCount] = useState(1);
  const [petWeight, setPetWeight] = useState("");
  const [petOtherDetails, setPetOtherDetails] = useState("");

  const form1 = useForm<Step1>({
    resolver: zodResolver(step1Schema),
    defaultValues: { title: "", destinations: "", departureLocation: "", departureTime: "", returnTime: "", startDate: "", endDate: "" },
  });
  const form2 = useForm<Step2>({
    resolver: zodResolver(step2Schema),
    defaultValues: { numTravelers: 1, budgetPerPerson: "", currency: "EUR" },
  });

  const watchedStartDate = form1.watch("startDate");
  const watchedEndDate = form1.watch("endDate");
  const watchedNumTravelers = form2.watch("numTravelers");

  useEffect(() => {
    const n = Math.max(1, Number(watchedNumTravelers) || 1);
    setTravelerCards(prev => {
      if (prev.length === n) return prev;
      if (prev.length < n) return [...prev, ...Array.from({ length: n - prev.length }, emptyTravelerCard)];
      return prev.slice(0, n);
    });
  }, [watchedNumTravelers]);
  const calculatedNights = useMemo(() => {
    if (!watchedStartDate || !watchedEndDate) return null;
    const start = new Date(watchedStartDate);
    const end = new Date(watchedEndDate);
    const n = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
    return n > 0 ? n : null;
  }, [watchedStartDate, watchedEndDate]);

  const stageChainedDates = useMemo(() => {
    if (stages.length === 0) return [] as string[];
    const dates: string[] = [];
    let current = stages[0].startDate;
    for (let i = 0; i < stages.length; i++) {
      dates.push(current);
      if (current) {
        const d = new Date(current);
        d.setDate(d.getDate() + stages[i].nights);
        current = d.toISOString().split("T")[0];
      } else {
        current = "";
      }
    }
    return dates;
  }, [stages]);

  const totalStageNights = useMemo(() => stages.reduce((acc, s) => acc + s.nights, 0), [stages]);

  const toggle = (arr: string[], val: string, setter: (v: string[]) => void) => {
    setter(arr.includes(val) ? arr.filter((x) => x !== val) : [...arr, val]);
  };

  const addStage = () => setStages(prev => [...prev, { id: crypto.randomUUID(), location: "", nights: 2, startDate: "", origin: "", specificAccommodation: "", accommodationLocationPrefs: [], accommodationNeighborhood: "" }]);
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

  const loadProfileIntoForm = (p: Profile) => {
    // Always set all fields from profile — null clears, non-null fills
    setRelationship(p.travelerRelationship ?? "");
    const n = p.numTravelers ?? 1;
    form2.setValue("numTravelers", n);
    if (p.travelerRelationship && RELATIONSHIP_TRAVELER_COUNT[p.travelerRelationship] !== undefined) {
      form2.setValue("numTravelers", RELATIONSHIP_TRAVELER_COUNT[p.travelerRelationship]);
    }
    try { setInterests(p.interests ? (JSON.parse(p.interests) as string[]) : []); } catch { setInterests([]); }
    try { setTransports(p.transportModes ? (JSON.parse(p.transportModes) as string[]) : []); } catch { setTransports([]); }
    try { setOwnVehicle(p.ownVehicle ? (JSON.parse(p.ownVehicle) as string[]) : []); } catch { setOwnVehicle([]); }
    setAccommodation(p.accommodationType ?? "");
    try { setAccReqs(p.accommodationRequirements ? (JSON.parse(p.accommodationRequirements) as string[]) : []); } catch { setAccReqs([]); }
    try { setRestaurantPrefs(p.restaurantPreferences ? (JSON.parse(p.restaurantPreferences) as string[]) : []); } catch { setRestaurantPrefs([]); }
    setTravelWithPets(p.travelWithPets ?? false);
    setPetSpecies(p.petSpecies ?? "");
    setPetCount(p.petCount ?? 1);
    setPetWeight(p.petWeight ?? "");
    setPetOtherDetails(p.petOtherDetails ?? "");
    if (p.travelerDetails) {
      try {
        const parsed = JSON.parse(p.travelerDetails) as { travelers?: Array<{ age?: number; ageCategory?: string; healthNotes?: string }>; otherConsiderations?: string };
        if (Array.isArray(parsed.travelers)) {
          setTravelerCards(Array.from({ length: n }, (_, i) => {
            const t = parsed.travelers![i];
            if (!t) return emptyTravelerCard();
            return { ageMode: t.age != null ? "exact" : "category", age: t.age != null ? String(t.age) : "", ageCategory: t.ageCategory ?? "", healthNotes: t.healthNotes ?? "" };
          }));
        } else {
          setTravelerCards(Array.from({ length: n }, emptyTravelerCard));
        }
        setOtherConsiderations(parsed.otherConsiderations ?? p.otherConsiderations ?? "");
      } catch {
        setTravelerCards(Array.from({ length: n }, emptyTravelerCard));
        setOtherConsiderations(p.otherConsiderations ?? "");
      }
    } else {
      setTravelerCards(Array.from({ length: n }, emptyTravelerCard));
      setOtherConsiderations(p.otherConsiderations ?? "");
    }
  };

  const profileHasData = !!savedProfile;

  const handleNext = async () => {
    if (step === 0) {
      if (!tripMode) { return; }
      if (tripMode === "stages") {
        if (stages.length === 0) { setStagesError("Añade al menos una etapa"); return; }
        if (stages.some(s => !s.location.trim())) { setStagesError("Todas las etapas deben tener un destino"); return; }
        setStagesError("");
        form1.setValue("destinations", stages.map(s => s.location).join(", "));
      }
      const ok = await form1.trigger();
      if (!ok) return;
      if (profileHasData) setProfileBannerVisible(true);
    }
    if (step === 1) {
      const ok = await form2.trigger();
      if (!ok) return;
    }
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  };

  const buildStagesJson = () => {
    if (tripMode !== "stages" || stages.length === 0) return undefined;
    return JSON.stringify(stages.map((s, i) => {
      const prefs = [...s.accommodationLocationPrefs];
      if (prefs.includes("Barrio específico") && s.accommodationNeighborhood) {
        prefs[prefs.indexOf("Barrio específico")] = `Barrio específico: ${s.accommodationNeighborhood}`;
      }
      const startDate = stageChainedDates[i] || s.startDate;
      const origin = s.origin || (i === 0 ? form1.getValues("departureLocation") : stages[i - 1].location);
      return {
        location: s.location,
        nights: s.nights,
        ...(startDate ? { startDate } : {}),
        ...(origin ? { origin } : {}),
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

    createTrip.mutate(
      {
        data: {
          title: s1.title,
          destinations: tripMode === "stages" && stages.length > 0 ? stages.map(s => s.location).join(" → ") : s1.destinations,
          stages: buildStagesJson(),
          departureLocation: s1.departureLocation || undefined,
          departureTime: s1.departureTime
            ? s1.returnTime
              ? `Salida: ${s1.departureTime} / Llegada de vuelta: ${s1.returnTime}`
              : s1.departureTime
            : undefined,
          startDate: s1.startDate || undefined,
          endDate: s1.endDate || undefined,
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
          travelerDetails: (() => {
            const hasData = travelerCards.some(c => c.age || c.ageCategory || c.healthNotes) || otherConsiderations.trim();
            if (!hasData) return undefined;
            return JSON.stringify({
              travelers: travelerCards.map((c, i) => ({
                name: `Viajero ${i + 1}`,
                ...(c.ageMode === "exact" && c.age
                  ? { age: Number(c.age), ageCategory: getAgeCategory(Number(c.age)) }
                  : {}),
                ...(c.ageMode === "category" && c.ageCategory ? { ageCategory: c.ageCategory } : {}),
                ...(c.healthNotes.trim() ? { healthNotes: c.healthNotes.trim() } : {}),
              })),
              ...(otherConsiderations.trim() ? { otherConsiderations: otherConsiderations.trim() } : {}),
            });
          })(),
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
        onSuccess: (trip) => {
          qc.invalidateQueries({ queryKey: getListTripsQueryKey() });
          qc.invalidateQueries({ queryKey: getGetTripsSummaryQueryKey() });
          navigate(`/trips/${trip.id}`);
        },
        onError: () => toast({ title: "Error al crear el viaje", variant: "destructive" }),
      }
    );
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-40 bg-background/90 backdrop-blur-sm border-b border-border">
        <div className="max-w-3xl mx-auto px-6 h-16 flex items-center gap-4">
          <button
            onClick={() => navigate("/dashboard")}
            className="text-muted-foreground hover:text-foreground transition-colors"
            data-testid="back-to-dashboard"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <span className="font-serif text-lg font-semibold text-foreground">Nuevo viaje</span>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-6 py-10">
        {/* Step indicators */}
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
                data-testid={`step-indicator-${i}`}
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
                <Input id="title" placeholder="Ej. Verano en Portugal" data-testid="input-title" {...form1.register("title")} />
                {form1.formState.errors.title && <p className="text-xs text-destructive mt-1">{form1.formState.errors.title.message}</p>}
              </div>

              {/* Selector de modo */}
              {tripMode === null ? (
                <div>
                  <p className="text-sm font-medium text-foreground mb-3">¿Cómo es tu viaje?</p>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      data-testid="btn-mode-single"
                      onClick={() => setTripMode("single")}
                      className="flex flex-col items-center gap-2 rounded-xl border-2 border-border px-4 py-5 text-sm font-medium text-muted-foreground hover:border-primary/60 hover:text-foreground transition-colors"
                    >
                      <MapPin className="w-6 h-6" />
                      <span>Destino único</span>
                      <span className="text-xs font-normal opacity-70">Un solo destino o varios sin estructura fija</span>
                      <span className="text-xs font-normal text-amber-600 dark:text-amber-400 opacity-90">Recomendado hasta 15 días</span>
                    </button>
                    <button
                      type="button"
                      data-testid="btn-mode-stages"
                      onClick={() => { setTripMode("stages"); if (stages.length === 0) addStage(); }}
                      className="flex flex-col items-center gap-2 rounded-xl border-2 border-border px-4 py-5 text-sm font-medium text-muted-foreground hover:border-primary/60 hover:text-foreground transition-colors"
                    >
                      <Route className="w-6 h-6" />
                      <span>Viaje en etapas</span>
                      <span className="text-xs font-normal opacity-70">Varias ciudades con noches definidas en cada una</span>
                      <span className="text-xs font-normal text-emerald-600 dark:text-emerald-400 opacity-90">Ideal para viajes largos</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-sm">
                  <span className="font-medium text-foreground">
                    {tripMode === "single" ? <><MapPin className="w-4 h-4 inline mr-1 text-primary" />Destino único</> : <><Route className="w-4 h-4 inline mr-1 text-primary" />Viaje en etapas</>}
                  </span>
                  <button
                    type="button"
                    onClick={() => { setTripMode(null); setStagesError(""); }}
                    className="ml-auto text-xs text-muted-foreground underline hover:text-foreground transition-colors"
                  >
                    Cambiar
                  </button>
                </div>
              )}

              {/* ── MODO DESTINO ÚNICO ── */}
              {tripMode === "single" && (
                <>
                  {/* Fechas */}
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <Label htmlFor="startDate" className="mb-1.5 block">Fecha de salida</Label>
                      <Input id="startDate" type="date" data-testid="input-start-date" {...form1.register("startDate")} />
                    </div>
                    <div>
                      <Label htmlFor="endDate" className="mb-1.5 block">Fecha de regreso</Label>
                      <Input id="endDate" type="date" data-testid="input-end-date" {...form1.register("endDate")} />
                    </div>
                  </div>

                  {/* Noches calculadas (solo lectura) */}
                  {calculatedNights !== null && (
                    <div className="flex items-center gap-2 rounded-lg bg-primary/5 border border-primary/20 px-4 py-2.5">
                      <span className="text-sm text-muted-foreground">Número de noches:</span>
                      <span className="text-sm font-semibold text-primary">{calculatedNights} noches</span>
                    </div>
                  )}

                  {/* Horas */}
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <Label htmlFor="departureTime" className="mb-1.5 block">Hora de salida</Label>
                      <Input id="departureTime" type="time" data-testid="input-departure-time" {...form1.register("departureTime")} />
                    </div>
                    <div>
                      <Label htmlFor="returnTime" className="mb-1.5 block">Hora de llegada de vuelta</Label>
                      <Input id="returnTime" type="time" data-testid="input-return-time" {...form1.register("returnTime")} />
                    </div>
                  </div>

                  {/* Destino/s */}
                  <div>
                    <Label htmlFor="destinations" className="mb-1.5 block">Destino/s *</Label>
                    <Textarea
                      id="destinations"
                      rows={3}
                      placeholder="Ej. París 3 noches, Reims 2 noches, Estrasburgo 2 noches"
                      data-testid="input-destinations"
                      {...form1.register("destinations")}
                    />
                    <p className="text-xs text-muted-foreground mt-1">Puedes indicar una ciudad o varias con los días que quieras estar en cada una</p>
                    {form1.formState.errors.destinations && <p className="text-xs text-destructive mt-1">{form1.formState.errors.destinations.message}</p>}
                  </div>

                  {/* Lugar de salida */}
                  <div>
                    <Label htmlFor="departureLocation" className="mb-1.5 block">Lugar de salida</Label>
                    <Input id="departureLocation" placeholder="Ej. Madrid, Barajas T4" data-testid="input-departure-location" {...form1.register("departureLocation")} />
                  </div>

                  {/* Lugares imprescindibles */}
                  <div>
                    <Label htmlFor="mustSeeLocations" className="mb-1.5 block">Lugares o eventos que no quieres perderte</Label>
                    <Textarea
                      id="mustSeeLocations"
                      rows={3}
                      placeholder="Ej. La Sagrada Familia, cenar en el Barrio Gótico, ver un flamenco en directo..."
                      data-testid="input-must-see"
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
                    {/* Total nights indicator */}
                    {stages.length > 0 && (
                      <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-primary/5 border border-primary/20 text-xs text-foreground">
                        <Route className="w-3.5 h-3.5 text-primary flex-shrink-0" />
                        <span>
                          <span className="font-semibold">{stages.length} etapa{stages.length !== 1 ? "s" : ""}</span>
                          {" · "}
                          <span className="font-semibold">{totalStageNights} noche{totalStageNights !== 1 ? "s" : ""} en total</span>
                          {stageChainedDates[0] && stageChainedDates[stages.length - 1] && (() => {
                            const endDate = new Date(stageChainedDates[stages.length - 1]);
                            endDate.setDate(endDate.getDate() + stages[stages.length - 1].nights);
                            return <span className="text-muted-foreground"> · {stageChainedDates[0]} → {endDate.toISOString().split("T")[0]}</span>;
                          })()}
                        </span>
                      </div>
                    )}

                    {stages.map((stage, idx) => (
                      <div key={stage.id} className="border border-border rounded-xl p-4 space-y-3 bg-muted/20">
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-semibold text-foreground">Etapa {idx + 1}</span>
                          {stages.length > 1 && (
                            <button type="button" onClick={() => removeStage(stage.id)} className="text-muted-foreground hover:text-destructive transition-colors" data-testid={`btn-remove-stage-${idx}`}>
                              <X className="w-4 h-4" />
                            </button>
                          )}
                        </div>

                        {/* Location + nights */}
                        <div className="grid grid-cols-3 gap-3">
                          <div className="col-span-2">
                            <Label className="mb-1 block text-xs">Destino *</Label>
                            <Input
                              placeholder="Ej. Barcelona"
                              value={stage.location}
                              onChange={e => updateStage(stage.id, { location: e.target.value })}
                              data-testid={`stage-location-${idx}`}
                            />
                          </div>
                          <div>
                            <Label className="mb-1 block text-xs">Noches</Label>
                            <Input
                              type="number"
                              min="1"
                              value={stage.nights}
                              onChange={e => updateStage(stage.id, { nights: Math.max(1, Number(e.target.value)) })}
                              data-testid={`stage-nights-${idx}`}
                            />
                          </div>
                        </div>

                        {/* Date + origin */}
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <Label className="mb-1 block text-xs">
                              {idx === 0 ? "Fecha de salida" : "Fecha de llegada"}
                              {idx > 0 && stageChainedDates[idx] && (
                                <span className="text-muted-foreground ml-1">(calculada: {stageChainedDates[idx]})</span>
                              )}
                            </Label>
                            <Input
                              type="date"
                              value={idx === 0 ? stage.startDate : (stage.startDate || stageChainedDates[idx] || "")}
                              onChange={e => updateStage(stage.id, { startDate: e.target.value })}
                              data-testid={`stage-start-date-${idx}`}
                            />
                          </div>
                          <div>
                            <Label className="mb-1 block text-xs">
                              {idx === 0 ? "Ciudad de origen" : "¿Desde dónde llegas?"}
                            </Label>
                            <Input
                              placeholder={idx === 0 ? "Ej. Madrid" : `Ej. ${stages[idx - 1]?.location || "etapa anterior"}`}
                              value={stage.origin}
                              onChange={e => updateStage(stage.id, { origin: e.target.value })}
                              data-testid={`stage-origin-${idx}`}
                            />
                          </div>
                        </div>

                        <div>
                          <Label className="mb-1 block text-xs">Alojamiento concreto (opcional)</Label>
                          <Input
                            placeholder="Ej. Hotel Arts, Airbnb Gótico..."
                            value={stage.specificAccommodation}
                            onChange={e => updateStage(stage.id, { specificAccommodation: e.target.value })}
                            data-testid={`stage-accommodation-${idx}`}
                          />
                        </div>
                        <div>
                          <Label className="mb-1.5 block text-xs">Ubicación preferida del alojamiento</Label>
                          <div className="flex flex-wrap gap-1.5">
                            {ACC_LOCATION_PREFS.map(p => (
                              <ToggleChip
                                key={p}
                                label={p}
                                selected={stage.accommodationLocationPrefs.includes(p)}
                                onToggle={() => toggleStageLocPref(stage.id, p)}
                                testId={`stage-${idx}-loc-${p}`}
                              />
                            ))}
                          </div>
                          {stage.accommodationLocationPrefs.includes("Barrio específico") && (
                            <Input
                              className="mt-2"
                              placeholder="¿Qué barrio? Ej. Gràcia, El Born..."
                              value={stage.accommodationNeighborhood}
                              onChange={e => updateStage(stage.id, { accommodationNeighborhood: e.target.value })}
                            />
                          )}
                        </div>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={addStage}
                      data-testid="btn-add-stage"
                      className="flex items-center gap-2 w-full rounded-xl border border-dashed border-border px-4 py-3 text-sm text-muted-foreground hover:border-primary/50 hover:text-foreground transition-colors"
                    >
                      <Plus className="w-4 h-4" />
                      Añadir etapa {stages.length + 1}
                    </button>
                    {stagesError && <p className="text-xs text-destructive">{stagesError}</p>}
                  </div>

                  {/* Lugar de salida */}
                  <div>
                    <Label htmlFor="departureLocation" className="mb-1.5 block">Lugar de salida</Label>
                    <Input id="departureLocation" placeholder="Ej. Madrid, Barajas T4" data-testid="input-departure-location" {...form1.register("departureLocation")} />
                  </div>

                  {/* Lugares imprescindibles */}
                  <div>
                    <Label htmlFor="mustSeeLocations" className="mb-1.5 block">Lugares o eventos que no quieres perderte</Label>
                    <Textarea
                      id="mustSeeLocations"
                      rows={3}
                      placeholder="Ej. La Sagrada Familia, cenar en el Barrio Gótico, ver un flamenco en directo..."
                      data-testid="input-must-see"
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

              {/* Profile banner */}
              {profileBannerVisible && savedProfile && (
                <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-foreground">¿Usar tu perfil guardado?</p>
                    <p className="text-xs text-muted-foreground mt-0.5">Tus preferencias habituales se cargarán en el formulario</p>
                  </div>
                  <div className="flex gap-2 flex-shrink-0">
                    <button
                      type="button"
                      data-testid="banner-load-profile"
                      onClick={() => { loadProfileIntoForm(savedProfile); setProfileBannerVisible(false); }}
                      className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-medium hover:bg-primary/90 transition-colors"
                    >
                      Sí, cargar
                    </button>
                    <button
                      type="button"
                      data-testid="banner-dismiss-profile"
                      onClick={() => setProfileBannerVisible(false)}
                      className="px-3 py-1.5 rounded-lg border border-border text-xs font-medium text-muted-foreground hover:text-foreground hover:border-foreground/30 transition-colors"
                    >
                      Continuar sin cargar
                    </button>
                  </div>
                </div>
              )}

              <div>
                <Label className="mb-2 block">Relación entre viajeros</Label>
                <div className="flex flex-wrap gap-2">
                  {TRAVELER_RELATIONSHIPS.map((r) => (
                    <ToggleChip key={r} label={r} selected={relationship === r} onToggle={() => handleRelationshipSelect(r)} testId={`rel-${r}`} />
                  ))}
                </div>
                <p className="text-xs text-muted-foreground mt-2">Al elegir "Solo" o "Pareja" el número de viajeros se ajusta automáticamente</p>
              </div>
              <div>
                <Label htmlFor="numTravelers" className="mb-1.5 block">Número de viajeros *</Label>
                <Input id="numTravelers" type="number" min="1" max="50" data-testid="input-num-travelers" {...form2.register("numTravelers")} />
                {form2.formState.errors.numTravelers && <p className="text-xs text-destructive mt-1">{form2.formState.errors.numTravelers.message}</p>}
              </div>
              <div className="grid grid-cols-3 gap-4">
                <div className="col-span-2">
                  <Label htmlFor="budgetPerPerson" className="mb-1.5 block">Presupuesto aprox. por persona</Label>
                  <Input id="budgetPerPerson" type="number" min="0" placeholder="1500" data-testid="input-budget" {...form2.register("budgetPerPerson")} />
                </div>
                <div>
                  <Label htmlFor="currency" className="mb-1.5 block">Moneda</Label>
                  <Input id="currency" placeholder="EUR" data-testid="input-currency" {...form2.register("currency")} />
                </div>
              </div>
            </div>
          )}

          {/* STEP 2 — Mascotas */}
          {step === 2 && (
            <div className="space-y-6">
              <p className="text-sm text-muted-foreground">
                Si viajas con mascotas, podemos tener en cuenta sus necesidades al elegir alojamiento, transporte y actividades.
              </p>
              <div>
                <Label className="mb-3 block">¿Viajas con mascotas?</Label>
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => setTravelWithPets(true)}
                    className={`px-5 py-2.5 rounded-xl text-sm font-medium border-2 transition-colors ${travelWithPets ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:border-primary/50"}`}
                    data-testid="pets-yes"
                  >
                    Sí, con mascotas
                  </button>
                  <button
                    type="button"
                    onClick={() => { setTravelWithPets(false); setPetSpecies(""); }}
                    className={`px-5 py-2.5 rounded-xl text-sm font-medium border-2 transition-colors ${!travelWithPets ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground hover:border-primary/50"}`}
                    data-testid="pets-no"
                  >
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
                      <Input
                        type="number"
                        min="1"
                        max="10"
                        value={petCount}
                        onChange={(e) => setPetCount(Number(e.target.value))}
                        data-testid="input-pet-count"
                      />
                    </div>
                    {petSpecies === "Perro" && (
                      <div>
                        <Label className="mb-1.5 block">Peso aproximado (kg)</Label>
                        <Input
                          type="number"
                          min="0"
                          placeholder="Ej. 12"
                          value={petWeight}
                          onChange={(e) => setPetWeight(e.target.value)}
                          data-testid="input-pet-weight"
                        />
                        <p className="text-xs text-muted-foreground mt-1">Importante para alojamientos con límite de peso</p>
                      </div>
                    )}
                  </div>
                  <div>
                    <Label className="mb-1.5 block">Detalles adicionales (opcional)</Label>
                    <Input
                      placeholder="Ej. Labrador castrado, muy tranquilo"
                      value={petOtherDetails}
                      onChange={(e) => setPetOtherDetails(e.target.value)}
                      data-testid="input-pet-other"
                    />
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
                <Label className="mb-2 block text-base font-semibold">Vehículo propio</Label>
                <p className="text-xs text-muted-foreground mb-3">Si viajas con tu propio vehículo, lo tendremos en cuenta para alojamiento y rutas</p>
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
                {accommodation === "Con familiares o amigos" && (
                  <p className="text-xs text-muted-foreground mt-3 bg-primary/5 border border-primary/20 rounded-lg px-3 py-2">
                    Al seleccionar esta opción, no incluiremos búsqueda de alojamiento en el itinerario.
                  </p>
                )}
              </div>

              {accommodation !== "Con familiares o amigos" && (
                tripMode === "stages" ? (
                  <div className="rounded-xl border border-primary/20 bg-primary/5 px-4 py-3 flex items-start gap-3">
                    <Route className="w-4 h-4 text-primary mt-0.5 flex-shrink-0" />
                    <p className="text-sm text-muted-foreground">
                      Has configurado un viaje por etapas. El alojamiento concreto y la ubicación preferida se definen <span className="font-medium text-foreground">por etapa en el Paso 1</span>.
                    </p>
                  </div>
                ) : (
                <>
                  <div>
                    <Label htmlFor="specificAccommodation" className="mb-1.5 block text-base font-semibold">
                      ¿Ya tienes alojamiento concreto reservado?
                    </Label>
                    <p className="text-xs text-muted-foreground mb-2">Si ya sabes dónde te alojas, escríbelo y la IA lo tendrá en cuenta para planificar el itinerario a su alrededor</p>
                    <Input
                      id="specificAccommodation"
                      placeholder="Ej. Hotel Arts Barcelona, Airbnb Calle Mayor 12, Hostel Centro..."
                      data-testid="input-specific-accommodation"
                      value={specificAccommodation}
                      onChange={(e) => setSpecificAccommodation(e.target.value)}
                    />
                  </div>

                  <div>
                    <Label className="mb-2 block text-base font-semibold">Preferencia de ubicación del alojamiento</Label>
                    <p className="text-xs text-muted-foreground mb-3">¿Qué zona prefieres para alojarte?</p>
                    <div className="flex flex-wrap gap-2">
                      {ACC_LOCATION_PREFS.map((p) => (
                        <ToggleChip
                          key={p}
                          label={p}
                          selected={accommodationLocationPrefs.includes(p)}
                          onToggle={() => toggle(accommodationLocationPrefs, p, setAccommodationLocationPrefs)}
                          testId={`acc-loc-${p}`}
                        />
                      ))}
                    </div>
                    {accommodationLocationPrefs.includes("Barrio específico") && (
                      <div className="mt-3">
                        <Input
                          placeholder="¿Qué barrio? Ej. Gràcia, El Born, Lavapiés..."
                          data-testid="input-accommodation-neighborhood"
                          value={accommodationNeighborhood}
                          onChange={(e) => setAccommodationNeighborhood(e.target.value)}
                        />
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
                Información opcional que nos ayuda a personalizar el ritmo del viaje, la accesibilidad y los horarios.
              </p>

              {travelerCards.map((card, idx) => (
                <div key={idx} className="border border-border rounded-xl p-5 space-y-4">
                  <p className="font-medium text-foreground text-sm">Viajero {idx + 1}</p>

                  {/* Age mode toggle */}
                  <div className="space-y-2">
                    <Label className="text-xs text-muted-foreground uppercase tracking-wide">Edad</Label>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setTravelerCards(prev => prev.map((c, i) => i === idx ? { ...c, ageMode: "exact", ageCategory: "" } : c))}
                        className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${card.ageMode === "exact" ? "bg-primary text-primary-foreground border-primary" : "bg-background text-muted-foreground border-border hover:border-primary/50"}`}
                      >
                        Edad exacta
                      </button>
                      <button
                        type="button"
                        onClick={() => setTravelerCards(prev => prev.map((c, i) => i === idx ? { ...c, ageMode: "category", age: "" } : c))}
                        className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${card.ageMode === "category" ? "bg-primary text-primary-foreground border-primary" : "bg-background text-muted-foreground border-border hover:border-primary/50"}`}
                      >
                        Por categoría
                      </button>
                    </div>

                    {card.ageMode === "exact" ? (
                      <div className="flex items-center gap-3">
                        <input
                          type="number"
                          min={0}
                          max={120}
                          placeholder="Años"
                          data-testid={`input-age-${idx}`}
                          value={card.age}
                          onChange={(e) => setTravelerCards(prev => prev.map((c, i) => {
                            if (i !== idx) return c;
                            const val = e.target.value;
                            return { ...c, age: val, ageCategory: val ? getAgeCategory(Number(val)) : "" };
                          }))}
                          className="w-24 rounded-lg border border-border bg-background px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                        />
                        {card.ageCategory && (
                          <span className="text-xs text-muted-foreground bg-muted px-2 py-1 rounded-full">{card.ageCategory}</span>
                        )}
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {AGE_CATEGORIES.map(cat => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => setTravelerCards(prev => prev.map((c, i) => i === idx ? { ...c, ageCategory: cat } : c))}
                            className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${card.ageCategory === cat ? "bg-primary text-primary-foreground border-primary" : "bg-background text-muted-foreground border-border hover:border-primary/50"}`}
                          >
                            {cat}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Health notes */}
                  <div className="space-y-1.5">
                    <Label className="text-xs text-muted-foreground uppercase tracking-wide">Condiciones de salud</Label>
                    <Textarea
                      rows={2}
                      placeholder="Ej: movilidad reducida, alérgico a mariscos, medicación por la mañana…"
                      data-testid={`input-health-notes-${idx}`}
                      value={card.healthNotes}
                      onChange={(e) => setTravelerCards(prev => prev.map((c, i) => i === idx ? { ...c, healthNotes: e.target.value } : c))}
                    />
                  </div>
                </div>
              ))}

              {/* Other considerations */}
              <div className="space-y-1.5">
                <Label htmlFor="otherConsiderations" className="block font-medium">Otras consideraciones</Label>
                <p className="text-xs text-muted-foreground">Cualquier dato relevante para organizar el itinerario: ritmo de viaje, horarios de comida, paradas, etc.</p>
                <Textarea
                  id="otherConsiderations"
                  rows={3}
                  placeholder="Ej: parar cada 2 horas si vamos en coche, procurar cenar hacia las 21:00, evitar escaleras, madrugadores…"
                  data-testid="input-other-considerations"
                  value={otherConsiderations}
                  onChange={(e) => setOtherConsiderations(e.target.value)}
                />
              </div>
            </div>
          )}

          {/* Navigation */}
          <div className="flex justify-between mt-10 pt-6 border-t border-border">
            <Button
              variant="outline"
              onClick={() => step === 0 ? navigate("/dashboard") : setStep((s) => s - 1)}
              className="gap-2"
              data-testid="btn-back"
            >
              <ArrowLeft className="w-4 h-4" />
              {step === 0 ? "Cancelar" : "Anterior"}
            </Button>

            {step < STEPS.length - 1 ? (
              <Button onClick={handleNext} className="gap-2" data-testid="btn-next">
                Siguiente
                <ArrowRight className="w-4 h-4" />
              </Button>
            ) : (
              <Button
                onClick={handleSubmit}
                disabled={createTrip.isPending}
                className="gap-2"
                data-testid="btn-create-trip"
              >
                {createTrip.isPending ? "Creando..." : "Crear viaje"}
                <Check className="w-4 h-4" />
              </Button>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
