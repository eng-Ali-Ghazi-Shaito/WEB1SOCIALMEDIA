CREATE TABLE "login_rate_limits" (
    "ip_hash" CHAR(64) NOT NULL,
    "attempt_count" INTEGER NOT NULL DEFAULT 0,
    "window_started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "login_rate_limits_pkey" PRIMARY KEY ("ip_hash")
);

ALTER TABLE "login_rate_limits"
ADD CONSTRAINT "login_rate_limits_attempt_count_check" CHECK ("attempt_count" > 0);
