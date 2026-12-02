<script setup lang="ts">
defineProps<{ busy?: boolean }>()
defineEmits<{ submit: [] }>()
</script>

<template>
  <form novalidate :aria-busy="busy || undefined" @submit.prevent="$emit('submit')">
    <fieldset class="ui-form" :disabled="busy">
      <slot />
    </fieldset>
  </form>
</template>
