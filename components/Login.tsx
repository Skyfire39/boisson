"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { Delete, Lock, User } from "lucide-react";
import { useState } from "react";
import { db } from "@/lib/db";
import { useSession } from "@/lib/session";
import { modeEnLigne } from "@/lib/supabase";
import { Button, Field, Section, cx } from "./ui";

export function Login() {
  return (
    <div className="flex min-h-dvh items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center">
          <div className="mb-3 flex h-16 w-16 items-center justify-center rounded-[18px] bg-blue text-white shadow-lg">
            <Lock size={30} />
          </div>
          <h1 className="text-[28px] font-bold">Connexion</h1>
        </div>
        {modeEnLigne ? <LoginEnLigne /> : <LoginLocal />}
      </div>
    </div>
  );
}

function LoginEnLigne() {
  const { connexionEnLigne } = useSession();
  const [email, setEmail] = useState("");
  const [mdp, setMdp] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setErr(await connexionEnLigne(email, mdp));
        setBusy(false);
      }}
    >
      <Section className="!mx-0">
        <Field label="E-mail" value={email} onChange={setEmail} type="email" inputMode="email" placeholder="nom@exemple.mg" />
        <Field label="Mot de passe" value={mdp} onChange={setMdp} type="password" />
      </Section>
      {err && <p className="mb-3 text-center text-[15px] text-red">{err}</p>}
      <Button type="submit" full size="lg" disabled={busy || !email || !mdp}>
        {busy ? "Connexion…" : "Se connecter"}
      </Button>
    </form>
  );
}

function LoginLocal() {
  const { connexionLocale } = useSession();
  const users = useLiveQuery(() => db.utilisateurs.filter((u) => u.actif).toArray(), []) ?? [];
  const [choisi, setChoisi] = useState<string | null>(null);
  const [pin, setPin] = useState("");
  const [err, setErr] = useState(false);

  const taper = async (c: string) => {
    if (!choisi) return;
    const p = (pin + c).slice(0, 4);
    setPin(p);
    setErr(false);
    if (p.length === 4) {
      const ok = await connexionLocale(choisi, p);
      if (!ok) {
        setErr(true);
        navigator.vibrate?.([30, 40, 30]);
        setTimeout(() => setPin(""), 350);
      }
    }
  };

  if (!choisi) {
    return (
      <>
        <Section title="Qui êtes-vous ?" className="!mx-0" footer="Démo : Gérant = 1234, Vendeur = 0000. Modifiez les codes dans Paramètres.">
          {users.map((u) => (
            <button key={u.id} onClick={() => setChoisi(u.id)} className="row-press flex min-h-[56px] w-full items-center gap-3 border-b border-sep px-4 text-left last:border-0">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-fill text-label-2"><User size={20} /></span>
              <span className="flex-1">
                <span className="block text-[17px]">{u.nom}</span>
                <span className="block text-[13px] text-label-2">{u.role === "admin" ? "Administrateur" : "Vendeur"}</span>
              </span>
            </button>
          ))}
        </Section>
      </>
    );
  }

  const nom = users.find((u) => u.id === choisi)?.nom;
  return (
    <div className="flex flex-col items-center">
      <p className="mb-4 text-[17px]">Code de {nom}</p>
      <div className={cx("mb-8 flex gap-4", err && "animate-[pop_200ms]")}>
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={cx("h-3.5 w-3.5 rounded-full border-2", err ? "border-red bg-red" : i < pin.length ? "border-label bg-label" : "border-label-2")} />
        ))}
      </div>
      <div className="grid grid-cols-3 gap-4">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((c) => (
          <button key={c} onClick={() => void taper(c)} className="pressable h-[76px] w-[76px] rounded-full bg-fill text-[32px] font-normal">
            {c}
          </button>
        ))}
        <button onClick={() => { setChoisi(null); setPin(""); }} className="h-[76px] w-[76px] text-[15px] text-blue">Retour</button>
        <button onClick={() => void taper("0")} className="pressable h-[76px] w-[76px] rounded-full bg-fill text-[32px]">0</button>
        <button onClick={() => setPin(pin.slice(0, -1))} aria-label="Effacer" className="flex h-[76px] w-[76px] items-center justify-center text-label-2"><Delete size={26} /></button>
      </div>
    </div>
  );
}
