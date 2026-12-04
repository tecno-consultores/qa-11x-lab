<script setup lang="ts">
const token = localStorage.getItem('jwt');
const secret = process.env.NUXT_PUBLIC_SECRET_KEY;
void secret;
</script>

<template>
  <div>{{ token }}</div>
</template>
