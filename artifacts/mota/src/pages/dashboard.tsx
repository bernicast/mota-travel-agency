import { useState } from "react";
import { useLocation } from "wouter";
import { useUser, UserButton } from "@clerk/react";
import { useListTrips, useGetTripsSummary, useDeleteTrip, getListTripsQueryKey, getGetTripsSummaryQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Plus, MapPin, Trash2, ChevronRight, Compass, User } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { TravelerProfileSheet } from "@/components/traveler-profile-sheet";

const STATUS_LABELS: Record<string, { label: string; variant: "default" | "secondary" | "outline" }> = {
  draft: { label: "Borrador", variant: "outline" },
  generating: { label: "Generando...", variant: "secondary" },
  ready: { label: "Listo", variant: "default" },
};

export default function DashboardPage() {
  const [, navigate] = useLocation();
  const { user } = useUser();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [profileOpen, setProfileOpen] = useState(false);

  const { data: trips, isLoading: tripsLoading } = useListTrips();
  const { data: summary, isLoading: summaryLoading } = useGetTripsSummary();
  const deleteTrip = useDeleteTrip();

  const handleDelete = (id: number, title: string) => {
    if (!confirm(`¿Eliminar el viaje "${title}"?`)) return;
    deleteTrip.mutate(
      { id },
      {
        onSuccess: () => {
          qc.invalidateQueries({ queryKey: getListTripsQueryKey() });
          qc.invalidateQueries({ queryKey: getGetTripsSummaryQueryKey() });
          toast({ title: "Viaje eliminado" });
        },
        onError: () => toast({ title: "Error al eliminar", variant: "destructive" }),
      }
    );
  };

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="sticky top-0 z-40 bg-background/90 backdrop-blur-sm border-b border-border">
        <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between">
          <button
            onClick={() => navigate("/")}
            className="font-serif text-xl font-semibold text-primary hover:opacity-80 transition-opacity"
            data-testid="logo-link"
          >
            MOTA
          </button>
          <div className="flex items-center gap-3">
            <span className="text-sm text-muted-foreground hidden sm:block">
              Hola, {user?.firstName ?? "viajero"}
            </span>
            <button
              onClick={() => setProfileOpen(true)}
              className="p-2 rounded-lg hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
              title="Mi perfil de viajero"
              data-testid="profile-button"
            >
              <User className="w-4 h-4" />
            </button>
            <UserButton />
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-6 py-10">
        {/* Welcome */}
        <div className="mb-10 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="font-serif text-3xl font-semibold text-foreground mb-1">
              Mis viajes
            </h1>
            <p className="text-muted-foreground">Planifica y gestiona todos tus itinerarios</p>
          </div>
          <Button
            onClick={() => navigate("/trips/new")}
            className="gap-2"
            data-testid="new-trip-button"
          >
            <Plus className="w-4 h-4" />
            Nuevo viaje
          </Button>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-10">
          {summaryLoading
            ? Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-20 rounded-xl" />
              ))
            : [
                { label: "Total viajes", value: summary?.totalTrips ?? 0 },
                { label: "Listos", value: summary?.readyCount ?? 0 },
                { label: "Borradores", value: summary?.draftCount ?? 0 },
                { label: "Generando", value: summary?.generatingCount ?? 0 },
              ].map((s) => (
                <div
                  key={s.label}
                  className="rounded-xl border border-border bg-card p-4"
                  data-testid={`stat-${s.label.toLowerCase().replace(/\s/g, "-")}`}
                >
                  <div className="font-serif text-2xl font-semibold text-foreground">{s.value}</div>
                  <div className="text-xs text-muted-foreground mt-1">{s.label}</div>
                </div>
              ))}
        </div>

        {/* Trip list */}
        {tripsLoading ? (
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-20 rounded-xl" />
            ))}
          </div>
        ) : !trips || trips.length === 0 ? (
          <div className="text-center py-20 border border-dashed border-border rounded-2xl">
            <Compass className="w-10 h-10 text-muted-foreground/40 mx-auto mb-4" />
            <h3 className="font-serif text-xl text-foreground mb-2">Aun no tienes viajes</h3>
            <p className="text-muted-foreground mb-6 text-sm">Crea tu primer itinerario personalizado</p>
            <Button onClick={() => navigate("/trips/new")} className="gap-2" data-testid="empty-new-trip">
              <Plus className="w-4 h-4" />
              Planificar mi primer viaje
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            {trips.map((trip) => {
              const status = STATUS_LABELS[trip.status] ?? STATUS_LABELS.draft;
              return (
                <div
                  key={trip.id}
                  className="flex items-center justify-between p-5 rounded-xl border border-border bg-card hover:shadow-sm transition-shadow cursor-pointer group"
                  onClick={() => navigate(`/trips/${trip.id}`)}
                  data-testid={`trip-card-${trip.id}`}
                >
                  <div className="flex items-center gap-4 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-primary/10 flex-shrink-0 flex items-center justify-center">
                      <MapPin className="w-4 h-4 text-primary" />
                    </div>
                    <div className="min-w-0">
                      <p className="font-medium text-foreground truncate">{trip.title}</p>
                      <p className="text-xs text-muted-foreground truncate mt-0.5">{trip.destinations}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 flex-shrink-0 ml-4">
                    <Badge variant={status.variant} className="text-xs">
                      {status.label}
                    </Badge>
                    <button
                      className="p-1.5 rounded-md hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors sm:opacity-0 sm:group-hover:opacity-100"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDelete(trip.id, trip.title);
                      }}
                      data-testid={`delete-trip-${trip.id}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                    <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:text-foreground transition-colors" />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      <TravelerProfileSheet open={profileOpen} onOpenChange={setProfileOpen} />
    </div>
  );
}
