-- Add event types without rewriting historical messages or the imported baseline.
ALTER TABLE email_outbox
  DROP CHECK ck_email_outbox_1,
  ADD CONSTRAINT ck_email_outbox_1 CHECK (kind IN
    ('verify_email', 'deposit_approved', 'concept_update', 'service_approved', 'photos_delivered'));
