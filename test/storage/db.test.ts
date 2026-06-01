import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { AgentCostDatabase } from "../../src/storage/db.js";
import type { UsageRecord } from "../../src/core/types.js";

let tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs) {
    rmSync(dir, { recursive: true, force: true });
  }
  tempDirs = [];
});

describe("AgentCostDatabase", () => {
  it("initializes SQLite storage, seeds prices, persists records, and updates prices", async () => {
    const dir = mkdtempSync(join(tmpdir(), "act-db-"));
    tempDirs.push(dir);
    const dbPath = join(dir, "agent-cost-tracker.sqlite");
    const db = await AgentCostDatabase.open(dbPath);
    await db.init();

    expect((await db.listPrices()).length).toBeGreaterThan(0);

    const record: UsageRecord = {
      timestamp: "2026-06-01T12:00:00.000Z",
      provider: "openai",
      model: "gpt-5.5",
      project: "alpha",
      agent: "codex",
      command: "record",
      inputTokens: 1000,
      cachedInputTokens: 200,
      outputTokens: 300,
      metadata: { session_id: "s1" }
    };

    await db.insertRecords([record]);
    const records = await db.listRecords();

    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject(record);

    await db.upsertPrice({
      provider: "test",
      model: "model-a",
      inputPricePerMillion: 1.25,
      cachedInputPricePerMillion: 0.25,
      outputPricePerMillion: 5
    });

    expect(await db.getPrice("test", "model-a")).toMatchObject({
      inputPricePerMillion: 1.25,
      cachedInputPricePerMillion: 0.25,
      outputPricePerMillion: 5
    });
  });
});
