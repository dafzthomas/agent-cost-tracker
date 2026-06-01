import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { AgentCostDatabase } from "./db.js";

export interface AppConfig {
  database: string;
}

export interface OpenDatabaseOptions {
  cwd?: string;
  dbPath?: string;
  init?: boolean;
}

export const DEFAULT_CONFIG_DIR = ".act";
export const DEFAULT_CONFIG_FILE = "config.json";
export const DEFAULT_DATABASE_FILE = "agent-cost-tracker.sqlite";

export function configPath(cwd = process.cwd()): string {
  return join(cwd, DEFAULT_CONFIG_DIR, DEFAULT_CONFIG_FILE);
}

export function defaultDatabasePath(cwd = process.cwd()): string {
  return join(cwd, DEFAULT_CONFIG_DIR, DEFAULT_DATABASE_FILE);
}

export function readConfig(cwd = process.cwd()): AppConfig | undefined {
  const path = configPath(cwd);
  if (!existsSync(path)) {
    return undefined;
  }

  const parsed = JSON.parse(readFileSync(path, "utf8")) as unknown;
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error(`${path} must contain a JSON object`);
  }

  const database = (parsed as Record<string, unknown>).database;
  if (typeof database !== "string" || !database.trim()) {
    throw new Error(`${path} must define a database path`);
  }

  return { database };
}

export function writeConfig(cwd = process.cwd(), config: AppConfig = { database: join(DEFAULT_CONFIG_DIR, DEFAULT_DATABASE_FILE) }): string {
  const path = configPath(cwd);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(config, null, 2)}\n`);
  return path;
}

export function resolveConfiguredDatabasePath(options: OpenDatabaseOptions = {}): string {
  const cwd = options.cwd ?? process.cwd();
  if (options.dbPath) {
    return resolve(cwd, options.dbPath);
  }

  const config = readConfig(cwd);
  if (config) {
    return isAbsolute(config.database) ? config.database : resolve(cwd, config.database);
  }

  return defaultDatabasePath(cwd);
}

export async function openConfiguredDatabase(options: OpenDatabaseOptions = {}): Promise<AgentCostDatabase> {
  const cwd = options.cwd ?? process.cwd();
  const dbPath = resolveConfiguredDatabasePath(options);
  if (options.init && !existsSync(configPath(cwd))) {
    writeConfig(cwd, {
      database: options.dbPath ?? join(DEFAULT_CONFIG_DIR, DEFAULT_DATABASE_FILE)
    });
  }

  const db = await AgentCostDatabase.open(dbPath);
  if (options.init || existsSync(configPath(cwd)) || !existsSync(dbPath)) {
    await db.init();
  }
  return db;
}
