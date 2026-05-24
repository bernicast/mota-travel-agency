import { useParams, useLocation } from "wouter";
import { MarkdownContent } from "@/components/markdown-content";
import { useGetSharedTrip, getGetSharedTripQueryKey } from "@workspace/api-client-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  MapPin,
  Users,
  Wallet,
  Calendar,
  Download,
  ExternalLink,
} from "lucide-react";

function safeParseJson(str: string | null | undefined): string[] {
  if (!str) return [];
  try { return JSON.parse(str); } catch { return [str]; }
}


export default function SharedTripPage() {
  const { token } = useParams<{ token: string }>();
  const [, navigate] = useLocation();

  const { data, isLoading, isError } = useGetSharedTrip(token!, {
    query: { enabled: !!token, queryKey: getGetSharedTripQueryKey(token!) },
  });

  const trip = data?.trip;
  const itinerary = data?.itinerary;

  const interests = safeParseJson(trip?.interests);
  const transports = safeParseJson(trip?.transportModes);
  const accReqs = safeParseJson(trip?.accommodationRequirements);
  const restaurants = safeParseJson(trip?.restaurantPreferences);

  const printDate = new Date().toLocaleDateString("es-ES", {
    day: "numeric", month: "long", year: "numeric",
  });

  return (
    <>
      {/* Print region */}
      <div id="mota-print-region" aria-hidden="true">
        {trip && (
          <>
            <div className="print-header">
              <span className="print-header-brand">MOTA</span>
              <span className="print-header-meta">
                My Own Travel Agency<br />
                Compartido el {printDate}
              </span>
            </div>
            <div className="print-title">{trip.title}</div>
            <div className="print-subtitle">{trip.destinations}</div>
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
                  <div className="print-info-item-value">{trip.budgetPerPerson} {trip.currency ?? "EUR"}</div>
                </div>
              )}
            </div>
            {interests.length > 0 && (
              <>
                <div className="print-chip-label">Intereses</div>
                <div className="print-chips">
                  {interests.map((i) => <span key={i} className="print-chip">{i}</span>)}
                </div>
              </>
            )}
            <hr className="print-divider" />
            {itinerary ? (
              <div className="print-itinerary">
                <MarkdownContent content={itinerary.content} />
              </div>
            ) : (
              <p style={{ color: "#8a6f54", fontStyle: "italic" }}>
                El itinerario aún no ha sido generado.
              </p>
            )}
            <div className="print-footer">
              <span>MOTA — My Own Travel Agency</span>
              <span>{trip.title} · {trip.destinations}</span>
            </div>
          </>
        )}
      </div>

      {/* Screen */}
      <div className="min-h-screen bg-background">
        {/* Nav */}
        <nav className="sticky top-0 z-40 bg-background/90 backdrop-blur-sm border-b border-border">
          <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between">
            <button
              onClick={() => navigate("/")}
              className="font-serif text-xl font-semibold text-primary hover:opacity-80 transition-opacity"
            >
              MOTA
            </button>
            <div className="flex items-center gap-3">
              {itinerary && (
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-2"
                  onClick={() => window.print()}
                  data-testid="btn-print-shared"
                >
                  <Download className="w-3.5 h-3.5" />
                  Descargar PDF
                </Button>
              )}
              <Button
                size="sm"
                className="gap-2"
                onClick={() => navigate("/")}
                data-testid="btn-create-own"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Crear mi viaje
              </Button>
            </div>
          </div>
        </nav>

        <main className="max-w-5xl mx-auto px-6 py-10">
          {isLoading ? (
            <div className="space-y-4">
              <Skeleton className="h-8 w-64" />
              <Skeleton className="h-5 w-48" />
              <Skeleton className="h-40 rounded-xl" />
              <Skeleton className="h-96 rounded-xl" />
            </div>
          ) : isError || !trip ? (
            <div className="text-center py-24">
              <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center mx-auto mb-6">
                <MapPin className="w-8 h-8 text-muted-foreground/40" />
              </div>
              <h2 className="font-serif text-2xl font-semibold text-foreground mb-3">
                Enlace no disponible
              </h2>
              <p className="text-muted-foreground mb-8 max-w-sm mx-auto">
                Este itinerario ya no está compartido o el enlace es incorrecto.
              </p>
              <Button onClick={() => navigate("/")} variant="outline">
                Ir a la página principal
              </Button>
            </div>
          ) : (
            <div className="space-y-8">
              {/* Shared banner */}
              <div className="bg-primary/5 border border-primary/20 rounded-xl px-5 py-3 flex items-center justify-between gap-4">
                <p className="text-sm text-foreground/70">
                  Itinerario compartido por un viajero MOTA
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5 shrink-0"
                  onClick={() => navigate("/sign-up")}
                >
                  <ExternalLink className="w-3 h-3" />
                  Crear el mío
                </Button>
              </div>

              {/* Trip header */}
              <div>
                <h1 className="font-serif text-3xl font-semibold text-foreground mb-2">
                  {trip.title}
                </h1>
                <p className="text-lg text-muted-foreground">{trip.destinations}</p>
              </div>

              {/* Info grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {(trip.startDate && trip.endDate) ? (
                  <div className="bg-card border border-border rounded-xl p-4">
                    <div className="flex items-center gap-2 mb-1.5">
                      <Calendar className="w-3.5 h-3.5 text-primary" />
                      <span className="text-xs text-muted-foreground">Fechas</span>
                    </div>
                    <p className="text-sm font-medium text-foreground">
                      {trip.startDate} → {trip.endDate}
                    </p>
                  </div>
                ) : trip.numDays ? (
                  <div className="bg-card border border-border rounded-xl p-4">
                    <div className="flex items-center gap-2 mb-1.5">
                      <Calendar className="w-3.5 h-3.5 text-primary" />
                      <span className="text-xs text-muted-foreground">Duración</span>
                    </div>
                    <p className="text-sm font-medium text-foreground">{trip.numDays} días</p>
                  </div>
                ) : null}

                <div className="bg-card border border-border rounded-xl p-4">
                  <div className="flex items-center gap-2 mb-1.5">
                    <Users className="w-3.5 h-3.5 text-primary" />
                    <span className="text-xs text-muted-foreground">Viajeros</span>
                  </div>
                  <p className="text-sm font-medium text-foreground">
                    {trip.numTravelers} persona{trip.numTravelers > 1 ? "s" : ""}
                    {trip.travelerRelationship ? ` · ${trip.travelerRelationship}` : ""}
                  </p>
                </div>

                {trip.budgetPerPerson && (
                  <div className="bg-card border border-border rounded-xl p-4">
                    <div className="flex items-center gap-2 mb-1.5">
                      <Wallet className="w-3.5 h-3.5 text-primary" />
                      <span className="text-xs text-muted-foreground">Presupuesto</span>
                    </div>
                    <p className="text-sm font-medium text-foreground">
                      {trip.budgetPerPerson} {trip.currency ?? "EUR"} / persona
                    </p>
                  </div>
                )}
              </div>

              {/* Tags */}
              <div className="flex flex-wrap gap-6">
                {interests.length > 0 && (
                  <div>
                    <p className="text-xs text-muted-foreground mb-2">Intereses</p>
                    <div className="flex flex-wrap gap-1.5">
                      {interests.map((i) => (
                        <span key={i} className="px-2 py-0.5 rounded-full bg-primary/10 text-primary text-xs">{i}</span>
                      ))}
                    </div>
                  </div>
                )}
                {transports.length > 0 && (
                  <div>
                    <p className="text-xs text-muted-foreground mb-2">Transporte</p>
                    <div className="flex flex-wrap gap-1.5">
                      {transports.map((t) => (
                        <span key={t} className="px-2 py-0.5 rounded-full bg-accent/10 text-accent text-xs">{t}</span>
                      ))}
                    </div>
                  </div>
                )}
                {trip.accommodationType && (
                  <div>
                    <p className="text-xs text-muted-foreground mb-2">Alojamiento</p>
                    <span className="px-2 py-0.5 rounded-full bg-muted text-muted-foreground text-xs">
                      {trip.accommodationType}
                    </span>
                  </div>
                )}
                {restaurants.length > 0 && (
                  <div>
                    <p className="text-xs text-muted-foreground mb-2">Restaurantes</p>
                    <div className="flex flex-wrap gap-1.5">
                      {restaurants.map((r) => (
                        <span key={r} className="px-2 py-0.5 rounded-full bg-secondary text-secondary-foreground text-xs">{r}</span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Itinerary */}
              {itinerary ? (
                <div className="bg-card border border-border rounded-2xl p-8">
                  <div className="flex items-center justify-between mb-6">
                    <h2 className="font-serif text-xl font-semibold text-foreground">Itinerario</h2>
                    <div className="flex items-center gap-3">
                      <span className="text-xs text-muted-foreground">
                        Generado: {new Date(itinerary.generatedAt).toLocaleDateString("es-ES")}
                      </span>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="gap-1.5 text-xs h-7 px-2"
                        onClick={() => window.print()}
                      >
                        <Download className="w-3 h-3" />
                        PDF
                      </Button>
                    </div>
                  </div>
                  <MarkdownContent
                    content={itinerary.content}
                    className="prose prose-sm max-w-none text-foreground/80 leading-relaxed [&_h1]:font-serif [&_h1]:text-2xl [&_h1]:font-semibold [&_h1]:text-foreground [&_h1]:mt-8 [&_h1]:mb-3 [&_h2]:font-serif [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-foreground [&_h2]:mt-6 [&_h2]:mb-2 [&_h3]:font-semibold [&_h3]:text-foreground [&_h3]:mt-4 [&_h3]:mb-1 [&_li]:ml-4 [&_li]:list-disc [&_li]:text-foreground/90 [&_p]:mb-3"
                    destinations={trip.destinations}
                  />
                </div>
              ) : (
                <div className="bg-card border border-dashed border-border rounded-2xl p-12 text-center">
                  <p className="text-muted-foreground">El itinerario de este viaje aún no ha sido generado.</p>
                </div>
              )}
            </div>
          )}
        </main>

        {/* Footer */}
        <footer className="border-t border-border py-8 px-6 text-center text-sm text-muted-foreground mt-12">
          <span className="font-serif font-semibold text-foreground">MOTA</span> — My Own Travel Agency &copy; {new Date().getFullYear()}
        </footer>
      </div>
    </>
  );
}
