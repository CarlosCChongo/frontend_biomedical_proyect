export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isJsonResponse(response: Response): boolean {
  return /^application\/json(?:\s*;|$)/i.test(response.headers.get('Content-Type') ?? '')
}
