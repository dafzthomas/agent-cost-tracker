import type { AppWarning, CostBreakdown, CostResult, ModelPrice, UsageRecord } from "./types.js";

const ZERO_COST: CostBreakdown = {
  input: 0,
  cachedInput: 0,
  output: 0,
  total: 0
};

export function calculateRecordCost(record: UsageRecord, price: ModelPrice | undefined): CostResult {
  const warnings: AppWarning[] = [];
  const inputTokens = validTokenCount(record.inputTokens, "inputTokens", warnings);
  const cachedInputTokens = validTokenCount(record.cachedInputTokens, "cachedInputTokens", warnings);
  const outputTokens = validTokenCount(record.outputTokens, "outputTokens", warnings);

  if (!price) {
    warnings.push({
      code: "missing_price",
      message: `Missing price for ${record.provider}/${record.model}.`
    });
    return { cost: { ...ZERO_COST }, warnings };
  }

  const cachedInputPrice = price.cachedInputPricePerMillion ?? price.inputPricePerMillion;
  if (cachedInputTokens > 0 && price.cachedInputPricePerMillion === undefined) {
    warnings.push({
      code: "missing_cached_price",
      message: `Missing cached input price for ${record.provider}/${record.model}; used standard input pricing.`
    });
  }

  const cost = {
    input: costForTokens(inputTokens, price.inputPricePerMillion),
    cachedInput: costForTokens(cachedInputTokens, cachedInputPrice),
    output: costForTokens(outputTokens, price.outputPricePerMillion),
    total: 0
  };
  cost.total = cost.input + cost.cachedInput + cost.output;

  return { cost, warnings };
}

export function priceKey(provider: string, model: string): string {
  return `${provider.toLowerCase()}/${model.toLowerCase()}`;
}

export function buildPriceMap(prices: ModelPrice[]): Map<string, ModelPrice> {
  return new Map(prices.map((price) => [priceKey(price.provider, price.model), price]));
}

function costForTokens(tokens: number, pricePerMillion: number): number {
  return (tokens / 1_000_000) * pricePerMillion;
}

function validTokenCount(value: number, field: string, warnings: AppWarning[]): number {
  if (Number.isFinite(value) && value >= 0) {
    return value;
  }

  warnings.push({
    code: "invalid_token_count",
    field,
    message: `Invalid token count for ${field}; treated as 0.`
  });
  return 0;
}
