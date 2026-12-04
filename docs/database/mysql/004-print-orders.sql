-- Additive upgrade after 003. Keep 001/002/003 migration checksums unchanged.
ALTER TABLE yearbook_packages ADD COLUMN print_gift JSON NULL;
ALTER TABLE sepay_receipts ADD COLUMN print_order_id BIGINT UNSIGNED NULL, ADD COLUMN print_payment_id BIGINT UNSIGNED NULL;
ALTER TABLE finance_transactions ADD COLUMN print_order_id BIGINT UNSIGNED NULL, ADD COLUMN print_payment_id BIGINT UNSIGNED NULL;

CREATE TABLE IF NOT EXISTS print_materials (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  image_url VARCHAR(500) NOT NULL DEFAULT '',
  extra_price DECIMAL(18,0) NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  display_order INT NOT NULL DEFAULT 0,
  deleted_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  KEY ix_print_materials_list (deleted_at, active, display_order, name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS print_sizes (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  image_url VARCHAR(500) NOT NULL DEFAULT '',
  extra_price DECIMAL(18,0) NOT NULL DEFAULT 0,
  width_cm DECIMAL(8,2) NULL,
  height_cm DECIMAL(8,2) NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  display_order INT NOT NULL DEFAULT 0,
  deleted_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  KEY ix_print_sizes_list (deleted_at, active, display_order, name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS print_frames (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  image_url VARCHAR(500) NOT NULL DEFAULT '',
  extra_price DECIMAL(18,0) NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  display_order INT NOT NULL DEFAULT 0,
  deleted_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  KEY ix_print_frames_list (deleted_at, active, display_order, name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS print_glasses (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  image_url VARCHAR(500) NOT NULL DEFAULT '',
  extra_price DECIMAL(18,0) NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  display_order INT NOT NULL DEFAULT 0,
  deleted_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  KEY ix_print_glasses_list (deleted_at, active, display_order, name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS print_products (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  description VARCHAR(1000) NOT NULL DEFAULT '',
  image_url VARCHAR(500) NOT NULL DEFAULT '',
  base_price DECIMAL(18,0) NOT NULL DEFAULT 0,
  default_material_id BIGINT UNSIGNED NULL,
  default_size_id BIGINT UNSIGNED NULL,
  default_frame_id BIGINT UNSIGNED NULL,
  default_glass_id BIGINT UNSIGNED NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  display_order INT NOT NULL DEFAULT 0,
  deleted_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  KEY ix_print_products_list (deleted_at, active, display_order, name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS print_uploaded_files (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  owner_id BIGINT UNSIGNED NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(80) NOT NULL,
  width INT NOT NULL,
  height INT NOT NULL,
  size_bytes INT NOT NULL,
  storage_id VARCHAR(120) NOT NULL,
  thumb_storage_id VARCHAR(120) NOT NULL,
  deleted_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_print_storage_id (storage_id),
  FOREIGN KEY (owner_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS print_gift_entitlements (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  client_id BIGINT UNSIGNED NOT NULL,
  source_type ENUM('yearbook','concept') NOT NULL,
  source_order_id BIGINT UNSIGNED NOT NULL,
  album_id BIGINT UNSIGNED NULL,
  package_id BIGINT UNSIGNED NOT NULL,
  package_name VARCHAR(255) NOT NULL,
  total_quantity INT NOT NULL DEFAULT 0,
  used_quantity INT NOT NULL DEFAULT 0,
  size_id VARCHAR(80) NULL,
  size_name VARCHAR(120) NULL,
  material_id VARCHAR(80) NULL,
  material_name VARCHAR(120) NULL,
  include_frame BOOLEAN NOT NULL DEFAULT FALSE,
  include_glass BOOLEAN NOT NULL DEFAULT FALSE,
  allow_custom_config BOOLEAN NOT NULL DEFAULT FALSE,
  extra_print_price DECIMAL(18,0) NOT NULL DEFAULT 0,
  expires_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_print_entitlement_source (source_type, source_order_id),
  FOREIGN KEY (client_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS print_orders (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  order_code VARCHAR(40) NOT NULL,
  client_id BIGINT UNSIGNED NOT NULL,
  created_by BIGINT UNSIGNED NOT NULL,
  assigned_to BIGINT UNSIGNED NULL,
  source ENUM('standalone','album') NOT NULL,
  album_service_type ENUM('yearbook','concept') NULL,
  source_order_id BIGINT UNSIGNED NULL,
  album_id BIGINT UNSIGNED NULL,
  package_id BIGINT UNSIGNED NULL,
  package_name VARCHAR(255) NOT NULL DEFAULT '',
  entitlement_id BIGINT UNSIGNED NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'awaiting_payment',
  payment_status VARCHAR(32) NOT NULL DEFAULT 'pending',
  pricing JSON NOT NULL,
  payment_reference VARCHAR(191) NULL,
  studio_note TEXT NULL,
  customer_note TEXT NULL,
  locked_at DATETIME(3) NULL,
  confirmed_at DATETIME(3) NULL,
  expires_at DATETIME(3) NULL,
  version INT NOT NULL DEFAULT 0,
  checkout_key VARCHAR(191) COLLATE utf8mb4_0900_bin NOT NULL,
  fingerprint VARCHAR(255) COLLATE utf8mb4_0900_bin NOT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_print_order_code (order_code),
  UNIQUE KEY uq_print_checkout (client_id, checkout_key),
  KEY ix_print_orders_status (status, created_at),
  KEY ix_print_orders_source (source, source_order_id),
  KEY ix_print_orders_ref (payment_reference),
  FOREIGN KEY (client_id) REFERENCES users(id),
  FOREIGN KEY (created_by) REFERENCES users(id),
  FOREIGN KEY (assigned_to) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS print_order_items (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  print_order_id BIGINT UNSIGNED NOT NULL,
  source_kind ENUM('upload','album_drive','album_local') NOT NULL,
  upload_file_id BIGINT UNSIGNED NULL,
  source_photo_id VARCHAR(120) NULL,
  file_name VARCHAR(255) NOT NULL,
  material_id BIGINT UNSIGNED NOT NULL,
  material_name VARCHAR(120) NOT NULL,
  size_id BIGINT UNSIGNED NOT NULL,
  size_name VARCHAR(120) NOT NULL,
  frame_id BIGINT UNSIGNED NOT NULL,
  frame_name VARCHAR(120) NOT NULL,
  glass_id BIGINT UNSIGNED NOT NULL,
  glass_name VARCHAR(120) NOT NULL,
  quantity INT NOT NULL,
  free_units INT NOT NULL DEFAULT 0,
  paid_units INT NOT NULL DEFAULT 0,
  unit_print_price DECIMAL(18,0) NOT NULL DEFAULT 0,
  unit_frame_price DECIMAL(18,0) NOT NULL DEFAULT 0,
  unit_glass_price DECIMAL(18,0) NOT NULL DEFAULT 0,
  print_subtotal DECIMAL(18,0) NOT NULL DEFAULT 0,
  frame_subtotal DECIMAL(18,0) NOT NULL DEFAULT 0,
  glass_subtotal DECIMAL(18,0) NOT NULL DEFAULT 0,
  gift_discount DECIMAL(18,0) NOT NULL DEFAULT 0,
  line_total DECIMAL(18,0) NOT NULL DEFAULT 0,
  note VARCHAR(500) NOT NULL DEFAULT '',
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  FOREIGN KEY (print_order_id) REFERENCES print_orders(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS print_shipping_information (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  print_order_id BIGINT UNSIGNED NOT NULL,
  client_id BIGINT UNSIGNED NOT NULL,
  delivery_method ENUM('delivery','pickup') NOT NULL DEFAULT 'delivery',
  recipient_name VARCHAR(120) NOT NULL,
  phone VARCHAR(30) NOT NULL,
  address VARCHAR(500) NOT NULL,
  note VARCHAR(1000) NOT NULL DEFAULT '',
  carrier VARCHAR(120) NOT NULL DEFAULT '',
  tracking_code VARCHAR(120) NOT NULL DEFAULT '',
  estimated_delivery_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_print_shipping_order (print_order_id),
  FOREIGN KEY (print_order_id) REFERENCES print_orders(id),
  FOREIGN KEY (client_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS print_order_status_history (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  print_order_id BIGINT UNSIGNED NOT NULL,
  old_status VARCHAR(32) NOT NULL,
  new_status VARCHAR(32) NOT NULL,
  updated_by BIGINT UNSIGNED NOT NULL,
  updated_by_name VARCHAR(120) NOT NULL DEFAULT '',
  note VARCHAR(1000) NOT NULL DEFAULT '',
  tracking_code VARCHAR(120) NOT NULL DEFAULT '',
  at DATETIME(3) NOT NULL,
  KEY ix_print_history (print_order_id, at),
  FOREIGN KEY (print_order_id) REFERENCES print_orders(id),
  FOREIGN KEY (updated_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS print_payments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  print_order_id BIGINT UNSIGNED NOT NULL,
  client_id BIGINT UNSIGNED NOT NULL,
  kind ENUM('payment','refund') NOT NULL DEFAULT 'payment',
  amount DECIMAL(18,0) NOT NULL,
  received DECIMAL(18,0) NOT NULL DEFAULT 0,
  method VARCHAR(30) NOT NULL DEFAULT 'sepay',
  reference VARCHAR(191) COLLATE utf8mb4_0900_bin NOT NULL,
  provider VARCHAR(20) NULL,
  mode VARCHAR(20) NULL,
  bank_code VARCHAR(40) NULL,
  bank_gateway VARCHAR(100) NULL,
  bank_name VARCHAR(255) NULL,
  account_number VARCHAR(100) NULL,
  account_name VARCHAR(255) NULL,
  status ENUM('pending','paid','void','refunded') NOT NULL DEFAULT 'pending',
  provider_receipt_id BIGINT UNSIGNED NULL,
  transaction_id BIGINT UNSIGNED NULL,
  actor_id BIGINT UNSIGNED NULL,
  note VARCHAR(1000) NULL,
  expires_at DATETIME(3) NULL,
  paid_at DATETIME(3) NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  UNIQUE KEY uq_print_payment_ref (reference),
  KEY ix_print_payments_order (print_order_id, kind, status),
  FOREIGN KEY (print_order_id) REFERENCES print_orders(id),
  FOREIGN KEY (client_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
