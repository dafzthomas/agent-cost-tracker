import { formatDollars } from "../reports/markdown.js";
import type { ReportRow, ReportSummary, SessionSummary } from "../reports/types.js";

export function renderDashboardHtml(report: ReportSummary, options: { port: number; since?: string; project?: string }): string {
  const exportCommand = `act export --format markdown${options.since ? ` --since ${escapeHtml(options.since)}` : ""}${
    options.project ? ` --project ${escapeHtml(options.project)}` : ""
  }`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Agent Cost Tracker</title>
  <style>${CSS}</style>
</head>
<body>
  <header class="topbar">
    <div>
      <h1>Agent Cost Tracker</h1>
      <p>Local SQLite usage and cost summary</p>
    </div>
    <form class="filters" method="get" action="/">
      <label>Range <input name="since" value="${escapeHtml(options.since ?? "")}" placeholder="7d"></label>
      <label>Project <input name="project" value="${escapeHtml(options.project ?? "")}" placeholder="all"></label>
      <button type="submit">Apply</button>
      <a class="button secondary" href="/export?format=markdown${options.since ? `&since=${encodeURIComponent(options.since)}` : ""}${
        options.project ? `&project=${encodeURIComponent(options.project)}` : ""
      }">Export</a>
    </form>
  </header>
  <main>
    <section class="metrics" aria-label="Summary metrics">
      <article><span>Total cost</span><strong>${formatDollars(report.totalCost)}</strong></article>
      <article><span>Total tokens</span><strong>${report.totalTokens.toLocaleString()}</strong></article>
      <article><span>Records</span><strong>${report.recordCount.toLocaleString()}</strong></article>
      <article><span>Generated</span><strong>${new Date(report.generatedAt).toLocaleString()}</strong></article>
    </section>
    ${renderWarnings(report)}
    <section class="grid">
      <article class="panel">
        <h2>Cost by project</h2>
        ${renderBars(report.byProject)}
      </article>
      <article class="panel">
        <h2>Cost by provider/model</h2>
        ${renderBars(report.byProviderModel)}
      </article>
    </section>
    <section class="grid">
      <article class="panel">
        <h2>Expensive commands</h2>
        ${renderBars(report.byCommand)}
      </article>
      <article class="panel">
        <h2>Export</h2>
        <p class="muted">Run this from the project root:</p>
        <code>${exportCommand}</code>
      </article>
    </section>
    <section class="panel">
      <h2>Recent sessions</h2>
      ${renderSessions(report.recentSessions)}
    </section>
  </main>
</body>
</html>`;
}

function renderWarnings(report: ReportSummary): string {
  if (report.warnings.length === 0) {
    return "";
  }
  return `<section class="warning">${report.warnings.map((warning) => `<span>${escapeHtml(warning.message)}</span>`).join("")}</section>`;
}

function renderBars(rows: ReportRow[]): string {
  if (rows.length === 0) {
    return `<p class="muted">No data.</p>`;
  }

  const max = Math.max(...rows.map((row) => row.cost), 0.000001);
  return `<div class="bars">${rows
    .slice(0, 8)
    .map(
      (row) => `<div class="bar-row">
        <div class="bar-meta"><span>${escapeHtml(row.key)}</span><strong>${formatDollars(row.cost)}</strong></div>
        <div class="bar-track"><span style="width: ${Math.max(4, (row.cost / max) * 100).toFixed(2)}%"></span></div>
        <div class="bar-sub">${row.tokens.toLocaleString()} tokens · ${row.records.toLocaleString()} records</div>
      </div>`
    )
    .join("")}</div>`;
}

function renderSessions(sessions: SessionSummary[]): string {
  if (sessions.length === 0) {
    return `<p class="muted">No sessions.</p>`;
  }

  return `<div class="table-wrap"><table>
    <thead><tr><th>Session</th><th>Project</th><th>Provider/model</th><th>Cost</th><th>Tokens</th><th>Last seen</th></tr></thead>
    <tbody>${sessions
      .map(
        (session) => `<tr>
          <td>${escapeHtml(session.sessionId)}</td>
          <td>${escapeHtml(session.project)}</td>
          <td>${escapeHtml(session.providerModel)}</td>
          <td>${formatDollars(session.cost)}</td>
          <td>${session.tokens.toLocaleString()}</td>
          <td>${escapeHtml(session.lastSeen)}</td>
        </tr>`
      )
      .join("")}</tbody>
  </table></div>`;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

const CSS = `
:root {
  color-scheme: light;
  --bg: #f7f9fa;
  --panel: #ffffff;
  --text: #172022;
  --muted: #667579;
  --line: #dce4e6;
  --accent: #0f8f8a;
  --accent-soft: #dff5f3;
  --warn: #9a6200;
  --warn-bg: #fff4da;
}
* { box-sizing: border-box; }
body {
  margin: 0;
  background: var(--bg);
  color: var(--text);
  font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  font-size: 14px;
}
.topbar {
  display: flex;
  justify-content: space-between;
  gap: 24px;
  align-items: center;
  padding: 22px 28px;
  border-bottom: 1px solid var(--line);
  background: #fff;
}
h1, h2, p { margin: 0; }
h1 { font-size: 20px; line-height: 1.2; letter-spacing: 0; }
h2 { font-size: 14px; margin-bottom: 16px; letter-spacing: 0; }
.topbar p, .muted, .bar-sub { color: var(--muted); }
.filters { display: flex; align-items: end; gap: 10px; flex-wrap: wrap; }
label { display: grid; gap: 5px; color: var(--muted); font-size: 12px; }
input {
  height: 34px;
  border: 1px solid var(--line);
  border-radius: 6px;
  padding: 0 10px;
  min-width: 110px;
  font: inherit;
  color: var(--text);
  background: #fff;
}
button, .button {
  height: 34px;
  border: 1px solid var(--accent);
  border-radius: 6px;
  padding: 0 12px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--accent);
  color: #fff;
  font: inherit;
  text-decoration: none;
  cursor: pointer;
}
.secondary { background: #fff; color: var(--accent); }
main { padding: 24px 28px 36px; max-width: 1440px; margin: 0 auto; }
.metrics {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 16px;
}
.metrics article, .panel {
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 16px;
}
.metrics span { color: var(--muted); display: block; margin-bottom: 8px; }
.metrics strong { font-size: 24px; line-height: 1.1; letter-spacing: 0; }
.warning {
  display: grid;
  gap: 6px;
  color: var(--warn);
  background: var(--warn-bg);
  border: 1px solid #efd28e;
  border-radius: 8px;
  padding: 12px 14px;
  margin-bottom: 16px;
}
.grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; margin-bottom: 16px; }
.bars { display: grid; gap: 14px; }
.bar-meta { display: flex; justify-content: space-between; gap: 12px; margin-bottom: 7px; }
.bar-meta span { overflow-wrap: anywhere; }
.bar-track { height: 8px; background: #edf2f3; border-radius: 999px; overflow: hidden; }
.bar-track span { display: block; height: 100%; background: var(--accent); border-radius: inherit; }
.bar-sub { margin-top: 5px; font-size: 12px; }
code {
  display: block;
  margin-top: 10px;
  padding: 12px;
  background: #0f1719;
  color: #e7f7f5;
  border-radius: 8px;
  overflow-x: auto;
}
.table-wrap { overflow-x: auto; }
table { width: 100%; border-collapse: collapse; min-width: 760px; }
th, td { text-align: left; padding: 10px 8px; border-bottom: 1px solid var(--line); white-space: nowrap; }
th { color: var(--muted); font-weight: 600; font-size: 12px; }
@media (max-width: 780px) {
  .topbar { align-items: stretch; flex-direction: column; padding: 18px; }
  main { padding: 18px; }
  .metrics, .grid { grid-template-columns: 1fr; }
  .metrics strong { font-size: 21px; }
  .filters { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); align-items: end; }
  label, button, .button { min-width: 0; width: 100%; }
  input { min-width: 0; width: 100%; }
}
`;
