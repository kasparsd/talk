<script>
  import { t } from '../lib/i18n.svelte.js';

  // Someone else's screen: the whole picture, with full screen and a way to end it for everyone.
  let { name, track, paused, onstop } = $props();

  let video;

  const show = (track) => (element) => {
    element.muted = true;
    element.srcObject = new MediaStream([track]);
    element.play().catch(() => {});
    return () => (element.srcObject = null);
  };

  // iPhones can only make the video itself full screen.
  const fullScreen = () => (video.requestFullscreen ? video.requestFullscreen() : video.webkitEnterFullscreen?.());
</script>

<li class="tile share">
  <div class="picture">
    {#if paused}<span style:grid-area="1 / 1">{t('screenPaused')}</span>{/if}
    <video style:visibility={paused ? 'hidden' : 'visible'} bind:this={video} autoplay playsinline muted {@attach show(track)}></video>
  </div>
  <p class="name"><span>{t('screenOf', name)}</span></p>
  <button disabled={paused} onclick={fullScreen}>{t('fullScreen')}</button>
  <button onclick={onstop}>{t('stopSharing')}</button>
</li>
