import type { AppWarning } from "../core/types.js";
import type { ReportRow, ReportSummary, SessionSummary } from "./types.js";

export function renderMarkdownReport(report: ReportSummary): string {
  const lines: string[] = [
    "# Agent Cost Report",
    "",
    `Generated: ${report.generatedAt}`,
    `Records: **${report.recordCount.toLocaleString()}**`,
    `Total tokens: **${report.totalTokens.toLocaleString()}**`,
    `Total cost: **${formatDollars(report.totalCost)}**`
  ];

  const filters = Object.entries(report.filters);
  if (filters.length > 0) {
    lines.push(`Filters: ${filters.map(([key, value]) => `${key}=${value}`).join(", ")}`);
  }

  lines.push(
    "",
    "## Cost by Project",
    "",
    ...renderRows(report.byProject),
    "",
    "## Cost by Provider and Model",
    "",
    ...renderRows(report.byProviderModel),
    "",
    "## Cost by Command",
    "",
    ...renderRows(report.byCommand),
    "",
    "## Recent Sessions",
    "",
    ...renderSessions(report.recentSessions)
  );

  if (report.warnings.length > 0) {
    lines.push("", "## Warnings", "", ...renderWarnings(report.warnings));
  }

  return `${lines.join("\n")}\n`;
}

export function formatDollars(value: number): string {
  return `$${value.toFixed(6)}`;
}

function renderRows(rows: ReportRow[]): string[] {
  if (rows.length === 0) {
    return ["No data."];
  }

  return [
    "| Name | Cost | Tokens | Records |",
    "| --- | ---: | ---: | ---: |",
    ...rows.map((row) =>
      `| ${escapeMarkdown(row.key)} | ${formatDollars(row.cost)} | ${row.tokens.toLocaleString()} | ${row.records.toLocaleString()} |`
    )
  ];
}

function renderSessions(sessions: SessionSummary[]): string[] {
  if (sessions.length === 0) {
    return ["No sessions."];
  }

  return [
    "| Session | Project | Provider/Model | Cost | Tokens | Records | Last Seen |",
    "| --- | --- | --- | ---: | ---: | ---: | --- |",
    ...sessions.map((session) =>
      `| ${escapeMarkdown(session.sessionId)} | ${escapeMarkdown(session.project)} | ${escapeMarkdown(
        session.providerModel
      )} | ${formatDollars(session.cost)} | ${session.tokens.toLocaleString()} | ${session.records.toLocaleString()} | ${session.lastSeen} |`
    )
  ];
}

function renderWarnings(warnings: AppWarning[]): string[] {
  return warnings.map((warning) => `- ${warning.message}`);
}

function escapeMarkdown(value: string): string {
  return value.replaceAll("|", "\\|");
}
