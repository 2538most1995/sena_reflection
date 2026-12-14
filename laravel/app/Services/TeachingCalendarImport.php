<?php

namespace App\Services;

use Illuminate\Http\UploadedFile;
use Illuminate\Validation\ValidationException;
use JsonException;

class TeachingCalendarImport
{
    public function __construct(private readonly TeachingCalendarExcel $excel) {}

    /** @return list<array{week:int,date:string,subject:string,code:string,topic:string}> */
    public function parse(UploadedFile $file, int $year): array
    {
        $extension = strtolower($file->getClientOriginalExtension());
        $rows = match ($extension) {
            'json' => $this->json($file),
            'xlsx' => $this->excel->read($file->getPathname()),
            default => $this->invalid('รองรับเฉพาะไฟล์ .json หรือ .xlsx'),
        };
        if (! $rows || count($rows) > 200) {
            $this->invalid('กรุณาระบุรายการสอนตั้งแต่ 1 ถึง 200 รายการ');
        }

        $entries = [];
        $seen = [];
        foreach ($rows as $index => $row) {
            $at = 'รายการที่ '.($index + 1);
            if (! is_array($row) || array_diff(array_keys($row), ['week', 'date', 'subject', 'code', 'topic'])) {
                $this->invalid("$at มีช่องข้อมูลไม่ตรงกับเทมเพลต");
            }
            $week = $row['week'] ?? null;
            if ((! is_int($week) && ! is_string($week)) || ! preg_match('/^(?:[1-9]|1\d|20)$/D', trim((string) $week))) {
                $this->invalid("$at กรุณาระบุสัปดาห์ที่ 1–20");
            }
            $week = (int) $week;
            $date = $this->date($row['date'] ?? null, $year, $at);
            $subject = $this->field($row['subject'] ?? null, 150, 'รายวิชา', $at);
            $code = $this->field($row['code'] ?? '', 50, 'รหัสวิชา', $at, true);
            $topic = $this->field($row['topic'] ?? null, 2000, 'หัวเรื่อง / กิจกรรมการเรียนรู้', $at);
            $entry = compact('week', 'date', 'subject', 'code', 'topic');
            $key = json_encode($entry, JSON_THROW_ON_ERROR);
            if (isset($seen[$key])) {
                $this->invalid("$at ซ้ำกับรายการก่อนหน้า");
            }
            $seen[$key] = true;
            $entries[] = $entry;
        }
        usort($entries, fn ($a, $b) => [$a['week'], $a['date']] <=> [$b['week'], $b['date']]);

        return $entries;
    }

    private function json(UploadedFile $file): array
    {
        try {
            $rows = json_decode(preg_replace('/^\xEF\xBB\xBF/', '', $file->get()), false, 8, JSON_THROW_ON_ERROR);
        } catch (JsonException) {
            $this->invalid('อ่าน JSON ไม่ได้ กรุณาตรวจรูปแบบและบันทึกเป็น UTF-8');
        }
        if (! is_array($rows)) {
            $this->invalid('JSON ต้องเป็นรายการในวงเล็บ [ ] ตามเทมเพลต');
        }

        return array_map(fn ($row) => is_object($row) ? (array) $row : null, $rows);
    }

    private function field(mixed $value, int $max, string $label, string $at, bool $optional = false): string
    {
        $text = is_string($value) || ($optional && is_int($value)) ? trim((string) $value) : null;
        if ($text === null || (! $optional && $text === '') || mb_strlen($text) > $max) {
            $this->invalid("$at กรุณาตรวจช่อง$label (ไม่เกิน $max ตัวอักษร)");
        }

        return $text;
    }

    private function date(mixed $value, int $academicYear, string $at): string
    {
        $text = is_string($value) ? trim($value) : '';
        if (preg_match('/^(\d{4})-(\d{1,2})-(\d{1,2})$/D', $text, $parts)) {
            [, $year, $month, $day] = $parts;
        } elseif (preg_match('#^(\d{1,2})/(\d{1,2})/(\d{4})$#D', $text, $parts)) {
            [, $day, $month, $year] = $parts;
        } else {
            $this->invalid("$at กรุณาระบุวันที่ เช่น 2026-11-01 หรือ 01/11/2569");
        }
        $year = (int) $year;
        if ($year >= 2400) {
            $year -= 543;
        }
        if (! checkdate((int) $month, (int) $day, $year) || ! in_array($year + 543, [$academicYear, $academicYear + 1], true)) {
            $this->invalid("$at วันที่ไม่ถูกต้องหรืออยู่นอกปีการศึกษา $academicYear กรุณาตรวจปีในไฟล์");
        }

        return sprintf('%04d-%02d-%02d', $year, $month, $day);
    }

    private function invalid(string $message): never
    {
        throw ValidationException::withMessages(['file' => $message]);
    }
}
