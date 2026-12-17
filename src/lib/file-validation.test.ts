import { describe, it, expect } from "vitest"
import {
  MAX_DOCUMENT_SIZE_BYTES,
  MAX_IMAGE_SIZE_BYTES,
  attachmentStoragePath,
  validateDocumentUpload,
  validateImageUpload,
} from "./file-validation"

describe("validateImageUpload", () => {
  it("accepts allowed image types and derives the extension from MIME", () => {
    expect(validateImageUpload({ type: "image/png", size: 100 })).toEqual({ ok: true, extension: "png" })
    expect(validateImageUpload({ type: "image/jpeg", size: 100 })).toEqual({ ok: true, extension: "jpg" })
  })

  it("rejects unsupported image types", () => {
    const result = validateImageUpload({ type: "image/svg+xml", size: 100 })
    expect(result).toMatchObject({ ok: false, status: 400 })
  })

  it("rejects empty and oversized images", () => {
    expect(validateImageUpload({ type: "image/png", size: 0 })).toMatchObject({ ok: false, status: 400 })
    expect(validateImageUpload({ type: "image/png", size: MAX_IMAGE_SIZE_BYTES + 1 })).toMatchObject({
      ok: false,
      status: 413,
    })
  })
})

describe("validateDocumentUpload", () => {
  it("accepts supported document types", () => {
    expect(validateDocumentUpload({ type: "application/pdf", size: 100 })).toEqual({ ok: true, extension: "pdf" })
    expect(validateDocumentUpload({ type: "text/plain", size: 100 })).toEqual({ ok: true, extension: "txt" })
    expect(validateDocumentUpload({ type: "text/markdown", size: 100 })).toEqual({ ok: true, extension: "md" })
  })

  it("rejects unsupported document types with 422", () => {
    expect(validateDocumentUpload({ type: "image/png", size: 100 })).toMatchObject({ ok: false, status: 422 })
  })

  it("rejects oversized documents", () => {
    expect(validateDocumentUpload({ type: "application/pdf", size: MAX_DOCUMENT_SIZE_BYTES + 1 })).toMatchObject({
      ok: false,
      status: 413,
    })
  })
})

describe("attachmentStoragePath", () => {
  const supabaseUrl = "https://example.supabase.co"

  it("extracts the storage path from a public attachment URL", () => {
    expect(
      attachmentStoragePath(
        "https://example.supabase.co/storage/v1/object/public/attachments/user-1/file%20name.png?t=1",
        supabaseUrl
      )
    ).toBe("user-1/file name.png")
  })

  it("ignores URLs from other hosts or buckets", () => {
    expect(attachmentStoragePath("https://other.example/user-1/a.png", supabaseUrl)).toBeNull()
    expect(
      attachmentStoragePath("https://example.supabase.co/storage/v1/object/public/files/a.pdf", supabaseUrl)
    ).toBeNull()
  })
})
