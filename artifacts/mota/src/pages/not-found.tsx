import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Compass } from "lucide-react";

export default function NotFound() {
  const [, navigate] = useLocation();
  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-6">
      <div className="text-center">
        <Compass className="w-12 h-12 text-muted-foreground/30 mx-auto mb-6" />
        <h1 className="font-serif text-3xl font-semibold text-foreground mb-3">Pagina no encontrada</h1>
        <p className="text-muted-foreground mb-8">Parece que esta ruta no existe.</p>
        <Button onClick={() => navigate("/")} data-testid="go-home">Ir al inicio</Button>
      </div>
    </div>
  );
}
