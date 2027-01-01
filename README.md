# EUEE Prep

Foundation for an Ethiopian University Entrance Examination preparation app, built with Next.js App Router, TypeScript, Tailwind CSS, and Supabase.

## Local setup

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env.local` and fill in the Supabase keys, `TELEGRAM_BOT_TOKEN`, `NEXT_PUBLIC_APP_URL`, and a random `TELEGRAM_WEBHOOK_SECRET`.
3. Deploy to an HTTPS URL on Vercel. Telegram Mini Apps need a public HTTPS address.
4. Run `npm run telegram:webhook:set` to register the `/start` webhook and set the bot's menu button to open the subject catalog.
5. Open your bot in Telegram and send `/start`. Tap **Start Preparing** to open the Mini App.

For local web development, run `npm run dev` and open `http://localhost:3000` in a browser. Telegram cannot open that private address as a Mini App; use your deployed Vercel HTTPS URL for an end-to-end Telegram login test. Keep the bot token server-only.

Telegram `initData` is checked on the server. A server-only Supabase secret key provisions the matching Auth user and profile, then exchanges a generated email token for a Supabase session. No email is sent. Never expose `SUPABASE_SECRET_KEY`, the legacy `SUPABASE_SERVICE_ROLE_KEY`, or `TELEGRAM_BOT_TOKEN` through a `NEXT_PUBLIC_` variable.

Apply schema changes with `npx supabase db push --remote` after linking the CLI to the project. SQL migrations and development seed configuration live in `supabase/`.

## Admin dashboard

After signing in to the Mini App once, read the Telegram numeric ID for your account from `public.users` in the Supabase SQL editor:

```sql
select telegram_id, display_name from public.users order by created_at desc;
```

Set `TELEGRAM_ADMIN_IDS` to one or more comma-separated Telegram IDs in `.env.local` and in Vercel, then restart locally or redeploy. The `/admin` link appears only for those IDs. Admin APIs verify the Supabase session and Telegram ID server-side.

Apply the admin account controls migration with `npx supabase db push --remote`. The dashboard lists the latest signed-in students and allows student accounts to be suspended/reactivated. Its JSON importer previews questions in a navigable card before the **Save** action imports the batch (up to 500 questions, maximum 2 MB). Download the JSON template from the dashboard. Each question needs an existing `subject_slug`; optional `exam_id` and `topic_id` values are database UUIDs. Suspended accounts are denied sign-in and private-data access by RLS.

## Question practice

The Practice section lets students choose a subject and start a randomized set of 10, 20, or 50 questions. The selected question set and each answer are stored in the student's practice attempt; explanations and correct answers are returned only after an answer is submitted. Question and explanation text support inline or display math delimited with `$...$`, `$$...$$`, `\(...\)`, or `\[...\]`, as well as HTTPS question images.

Apply the practice schema migration with `npx supabase db push --remote` after linking to the Supabase project. It adds a subject association to practice attempts and a stable question order for saved sessions. The question practice API and UI are separate from the admin JSON importer; questions must already exist in the database.

## Quality commands

- `npm run lint`
- `npm run typecheck`
- `npm run build`

## Offline support

The app registers a service worker and web app manifest for installable PWA behavior.
Previously viewed practice and exam question data is stored in IndexedDB.

- Practice answers and session completion are queued locally, then synchronized with Supabase when connectivity returns.
- Exam answers, flags, question position, and remaining timer are preserved locally in IndexedDB.
- A connection status and install prompt appear as needed.
- Login, Telegram authentication, subscription payments, withdrawals, and server-created final submissions remain network-required operations.

## Notifications

Apply the notifications migration with `npx supabase db push --remote`. Payment decisions are recorded in each student's notification history and sent by Telegram. The daily Vercel Cron job sends one reminder three days before an active subscription expires; configure a random server-only `CRON_SECRET` in `.env.local` and Vercel. New courses and exam papers notify active subscribers of the corresponding stream in-app and through Telegram. Students can review and mark notifications read from their profile.

## Payments and subscriptions

Apply `202701010002_payment_automation.sql` after the subscription-request migration. It adds cross-method transaction-reference deduplication, payment receipts, request audit history, and rejected-request resubmission links. Before creating the global deduplication index, the migration checks for existing duplicate references among non-rejected requests and stops with the conflicting references; review them without deleting historical payment records, then retry. Approved payments receive a numbered receipt, shown to the student and included in Telegram approval messages. Students must upload the receipt screenshot again when resubmitting a rejected payment because screenshots are forwarded to Telegram and are not stored. Subscription access ends immediately at expiry; there is no grace period. Admin payment requests continue to be sent to the configured Telegram admin queue.

## Language and appearance

The student interface offers English, Amharic, and Afaan Oromo from the header language selector; the preference is saved in a browser cookie. Course and question text stays in the language supplied by the content author. The app uses a light-only appearance.
