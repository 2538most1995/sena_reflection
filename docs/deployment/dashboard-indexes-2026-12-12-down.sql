-- MySQL 8.0. Run only for indexes created by the corresponding manual up script.
ALTER TABLE records
    DROP INDEX idx_records_recent_by_term,
    ALGORITHM=INPLACE, LOCK=NONE;
ALTER TABLE record_attendance
    DROP INDEX idx_attendance_record_present_student,
    ALGORITHM=INPLACE, LOCK=NONE;
