# Setup (phase 0, about 30 minutes, you do this)

Claude Code never creates accounts or handles passwords. You do these steps. Paste keys only into
`.env.local` (in a text editor) and into the Vercel / GitHub settings pages, never into a chat.

1. **GitHub:** create an empty **public** repo `devgtm-jobs` (public = unlimited free Actions minutes).
2. **Supabase** (supabase.com, free): New project `devgtm-jobs`, region Mumbai, save the DB password in your password manager.
   - Authentication > URL Configuration: Site URL `http://localhost:3000` for now (switch to the Vercel URL in phase 1),
     add both to Redirect URLs.
   - Project Settings > API: copy Project URL, anon key, service_role key.
3. **Vercel** (vercel.com, free Hobby, sign in with GitHub). You import the repo in phase 1.
   Public env vars: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`.
   Server-only env vars (step 5): `SUPABASE_SERVICE_ROLE_KEY`, `TURNSTILE_SECRET_KEY`, `RATE_LIMIT_SALT`.
4. **GitHub Actions secrets** (repo > Settings > Secrets and variables > Actions):
   `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`. Variable: `SITE_URL` = your Vercel URL.
5. **Cloudflare Turnstile** (dash.cloudflare.com, free): Turnstile > Add site, hostname = your Vercel domain + localhost,
   widget mode Managed. Site key -> `NEXT_PUBLIC_TURNSTILE_SITE_KEY` (Vercel + .env.local). Secret -> `TURNSTILE_SECRET_KEY`.
   Also add `SUPABASE_SERVICE_ROLE_KEY` and `RATE_LIMIT_SALT` to Vercel as **server** env vars (not exposed to the browser).
6. **Supabase Auth hardening:** Authentication > Providers > Email: confirm email ON, OTP expiry 900 seconds.
   URL Configuration: only your Vercel URL and http://localhost:3000. Turn OFF anonymous sign-ins.
   Authentication > Attack Protection: enable CAPTCHA, provider Turnstile, paste the Turnstile secret (sign-in forms then send the token).
7. **GitHub security** (repo > Settings > Code security): secret scanning + push protection ON, Dependabot alerts ON.
8. **Optional, alerts:** Brevo (brevo.com, free). Verify your Gmail as a single sender, then add secrets
   `BREVO_API_KEY`, `ALERTS_FROM_EMAIL`.
9. **Make yourself admin** after your first sign-in on the site (Supabase SQL editor):
   `update profiles set role = 'admin' where id = (select id from auth.users where email = 'you@example.com');`
10. Supabase's built-in mailer sends only a few auth emails per hour on the free tier. Fine for a demo.
   If you hit it, add Brevo SMTP under Authentication > SMTP.

## Start building
```bash
cd ~/Desktop/jobs/devgtm-jobs
git init && git remote add origin https://github.com/<you>/devgtm-jobs.git
cp .env.example .env.local        # fill it in yourself in a text editor
claude                            # then type: /model sonnet   and then: /phase 1
```
