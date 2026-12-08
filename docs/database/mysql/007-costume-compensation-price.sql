-- Additive compensation_price (replacement/loss value) on costumes
ALTER TABLE `costumes`
  ADD COLUMN `compensation_price` DECIMAL(18,0) NULL AFTER `rental_security_deposit`,
  ADD CONSTRAINT `ck_costumes_7` CHECK (`compensation_price` >= 0);
