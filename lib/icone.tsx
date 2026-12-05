import { ImageResponse } from "next/og";

/** Icône de l'application (PWA, écran d'accueil iOS) générée au build. */
export function icone(taille: number, arrondi = true) {
  const s = taille / 512;
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "linear-gradient(160deg, #34a3ff 0%, #007aff 55%, #0051d5 100%)",
          borderRadius: arrondi ? 112 * s : 0,
        }}
      >
        <svg width={340 * s} height={340 * s} viewBox="0 0 100 100">
          {/* bouteille */}
          <path d="M44 6h12v14c0 3 8 7 8 16v40H36V36c0-9 8-13 8-16z" fill="#fff" />
          <rect x="36" y="46" width="28" height="14" fill="#ff9500" />
          {/* cageot */}
          <rect x="14" y="70" width="72" height="24" rx="5" fill="#fff" fillOpacity="0.92" />
          <rect x="22" y="77" width="12" height="10" rx="2" fill="#007aff" />
          <rect x="44" y="77" width="12" height="10" rx="2" fill="#007aff" />
          <rect x="66" y="77" width="12" height="10" rx="2" fill="#007aff" />
        </svg>
      </div>
    ),
    { width: taille, height: taille },
  );
}
