-- Additive plaintext feedback_token on classYearbook so Feedback link remains stable across reloads
ALTER TABLE `classYearbook`
  ADD COLUMN `feedback_token` VARCHAR(128) NULL AFTER `access_token_hash`;
