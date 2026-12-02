-- A name and phone for a flat nobody has registered on yet. Idempotent and additive.
CREATE TABLE IF NOT EXISTS "flat_contacts" (
    "id" TEXT NOT NULL,
    "societyId" TEXT NOT NULL,
    "flatId" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL DEFAULT '',
    "phone" TEXT NOT NULL,
    "residencyType" "ResidencyType" NOT NULL DEFAULT 'OWNER',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "flat_contacts_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "flat_contacts_flatId_key" ON "flat_contacts"("flatId");
CREATE INDEX IF NOT EXISTS "flat_contacts_societyId_idx" ON "flat_contacts"("societyId");
DO $$ BEGIN
  ALTER TABLE "flat_contacts" ADD CONSTRAINT "flat_contacts_flatId_fkey" FOREIGN KEY ("flatId") REFERENCES "flats"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
