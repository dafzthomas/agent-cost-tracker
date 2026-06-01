import { describe, expect, it } from "vitest";
import { aggregateReport } from "../../src/reports/aggregate.js";
import type { ModelPrice, UsageRecord } from "../../src/core/types.js";

const prices: ModelPrice[] = [
  {
    provider: "openai",
    model: "gpt-5.5",
    inputPricePerMillion: 2,
    cachedInputPricePerMillion: 0.5,
    outputPricePerMillion: 10
  },
  {
    provider: "anthropic",
    model: "claude-sonnet",
    inputPricePerMillion: 3,
    outputPricePerMillion: 15
  }
];

const records: UsageRecord[] = [
  {
    timestamp: "2026-06-01T12:00:00.000Z",
    provider: "openai",
    model: "gpt-5.5",
    project: "alpha",
    agent: "codex",
    command: "review",
    inputTokens: 1_000_000,
    cachedInputTokens: 0,
    outputTokens: 100_000,
    metadata: { session_id: "s1" }
  },
  {
    timestamp: "2026-05-30T12:00:00.000Z",
    provider: "anthropic",
    model: "claude-sonnet",
    project: "beta",
    agent: "claude-code",
    command: "build",
    inputTokens: 500_000,
    cachedInputTokens: 100_000,
    outputTokens: 200_000,
    metadata: { session_id: "s2" }
  },
  {
    timestamp: "2026-05-01T12:00:00.000Z",
    provider: "openai",
    model: "gpt-5.5",
    project: "alpha",
    agent: "codex",
    command: "old-run",
    inputTokens: 5_000_000,
    cachedInputTokens: 0,
    outputTokens: 0,
    metadata: { session_id: "old" }
  }
];

describe("aggregateReport", () => {
  it("aggregates totals, projects, provider models, commands, and recent sessions", () => {
    const report = aggregateReport(records, prices, {
      now: new Date("2026-06-01T12:00:00.000Z"),
      since: "7d"
    });

    expect(report.recordCount).toBe(2);
    expect(report.totalCost).toBeCloseTo(7.8);
    expect(report.totalTokens).toBe(1_900_000);
    expect(report.byProject.map((row) => [row.key, row.cost])).toEqual([
      ["beta", 4.8],
      ["alpha", 3]
    ]);
    expect(report.byProviderModel.map((row) => row.key)).toEqual([
      "anthropic/claude-sonnet",
      "openai/gpt-5.5"
    ]);
    expect(report.byCommand.map((row) => row.key)).toEqual(["build", "review"]);
    expect(report.recentSessions.map((session) => session.sessionId)).toEqual(["s1", "s2"]);
  });

  it("filters by project", () => {
    const report = aggregateReport(records, prices, {
      project: "alpha"
    });

    expect(report.recordCount).toBe(2);
    expect(report.totalCost).toBeCloseTo(13);
    expect(report.byProject).toHaveLength(1);
  });
});
