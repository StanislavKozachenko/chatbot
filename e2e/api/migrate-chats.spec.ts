import { test, expect } from "@playwright/test"
import { login } from "../helpers"

const ANONYMOUS_USER_ID = "00000000-0000-0000-0000-000000000000"

test.describe("API /api/auth/migrate-chats", () => {
  test("returns 401 without auth", async ({ page }) => {
    const res = await page.request.post("/api/auth/migrate-chats", {
      data: { anonymousUserId: ANONYMOUS_USER_ID },
    })
    expect(res.status()).toBe(401)
  })

  test.describe("authenticated", () => {
    test.beforeEach(async ({ page }) => {
      await login(page)
    })

    test("rejects malformed anonymousUserId", async ({ page }) => {
      const res = await page.request.post("/api/auth/migrate-chats", {
        data: { anonymousUserId: "not-a-uuid" },
      })
      expect(res.status()).toBe(400)
    })

    test("rejects missing anonymous token", async ({ page }) => {
      const res = await page.request.post("/api/auth/migrate-chats", {
        data: { anonymousUserId: ANONYMOUS_USER_ID },
      })
      expect(res.status()).toBe(401)
    })

    test("rejects invalid anonymous token", async ({ page }) => {
      const res = await page.request.post("/api/auth/migrate-chats", {
        headers: { "x-anonymous-access-token": "not-a-token" },
        data: { anonymousUserId: ANONYMOUS_USER_ID },
      })
      expect(res.status()).toBe(403)
    })
  })
})
