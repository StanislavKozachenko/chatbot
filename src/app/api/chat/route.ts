import { convertToModelMessages, embed, generateText, streamText } from "ai"
import { cohere } from "@ai-sdk/cohere"
import { groq } from "@ai-sdk/groq"
import { createSessionClient } from "@/lib/supabase/session"
import { createServerClient } from "@/lib/supabase/server"
import {
  selectModelId,
  getFirstMessageText,
  parseUserMessage,
  HISTORY_LIMIT,
  keepLatestImages,
} from "@/lib/chat"
import { after, NextResponse } from "next/server"
import type { UIMessage } from "ai"
import type { SupabaseClient } from "@supabase/supabase-js"

async function generateChatTitle(
  db: SupabaseClient,
  chatId: string,
  firstMessageText: string
) {
  try {
    const { text } = await generateText({
      model: groq("openai/gpt-oss-120b"),
      prompt: `Generate a short title (max 6 words) for a chat that starts with: "${firstMessageText}". Reply with only the title, no quotes.`,
    })
    await db.from("chats").update({ title: text.trim() }).eq("id", chatId)
  } catch {}
}

export async function POST(request: Request) {
  const session = await createSessionClient()
  const {
    data: { user },
  } = await session.auth.getUser()
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const body = await request.json().catch(() => null)
  const chatId: unknown = body?.chatId
  if (typeof chatId !== "string") {
    return NextResponse.json({ error: "chatId required" }, { status: 400 })
  }

  const db = createServerClient()

  const { data: chat } = await db
    .from("chats")
    .select("*")
    .eq("id", chatId)
    .single()

  if (!chat || chat.user_id !== user.id) {
    return NextResponse.json({ error: "Not found" }, { status: 404 })
  }

  const attachmentsBaseUrl = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/attachments/`
  const lastMessage = parseUserMessage(body.message, attachmentsBaseUrl)
  if (!lastMessage) {
    return NextResponse.json({ error: "Invalid message" }, { status: 400 })
  }

  // Context comes from stored history; the client only sends the new message
  const { data: history } = await db
    .from("messages")
    .select("id, role, parts")
    .eq("chat_id", chatId)
    // On retry the same user message is already stored
    .neq("id", lastMessage.id)
    .order("created_at", { ascending: false })
    .limit(HISTORY_LIMIT)

  const messages: UIMessage[] = keepLatestImages([...(history ?? []).reverse(), lastMessage])
  const isFirstMessage = messages.length === 1
  const firstMessageText = getFirstMessageText(messages)

  if (user.is_anonymous) {
    const { data: allowed } = await db.rpc("check_and_increment_questions", {
      p_user_id: user.id,
      p_limit: 3,
    })
    if (!allowed) {
      return NextResponse.json({ error: "Anonymous limit reached" }, { status: 403 })
    }
  }

  // Rows share ids with the client's messages, so Realtime echoes can be deduplicated
  const assistantMessageId = crypto.randomUUID()

  await db.from("messages").insert({
    id: lastMessage.id,
    chat_id: chatId,
    role: "user",
    parts: lastMessage.parts,
    attachments: lastMessage.parts.filter((p) => p.type === "file"),
  })

  const model = groq(selectModelId(messages))

  // RAG: retrieve relevant chunks if files are attached to this chat
  const baseInstruction = "Never use dollar signs ($) around words or phrases — do not use LaTeX-style math notation for anything other than actual mathematical expressions."
  let systemPrompt: string = baseInstruction
  const { data: attachedFiles } = await db
    .from("files")
    .select("id, name")
    .eq("chat_id", chatId)

  if (attachedFiles && attachedFiles.length > 0) {
    const fileNames = attachedFiles.map((f: { name: string }) => f.name).join(", ")
    systemPrompt = `${baseInstruction}\n\nThe user has attached the following documents to this conversation: ${fileNames}. You have access to their contents via the excerpts below.`

    try {
      const { embedding } = await embed({
        model: cohere.embeddingModel("embed-english-v3.0"),
        value: firstMessageText || "summarize the document",
      })

      const { data: chunks } = await db.rpc("match_file_items", {
        query_embedding: JSON.stringify(embedding),
        match_count: 5,
        match_threshold: 0,
        p_chat_id: chatId,
      })

      if (chunks && chunks.length > 0) {
        const context = chunks.map((c: { content: string }) => c.content).join("\n\n---\n\n")
        systemPrompt += `\n\nRelevant excerpts:\n\n${context}`
      }
    } catch (e) {
      console.error("[chat] RAG embed error:", e)
    }
  }

  let titleGeneration: Promise<void> | undefined

  const result = streamText({
    model,
    system: systemPrompt,
    messages: await convertToModelMessages(messages),
    onFinish: async ({ text, finishReason }) => {
      // A failed reply is shown with a Retry button; storing its empty or cut-off
      // text would leave it in the history next to the retried one
      if (finishReason === "error" || !text.trim()) return

      await db.from("messages").insert({
        id: assistantMessageId,
        chat_id: chatId,
        role: "assistant",
        parts: [{ type: "text", text }],
        attachments: [],
      })
      await db
        .from("chats")
        .update({ updated_at: new Date().toISOString() })
        .eq("id", chatId)
      if (isFirstMessage && chat.title === "New Chat") {
        titleGeneration = generateChatTitle(db, chatId, firstMessageText)
      }
    },
  })

  // Read the model stream to the end even if the client stops or disconnects, so the
  // reply is always stored; after() keeps the function alive until that is done
  const generation = result.consumeStream()
  after(async () => {
    await generation
    await titleGeneration
  })

  return result.toUIMessageStreamResponse({
    generateMessageId: () => assistantMessageId,
  })
}
