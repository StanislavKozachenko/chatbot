"use client"

import { useEffect } from "react"
import { usePathname } from "next/navigation"
import { createSupabaseBrowserClient } from "@/lib/supabase/browser"

/**
 * Silently signs in anonymous users on first visit.
 * Runs once on mount — does nothing if a session already exists.
 * Auth pages are skipped: creating an anonymous session there would race
 * with the explicit sign-in/sign-up request (and leave a stray guest account).
 */
export function AuthInitializer() {
  const pathname = usePathname()
  const isAuthPage = pathname === "/login" || pathname === "/register"

  useEffect(() => {
    if (isAuthPage) return

    const supabase = createSupabaseBrowserClient()

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!session) {
        supabase.auth.signInAnonymously().catch(() => {})
      }
    })
  }, [isAuthPage])

  return null
}
