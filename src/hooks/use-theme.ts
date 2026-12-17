"use client"

import { useSyncExternalStore } from "react"
import { resolveTheme, type Theme } from "@/lib/theme"

type ResolvedTheme = "light" | "dark"

const listeners = new Set<() => void>()

function subscribe(callback: () => void) {
  const onStorage = () => callback()
  listeners.add(callback)
  window.addEventListener("storage", onStorage)
  return () => {
    listeners.delete(callback)
    window.removeEventListener("storage", onStorage)
  }
}

function getSnapshot(): ResolvedTheme {
  return document.documentElement.classList.contains("dark") ? "dark" : "light"
}

function getServerSnapshot(): ResolvedTheme {
  return "light"
}

export function useTheme() {
  const resolvedTheme = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot)

  const setTheme = (theme: Theme) => {
    localStorage.setItem("theme", theme)
    const resolved = resolveTheme(theme)
    document.documentElement.classList.toggle("dark", resolved === "dark")
    listeners.forEach((listener) => listener())
  }

  return { resolvedTheme, setTheme }
}
