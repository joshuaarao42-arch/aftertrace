"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { forwardRef, useEffect, useId, useRef } from "react";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");
export { cx };

// --- Buttons ---------------------------------------------------------------------------

type Variant = "primary" | "secondary" | "ghost" | "danger";
const btnBase =
  "inline-flex h-[34px] shrink-0 items-center justify-center gap-1.5 rounded-[8px] px-3 text-[13.5px] font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-50";
const btnVariants: Record<Variant, string> = {
  primary: "bg-primary text-white hover:bg-primary-hover",
  secondary: "border border-border bg-surface text-ink hover:bg-surface-2",
  ghost: "text-ink hover:bg-surface-2",
  danger: "border border-negative/40 bg-surface text-negative-ink hover:bg-negative-soft",
};

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  loading?: boolean;
  size?: "sm" | "md";
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", loading, size = "md", className, children, disabled, type = "button", ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cx(btnBase, btnVariants[variant], size === "sm" && "h-[28px] px-2.5 text-[12.5px]", className)}
      {...rest}
    >
      {loading && <Spinner className={variant === "primary" ? "border-white/40 border-t-white" : ""} />}
      {children}
    </button>
  );
});

export function ButtonLink({ href, variant = "secondary", className, children, size = "md", ...rest }:
  { href: string; variant?: Variant; className?: string; children: React.ReactNode; size?: "sm" | "md" } & Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href">) {
  return (
    <Link href={href} className={cx(btnBase, btnVariants[variant], size === "sm" && "h-[28px] px-2.5 text-[12.5px]", className)} {...rest}>
      {children}
    </Link>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <span aria-hidden className={cx("inline-block size-3.5 animate-spin rounded-full border-2 border-border border-t-primary", className)} />;
}

// --- Layout primitives -------------------------------------------------------------------

export function Panel({ title, actions, children, className, bodyClassName, id }:
  { title?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; className?: string; bodyClassName?: string; id?: string }) {
  return (
    <section id={id} className={cx("rounded-[10px] border border-border bg-surface", className)} aria-labelledby={title && id ? `${id}-title` : undefined}>
      {(title || actions) && (
        <header className="flex min-h-[44px] flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2">
          {title && <h2 id={id ? `${id}-title` : undefined} className="text-[13px] font-semibold tracking-[-0.005em]">{title}</h2>}
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cx("p-4", bodyClassName)}>{children}</div>
    </section>
  );
}

export function PageHeader({ title, description, actions, eyebrow }:
  { title: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode; eyebrow?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {eyebrow && <div className="mb-1 text-[12px] text-muted">{eyebrow}</div>}
        <h1 className="text-[20px] font-semibold tracking-[-0.015em]">{title}</h1>
        {description && <p className="mt-1 max-w-[680px] text-[13.5px] text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="rounded-[10px] border border-dashed border-border bg-surface px-5 py-8 text-center">
      <p className="text-[14px] font-semibold">{title}</p>
      {children && <div className="mx-auto mt-1 max-w-[460px] text-[13px] text-muted">{children}</div>}
      {action && <div className="mt-4 flex justify-center gap-2">{action}</div>}
    </div>
  );
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <div role="status" className="flex items-center gap-2 py-10 text-[13px] text-muted justify-center">
      <Spinner /> {label}
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-negative/40 bg-negative-soft px-4 py-3 text-[13px] text-negative-ink">
      <span><strong className="font-semibold">Error:</strong> {message}</span>
      {onRetry && <Button size="sm" onClick={onRetry}>Try again</Button>}
    </div>
  );
}

export function Notice({ tone = "info", title, children }: { tone?: "info" | "warning" | "critical" | "positive"; title?: string; children: React.ReactNode }) {
  const tones = {
    info: "border-primary/30 bg-primary-soft text-ink",
    warning: "border-warning/40 bg-warning-soft text-ink",
    critical: "border-negative/40 bg-negative-soft text-ink",
    positive: "border-positive/40 bg-positive-soft text-ink",
  };
  const icon = { info: "i", warning: "!", critical: "!", positive: "✓" };
  const iconTone = { info: "bg-primary", warning: "bg-warning", critical: "bg-negative", positive: "bg-positive" };
  return (
    <div role={tone === "critical" ? "alert" : undefined} className={cx("flex gap-2.5 rounded-[10px] border px-3.5 py-2.5 text-[13px]", tones[tone])}>
      <span aria-hidden className={cx("mt-[2px] inline-flex size-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white", iconTone[tone])}>{icon[tone]}</span>
      <div className="min-w-0">
        {title && <p className="font-semibold">{title}</p>}
        <div className={title ? "text-muted" : ""}>{children}</div>
      </div>
    </div>
  );
}

// --- Badges ------------------------------------------------------------------------------

export type Tone = "neutral" | "primary" | "positive" | "warning" | "critical";
const badgeTone: Record<Tone, string> = {
  neutral: "bg-surface-2 text-ink border-border",
  primary: "bg-primary-soft text-primary-hover border-primary/25",
  positive: "bg-positive-soft text-positive-ink border-positive/40",
  warning: "bg-warning-soft text-warning-ink border-warning/40",
  critical: "bg-negative-soft text-negative-ink border-negative/40",
};

export function Badge({ tone = "neutral", children, className, title }: { tone?: Tone; children: React.ReactNode; className?: string; title?: string }) {
  return (
    <span title={title} className={cx("inline-flex h-[20px] items-center gap-1 rounded-[4px] border px-1.5 text-[11.5px] font-medium whitespace-nowrap", badgeTone[tone], className)}>
      {children}
    </span>
  );
}

export function Dot({ tone }: { tone: Tone }) {
  const c = { neutral: "bg-muted", primary: "bg-primary", positive: "bg-positive", warning: "bg-warning", critical: "bg-negative" }[tone];
  return <span aria-hidden className={cx("inline-block size-2 rounded-full", c)} />;
}

// --- Forms -------------------------------------------------------------------------------

export function Field({ label, hint, error, children, htmlFor, className }:
  { label: React.ReactNode; hint?: React.ReactNode; error?: string | null; children: React.ReactNode; htmlFor?: string; className?: string }) {
  return (
    <div className={cx("min-w-0", className)}>
      <label htmlFor={htmlFor} className="mb-1 block text-[12.5px] font-medium text-ink">{label}</label>
      {children}
      {error ? (
        <p id={htmlFor ? `${htmlFor}-error` : undefined} className="mt-1 text-[12px] text-negative-ink">{error}</p>
      ) : hint ? (
        <p className="mt-1 text-[12px] text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

/** Numeric input that keeps the raw text while typing and reports parsed numbers (or null when empty). */
export function NumberInput({ value, onChange, id, allowEmpty = false, min, max, step, integer, className, disabled, ariaLabel, invalid }:
  { value: number | null; onChange: (v: number | null) => void; id?: string; allowEmpty?: boolean; min?: number; max?: number; step?: number; integer?: boolean; className?: string; disabled?: boolean; ariaLabel?: string; invalid?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  const autoId = useId();
  const inputId = id || autoId;
  useEffect(() => {
    const el = ref.current;
    if (!el || document.activeElement === el) return;
    el.value = value === null || value === undefined ? "" : String(value);
  }, [value]);
  return (
    <input
      ref={ref}
      id={inputId}
      type="text"
      inputMode="decimal"
      aria-label={ariaLabel}
      disabled={disabled}
      defaultValue={value === null || value === undefined ? "" : String(value)}
      aria-invalid={invalid || undefined}
      className={cx("ctl num", className)}
      onChange={(e) => {
        const raw = e.target.value.trim().replace(/,/g, "");
        if (raw === "") {
          if (allowEmpty) onChange(null);
          return;
        }
        let n = Number(raw);
        if (!Number.isFinite(n)) return;
        if (integer) n = Math.trunc(n);
        onChange(n);
      }}
      onBlur={(e) => {
        let raw = e.target.value.trim().replace(/,/g, "");
        let n = raw === "" ? null : Number(raw);
        if (n !== null && !Number.isFinite(n)) n = value;
        if (n === null && !allowEmpty) n = value ?? min ?? 0;
        if (n !== null) {
          if (integer) n = Math.trunc(n);
          if (min !== undefined && n < min) n = min;
          if (max !== undefined && n > max) n = max;
        }
        raw = n === null ? "" : String(n);
        e.target.value = raw;
        if (n !== value) onChange(n);
      }}
      step={step}
    />
  );
}

export function Toggle({ checked, onChange, label, id, description }: { checked: boolean; onChange: (v: boolean) => void; label: React.ReactNode; id?: string; description?: React.ReactNode }) {
  const autoId = useId();
  const tid = id || autoId;
  return (
    <div className="flex items-start gap-2.5">
      <button
        id={tid}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cx("relative mt-[1px] h-[18px] w-[32px] shrink-0 rounded-full border transition-colors", checked ? "border-primary bg-primary" : "border-border bg-surface-2")}
      >
        <span className={cx("absolute top-[1px] size-[14px] rounded-full bg-white transition-[left]", checked ? "left-[15px]" : "left-[1px]", !checked && "border border-border")} />
      </button>
      <label htmlFor={tid} className="cursor-pointer text-[13px] leading-[1.35]">
        <span className="font-medium">{label}</span>
        {description && <span className="block text-[12px] text-muted">{description}</span>}
      </label>
    </div>
  );
}

// --- Dialog ------------------------------------------------------------------------------

export function Dialog({ open, onClose, title, children, footer, width = 460 }:
  { open: boolean; onClose: () => void; title: string; children: React.ReactNode; footer?: React.ReactNode; width?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const node = ref.current;
    const focusable = () => Array.from(node?.querySelectorAll<HTMLElement>("button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])") || []).filter((el) => !el.hasAttribute("disabled"));
    setTimeout(() => (focusable()[0] || node)?.focus(), 10);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab") {
        const els = focusable();
        if (!els.length) return;
        const first = els[0], last = els[els.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      prev?.focus?.();
    };
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[90] flex items-start justify-center overflow-y-auto bg-[#172B4D]/30 p-4 pt-[12vh]"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }}
          onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
          <motion.div ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}
            initial={{ y: 6, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 6, opacity: 0 }} transition={{ duration: 0.14 }}
            className="w-full rounded-[10px] border border-border bg-surface outline-none" style={{ maxWidth: width }}>
            <div className="border-b border-border px-4 py-3">
              <h2 id={titleId} className="text-[14.5px] font-semibold">{title}</h2>
            </div>
            <div className="px-4 py-4 text-[13.5px]">{children}</div>
            {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-border px-4 py-3">{footer}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function ConfirmDialog({ open, onClose, onConfirm, title, children, confirmLabel = "Confirm", danger, loading }:
  { open: boolean; onClose: () => void; onConfirm: () => void; title: string; children: React.ReactNode; confirmLabel?: string; danger?: boolean; loading?: boolean }) {
  return (
    <Dialog open={open} onClose={onClose} title={title}
      footer={<>
        <Button onClick={onClose} disabled={loading}>Cancel</Button>
        <Button variant={danger ? "danger" : "primary"} onClick={onConfirm} loading={loading}>{confirmLabel}</Button>
      </>}>
      {children}
    </Dialog>
  );
}

// --- Tabs --------------------------------------------------------------------------------

export function Tabs<T extends string>({ tabs, value, onChange, label }: { tabs: { id: T; label: React.ReactNode; count?: number; tone?: Tone }[]; value: T; onChange: (t: T) => void; label: string }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  return (
    <div role="tablist" aria-label={label} className="flex gap-1 overflow-x-auto border-b border-border">
      {tabs.map((t, i) => (
        <button
          key={t.id}
          ref={(el) => { refs.current[i] = el; }}
          role="tab"
          id={`tab-${t.id}`}
          aria-selected={value === t.id}
          aria-controls={`panel-${t.id}`}
          tabIndex={value === t.id ? 0 : -1}
          onClick={() => onChange(t.id)}
          onKeyDown={(e) => {
            if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
            const n = (i + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
            onChange(tabs[n].id);
            refs.current[n]?.focus();
          }}
          className={cx(
            "-mb-px flex h-[38px] shrink-0 items-center gap-1.5 border-b-2 px-3 text-[13px] font-medium whitespace-nowrap",
            value === t.id ? "border-primary text-ink" : "border-transparent text-muted hover:text-ink",
          )}
        >
          {t.label}
          {t.count !== undefined && <Badge tone={t.tone || "neutral"} className="num">{t.count}</Badge>}
        </button>
      ))}
    </div>
  );
}

export function TabPanel({ id, children, className }: { id: string; children: React.ReactNode; className?: string }) {
  return (
    <div role="tabpanel" id={`panel-${id}`} aria-labelledby={`tab-${id}`} className={className}>
      {children}
    </div>
  );
}

export function Info({ text }: { text: string }) {
  return (
    <span title={text} aria-label={text} role="img" className="ml-1 inline-flex size-[14px] cursor-help items-center justify-center rounded-full border border-border text-[9.5px] font-semibold text-muted align-[1px]">?</span>
  );
}
