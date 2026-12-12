"use client";

import { useState } from "react";
import { ActionForm, TextField, Button } from "@/components/ui";
import { createClient } from "@/lib/supabase/client";
import { requestPasswordReset, signIn, signUp } from "./actions";

/** Botão principal mais alto nesta tela; as cores seguem o azul primário do tema. */
const THEMED = {
  "--md-filled-button-container-height": "48px",
  "--md-filled-button-label-text-size": "16px",
} as React.CSSProperties;

export function LoginForm({
  configError,
  initialMode = "entrar",
}: {
  configError: boolean;
  initialMode?: "entrar" | "criar";
}) {
  const [mode, setMode] = useState<"entrar" | "criar" | "recuperar">(initialMode);
  const [googlePending, setGooglePending] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);

  async function handleGoogleLogin() {
    setGoogleError(null);
    setGooglePending(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (error) {
        setGoogleError(
          /not enabled|unsupported provider/i.test(error.message)
            ? "O login com Google ainda não está ativado no Supabase."
            : "Não foi possível conectar com o Google. Tente novamente.",
        );
        setGooglePending(false);
      }
    } catch {
      setGoogleError("Não foi possível conectar com o Google. Tente novamente.");
      setGooglePending(false);
    }
  }

  if (configError) {
    return (
      <div role="alert" className="rounded-md bg-error-container p-4 text-on-error-container type-body-medium">
        Variáveis <code>NEXT_PUBLIC_SUPABASE_URL</code> e <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> não
        configuradas. Veja o README.
      </div>
    );
  }

  if (mode === "recuperar") {
    return (
      <div className="flex flex-col gap-5" style={THEMED}>
        <div>
          <p lang="fr" className="text-[14px] font-semibold text-[#D52B1E]">
            Pas de souci !
          </p>
          <h2 className="mt-1 text-[26px] leading-8 font-semibold tracking-tight">Recuperar senha</h2>
          <p className="mt-1 text-on-surface-variant type-body-medium">
            Informe o e-mail da conta. Enviaremos um link para você criar uma nova senha.
          </p>
        </div>
        <div className="[&_md-filled-button]:w-full">
          <ActionForm key={mode} action={requestPasswordReset} submitLabel="Enviar link" pendingLabel="Enviando…">
            <TextField name="email" label="E-mail" type="email" required />
          </ActionForm>
        </div>
        <div className="flex justify-center border-t border-outline-variant pt-4">
          <Button variant="text" icon="arrow_back" onClick={() => setMode("entrar")}>
            Voltar para o login
          </Button>
        </div>
      </div>
    );
  }

  const signup = mode === "criar";

  return (
    <div className="flex flex-col gap-5" style={THEMED}>
      <div>
        <p lang="fr" className="text-[14px] font-semibold text-[#D52B1E]">
          {signup ? "Bienvenue !" : "Bon retour !"}
        </p>
        <h2 className="mt-1 text-[26px] leading-8 font-semibold tracking-tight">
          {signup ? "Crie sua conta" : "Acesse sua conta"}
        </h2>
        <p className="mt-1 text-on-surface-variant type-body-medium">
          {signup
            ? "No primeiro acesso, você escolhe as datas do seu plano."
            : "Continue de onde parou no seu plano de estudos."}
        </p>
      </div>
      {/* O botão de enviar ocupa a largura toda nesta tela. */}
      <button
        type="button"
        onClick={handleGoogleLogin}
        disabled={googlePending}
        className="flex h-12 w-full cursor-pointer items-center justify-center gap-3 rounded-full border border-outline bg-surface-container-lowest px-5 text-on-surface type-label-large transition-colors hover:bg-surface-container-low focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60"
      >
        <GoogleLogo />
        {googlePending ? "Conectando ao Google…" : "Continuar com o Google"}
      </button>

      {googleError && (
        <p role="alert" className="-mt-2 rounded-md bg-error-container px-3 py-2 text-on-error-container type-body-medium">
          {googleError}
        </p>
      )}

      <div className="flex items-center gap-3">
        <span className="h-px flex-1 bg-outline-variant" />
        <span className="text-on-surface-variant type-label-medium">ou</span>
        <span className="h-px flex-1 bg-outline-variant" />
      </div>

      <div className="[&_md-filled-button]:w-full">
        <ActionForm key={mode} action={signup ? signUp : signIn} submitLabel={signup ? "Criar conta" : "Entrar"}
          pendingLabel={signup ? "Criando conta…" : "Entrando…"}>
          <TextField name="email" label="E-mail" type="email" required />
          <TextField name="password" label="Senha" type="password" required supporting="Mínimo de 6 caracteres" />
        </ActionForm>
      </div>
      {!signup && (
        <div className="-mt-3 flex justify-center">
          <Button variant="text" onClick={() => setMode("recuperar")}>
            Esqueci minha senha
          </Button>
        </div>
      )}
      <div className="flex items-center justify-center gap-1 border-t border-outline-variant pt-4">
        <span className="text-on-surface-variant type-body-medium">
          {signup ? "Já tem conta?" : "Ainda não tem conta?"}
        </span>
        <Button variant="text" onClick={() => setMode(signup ? "entrar" : "criar")}>
          {signup ? "Entrar" : "Criar conta"}
        </Button>
      </div>
    </div>
  );
}

function GoogleLogo() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.1.74-2.51 1.18-4.22 1.18-3.24 0-5.99-2.19-6.97-5.13H1.03v3.14C3.04 21.18 7.2 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.03 14.04c-.25-.74-.39-1.53-.39-2.34s.14-1.6.39-2.34V6.22H1.03A11.98 11.98 0 0 0 0 11.7c0 1.93.46 3.76 1.03 5.48l4-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.8 0 3.41.62 4.68 1.83l3.51-3.51C18.07 1.19 15.3 0 12 0 7.2 0 3.04 2.82 1.03 6.22l4 3.14C6.01 6.94 8.76 4.75 12 4.75Z"
      />
    </svg>
  );
}
