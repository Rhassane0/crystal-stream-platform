"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { MemberLoader } from "@/components/member-loader";
import { PublicHome } from "@/components/public-home";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

type HomeState = "checking" | "public";

export function HomeGateway() {
  const router = useRouter();
  const [state, setState] = useState<HomeState>("checking");
  const [loaderComplete, setLoaderComplete] = useState(false);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();

    void supabase.auth.getSession().then(({ data }) => {
      if (data.session) {
        router.replace("/dashboard");
        return;
      }
      setState("public");
    });

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        if (session) router.replace("/dashboard");
      },
    );

    return () => listener.subscription.unsubscribe();
  }, [router]);

  if (!loaderComplete) {
    return <MemberLoader onComplete={() => setLoaderComplete(true)} />;
  }

  if (state === "checking") {
    return (
      <main className="home-session-loader" aria-label="Checking your account">
        <span />
        <strong>CRYSTAL</strong>
        <small>STREAM</small>
      </main>
    );
  }

  return <PublicHome />;
}
