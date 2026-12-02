<script setup lang="ts">
withDefaults(
  defineProps<{
    message: string
    tone?: 'info' | 'warning' | 'error'
    announce?: 'polite' | 'assertive'
  }>(),
  { tone: 'info' },
)
</script>

<template>
  <div
    class="ui-notice"
    :class="`ui-tone--${tone}`"
    :role="announce === 'assertive' ? 'alert' : announce === 'polite' ? 'status' : undefined"
  >
    <p>{{ message }}</p>
    <div v-if="$slots.actions" class="ui-notice-actions">
      <slot name="actions" />
    </div>
  </div>
</template>
