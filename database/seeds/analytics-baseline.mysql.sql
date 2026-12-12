-- Run after this version of Strapi has initialized its database schema.
-- This is a starting balance, not 1,000 fabricated event/user records.
-- A full DB export must include analytics_baselines AND analytics_events.
-- Safe to run again: never resets existing totals or adds launch-v1 twice.
INSERT INTO analytics_baselines
  (document_id, seed_key, visitors, sessions, pageviews, created_at, updated_at)
VALUES
  ('a1b2c3d4e5f6g7h8i9j0k1l2', 'launch-v1', 1000, 1000, 1000, CURRENT_TIMESTAMP(6), CURRENT_TIMESTAMP(6))
ON DUPLICATE KEY UPDATE seed_key = seed_key;
