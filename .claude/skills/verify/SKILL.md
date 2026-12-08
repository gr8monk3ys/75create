---
name: verify
description: Boots the 75 Create Next.js app in local-only mode (no Supabase, no env file) and checks that the landing page and the sign-in page render.
---

# Verify 75 Create

No `.env.local` is needed: with no Supabase variables set the app runs entirely in
the browser and sign-in offers "Continue on this device".

1. Install: `bun install --frozen-lockfile`

2. Start the dev server on a free port, in the background, and wait for it:

   ```bash
   bun run dev -p 3182 > /tmp/75create-dev.log 2>&1 &
   for i in $(seq 90); do curl -fsS -o /dev/null localhost:3182 && break; sleep 1; done
   ```

3. Check the running app:

   ```bash
   curl -sS -o /dev/null -w '%{http_code}\n' localhost:3182/          # 200
   curl -sS localhost:3182/ | grep -o '<title>[^<]*</title>'
   # <title>75 Create — 75 days of creative discipline</title>
   curl -sS localhost:3182/signin | grep -o 'Continue on this device' | head -1
   # Continue on this device
   ```

   For a UI change, open the page you touched in a browser at `localhost:3182` and
   walk it: sign in on this device, start a challenge, land on "Day 1 of 75".

4. Stop it: `pkill -f '[n]ext dev -p 3182'`

The service worker, security headers and static prerendering only exist in a
production build; for those run `bun run test:e2e` (builds, then drives `next start`).
