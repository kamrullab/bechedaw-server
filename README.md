# Bechedaw.com API

[Marketplace](https://bechedaw-kamrullab.vercel.app) · [Inventory API](https://bechedaw-api-kamrullab.vercel.app/api/listings) · [Client](https://github.com/kamrullab/bechedaw-client)

Community resale marketplace for Bangladesh. Express, MongoDB, Better Auth, jose, Zod and Stripe power the API. Gemini selects listing IDs from public product data and the API renders matching products. Without a key, a keyword search and FAQ remain available.

## Local development

Use Node 22 and npm ci. Create .env with a random BETTER_AUTH_SECRET of at least 32 bytes. Run npm run local to start a loopback MongoDB replica set with persistent .local-db storage and the API at port 4000. The first run downloads a MongoDB binary via mongodb-memory-server-core. Use localhost:3000 for the client. Use only synthetic data and sample documents for local evaluation.

Run npm test for a disposable database test. The test uses actual Better Auth sessions and signed JWTs, checks buyer, seller and administrator authorization, verifies Stripe signatures with simulated provider calls, and tests order transitions, duplicate reviews and refunds.

## Evaluation accounts

The setup script generates separate passwords for admin@bechedaw.example, seller@bechedaw.example and user@bechedaw.example. Look in .env.local-accounts for local testing or .env.accounts after Atlas initialization. Send evaluator credentials privately. The public preview login is separate and read-only. It cannot access MongoDB.

## Vercel and Atlas

Use an isolated MongoDB Atlas database user with read/write access to bechedaw and allow database access from the setup host and deployment network. Use a replica set for transactions. Set these API project variables privately.

- MONGODB_URI containing the Atlas driver connection string
- BETTER_AUTH_URL=https://bechedaw-kamrullab.vercel.app
- BETTER_AUTH_SECRET generated locally
- STRIPE_SECRET_KEY in test mode and STRIPE_WEBHOOK_SECRET
- GEMINI_API_KEY and optionally GEMINI_MODEL

Run npm run setup with the database and auth values in .env before deployment. This creates indexes, accounts, categories and test inventory. Back up the private credentials. Use vercel --prod to deploy. Register checkout.session.completed and checkout.session.expired on https://bechedaw-api-kamrullab.vercel.app/api/webhook in Stripe test mode.

Without MONGODB_URI the service uses read-only sample data. The optional PREVIEW_ADMIN secret enables the independent evaluator preview. Verify real provider callbacks, Atlas connectivity and Gemini before submission. Use test payments only. A network interruption during checkout creation may require reconciliation with Stripe before clearing a reservation. Pending provider refunds require a status recheck.

PDFKit generates downloadable sandbox receipts for authorized order participants. Category renames update attached listings in a MongoDB transaction.
