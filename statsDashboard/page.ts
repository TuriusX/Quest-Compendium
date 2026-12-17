import { ADMIN_THEME_HEAD, ADMIN_THEME_BUTTON } from '../adminTheme';
import { styles } from './styles';
import { dashboard } from './dashboard';

export function page(firebaseConfig: Record<string, string>): string {
  const cfg = JSON.stringify(firebaseConfig).replace(/</g, '\\u003c');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer">
<title>Quest Compendium stats</title>
${ADMIN_THEME_HEAD}<style>${styles}</style></head>
<body>
<div class="mast"><div class="wrap brandbar">
  <div class="brand"><img src="/icon.svg" width="44" height="37" alt="">Quest Compendium</div>
  <span class="owner">Owner stats</span>
  <span class="space"></span>
  <span id="stamp"></span>
  <button class="square" id="refresh" aria-label="Refresh stats" title="Refresh stats" hidden><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2 6M20 5v6h-6"/></svg></button>
  ${ADMIN_THEME_BUTTON}
</div></div>
<div class="navwrap" id="menu" hidden><nav class="wrap" aria-label="Statistics"></nav></div>
<main class="wrap">
<section id="gate" class="box">
  <img src="/icon.svg" width="80" height="64" alt="">
  <h1>Owner stats</h1>
  <p id="message" role="status">Checking your account…</p>
  <button class="primary" id="signin" hidden>Sign in with Google</button>
  <button id="switchAccount" hidden>Switch account</button>
</section>
<div id="report" hidden>
  <div class="heading"><div><h1 id="title" tabindex="-1"></h1><p id="caption"></p></div>
  <div class="period" role="group" aria-label="Report period">
    <button data-win="24h">24 hours</button><button data-win="7d">7 days</button><button data-win="30d">30 days</button>
  </div></div>
  <div id="notice" role="status"></div><div id="out"></div>
</div>
</main>
<script type="module">
${dashboard}
try {
  const [{ initializeApp }, { getAuth, signInWithPopup, GoogleAuthProvider, onAuthStateChanged, signOut }] = await Promise.all([
    import('https://www.gstatic.com/firebasejs/10.13.0/firebase-app.js'),
    import('https://www.gstatic.com/firebasejs/10.13.0/firebase-auth.js')
  ]);
  const auth = getAuth(initializeApp(${cfg}));
  $('signin').onclick = async () => {
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, provider);
    } catch { $('message').textContent = 'Sign-in did not finish. Allow pop-ups and try again.'; }
  };
  $('switchAccount').onclick = () => signOut(auth);
  onAuthStateChanged(auth, accountChanged);
} catch {
  $('message').textContent = 'Could not load sign-in. Check your connection and allow www.gstatic.com, then reload.';
}
</script></body></html>`;
}
