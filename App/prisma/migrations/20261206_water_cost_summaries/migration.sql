-- What a period's water cost was made of (municipal, tanker, pump electricity), kept so it can be shown later.
-- Idempotent and additive. The period key has no ON DELETE clause, like monthly_statements: a period with
-- readings cannot be deleted anyway, and a society's purge removes this table first through its societyId.
CREATE TABLE IF NOT EXISTS "water_cost_summaries" (
  "id" TEXT NOT NULL,
  "societyId" TEXT NOT NULL,
  "billingPeriodId" TEXT NOT NULL,
  "municipalWaterBill" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "tankerCost" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "commonElectricityBill" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "electricityWaterPercent" DECIMAL(5,2) NOT NULL DEFAULT 0,
  "electricityWaterCost" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "totalWaterCost" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "totalUnits" DECIMAL(12,3) NOT NULL DEFAULT 0,
  "ratePerUnit" DECIMAL(10,4) NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "water_cost_summaries_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "water_cost_summaries_billingPeriodId_key" ON "water_cost_summaries"("billingPeriodId");
CREATE INDEX IF NOT EXISTS "water_cost_summaries_societyId_idx" ON "water_cost_summaries"("societyId");
DO $$ BEGIN
  ALTER TABLE "water_cost_summaries" ADD CONSTRAINT "water_cost_summaries_societyId_fkey"
    FOREIGN KEY ("societyId") REFERENCES "societies"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "water_cost_summaries" ADD CONSTRAINT "water_cost_summaries_billingPeriodId_fkey"
    FOREIGN KEY ("billingPeriodId") REFERENCES "billing_periods"("id") ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
