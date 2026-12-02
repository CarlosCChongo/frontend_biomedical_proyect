<script setup lang="ts">
import { RouterLink, type RouteLocationRaw } from 'vue-router'

withDefaults(
  defineProps<{
    to?: RouteLocationRaw
    type?: 'button' | 'submit'
    variant?: 'primary' | 'secondary'
    disabled?: boolean
  }>(),
  { type: 'button', variant: 'secondary' },
)
</script>

<template>
  <RouterLink v-if="to" :to="to" class="ui-button" :class="`ui-button--${variant}`">
    <slot />
  </RouterLink>
  <button
    v-else
    :type="type"
    class="ui-button"
    :class="`ui-button--${variant}`"
    :disabled="disabled"
  >
    <slot />
  </button>
</template>
