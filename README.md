![Bechedaw.com server](./docs/banner.svg)

<div align="center">

![Express](https://img.shields.io/badge/Express-111827?style=for-the-badge) ![MongoDB](https://img.shields.io/badge/MongoDB-047857?style=for-the-badge) ![Better Auth](https://img.shields.io/badge/Better_Auth-2563eb?style=for-the-badge) ![Stripe](https://img.shields.io/badge/Stripe-635bff?style=for-the-badge) ![Gemini](https://img.shields.io/badge/Gemini-b45309?style=for-the-badge)

**[Live marketplace](https://bechedaw-kamrullab.vercel.app)** · [Browse products](https://bechedaw-kamrullab.vercel.app/browse) · [Inventory API](https://bechedaw-api-kamrullab.vercel.app/api/listings) · [Client repository](https://github.com/kamrullab/bechedaw-client)

</div>

# Bechedaw.com API

This Express API powers a community marketplace for pre-owned goods in Bangladesh. MongoDB stores listings and orders, Better Auth manages sessions and jose verifies signed tokens against the current account.

## 🔎 Explore public data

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

Run `npm test` with a disposable replica set to check permissions, payment signatures, duplicate events, receipts and refunds. Stripe calls are simulated in the test suite.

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

## 🧪 Evaluation accounts

| Role | Email |
| --- | --- |
| 🟢 Buyer | `user@bechedaw.example` |
| 🔵 Seller | `seller@bechedaw.example` |
| 🟣 Admin | `admin@bechedaw.example` |

[Sign in](https://bechedaw-kamrullab.vercel.app/login) with the password provided privately. The server generates credentials in `.env.local-accounts` for local development and `.env.accounts` for Atlas.

> [!IMPORTANT]
> Checkout runs in Stripe’s sandbox. Use test cards and sample documents only.

