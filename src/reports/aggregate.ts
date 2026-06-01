import { buildPriceMap, calculateRecordCost, priceKey } from "../core/cost.js";
import type { AppWarning, ModelPrice, UsageRecord } from "../core/types.js";
import type { ReportFilters, ReportRow, ReportSummary, SessionSummary } from "./types.js";

interface MutableRow extends ReportRow {
  lastSeen?: string;
}

export function aggregateReport(
  records: UsageRecord[],
  prices: ModelPrice[],
  filters: ReportFilters = {}
): ReportSummary {
  const now = filters.now ?? new Date();
  const filtered = records.filter((record) => matchesFilters(record, filters, now));
  const priceMap = buildPriceMap(prices);
  const byProject = new Map<string, MutableRow>();
  const byProviderModel = new Map<string, MutableRow>();
  const byCommand = new Map<string, MutableRow>();
  const bySession = new Map<string, SessionSummary>();
  const warnings: AppWarning[] = [];
  let totalCost = 0;
  let totalTokens = 0;

  for (const record of filtered) {
    const tokens = tokenTotal(record);
    const costResult = calculateRecordCost(record, priceMap.get(priceKey(record.provider, record.model)));
    warnings.push(...costResult.warnings);
    totalCost += costResult.cost.total;
    totalTokens += tokens;

    addRow(byProject, record.project ?? "(unknown project)", costResult.cost.total, tokens);
    addRow(byProviderModel, `${record.provider}/${record.model}`, costResult.cost.total, tokens);
    addRow(byCommand, record.command ?? "(unknown command)", costResult.cost.total, tokens);

    const sessionId = sessionIdFor(record);
    const session = bySession.get(sessionId);
    const providerModel = `${record.provider}/${record.model}`;
    if (session) {
      session.cost += costResult.cost.total;
      session.tokens += tokens;
      session.records += 1;
      if (record.timestamp > session.lastSeen) {
        session.lastSeen = record.timestamp;
        session.project = record.project ?? session.project;
        session.providerModel = providerModel;
      }
    } else {
      bySession.set(sessionId, {
        sessionId,
        project: record.project ?? "(unknown project)",
        providerModel,
        cost: costResult.cost.total,
        tokens,
        records: 1,
        lastSeen: record.timestamp
      });
    }
  }

  return {
    generatedAt: now.toISOString(),
    filters: compactFilters(filters),
    recordCount: filtered.length,
    totalTokens,
    totalCost,
    byProject: sortedRows(byProject),
    byProviderModel: sortedRows(byProviderModel),
    byCommand: sortedRows(byCommand),
    recentSessions: [...bySession.values()].sort((a, b) => b.lastSeen.localeCompare(a.lastSeen)).slice(0, 10),
    warnings: dedupeWarnings(warnings)
  };
}

function matchesFilters(record: UsageRecord, filters: ReportFilters, now: Date): boolean {
  if (filters.project && record.project !== filters.project) {
    return false;
  }
  if (filters.session && sessionIdFor(record) !== filters.session) {
    return false;
  }
  if (filters.since) {
    const cutoff = parseSince(filters.since, now);
    if (cutoff && new Date(record.timestamp) < cutoff) {
      return false;
    }
  }
  return true;
}

export function parseSince(value: string, now = new Date()): Date | undefined {
  const match = value.match(/^(\d+)([dhw])$/i);
  if (!match) {
    const parsed = new Date(value);
    return Number.isNaN(parsed.valueOf()) ? undefined : parsed;
  }

  const amount = Number(match[1]);
  const unit = match[2].toLowerCase();
  const milliseconds =
    unit === "d"
      ? amount * 24 * 60 * 60 * 1000
      : unit === "h"
        ? amount * 60 * 60 * 1000
        : amount * 7 * 24 * 60 * 60 * 1000;
  return new Date(now.valueOf() - milliseconds);
}

function tokenTotal(record: UsageRecord): number {
  return safeToken(record.inputTokens) + safeToken(record.cachedInputTokens) + safeToken(record.outputTokens);
}

function safeToken(value: number): number {
  return Number.isFinite(value) && value >= 0 ? value : 0;
}

function addRow(rows: Map<string, MutableRow>, key: string, cost: number, tokens: number): void {
  const existing = rows.get(key);
  if (existing) {
    existing.cost += cost;
    existing.tokens += tokens;
    existing.records += 1;
    return;
  }
  rows.set(key, { key, cost, tokens, records: 1 });
}

function sortedRows(rows: Map<string, MutableRow>): ReportRow[] {
  return [...rows.values()].sort((a, b) => b.cost - a.cost || a.key.localeCompare(b.key));
}

function sessionIdFor(record: UsageRecord): string {
  const sessionId = record.metadata.session_id ?? record.metadata.sessionId;
  return typeof sessionId === "string" && sessionId.trim()
    ? sessionId
    : `${record.project ?? "unknown"}:${record.timestamp}`;
}

function compactFilters(filters: ReportFilters): Omit<ReportFilters, "now"> {
  const compact: Omit<ReportFilters, "now"> = {};
  if (filters.since) {
    compact.since = filters.since;
  }
  if (filters.project) {
    compact.project = filters.project;
  }
  if (filters.session) {
    compact.session = filters.session;
  }
  return compact;
}

function dedupeWarnings(warnings: AppWarning[]): AppWarning[] {
  const seen = new Set<string>();
  return warnings.filter((warning) => {
    const key = `${warning.code}:${warning.message}:${warning.field ?? ""}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}
