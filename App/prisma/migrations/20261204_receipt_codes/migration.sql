-- A short code for a payment's receipt link. Idempotent and additive.
ALTER TABLE "payment_submissions" ADD COLUMN IF NOT EXISTS "receiptCode" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "payment_submissions_receiptCode_key" ON "payment_submissions"("receiptCode");
