import { describe, expect, it } from "vitest";
import { calculateRecordCost } from "../../src/core/cost.js";
import type { ModelPrice, UsageRecord } from "../../src/core/types.js";

const baseRecord: UsageRecord = {
  timestamp: "2026-06-01T12:00:00.000Z",
  provider: "openai",
  model: "gpt-5.5",
  project: "agent-cost-tracker",
  agent: "codex",
  command: "review-pr",
  inputTokens: 1_000_000,
  cachedInputTokens: 500_000,
  outputTokens: 250_000,
  metadata: { session_id: "abc123" }
};

const basePrice: ModelPrice = {
  provider: "openai",
  model: "gpt-5.5",
  inputPricePerMillion: 2,
  cachedInputPricePerMillion: 0.5,
  outputPricePerMillion: 10
};

describe("calculateRecordCost", () => {
  it("calculates input, cached input, output, and total costs", () => {
    const result = calculateRecordCost(baseRecord, basePrice);

    expect(result.cost.input).toBe(2);
    expect(result.cost.cachedInput).toBe(0.25);
    expect(result.cost.output).toBe(2.5);
    expect(result.cost.total).toBe(4.75);
    expect(result.warnings).toEqual([]);
  });

  it("uses standard input pricing for cached input when cached pricing is missing", () => {
    const priceWithoutCachedRate = {
      ...basePrice,
      cachedInputPricePerMillion: undefined
    };

    const result = calculateRecordCost(baseRecord, priceWithoutCachedRate);

    expect(result.cost.cachedInput).toBe(1);
    expect(result.cost.total).toBe(5.5);
    expect(result.warnings).toContainEqual(
      expect.objectContaining({ code: "missing_cached_price" })
    );
  });

  it("returns zero cost and a warning for unknown model pricing", () => {
    const result = calculateRecordCost(baseRecord, undefined);

    expect(result.cost.total).toBe(0);
    expect(result.warnings).toContainEqual(
      expect.objectContaining({ code: "missing_price" })
    );
  });

  it("ignores malformed token counts and reports field-specific warnings", () => {
    const record = {
      ...baseRecord,
      inputTokens: -10,
      cachedInputTokens: Number.NaN,
      outputTokens: 1000.2
    };

    const result = calculateRecordCost(record, basePrice);

    expect(result.cost.input).toBe(0);
    expect(result.cost.cachedInput).toBe(0);
    expect(result.cost.output).toBeCloseTo(0.010002);
    expect(result.warnings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "invalid_token_count", field: "inputTokens" }),
        expect.objectContaining({ code: "invalid_token_count", field: "cachedInputTokens" })
      ])
    );
  });
});
