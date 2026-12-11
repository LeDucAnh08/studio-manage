-- Preserve runtime behavior discovered while replacing MongoDB aggregate I/O.
-- 001 is immutable. Apply this once after 001, before importing business data.
ALTER TABLE roles ADD COLUMN description VARCHAR(500) NULL,
  ADD COLUMN created_at DATETIME(3) NULL, ADD COLUMN updated_at DATETIME(3) NULL;

ALTER TABLE album_photos DROP CHECK ck_album_photos_1;
ALTER TABLE album_photos ADD CONSTRAINT ck_album_photos_1 CHECK (version >= -1);

ALTER TABLE finance_transactions DROP CHECK ck_finance_transactions_4;
ALTER TABLE finance_transactions ADD CONSTRAINT ck_finance_transactions_4 CHECK (amount >= 0);

ALTER TABLE payments DROP CHECK ck_payments_3;
ALTER TABLE payments ADD CONSTRAINT ck_payments_3
  CHECK (kind IN ('deposit','balance','refund','extra','revision','unallocated'));

ALTER TABLE revision_requests DROP CHECK ck_revision_requests_2;
ALTER TABLE revision_requests ADD CONSTRAINT ck_revision_requests_2
  CHECK (status IN ('requested','quoted','awaiting_payment','paid','processing','resolved','declined'));
ALTER TABLE revision_requests ADD COLUMN accepted_at DATETIME(3) NULL;

ALTER TABLE deliveries ADD COLUMN source VARCHAR(10) NULL,
  ADD CONSTRAINT ck_deliveries_source CHECK (source IN ('local','drive'));

ALTER TABLE revision_items MODIFY COLUMN album_photo_id BIGINT UNSIGNED NULL,
  ADD COLUMN uploaded_file_id BIGINT UNSIGNED NULL,
  ADD COLUMN is_general BOOLEAN NOT NULL DEFAULT FALSE,
  ADD UNIQUE KEY uq_revision_upload (revision_id,uploaded_file_id),
  ADD CONSTRAINT fk_revision_items_upload FOREIGN KEY (uploaded_file_id) REFERENCES uploaded_delivery_files(id),
  ADD CONSTRAINT ck_revision_items_general CHECK (is_general IN (0,1)),
  ADD CONSTRAINT ck_revision_items_source CHECK (
    (is_general=1 AND album_photo_id IS NULL AND uploaded_file_id IS NULL)
    OR (is_general=0 AND album_photo_id IS NOT NULL AND uploaded_file_id IS NULL)
    OR (is_general=0 AND album_photo_id IS NULL AND uploaded_file_id IS NOT NULL)
  );

ALTER TABLE job_runtime ADD COLUMN worker_pid INT UNSIGNED NULL,
  ADD COLUMN stop_worker_id VARCHAR(255) COLLATE utf8mb4_0900_bin NULL,
  ADD COLUMN worker_stopped_at DATETIME(3) NULL;
