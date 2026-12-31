-- ============================================================================
-- Club T3 GYM - D-045 hardening: webhook idempotency ledger is claimed (processed_at null)
-- before handling and marked processed only after fulfillment + audit succeed.
-- A claimed-but-unprocessed row can therefore be re-processed by Razorpay's retry.
-- Idempotent. Run with: npm run db:migrate
-- ============================================================================

alter table public.webhook_events alter column processed_at drop not null;
alter table public.webhook_events alter column processed_at drop default;
