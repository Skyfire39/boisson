import type { Metadata } from "next";
import { PageErreur } from "@/components/PageErreur";

export const metadata: Metadata = { title: "Page introuvable" };

export default function Introuvable() {
  return <PageErreur genre="introuvable" />;
}
