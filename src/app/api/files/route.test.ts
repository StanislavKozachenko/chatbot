import { beforeEach, describe, expect, it, vi } from "vitest"

const state = vi.hoisted(() => ({
  cohereRequests: [] as { input_type: string; texts: string[] }[],
  inserts: {} as Record<string, unknown>,
  uploaded: [] as string[],
  removed: [] as string[],
}))

// The real Cohere provider with a fake network, to check what is actually sent
vi.mock("@ai-sdk/cohere", async (importOriginal) => {
  const { createCohere } = await importOriginal<typeof import("@ai-sdk/cohere")>()
  return {
    cohere: createCohere({
      apiKey: "test",
      fetch: async (_url, init) => {
        const request = JSON.parse(init!.body as string)
        state.cohereRequests.push(request)
        return Response.json({
          embeddings: { float: request.texts.map(() => [0.1, 0.2]) },
          meta: { billed_units: { input_tokens: 1 } },
        })
      },
    }),
  }
})
vi.mock("@/lib/supabase/session", () => ({
  createSessionClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "user" } } }) },
  }),
}))
vi.mock("@/lib/supabase/server", () => ({
  createServerClient: () => ({
    from: (table: string) => {
      const query: Record<string, unknown> = {}
      for (const method of ["select", "eq"]) query[method] = () => query
      query.insert = (rows: unknown) => {
        state.inserts[table] = rows
        return query
      }
      query.single = async () => ({ data: { id: `${table}-id`, user_id: "user" }, error: null })
      query.then = (resolve: (value: unknown) => unknown) => resolve({ data: null, error: null })
      return query
    },
    storage: {
      from: () => ({
        upload: async (path: string) => {
          state.uploaded.push(path)
          return { error: null }
        },
        remove: async (paths: string[]) => {
          state.removed.push(...paths)
          return { error: null }
        },
      }),
    },
  }),
}))

import { POST } from "./route"

function upload(text: string) {
  const body = new FormData()
  body.append("file", new File([text], "notes.txt", { type: "text/plain" }))
  body.append("chatId", "chat")
  return POST(new Request("http://localhost/api/files", { method: "POST", body }))
}

describe("POST /api/files indexing", () => {
  beforeEach(() => {
    state.cohereRequests = []
    state.inserts = {}
    state.uploaded = []
    state.removed = []
  })

  it("embeds chunks as documents and stores them", async () => {
    const res = await upload("The capital of France is Paris.")
    expect(res.status).toBe(201)
    expect(state.cohereRequests).toHaveLength(1)
    expect(state.cohereRequests[0]).toMatchObject({
      input_type: "search_document",
      texts: ["The capital of France is Paris."],
    })
    expect(state.inserts.file_items).toMatchObject([
      { file_id: "files-id", chat_id: "chat", content: "The capital of France is Paris.", chunk_index: 0 },
    ])
    expect(state.removed).toEqual([])
  })

  it("rejects a document without any text and removes it from storage", async () => {
    const res = await upload(" \n\n ")
    expect(res.status).toBe(422)
    expect((await res.json()).error).toMatch(/no text found/i)
    expect(state.inserts).toEqual({})
    expect(state.uploaded).toHaveLength(1)
    expect(state.removed).toEqual(state.uploaded)
  })
})
