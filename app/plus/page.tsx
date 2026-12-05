"use client";

import { FileText, LogOut, Package, Settings, Undo2, User, Warehouse } from "lucide-react";
import { useRouter } from "next/navigation";
import { ecran } from "@/components/Garde";
import { LargeTitle, Row, Section } from "@/components/ui";
import { useSync } from "@/lib/hooks";
import { useActeur, useSession } from "@/lib/session";
import { modeEnLigne } from "@/lib/supabase";

export default ecran(PagePlus);

function PagePlus() {
  const acteur = useActeur();
  const { deconnexion } = useSession();
  const router = useRouter();
  const sync = useSync();
  return (
    <div className="pb-6">
      <LargeTitle title="Plus" />
      <Section>
        <Row icon={<User size={17} />} iconBg="#8e8e93" title={acteur.nom} subtitle={acteur.role === "admin" ? "Administrateur" : "Vendeur"} />
      </Section>
      <Section>
        <Row icon={<Undo2 size={17} />} iconBg="var(--orange)" title="Retour d'emballages" chevron onClick={() => router.push("/retour")} />
        <Row icon={<Package size={17} />} iconBg="var(--purple)" title="Produits" chevron onClick={() => router.push("/produits")} />
        <Row icon={<Warehouse size={17} />} iconBg="var(--orange)" title="Stock et approvisionnement" chevron onClick={() => router.push("/stock")} />
        <Row icon={<FileText size={17} />} iconBg="var(--blue)" title="Documents" chevron onClick={() => router.push("/documents")} />
        {acteur.role === "admin" && <Row icon={<Settings size={17} />} iconBg="#8e8e93" title="Paramètres" chevron onClick={() => router.push("/parametres")} />}
      </Section>
      <Section footer={modeEnLigne ? `${sync.enAttente} opération(s) en attente d'envoi${sync.derniere ? ` · dernière synchro ${new Date(sync.derniere).toLocaleTimeString("fr-FR")}` : ""}` : "Mode local : les données sont enregistrées sur cet appareil."}>
        <Row icon={<LogOut size={17} />} iconBg="var(--red)" title="Se déconnecter" destructive onClick={() => void deconnexion()} />
      </Section>
    </div>
  );
}
