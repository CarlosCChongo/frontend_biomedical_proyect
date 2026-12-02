<script setup lang="ts">
import { useId } from 'vue'

defineProps<{ label: string; error?: string; required?: boolean }>()
const checked = defineModel<boolean>({ required: true })
const id = useId()
</script>

<template>
  <div class="ui-field">
    <label class="ui-checkbox">
      <input
        v-model="checked"
        type="checkbox"
        :required="required"
        :aria-describedby="error ? id : undefined"
        :aria-invalid="error ? 'true' : undefined"
      />
      <span>{{ label }}</span>
    </label>
    <p v-if="error" :id="id" class="ui-field-error" role="alert">{{ error }}</p>
  </div>
</template>
