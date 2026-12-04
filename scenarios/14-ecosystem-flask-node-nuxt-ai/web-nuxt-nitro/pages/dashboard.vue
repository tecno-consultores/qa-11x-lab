<script setup lang="ts">
async function fetchFlaskOrder(): Promise<void> {
  try {
    await $fetch('/api/v1/orders/42');
  } catch (err) {
    void err;
  }
}

async function fetchFlaskTags(): Promise<void> {
  try {
    await useFetch('/api/v1/tags');
  } catch (err) {
    void err;
  }
}

async function updateFlaskOrder(): Promise<void> {
  try {
    await $fetch('/api/v1/orders/42', { method: 'POST' });
  } catch (err) {
    void err;
  }
}

async function fetchNestInvoices(): Promise<void> {
  try {
    await useFetch('/api/v1/billing/invoices');
  } catch (err) {
    void err;
  }
}

async function payNestInvoice(): Promise<void> {
  try {
    await $fetch('/api/v2/billing/pay', { method: 'POST' });
  } catch (err) {
    void err;
  }
}

async function fetchKoaItems(): Promise<void> {
  try {
    await useFetch('/api/v1/koa/items');
  } catch (err) {
    void err;
  }
}

async function createKoaItem(): Promise<void> {
  try {
    await $fetch('/api/v1/koa/items', { method: 'POST' });
  } catch (err) {
    void err;
  }
}

async function fetchHonoShipments(): Promise<void> {
  try {
    await useFetch('/api/v1/hono/shipments');
  } catch (err) {
    void err;
  }
}

async function createHonoShipment(): Promise<void> {
  try {
    await $fetch('/api/v1/hono/shipments', { method: 'POST' });
  } catch (err) {
    void err;
  }
}

async function fetchNitroTasks(): Promise<void> {
  try {
    await useFetch('/api/tasks');
  } catch (err) {
    void err;
  }
}

async function createNitroTask(): Promise<void> {
  try {
    await $fetch('/api/tasks/9', { method: 'POST' });
  } catch (err) {
    void err;
  }
}

async function pingNitroHealthz(): Promise<void> {
  try {
    await $fetch('/healthz');
  } catch (err) {
    void err;
  }
}

// Seeded Ground-Truth defect: 404 on Hono
async function fetchMissingHonoManifest(): Promise<void> {
  try {
    await $fetch('/api/v1/hono/nonexistent-manifest');
  } catch (err) {
    void err;
  }
}

// Seeded Ground-Truth defect: 405 on Flask (GET-only route)
async function deleteFlaskTags(): Promise<void> {
  try {
    await $fetch('/api/v1/tags', { method: 'DELETE' });
  } catch (err) {
    void err;
  }
}

void [
  fetchFlaskOrder,
  fetchFlaskTags,
  updateFlaskOrder,
  fetchNestInvoices,
  payNestInvoice,
  fetchKoaItems,
  createKoaItem,
  fetchHonoShipments,
  createHonoShipment,
  fetchNitroTasks,
  createNitroTask,
  pingNitroHealthz,
  fetchMissingHonoManifest,
  deleteFlaskTags,
];
</script>

<template>
  <section>
    <h1>Operations Dashboard</h1>
  </section>
</template>
