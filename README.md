# OnSite Tech App

Private field app for OnSite Pro technicians. Access is by invitation only.

## What version 1 does

- Sign in with email and password
- Admin "Team" page: invite a technician by email, turn anyone's access off or back on
- Invited people set their own password from the email link
- "Forgot password" sends a reset link by email
- Turned-off users are signed out and cannot sign back in

## How it is built

- **Supabase**: logins, user list, and (later) job data
- **Netlify**: hosts the app and runs `netlify/functions/admin.js`, which does the admin actions with the Supabase secret key so that key never reaches a phone or browser
- Plain JavaScript with Vite, no framework

## One-time setup

### Supabase

1. **SQL Editor > New query**: paste all of `supabase/schema.sql` and click **Run**.
2. **Authentication > Sign In / Providers**: turn **off** "Allow new users to sign up". Invites still work.
3. **Authentication > URL Configuration**: set **Site URL** to the Netlify address, and add `https://YOUR-SITE.netlify.app/**` under **Redirect URLs**.
4. Make yourself the admin:
   - **Authentication > Users > Add user > Send invitation** to your own email, and set your password from the email.
   - In **SQL Editor**, run: `update public.profiles set role = 'admin' where email = 'YOUR-EMAIL';`

### Netlify

Import this repository, then under **Site configuration > Environment variables** add:

| Name | Where to find it | Secret? |
|---|---|---|
| `VITE_SUPABASE_URL` | Supabase: Project Settings > API > Project URL | No |
| `VITE_SUPABASE_ANON_KEY` | Supabase: publishable / anon key | No |
| `SUPABASE_URL` | Same as `VITE_SUPABASE_URL` | No |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase: secret / service_role key | **Yes, never share or commit** |
| `SITE_URL` | Your Netlify address, e.g. `https://onsite-tech.netlify.app` | No |

Redeploy after adding them.

## Run locally

```
cp .env.example .env   # fill in the two VITE_ values
npm install
npm run dev
```
