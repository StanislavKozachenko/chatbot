"use client"

import { useEffect } from "react"
import type { UIMessage } from "ai"
import { createSupabaseBrowserClient } from "@/lib/supabase/browser"
import type { Message } from "@/types"

interface UseMessagesSyncOptions {
  chatId: string
  setMessages: (messages: UIMessage[] | ((prev: UIMessage[]) => UIMessage[])) => void
  isStreaming: boolean
}

export function useMessagesSync({ chatId, setMessages, isStreaming }: UseMessagesSyncOptions) {
  useEffect(() => {
    const supabase = createSupabaseBrowserClient()

    const channel = supabase
      .channel(`messages-sync-${chatId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `chat_id=eq.${chatId}` },
        (payload) => {
          if (isStreaming) return

          const row = payload.new as Message

          const newMessage: UIMessage = {
            id: row.id,
            role: row.role,
            parts: row.parts as UIMessage["parts"],
          }

          setMessages((prev) => (prev.some((m) => m.id === row.id) ? prev : [...prev, newMessage]))
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [chatId, isStreaming, setMessages])
}
