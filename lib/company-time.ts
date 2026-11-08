/** Business dates are wall dates in the establishment timezone, never browser-local. */
export function companyDate(timezone: string, instant: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(instant);
}
export function companyDateTime(value: string, timezone: string): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: timezone, dateStyle: "short", timeStyle: "short" }).format(new Date(value));
}
