import { createSessionClient } from "@/lib/supabase/session"
import { createServerClient } from "@/lib/supabase/server"
import { getAnonymousToken, parseMigrateChatsBody } from "@/lib/migrate-chats"
import { NextResponse } from "next/server"

// Migrates chats from an anonymous user to the currently authenticated user.
// Called after sign-up when the anonymous session could not be converted in-place,
// or after signing in to an existing account from an anonymous session.
export async function POST(request: Request) {
  const session = await createSessionClient()
  const {
    data: { user },
  } = await session.auth.getUser()

  if (!user || user.is_anonymous) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 })
  }

  const anonymousUserId = parseMigrateChatsBody(body)
  if (!anonymousUserId) {
    return NextResponse.json({ error: "Missing or invalid anonymousUserId" }, { status: 400 })
  }

  // Don't allow migrating from self
  if (anonymousUserId === user.id) {
    return NextResponse.json({ migrated: 0 })
  }

  // The authenticated session alone is not enough: the caller must also prove
  // they own the anonymous session by presenting its access token.
  const anonymousToken = getAnonymousToken(request.headers)
  if (!anonymousToken) {
    return NextResponse.json({ error: "Anonymous session token required" }, { status: 401 })
  }

  const db = createServerClient()

  const { data: tokenData, error: tokenError } = await db.auth.getUser(anonymousToken)
  if (
    tokenError ||
    !tokenData.user ||
    tokenData.user.id !== anonymousUserId ||
    !tokenData.user.is_anonymous
  ) {
    return NextResponse.json({ error: "Anonymous session does not match" }, { status: 403 })
  }

  const { data: migratedChats, error: chatsError } = await db
    .from("chats")
    .update({ user_id: user.id })
    .eq("user_id", anonymousUserId)
    .select("id")

  if (chatsError) {
    return NextResponse.json({ error: chatsError.message }, { status: 500 })
  }

  const { error: filesError } = await db
    .from("files")
    .update({ user_id: user.id })
    .eq("user_id", anonymousUserId)

  if (filesError) {
    // Roll back the chat move so files and chats are not left pointing at
    // different owners if the second update fails.
    const migratedIds = (migratedChats ?? []).map((chat: { id: string }) => chat.id)
    if (migratedIds.length > 0) {
      await db.from("chats").update({ user_id: anonymousUserId }).in("id", migratedIds)
    }
    return NextResponse.json({ error: filesError.message }, { status: 500 })
  }

  return NextResponse.json({ migrated: migratedChats?.length ?? 0 })
}
