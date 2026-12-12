<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private const INDEXES = [
        'record_attendance' => ['idx_attendance_record_present_student', ['record_id', 'present', 'student_id']],
        'records' => ['idx_records_recent_by_term', ['year', 'semester', 'date', 'created_at', 'tambon']],
    ];

    public function up(): void
    {
        foreach (self::INDEXES as $table => [$name, $columns]) {
            if (! Schema::hasIndex($table, $columns) && ! Schema::hasIndex($table, $name)) {
                Schema::table($table, fn (Blueprint $blueprint) => $blueprint->index($columns, $name));
            }
        }
    }

    public function down(): void
    {
        foreach (array_reverse(self::INDEXES) as $table => [$name, $columns]) {
            $index = collect(Schema::getIndexes($table))->firstWhere('name', $name);
            if (($index['columns'] ?? null) === $columns) {
                Schema::table($table, fn (Blueprint $blueprint) => $blueprint->dropIndex($name));
            }
        }
    }
};
