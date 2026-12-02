import { isJsonResponse, isRecord } from '../http/json'

export interface SessionCsrf {
  cabecera: 'X-CSRF-TOKEN'
  token: string
}

export interface InstitutionalSession {
  nombre: string
  roles: string[]
  csrf: SessionCsrf
}

function isInstitutionalSession(value: unknown): value is InstitutionalSession {
  if (!isRecord(value)) {
    return false
  }

  const { nombre, roles, csrf } = value
  return (
    typeof nombre === 'string' &&
    Array.isArray(roles) &&
    roles.every((role) => typeof role === 'string') &&
    isRecord(csrf) &&
    csrf.cabecera === 'X-CSRF-TOKEN' &&
    typeof csrf.token === 'string' &&
    csrf.token.trim().length > 0
  )
}

export async function readInstitutionalSession(
  signal: AbortSignal,
): Promise<InstitutionalSession | null> {
  const response = await fetch('/api/sesion', {
    headers: { Accept: 'application/json' },
    credentials: 'same-origin',
    redirect: 'error',
    cache: 'no-store',
    signal,
  })

  if (response.status === 401) {
    return null
  }

  if (response.status !== 200 || !isJsonResponse(response)) {
    throw new Error('Respuesta inesperada al consultar la sesión')
  }

  const session: unknown = await response.json()
  if (!isInstitutionalSession(session)) {
    throw new Error('Formato de sesión inválido')
  }

  return session
}

export async function closeInstitutionalSession(csrf: SessionCsrf, signal: AbortSignal) {
  const response = await fetch('/logout', {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      [csrf.cabecera]: csrf.token,
    },
    credentials: 'same-origin',
    redirect: 'error',
    signal,
  })

  if (response.status !== 204) {
    throw new Error('Spring no confirmó el cierre de sesión')
  }
}
