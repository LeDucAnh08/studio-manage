-- Preserve all existing outbox rows and the checksummed migrations 001..004.
ALTER TABLE email_outbox
  DROP CHECK ck_email_outbox_1,
  ADD CONSTRAINT ck_email_outbox_1 CHECK (kind IN
    ('verify_email', 'deposit_approved', 'concept_update', 'service_approved', 'photos_delivered',
     'schedule_confirmed', 'order_changed', 'order_cancelled'));
