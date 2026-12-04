<script setup lang="ts">
import { onMounted } from 'vue';

await useFetch('/api/tasks');
await $fetch('/api/tasks/9', { method: 'POST' });
await useLazyFetch('/healthz');

onMounted(() => {
  localStorage.getItem('theme');
});

if (import.meta.client) {
  window.scrollTo(0, 0);
}
</script>

<template>
  <section>
    <StatusBadge />
  </section>
</template>
