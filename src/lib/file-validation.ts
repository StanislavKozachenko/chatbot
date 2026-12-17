export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024
export const MAX_DOCUMENT_SIZE_BYTES = 10 * 1024 * 1024
export const MAX_DOCUMENT_CHUNKS = 200

export const IMAGE_MIME_EXTENSIONS: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
}

export const DOCUMENT_MIME_EXTENSIONS: Record<string, string> = {
  "application/pdf": "pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "text/plain": "txt",
  "text/markdown": "md",
}

export type FileValidationResult =
  | { ok: true; extension: string }
  | { ok: false; error: string; status: number }

function validateFile(
  file: { type: string; size: number },
  allowed: Record<string, string>,
  maxSize: number,
  unsupportedStatus: number,
  label: string
): FileValidationResult {
  const extension = allowed[file.type]
  if (!extension) {
    return { ok: false, error: `Unsupported ${label} type: ${file.type || "unknown"}`, status: unsupportedStatus }
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return { ok: false, error: `Invalid ${label} size`, status: 400 }
  }
  if (file.size > maxSize) {
    return {
      ok: false,
      error: `${label} is too large (max ${Math.floor(maxSize / (1024 * 1024))} MB)`,
      status: 413,
    }
  }
  return { ok: true, extension }
}

export function validateImageUpload(file: { type: string; size: number }): FileValidationResult {
  return validateFile(file, IMAGE_MIME_EXTENSIONS, MAX_IMAGE_SIZE_BYTES, 400, "Image")
}

export function validateDocumentUpload(file: { type: string; size: number }): FileValidationResult {
  return validateFile(file, DOCUMENT_MIME_EXTENSIONS, MAX_DOCUMENT_SIZE_BYTES, 422, "Document")
}

export function attachmentStoragePath(url: string, supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL): string | null {
  if (!supabaseUrl || typeof url !== "string") return null
  const prefix = `${supabaseUrl.replace(/\/$/, "")}/storage/v1/object/public/attachments/`
  if (!url.startsWith(prefix)) return null
  const path = url.slice(prefix.length).split(/[?#]/)[0]
  try {
    return decodeURIComponent(path)
  } catch {
    return path
  }
}
