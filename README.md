# 75 Create

A free, zero-friction tracker for a **75-day creative discipline challenge** — the
75 Hard / 75 Fluent format, adapted for creative work. Do five daily tasks for 75
days, keep a streak, log the work, and walk away with 75 days of documented output.

The app is **local-first**: it runs entirely in the browser with no backend, so
you can `bun dev` and use it immediately. Persistence goes through a `Repository`
interface (localStorage + IndexedDB), and setting two env vars swaps in the
Supabase implementation for real auth and cross-device sync without touching
feature code — see [Optional server backend](#optional-server-backend-supabase).
Reads stay local either way, so offline keeps working.

## Quick start

Requires [Bun](https://bun.sh) ≥ 1.2 (the version in `packageManager` is what CI
uses). Bun is the package manager, script runner, and test runner; there is no
npm lockfile.

```bash
bun install
bun dev            # http://localhost:3000
bun test           # unit tests (bun:test)
bun run lint       # ESLint (flat config, next/core-web-vitals)
bun run typecheck  # tsc --noEmit
bun run build      # production build (regenerates PWA icons first)
bun run check      # lint + typecheck + unit tests
bun run test:e2e   # Playwright, against a real production build
```

## What's built (MVP F1–F10)

- **Auth** — without a backend, "continue on this device" (an email names the
  local account); with Supabase, real magic link and Google sign-in.
- **Setup wizard** — medium, customizable rules (3–7, lock at start), miss policy
  (Classic by default, the 75 Hard rule), start date, a "why I started" note,
  and a last look at what's about to lock.
- **A way out, never hidden** — Settings can end the running challenge: before
  Day 1 it's a free redo, after it the attempt is archived where it stands.
- **Daily check-in** — the day's rules, a ≤500-char log and an image artifact
  (compressed, ≤5 MB) or link, all autosaved. "Log the day" and "Capture an
  artifact" are met by the log and the artifact themselves, not a checkbox.
  Keyboard shortcuts (1–7 tick a rule, N jumps to the log) and a "How today
  works" explainer; the card says when today closes.
- **The grid** — the signature 75-cell hand-stamped pigment grid; streak, day
  counter and the stakes (policy, Grace skip tokens left, extensions) always
  visible. Past days open from the grid to show their log and artifacts.
- **Miss-policy engine** — Classic / Grace (3 skip tokens per attempt; a spent
  token keeps the streak) / Extend, applied at day rollover per the user's
  timezone and late-night buffer. A setting change that would decide a day
  (close today before it's made, or reopen a closed one) is refused with the
  reason. Ended attempts and finished rounds stay in history, never deleted.
- **Reminders** — opt-in daily reminder at a chosen local time, only while
  today is still to make: Web Push (reaches a closed app, including an
  installed PWA on iOS), email for devices without push, or an in-page
  notification as the no-server fallback.
- **Recap & certificate** — the recap is available any time; the certificate
  unlocks when the challenge finishes, worded true to the policy ("made" only
  when every day was).
- **After Day 75** — maintenance mode (a daily log and artifact, no rules) and
  new-round options.
- **Share link** — read-only page that carries a progress snapshot in the URL
  fragment (owner opts into including logs; artifacts are never shared).
- **Export** — one-click ZIP of logs, ticks and links (JSON + CSV) and artifact
  images.
- **Account deletion** — immediate and permanent: local storage, remote rows,
  artifact images, and the auth account itself.

Plus milestone celebrations (days 7/25/50 and the real last day, spoken as
well as shown) and the why-note resurfaced on a missed day. The browser is
asked to keep storage persistent once a challenge starts, and an unreadable
store is kept aside rather than overwritten.

## Architecture

- **Next.js (App Router) + TypeScript + Tailwind**, styled-jsx for component styles.
- **Bun** for installs, scripts, and tests (`bun test` with happy-dom +
  fake-indexeddb, wired up in `tests/setup.ts` via `bunfig.toml`).
- `src/lib/challengeSession.ts` — the challenge session: rollover, the completion
  rule, the tally, milestones, day-boundary changes, start / reset / end /
  maintenance / new round and history, all behind one interface that takes a
  Repository and a clock and returns a snapshot. This is the tested
  correctness core; `challengeEngine.ts` (day states, streaks, miss
  consequences) and `creativeDay.ts` (the buffer-aware "what day is it") sit
  behind it.
- `src/lib/repository.ts` + `localRepository.ts` — persistence abstraction;
  accounts sharing a device are parked per account, never merged.
- `src/lib/logDraft.ts` — the log while it's being written: debounced save,
  flush on hide, adopting a log synced from elsewhere, and holding the
  celebration until the writer pauses (timers injected, unit-tested).
- `src/components/AppProvider.tsx` — a thin React adapter over the session:
  re-syncs on a minute tick, on focus, visibility and other-tab writes (with a
  backend, after pulling from the other devices), exposes `useApp()`.
- `GLOSSARY.md` — the domain glossary; `PRODUCT.md` — product context.

See `docs/superpowers/specs/` for the design spec and `docs/superpowers/plans/` for
the implementation plan.

## Design

"The daily mark" — riso pigment on sketch paper. The filling 75-cell grid is the
brand and the growth loop (built to be screenshot-shared). Bricolage Grotesque /
Instrument Sans / Space Mono. Calm by default, celebratory on completion; private by
default.

## Install as an app

75 Create is an installable PWA: full icon set, offline support via a service
worker (network-first navigations, cached app shell), and standalone display.
On mobile, use "Add to Home Screen"; on desktop Chrome/Edge, use the install
icon in the address bar. Since all state is local, the installed app works
fully offline after the first visit.

## Optional server backend (Supabase)

The steps to put it live, in order, are in [docs/go-live.md](docs/go-live.md).
This section says what each part does.

The app is fully functional with no server. To turn on **real auth (magic
link / Google)** and **cross-device sync**:

1. Create a Supabase project and run the migrations in order:
   `supabase/migrations/0001_init.sql` (tables + RLS + the private `artifacts`
   storage bucket), `0002_hardening.sql` (server-owned `updated_at`,
   policies scoped to authenticated users, reminder index), then
   `0003_push.sql` (push subscriptions).
2. Enable the Email (magic link) and Google providers under Auth.
3. Build with the env vars (all are listed in `.env.example`):

   ```
   NEXT_PUBLIC_SUPABASE_URL=https://<ref>.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon key>
   ```

Set `NEXT_PUBLIC_SITE_URL` to the deployed origin as well, so Open Graph images
in link previews resolve against the real domain instead of `localhost`. (On
Vercel this falls back to the production URL automatically.)

Without those vars, nothing changes — prototype local sign-in, single device.
With only one of them the build stops, rather than quietly shipping that.
With them, the server session becomes the source of truth for auth, and a
write-through outbox (`src/lib/syncedRepository.ts`) mirrors every local
mutation to Postgres (JSONB rows) and artifact images to Storage. Day data
from another device is merged, never replaced: a completion, tick, artifact
or newer log on either side survives, and a day this device had already
counted as missed is given back if it turns out to have been made. The app
pulls before deciding what's missed whenever it returns to the foreground.
It stays local-first: reads are always served locally, so offline keeps
working; the outbox flushes when back online.

**Email reminders:** deploy `supabase/functions/send-reminders` and schedule
it every 15 minutes; it emails users at their chosen reminder time via Resend,
only while a running challenge's today isn't made yet, and not to users whose
device gets push.
Set three function secrets: `RESEND_API_KEY`, `REMINDER_FROM` (a verified
sender), and `REMINDER_SECRET`. The scheduler must send that secret as an
`x-reminder-secret` header — without it the function refuses the request, so
the URL isn't an open email-sending endpoint billed to your account.
(`supabase/config.toml` turns off the platform's user-token check for the two
scheduled functions; that secret is their check.) Build with
`NEXT_PUBLIC_EMAIL_REMINDERS=1` once it runs, so Settings mentions the email.

**Push notifications (the one that reaches phones):** generate a VAPID key pair
(`npx web-push generate-vapid-keys`), then:

- build with `NEXT_PUBLIC_VAPID_PUBLIC_KEY=<public key>`;
- deploy `supabase/functions/send-push` with secrets `VAPID_PUBLIC_KEY`,
  `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (a `mailto:` or `https:` contact URL)
  and `PUSH_SECRET`, and schedule it every 15 minutes with an
  `x-push-secret` header.

Turning on the reminder in settings then subscribes that device, and the
notification arrives with the app closed. On iOS this requires the app to be
added to the Home Screen (16.4+) — in a Safari tab, no web notification of any
kind is possible.

**Browser notifications** fire client-side with no server, but only while the
app is open. They go through the service worker, since phones refuse the plain
`Notification` constructor; on iOS the app has to be on the Home Screen. They
remain the fallback when push isn't configured.

**Account deletion:** deploy `supabase/functions/delete-account` (leave JWT
verification on — it deletes whoever is calling, and takes no user id). The app
invokes it after wiping the remote data, so deleting an account really
removes the auth user rather than leaving one that can sign back in. Without it
deployed the data is still deleted; only the account record survives. If the
server can't be reached, nothing on the device is wiped and Settings says so.

### Error reporting

Set `NEXT_PUBLIC_ERROR_ENDPOINT` to a URL that accepts a JSON POST and every
error boundary, unhandled rejection and window error is reported to it. Without
it, errors are logged to the console and nothing leaves the device.

## Status

Feature-complete product: web app + installable offline PWA, with an optional
Supabase backend (auth, sync, push and email reminders, account deletion) that
activates via env vars.

Known gaps before this is safe to hand to strangers:

- **Push delivery is unverified end to end.** The client subscription, service
  worker handlers, VAPID signing (unit-tested against WebCrypto) and sender are
  all in place, but no push has been delivered through a real push service —
  that needs VAPID keys and a deployed function.
- **Local-only by default.** Without Supabase configured, a cache clear loses the
  challenge — and on iOS, Safari caps script-writable storage at seven days for
  a site that isn't installed to the home screen.
- There is **no native mobile app** — the mobile experience is the PWA.
