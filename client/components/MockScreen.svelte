<script>
  import { t } from '../lib/i18n.svelte.js';
  import { MockCall, MOST } from '../lib/mock-call.svelte.js';
  import CallScreen from './CallScreen.svelte';

  const asked = Number(new URLSearchParams(location.search).get('mock') || MOST);
  const call = new MockCall(Math.min(MOST, Math.max(1, Math.trunc(asked) || MOST)));
  $effect(() => () => call.stop());
</script>

<CallScreen {call} onanother={() => call.leave()}>
  {#snippet extra()}
    <h2>{t('test')}</h2>
    <p>{t('people', call.peers.length + 1)}</p>
    <button disabled={!call.peers.length} onclick={() => call.remove()}>{t('removePerson')}</button>
    <button disabled={call.peers.length >= MOST - 1} onclick={() => call.add()}>{t('addPerson')}</button>
    <button disabled={!call.peers.length} onclick={() => call.peerShare()}>
      {t(call.peers[0]?.screen ? 'stopFakeShare' : 'fakeShare')}
    </button>
    <button disabled={!call.peers.length} popovertarget="settings" popovertargetaction="hide" onclick={() => call.fakeMute()}>{t('fakeMute')}</button>
  {/snippet}
</CallScreen>
