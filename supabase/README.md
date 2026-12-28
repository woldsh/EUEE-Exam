# Supabase database

The schema is managed by ordered SQL files in `migrations/`. Apply changes with the Supabase CLI (`supabase db push` for a linked project). Do not create or edit production tables manually in the dashboard.

## Identity and access

- `public.users.id` equals the associated Supabase Auth user ID. Telegram sign-in validates `WebApp.initData` server-side, provisions an auto-confirmed internal Auth identity and profile server-side, then exchanges a server-generated magic-link token for a normal Supabase session whose `auth.uid()` matches that ID.
- `SUPABASE_SECRET_KEY` (or the legacy `SUPABASE_SERVICE_ROLE_KEY`) and `TELEGRAM_BOT_TOKEN` are server-only. Neither may be prefixed with `NEXT_PUBLIC_` or returned to the browser.
- Catalog tables are readable by `anon` and `authenticated`. Only trusted server credentials should write educational content.
- Question prompts and options are client-readable. `correct_answer` and `explanation` are intentionally excluded from client column grants and should be read only by trusted server routes.
- Attempts, answers, and bookmarks are scoped to `auth.uid()` with RLS. Attempt answer correctness is computed by a database trigger, and clients cannot read or set `is_correct` directly.

## Development seed

`config.toml` loads `seed/dev.sql` during a local database reset. Every seeded question is marked as fabricated demo content and is not an official EUEE question. The seed is safe to run more than once.
