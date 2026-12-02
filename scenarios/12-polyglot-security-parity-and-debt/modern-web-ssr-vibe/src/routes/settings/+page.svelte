<script lang="ts">
  // SvelteKit SSR unguarded browser global (QA-SSR-HYDRATION-01) + VIBE-SEC-001 PUBLIC_* secret
  const mode = localStorage.getItem('mode');
  const exposedSecret = import.meta.env.PUBLIC_SERVICE_ROLE_KEY;
  export let rawBio = '';
</script>

<main data-mode={mode} data-key={exposedSecret}>
  {@html rawBio}
</main>
