<script lang="ts">
  import { FORMAT_VERSION } from './format/version';
</script>

<main>
  <h1>OpenPresent</h1>
  <p>Nothing to open yet. Lesson format version {FORMAT_VERSION}.</p>
</main>

<style>
  main {
    height: 100%;
    display: grid;
    place-content: center;
    gap: 0.5rem;
    text-align: center;
  }

  h1 {
    margin: 0;
    font-size: 2rem;
    font-weight: 600;
    letter-spacing: -0.01em;
  }

  p {
    margin: 0;
    color: var(--text-muted);
  }
</style>
