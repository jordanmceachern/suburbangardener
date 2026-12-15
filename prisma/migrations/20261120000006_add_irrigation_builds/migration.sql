CREATE TABLE IF NOT EXISTS "irrigation_builds" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "width_feet" DOUBLE PRECISION NOT NULL,
  "length_feet" DOUBLE PRECISION NOT NULL,
  "plan" JSONB NOT NULL,
  "image_url" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "irrigation_builds_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "irrigation_builds_user_id_idx" ON "irrigation_builds"("user_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'irrigation_builds_user_id_fkey') THEN
    ALTER TABLE "irrigation_builds" ADD CONSTRAINT "irrigation_builds_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
