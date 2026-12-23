import { beforeEach, describe, expect, it, vi } from "vitest"
import { MockLanguageModelV3 } from "ai/test"

interface MessageInsert {
  role: string
  parts: { type: string; text: string }[]
}

const state = vi.hoisted(() => ({
  model: null as unknown,
  chatTitle: "Existing title",
  inserts: [] as unknown[],
  updates: [] as unknown[],
  afterTasks: [] as Promise<unknown>[],
}))

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (task: () => Promise<unknown>) => state.afterTasks.push(task()),
}))
vi.mock("@ai-sdk/groq", () => ({ groq: () => state.model }))
vi.mock("@/lib/supabase/session", () => ({
  createSessionClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "user", is_anonymous: false } } }) },
  }),
}))
vi.mock("@/lib/supabase/server", () => ({
  createServerClient: () => ({
    from: () => {
      const query: Record<string, unknown> = {}
      for (const method of ["select", "eq", "neq", "order", "limit"]) query[method] = () => query
      query.single = async () => ({ data: { id: "chat", user_id: "user", title: state.chatTitle } })
      query.insert = async (row: unknown) => {
        state.inserts.push(row)
        return { error: null }
      }
      query.update = (values: unknown) => {
        state.updates.push(values)
        return query
      }
      query.then = (resolve: (value: unknown) => unknown) => resolve({ data: [], error: null })
      return query
    },
  }),
}))

import { POST } from "./route"

type StreamResult = Awaited<ReturnType<MockLanguageModelV3["doStream"]>>
type StreamPart = StreamResult["stream"] extends ReadableStream<infer T> ? T : never

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: 1, text: 1, reasoning: 0 },
}

function mockModel(words: string[], { fail = false } = {}) {
  const parts: StreamPart[] = [
    { type: "stream-start", warnings: [] },
    { type: "text-start", id: "1" },
    ...words.map((delta): StreamPart => ({ type: "text-delta", id: "1", delta })),
    fail ? { type: "error", error: new Error("provider error") } : { type: "text-end", id: "1" },
    { type: "finish", finishReason: { unified: fail ? "error" : "stop", raw: undefined }, usage },
  ]
  state.model = new MockLanguageModelV3({
    doStream: async () => ({
      // One part per pull, so nothing is generated unless someone keeps reading
      stream: new ReadableStream<StreamPart>(
        {
          async pull(controller) {
            await new Promise((resolve) => setTimeout(resolve, 0))
            const part = parts.shift()
            if (part) controller.enqueue(part)
            else controller.close()
          },
        },
        { highWaterMark: 0 }
      ),
    }),
    doGenerate: async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
      return {
        content: [{ type: "text", text: "Generated title" }],
        finishReason: { unified: "stop", raw: undefined },
        usage,
        warnings: [],
      }
    },
  })
}

function send() {
  return POST(
    new Request("http://localhost/api/chat", {
      method: "POST",
      body: JSON.stringify({
        chatId: "chat",
        message: { id: "1", role: "user", parts: [{ type: "text", text: "hi" }] },
      }),
    })
  )
}

const storedReplies = () =>
  (state.inserts as MessageInsert[])
    .filter((row) => row.role === "assistant")
    .map((row) => row.parts[0].text)

describe("POST /api/chat persistence", () => {
  beforeEach(() => {
    state.chatTitle = "Existing title"
    state.inserts = []
    state.updates = []
    state.afterTasks = []
    vi.spyOn(console, "error").mockImplementation(() => {})
  })

  it("stores a completed reply", async () => {
    mockModel(["Hello ", "world"])
    await (await send()).text()
    await Promise.all(state.afterTasks)
    expect(storedReplies()).toEqual(["Hello world"])
  })

  it("stores the whole reply when the client disconnects mid-stream", async () => {
    const words = Array.from({ length: 50 }, (_, i) => `word${i} `)
    mockModel(words)
    const reader = (await send()).body!.getReader()
    await reader.read()
    await reader.cancel()
    await Promise.all(state.afterTasks)
    expect(storedReplies()).toEqual([words.join("")])
  })

  it.each([
    ["before any text", []],
    ["after some text", ["partial "]],
  ])("does not store a reply that failed %s", async (_name, words) => {
    mockModel(words, { fail: true })
    expect(await (await send()).text()).toContain('"type":"error"')
    await Promise.all(state.afterTasks)
    expect(storedReplies()).toEqual([])
  })

  it("keeps the function alive until the title is saved", async () => {
    state.chatTitle = "New Chat"
    mockModel(["Hello"])
    await (await send()).text()
    await Promise.all(state.afterTasks)
    expect(state.updates).toContainEqual({ title: "Generated title" })
  })
})
