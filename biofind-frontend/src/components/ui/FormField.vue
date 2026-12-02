<script setup lang="ts">
import { computed, useId } from 'vue'

const props = defineProps<{ label: string; hint?: string; error?: string }>()
const id = useId()
const description = computed(
  () =>
    [props.hint && `${id}-hint`, props.error && `${id}-error`].filter(Boolean).join(' ') ||
    undefined,
)
</script>

<template>
  <div class="ui-field">
    <label :for="id">{{ label }}</label>
    <slot :id="id" :description="description" />
    <p v-if="hint" :id="`${id}-hint`" class="ui-field-hint">{{ hint }}</p>
    <p v-if="error" :id="`${id}-error`" class="ui-field-error" role="alert">{{ error }}</p>
  </div>
</template>
