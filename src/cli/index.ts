#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { Command, InvalidArgumentError } from "commander";
import { parseUsageRecords } from "../importers/usage.js";
import { aggregateReport } from "../reports/aggregate.js";
import { renderMarkdownReport } from "../reports/markdown.js";
import { renderCliReport, renderPriceTable } from "../reports/table.js";
import { startDashboard } from "../dashboard/server.js";
import {
  defaultDatabasePath,
  openConfiguredDatabase,
  resolveConfiguredDatabasePath,
  writeConfig
} from "../storage/config.js";
import type { UsageRecord } from "../core/types.js";

interface GlobalOptions {
  db?: string;
}

export function createProgram(): Command {
  const program = new Command();
  program
    .name("act")
    .description("Local-first AI agent and model cost tracker")
    .version("0.1.0")
    .option("--db <path>", "SQLite database path override");

  program
    .command("init")
    .description("Create local config and initialize the SQLite database")
    .action(async () => {
      const dbPath = globalOptions(program).db
        ? resolveConfiguredDatabasePath({ dbPath: globalOptions(program).db })
        : defaultDatabasePath(process.cwd());
      writeConfig(process.cwd(), { database: relativeConfigDatabasePath(dbPath) });
      const db = await openConfiguredDatabase({ dbPath, init: true });
      db.close();
      console.log(`Initialized Agent Cost Tracker`);
      console.log(`Config: .act/config.json`);
      console.log(`Database: ${dbPath}`);
    });

  program
    .command("record")
    .description("Record one usage event manually")
    .requiredOption("--provider <provider>", "provider name, e.g. openai")
    .requiredOption("--model <model>", "model name")
    .option("--project <name>", "project name")
    .option("--agent <name>", "agent or wrapper name")
    .option("--command <name>", "command name")
    .option("--session <id>", "session id stored in metadata")
    .option("--timestamp <iso>", "ISO timestamp; defaults to now")
    .option("--input-tokens <count>", "input tokens", parseNonNegativeNumber, 0)
    .option("--cached-input-tokens <count>", "cached input tokens", parseNonNegativeNumber, 0)
    .option("--output-tokens <count>", "output tokens", parseNonNegativeNumber, 0)
    .option("--metadata <json>", "additional metadata JSON object")
    .action(async (options) => {
      const record = manualRecord(options);
      const db = await openConfiguredDatabase({ dbPath: globalOptions(program).db, init: true });
      await db.insertRecords([record]);
      db.close();
      console.log(`Recorded ${record.provider}/${record.model} usage for ${record.project ?? "(unknown project)"}.`);
    });

  program
    .command("import")
    .description("Import JSONL or JSON usage records")
    .argument("<file>", "JSONL or JSON usage file")
    .option("--dry-run", "parse and preview without writing records")
    .option("--project <name>", "default project for imported records")
    .option("--agent <name>", "default agent for imported records")
    .option("--command <name>", "default command for imported records")
    .action(async (file, options) => {
      const input = readFileSync(file, "utf8");
      const result = parseUsageRecords(input, {
        sourceName: file,
        defaults: {
          project: options.project,
          agent: options.agent,
          command: options.command
        }
      });

      printWarnings(result.warnings);
      console.log(`Parsed ${result.records.length.toLocaleString()} records from ${file}.`);
      if (options.dryRun) {
        console.log("Dry run: no records written.");
        return;
      }

      const db = await openConfiguredDatabase({ dbPath: globalOptions(program).db, init: true });
      await db.insertRecords(result.records);
      db.close();
      console.log(`Imported ${result.records.length.toLocaleString()} records.`);
    });

  program
    .command("report")
    .description("Print a cost summary")
    .option("--since <range>", "relative range such as 7d, 24h, 2w, or an ISO date")
    .option("--project <name>", "filter by project")
    .option("--session <id>", "filter by session id")
    .action(async (options) => {
      const report = await loadReport(program, options);
      process.stdout.write(renderCliReport(report));
    });

  program
    .command("export")
    .description("Export a summary report")
    .option("--format <format>", "markdown or json", "markdown")
    .option("--since <range>", "relative range such as 7d, 24h, 2w, or an ISO date")
    .option("--project <name>", "filter by project")
    .option("--session <id>", "filter by session id")
    .option("--out <file>", "write output to a file")
    .action(async (options) => {
      const report = await loadReport(program, options);
      const format = String(options.format).toLowerCase();
      const output =
        format === "json"
          ? `${JSON.stringify(report, null, 2)}\n`
          : format === "markdown" || format === "md"
            ? renderMarkdownReport(report)
            : undefined;

      if (!output) {
        throw new Error(`Unsupported export format: ${options.format}`);
      }

      if (options.out) {
        writeFileSync(options.out, output);
        console.log(`Wrote ${options.out}`);
      } else {
        process.stdout.write(output);
      }
    });

  program
    .command("models")
    .description("List configured model prices")
    .action(async () => {
      const db = await openConfiguredDatabase({ dbPath: globalOptions(program).db, init: true });
      const prices = await db.listPrices();
      db.close();
      process.stdout.write(`${renderPriceTable(prices)}\n`);
    });

  const prices = program.command("prices").description("Manage model prices");
  prices
    .command("set")
    .description("Set model pricing")
    .argument("<provider>", "provider name")
    .argument("<model>", "model name")
    .requiredOption("--input <price>", "input price per million tokens", parseNonNegativeNumber)
    .requiredOption("--output <price>", "output price per million tokens", parseNonNegativeNumber)
    .option("--cached-input <price>", "cached input price per million tokens", parseNonNegativeNumber)
    .action(async (provider, model, options) => {
      const db = await openConfiguredDatabase({ dbPath: globalOptions(program).db, init: true });
      await db.upsertPrice({
        provider,
        model,
        inputPricePerMillion: options.input,
        cachedInputPricePerMillion: options.cachedInput,
        outputPricePerMillion: options.output,
        currency: "USD"
      });
      db.close();
      console.log(`Updated price for ${provider}/${model}.`);
    });

  program
    .command("dashboard")
    .description("Start a local dashboard")
    .option("--port <port>", "port to listen on", parsePort, 4317)
    .action(async (options) => {
      await startDashboard({
        port: options.port,
        dbPath: globalOptions(program).db
      });
    });

  return program;
}

async function loadReport(program: Command, options: { since?: string; project?: string; session?: string }) {
  const db = await openConfiguredDatabase({ dbPath: globalOptions(program).db, init: true });
  const [records, prices] = await Promise.all([db.listRecords(), db.listPrices()]);
  db.close();
  return aggregateReport(records, prices, {
    since: options.since,
    project: options.project,
    session: options.session
  });
}

function manualRecord(options: Record<string, unknown>): UsageRecord {
  const timestamp = typeof options.timestamp === "string" ? new Date(options.timestamp) : new Date();
  if (Number.isNaN(timestamp.valueOf())) {
    throw new Error(`Invalid timestamp: ${String(options.timestamp)}`);
  }

  const metadata = parseMetadataOption(options.metadata);
  if (typeof options.session === "string" && options.session.trim()) {
    metadata.session_id = options.session.trim();
  }

  return {
    timestamp: timestamp.toISOString(),
    provider: requiredString(options.provider, "provider"),
    model: requiredString(options.model, "model"),
    project: optionalString(options.project),
    agent: optionalString(options.agent),
    command: optionalString(options.command),
    inputTokens: numberOption(options.inputTokens),
    cachedInputTokens: numberOption(options.cachedInputTokens),
    outputTokens: numberOption(options.outputTokens),
    metadata
  };
}

function parseMetadataOption(value: unknown): Record<string, unknown> {
  if (value === undefined) {
    return {};
  }
  if (typeof value !== "string") {
    throw new Error("--metadata must be a JSON object");
  }
  const parsed = JSON.parse(value) as unknown;
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("--metadata must be a JSON object");
  }
  return parsed as Record<string, unknown>;
}

function parseNonNegativeNumber(value: string): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new InvalidArgumentError("must be a non-negative number");
  }
  return parsed;
}

function parsePort(value: string): number {
  const parsed = parseNonNegativeNumber(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65_535) {
    throw new InvalidArgumentError("must be a valid TCP port");
  }
  return parsed;
}

function requiredString(value: unknown, name: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`Missing required ${name}`);
  }
  return value.trim();
}

function optionalString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function numberOption(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function printWarnings(warnings: { message: string; line?: number; source?: string }[]): void {
  for (const warning of warnings) {
    const location = [warning.source, warning.line ? `line ${warning.line}` : undefined].filter(Boolean).join(":");
    console.warn(`Warning${location ? ` (${location})` : ""}: ${warning.message}`);
  }
}

function globalOptions(program: Command): GlobalOptions {
  return program.opts<GlobalOptions>();
}

function relativeConfigDatabasePath(dbPath: string): string {
  const cwd = `${process.cwd()}/`;
  return dbPath.startsWith(cwd) ? dbPath.slice(cwd.length) : dbPath;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  createProgram().parseAsync(process.argv).catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
