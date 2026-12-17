export const ANONYMOUS_TOKEN_HEADER = "x-anonymous-access-token"

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function parseMigrateChatsBody(input: unknown): string | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null
  const { anonymousUserId } = input as { anonymousUserId?: unknown }
  return typeof anonymousUserId === "string" && UUID_RE.test(anonymousUserId) ? anonymousUserId : null
}

export function getAnonymousToken(headers: Headers): string | null {
  const token = headers.get(ANONYMOUS_TOKEN_HEADER)?.trim()
  return token ? token : null
}
