import { useState, useEffect } from "react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useGetMyProfilePreferences, useUpsertMyProfilePreferences, getGetMyProfilePreferencesQueryKey } from "@workspace/api-client-react";
import type { Profile } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { Save } from "lucide-react";

const INTERESTS = ["Museos", "Arte", "Naturaleza", "Senderismo", "Playa", "Gastronomía", "Fotografía", "Historia", "Arquitectura", "Vida nocturna", "Compras", "Deportes", "Música", "Religión", "Ciencia"];
const TRANSPORTS = ["Avión", "Tren", "Autobús", "Metro", "Bicicleta", "A pie", "Ferry", "Taxi / Uber"];
const OWN_VEHICLES = ["Coche propio", "Moto propia", "Autocaravana", "Caravana / Remolque"];
const ACCOMMODATIONS = ["Hotel", "Pensión", "Albergue (hostel)", "Apartamento", "Casa rural", "Camping", "Boutique hotel", "Con familiares o amigos"];
const ACC_REQUIREMENTS = ["Wifi incluido", "Desayuno incluido", "Cena incluida", "Baño privado", "Accesible (movilidad reducida)", "Cerca de hospital", "Parking", "Admite mascotas"];
const RESTAURANT_TYPES = ["Típico del lugar", "Menú del día", "Vegetariano / Vegano", "Asiático", "Italiano", "Comida rápida", "Mercado local", "Alta cocina", "Sin gluten", "Halal / Kosher"];
const TRAVELER_RELATIONSHIPS = ["Solo", "Pareja", "Familia con niños", "Familia adultos", "Amigos", "Grupo grande", "Viaje de empresa"];
const PET_SPECIES = ["Perro", "Gato", "Otro"];
const AGE_CATEGORIES = ["Bebé (<2 años)", "Niño (2-12)", "Adolescente (13-17)", "Adulto (18-64)", "Senior (65+)"];

interface TravelerCard { ageMode: "exact" | "category"; age: string; ageCategory: string; healthNotes: string; }
function emptyCard(): TravelerCard { return { ageMode: "exact", age: "", ageCategory: "", healthNotes: "" }; }
function getAgeCategory(age: number): string {
  if (age < 2) return "Bebé (<2 años)";
  if (age <= 12) return "Niño (2-12)";
  if (age <= 17) return "Adolescente (13-17)";
  if (age <= 64) return "Adulto (18-64)";
  return "Senior (65+)";
}

function Chip({ label, selected, onClick }: { label: string; selected: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick}
      className={`px-3 py-1.5 rounded-full text-sm font-medium border transition-colors ${selected ? "bg-primary text-primary-foreground border-primary" : "bg-background text-muted-foreground border-border hover:border-primary/50 hover:text-foreground"}`}>
      {label}
    </button>
  );
}

function parseJsonArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try { return JSON.parse(raw) as string[]; } catch { return []; }
}

function parseTravelerCards(raw: string | null | undefined, count: number): TravelerCard[] {
  if (!raw) return Array.from({ length: count }, emptyCard);
  try {
    const parsed = JSON.parse(raw) as { travelers?: Array<{ age?: number; ageCategory?: string; healthNotes?: string }> };
    if (!Array.isArray(parsed.travelers)) return Array.from({ length: count }, emptyCard);
    return Array.from({ length: count }, (_, i) => {
      const t = parsed.travelers![i];
      if (!t) return emptyCard();
      return {
        ageMode: t.age != null ? "exact" : "category",
        age: t.age != null ? String(t.age) : "",
        ageCategory: t.ageCategory ?? "",
        healthNotes: t.healthNotes ?? "",
      };
    });
  } catch { return Array.from({ length: count }, emptyCard); }
}

function buildTravelerDetailsJson(cards: TravelerCard[], other: string): string | null {
  const hasData = cards.some(c => c.age || c.ageCategory || c.healthNotes) || other.trim();
  if (!hasData) return null;
  return JSON.stringify({
    travelers: cards.map((c, i) => ({
      name: `Viajero ${i + 1}`,
      ...(c.ageMode === "exact" && c.age ? { age: Number(c.age), ageCategory: getAgeCategory(Number(c.age)) } : {}),
      ...(c.ageMode === "category" && c.ageCategory ? { ageCategory: c.ageCategory } : {}),
      ...(c.healthNotes.trim() ? { healthNotes: c.healthNotes.trim() } : {}),
    })),
    ...(other.trim() ? { otherConsiderations: other.trim() } : {}),
  });
}

interface Props { open: boolean; onOpenChange: (open: boolean) => void; }

export function TravelerProfileSheet({ open, onOpenChange }: Props) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const { data: profile } = useGetMyProfilePreferences();
  const upsert = useUpsertMyProfilePreferences();

  // Preferences state
  const [relationship, setRelationship] = useState("");
  const [numTravelers, setNumTravelers] = useState(1);
  const [interests, setInterests] = useState<string[]>([]);
  const [transports, setTransports] = useState<string[]>([]);
  const [ownVehicle, setOwnVehicle] = useState<string[]>([]);
  const [accommodation, setAccommodation] = useState("");
  const [accReqs, setAccReqs] = useState<string[]>([]);
  const [restaurantPrefs, setRestaurantPrefs] = useState<string[]>([]);
  const [travelWithPets, setTravelWithPets] = useState(false);
  const [petSpecies, setPetSpecies] = useState("");
  const [petCount, setPetCount] = useState(1);
  const [petWeight, setPetWeight] = useState("");
  const [petOtherDetails, setPetOtherDetails] = useState("");
  const [travelerCards, setTravelerCards] = useState<TravelerCard[]>([emptyCard()]);
  const [otherConsiderations, setOtherConsiderations] = useState("");

  // Sync traveler cards count when numTravelers changes
  useEffect(() => {
    setTravelerCards(prev => {
      if (prev.length === numTravelers) return prev;
      if (prev.length < numTravelers) return [...prev, ...Array.from({ length: numTravelers - prev.length }, emptyCard)];
      return prev.slice(0, numTravelers);
    });
  }, [numTravelers]);

  // Load profile into state when sheet opens
  useEffect(() => {
    if (!open || !profile) return;
    setRelationship(profile.travelerRelationship ?? "");
    const n = profile.numTravelers ?? 1;
    setNumTravelers(n);
    setInterests(parseJsonArray(profile.interests));
    setTransports(parseJsonArray(profile.transportModes));
    setOwnVehicle(parseJsonArray(profile.ownVehicle));
    setAccommodation(profile.accommodationType ?? "");
    setAccReqs(parseJsonArray(profile.accommodationRequirements));
    setRestaurantPrefs(parseJsonArray(profile.restaurantPreferences));
    setTravelWithPets(profile.travelWithPets ?? false);
    setPetSpecies(profile.petSpecies ?? "");
    setPetCount(profile.petCount ?? 1);
    setPetWeight(profile.petWeight ?? "");
    setPetOtherDetails(profile.petOtherDetails ?? "");
    setTravelerCards(parseTravelerCards(profile.travelerDetails, n));
    setOtherConsiderations(() => {
      if (!profile.otherConsiderations) return "";
      try {
        const parsed = JSON.parse(profile.travelerDetails ?? "{}") as { otherConsiderations?: string };
        return parsed.otherConsiderations ?? profile.otherConsiderations ?? "";
      } catch { return profile.otherConsiderations ?? ""; }
    });
  }, [open, profile]);

  const toggle = (arr: string[], val: string, setter: (v: string[]) => void) => {
    setter(arr.includes(val) ? arr.filter(x => x !== val) : [...arr, val]);
  };

  const handleSave = () => {
    const td = buildTravelerDetailsJson(travelerCards, otherConsiderations);
    upsert.mutate(
      {
        data: {
          travelerRelationship: relationship || null,
          numTravelers,
          interests: interests.length ? JSON.stringify(interests) : null,
          transportModes: transports.length ? JSON.stringify(transports) : null,
          ownVehicle: ownVehicle.length ? JSON.stringify(ownVehicle) : null,
          accommodationType: accommodation || null,
          accommodationRequirements: accReqs.length ? JSON.stringify(accReqs) : null,
          restaurantPreferences: restaurantPrefs.length ? JSON.stringify(restaurantPrefs) : null,
          travelWithPets,
          petSpecies: travelWithPets ? petSpecies || null : null,
          petCount: travelWithPets ? petCount : null,
          petWeight: travelWithPets && petSpecies === "Perro" ? petWeight || null : null,
          petOtherDetails: travelWithPets ? petOtherDetails || null : null,
          travelerDetails: td,
          otherConsiderations: otherConsiderations.trim() || null,
        },
      },
      {
        onSuccess: () => {
          qc.invalidateQueries({ queryKey: getGetMyProfilePreferencesQueryKey() });
          toast({ title: "Perfil guardado", description: "Tus preferencias se cargarán automáticamente en el próximo viaje." });
          onOpenChange(false);
        },
        onError: () => toast({ title: "Error al guardar el perfil", variant: "destructive" }),
      }
    );
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-xl overflow-y-auto">
        <SheetHeader className="mb-6">
          <SheetTitle className="font-serif text-xl">Mi perfil de viajero</SheetTitle>
          <SheetDescription>
            Guarda tus preferencias habituales para pre-rellenar el formulario en cada nuevo viaje.
          </SheetDescription>
        </SheetHeader>

        <div className="space-y-8 pb-24">
          {/* Tipo de viajero */}
          <section className="space-y-3">
            <Label className="text-base font-semibold">¿Cómo sueles viajar?</Label>
            <div className="flex flex-wrap gap-2">
              {TRAVELER_RELATIONSHIPS.map(r => (
                <Chip key={r} label={r} selected={relationship === r} onClick={() => setRelationship(prev => prev === r ? "" : r)} />
              ))}
            </div>
          </section>

          {/* Número de viajeros */}
          <section className="space-y-2">
            <Label className="text-base font-semibold">Número de viajeros habitual</Label>
            <input type="number" min={1} max={20} value={numTravelers}
              onChange={e => setNumTravelers(Math.max(1, Number(e.target.value) || 1))}
              className="w-24 rounded-lg border border-border bg-background px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30" />
          </section>

          {/* Intereses */}
          <section className="space-y-3">
            <Label className="text-base font-semibold">Intereses</Label>
            <div className="flex flex-wrap gap-2">
              {INTERESTS.map(i => (
                <Chip key={i} label={i} selected={interests.includes(i)} onClick={() => toggle(interests, i, setInterests)} />
              ))}
            </div>
          </section>

          {/* Transporte */}
          <section className="space-y-3">
            <Label className="text-base font-semibold">Transporte preferido</Label>
            <div className="flex flex-wrap gap-2">
              {TRANSPORTS.map(t => (
                <Chip key={t} label={t} selected={transports.includes(t)} onClick={() => toggle(transports, t, setTransports)} />
              ))}
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              {OWN_VEHICLES.map(v => (
                <Chip key={v} label={v} selected={ownVehicle.includes(v)} onClick={() => toggle(ownVehicle, v, setOwnVehicle)} />
              ))}
            </div>
          </section>

          {/* Alojamiento */}
          <section className="space-y-3">
            <Label className="text-base font-semibold">Tipo de alojamiento</Label>
            <div className="flex flex-wrap gap-2">
              {ACCOMMODATIONS.map(a => (
                <Chip key={a} label={a} selected={accommodation === a} onClick={() => setAccommodation(prev => prev === a ? "" : a)} />
              ))}
            </div>
            <Label className="text-sm text-muted-foreground block pt-1">Requisitos</Label>
            <div className="flex flex-wrap gap-2">
              {ACC_REQUIREMENTS.map(r => (
                <Chip key={r} label={r} selected={accReqs.includes(r)} onClick={() => toggle(accReqs, r, setAccReqs)} />
              ))}
            </div>
          </section>

          {/* Restaurantes */}
          <section className="space-y-3">
            <Label className="text-base font-semibold">Restaurantes</Label>
            <div className="flex flex-wrap gap-2">
              {RESTAURANT_TYPES.map(r => (
                <Chip key={r} label={r} selected={restaurantPrefs.includes(r)} onClick={() => toggle(restaurantPrefs, r, setRestaurantPrefs)} />
              ))}
            </div>
          </section>

          {/* Mascotas */}
          <section className="space-y-3">
            <Label className="text-base font-semibold">Mascotas</Label>
            <div className="flex gap-2">
              <Chip label="Viajo con mascotas" selected={travelWithPets} onClick={() => setTravelWithPets(p => !p)} />
            </div>
            {travelWithPets && (
              <div className="space-y-3 pl-2 border-l-2 border-primary/20">
                <div className="flex flex-wrap gap-2">
                  {PET_SPECIES.map(s => (
                    <Chip key={s} label={s} selected={petSpecies === s} onClick={() => setPetSpecies(prev => prev === s ? "" : s)} />
                  ))}
                </div>
                <div className="flex items-center gap-3">
                  <div>
                    <Label className="text-xs text-muted-foreground block mb-1">Número</Label>
                    <input type="number" min={1} max={10} value={petCount} onChange={e => setPetCount(Number(e.target.value) || 1)}
                      className="w-20 rounded-lg border border-border bg-background px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30" />
                  </div>
                  {petSpecies === "Perro" && (
                    <div>
                      <Label className="text-xs text-muted-foreground block mb-1">Peso (kg)</Label>
                      <input type="text" placeholder="Ej: 12" value={petWeight} onChange={e => setPetWeight(e.target.value)}
                        className="w-24 rounded-lg border border-border bg-background px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30" />
                    </div>
                  )}
                </div>
                <Textarea rows={2} placeholder="Detalles adicionales (raza, necesidades especiales...)" value={petOtherDetails}
                  onChange={e => setPetOtherDetails(e.target.value)} />
              </div>
            )}
          </section>

          {/* Datos de salud por viajero */}
          <section className="space-y-4">
            <Label className="text-base font-semibold">Datos de salud por viajero</Label>
            {travelerCards.map((card, idx) => (
              <div key={idx} className="border border-border rounded-xl p-4 space-y-3">
                <p className="font-medium text-sm">Viajero {idx + 1}</p>
                <div className="space-y-2">
                  <div className="flex gap-2">
                    {(["exact", "category"] as const).map(mode => (
                      <button key={mode} type="button"
                        onClick={() => setTravelerCards(prev => prev.map((c, i) => i === idx ? { ...c, ageMode: mode, ...(mode === "exact" ? { ageCategory: "" } : { age: "" }) } : c))}
                        className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${card.ageMode === mode ? "bg-primary text-primary-foreground border-primary" : "bg-background text-muted-foreground border-border hover:border-primary/50"}`}>
                        {mode === "exact" ? "Edad exacta" : "Por categoría"}
                      </button>
                    ))}
                  </div>
                  {card.ageMode === "exact" ? (
                    <div className="flex items-center gap-3">
                      <input type="number" min={0} max={120} placeholder="Años" value={card.age}
                        onChange={e => setTravelerCards(prev => prev.map((c, i) => {
                          if (i !== idx) return c;
                          const val = e.target.value;
                          return { ...c, age: val, ageCategory: val ? getAgeCategory(Number(val)) : "" };
                        }))}
                        className="w-24 rounded-lg border border-border bg-background px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30" />
                      {card.ageCategory && <span className="text-xs text-muted-foreground bg-muted px-2 py-1 rounded-full">{card.ageCategory}</span>}
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {AGE_CATEGORIES.map(cat => (
                        <button key={cat} type="button"
                          onClick={() => setTravelerCards(prev => prev.map((c, i) => i === idx ? { ...c, ageCategory: cat } : c))}
                          className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${card.ageCategory === cat ? "bg-primary text-primary-foreground border-primary" : "bg-background text-muted-foreground border-border hover:border-primary/50"}`}>
                          {cat}
                        </button>
                      ))}
                    </div>
                  )}
                  <Textarea rows={2} placeholder="Condiciones de salud, alergias, movilidad…"
                    value={card.healthNotes} onChange={e => setTravelerCards(prev => prev.map((c, i) => i === idx ? { ...c, healthNotes: e.target.value } : c))} />
                </div>
              </div>
            ))}
          </section>

          {/* Otras consideraciones */}
          <section className="space-y-2">
            <Label className="text-base font-semibold">Otras consideraciones</Label>
            <p className="text-xs text-muted-foreground">Ritmo de viaje, horarios, paradas, preferencias generales…</p>
            <Textarea rows={3} placeholder="Ej: parar cada 2h en coche, cenar sobre las 21:00, madrugadores…"
              value={otherConsiderations} onChange={e => setOtherConsiderations(e.target.value)} />
          </section>
        </div>

        {/* Sticky save button */}
        <div className="fixed bottom-0 right-0 w-full sm:max-w-xl bg-background/95 backdrop-blur-sm border-t border-border p-4">
          <Button onClick={handleSave} disabled={upsert.isPending} className="w-full gap-2">
            <Save className="w-4 h-4" />
            {upsert.isPending ? "Guardando…" : "Guardar perfil"}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

export type { Profile };
