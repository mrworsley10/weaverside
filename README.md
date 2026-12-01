# Weaverside

What's on around Northwich: events, clubs and things to do in town and the villages. **weaverside.co.uk**

- **Site:** the files in this folder, hosted free by GitHub Pages
- **Data, admin sign-in and photos:** Supabase, sharing the **Spoonbook** project (free plan). Everything Weaverside adds is prefixed `ws_` / `ws-`, so it never touches Spoonbook's data.
- **Snap & paste importer:** a small Supabase function that asks Claude to read a pasted post or a poster photo. Admins only. Costs roughly a penny or two per import on your Anthropic account.

The built-in events and clubs live in `index.html` (search for `const SEED` and `const CLUBS`). Events you publish, submissions and photos live in Supabase.

---

## One-time setup

### 1. Supabase database
1. Open the **Spoonbook** project at supabase.com.
2. The admin email in [`supabase/schema.sql`](supabase/schema.sql) is already set to littlelighthousedigital@gmail.com.
3. Go to **SQL Editor → New query**, paste it all in and press **Run**. It should say *Success. No rows returned*. (Safe to run again.)

To add another admin later, run: `insert into ws_admins (email) values ('their@email.com');`

### 2. Admin account (no emails needed)
Weaverside shares Spoonbook's sign-in system, so it avoids sending any emails (they'd come from Spoonbook's address).
1. **Authentication → Users → Add user → Create new user**.
2. Email `littlelighthousedigital@gmail.com`, choose a password, tick **Auto Confirm User**, then **Create user**.
3. Sign in at `weaverside.co.uk/#admin` with that email and password.

Forgotten the password? Change it in the same Users screen (⋯ → Reset/Update password) rather than an email reset.
Leave Authentication → URL Configuration alone: Weaverside doesn't need it.

### 3. Connect the site to Supabase
Already done in [`config.js`](config.js) (Spoonbook's project URL and publishable key, both safe to be public). Never paste the secret / service_role key there.

### 4. The importer (optional but handy)
1. Get an API key at console.anthropic.com → **API Keys**.
2. In Supabase: **Edge Functions → Secrets → Add new secret**: name `ANTHROPIC_API_KEY`, value your key.
3. **Edge Functions → Deploy a new function → Via Editor**, name it `import`, replace the example code with [`supabase/functions/import/index.ts`](supabase/functions/import/index.ts), and press **Deploy**.

### 5. GitHub Pages
In this repository: **Settings → Pages → Build and deployment → Source: Deploy from a branch → Branch: `main`, folder `/ (root)` → Save**. Under **Custom domain** it should already show `weaverside.co.uk` (from the `CNAME` file). Tick **Enforce HTTPS** once it's offered.

### 6. The domain (Namecheap)
**Domain List → Manage → Advanced DNS**, remove any parking records, then add:

| Type | Host | Value |
|---|---|---|
| A | @ | 185.199.108.153 |
| A | @ | 185.199.109.153 |
| A | @ | 185.199.110.153 |
| A | @ | 185.199.111.153 |
| CNAME | www | mrworsley10.github.io. |

It can take from a few minutes to a few hours to start working.

---

## Day to day
- **Admin:** go to `weaverside.co.uk/#admin` (also linked in the footer) and sign in with your email and password.
- **Add events:** paste a post or add a poster photo in the importer, check the draft, Publish. Or fill the form by hand.
- **Approve submissions:** they appear under *Waiting for approval*.
- **Photos:** *Add landscape photo* on any card while signed in. Portrait photos are refused.
- **Friday roundup:** copy it from the Admin page into Facebook or Metricool.
