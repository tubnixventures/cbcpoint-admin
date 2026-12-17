# CBCPoint Admin (platform console)

Vue 3 + Vite + Pinia + Tailwind CSS 4 + Zod console for the platform owner:
email pricing table and per-school email billing. The UI is served by a
Cloudflare Worker (`server/`) whose API talks to the **shared Firestore
database** over REST — the same `pricingCatalog`, `pricingHistory`, and
`usageMonthly` collections the infrastructure backend writes.

## Run

```sh
npm install
cp .env.example .env             # core backend + admin worker URLs
cp .dev.vars.example .dev.vars   # worker secrets (same Firestore project!)
npx wrangler dev --port 8788     # terminal 1: admin worker API (/api/*)
npm run dev                      # terminal 2: console UI (proxies /api + /v1)
npm run type-check
npm run build && npx wrangler deploy
```

Set the same `FIRESTORE_PROJECT_ID`, `FIRESTORE_DATABASE_ID=cbcpoint`,
`GOOGLE_SERVICE_ACCOUNT_EMAIL`, and `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` as the
other CBCPoint backends. The private key is the only Firestore credential secret.
`JWT_SECRET` must equal the core backend's `JWT_SECRET` so the admin Worker can
verify platform-owner logins. After checking the user is a platform admin, the
Worker exchanges that login for a short-lived admin session signed with its own
`ADMIN_JWT_SECRET`.

## API (`server/`, zero dependencies)

| Method & Path | Purpose |
| --- | --- |
| `GET /api/me` | Verify platform-admin access |
| `GET /api/pricing?category=` | Pricing catalog (set email rates here) |
| `PATCH /api/pricing/:id` | Update price (bumps version, writes history — same semantics as the infra API) |
| `GET /api/pricing/history?serviceCode=` | Price change history |
| `GET /api/email-usage?period=YYYY-MM&institutionId=` | Custom-domain sent/received usage × current prices |
| `GET /api/institutions` | Schools with billing level + verification status |
| `PATCH /api/institutions/:id` | Set a school's billing level (drives all tiered prices) |
| `GET /api/billing-preview?institutionId=&period=` | Monthly bill via core (base + seats + email) |
| `POST /api/email/trash-sweep?olderThanDays=` | Forward the 30-day trash retention sweep to the infra API |

Tiered pricing: `GET /api/pricing?category=subscription|email&level=` lists the
per-level price matrix (institution base, teacher seat, learner subscription,
email send/receive). Bill formula: base(level) + teachers × seat(level) +
email usage. Parents are never billed; learners cannot log in until the
current month is renewed and arrears are cleared.

Auth: the shared CBCPoint login token plus `isPlatformAdmin` on the user
record, or the break-glass `PLATFORM_ADMIN_TOKEN`.
