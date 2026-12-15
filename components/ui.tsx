"use client";

// Composants façon iOS : listes groupées, steppers, segmented control, bottom sheets…

import { ChevronRight, Minus, Plus, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

// ---------- En-tête de page ----------
export function LargeTitle({ title, subtitle, right }: { title: string; subtitle?: ReactNode; right?: ReactNode }) {
  return (
    <header className="flex items-end justify-between gap-3 px-4 pt-3 pb-2 md:px-0">
      <div className="min-w-0">
        <h1 className="large-title truncate">{title}</h1>
        {subtitle && <p className="text-[15px] text-label-2">{subtitle}</p>}
      </div>
      {right && <div className="flex shrink-0 items-center gap-2 pb-1">{right}</div>}
    </header>
  );
}

// ---------- Listes groupées (inset grouped) ----------
export function Section({
  title, footer, children, className, action,
}: { title?: ReactNode; footer?: ReactNode; children: ReactNode; className?: string; action?: ReactNode }) {
  return (
    <section className={cx("mx-4 mb-6 md:mx-0", className)}>
      {(title || action) && (
        <div className="flex items-end justify-between px-4 pb-1.5">
          <h2 className="text-[13px] uppercase tracking-[-0.08px] text-label-2">{title}</h2>
          {action}
        </div>
      )}
      <div className="overflow-hidden rounded-xl bg-card shadow-card">{children}</div>
      {footer && <p className="px-4 pt-1.5 text-[13px] text-label-2">{footer}</p>}
    </section>
  );
}

export function Row({
  icon, iconBg, title, subtitle, value, onClick, chevron, children, className, destructive,
}: {
  icon?: ReactNode; iconBg?: string; title?: ReactNode; subtitle?: ReactNode; value?: ReactNode;
  onClick?: () => void; chevron?: boolean; children?: ReactNode; className?: string; destructive?: boolean;
}) {
  const Comp = onClick ? "button" : "div";
  return (
    <Comp
      onClick={onClick}
      className={cx(
        "group flex min-h-[44px] w-full items-center gap-3 pl-4 text-left",
        onClick && "row-press cursor-pointer transition-colors",
        className,
      )}
    >
      {icon && (
        <span
          className="flex h-[29px] w-[29px] shrink-0 items-center justify-center rounded-[7px] text-white"
          style={{ background: iconBg ?? "var(--blue)" }}
        >
          {icon}
        </span>
      )}
      <div className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2 border-b border-sep py-2.5 pr-4 group-last:border-b-0">
        <div className="min-w-0 flex-1">
          {title && <div className={cx("truncate", destructive && "text-red")}>{title}</div>}
          {subtitle && <div className="truncate text-[13px] text-label-2">{subtitle}</div>}
          {children}
        </div>
        {value !== undefined && <div className="shrink-0 text-right text-label-2 tabular">{value}</div>}
        {chevron && <ChevronRight size={18} className="shrink-0 text-label-3" />}
      </div>
    </Comp>
  );
}

// ---------- Boutons ----------
export function Button({
  children, onClick, variant = "filled", color = "blue", size = "md", disabled, className, type = "button", full,
}: {
  children: ReactNode; onClick?: () => void; variant?: "filled" | "tinted" | "plain" | "gray";
  color?: "blue" | "green" | "red" | "orange"; size?: "sm" | "md" | "lg"; disabled?: boolean;
  className?: string; type?: "button" | "submit"; full?: boolean;
}) {
  const c = `var(--${color})`;
  const style =
    variant === "filled"
      ? { background: c, color: "#fff" }
      : variant === "tinted"
        ? { background: `color-mix(in srgb, ${c} 15%, transparent)`, color: c }
        : variant === "gray"
          ? { background: "var(--fill)", color: c }
          : { color: c };
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      style={style}
      className={cx(
        "pressable inline-flex items-center justify-center gap-1.5 font-semibold disabled:opacity-40",
        size === "sm" && "min-h-[34px] rounded-full px-3.5 text-[15px]",
        size === "md" && "min-h-[44px] rounded-xl px-4 text-[17px]",
        size === "lg" && "min-h-[52px] rounded-[14px] px-5 text-[17px]",
        full && "w-full",
        className,
      )}
    >
      {children}
    </button>
  );
}

export function IconButton({ children, onClick, label, className }: { children: ReactNode; onClick?: () => void; label: string; className?: string }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      className={cx("pressable flex h-11 w-11 items-center justify-center rounded-full text-blue", className)}
    >
      {children}
    </button>
  );
}

// ---------- Stepper (+ / −) grands boutons ----------
export function Stepper({
  value, onChange, min = 0, max = 9999, size = "md", step = 1,
}: { value: number; onChange: (v: number) => void; min?: number; max?: number; size?: "md" | "lg"; step?: number }) {
  const big = size === "lg";
  const btn = cx(
    "pressable flex items-center justify-center rounded-full bg-fill text-blue disabled:opacity-30",
    big ? "h-11 w-11" : "h-9 w-9",
  );
  return (
    <div className="flex items-center gap-1.5">
      <button aria-label="Moins" className={btn} disabled={value <= min} onClick={() => onChange(Math.max(min, value - step))}>
        <Minus size={big ? 22 : 18} strokeWidth={2.5} />
      </button>
      <input
        inputMode="numeric"
        className={cx("tabular rounded-lg bg-transparent text-center font-semibold outline-none focus:bg-fill", big ? "w-12 text-[20px]" : "w-10 text-[17px]")}
        value={value}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          const n = parseInt(e.target.value.replace(/\D/g, "") || "0", 10);
          onChange(Math.min(max, Math.max(min, n)));
        }}
      />
      <button aria-label="Plus" className={btn} disabled={value >= max} onClick={() => onChange(Math.min(max, value + step))}>
        <Plus size={big ? 22 : 18} strokeWidth={2.5} />
      </button>
    </div>
  );
}

// ---------- Segmented control ----------
export function Segmented<T extends string>({
  options, value, onChange, className,
}: { options: { value: T; label: ReactNode }[]; value: T; onChange: (v: T) => void; className?: string }) {
  return (
    <div className={cx("flex rounded-[9px] bg-fill p-0.5", className)} role="tablist">
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={o.value === value}
          onClick={() => onChange(o.value)}
          className={cx(
            "min-h-[32px] flex-1 rounded-[7px] px-2 text-[13px] font-medium transition-all",
            o.value === value ? "bg-card shadow-[0_3px_8px_rgba(0,0,0,0.12),0_3px_1px_rgba(0,0,0,0.04)] dark:bg-fill-2" : "text-label",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

// ---------- Bottom sheet ----------
export function Sheet({
  open, onClose, title, children, footer, large,
}: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; large?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center" role="dialog" aria-modal="true">
      <div className="anim-fade absolute inset-0 bg-black/40" onClick={onClose} />
      <div
        className={cx(
          "anim-sheet relative flex w-full flex-col rounded-t-[14px] bg-bg md:anim-pop md:max-w-lg md:rounded-[14px]",
          large ? "h-[92dvh] md:h-[85dvh]" : "max-h-[92dvh] md:max-h-[85dvh]",
        )}
      >
        <div className="mx-auto mt-1.5 h-[5px] w-9 rounded-full bg-label-3 md:hidden" />
        <div className="flex items-center justify-between px-4 pt-2 pb-2">
          <h2 className="text-[17px] font-semibold">{title}</h2>
          <button onClick={onClose} aria-label="Fermer" className="pressable flex h-8 w-8 items-center justify-center rounded-full bg-fill text-label-2">
            <X size={16} strokeWidth={2.5} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto pt-2">{children}</div>
        {footer && <div className="safe-bottom border-t border-sep bg-card/60 px-4 pt-3 pb-3">{footer}</div>}
      </div>
    </div>
  );
}

// ---------- Champs de formulaire ----------
export function Field({
  label, value, onChange, type = "text", placeholder, inputMode, suffix, disabled,
}: {
  label: string; value: string | number; onChange: (v: string) => void; type?: string; placeholder?: string;
  inputMode?: "numeric" | "tel" | "text" | "email" | "decimal"; suffix?: string; disabled?: boolean;
}) {
  return (
    <label className="group flex min-h-[44px] items-center gap-3 pl-4">
      <span className="flex min-h-[44px] w-full items-center gap-3 border-b border-sep pr-4 group-last:border-b-0">
        <span className="w-[38%] shrink-0 text-[17px]">{label}</span>
        <input
          className="min-w-0 flex-1 bg-transparent py-2.5 text-right text-label outline-none placeholder:text-label-3 disabled:text-label-2"
          value={value}
          type={type}
          placeholder={placeholder}
          inputMode={inputMode}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
        />
        {suffix && <span className="text-label-2">{suffix}</span>}
      </span>
    </label>
  );
}

export function MoneyField(props: { label: string; value: number; onChange: (v: number) => void; disabled?: boolean }) {
  return (
    <Field
      label={props.label}
      value={props.value ? props.value.toLocaleString("fr-FR").replace(/ /g, " ") : ""}
      placeholder="0"
      inputMode="numeric"
      suffix="Ar"
      disabled={props.disabled}
      onChange={(v) => props.onChange(parseInt(v.replace(/\D/g, "") || "0", 10))}
    />
  );
}

export function SelectField<T extends string>({
  label, value, onChange, options,
}: { label: string; value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <label className="group flex min-h-[44px] items-center pl-4">
      <span className="flex min-h-[44px] w-full items-center gap-3 border-b border-sep pr-4 group-last:border-b-0">
        <span className="flex-1">{label}</span>
        <select
          className="max-w-[60%] bg-transparent text-right text-label-2 outline-none"
          value={value}
          onChange={(e) => onChange(e.target.value as T)}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      </span>
    </label>
  );
}

export function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="group flex min-h-[44px] cursor-pointer items-center pl-4">
      <span className="flex min-h-[44px] w-full items-center gap-3 border-b border-sep pr-4 group-last:border-b-0">
        <span className="flex-1">{label}</span>
        <button
          role="switch"
          aria-checked={checked}
          onClick={() => onChange(!checked)}
          className={cx("relative h-[31px] w-[51px] rounded-full transition-colors", checked ? "bg-green" : "bg-fill-2")}
        >
          <span className={cx("absolute top-[2px] h-[27px] w-[27px] rounded-full bg-white shadow transition-all", checked ? "left-[22px]" : "left-[2px]")} />
        </button>
      </span>
    </label>
  );
}

export function SearchBar({ value, onChange, placeholder = "Rechercher" }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div className="mx-4 mb-3 flex h-9 items-center gap-1.5 rounded-[10px] bg-fill px-2 md:mx-0">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="text-label-2"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
      <input
        className="flex-1 bg-transparent text-[17px] outline-none placeholder:text-label-2"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {value && (
        <button onClick={() => onChange("")} aria-label="Effacer" className="flex h-5 w-5 items-center justify-center rounded-full bg-label-3 text-card">
          <X size={12} strokeWidth={3} />
        </button>
      )}
    </div>
  );
}

export function Badge({ children, color = "blue" }: { children: ReactNode; color?: "blue" | "green" | "red" | "orange" | "gray" }) {
  const c = color === "gray" ? "var(--label-2)" : `var(--${color})`;
  return (
    <span
      className="inline-flex items-center rounded-full px-2 py-0.5 text-[12px] font-semibold"
      style={{ color: c, background: `color-mix(in srgb, ${c} 14%, transparent)` }}
    >
      {children}
    </span>
  );
}

export function Empty({ icon, title, text, action }: { icon: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-8 py-12 text-center">
      <div className="mb-3 text-label-3">{icon}</div>
      <p className="text-[17px] font-semibold">{title}</p>
      {text && <p className="mt-1 text-[15px] text-label-2">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

// ---------- Toast (retour visuel) ----------
type ToastMsg = { id: number; text: string; tone: "ok" | "err" };
let pousser: ((t: Omit<ToastMsg, "id">) => void) | null = null;
export const toast = {
  ok: (text: string) => pousser?.({ text, tone: "ok" }),
  err: (text: string) => pousser?.({ text, tone: "err" }),
};

export function Toaster() {
  const [items, setItems] = useState<ToastMsg[]>([]);
  const n = useRef(0);
  useEffect(() => {
    pousser = (t) => {
      const id = ++n.current;
      setItems((x) => [...x, { ...t, id }]);
      if (t.tone === "ok" && "vibrate" in navigator) navigator.vibrate?.(15);
      setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), 3200);
    };
    return () => {
      pousser = null;
    };
  }, []);
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[60] flex flex-col items-center gap-2 pt-[max(env(safe-area-inset-top),12px)]">
      {items.map((t) => (
        <div
          key={t.id}
          className="anim-pop glass pointer-events-auto flex max-w-[92vw] items-center gap-2 rounded-full px-4 py-2.5 text-[15px] font-medium shadow-lg"
          style={{ color: t.tone === "ok" ? "var(--label)" : "var(--red)" }}
          role="status"
        >
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: t.tone === "ok" ? "var(--green)" : "var(--red)" }} />
          {t.text}
        </div>
      ))}
    </div>
  );
}

/** Confirmation façon alerte iOS (retourne une promesse). */
let demander: ((q: { titre: string; texte: string; ok: string; danger?: boolean }) => Promise<boolean>) | null = null;
export const confirmer = (titre: string, texte: string, ok = "Confirmer", danger = false) =>
  demander ? demander({ titre, texte, ok, danger }) : Promise.resolve(window.confirm(`${titre}\n\n${texte}`));

export function ConfirmHost() {
  const [q, setQ] = useState<{ titre: string; texte: string; ok: string; danger?: boolean; resolve: (v: boolean) => void } | null>(null);
  useEffect(() => {
    demander = (x) => new Promise((resolve) => setQ({ ...x, resolve }));
    return () => {
      demander = null;
    };
  }, []);
  if (!q) return null;
  const fin = (v: boolean) => {
    q.resolve(v);
    setQ(null);
  };
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-8 anim-fade" role="alertdialog">
      <div className="anim-pop glass w-full max-w-[290px] overflow-hidden rounded-[14px] text-center">
        <div className="px-4 pt-5 pb-4">
          <p className="text-[17px] font-semibold">{q.titre}</p>
          <p className="mt-1 whitespace-pre-line text-[13px] leading-snug">{q.texte}</p>
        </div>
        <div className="grid grid-cols-2 border-t border-sep">
          <button className="min-h-[44px] border-r border-sep text-[17px] text-blue row-press" onClick={() => fin(false)}>Annuler</button>
          <button className={cx("min-h-[44px] text-[17px] font-semibold row-press", q.danger ? "text-red" : "text-blue")} onClick={() => fin(true)}>{q.ok}</button>
        </div>
      </div>
    </div>
  );
}
