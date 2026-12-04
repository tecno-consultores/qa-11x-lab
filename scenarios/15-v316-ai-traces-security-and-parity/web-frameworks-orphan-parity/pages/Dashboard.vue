<script setup lang="ts">
await $fetch('/api/v1/flask/orders');
await useFetch('/api/v1/nest/ok');
await useLazyFetch('/api/v1/koa/ok');
await $fetch('/api/v1/hono/ok');
await useFetch('/api/ok');
</script>

<template>
  <UsedWidget />
</template>
