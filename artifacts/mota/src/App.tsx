import { Switch, Route, Router as WouterRouter, useLocation, Redirect } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ClerkProvider, useAuth, RedirectToSignIn } from "@clerk/react";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import LandingPage from "@/pages/landing";
import SignInPage from "@/pages/sign-in";
import SignUpPage from "@/pages/sign-up";
import DashboardPage from "@/pages/dashboard";
import NewTripPage from "@/pages/new-trip";
import EditTripPage from "@/pages/edit-trip";
import TripDetailPage from "@/pages/trip-detail";
import SharedTripPage from "@/pages/shared";
import NotFound from "@/pages/not-found";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 1000 * 60, retry: 1 },
  },
});

function ProtectedRoute({ component: Component }: { component: React.ComponentType }) {
  const { isSignedIn, isLoaded } = useAuth();
  if (!isLoaded) return null;
  if (!isSignedIn) return <RedirectToSignIn />;
  return <Component />;
}

function Router() {
  return (
    <Switch>
      <Route path="/" component={LandingPage} />
      <Route path="/sign-in" component={SignInPage} />
      <Route path="/sign-up" component={SignUpPage} />
      <Route path="/dashboard">
        <ProtectedRoute component={DashboardPage} />
      </Route>
      <Route path="/trips/new">
        <ProtectedRoute component={NewTripPage} />
      </Route>
      <Route path="/trips/:id/edit">
        <ProtectedRoute component={EditTripPage} />
      </Route>
      <Route path="/trips/:id">
        <ProtectedRoute component={TripDetailPage} />
      </Route>
      <Route path="/shared/:token" component={SharedTripPage} />
      <Route component={NotFound} />
    </Switch>
  );
}

function ClerkProviderWithRouter({ children }: { children: React.ReactNode }) {
  const [, navigate] = useLocation();
  return (
    <ClerkProvider
      publishableKey={import.meta.env.VITE_CLERK_PUBLISHABLE_KEY}
      routerPush={(to) => navigate(to)}
      routerReplace={(to) => navigate(to)}
    >
      {children}
    </ClerkProvider>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <ClerkProviderWithRouter>
            <Router />
            <Toaster />
          </ClerkProviderWithRouter>
        </WouterRouter>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
