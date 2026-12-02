import { onBeforeUnmount, onMounted, reactive, ref, shallowRef } from 'vue'
import { useRouter } from 'vue-router'
import {
  readInstitutionalSession,
  type InstitutionalSession,
} from '../../session/institutionalSession'
import { requestExtraction } from './api'
import { canExtract, familyLabels, isFamily, type ExtractionReview, type Family } from './review'

type Access = 'checking' | 'permitted' | 'denied' | 'unavailable'
type FormErrors = Partial<Record<'file' | 'family' | 'authorization', string>>

const familyOptions = Object.entries(familyLabels).map(([value, label]) => ({ value, label }))
const maxPdfBytes = 8_388_608
const invalidPdf = 'Selecciona un PDF válido de hasta 8 MiB.'
const uncertainResult =
  'No pudimos confirmar el resultado. Verifica la conexión antes de intentar de nuevo.'

function validateFile(file: File | null): string | undefined {
  if (file === null) return 'Selecciona un archivo PDF.'
  if (!file.size) return 'Selecciona un PDF que no esté vacío.'
  if (file.size > maxPdfBytes) return 'El PDF supera el límite de 8 MiB.'
  if (file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name)) return invalidPdf
}

export function useExtractionStore() {
  const router = useRouter()
  const requests = new AbortController()
  const access = ref<Access>('checking')
  const file = shallowRef<File | null>(null)
  const family = ref<Family | ''>('')
  const authorized = ref(false)
  const errors = ref<FormErrors>({})
  const submitting = ref(false)
  const feedback = ref('')
  const review = shallowRef<ExtractionReview | null>(null)
  const retrySeconds = ref(0)
  let retryTimer: ReturnType<typeof setInterval> | undefined
  let session: InstitutionalSession | null = null

  onMounted(() => void checkAccess())
  onBeforeUnmount(() => {
    requests.abort()
    clearInterval(retryTimer)
  })

  function clearDocument() {
    file.value = null
    authorized.value = false
    review.value = null
    errors.value = {}
    feedback.value = ''
  }

  async function checkAccess() {
    session = null
    if (!submitting.value) access.value = 'checking'

    try {
      const current = await readInstitutionalSession(requests.signal)
      if (requests.signal.aborted) return

      if (current === null) {
        clearDocument()
        access.value = 'checking'
        await router.replace({ name: 'access' })
      } else if (!canExtract(current.roles)) {
        clearDocument()
        access.value = 'denied'
      } else {
        session = current
        access.value = 'permitted'
      }
    } catch {
      if (!requests.signal.aborted) access.value = 'unavailable'
    }
  }

  function selectFile(selected: File | null) {
    if (submitting.value) return
    clearDocument()
    file.value = selected
    if (selected) errors.value.file = validateFile(selected)
  }

  function selectFamily(selected: string) {
    if (submitting.value) return
    family.value = isFamily(selected) ? selected : ''
    errors.value.family = undefined
    review.value = null
    feedback.value = ''
  }

  function confirmAuthorization(checked: boolean) {
    if (submitting.value) return
    authorized.value = checked
    errors.value.authorization = undefined
  }

  function waitToRetry(seconds: number) {
    retrySeconds.value = seconds
    if (!seconds) return
    const deadline = Date.now() + seconds * 1000
    retryTimer = setInterval(() => {
      retrySeconds.value = Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
      if (!retrySeconds.value) clearInterval(retryTimer)
    }, 1000)
  }

  function reportError(status: number, code: string, retryAfter: number) {
    switch (status) {
      case 400:
      case 413:
      case 415:
        errors.value.file = status === 413 ? 'El PDF supera el límite de 8 MiB.' : invalidPdf
        return
      case 422:
        if (code === 'FAMILIA_NO_SOPORTADA') {
          errors.value.family = 'Selecciona una de las familias disponibles.'
        } else if (code === 'AUTORIZACION_DOCUMENTAL_REQUERIDA') {
          authorized.value = false
          errors.value.authorization = 'Confirma que tienes autorización para procesar el PDF.'
        } else {
          feedback.value = 'Revisa los datos del formulario e inténtalo de nuevo.'
        }
        return
      case 409:
        feedback.value =
          'Tu cuenta ya tiene una extracción en curso. Espera a que termine antes de reintentar.'
        return
      case 429:
        feedback.value =
          'El servicio recibió demasiadas solicitudes. Espera antes de intentar de nuevo.'
        waitToRetry(retryAfter)
        return
      case 503:
        feedback.value = 'La extracción está temporalmente indisponible.'
        return
      case 502:
        feedback.value = 'El servicio no devolvió datos que se puedan revisar.'
        return
      default:
        feedback.value = uncertainResult
    }
  }

  async function extract() {
    if (submitting.value || retrySeconds.value || access.value !== 'permitted' || !session) return

    const selectedFile = file.value
    const selectedFamily = family.value
    const fileError = validateFile(selectedFile)
    errors.value = {
      file: fileError,
      family: selectedFamily ? undefined : 'Selecciona la familia del equipo.',
      authorization: authorized.value
        ? undefined
        : 'Confirma que tienes autorización para procesar el PDF.',
    }
    feedback.value = ''
    if (fileError || !selectedFile || !selectedFamily || !authorized.value) return

    submitting.value = true
    review.value = null
    try {
      const outcome = await requestExtraction(
        selectedFile,
        selectedFamily,
        session.csrf,
        requests.signal,
      )
      if (requests.signal.aborted) return

      if (outcome.kind === 'review') {
        review.value = outcome.review
      } else if (outcome.kind === 'session') {
        await checkAccess()
        if (access.value === 'permitted' && session && !requests.signal.aborted) {
          feedback.value = 'Se actualizó tu sesión. Puedes intentar la extracción de nuevo.'
        }
      } else {
        reportError(outcome.status, outcome.code, outcome.retryAfter)
      }
    } catch {
      if (!requests.signal.aborted) feedback.value = uncertainResult
    } finally {
      submitting.value = false
    }
  }

  return reactive({
    access,
    file,
    family,
    familyOptions,
    authorized,
    errors,
    submitting,
    feedback,
    review,
    retrySeconds,
    selectFile,
    selectFamily,
    confirmAuthorization,
    checkAccess,
    extract,
  })
}
