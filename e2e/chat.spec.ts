import { test, expect } from "@playwright/test"
import { mockChatAPI, login } from "./helpers"

test.describe("Chat", () => {
  test.beforeEach(async ({ page }) => {
    await mockChatAPI(page)
    await login(page)
  })

  test("creates a new chat", async ({ page }) => {
    await page.locator("aside").getByRole("button", { name: /new chat/i }).click()
    await page.waitForURL(/\/chat\//)
    await expect(page.locator("textarea[placeholder='Message...']")).toBeVisible()
  })

  test("sends a message and receives response", async ({ page }) => {
    await page.locator("aside").getByRole("button", { name: /new chat/i }).click()
    await page.waitForURL(/\/chat\//)

    await page.getByPlaceholder("Message...").fill("Hello there")
    await page.keyboard.press("Enter")

    await expect(page.getByText("Hello there")).toBeVisible()
    await expect(page.getByText("Test response from assistant.")).toBeVisible()
  })

  test("shows an error and retries a failed reply", async ({ page }) => {
    // First call fails, later calls fall through to the successful mock
    let calls = 0
    await page.route("/api/chat", async (route) => {
      if (++calls === 1) {
        await route.fulfill({ status: 500, contentType: "application/json", body: '{"error":"boom"}' })
      } else {
        await route.fallback()
      }
    })

    await page.locator("aside").getByRole("button", { name: /new chat/i }).click()
    await page.waitForURL(/\/chat\//)
    await page.getByPlaceholder("Message...").fill("Hello there")
    await page.keyboard.press("Enter")

    await expect(page.getByText(/something went wrong/i)).toBeVisible()
    await page.getByRole("button", { name: "Retry" }).click()

    await expect(page.getByText("Test response from assistant.")).toBeVisible()
    await expect(page.getByText(/something went wrong/i)).toHaveCount(0)
    await expect(page.getByText("Hello there")).toHaveCount(1)
  })

  test("keeps focus in the message field and names its controls", async ({ page }) => {
    await page.locator("aside").getByRole("button", { name: /new chat/i }).click()
    await page.waitForURL(/\/chat\//)

    const input = page.getByRole("textbox", { name: "Message" })
    await input.fill("Hello there")
    await expect(page.getByRole("button", { name: "Send message" })).toBeEnabled()
    await expect(page.getByRole("button", { name: "Attach image" })).toBeVisible()
    await page.keyboard.press("Enter")

    await expect(page.getByRole("log", { name: "Messages" })).toContainText("Test response from assistant.")
    await expect(input).toBeFocused()
  })

  test("can rename a chat from sidebar", async ({ page }) => {
    await page.locator("aside").getByRole("button", { name: /new chat/i }).click()
    await page.waitForURL(/\/chat\//)

    await page.getByPlaceholder("Message...").fill("Hi")
    await page.keyboard.press("Enter")
    await expect(page.getByText("Hi")).toBeVisible()

    const chatItem = page.locator("[data-testid='sidebar-item']").first()
    await chatItem.hover()
    await chatItem.getByLabel("Rename").click()

    // After clicking Rename, the item re-renders in editing state (no data-testid)
    const input = page.locator("aside input").first()
    await input.clear()
    await input.fill("My Renamed Chat")
    await page.getByLabel("Save").click()

    await expect(page.locator("aside").getByText("My Renamed Chat").first()).toBeVisible()
  })

  test("reports a failed image upload and an overlong message", async ({ page }) => {
    await page.route("/api/upload", (route) => route.abort())
    await page.locator("aside").getByRole("button", { name: /new chat/i }).click()
    await page.waitForURL(/\/chat\//)

    await page.locator("input[accept='image/*']").setInputFiles({
      name: "photo.png",
      mimeType: "image/png",
      buffer: Buffer.from("png"),
    })
    await expect(page.getByText("Failed to upload photo.png")).toBeVisible()

    const input = page.getByPlaceholder("Message...")
    await input.fill("a".repeat(10001))
    await page.keyboard.press("Enter")
    await expect(page.getByText(/message is too long/i)).toBeVisible()
    await expect(input).toHaveValue("a".repeat(10001))

    // The failed upload no longer blocks sending
    await input.fill("Hello there")
    await page.keyboard.press("Enter")
    await expect(page.getByText("Test response from assistant.")).toBeVisible()
  })

  test("can delete a chat from sidebar", async ({ page }) => {
    await page.locator("aside").getByRole("button", { name: /new chat/i }).click()
    await page.waitForURL(/\/chat\//)

    const chatId = page.url().split("/chat/")[1]

    const chatItem = page.locator("[data-testid='sidebar-item']").first()
    await chatItem.hover()
    await chatItem.getByLabel("Delete").click()

    await page.waitForURL("/")
    await expect(page).not.toHaveURL(`/chat/${chatId}`)
  })
})
