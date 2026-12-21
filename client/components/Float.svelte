<script>
  import { t } from '../lib/i18n.svelte.js';
  import { canFloat } from '../lib/platform.js';
  import Icon from './Icon.svelte';

  // The video of whoever is talking, in a window that floats over other apps (picture in picture).
  let { track } = $props();

  let video = $state();
  let floating = $state(false);

  $effect(() => {
    if (!video || !track) return;
    video.muted = true; // sound comes from the <audio> elements
    // Only the source changes, so an open window stays open when someone else starts talking.
    video.srcObject = new MediaStream([track]);
    video.play().catch(() => {});
  });

  // Safari reports its own picture in picture this way.
  const watch = (element) => {
    const changed = () => (floating = element.webkitPresentationMode === 'picture-in-picture');
    element.addEventListener('webkitpresentationmodechanged', changed);
    return () => element.removeEventListener('webkitpresentationmodechanged', changed);
  };

  // Has to be called straight from the press: browsers allow it only then.
  function toggle() {
    const failed = (error) => console.warn(error);
    if (video.webkitSetPresentationMode) {
      video.webkitSetPresentationMode(floating ? 'inline' : 'picture-in-picture');
    } else if (floating) {
      document.exitPictureInPicture().catch(failed);
    } else {
      video.requestPictureInPicture().catch(failed);
    }
  }
</script>

{#if canFloat() && (track || floating)}
  <button aria-pressed={floating} onclick={toggle}>
    <Icon name="float" />
    {t('float')}
    <video
      class="float-source"
      autoplay
      playsinline
      muted
      aria-hidden="true"
      bind:this={video}
      {@attach watch}
      onenterpictureinpicture={() => (floating = true)}
      onleavepictureinpicture={() => (floating = false)}
    ></video>
  </button>
{/if}
