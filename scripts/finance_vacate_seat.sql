-- BREAK-GLASS: empty a Finance seat from the server (owner only).
--
-- Use this ONLY when the holder cannot hand over the seat and no other holder can remove them (the holder is gone
-- or lost everything, and nobody else can act). It does NOT touch any money record. It:
--   1. writes a "break_glass" line in the private Finance trail (the next background round tells the holders and
--      emails FINANCE_ALERT_EMAIL),
--   2. ends any waiting proposals about that person,
--   3. clears that person's seat code and registered Finance phone,
--   4. takes the Finance role away from that person.
-- Afterwards the Admin may disable or delete the person's account as usual, and a new holder is seated by the normal
-- rules (the very first holder directly, the next ones by the holders' approval).
--
-- HOW TO RUN (in the AWS terminal, from the project folder; see FINANCE_SEAT_PROTECTION.md):
--   1. Find the person's user id:   SELECT id, firstname, lastname, user_name FROM users WHERE user_name = 'their.name';
--   2. Open mysql, then:
--        SET @vacate_user_id = 12;
--        SET @vacate_reason = 'Alice lost her phone and her seat code; the other holder is not reachable';
--        SOURCE scripts/finance_vacate_seat.sql;
--   3. The last line it prints shows who still holds the seat.
-- It does nothing if that person does not hold the seat.

START TRANSACTION;

INSERT INTO fin_audit (created_at, user_id, user_name, action, details)
SELECT CURRENT_TIMESTAMP, ur.user_id, 'Owner (server)', 'break_glass', @vacate_reason
FROM user_roles ur
JOIN roles r ON r.id = ur.role_id
WHERE ur.user_id = @vacate_user_id AND r.name = 'finance'
LIMIT 1;

UPDATE fin_seat_proposals
SET status = 'void', decided_at = CURRENT_TIMESTAMP, note = 'The owner vacated the seat.'
WHERE target_id = @vacate_user_id AND status = 'pending';

DELETE FROM fin_seat_codes WHERE user_id = @vacate_user_id;

DELETE FROM fin_devices WHERE user_id = @vacate_user_id;

DELETE FROM user_roles
WHERE user_id = @vacate_user_id
  AND role_id IN (SELECT id FROM (SELECT id FROM roles WHERE name = 'finance') AS fr);

COMMIT;

SELECT u.id, u.firstname, u.lastname, u.user_name
FROM users u
JOIN user_roles ur ON ur.user_id = u.id
JOIN roles r ON r.id = ur.role_id
WHERE r.name = 'finance' AND u.deleted_at IS NULL;
