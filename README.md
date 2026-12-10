# Fortune Publishers — AI eBook Services (Testing MVP)

Authors use AI to **write** (Ghostwriting), **edit** (Editing) and **market** (Marketing) their books.
Every AI action costs **credits**. Users get credits from monthly plans or buy top-up packs (Stripe **test mode**).

> **Prices & credit costs live in ONE file:** `src/lib/config.ts`. Change a number there and restart. That's it.

---

## 1. Get your free keys (≈15 minutes)

| What | Where | Put it in `.env` as |
|---|---|---|
| Database | https://neon.tech → Sign up → **New project** → copy the **Connection string** | `DATABASE_URL` |
| Groq (main AI) | https://console.groq.com/keys → **Create API Key** | `GROQ_API_KEY` |
| Gemini (backup AI) | https://aistudio.google.com/apikey → **Create API key** | `GEMINI_API_KEY` |
| Stripe (test) — *optional for now* | https://dashboard.stripe.com/test/apikeys → **Secret key** (`sk_test_…`) | `STRIPE_SECRET_KEY` |
| Stripe webhook — *optional for now* | see step 4 below | `STRIPE_WEBHOOK_SECRET` |

`AUTH_SECRET` is already filled in your local `.env`. For a new one, run:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

**One-time Stripe setting:** in the Stripe dashboard (test mode) go to **Settings → Billing → Customer portal** and click **Activate**. The "Manage subscription" button needs this.

## 2. Run it on your computer

You need **Node.js 22 or newer** (https://nodejs.org).

```bash
npm install            # install everything
cp .env.example .env   # only if you don't have a .env yet — then fill in the keys
npm run db:push        # create the database tables
npm run db:seed        # create the admin + test users
npm run dev            # start the app → open http://localhost:3000
```

Users created by the seed script:

| Who | Email | Password | Credits |
|---|---|---|---|
| Admin | `admin@fortune.test` | `admin12345` | 10,000 |
| Test user | `test@fortune.test` | `test12345` | 1,000 |

(Change the admin login with `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` in `.env` **before** seeding.)

## 3. Test payments (no real money)

**Fake mode (current setting, `PAYMENTS_MODE="fake"`):** no Stripe needed. Clicking **Buy** on the Pricing page adds the credits instantly. Plans work like real ones: credits reset every 30 days, you can switch plans, and "Cancel plan" goes back to Free. In Admin these purchases are marked **fake** and are not counted as revenue.

**Stripe mode** (`PAYMENTS_MODE="stripe"` + Stripe keys):

1. Open **Pricing** and click a plan or a top-up pack.
2. On the Stripe page use card **`4242 4242 4242 4242`**, any future date (e.g. `12/34`), any CVC (e.g. `123`) and any ZIP code.
3. You come back to the dashboard. The credits appear a few seconds later, once the webhook arrives (step 4).

## 4. Stripe webhook (tells the app "payment received")

**On your computer:** install the Stripe CLI (https://docs.stripe.com/stripe-cli), then run:
```bash
stripe login
stripe listen --forward-to localhost:3000/api/stripe/webhook
```
The command prints `whsec_…`. Put it in `.env` as `STRIPE_WEBHOOK_SECRET` and restart `npm run dev`. Keep this window open while you test.

**On Vercel:** Stripe dashboard → **Developers → Webhooks → Add endpoint**
- URL: `https://YOUR-APP.vercel.app/api/stripe/webhook`
- Events: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `invoice.paid`, `customer.subscription.updated`, `customer.subscription.deleted`
- Copy the **Signing secret** (`whsec_…`) into Vercel as `STRIPE_WEBHOOK_SECRET`.

## 5. Deploy to Vercel

1. Push this folder to a GitHub repository.
2. Go to https://vercel.com/new and import the repository.
3. Under **Environment Variables**, add every variable from `.env`, with `APP_URL` set to your Vercel URL, e.g. `https://fortune-publishers.vercel.app`.
4. **File storage (required on Vercel):** in your Vercel project go to **Storage → Create → Blob**. This adds `BLOB_READ_WRITE_TOKEN` automatically. Covers, PDFs, EPUBs and MP3s are saved there, because Vercel's own disk is temporary.
5. Click **Deploy**.
6. Create the Stripe webhook for the live URL (step 4, "On Vercel").
7. The tables already exist if you ran `npm run db:push` locally with the same `DATABASE_URL`. Otherwise run it once from your computer.

## 6. From written book to published book

Every book page shows a **Book journey** with these steps:

| Step | Page | What happens | Cost |
|---|---|---|---|
| Outline + chapters | book page | AI plans and writes chapters | 10 + 20/chapter |
| Edit & polish | Editing | proofread / line edit / feedback | 5 per 1,000 words |
| Manuscript & format | `/books/:id/manuscript` | author name, dedication, about the author, paperback size, font | free |
| Cover | `/books/:id/cover` | AI artwork **or** upload your own picture, then add the title and author in the editor → 1600×2560 JPG | AI art 25, editor free |
| Publishing files | `/books/:id/publish` | EPUB (ebook) + print-ready interior PDF + full-wrap cover PDF (spine sized by page count) + copy-paste Amazon details + KDP step-by-step guide | 10 |
| Marketing kit | `/books/:id/marketing` | blurb, description, keywords, 3 categories, posts, ads, emails | 15 |
| Audiobook | `/books/:id/audiobook` | AI narrator, one MP3 per chapter, ZIP of all | 40/chapter |

Amazon KDP has no upload API, so the author uploads the files themselves. The Publish page walks them through it.

**Image & voice providers:**
- **Images:** `IMAGE_PROVIDERS="cloudflare,openai"`. Cloudflare model order: Lucid Origin (best lettering) → Phoenix → FLUX schnell. Free allowance = 10,000 neurons/day ≈ 12 cover images (≈ 6 cover requests, each makes 2 options); after that users see "try again tomorrow". "Complete cover" mode lets the AI write the title — right about 2 times out of 3, so users pick from 2 options; "Picture only" + the editor always spells correctly. OpenAI (`gpt-image-2`) is paid and needs credit on the OpenAI **API** account (a ChatGPT subscription does not count). Cloudflare Workers AI has a free daily allowance: add `CLOUDFLARE_ACCOUNT_ID` + `CLOUDFLARE_API_TOKEN`. If neither works, users can still upload their own picture.
- **Voice:** `SPEECH_PROVIDERS="gemini,openai"`. Gemini TTS works on the free Gemini key (limited per day); OpenAI TTS is the paid backup.
- Print PDFs use the free OFL fonts in `assets/fonts` (Crimson Text, Gentium Book Plus), embedded as KDP requires.

---

## How it works (short)

```
src/
  lib/config.ts        ← ALL prices, plans, top-ups, credit costs
  lib/credits.ts       ← the only code that changes credits (locked + ledger row every time)
  lib/jobs.ts          ← take credits → run AI → refund automatically if it fails
  lib/stripe.ts        ← checkout, customer portal, webhook handling (idempotent)
  lib/auth.ts          ← login sessions: cookie (website) or Bearer token (mobile app)
  lib/ai/              ← AI layer: text (Groq → Gemini), images (OpenAI / Cloudflare), speech (Gemini / OpenAI)
  lib/services/        ← ghostwriting, editing, marketing, cover, publishing, audiobook (+ prompts.ts)
  lib/publishing/      ← builds the EPUB, print interior PDF and print cover PDF
  lib/storage.ts       ← file storage: local ./storage folder or Vercel Blob
  app/                 ← pages + app/api/* routes
prisma/schema.prisma   ← database tables
prisma/seed.ts         ← admin + test user
```

**Credits rules**
- Every credit movement is a row in `CreditTransaction` (type, amount, balanceAfter, description, jobId, stripeRef). `User.credits` is the cached total.
- There are two balances. **Plan credits** are reset on every paid invoice. **Top-up credits** never expire. The signup bonus and admin additions also go to top-up.
- Spending uses plan credits first, then top-up credits. A refund puts credits back into the bucket they came from.
- Credits are taken **before** the AI runs, inside a database transaction with a row lock. If the AI fails, the refund is automatic. Jobs stuck for more than 15 minutes are refunded when the user opens the dashboard.
- Stripe can never credit the same payment twice. Each processed event id is stored, and `stripeRef` (Checkout Session id or invoice id) is **unique** in the ledger.

**AI providers:** `AI_TEXT_PROVIDERS="groq,gemini"` sets the order, so Groq is the main provider and Gemini is the backup. Each provider has a list of models (`GROQ_MODEL`, `GEMINI_MODEL`, comma separated), and every model has its **own** free limit. A request goes to the next model, then to the next provider, when a model is rate-limited (429), too busy, retired (404), or gives a bad answer. Free limits (Dec 2026): Groq allows 8,000 tokens/minute and 1,000 requests/day **per model**; Gemini allows about 20 requests/day for `gemini-3.5-flash`, with separate quotas for the lite models. Gemini must start answering within `AI_FIRST_TOKEN_TIMEOUT_MS` (30 s), otherwise the next option is used. Outline and marketing answers are forced into an exact JSON shape (schema).

**Adding a new service** (e.g. book illustrations — next on the list):
1. Its credit cost is already a placeholder in `CREDIT_COSTS` (`illustration.image`). Image generation is ready in `src/lib/ai/image.ts`.
2. Add `src/lib/services/<service>.ts` that calls `runJob(...)`.
3. Add an API route and a page.
4. Set `live: true` in `SERVICES`.

## API for the future mobile app

Log in with `POST /api/auth/login` `{email, password}` and get back a `token`. Send it on every request as `Authorization: Bearer <token>`.

| Method | Path | What |
|---|---|---|
| POST | `/api/auth/signup` · `/api/auth/login` · `/api/auth/logout` | account |
| GET | `/api/me` | current user + balances |
| GET | `/api/credits` | balances + credit history |
| GET | `/api/jobs` | recent AI jobs |
| GET/POST | `/api/books` | list / create books |
| GET/PATCH/DELETE | `/api/books/:id` | one book (with chapters + latest marketing kit) |
| POST | `/api/books/:id/outline` | `{chapterCount}` → AI outline |
| POST | `/api/chapters/:id/generate` | `{instructions?}` → **streams** chapter text |
| PATCH | `/api/chapters/:id` | save title/summary/content |
| POST | `/api/editing` | `{mode: proofread\|line\|developmental, text \| chapterId}` |
| POST | `/api/books/:id/marketing` | AI marketing kit |
| POST | `/api/books/:id/export` | `{format: docx\|md}` → file |
| PATCH | `/api/books/:id` | also `{subtitle, authorName, settings}` (manuscript, format, back cover, narrator) |
| POST | `/api/books/:id/cover/art` · `/cover/upload` · `/cover` | AI artwork `{style, extra}` · upload artwork (form `file`) · save final cover JPG (form `file`) |
| POST | `/api/books/:id/publish` | build EPUB + interior PDF + cover PDF |
| POST | `/api/chapters/:id/narrate` | `{voice?}` → chapter MP3 |
| POST | `/api/audiobook/preview` | `{voice}` → short MP3 sample |
| GET | `/api/books/:id/audiobook-zip` · `/api/files/:id` | all MP3s as zip · any book file (`?download=1`) |
| POST | `/api/billing/checkout` | `{kind: plan\|topup, productId}` → Stripe URL |
| POST | `/api/billing/portal` | manage subscription → Stripe URL |
| GET / POST | `/api/admin/users` · `/api/admin/users/:id/credits` | admin only |

## Useful commands

```bash
npm run dev        # start locally (dev mode, slower first page loads)
npm run build && npm start   # production mode locally (fast, like Vercel)
npm run build      # production build (what Vercel runs)
npm run typecheck  # check for code errors
npm run db:push    # update database tables after changing prisma/schema.prisma
npm run db:seed    # create admin + test users
npm run db:studio  # browse the database in your browser
```
