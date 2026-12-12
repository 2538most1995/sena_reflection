-- MySQL 8.0, manual alternative to the Laravel migration. Use only one method.
-- Check SHOW INDEX and omit a statement if an equivalent index already exists.
-- Back up first. LOCK=NONE fails rather than falling back to a blocking table copy.
ALTER TABLE record_attendance
    ADD INDEX idx_attendance_record_present_student (record_id, present, student_id),
    ALGORITHM=INPLACE, LOCK=NONE;
ALTER TABLE records
    ADD INDEX idx_records_recent_by_term (`year`, semester, `date`, created_at, tambon),
    ALGORITHM=INPLACE, LOCK=NONE;
