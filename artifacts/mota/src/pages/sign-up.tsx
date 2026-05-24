import { SignUp } from "@clerk/react";
import { useLocation } from "wouter";

export default function SignUpPage() {
  const [, navigate] = useLocation();
  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center p-6">
      <div className="mb-8 text-center">
        <button onClick={() => navigate("/")} className="font-serif text-3xl font-semibold text-primary hover:opacity-80 transition-opacity" data-testid="logo-link">
          MOTA
        </button>
        <p className="text-muted-foreground mt-2">Crea tu cuenta y empieza a planificar</p>
      </div>
      <SignUp
        routing="path"
        path="/sign-up"
        signInUrl="/sign-in"
        forceRedirectUrl="/dashboard"
      />
    </div>
  );
}
