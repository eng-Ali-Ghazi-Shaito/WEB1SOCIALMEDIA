# Signup API workflow

This document describes the implemented signup and email verification flow.

## Signup: `POST /api/auth/signup`

- The client submits `email`, `username`, `fullName`, and `password` as JSON.
- The route applies the same-origin check and shared error handler.
- `AuthController.signup` parses the JSON and validates it with `signupSchema`.
- Validation trims and lowercases the email and username, checks the username format, and enforces password and name limits.
- `AuthenticationService.signup` checks whether the email or username is already in use.
- If either value is taken, the API returns `409 Conflict` with field errors.
- The service checks that `RESEND_API_KEY` and `RESEND_FROM_EMAIL` are configured before creating an account.
- The password is hashed with Argon2id.
- The service generates a six-digit code, sets its 10-minute expiry, and creates an HMAC-SHA256 hash of the code.
- `AuthenticationRepository` creates the unverified user and stores the code hash in one database transaction.
- The transaction also records when the code was issued; this timestamp is the persistent resend-rate-limit gate.
- The repository removes any older unused email-verification code for that user in the same transaction.
- After the transaction commits, `EmailService` sends the code using Resend's Node SDK.
- If Resend fails, the pending account and hashed code remain in the database. The user can request another code after the resend cooldown.
- Signup returns `202 Accepted` with a message to check the email.
- Signup does not return a JWT or set the login cookie.

### Signup implementation files

- `src/app/api/auth/signup/route.ts` — route wrapper and same-origin protection.
- `src/controllers/auth.controller.ts` — request parsing, validation, and HTTP response.
- `src/validations/auth.schema.ts` — signup and verification request schemas.
- `src/services/Authentication.service.ts` — password hashing, duplicate checks, code workflow, and token creation after verification.
- `src/repositories/authentication.repository.ts` — database reads and atomic writes.
- `src/services/email.service.ts` — Resend client and verification email content.
- `prisma/schema.prisma` and `prisma/migrations/20261129153000_verification_resend_cooldown/migration.sql` — persistent resend timestamp.

## Verify email: `POST /api/auth/verify-email`

- The client submits the account email and six-digit code as JSON.
- The route applies the same-origin check and shared error handler.
- `AuthController.verifyEmail` validates the body with `verifyEmailSchema`.
- `AuthenticationService.verifyEmail` loads the latest code for that email.
- The service rejects missing, used, expired, or exhausted codes with the same invalid/expired response.
- The service hashes the submitted code with HMAC-SHA256 and compares hashes with `timingSafeEqual`.
- A wrong code increments the attempt count with an atomic database update, up to five attempts.
- On a correct code, `AuthenticationRepository` atomically marks the code used and the user's email verified.
- The service creates a JWT only after verification succeeds.
- The controller returns the public user fields and `expiresIn`, and sets the HttpOnly `access_token` cookie.
- The client can then navigate to the homepage. Login rejects users whose email is not verified.
- The endpoint route is `src/app/api/auth/verify-email/route.ts`; its controller and service methods are in the files listed above.

## Resend code: `POST /api/auth/resend-code`

- The client submits the account email as JSON.
- The route applies the same-origin check and shared error handler; the controller validates the email.
- The service creates a fresh six-digit code, HMAC hash, and expiry.
- The repository starts a transaction and conditionally updates `verification_code_sent_at` only when the account is unverified and the cooldown has elapsed.
- The conditional database update admits only one concurrent resend request for the account.
- If admitted, the transaction deletes the old unused verification code and stores the new hash and expiry.
- Resend sends the email only after the transaction commits. If delivery fails, the new pending code remains and another resend is allowed after the cooldown.
- The endpoint returns the same `202 Accepted` message for missing, already verified, and cooldown-limited accounts, avoiding account enumeration.
- The cooldown is 60 seconds and is enforced in the database, so it applies across server instances.
- This explicitly requested endpoint adds one route beyond the original 18-endpoint project list.

## Resend setup

- Add the following server-side settings to local `.env` and the deployment environment:

  ```dotenv
  RESEND_API_KEY="re_your_api_key"
  RESEND_FROM_EMAIL="Macgram <no-reply@your-verified-domain.com>"
  ```

- Configure a sender address or domain accepted by your Resend account.
- Keep the API key server-side. Do not use a `NEXT_PUBLIC_` name or commit the real key.
- If either setting is missing, signup fails before creating an account.
- Resend's Node SDK reference: [resend.com/nodejs](https://resend.com/nodejs).

## Limits and current scope

- The verification code expires after 10 minutes and allows five attempts.
- The resend endpoint allows one code issuance per account per 60 seconds.
- The code itself is never stored; only its HMAC hash is stored.
- Email verification is implemented through signup and `POST /api/auth/verify-email`.
- Email and username uniqueness is enforced by `@unique` in the Prisma schema and unique database indexes; repository conflict checks provide a helpful response, while the database handles concurrent signup races.
- The resend-cooldown migration is included but has not been applied to the configured Railway database. Apply it only to a confirmed development database with `npx prisma migrate dev`; production must use `prisma migrate deploy`.
- Forgot-password email delivery is **not** implemented in this change.
- A resend replaces the prior unused code; previously sent codes become invalid.
- The signup screen remains demo UI; the backend endpoints need to be called by a client integration for a real signup.

## Signup request example

```json
{
  "email": "person@example.com",
  "username": "person.name",
  "fullName": "Person Name",
  "password": "a-long-password"
}
```

## Verification request example

```json
{
  "email": "person@example.com",
  "code": "042817"
}
```

## Resend request example

```json
{
  "email": "person@example.com"
}
```
