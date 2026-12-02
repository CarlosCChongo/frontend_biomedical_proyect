import { isJsonResponse, isRecord } from '../../http/json'
import type { SessionCsrf } from '../../session/institutionalSession'
import { readExtractionReview, type ExtractionReview, type Family } from './review'

type ExtractionResponse =
  | { kind: 'review'; review: ExtractionReview }
  | { kind: 'session' }
  | { kind: 'error'; status: number; code: string; retryAfter: number }

export async function requestExtraction(
  file: File,
  family: Family,
  csrf: SessionCsrf,
  signal: AbortSignal,
): Promise<ExtractionResponse> {
  const query = new URLSearchParams({ familia_declarada: family, uso_externo_autorizado: 'true' })
  const response = await fetch(`/api/tech-docs/extracciones?${query}`, {
    method: 'POST',
    credentials: 'same-origin',
    redirect: 'manual',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/pdf',
      [csrf.cabecera]: csrf.token,
    },
    body: file,
    signal,
  })
  const { status } = response

  if (
    status === 401 ||
    status === 403 ||
    (status >= 300 && status < 400) ||
    response.type === 'opaqueredirect'
  ) {
    return { kind: 'session' }
  }
  if (status === 200 && isJsonResponse(response)) {
    return { kind: 'review', review: readExtractionReview(await response.json(), family) }
  }

  const body: unknown = isJsonResponse(response) ? await response.json().catch(() => null) : null
  const code = isRecord(body) && typeof body.codigo === 'string' ? body.codigo : ''
  const retryHeader = response.headers.get('Retry-After')?.trim() ?? ''
  const seconds = /^\d+$/.test(retryHeader) ? Number(retryHeader) : 0
  const retryAfter = Number.isSafeInteger(Date.now() + seconds * 1000) ? seconds : 0
  return { kind: 'error', status, code, retryAfter }
}
