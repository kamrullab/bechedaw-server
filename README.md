![Bechedaw server](./docs/banner.svg)

<div align="center">

![Express](https://img.shields.io/badge/Express-111827?style=for-the-badge) ![MongoDB](https://img.shields.io/badge/MongoDB-047857?style=for-the-badge) ![Better Auth](https://img.shields.io/badge/Better_Auth-2563eb?style=for-the-badge) ![Stripe](https://img.shields.io/badge/Stripe-635bff?style=for-the-badge) ![Gemini](https://img.shields.io/badge/Gemini-b45309?style=for-the-badge)

**[Live marketplace](https://bechedaw-kamrullab.vercel.app)** · [Browse products](https://bechedaw-kamrullab.vercel.app/browse) · [Inventory API](https://bechedaw-api-kamrullab.vercel.app/api/listings) · [Client repository](https://github.com/kamrullab/bechedaw-client)

</div>

# Bechedaw API

This Express API powers a community marketplace for pre-owned goods in Bangladesh. MongoDB stores listings and orders, Better Auth manages sessions and jose verifies signed tokens against the current account.

> [!IMPORTANT]
> **This is a demo site.** The catalog starts with 32 sample products in six categories. Checkout uses Stripe test mode. No real payments or deliveries take place. Use fictional details and test cards only.

[Demo login](#-demo-login) · [Try the assistant](https://bechedaw-kamrullab.vercel.app/browse) · [Marketplace terms](https://bechedaw-kamrullab.vercel.app/terms)

## 📊 What the API powers

[![Admin dashboard showing orders, active listings, users and category totals](docs/admin.jpg)](https://bechedaw-kamrullab.vercel.app/dashboard/admin)

| Catalog queries | Shopping assistant |
| --- | --- |
| ![Search, sort and price filters on the live marketplace](docs/browse.jpg) | ![Bilingual chat returning matching products](docs/chat.jpg) |
| Approved inventory, eight results per page, location and condition filters, price limits and sorting. | English and Bangla queries, budget matching and links to approved listings. |

### Try the assistant endpoint

```sh
curl https://bechedaw-api-kamrullab.vercel.app/api/assistant \
  -H 'Content-Type: application/json' \
  -d '{"question":"Headphones under BDT 5000","history":[]}'
```

The response includes `answer`, up to five `matches` and a `mode` of `gemini` or `keyword`. The API accepts the last four history entries for follow-up questions.

### Role-based workflows

- **Buyers** save favorites, track purchases and access PDF receipts.
- **Sellers** manage inventory, shipping and sales reports.
- **Admins** review seller applications, moderate listings and reviews, manage categories and process refunds.
- **Notifications** retain the latest 25 updates per account.

## 🔑 Demo login

**[Sign in to the demo site](https://bechedaw-kamrullab.vercel.app/login)** with any of these public accounts.

| Role | Email | Password | Explore |
| --- | --- | --- | --- |
| Buyer | `demo-buyer@bechedaw.example` | `BechedawBuyer26` | Saved items, sample order and review |
| Seller | `demo-seller@bechedaw.example` | `BechedawSeller26` | Inventory, sales and feedback |
| Admin | `demo-admin@bechedaw.example` | `BechedawDemo26` | Users, categories and listings |

Each account opens its own read-only dashboard with sample records. Stay in the same tab and log out before switching roles. Changes and payments are disabled in this preview.

### Local accounts

[Sign in](https://bechedaw-kamrullab.vercel.app/login) · [Admin overview](https://bechedaw-kamrullab.vercel.app/dashboard/admin) · [Local sign-in](http://localhost:3000/login)

| Role | Demo email | What to try |
| --- | --- | --- |
| Admin | `admin@bechedaw.example` | Inspect inventory, seller applications, orders and transaction totals. |
| Seller | `seller@bechedaw.example` | Add a listing, track sales and update shipping. |
| Buyer | `user@bechedaw.example` | Save a listing, follow an order and review a delivered purchase. |

Local accounts are separate from the public demo. Public browsing and chat work without a login.

**Local admin password** is generated on first startup. Run `npm run local` in the server repository, then use this command in a second terminal in that same directory. Sign in on localhost with the admin email above and the printed password.

```sh
node -e "const accounts = JSON.parse(require('fs').readFileSync('.env.local-accounts','utf8')); console.log(accounts.find(a => a.role === 'admin').password)"
```

Keep the accounts file private. Local credentials belong to your local database.

## 🔎 Explore public data

[Explore the visual catalog](https://bechedaw-api-kamrullab.vercel.app/api/listings) or [open the JSON response](https://bechedaw-api-kamrullab.vercel.app/api/listings?format=json). Browser navigation shows cards, search and pagination. API clients can send `Accept: application/json` or use `format=json`.

| Request | Result |
| --- | --- |
| [GET /api/categories](https://bechedaw-api-kamrullab.vercel.app/api/categories) | Active categories |
| [GET /api/listings?q=headphones&max=4000](https://bechedaw-api-kamrullab.vercel.app/api/listings?q=headphones&max=4000) | Approved listings within a BDT budget |
| [GET /api/listings?page=2](https://bechedaw-api-kamrullab.vercel.app/api/listings?page=2) | Second page of the catalog |

## 🧩 How an order works

1. An administrator approves the seller and the listing.
2. The API reserves the item and reads its price from MongoDB.
3. Stripe Checkout handles the test payment. The server validates the signed event, session, currency and amount.
4. The seller ships the order. The buyer confirms delivery and can submit one review.

PDFKit generates receipts for authorized participants. Zod validates incoming data. Gemini selects product IDs from the public catalog, with keyword search available during outages.

## 🛠️ Local development

Use Node.js 22. Create a private `.env` with a random `BETTER_AUTH_SECRET` of at least 32 bytes.

```sh
npm ci
npm run local
```

The local API runs at port 4000. The first run downloads MongoDB through `mongodb-memory-server-core` and stores data in `.local-db`. Start the [client](https://github.com/kamrullab/bechedaw-client) at [localhost:3000](http://localhost:3000).

Run `npm test` to check permissions, payment signatures, duplicate events, receipts and refunds. Stripe calls are simulated in the test suite.

## 🔐 Deployment settings

| Server variable | Purpose |
| --- | --- |
| `MONGODB_URI` | Atlas replica set with read/write access to the bechedaw database |
| `BETTER_AUTH_URL` | https://bechedaw-kamrullab.vercel.app |
| `BETTER_AUTH_SECRET` | Private session secret |
| `STRIPE_SECRET_KEY` | Stripe sandbox secret key |
| `STRIPE_WEBHOOK_SECRET` | Signing secret for the same sandbox |
| `GEMINI_API_KEY` | Shopping assistant |
| `GEMINI_MODEL` | Optional model override |

Allow connections from the deployment and setup hosts. Run `npm run setup` to initialize indexes, categories, accounts and sample listings. Set the variables in Vercel and deploy with `vercel --prod`.

Register `checkout.session.completed` and `checkout.session.expired` at `https://bechedaw-api-kamrullab.vercel.app/api/webhook`. Reconcile interrupted checkout creation with Stripe before clearing reservations. Recheck pending refunds with the provider.

Without Atlas, the API serves sample data. The optional `PREVIEW_ADMIN` setting enables read-only evaluation in that mode.
