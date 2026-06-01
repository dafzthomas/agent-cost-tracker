import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseUsageRecords } from "../../src/importers/usage.js";

const fixture = (name: string) =>
  readFileSync(join(import.meta.dirname, "..", "fixtures", name), "utf8");

describe("parseUsageRecords", () => {
  it("parses normalized JSONL records and ignores blank lines", () => {
    const result = parseUsageRecords(fixture("usage.normalized.jsonl"), {
      sourceName: "usage.normalized.jsonl"
    });

    expect(result.records).toHaveLength(2);
    expect(result.records[0]).toMatchObject({
      provider: "openai",
      model: "gpt-5.5",
      project: "agent-cost-tracker",
      inputTokens: 12000,
      outputTokens: 2800,
      cachedInputTokens: 4000
    });
    expect(result.warnings).toEqual([]);
  });

  it("keeps valid lines and warns about invalid JSON or missing required fields", () => {
    const result = parseUsageRecords(fixture("usage.mixed.jsonl"), {
      sourceName: "usage.mixed.jsonl"
    });

    expect(result.records).toHaveLength(1);
    expect(result.warnings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: "invalid_json", line: 2 }),
        expect.objectContaining({ code: "missing_required_field", line: 3, field: "model" })
      ])
    );
  });

  it("normalizes OpenAI-style usage objects from JSON arrays", () => {
    const result = parseUsageRecords(fixture("usage.openai.json"), {
      sourceName: "usage.openai.json",
      defaults: { project: "sdk-wrapper", agent: "codex" }
    });

    expect(result.records).toHaveLength(2);
    expect(result.records[0]).toMatchObject({
      provider: "openai",
      model: "gpt-4.1-mini",
      project: "sdk-wrapper",
      agent: "codex",
      inputTokens: 2200,
      outputTokens: 600,
      cachedInputTokens: 1000
    });
  });

  it("parses a pretty-printed single JSON usage object", () => {
    const result = parseUsageRecords(fixture("usage.pretty.json"), {
      sourceName: "usage.pretty.json"
    });

    expect(result.records).toHaveLength(1);
    expect(result.records[0]).toMatchObject({
      provider: "openai",
      model: "gpt-5.5",
      inputTokens: 12000,
      cachedInputTokens: 4000,
      outputTokens: 2800
    });
    expect(result.warnings).toEqual([]);
  });
});
