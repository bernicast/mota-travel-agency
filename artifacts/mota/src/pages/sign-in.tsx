import { SignIn } from "@clerk/react";
import { useLocation } from "wouter";

export default function SignInPage() {
  const [, navigate] = useLocation();
  return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center p-6">
      <div className="mb-8 text-center">
        <button onClick={() => navigate("/")} className="font-serif text-3xl font-semibold text-primary hover:opacity-80 transition-opacity" data-testid="logo-link">
          MOTA
        </button>
        <p className="text-muted-foreground mt-2">Tu agencia de viajes personal</p>
      </div>
      <SignIn
        routing="path"
        path="/sign-in"
        signUpUrl="/sign-up"
        forceRedirectUrl="/dashboard"
      />
    </div>
  );
}
