# Bechedaw.com API

[Storefront](https://bechedaw-kamrullab.vercel.app) · [Catalog](https://bechedaw-api-kamrullab.vercel.app/api/listings)

Express and MongoDB resale marketplace API with Better Auth, jose, Stripe, Zod and optional Gemini REST requests. Install with npm ci and run npm start on port 4000. Use node --env-file=.env index.js for local environment files.

## Deployment

Set these variables on the API Vercel project, then redeploy with vercel --prod.

- MONGODB_URI for a MongoDB replica set. Database name bechedaw. Without this, public browsing uses 12 samples and private operations are disabled.
- BETTER_AUTH_URL=https://bechedaw-kamrullab.vercel.app and BETTER_AUTH_SECRET (random 32+ bytes). Use localhost port 3000 locally.
- STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET in test mode. Register https://bechedaw-api-kamrullab.vercel.app/api/webhook for checkout.session.completed and checkout.session.expired.
- GEMINI_API_KEY and optional GEMINI_MODEL. Missing key enables keyword matching only.

After connecting MongoDB, register a dedicated administrator on the site and verify the account owner independently. Set role to admin for its exact _id in users using Atlas. Create categories from dashboard, register separate seller and buyer accounts, approve seller and inventory. No default credentials. Share evaluation accounts privately.

Before accepting payments, test all three roles, webhook delivery and expiration, add reservation recovery for network failures and implement refunds. Production uploads, notification delivery, comprehensive analytics and end-to-end validation remain outstanding.
The optional PREVIEW_ADMIN sensitive variable enables read-only evaluation access to sample data only when MONGODB_URI is absent. Credentials are provided privately.
