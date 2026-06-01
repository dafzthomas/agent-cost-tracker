import { describe, expect, it } from "vitest";
import { renderMarkdownReport } from "../../src/reports/markdown.js";
import type { ReportSummary } from "../../src/reports/types.js";

describe("renderMarkdownReport", () => {
  it("renders a compact Markdown report with totals, breakdowns, and warnings", () => {
    const report: ReportSummary = {
      generatedAt: "2026-06-01T12:00:00.000Z",
      filters: { since: "7d" },
      recordCount: 2,
      totalTokens: 1900000,
      totalCost: 7.8,
      byProject: [{ key: "alpha", cost: 3, tokens: 1100000, records: 1 }],
      byProviderModel: [{ key: "openai/gpt-5.5", cost: 3, tokens: 1100000, records: 1 }],
      byCommand: [{ key: "review", cost: 3, tokens: 1100000, records: 1 }],
      recentSessions: [
        {
          sessionId: "s1",
          project: "alpha",
          providerModel: "openai/gpt-5.5",
          cost: 3,
          tokens: 1100000,
          records: 1,
          lastSeen: "2026-06-01T12:00:00.000Z"
        }
      ],
      warnings: [{ code: "missing_cached_price", message: "Cached input used standard input pricing." }]
    };

    const markdown = renderMarkdownReport(report);

    expect(markdown).toContain("# Agent Cost Report");
    expect(markdown).toContain("Total cost: **$7.800000**");
    expect(markdown).toContain("| alpha | $3.000000 | 1,100,000 | 1 |");
    expect(markdown).toContain("Cached input used standard input pricing.");
  });
});
