export function fmt(x: number | null | undefined, opts: { digits?: number; unit?: string; sign?: boolean } = {}): string {
  if (x === null || x === undefined || Number.isNaN(x)) return "—";
  const digits = opts.digits ?? (Math.abs(x) >= 1000 ? 0 : Math.abs(x) >= 100 ? 1 : 2);
  let s = x.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: 0 });
  if (s === "-0") s = "0";
  if (opts.sign && x > 0) s = `+${s}`;
  if (opts.sign && x < 0) s = s.replace("-", "−");
  return opts.unit ? `${s} ${opts.unit}` : s;
}

export function fmtUnit(x: number | null | undefined, unit?: string, digits?: number) {
  return fmt(x, { unit, digits });
}

export function timeAgo(iso: string): string {
  const d = new Date(iso);
  const s = Math.round((Date.now() - d.getTime()) / 1000);
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const days = Math.round(h / 24);
  if (days < 7) return `${days} d ago`;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: d.getFullYear() !== new Date().getFullYear() ? "numeric" : undefined });
}

export function dateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
}

export const OP_SYMBOL = { gt: ">", gte: "≥", lt: "<", lte: "≤" } as const;

export function slugKey(name: string, taken: Iterable<string>, fallback = "item"): string {
  const base =
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .replace(/^[^a-z]+/, "")
      .slice(0, 32) || fallback;
  const set = new Set(taken);
  if (!set.has(base)) return base;
  for (let i = 2; i < 1000; i++) {
    const k = `${base.slice(0, 36)}_${i}`;
    if (!set.has(k)) return k;
  }
  return `${fallback}_${Date.now() % 100000}`;
}
