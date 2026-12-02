import { computed, shallowRef } from 'vue'

const isAvailable = import.meta.env.DEV
const active = shallowRef(false)

export const demoSession = {
  isAvailable,
  isActive: computed(() => active.value),
  signIn() {
    if (!isAvailable) {
      return false
    }

    active.value = true
    return true
  },
  signOut() {
    active.value = false
  },
}
