import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createProgram } from "../../src/cli/index.js";

let tempDirs: string[] = [];
const originalCwd = process.cwd();

afterEach(() => {
  process.chdir(originalCwd);
  for (const dir of tempDirs) {
    rmSync(dir, { recursive: true, force: true });
  }
  tempDirs = [];
});

describe("act init", () => {
  it("resets stale local config to the default project database path", async () => {
    const dir = mkdtempSync(join(tmpdir(), "act-init-"));
    tempDirs.push(dir);
    mkdirSync(join(dir, ".act"));
    const staleConfig = {
      database: join(tmpdir(), "deleted-act-db.sqlite")
    };
    writeFileSync(join(dir, ".act", "config.json"), `${JSON.stringify(staleConfig, null, 2)}\n`);

    process.chdir(dir);
    await createProgram().parseAsync(["node", "act", "init"]);

    const config = JSON.parse(readFileSync(join(dir, ".act", "config.json"), "utf8")) as { database: string };
    expect(config.database).toBe(".act/agent-cost-tracker.sqlite");
  });
});
