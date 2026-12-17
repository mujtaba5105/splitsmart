"use client";

import { useEffect, useRef } from "react";

interface GoogleIdentity {
  accounts: { id: { initialize: (o: { client_id: string; callback: (r: { credential: string }) => void }) => void; renderButton: (el: HTMLElement, o: Record<string, unknown>) => void } };
}

/** Renders Google's own sign-in button when NEXT_PUBLIC_GOOGLE_CLIENT_ID is set; otherwise renders nothing. */
export function GoogleButton({ onToken }: { onToken: (idToken: string) => void }) {
  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!clientId) return;
    const init = () => {
      const google = (window as unknown as { google?: GoogleIdentity }).google;
      if (!google || !ref.current) return;
      google.accounts.id.initialize({ client_id: clientId, callback: (r) => onToken(r.credential) });
      google.accounts.id.renderButton(ref.current, { theme: "outline", size: "large", text: "continue_with", width: 320 });
    };
    if ((window as unknown as { google?: unknown }).google) return init();
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.onload = init;
    document.head.appendChild(script);
  }, [clientId, onToken]);

  return clientId ? <div ref={ref} className="min-h-11" /> : null;
}
