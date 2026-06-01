import type { AppWarning } from "../core/types.js";

export interface ReportFilters {
  since?: string;
  project?: string;
  session?: string;
  now?: Date;
}

export interface ReportRow {
  key: string;
  cost: number;
  tokens: number;
  records: number;
}

export interface SessionSummary {
  sessionId: string;
  project: string;
  providerModel: string;
  cost: number;
  tokens: number;
  records: number;
  lastSeen: string;
}

export interface ReportSummary {
  generatedAt: string;
  filters: Omit<ReportFilters, "now">;
  recordCount: number;
  totalTokens: number;
  totalCost: number;
  byProject: ReportRow[];
  byProviderModel: ReportRow[];
  byCommand: ReportRow[];
  recentSessions: SessionSummary[];
  warnings: AppWarning[];
}
