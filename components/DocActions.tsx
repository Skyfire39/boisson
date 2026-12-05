"use client";

import { Download, Printer, Share2 } from "lucide-react";
import { useState } from "react";
import { imprimer, partager, telecharger, type FormatPdf } from "@/lib/pdf";
import { Segmented, toast } from "./ui";

/** Télécharger / imprimer / partager un document en A4 ou en ticket 80 mm. */
export function DocActions({
  generer, nomFichier, texte, telephone, ticketSeulement,
}: {
  generer: (f: FormatPdf) => Promise<Blob>;
  nomFichier: string;
  texte: string;
  telephone?: string;
  ticketSeulement?: boolean;
}) {
  const [format, setFormat] = useState<FormatPdf>("a4");
  const [busy, setBusy] = useState(false);
  const f: FormatPdf = ticketSeulement ? "ticket" : format;
  const nom = `${nomFichier}${f === "ticket" ? "-ticket" : ""}.pdf`;

  const run = async (action: (b: Blob) => unknown) => {
    setBusy(true);
    try {
      await action(await generer(f));
    } catch (e) {
      toast.err(e instanceof Error ? e.message : "Erreur PDF");
    } finally {
      setBusy(false);
    }
  };

  const btn = "pressable flex min-h-[64px] flex-1 flex-col items-center justify-center gap-1 rounded-xl bg-card text-[13px] font-medium text-blue shadow-card disabled:opacity-40";
  return (
    <div className="space-y-3">
      {!ticketSeulement && (
        <Segmented
          value={format}
          onChange={setFormat}
          options={[
            { value: "a4", label: "Format A4" },
            { value: "ticket", label: "Ticket 80 mm" },
          ]}
        />
      )}
      <div className="flex gap-2.5">
        <button disabled={busy} className={btn} onClick={() => run((b) => telecharger(b, nom))}>
          <Download size={22} /> Télécharger
        </button>
        <button disabled={busy} className={btn} onClick={() => run((b) => imprimer(b))}>
          <Printer size={22} /> Imprimer
        </button>
        <button disabled={busy} className={btn} onClick={() => run((b) => partager(b, nom, texte, telephone))}>
          <Share2 size={22} /> Partager
        </button>
      </div>
    </div>
  );
}
