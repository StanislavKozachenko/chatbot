import { describe, it, expect } from "vitest"
import { ANONYMOUS_TOKEN_HEADER, getAnonymousToken, parseMigrateChatsBody } from "./migrate-chats"

describe("parseMigrateChatsBody", () => {
  it("returns a valid anonymous user id", () => {
    expect(parseMigrateChatsBody({ anonymousUserId: "00000000-0000-0000-0000-000000000001" })).toBe(
      "00000000-0000-0000-0000-000000000001"
    )
  })

  it("rejects a missing or non-string id", () => {
    expect(parseMigrateChatsBody({})).toBeNull()
    expect(parseMigrateChatsBody({ anonymousUserId: 123 })).toBeNull()
  })

  it("rejects a malformed id", () => {
    expect(parseMigrateChatsBody({ anonymousUserId: "not-a-uuid" })).toBeNull()
  })

  it("rejects null and array bodies", () => {
    expect(parseMigrateChatsBody(null)).toBeNull()
    expect(parseMigrateChatsBody([])).toBeNull()
  })
})

describe("getAnonymousToken", () => {
  it("reads the anonymous token header", () => {
    const headers = new Headers({ [ANONYMOUS_TOKEN_HEADER]: " token-123 " })
    expect(getAnonymousToken(headers)).toBe("token-123")
  })

  it("returns null when the header is missing or blank", () => {
    expect(getAnonymousToken(new Headers())).toBeNull()
    expect(getAnonymousToken(new Headers({ [ANONYMOUS_TOKEN_HEADER]: "   " }))).toBeNull()
  })
})
