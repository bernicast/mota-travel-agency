import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { useAuth } from "@clerk/react";
import { MapPin, Compass, Brain, Wallet, Utensils, Train, ArrowRight, Globe, Star } from "lucide-react";

const features = [
  {
    icon: Brain,
    title: "Itinerarios con IA",
    desc: "Nuestra IA genera rutas minuciosas adaptadas a tus intereses, salud, ritmo y presupuesto.",
  },
  {
    icon: Wallet,
    title: "Presupuesto real",
    desc: "Desglose economico detallado: alojamiento, comida, transporte y actividades.",
  },
  {
    icon: Utensils,
    title: "Gastronomia local",
    desc: "Restaurantes tipicos, opciones veganas, mercados locales y artesania gastronomica.",
  },
  {
    icon: Train,
    title: "Transporte optimizado",
    desc: "Avion, tren, autobus, metro, bici o a pie — la mejor combinacion para tu viaje.",
  },
  {
    icon: MapPin,
    title: "Alojamiento personalizado",
    desc: "Hotel, pension, albergue — con tus requisitos de wifi, bano privado o ubicacion.",
  },
  {
    icon: Globe,
    title: "Cultura y artesania",
    desc: "Lo mejor de cada destino, que llevarte, mercados de artesanos y experiencias locales.",
  },
];

const steps = [
  { n: "01", title: "Registrate", desc: "Crea tu cuenta en segundos con tu email." },
  { n: "02", title: "Describe tu viaje", desc: "Destinos, fechas, viajeros, intereses, presupuesto y mas." },
  { n: "03", title: "Recibe tu ruta", desc: "La IA genera un itinerario completo y personalizado." },
  { n: "04", title: "Viaja con confianza", desc: "Todo organizado: alojamiento, comida, transporte y cultura." },
];

export default function LandingPage() {
  const [, navigate] = useLocation();
  const { isSignedIn, isLoaded } = useAuth();

  return (
    <div className="min-h-screen bg-background">
      {/* Nav */}
      <nav className="fixed top-0 left-0 right-0 z-50 bg-background/90 backdrop-blur-sm border-b border-border">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
          <span className="font-serif text-2xl font-semibold text-primary tracking-tight">MOTA</span>
          <div className="flex items-center gap-3">
            {isLoaded && !isSignedIn && (
              <>
                <Button variant="ghost" size="sm" onClick={() => navigate("/sign-in")} data-testid="nav-sign-in">
                  Iniciar sesion
                </Button>
                <Button size="sm" onClick={() => navigate("/sign-up")} data-testid="nav-sign-up">
                  Registrarse
                </Button>
              </>
            )}
            {isLoaded && isSignedIn && (
              <Button size="sm" onClick={() => navigate("/dashboard")} data-testid="nav-dashboard">
                Mi panel
              </Button>
            )}
          </div>
        </div>
      </nav>

      {/* Hero */}
      <section className="pt-32 pb-24 px-6 text-center relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-primary/5 via-background to-accent/5 pointer-events-none" />
        <div className="max-w-4xl mx-auto relative">
          <div className="inline-flex items-center gap-2 bg-primary/10 text-primary rounded-full px-4 py-1.5 text-sm font-medium mb-8">
            <Star className="w-3.5 h-3.5" />
            Tu agencia de viajes personal con IA
          </div>
          <h1 className="font-serif text-5xl sm:text-6xl lg:text-7xl font-semibold text-foreground leading-tight mb-6">
            Viaja como
            <span className="text-primary italic"> tu </span>
            quieres
          </h1>
          <p className="text-xl text-muted-foreground max-w-2xl mx-auto leading-relaxed mb-10">
            MOTA disena itinerarios completamente personalizados para ti — teniendo en cuenta tu salud, tus
            intereses, tu presupuesto y tu ritmo de viaje.
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            {isLoaded && !isSignedIn && (
              <>
                <Button
                  size="lg"
                  className="gap-2 text-base px-8"
                  onClick={() => navigate("/sign-up")}
                  data-testid="hero-cta-primary"
                >
                  Crear mi primer viaje
                  <ArrowRight className="w-4 h-4" />
                </Button>
                <Button
                  variant="outline"
                  size="lg"
                  className="text-base px-8"
                  onClick={() => navigate("/sign-in")}
                  data-testid="hero-cta-secondary"
                >
                  Ya tengo cuenta
                </Button>
              </>
            )}
            {isLoaded && isSignedIn && (
              <Button
                size="lg"
                className="gap-2 text-base px-8"
                onClick={() => navigate("/dashboard")}
                data-testid="hero-cta-dashboard"
              >
                Ir a mi panel
                <ArrowRight className="w-4 h-4" />
              </Button>
            )}
            {!isLoaded && (
              <Button size="lg" disabled className="text-base px-8">
                Cargando...
              </Button>
            )}
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="py-24 px-6 bg-card border-y border-border">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-16">
            <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-foreground mb-4">
              Todo lo que necesitas para viajar bien
            </h2>
            <p className="text-muted-foreground text-lg max-w-xl mx-auto">
              No mas horas buscando en webs de viajes. MOTA lo organiza todo por ti.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {features.map((f) => (
              <div
                key={f.title}
                className="p-6 rounded-xl border border-border bg-background hover:shadow-md transition-shadow"
                data-testid={`feature-${f.title.toLowerCase().replace(/\s/g, "-")}`}
              >
                <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center mb-4">
                  <f.icon className="w-5 h-5 text-primary" />
                </div>
                <h3 className="font-semibold text-foreground mb-2">{f.title}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="py-24 px-6">
        <div className="max-w-5xl mx-auto">
          <div className="text-center mb-16">
            <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-foreground mb-4">
              Como funciona
            </h2>
            <p className="text-muted-foreground text-lg">En cuatro pasos, de la idea al itinerario.</p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            {steps.map((s, i) => (
              <div key={s.n} className="relative" data-testid={`step-${s.n}`}>
                {i < steps.length - 1 && (
                  <div className="hidden lg:block absolute top-6 left-full w-full h-px bg-border -translate-x-4 z-0" />
                )}
                <div className="relative z-10">
                  <span className="font-serif text-4xl font-bold text-primary/20 block mb-3">{s.n}</span>
                  <h3 className="font-semibold text-foreground mb-2">{s.title}</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">{s.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA Banner */}
      <section className="py-20 px-6">
        <div className="max-w-3xl mx-auto text-center bg-primary rounded-2xl p-12">
          <Compass className="w-10 h-10 text-primary-foreground/60 mx-auto mb-4" />
          <h2 className="font-serif text-3xl font-semibold text-primary-foreground mb-4">
            Tu proxima aventura te espera
          </h2>
          <p className="text-primary-foreground/80 text-lg mb-8">
            Registrate gratis y crea tu primer itinerario personalizado en minutos.
          </p>
          {isLoaded && !isSignedIn && (
            <Button
              size="lg"
              variant="secondary"
              className="gap-2 text-base px-8"
              onClick={() => navigate("/sign-up")}
              data-testid="bottom-cta"
            >
              Empezar gratis
              <ArrowRight className="w-4 h-4" />
            </Button>
          )}
          {isLoaded && isSignedIn && (
            <Button
              size="lg"
              variant="secondary"
              className="gap-2 text-base px-8"
              onClick={() => navigate("/trips/new")}
              data-testid="bottom-cta-new-trip"
            >
              Crear nuevo viaje
              <ArrowRight className="w-4 h-4" />
            </Button>
          )}
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-border py-8 px-6 text-center text-sm text-muted-foreground">
        <span className="font-serif font-semibold text-foreground">MOTA</span> — My Own Travel Agency &copy; {new Date().getFullYear()}
      </footer>
    </div>
  );
}
