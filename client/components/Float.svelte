<script>
  import { t } from '../lib/i18n.svelte.js';
  import { faceStream } from '../lib/float-card.js';
  import { canFloat } from '../lib/platform.js';
  import Avatar from './Avatar.svelte';
  import Icon from './Icon.svelte';

  // Whoever is talking, in a window that floats over other apps (picture in picture): their camera,
  // or else their face and name. A `caption` takes the name's place.
  let { person, caption, paused } = $props();

  let video = $state();
  let floating = $state(false);

  const camera = $derived(!paused && person?.video && !person.videoPaused ? person.video : null);
  const card = canFloat() ? faceStream() : null;
  const track = $derived(camera ?? (card ? card.track : null));
  let face = $state();

  $effect(() => {
    if (!card || camera) return;
    const text = caption || person.name;
    person.face; // redraw at once when they pick another,
    person.level; // or their mouth moves
    const draw = () => card.draw(face, text);
    draw();
    // A canvas gives a frame only when drawn on, and the window needs them to keep coming.
    const timer = setInterval(draw, 500);
    return () => clearInterval(timer);
  });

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

{#if canFloat()}
  <button aria-pressed={floating} onclick={toggle}>
    <Icon name="float" />
    {t('float')}
    {#if !camera}
      <span class="float-source" bind:this={face}><Avatar name={person.name} face={person.face} level={person.muted ? 0 : person.level} /></span>
    {/if}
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
