<script>
  import AdminScreen from './components/AdminScreen.svelte';
  import CallScreen from './components/CallScreen.svelte';
  import JoinScreen from './components/JoinScreen.svelte';
  import { Call } from './lib/call.svelte.js';
  import { forgetRoom, load, passwordKey, readInvite, rememberRoom, save } from './lib/settings.js';

  // Moving between screens is a normal page load, so the path never changes under this component.
  const admin = /^\/admin\/?$/.test(location.pathname);

  // A made-up call to try the screen with: /?mock=8
  const mock = location.pathname === '/' && new URLSearchParams(location.search).has('mock');

  const call = new Call();
  const invite = readInvite();
  const room = invite.room || load('room');

  // What is in the join form. Kept here so it survives a failed join.
  let fields = $state({ name: load('name'), room, password: invite.password || load(passwordKey(room)) });

  function join(details) {
    call.join(details);
  }

  // Also after renaming in the room: the form and the next visit use the current name.
  $effect(() => {
    if (!call.name) return;
    fields.name = call.name;
    save('name', call.name);
  });

  // A room and its password are remembered once the server has accepted them.
  $effect(() => {
    if (call.status === 'connected') {
      save('room', call.room);
      save('face', call.face);
      save(passwordKey(call.room), call.password);
      rememberRoom(call.room);
      history.replaceState(history.state, '', `/room/${call.room}`);
    }
  });

  $effect(() => {
    // The field keeps what was typed; only the remembered copy is forgotten, and only if it was tried.
    const key = passwordKey(call.room);
    if (call.errorCode === 'bad_password' && load(key) === call.password) {
      save(key, '');
      forgetRoom(call.room);
    }
  });

  // An empty room and password bring up the full form.
  function anotherRoom() {
    call.leave();
    fields.room = fields.password = '';
    history.replaceState(history.state, '', '/');
  }

  // An invite link for this room opened in a tab that already shows the app.
  function onhashchange() {
    const next = readInvite();
    if (!next.password) return;
    if (next.room) fields.room = next.room;
    fields.password = next.password;
  }
</script>

<svelte:window {onhashchange} />

{#if admin}
  <AdminScreen />
{:else if mock}
  {#await import('./components/MockScreen.svelte') then { default: MockScreen }}
    <MockScreen />
  {/await}
{:else if call.status === 'idle'}
  <JoinScreen bind:fields error={call.error} errorCode={call.errorCode} onjoin={join} />
{:else}
  <CallScreen {call} onanother={anotherRoom} />
{/if}
