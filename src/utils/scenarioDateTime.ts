export function parseScenarioRunDate(value: string): Date {
  const normalized = value.trim().replace(/^(\d{4}-\d{2}-\d{2}) /, '$1T');
  // The formatted-results endpoint omits the timezone from the stored UTC date.
  const isUnzonedTimestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(normalized);
  return new Date(isUnzonedTimestamp ? `${normalized}Z` : normalized);
}

export function formatScenarioRunDate(value: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat('tr-TR', {
    ...options,
    timeZone: 'Europe/Istanbul',
  }).format(parseScenarioRunDate(value));
}
