<script lang="ts">
  import { loadBffStatus } from '../../lib/bffClient';

  export let title = 'SvelteKit Dashboard';
  export async function refreshStatus(event: { fetch: typeof fetch }): Promise<unknown> {
    return loadBffStatus(event);
  }
</script>

<main>
  <h1>{title}</h1>
</main>
