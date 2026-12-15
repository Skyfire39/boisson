import type { Metadata } from "next";
import { PageErreur } from "@/components/PageErreur";

export const metadata: Metadata = { title: "Hors ligne" };

/** Servie par le service worker quand une page n'est pas en cache et que le réseau est coupé. */
export default function HorsLigne() {
  return <PageErreur genre="hors-ligne" />;
}
