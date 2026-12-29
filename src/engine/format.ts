/**
 * es-CL number formatting helpers shared by UI copy, request text and .ics files.
 * Chilean Spanish uses a comma as the decimal separator; this module guarantees
 * every locale-facing number goes through one place instead of ad-hoc `.toFixed()`.
 */

export function formatDecimalEs(value: number, fractionDigits: number): string {
  return value.toFixed(fractionDigits).replace('.', ',');
}

export function formatNumberEs(value: number): string {
  return Number.isInteger(value) ? String(value) : String(value).replace('.', ',');
}

export function formatMultiplierEs(value: number, fractionDigits = 1): string {
  return `${formatDecimalEs(value, fractionDigits)}×`;
}
