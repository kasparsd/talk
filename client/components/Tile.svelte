<script>
  import { t } from '../lib/i18n.svelte.js';
  import { invoke } from '../lib/platform.js';
  import Avatar from './Avatar.svelte';
  import Icon from './Icon.svelte';

  let { name, face, level, self = false, muted, video, speaking, onmute, onstop } = $props();

  const menu = $props.id();
  // What can be done to someone else just now.
  const canMute = $derived(onmute && !muted);

  // Cards keep names short. The full one is in the tooltip and for screen readers.
  const LONGEST = 16;
  const short = $derived([...name].length > LONGEST ? `${[...name].slice(0, LONGEST).join('').trimEnd()}…` : name);

  const show = (track) => (element) => {
    element.muted = true; // sound comes from the <audio> elements
    element.srcObject = new MediaStream([track]);
    element.play().catch(() => {});
    return () => (element.srcObject = null);
  };
</script>

<li class="tile" data-speaking={speaking || undefined}>
  <div class="picture">
    {#if video}
      <video class={{ mirrored: self }} autoplay playsinline muted {@attach show(video)}></video>
    {:else}
      <!-- A muted mouth never moves, whatever was last heard. -->
      <Avatar {name} {face} level={muted ? 0 : level} />
    {/if}
  </div>
  <p class="name" title={name}>
    <span class="tag">
      <span class="who" aria-hidden={short !== name || undefined}>{short}</span>
      {#if short !== name}<span class="sr">{name}</span>{/if}
      {#if self}<span class="you">{t('you')}</span>{/if}
    </span>
    {#if speaking && !muted}<span class="sr">{t('talking')}</span>{/if}
    {#if self}<span class="pencil"><Icon name="edit" /></span>{/if}
  </p>
  {#if muted}
    <!-- A status, not a control: filled, with no border. -->
    <span class="muted" role="img" aria-label={t('muted')}><Icon name="micOff" /></span>
  {/if}
  {#if self}
    <!-- The whole of your own tile opens the name dialog. -->
    <button class="edit" aria-label="{name} {t('you')}, {t('changeName')}" {...invoke('show-modal', 'rename')}></button>
  {/if}
  {#if canMute || onstop}
    <!-- Cards stay clean: pressing someone's tile offers what can be done. -->
    <button class="edit" aria-label={t(canMute ? 'muteNamed' : 'stopShareNamed', name)} title={name} popovertarget={menu}></button>
    <div id={menu} class="menu" popover>
      <strong>{name}</strong>
      {#if canMute}
        <button popovertarget={menu} popovertargetaction="hide" onclick={onmute}>
          <Icon name="micOff" />
          {t('mute')}
        </button>
      {/if}
      {#if onstop}
        <button popovertarget={menu} popovertargetaction="hide" onclick={onstop}>
          <Icon name="screen" />
          {t('stopSharing')}
        </button>
      {/if}
    </div>
  {/if}
</li>
