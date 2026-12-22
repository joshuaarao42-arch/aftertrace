import Link from "next/link";
import { Wordmark } from "@/components/Logo";

const STEPS = [
  ["Describe the situation", "Define variables with starting values, units, limits and estimate ranges."],
  ["Connect causes and effects", "Draw relationships on a graph: positive or negative, with a strength, delay or condition."],
  ["Simulate decisions", "Apply decisions over time and see the calculated consequences, step by step, with an explanation for each result."],
  ["Branch and compare", "Copy a scenario, change one decision, and compare the outcomes side by side."],
];

const TEMPLATES = [
  ["Estudyante", "Student workload"],
  ["Panimalay", "Household budget"],
  ["Negosyo", "Small business inventory"],
  ["Kalikupan", "Waste management"],
  ["Proyekto", "Project deadlines"],
];

export default function Home() {
  return (
    <div className="min-h-dvh">
      <header className="h-[60px] border-b border-border bg-surface">
        <div className="flex h-full items-center justify-between px-4 sm:px-6">
          <Wordmark />
          <nav aria-label="Account" className="flex items-center gap-1 text-[13.5px]">
            <Link href="/login" className="rounded-[8px] px-3 py-1.5 text-ink hover:bg-surface-2">Sign in</Link>
            <Link href="/register" className="rounded-[8px] bg-primary px-3 py-1.5 font-medium text-white hover:bg-primary-hover">Create account</Link>
          </nav>
        </div>
      </header>

      <main id="main" className="mx-auto max-w-[1100px] px-4 py-12 sm:px-6">
        <div className="grid gap-10 lg:grid-cols-[1.1fr_1fr]">
          <section>
            <p className="text-[12.5px] font-medium tracking-[0.08em] text-primary">CONSEQUENCE SIMULATION</p>
            <h1 className="mt-2 text-[28px] font-semibold leading-[1.2] tracking-[-0.02em]">Explore possibilities before they happen.</h1>
            <p className="mt-3 max-w-[520px] text-[15px] text-muted">
              AFTERTRACE helps you think through a decision by building a model of the situation, changing one thing at a time,
              and tracing how the consequences unfold.
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              <Link href="/register" className="inline-flex h-[36px] items-center rounded-[8px] bg-primary px-4 text-[14px] font-medium text-white hover:bg-primary-hover">Start building a scenario</Link>
              <Link href="/login" className="inline-flex h-[36px] items-center rounded-[8px] border border-border bg-surface px-4 text-[14px] hover:bg-surface-2">Sign in</Link>
            </div>
            <div className="mt-8 rounded-[10px] border border-border bg-surface p-4 text-[13px]">
              <p className="font-semibold">What the results are, and are not</p>
              <p className="mt-1 text-muted">
                Every number comes from a deterministic calculation over the rules you define. Results are hypothetical: they show what
                follows from your assumptions, not what will happen. Estimates are shown as assumption ranges, never as probabilities.
              </p>
            </div>
          </section>

          <section aria-labelledby="how" className="rounded-[10px] border border-border bg-surface">
            <h2 id="how" className="border-b border-border px-4 py-3 text-[13px] font-semibold">How it works</h2>
            <ol className="divide-y divide-border">
              {STEPS.map(([t, d], i) => (
                <li key={t} className="flex gap-3 px-4 py-3">
                  <span className="num mt-[1px] text-[12px] text-muted">0{i + 1}</span>
                  <div>
                    <p className="text-[13.5px] font-medium">{t}</p>
                    <p className="text-[13px] text-muted">{d}</p>
                  </div>
                </li>
              ))}
            </ol>
            <div className="border-t border-border px-4 py-3">
              <p className="text-[12.5px] font-medium">Starter templates</p>
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {TEMPLATES.map(([n, e]) => (
                  <li key={n} className="rounded-[4px] border border-border bg-surface-2 px-1.5 py-0.5 text-[12px]">
                    <span className="font-medium">{n}</span> <span className="text-muted">· {e}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
