<script>
  import AdminScreen from './components/AdminScreen.svelte';
  import CallScreen from './components/CallScreen.svelte';
  import JoinScreen from './components/JoinScreen.svelte';
  import { Call } from './lib/call.svelte.js';
  import { forgetRoom, load, nameKey, passwordKey, readInvite, rememberRoom, save } from './lib/settings.js';

  // Moving between screens is a normal page load, so the path never changes under this component.
  const admin = /^\/admin\/?$/.test(location.pathname);

  // A made-up call to try the screen with: /?mock=8
  const mock = location.pathname === '/' && new URLSearchParams(location.search).has('mock');

  const call = new Call();
  // The admin page uses the part after # for the room to open, not for an invite.
  const invite = admin ? { room: '', password: '' } : readInvite();
  const room = invite.room || load('room');

  const saved = load(passwordKey(room));
  // Where the password came from, so the join screen can say so.
  const source = invite.password ? 'link' : saved ? 'saved' : '';

  // What is in the join form. Kept here so it survives a failed join.
  let fields = $state({ name: (room && load(nameKey(room))) || load('name'), room, password: invite.password || saved });

  // Back in a call this tab was in (from admin, or after a reload): joined again at once, as the same person.
  // Read before the effect below forgets it while the page starts idle.
  const IN_CALL = 'inCall';
  const back = !admin && !mock && sessionStorage.getItem(IN_CALL) === room;
  if (back && fields.name && fields.password) call.join({ ...fields, rejoin: true });

  // Remembered only while connected, and only for this tab. A call in this page that ends (leaving, or a
  // failed join) forgets it; a page that never had a call, like admin, leaves it alone.
  let started = back;
  $effect(() => {
    if (call.status === 'connected') sessionStorage.setItem(IN_CALL, call.room);
    if (call.status !== 'idle') started = true;
    else if (started) sessionStorage.removeItem(IN_CALL);
  });

  function join(details) {
    call.join(details);
  }

  // Also after renaming in the room: the form and the next visit use the current name.
  $effect(() => {
    if (!call.name) return;
    fields.name = call.name;
    save('name', call.name);
    if (call.room) save(nameKey(call.room), call.name);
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
    if (['bad_password', 'removed'].includes(call.errorCode) && load(key) === call.password) {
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

  // A remembered room is joined at once with the name already in use. A failure shows the join screen.
  function switchRoom({ room, password }) {
    const name = call.name;
    call.leave();
    fields.room = room;
    fields.password = password;
    call.join({ name, room, password });
  }

  // An invite link opened in a tab that already shows the app. In a call it is joined at once, like a
  // remembered room; otherwise it fills the form.
  function onhashchange() {
    const next = readInvite();
    if (!next.password) return;
    if (call.status !== 'idle') return switchRoom({ room: next.room || call.room, password: next.password });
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
  <JoinScreen bind:fields {source} error={call.error} errorCode={call.errorCode} onjoin={join} />
{:else}
  <!-- Anew for each room: its notification choice and list of other rooms are read once. -->
  {#key call.room}
    <CallScreen {call} onanother={anotherRoom} onswitch={switchRoom} />
  {/key}
{/if}
