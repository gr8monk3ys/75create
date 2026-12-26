# Go-live checklist

Setting names only. Never put a value in this file or in the repo. Every
`NEXT_PUBLIC_` setting is read at build time, so redeploy after changing one.

The app can go live on step 1 alone (each challenge then lives in one browser).
Steps 2 to 5 each add one thing. Step 3 needs 2; steps 4 and 5 need 2 and 3.

## 1. Host it

- [ ] Create the hosting project from this repo (Vercel detects Next.js and Bun; the build command is `bun run build`).
- [ ] Point the domain at it. It must be HTTPS: the offline app and notifications need it.
- [ ] Set `NEXT_PUBLIC_SITE_URL` to the full address, or link previews lose their image.
- [ ] Optional: set `NEXT_PUBLIC_ERROR_ENDPOINT` to a URL that accepts a JSON POST. Empty means errors stay in the visitor's console.

## 2. Accounts and sync (Supabase)

- [ ] Create the project and run `supabase link`, then `supabase db push` (runs `supabase/migrations/` in order).
- [ ] Auth > URL Configuration: set the Site URL, and add `<site address>/dashboard` to the redirect URLs.
- [ ] Auth > SMTP: set up a sender. The built-in one only emails your own Supabase team, so strangers would never get a magic link.
- [ ] Turn on the Google provider with its client ID and secret. The sign-in page always offers Google once there is a backend.
- [ ] Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in the host. The build stops if only one is set.

## 3. Account deletion

- [ ] `supabase functions deploy delete-account`. Until then, deleting an account removes the data but not the sign-in.
- [ ] Optional: function secret `APP_ORIGIN` (the site address) limits which site may call it.

## 4. Push reminders

- [ ] Generate a key pair with `npx web-push generate-vapid-keys`.
- [ ] Function secrets: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `PUSH_SECRET`.
- [ ] `supabase functions deploy send-push`, then schedule it every 15 minutes as a POST with the header `x-push-secret`.
- [ ] Set `NEXT_PUBLIC_VAPID_PUBLIC_KEY` in the host, to the same public key.

## 5. Email reminders

- [ ] Verify a sending domain in Resend.
- [ ] Function secrets: `RESEND_API_KEY`, `REMINDER_FROM`, `REMINDER_SECRET`.
- [ ] `supabase functions deploy send-reminders`, then schedule it every 15 minutes as a POST with the header `x-reminder-secret`.
- [ ] Set `NEXT_PUBLIC_EMAIL_REMINDERS` to `1` in the host, so Settings tells people about the email.

## Check it live

- [ ] Start a challenge, make Day 1, reload: it is still there. Then open the site with the network off.
- [ ] With accounts: sign in by magic link and by Google, on a phone and a laptop. A tick on one shows on the other.
- [ ] Sign out, reload: still signed out.
- [ ] Set the reminder a few minutes ahead, close the app, and wait up to 15 minutes for it. No push has been delivered through a real push service yet. On an iPhone, add the app to the Home Screen first.
- [ ] Delete a test account: its user is gone from Auth > Users, and its folder from the `artifacts` bucket.
