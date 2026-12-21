// Every user-visible string, in English and Latvian. Names typed by people and room names are
// inserted as they are, so Latvian sentences never need them declined or gendered.
// The push notification has its own two lines in public/sw.js.
import { load, save } from './settings.js';

const STRINGS = {
  en: {
    language: 'Language',
    name: 'Name',
    yourName: 'Your name',
    room: 'Room',
    password: 'Password',
    joinTitle: (room) => `Join ${room}`,
    joinRoom: 'Join room',
    otherRoomOrPassword: 'Use another room or password',
    manageRooms: 'Manage rooms',

    noName: ['No name yet', 'Type your name.'],
    noRoom: ['No room', 'Ask a grown-up for its name.'],
    noPassword: ['No password', 'Ask a grown-up for it.'],
    wrongJoin: ['Wrong room or password', 'Ask a grown-up to check them.'],
    lockedOut: ['Too many wrong passwords', 'Wait one minute, then try again.'],
    roomFull: ['This room is full', 'Try again later.'],
    badJoin: ['Could not open the room', 'Try a simpler name and room.'],

    notConnected: 'Not connected yet.',
    connectionLost: 'Connection lost. It comes back by itself.',
    changeName: 'Change name',
    save: 'Save',
    saving: 'Saving…',
    switchRoom: 'Switch room',
    anotherRoom: 'Another room',
    notifyMe: 'Notify me',
    turningOn: 'Turning on…',
    turningOff: 'Turning off…',
    notifyBlocked: 'Notify blocked',
    addToHomeScreen: 'For notifications, add Talk to your Home Screen.',
    noNotifications: 'No notifications',
    allowNotifications: 'Allow them in your browser settings, then press again.',
    notifyFailed: 'That did not work. Try again later.',
    listeningOnly: 'Listening only',
    cameraIsOff: 'Camera is off',
    needHttps: 'Ask a grown-up to open this page with an https:// address.',
    micDenied: 'Allow the microphone in your browser, then press Mic.',
    micMissing: 'No microphone was found.',
    micInUse: 'Close other apps that use the microphone, then press Mic.',
    camDenied: 'Allow the camera in your browser, then press Camera.',
    camMissing: 'No camera was found.',
    camInUse: 'Close other apps that use the camera, then press Camera.',
    camStopped: 'It stopped. Press Camera to try again.',
    camNotShared: 'It could not be shared. Press Camera to try again.',
    echoMuted: ['Mic muted because of echo', 'Use headphones or turn the volume down.'],
    noSound: 'No sound yet',
    tapToHear: 'Tap to hear',

    callControls: 'Call controls',
    mic: 'Mic',
    camera: 'Camera',
    starting: 'Starting…',
    noMic: 'No mic',
    micOn: 'Mic on',
    micOff: 'Mic off',
    cameraOn: 'Camera on',
    cameraOff: 'Camera off',
    joinCall: 'Join call',
    invite: 'Invite',
    leave: 'Leave',
    you: '(you)',
    muted: 'Muted',
    talking: 'talking',

    copyFailed: ["Couldn't copy the link", 'Copy it from here.'],
    inviteLink: 'Invite link',
    close: 'Close',
    linkCopied: 'Invite link copied',

    admin: 'Admin',
    adminPassword: 'Admin password',
    logIn: 'Log in',
    loggingIn: 'Logging in…',
    back: 'Back',
    rooms: 'Rooms',
    newRoom: 'New room',
    create: 'Create',
    creating: 'Creating…',
    noAdminPassword: ['No password', 'Type the admin password.'],
    wrongPassword: ['Wrong password', 'Check it and try again.'],
    loginFailed: ['Could not log in', 'Check the connection, then try again.'],
    noRoomName: ['No room name', 'Use letters and numbers.'],
    roomExists: ['That room exists', 'Pick another name.'],
    tooManyRooms: ['Too many rooms', 'Delete one first.'],
    notSaved: ['Not saved', 'Try again.'],
    noLabel: ['No label', 'Say who it is for.'],
    shortPassword: ['Password too short', 'Use at least 8 characters.'],
    usedPassword: ['Password already used', 'Pick another one.'],
    tooManyPasswords: ['Too many passwords', 'Remove one first.'],
    label: 'Label',
    labelExample: 'Grandma',
    optional: 'Optional',
    add: 'Add',
    adding: 'Adding…',
    cancel: 'Cancel',
    remove: 'Remove',
    removing: 'Removing…',
    delete: 'Delete',
    deleting: 'Deleting…',
    deleteRoom: 'Delete room',
    copyLink: 'Copy link',
    copyLinkFor: (label) => `Copy link for ${label}`,
    removeNamed: (label) => `Remove ${label}`,
    removeAsk: (label) => `Remove ${label}?`,
    deleteAsk: (room) => `Delete ${room}?`,
  },
  lv: {
    language: 'Valoda',
    name: 'Vārds',
    yourName: 'Tavs vārds',
    room: 'Istaba',
    password: 'Parole',
    joinTitle: (room) => `Istaba ${room}`,
    joinRoom: 'Ienākt istabā',
    otherRoomOrPassword: 'Cita istaba vai parole',
    manageRooms: 'Pārvaldīt istabas',

    noName: ['Nav vārda', 'Ieraksti savu vārdu.'],
    noRoom: ['Nav istabas', 'Pajautā pieaugušajam istabas nosaukumu.'],
    noPassword: ['Nav paroles', 'Pajautā paroli pieaugušajam.'],
    wrongJoin: ['Nepareiza istaba vai parole', 'Palūdz pieaugušajam tās pārbaudīt.'],
    lockedOut: ['Pārāk daudz nepareizu paroļu', 'Pagaidi minūti un mēģini vēlreiz.'],
    roomFull: ['Istaba ir pilna', 'Mēģini vēlāk.'],
    badJoin: ['Neizdevās atvērt istabu', 'Mēģini ar vienkāršāku vārdu un istabas nosaukumu.'],

    notConnected: 'Vēl nav savienojuma.',
    connectionLost: 'Savienojums pazuda. Tas atjaunosies pats.',
    changeName: 'Mainīt vārdu',
    save: 'Saglabāt',
    saving: 'Saglabā…',
    switchRoom: 'Mainīt istabu',
    anotherRoom: 'Cita istaba',
    notifyMe: 'Paziņot man',
    turningOn: 'Ieslēdz…',
    turningOff: 'Izslēdz…',
    notifyBlocked: 'Paziņojumi bloķēti',
    addToHomeScreen: 'Lai saņemtu paziņojumus, pievieno Talk sākuma ekrānam.',
    noNotifications: 'Paziņojumu nebūs',
    allowNotifications: 'Atļauj tos pārlūka iestatījumos un nospied vēlreiz.',
    notifyFailed: 'Neizdevās. Mēģini vēlāk.',
    listeningOnly: 'Tu tikai klausies',
    cameraIsOff: 'Kamera ir izslēgta',
    needHttps: 'Palūdz pieaugušajam atvērt šo lapu ar https:// adresi.',
    micDenied: 'Atļauj pārlūkā mikrofonu un nospied mikrofona pogu.',
    micMissing: 'Mikrofons netika atrasts.',
    micInUse: 'Aizver citas lietotnes, kas izmanto mikrofonu, un nospied mikrofona pogu.',
    camDenied: 'Atļauj pārlūkā kameru un nospied kameras pogu.',
    camMissing: 'Kamera netika atrasta.',
    camInUse: 'Aizver citas lietotnes, kas izmanto kameru, un nospied kameras pogu.',
    camStopped: 'Tā apstājās. Nospied kameras pogu vēlreiz.',
    camNotShared: 'Kameru neizdevās parādīt citiem. Nospied kameras pogu vēlreiz.',
    echoMuted: ['Mikrofons izslēgts atbalss dēļ', 'Lieto austiņas vai pagriez skaļumu klusāk.'],
    noSound: 'Vēl nav skaņas',
    tapToHear: 'Pieskaries, lai dzirdētu',

    callControls: 'Sarunas pogas',
    mic: 'Mikrofons',
    camera: 'Kamera',
    starting: 'Ieslēdz…',
    noMic: 'Nav mikrofona',
    micOn: 'Mikrofons ieslēgts',
    micOff: 'Mikrofons izslēgts',
    cameraOn: 'Kamera ieslēgta',
    cameraOff: 'Kamera izslēgta',
    joinCall: 'Pievienoties sarunai',
    invite: 'Uzaicināt',
    leave: 'Iziet',
    you: '(tu)',
    muted: 'Mikrofons izslēgts',
    talking: 'runā',

    copyFailed: ['Neizdevās nokopēt saiti', 'Nokopē to no šejienes.'],
    inviteLink: 'Ielūguma saite',
    close: 'Aizvērt',
    linkCopied: 'Ielūguma saite nokopēta',

    admin: 'Pārvaldība',
    adminPassword: 'Pārvaldnieka parole',
    logIn: 'Pieslēgties',
    loggingIn: 'Pieslēdzas…',
    back: 'Atpakaļ',
    rooms: 'Istabas',
    newRoom: 'Jauna istaba',
    create: 'Izveidot',
    creating: 'Izveido…',
    noAdminPassword: ['Nav paroles', 'Ieraksti pārvaldnieka paroli.'],
    wrongPassword: ['Nepareiza parole', 'Pārbaudi to un mēģini vēlreiz.'],
    loginFailed: ['Neizdevās pieslēgties', 'Pārbaudi savienojumu un mēģini vēlreiz.'],
    noRoomName: ['Nav istabas nosaukuma', 'Lieto ciparus un burtus bez garumzīmēm un mīkstinājuma zīmēm.'],
    roomExists: ['Tāda istaba jau ir', 'Izvēlies citu nosaukumu.'],
    tooManyRooms: ['Pārāk daudz istabu', 'Vispirms izdzēs kādu.'],
    notSaved: ['Nesaglabājās', 'Mēģini vēlreiz.'],
    noLabel: ['Nav norādīts, kam', 'Ieraksti, kam parole paredzēta.'],
    shortPassword: ['Parole ir par īsu', 'Vajag vismaz 8 zīmes.'],
    usedPassword: ['Tāda parole jau ir', 'Izvēlies citu.'],
    tooManyPasswords: ['Pārāk daudz paroļu', 'Vispirms noņem kādu.'],
    label: 'Kam',
    labelExample: 'Vecmāmiņa',
    optional: 'Nav obligāta',
    add: 'Pievienot',
    adding: 'Pievieno…',
    cancel: 'Atcelt',
    remove: 'Noņemt',
    removing: 'Noņem…',
    delete: 'Dzēst',
    deleting: 'Dzēš…',
    deleteRoom: 'Dzēst istabu',
    copyLink: 'Kopēt saiti',
    copyLinkFor: (label) => `Kopēt saiti: ${label}`,
    removeNamed: (label) => `Noņemt: ${label}`,
    removeAsk: (label) => `Noņemt: ${label}?`,
    deleteAsk: (room) => `Dzēst istabu ${room}?`,
  },
};

export const LANGUAGES = [
  { code: 'en', short: 'EN', label: 'English' },
  { code: 'lv', short: 'LV', label: 'Latviešu' },
];

const saved = load('lang');
let lang = $state(
  Object.hasOwn(STRINGS, saved) ? saved : navigator.languages.some((l) => l.startsWith('lv')) ? 'lv' : 'en',
);

export const language = () => lang;

/** The string for `key` in the current language. Reactive. */
export function t(key, value) {
  const entry = STRINGS[lang][key];
  return typeof entry === 'function' ? entry(value) : entry;
}

// The service worker cannot read localStorage, so the choice is also left in a cache for it.
function apply() {
  document.documentElement.lang = lang;
  globalThis.caches
    ?.open('talk')
    .then((cache) => cache.put('/lang', new Response(lang)))
    .catch(() => {});
}

export function setLanguage(code) {
  lang = code;
  save('lang', code);
  apply();
}

apply();
