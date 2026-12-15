"use client";

// Dernier filet de sécurité (erreur dans la mise en page elle-même).
// Elle remplace tout le document : styles en ligne, sans dépendances.

export default function ErreurGlobale({ error, retry }: { error: unknown; retry: () => void }) {
  console.error(error);
  const bouton = {
    display: "block",
    width: "100%",
    minHeight: 50,
    marginTop: 10,
    border: 0,
    borderRadius: 14,
    fontSize: 17,
    fontWeight: 600,
    cursor: "pointer",
  } as const;
  return (
    <html lang="fr">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', system-ui, sans-serif",
          background: "Canvas",
          color: "CanvasText",
          colorScheme: "light dark",
          textAlign: "center",
          padding: 32,
        }}
      >
        <title>Erreur · Boissons</title>
        <div style={{ maxWidth: 320 }}>
          <h1 style={{ fontSize: 22, margin: "0 0 8px" }}>Un problème est survenu</h1>
          <p style={{ fontSize: 15, opacity: 0.65, margin: "0 0 20px" }}>
            L&apos;application n&apos;a pas pu s&apos;afficher. Vérifiez la connexion Internet puis réessayez.
          </p>
          <button type="button" onClick={() => retry()} style={{ ...bouton, background: "#007aff", color: "#fff" }}>
            Réessayer
          </button>
          {/* Rechargement complet voulu : la mise en page elle-même a échoué. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a
            href="/"
            style={{ ...bouton, lineHeight: "50px", textDecoration: "none", background: "rgba(118,118,128,0.15)", color: "#007aff" }}
          >
            Retour à l&apos;accueil
          </a>
        </div>
      </body>
    </html>
  );
}
