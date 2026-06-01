export type WarningCode =
  | "invalid_token_count"
  | "missing_price"
  | "missing_cached_price"
  | "invalid_json"
  | "missing_required_field"
  | "invalid_timestamp"
  | "unsupported_record";

export interface AppWarning {
  code: WarningCode;
  message: string;
  field?: string;
  line?: number;
  source?: string;
}

export interface UsageRecord {
  timestamp: string;
  provider: string;
  model: string;
  project?: string;
  agent?: string;
  command?: string;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  metadata: Record<string, unknown>;
}

export interface ModelPrice {
  provider: string;
  model: string;
  inputPricePerMillion: number;
  outputPricePerMillion: number;
  cachedInputPricePerMillion?: number;
  currency?: "USD" | string;
}

export interface CostBreakdown {
  input: number;
  cachedInput: number;
  output: number;
  total: number;
}

export interface CostResult {
  cost: CostBreakdown;
  warnings: AppWarning[];
}
