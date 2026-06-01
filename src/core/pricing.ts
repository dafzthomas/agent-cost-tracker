import { readFileSync } from "node:fs";
import type { ModelPrice } from "./types.js";

export function readDefaultPrices(): ModelPrice[] {
  const seedUrl = new URL("../../seed/prices.json", import.meta.url);
  const parsed = JSON.parse(readFileSync(seedUrl, "utf8")) as unknown;
  if (!Array.isArray(parsed)) {
    throw new Error("seed/prices.json must contain an array");
  }
  return parsed.map((item) => normalizePrice(item));
}

function normalizePrice(item: unknown): ModelPrice {
  if (typeof item !== "object" || item === null || Array.isArray(item)) {
    throw new Error("Invalid price entry in seed/prices.json");
  }
  const raw = item as Record<string, unknown>;
  const provider = stringValue(raw.provider);
  const model = stringValue(raw.model);
  const inputPricePerMillion = numberValue(raw.inputPricePerMillion);
  const outputPricePerMillion = numberValue(raw.outputPricePerMillion);
  const cachedInputPricePerMillion =
    raw.cachedInputPricePerMillion === undefined ? undefined : numberValue(raw.cachedInputPricePerMillion);

  if (!provider || !model || inputPricePerMillion === undefined || outputPricePerMillion === undefined) {
    throw new Error("Invalid price entry in seed/prices.json");
  }

  return {
    provider,
    model,
    inputPricePerMillion,
    cachedInputPricePerMillion,
    outputPricePerMillion,
    currency: stringValue(raw.currency) ?? "USD"
  };
}

function stringValue(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function numberValue(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}
