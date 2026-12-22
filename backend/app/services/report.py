"""PDF report generation for a single simulation run (ReportLab)."""

from __future__ import annotations

import io
from datetime import datetime
from pathlib import Path

from reportlab.graphics.charts.lineplots import LinePlot
from reportlab.graphics.shapes import Drawing, String
from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    KeepTogether,
    PageBreak,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)
from xml.sax.saxutils import escape

INK = colors.HexColor("#172B4D")
MUTED = colors.HexColor("#64748B")
BORDER = colors.HexColor("#D5DFEA")
SURFACE2 = colors.HexColor("#E8EEF5")
BLUE = colors.HexColor("#2563EB")
TEAL = colors.HexColor("#14B8A6")
AMBER = colors.HexColor("#D97706")
RED = colors.HexColor("#DC5252")
SERIES = [BLUE, TEAL, AMBER, RED, colors.HexColor("#7C3AED"), colors.HexColor("#0E7490")]

_FONT_DIR = Path(__file__).resolve().parent.parent / "fonts"
_fonts_ready = False
SANS, BOLD, MONO = "Helvetica", "Helvetica-Bold", "Courier"


def _register_fonts() -> None:
    global _fonts_ready, SANS, BOLD, MONO
    if _fonts_ready:
        return
    try:
        pdfmetrics.registerFont(TTFont("DejaVuSans", str(_FONT_DIR / "DejaVuSans.ttf")))
        pdfmetrics.registerFont(TTFont("DejaVuSans-Bold", str(_FONT_DIR / "DejaVuSans-Bold.ttf")))
        pdfmetrics.registerFont(TTFont("DejaVuSansMono", str(_FONT_DIR / "DejaVuSansMono.ttf")))
        SANS, BOLD, MONO = "DejaVuSans", "DejaVuSans-Bold", "DejaVuSansMono"
    except Exception:  # pragma: no cover - fall back to core fonts if files are missing
        pass
    _fonts_ready = True


def _txt(s) -> str:
    s = escape(str(s))
    if SANS == "Helvetica":  # core fonts cannot render the peso sign
        s = s.replace("₱", "PHP ").replace("→", "->").replace("≥", ">=").replace("≤", "<=")
    return s


def num(x, unit: str = "") -> str:
    if x is None:
        return "—"
    s = f"{x:,.2f}".rstrip("0").rstrip(".") if abs(x) < 1e7 else f"{x:,.0f}"
    if s == "-0":
        s = "0"
    return f"{s} {unit}".strip()


def _styles():
    return {
        "h1": ParagraphStyle("h1", fontName=BOLD, fontSize=17, leading=21, textColor=INK, spaceAfter=4),
        "h2": ParagraphStyle("h2", fontName=BOLD, fontSize=11.5, leading=15, textColor=INK, spaceBefore=10, spaceAfter=5),
        "body": ParagraphStyle("body", fontName=SANS, fontSize=9, leading=13, textColor=INK, alignment=TA_LEFT),
        "muted": ParagraphStyle("muted", fontName=SANS, fontSize=8, leading=11, textColor=MUTED),
        "cell": ParagraphStyle("cell", fontName=SANS, fontSize=8, leading=10.5, textColor=INK),
        "cellb": ParagraphStyle("cellb", fontName=BOLD, fontSize=8, leading=10.5, textColor=INK),
        "mono": ParagraphStyle("mono", fontName=MONO, fontSize=8, leading=10.5, textColor=INK),
        "bullet": ParagraphStyle("bullet", fontName=SANS, fontSize=9, leading=13, textColor=INK, leftIndent=10, bulletIndent=0),
    }


def _table(rows, widths, header=True, mono_cols=()):
    st = _styles()
    data = []
    for ri, row in enumerate(rows):
        cells = []
        for ci, c in enumerate(row):
            if isinstance(c, Paragraph):
                cells.append(c)
            else:
                style = st["cellb"] if header and ri == 0 else (st["mono"] if ci in mono_cols else st["cell"])
                cells.append(Paragraph(_txt(c), style))
        data.append(cells)
    t = Table(data, colWidths=widths, repeatRows=1 if header else 0)
    style = [
        ("GRID", (0, 0), (-1, -1), 0.5, BORDER),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 4),
        ("RIGHTPADDING", (0, 0), (-1, -1), 4),
        ("TOPPADDING", (0, 0), (-1, -1), 3),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
    ]
    if header:
        style.append(("BACKGROUND", (0, 0), (-1, 0), SURFACE2))
    t.setStyle(TableStyle(style))
    return t


def _chart(name: str, unit: str, steps: list[int], values: list[float], baseline, color, step_label: str):
    w, h = 82 * mm, 48 * mm
    d = Drawing(w, h)
    d.add(String(0, h - 9, _txt(f"{name}{f' ({unit})' if unit else ''}")[:60], fontName=BOLD, fontSize=8, fillColor=INK))
    lp = LinePlot()
    lp.x, lp.y, lp.width, lp.height = 30, 16, w - 38, h - 34
    series = [list(zip(steps, values))]
    if baseline:
        series.append(list(zip(steps, baseline)))
    lp.data = series
    lp.lines[0].strokeColor = color
    lp.lines[0].strokeWidth = 1.4
    if baseline:
        lp.lines[1].strokeColor = MUTED
        lp.lines[1].strokeWidth = 0.8
        lp.lines[1].strokeDashArray = [2, 2]
    lo, hi = min(values + (baseline or [])), max(values + (baseline or []))
    if lo == hi:
        lo, hi = lo - 1, hi + 1
    pad = (hi - lo) * 0.08
    lp.yValueAxis.valueMin, lp.yValueAxis.valueMax = lo - pad, hi + pad
    lp.xValueAxis.valueMin, lp.xValueAxis.valueMax = steps[0], steps[-1]
    for ax in (lp.xValueAxis, lp.yValueAxis):
        ax.labels.fontName = SANS
        ax.labels.fontSize = 6.5
        ax.labels.fillColor = MUTED
        ax.strokeColor = BORDER
    lp.yValueAxis.labelTextFormat = lambda v: f"{v:,.0f}" if abs(hi - lo) >= 20 else f"{v:,.1f}"
    lp.xValueAxis.labelTextFormat = lambda v: f"{int(v)}"
    lp.xValueAxis.valueStep = max(1, round(len(steps) / 6))
    d.add(lp)
    d.add(String(lp.x + lp.width / 2, 2, _txt(step_label), fontName=SANS, fontSize=6.5, fillColor=MUTED, textAnchor="middle"))
    return d


def build_report(run: dict) -> bytes:
    """Build a PDF from a run detail dict (as produced by services.runs.run_detail)."""
    _register_fonts()
    st = _styles()
    defn = run["definition"]
    settings = defn["settings"]
    step_label = settings["step_label"]
    T = settings["duration"]
    variables = run["variables"]
    var_meta = {v["key"]: v for v in defn["variables"]}
    names = {k: v["name"] for k, v in var_meta.items()}
    outcome_keys = [v["key"] for v in defn["variables"] if v.get("is_outcome")] or [v["key"] for v in defn["variables"]][:4]

    buf = io.BytesIO()
    created = datetime.fromisoformat(run["created_at"])

    def on_page(canvas, doc):
        canvas.saveState()
        canvas.setStrokeColor(BORDER)
        canvas.setLineWidth(0.5)
        canvas.line(18 * mm, A4[1] - 14 * mm, A4[0] - 18 * mm, A4[1] - 14 * mm)
        canvas.setFillColor(BLUE)
        canvas.rect(18 * mm, A4[1] - 11.2 * mm, 3 * mm, 3 * mm, stroke=0, fill=1)
        canvas.setFillColor(INK)
        canvas.setFont(BOLD, 8.5)
        canvas.drawString(22.5 * mm, A4[1] - 11 * mm, "AFTERTRACE")
        canvas.setFont(SANS, 7.5)
        canvas.setFillColor(MUTED)
        canvas.drawRightString(A4[0] - 18 * mm, A4[1] - 11 * mm, "Consequence simulation report — hypothetical, not a prediction")
        canvas.drawString(18 * mm, 10 * mm, f"Run {run['id'][:8]} · engine {run['engine_version']} · scenario version {run['scenario_version']}")
        canvas.drawRightString(A4[0] - 18 * mm, 10 * mm, f"Page {doc.page}")
        canvas.restoreState()

    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm, topMargin=20 * mm, bottomMargin=16 * mm,
                            title=f"AFTERTRACE report — {defn['title']}", author="AFTERTRACE")
    W = A4[0] - 36 * mm
    story = []

    story.append(Paragraph(_txt(defn["title"]), st["h1"]))
    story.append(Paragraph(_txt(f"Simulation: {run['label']} · {T} {step_label}s · generated from run on {created.strftime('%d %b %Y, %H:%M UTC')}"), st["muted"]))
    if run.get("is_stale"):
        story.append(Paragraph(_txt(f"Note: the scenario has been edited since this run (now version {run['scenario_current_version']}). This report reflects the run's own frozen inputs."), st["muted"]))
    story.append(Spacer(1, 6))
    if defn.get("description"):
        story.append(Paragraph(_txt(defn["description"]), st["body"]))

    # Summary of outcomes
    story.append(Paragraph("Calculated results", st["h2"]))
    rows = [["Outcome", "Initial", f"Final ({step_label} {T})", "Change", "vs. no decisions"]]
    for k in outcome_keys:
        v = variables[k]
        ex = v["explanation"]
        rows.append([v["name"], num(ex["initial"], v["unit"]), num(ex["final"], v["unit"]),
                     ("+" if ex["change"] > 0 else "") + num(ex["change"]),
                     "—" if ex.get("decision_impact") is None else ("+" if ex["decision_impact"] > 0 else "") + num(ex["decision_impact"])])
    story.append(_table(rows, [W * 0.32, W * 0.16, W * 0.18, W * 0.16, W * 0.18], mono_cols=(1, 2, 3, 4)))
    if run["summary"].get("has_uncertainty"):
        story.append(Spacer(1, 4))
        rows = [["Outcome", "Base result", "All estimates low", "All estimates high"]]
        for k in outcome_keys:
            v = variables[k]
            if v.get("range"):
                rows.append([v["name"], num(v["values"][-1], v["unit"]), num(v["range"]["at_low_estimates"], v["unit"]), num(v["range"]["at_high_estimates"], v["unit"])])
        story.append(_table(rows, [W * 0.34, W * 0.22, W * 0.22, W * 0.22], mono_cols=(1, 2, 3)))
        story.append(Paragraph("Assumption range: the model re-run with every user estimate at its low and at its high bound. This is not a probability or confidence interval.", st["muted"]))

    # Explanations
    story.append(Paragraph("Consequence explanations", st["h2"]))
    for k in outcome_keys:
        story.append(Paragraph(f"<b>{_txt(variables[k]['name'])}.</b> {_txt(variables[k]['explanation']['text'])}", st["body"]))
        story.append(Spacer(1, 3))

    # Thresholds
    story.append(Paragraph("Threshold violations", st["h2"]))
    if run["thresholds"]:
        rows = [["Threshold", "Severity", "Status", f"First {step_label}", f"{step_label.title()}s violated", "Worst value"]]
        for th in run["thresholds"]:
            unit = var_meta.get(th["variable"], {}).get("unit", "")
            rows.append([th["label"], th["severity"].title(), "Violated" if th["violated"] else "Not reached",
                         th["first_step"] if th["first_step"] is not None else "—", th["steps_violated"], num(th["worst_value"], unit)])
        story.append(_table(rows, [W * 0.32, W * 0.12, W * 0.14, W * 0.12, W * 0.14, W * 0.16], mono_cols=(3, 4, 5)))
    else:
        story.append(Paragraph("No thresholds were configured for this scenario.", st["body"]))

    # Timeline charts
    story.append(Paragraph("Timeline", st["h2"]))
    story.append(Paragraph("Solid line: this run. Dashed grey line: the same model with no decisions applied (shown when decisions were active).", st["muted"]))
    charts = []
    for i, k in enumerate(outcome_keys[:6]):
        v = variables[k]
        charts.append(_chart(v["name"], v["unit"], run["steps"], v["values"], v.get("baseline"), SERIES[i % len(SERIES)], step_label))
    grid = [charts[i:i + 2] + ([""] if len(charts[i:i + 2]) == 1 else []) for i in range(0, len(charts), 2)]
    if grid:
        story.append(Table(grid, colWidths=[W / 2, W / 2]))

    # Timeline table (sampled for long runs)
    stride = max(1, -(-T // 24))
    steps = list(range(0, T + 1, stride))
    if steps[-1] != T:
        steps.append(T)
    cols = outcome_keys[:6]
    rows = [[step_label.title()] + [f"{variables[k]['name']}" + (f" ({variables[k]['unit']})" if variables[k]['unit'] else "") for k in cols]]
    for t in steps:
        rows.append([str(t)] + [num(variables[k]["values"][t]) for k in cols])
    cw = (W - 18 * mm) / max(1, len(cols))
    story.append(Spacer(1, 6))
    story.append(_table(rows, [18 * mm] + [cw] * len(cols), mono_cols=tuple(range(len(cols) + 1))))
    if stride > 1:
        story.append(Paragraph(f"Every {stride}th {step_label} is shown, plus the final {step_label}.", st["muted"]))

    # Events
    events = [e for e in run["events"] if e["type"] in ("threshold", "constraint", "decision")]
    if events:
        story.append(Paragraph("Key events", st["h2"]))
        rows = [[step_label.title(), "Type", "Event"]]
        for e in events[:60]:
            rows.append([str(e["step"]), e["type"].replace("_", " ").title(), e["message"]])
        story.append(_table(rows, [16 * mm, 24 * mm, W - 40 * mm], mono_cols=(0,)))
        if len(events) > 60:
            story.append(Paragraph(f"{len(events) - 60} further events are available in the application.", st["muted"]))

    story.append(PageBreak())
    # Inputs
    story.append(Paragraph("Starting conditions", st["h2"]))
    rows = [["Variable", "Type", "Initial", "Per-step change", "Min", "Max", "Estimate range"]]
    for v in defn["variables"]:
        est = "—" if v.get("estimate_low") is None else f"{num(v['estimate_low'])} – {num(v['estimate_high'])}"
        rows.append([v["name"] + (" ★" if v.get("is_outcome") else ""), v["kind"], num(v["initial_value"], v.get("unit", "")),
                     num(v["per_step_change"]) if v["kind"] == "stock" else "—", num(v.get("min_value")), num(v.get("max_value")), est])
    story.append(_table(rows, [W * 0.27, W * 0.08, W * 0.16, W * 0.13, W * 0.1, W * 0.1, W * 0.16], mono_cols=(2, 3, 4, 5, 6)))
    story.append(Paragraph("★ marks outcome variables.", st["muted"]))

    story.append(Paragraph("Selected decisions", st["h2"]))
    active = [d for d in defn["decisions"] if d.get("active")]
    if active:
        for d in active:
            effs = []
            for e in d["effects"]:
                op = {"add": f"add {num(e['value'])} to", "multiply": f"multiply by {num(e['value'])}:", "set": f"set to {num(e['value'])}:"}[e["operation"]]
                sched = f"{step_label}s {e['start_step']}–{e['end_step'] or T}" + (f", every {e['every']}" if e["every"] > 1 else "")
                effs.append(f"{op} {names.get(e['variable'], e['variable'])} ({sched})")
            story.append(Paragraph(f"<b>{_txt(d['name'])}</b> — {_txt(d.get('description') or '')}", st["body"]))
            for e in effs:
                story.append(Paragraph(_txt(e), st["bullet"], bulletText="•"))
    else:
        story.append(Paragraph("No decisions were applied in this run (baseline).", st["body"]))
    inactive = [d["name"] for d in defn["decisions"] if not d.get("active")]
    if inactive:
        story.append(Paragraph(_txt("Available but not applied: " + ", ".join(inactive) + "."), st["muted"]))

    story.append(Paragraph("Causal relationships", st["h2"]))
    rows = [["From → To", "Effect", "Mode", "Delay", "Condition", "Total effect"]]
    ops = {"gt": ">", "gte": "≥", "lt": "<", "lte": "≤"}
    for r in defn["relationships"]:
        c = r.get("condition")
        cond = "—"
        if c:
            rhs = names.get(c["compare_variable"], c["compare_variable"]) if c.get("compare_variable") else num(c["value"])
            cond = f"{names.get(c['variable'], c['variable'])} {ops[c['operator']]} {rhs}"
        tot = run["relationships"].get(r["key"], {}).get("total_effect")
        rows.append([f"{names.get(r['source'])} → {names.get(r['target'])}" + (f"\n{r['description']}" if r.get("description") else ""),
                     f"{'+' if r['polarity'] == 'positive' else '−'}{r['strength']:g}", r["mode"], str(r["delay"]), cond, num(tot)])
    story.append(_table(rows, [W * 0.38, W * 0.1, W * 0.09, W * 0.08, W * 0.2, W * 0.15], mono_cols=(1, 3, 5)))
    story.append(Paragraph("Effect is applied as sign × strength × source value (level) or × the source's change since the previous step (change). "
                           "Total effect is the sum of the relationship's contributions over all steps.", st["muted"]))

    story.append(Paragraph("Assumptions", st["h2"]))
    assumptions = [a for a in (defn.get("assumptions") or "").splitlines() if a.strip()]
    assumptions += [f"{v['name']}: {v['assumption']}" for v in defn["variables"] if v.get("assumption")]
    if assumptions:
        for a in assumptions:
            story.append(Paragraph(_txt(a), st["bullet"], bulletText="•"))
    else:
        story.append(Paragraph("No assumptions were documented for this scenario.", st["body"]))

    story.append(KeepTogether([Paragraph("Simulation methodology", st["h2"])] +
                              [Paragraph(_txt(m), st["bullet"], bulletText="•") for m in run["methodology"]]))
    story.append(KeepTogether([Paragraph("Limitations", st["h2"])] +
                              [Paragraph(_txt(m), st["bullet"], bulletText="•") for m in run["limitations"]]))

    doc.build(story, onFirstPage=on_page, onLaterPages=on_page)
    return buf.getvalue()
