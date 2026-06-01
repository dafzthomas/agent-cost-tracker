import type { AppWarning, UsageRecord } from "../core/types.js";

interface ParseOptions {
  sourceName?: string;
  defaults?: Partial<Pick<UsageRecord, "project" | "agent" | "command">>;
}

export interface ParseResult {
  records: UsageRecord[];
  warnings: AppWarning[];
}

type RawObject = Record<string, unknown>;

export function parseUsageRecords(input: string, options: ParseOptions = {}): ParseResult {
  const trimmed = input.trim();
  if (!trimmed) {
    return { records: [], warnings: [] };
  }

  if (trimmed.startsWith("[")) {
    return parseJsonArray(trimmed, options);
  }

  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (!isObject(parsed)) {
        return {
          records: [],
          warnings: [warning("unsupported_record", "Expected a JSON object.", options, 1)]
        };
      }
      const normalized = normalizeUsageObject(parsed, options, 1);
      return normalized.record
        ? { records: [normalized.record], warnings: normalized.warnings }
        : { records: [], warnings: normalized.warnings };
    } catch {
      return parseJsonLines(input, options);
    }
  }

  return parseJsonLines(input, options);
}

function parseJsonArray(input: string, options: ParseOptions): ParseResult {
  const warnings: AppWarning[] = [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(input);
  } catch {
    return {
      records: [],
      warnings: [warning("invalid_json", "Invalid JSON array.", options)]
    };
  }

  if (!Array.isArray(parsed)) {
    return {
      records: [],
      warnings: [warning("unsupported_record", "Expected a JSON array.", options)]
    };
  }

  const records: UsageRecord[] = [];
  parsed.forEach((item, index) => {
    if (!isObject(item)) {
      warnings.push(warning("unsupported_record", "Expected an object in JSON array.", options, index + 1));
      return;
    }
    const normalized = normalizeUsageObject(item, options, index + 1);
    warnings.push(...normalized.warnings);
    if (normalized.record) {
      records.push(normalized.record);
    }
  });

  return { records, warnings };
}

function parseJsonLines(input: string, options: ParseOptions): ParseResult {
  const records: UsageRecord[] = [];
  const warnings: AppWarning[] = [];

  input.split(/\r?\n/).forEach((line, index) => {
    const lineNumber = index + 1;
    const trimmed = line.trim();
    if (!trimmed) {
      return;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      warnings.push(warning("invalid_json", "Invalid JSON line.", options, lineNumber));
      return;
    }

    if (!isObject(parsed)) {
      warnings.push(warning("unsupported_record", "Expected a JSON object per line.", options, lineNumber));
      return;
    }

    const normalized = normalizeUsageObject(parsed, options, lineNumber);
    warnings.push(...normalized.warnings);
    if (normalized.record) {
      records.push(normalized.record);
    }
  });

  return { records, warnings };
}

function normalizeUsageObject(
  raw: RawObject,
  options: ParseOptions,
  line?: number
): { record?: UsageRecord; warnings: AppWarning[] } {
  const warnings: AppWarning[] = [];
  const provider = readString(raw, "provider") ?? inferProvider(raw);
  const model = readString(raw, "model");
  const timestamp = normalizeTimestamp(raw);

  if (!provider) {
    warnings.push(warning("missing_required_field", "Missing provider.", options, line, "provider"));
  }
  if (!model) {
    warnings.push(warning("missing_required_field", "Missing model.", options, line, "model"));
  }
  if (!timestamp) {
    warnings.push(warning("invalid_timestamp", "Missing or invalid timestamp.", options, line, "timestamp"));
  }

  if (!provider || !model || !timestamp) {
    return { warnings };
  }

  const hasNestedUsage = isObject(raw.usage);
  const usage = hasNestedUsage ? raw.usage as RawObject : raw;
  const promptDetails = isObject(usage.prompt_tokens_details) ? usage.prompt_tokens_details : {};
  const rawInputTokens = readNumber(raw, "input_tokens", "inputTokens")
    ?? readNumber(usage, "input_tokens", "inputTokens", "prompt_tokens", "promptTokens")
    ?? 0;
  const outputTokens = readNumber(raw, "output_tokens", "outputTokens")
    ?? readNumber(usage, "output_tokens", "outputTokens", "completion_tokens", "completionTokens")
    ?? 0;
  const cachedInputTokens = readNumber(raw, "cached_input_tokens", "cachedInputTokens")
    ?? readNumber(usage, "cached_input_tokens", "cachedInputTokens", "cached_tokens", "cachedTokens")
    ?? readNumber(promptDetails, "cached_tokens", "cachedTokens")
    ?? 0;
  const inputTokens = hasNestedUsage ? Math.max(rawInputTokens - cachedInputTokens, 0) : rawInputTokens;

  const metadata = isObject(raw.metadata) ? { ...raw.metadata } : {};
  const record: UsageRecord = {
    timestamp,
    provider,
    model,
    project: readString(raw, "project") ?? options.defaults?.project,
    agent: readString(raw, "agent") ?? options.defaults?.agent,
    command: readString(raw, "command") ?? options.defaults?.command,
    inputTokens,
    cachedInputTokens,
    outputTokens,
    metadata
  };

  return { record, warnings };
}

function normalizeTimestamp(raw: RawObject): string | undefined {
  const timestamp = readString(raw, "timestamp") ?? readString(raw, "created_at", "createdAt");
  if (timestamp) {
    const parsed = new Date(timestamp);
    return Number.isNaN(parsed.valueOf()) ? undefined : parsed.toISOString();
  }

  const created = readNumber(raw, "created");
  if (created !== undefined) {
    const parsed = new Date(created * 1000);
    return Number.isNaN(parsed.valueOf()) ? undefined : parsed.toISOString();
  }

  return undefined;
}

function inferProvider(raw: RawObject): string | undefined {
  return isObject(raw.usage) ? "openai" : undefined;
}

function readString(raw: RawObject, ...keys: string[]): string | undefined {
  for (const key of keys) {
    const value = raw[key];
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }
  return undefined;
}

function readNumber(raw: RawObject, ...keys: string[]): number | undefined {
  for (const key of keys) {
    const value = raw[key];
    if (typeof value === "number") {
      return value;
    }
    if (typeof value === "string" && value.trim() !== "" && !Number.isNaN(Number(value))) {
      return Number(value);
    }
  }
  return undefined;
}

function isObject(value: unknown): value is RawObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function warning(
  code: AppWarning["code"],
  message: string,
  options: ParseOptions,
  line?: number,
  field?: string
): AppWarning {
  return {
    code,
    message,
    source: options.sourceName,
    line,
    field
  };
}
