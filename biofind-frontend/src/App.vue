<script setup lang="ts">
import { useTemplateRef, watch } from 'vue'
import { RouterView, useRoute } from 'vue-router'

const route = useRoute()
const main = useTemplateRef<HTMLElement>('main')

watch(
  [() => route.meta.title, main],
  ([title, element]) => {
    if (typeof title === 'string') {
      document.title = `${title} | Biofind`
      element?.querySelector('h1')?.focus()
    }
  },
  { flush: 'post' },
)
</script>

<template>
  <main ref="main">
    <RouterView />
  </main>
</template>
