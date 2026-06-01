import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { createRequire } from "node:module";
import { setTimeout as sleep } from "node:timers/promises";
import initSqlJs, { type Database, type SqlJsStatic } from "sql.js";
import { readDefaultPrices } from "../core/pricing.js";
import type { ModelPrice, UsageRecord } from "../core/types.js";

let sqlModule: Promise<SqlJsStatic> | undefined;

export class AgentCostDatabase {
  private closed = false;

  private constructor(
    private readonly dbPath: string,
    private readonly db: Database,
    private readonly lock?: DatabaseLock
  ) {}

  static async open(dbPath: string): Promise<AgentCostDatabase> {
    mkdirSync(dirname(dbPath), { recursive: true });
    const lock = await acquireLock(`${dbPath}.lock`);
    const SQL = await loadSqlModule();
    try {
      const db = existsSync(dbPath)
        ? new SQL.Database(readFileSync(dbPath))
        : new SQL.Database();
      return new AgentCostDatabase(dbPath, db, lock);
    } catch (error) {
      releaseLock(lock);
      throw error;
    }
  }

  async init(): Promise<void> {
    this.db.exec(SCHEMA_SQL);
    if ((await this.listPrices()).length === 0) {
      for (const price of readDefaultPrices()) {
        await this.upsertPrice(price);
      }
    }
    this.save();
  }

  async insertRecords(records: UsageRecord[]): Promise<void> {
    if (records.length === 0) {
      return;
    }

    this.db.exec("BEGIN TRANSACTION");
    try {
      const statement = this.db.prepare(`
        INSERT INTO usage_records (
          timestamp, provider, model, project, agent, command,
          input_tokens, cached_input_tokens, output_tokens, metadata_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const record of records) {
        statement.bind([
          record.timestamp,
          record.provider,
          record.model,
          record.project ?? null,
          record.agent ?? null,
          record.command ?? null,
          record.inputTokens,
          record.cachedInputTokens,
          record.outputTokens,
          JSON.stringify(record.metadata ?? {})
        ]);
        statement.step();
        statement.reset();
      }
      statement.free();
      this.db.exec("COMMIT");
      this.save();
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  async listRecords(): Promise<UsageRecord[]> {
    const rows = this.selectAll(`
      SELECT timestamp, provider, model, project, agent, command,
        input_tokens, cached_input_tokens, output_tokens, metadata_json
      FROM usage_records
      ORDER BY timestamp DESC, id DESC
    `);
    return rows.map((row) => ({
      timestamp: String(row.timestamp),
      provider: String(row.provider),
      model: String(row.model),
      project: nullableString(row.project),
      agent: nullableString(row.agent),
      command: nullableString(row.command),
      inputTokens: Number(row.input_tokens),
      cachedInputTokens: Number(row.cached_input_tokens),
      outputTokens: Number(row.output_tokens),
      metadata: parseMetadata(row.metadata_json)
    }));
  }

  async listPrices(): Promise<ModelPrice[]> {
    const rows = this.selectAll(`
      SELECT provider, model, input_price_per_million, cached_input_price_per_million,
        output_price_per_million, currency
      FROM model_prices
      ORDER BY provider, model
    `);
    return rows.map((row) => ({
      provider: String(row.provider),
      model: String(row.model),
      inputPricePerMillion: Number(row.input_price_per_million),
      cachedInputPricePerMillion:
        row.cached_input_price_per_million === null || row.cached_input_price_per_million === undefined
          ? undefined
          : Number(row.cached_input_price_per_million),
      outputPricePerMillion: Number(row.output_price_per_million),
      currency: String(row.currency ?? "USD")
    }));
  }

  async getPrice(provider: string, model: string): Promise<ModelPrice | undefined> {
    const statement = this.db.prepare(`
      SELECT provider, model, input_price_per_million, cached_input_price_per_million,
        output_price_per_million, currency
      FROM model_prices
      WHERE lower(provider) = lower(?) AND lower(model) = lower(?)
    `);
    statement.bind([provider, model]);
    try {
      if (!statement.step()) {
        return undefined;
      }
      const row = statement.getAsObject();
      return {
        provider: String(row.provider),
        model: String(row.model),
        inputPricePerMillion: Number(row.input_price_per_million),
        cachedInputPricePerMillion:
          row.cached_input_price_per_million === null || row.cached_input_price_per_million === undefined
            ? undefined
            : Number(row.cached_input_price_per_million),
        outputPricePerMillion: Number(row.output_price_per_million),
        currency: String(row.currency ?? "USD")
      };
    } finally {
      statement.free();
    }
  }

  async upsertPrice(price: ModelPrice): Promise<void> {
    const statement = this.db.prepare(`
      INSERT INTO model_prices (
        provider, model, input_price_per_million, cached_input_price_per_million,
        output_price_per_million, currency, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(provider, model) DO UPDATE SET
        input_price_per_million = excluded.input_price_per_million,
        cached_input_price_per_million = excluded.cached_input_price_per_million,
        output_price_per_million = excluded.output_price_per_million,
        currency = excluded.currency,
        updated_at = excluded.updated_at
    `);
    statement.bind([
      price.provider,
      price.model,
      price.inputPricePerMillion,
      price.cachedInputPricePerMillion ?? null,
      price.outputPricePerMillion,
      price.currency ?? "USD",
      new Date().toISOString()
    ]);
    try {
      statement.step();
      this.save();
    } finally {
      statement.free();
    }
  }

  close(): void {
    if (this.closed) {
      return;
    }
    this.db.close();
    releaseLock(this.lock);
    this.closed = true;
  }

  private selectAll(sql: string): Record<string, unknown>[] {
    const statement = this.db.prepare(sql);
    const rows: Record<string, unknown>[] = [];
    try {
      while (statement.step()) {
        rows.push(statement.getAsObject());
      }
    } finally {
      statement.free();
    }
    return rows;
  }

  private save(): void {
    mkdirSync(dirname(this.dbPath), { recursive: true });
    const tempPath = `${this.dbPath}.${process.pid}.${Date.now()}.tmp`;
    writeFileSync(tempPath, Buffer.from(this.db.export()));
    renameSync(tempPath, this.dbPath);
  }
}

interface DatabaseLock {
  fd: number;
  path: string;
}

async function acquireLock(path: string): Promise<DatabaseLock> {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    try {
      const fd = openSync(path, "wx");
      writeFileSync(fd, `${process.pid}\n${new Date().toISOString()}\n`);
      return { fd, path };
    } catch (error) {
      if (!isFileExistsError(error)) {
        throw error;
      }
      await sleep(50);
    }
  }
  throw new Error(`Timed out waiting for database lock: ${path}`);
}

function releaseLock(lock: DatabaseLock | undefined): void {
  if (!lock) {
    return;
  }
  try {
    closeSync(lock.fd);
  } finally {
    rmSync(lock.path, { force: true });
  }
}

function isFileExistsError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "EEXIST";
}

async function loadSqlModule(): Promise<SqlJsStatic> {
  if (!sqlModule) {
    const require = createRequire(import.meta.url);
    const wasmPath = require.resolve("sql.js/dist/sql-wasm.wasm");
    sqlModule = initSqlJs({ locateFile: () => wasmPath });
  }
  return sqlModule;
}

function nullableString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function parseMetadata(value: unknown): Record<string, unknown> {
  if (typeof value !== "string") {
    return {};
  }
  try {
    const parsed = JSON.parse(value) as unknown;
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

const SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS usage_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp TEXT NOT NULL,
    provider TEXT NOT NULL,
    model TEXT NOT NULL,
    project TEXT,
    agent TEXT,
    command TEXT,
    input_tokens REAL NOT NULL DEFAULT 0,
    cached_input_tokens REAL NOT NULL DEFAULT 0,
    output_tokens REAL NOT NULL DEFAULT 0,
    metadata_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );

  CREATE INDEX IF NOT EXISTS idx_usage_records_timestamp ON usage_records(timestamp);
  CREATE INDEX IF NOT EXISTS idx_usage_records_project ON usage_records(project);
  CREATE INDEX IF NOT EXISTS idx_usage_records_provider_model ON usage_records(provider, model);

  CREATE TABLE IF NOT EXISTS model_prices (
    provider TEXT NOT NULL,
    model TEXT NOT NULL,
    input_price_per_million REAL NOT NULL,
    cached_input_price_per_million REAL,
    output_price_per_million REAL NOT NULL,
    currency TEXT NOT NULL DEFAULT 'USD',
    updated_at TEXT NOT NULL,
    PRIMARY KEY (provider, model)
  );
`;
