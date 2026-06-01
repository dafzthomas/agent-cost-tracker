import type { ModelPrice } from "../core/types.js";
import { formatDollars } from "./markdown.js";
import type { ReportRow, ReportSummary, SessionSummary } from "./types.js";

export function renderCliReport(report: ReportSummary): string {
  const lines = [
    `Total cost: ${formatDollars(report.totalCost)}`,
    `Total tokens: ${report.totalTokens.toLocaleString()}`,
    `Records: ${report.recordCount.toLocaleString()}`
  ];

  const filters = Object.entries(report.filters);
  if (filters.length > 0) {
    lines.push(`Filters: ${filters.map(([key, value]) => `${key}=${value}`).join(", ")}`);
  }

  lines.push(
    "",
    "Cost by project",
    renderRows(report.byProject),
    "",
    "Cost by provider/model",
    renderRows(report.byProviderModel),
    "",
    "Cost by command",
    renderRows(report.byCommand),
    "",
    "Recent sessions",
    renderSessions(report.recentSessions)
  );

  if (report.warnings.length > 0) {
    lines.push("", "Warnings", ...report.warnings.map((warning) => `- ${warning.message}`));
  }

  return `${lines.join("\n")}\n`;
}

export function renderPriceTable(prices: ModelPrice[]): string {
  return renderTable(
    ["Provider", "Model", "Input / 1M", "Cached input / 1M", "Output / 1M"],
    prices.map((price) => [
      price.provider,
      price.model,
      formatDollars(price.inputPricePerMillion),
      price.cachedInputPricePerMillion === undefined ? "(input price)" : formatDollars(price.cachedInputPricePerMillion),
      formatDollars(price.outputPricePerMillion)
    ])
  );
}

function renderRows(rows: ReportRow[]): string {
  if (rows.length === 0) {
    return "No data.";
  }

  return renderTable(
    ["Name", "Cost", "Tokens", "Records"],
    rows.map((row) => [
      row.key,
      formatDollars(row.cost),
      row.tokens.toLocaleString(),
      row.records.toLocaleString()
    ])
  );
}

function renderSessions(sessions: SessionSummary[]): string {
  if (sessions.length === 0) {
    return "No sessions.";
  }

  return renderTable(
    ["Session", "Project", "Provider/Model", "Cost", "Tokens", "Last seen"],
    sessions.map((session) => [
      session.sessionId,
      session.project,
      session.providerModel,
      formatDollars(session.cost),
      session.tokens.toLocaleString(),
      session.lastSeen
    ])
  );
}

function renderTable(headers: string[], rows: string[][]): string {
  const widths = headers.map((header, index) =>
    Math.max(header.length, ...rows.map((row) => row[index]?.length ?? 0))
  );
  const renderLine = (cells: string[]) => cells.map((cell, index) => cell.padEnd(widths[index])).join("  ");
  const divider = widths.map((width) => "-".repeat(width)).join("  ");
  return [renderLine(headers), divider, ...rows.map(renderLine)].join("\n");
}
