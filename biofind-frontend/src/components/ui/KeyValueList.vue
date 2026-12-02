<script setup lang="ts">
defineProps<{ items: readonly { label: string; value: string }[] }>()
</script>

<template>
  <dl class="ui-key-values">
    <div v-for="item in items" :key="item.label">
      <dt>{{ item.label }}</dt>
      <dd>{{ item.value }}</dd>
    </div>
  </dl>
</template>
