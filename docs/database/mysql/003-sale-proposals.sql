-- Additive upgrade after 002. Keep the original migration checksums unchanged.
ALTER TABLE roles DROP CHECK ck_roles_1, ADD CONSTRAINT ck_roles_1 CHECK (id IN (0,1,3,6,7));
INSERT INTO roles (id,name) VALUES (7,'Sale') ON DUPLICATE KEY UPDATE name=VALUES(name);
CREATE TABLE IF NOT EXISTS sales_order_proposals (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  client_id BIGINT UNSIGNED NOT NULL,
  service_type ENUM('yearbook','concept','rental') NOT NULL,
  version INT NOT NULL DEFAULT 0,
  status ENUM('draft','sent','declined','confirmed','withdrawn') NOT NULL DEFAULT 'draft',
  payload JSON NOT NULL,
  editor_state JSON NULL,
  created_by BIGINT UNSIGNED NOT NULL,
  updated_by BIGINT UNSIGNED NOT NULL,
  created_at DATETIME(3) NOT NULL,
  updated_at DATETIME(3) NOT NULL,
  FOREIGN KEY (client_id) REFERENCES users(id),
  FOREIGN KEY (created_by) REFERENCES users(id),
  FOREIGN KEY (updated_by) REFERENCES users(id),
  KEY (client_id,status,updated_at),
  KEY (status,updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
CREATE TABLE IF NOT EXISTS sales_proposal_revisions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  proposal_id BIGINT UNSIGNED NOT NULL,
  version INT NOT NULL,
  payload JSON NOT NULL,
  summary JSON NOT NULL,
  sent_by BIGINT UNSIGNED NOT NULL,
  sent_at DATETIME(3) NOT NULL,
  responded_at DATETIME(3) NULL,
  order_id BIGINT UNSIGNED NULL,
  response_note VARCHAR(1000) NULL,
  FOREIGN KEY (proposal_id) REFERENCES sales_order_proposals(id),
  FOREIGN KEY (sent_by) REFERENCES users(id),
  FOREIGN KEY (order_id) REFERENCES orders(id),
  UNIQUE KEY (proposal_id,version),
  UNIQUE KEY (order_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
