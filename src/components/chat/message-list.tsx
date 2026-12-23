"use client"

import { useEffect, useRef } from "react"
import type { UIMessage } from "ai"
import { ChatMessage } from "./message"

interface MessageListProps {
  messages: UIMessage[]
  isLoading: boolean
}

// A failed or still-starting reply has no text yet; don't render an empty bubble for it
function hasVisibleContent(message: UIMessage) {
  return message.parts.some((p) => (p.type === "text" && p.text.trim() !== "") || p.type === "file")
}

export function MessageList({ messages, isLoading }: MessageListProps) {
  const bottomRef = useRef<HTMLDivElement>(null)

  const messageCount = messages.length
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "instant" })
  }, [messageCount])

  if (messages.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center text-sm text-muted-foreground">
        Send a message to start the conversation
      </div>
    )
  }

  return (
    <div className="flex flex-1 flex-col overflow-y-auto">
      <p role="status" className="sr-only">
        {isLoading ? "Generating reply" : ""}
      </p>
      {/* aria-busy holds announcements back until the streamed reply is complete */}
      <div role="log" aria-label="Messages" aria-busy={isLoading} className="mx-auto w-full max-w-6xl flex flex-col gap-4 p-4">
        {messages.filter(hasVisibleContent).map((message) => (
          <ChatMessage key={message.id} message={message} />
        ))}
        {isLoading && (
          <div className="flex justify-start">
            <div className="flex items-center gap-1 rounded-2xl bg-muted px-4 py-3.5">
              <span className="size-1.5 animate-bounce rounded-full bg-muted-foreground [animation-delay:-0.3s]" />
              <span className="size-1.5 animate-bounce rounded-full bg-muted-foreground [animation-delay:-0.15s]" />
              <span className="size-1.5 animate-bounce rounded-full bg-muted-foreground" />
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>
    </div>
  )
}
