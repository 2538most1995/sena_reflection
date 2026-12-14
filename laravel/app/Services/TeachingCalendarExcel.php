<?php

namespace App\Services;

use DateTimeImmutable;
use DOMDocument;
use DOMElement;
use DOMXPath;
use Illuminate\Validation\ValidationException;
use ZipArchive;

class TeachingCalendarExcel
{
    private const HEADERS = ['สัปดาห์ที่', 'วันที่สอน', 'รายวิชา', 'รหัสวิชา', 'หัวเรื่อง / กิจกรรมการเรียนรู้'];

    private const KEYS = ['week', 'date', 'subject', 'code', 'topic'];

    private const MAX_XML_BYTES = 2_097_152;

    /** @return list<array{week:string,date:string,subject:string,code:string,topic:string}> */
    public function read(string $path): array
    {
        if (! class_exists(ZipArchive::class) || ! class_exists(DOMDocument::class)) {
            $this->invalid('เซิร์ฟเวอร์ยังไม่รองรับ Excel กรุณาใช้ไฟล์ JSON');
        }
        $zip = new ZipArchive;
        if ($zip->open($path, ZipArchive::RDONLY) !== true) {
            $this->invalid();
        }

        try {
            if ($zip->numFiles > 100 || $zip->locateName('[Content_Types].xml') === false) {
                $this->invalid();
            }
            $book = $this->xml($zip, 'xl/workbook.xml');
            if ($book->query('/x:workbook/x:sheets/x:sheet')->length !== 1) {
                $this->invalid('กรุณาใช้ไฟล์ Excel ที่มีแผ่นงานเดียวตามเทมเพลต');
            }
            $calendar1904 = in_array($book->evaluate('string(/x:workbook/x:workbookPr/@date1904)'), ['1', 'true'], true);
            $strings = [];
            if ($zip->locateName('xl/sharedStrings.xml') !== false) {
                $shared = $this->xml($zip, 'xl/sharedStrings.xml');
                foreach ($shared->query('/x:sst/x:si') as $item) {
                    $strings[] = $this->text($shared, $item);
                }
            }

            $sheet = $this->xml($zip, 'xl/worksheets/sheet1.xml');
            $rows = $sheet->query('/x:worksheet/x:sheetData/x:row');
            if ($rows->length > 1000) {
                $this->invalid('ไฟล์ Excel มีแถวมากเกินไป กรุณาคัดลอกเฉพาะข้อมูลลงในเทมเพลต');
            }
            if ($sheet->query('//x:f')->length) {
                $this->invalid('กรุณาวางเฉพาะค่าใน Excel และนำสูตรออกก่อนอัปโหลด');
            }

            $data = [];
            foreach ($rows as $index => $row) {
                $values = [];
                foreach ($sheet->query('x:c', $row) as $cell) {
                    $value = $this->cell($sheet, $cell, $strings);
                    if ($value === '') {
                        continue;
                    }
                    if (! preg_match('/^([A-E])[1-9]\d*$/D', $cell->getAttribute('r'), $column) || isset($values[$column[1]])) {
                        $this->invalid('กรุณากรอกข้อมูลเฉพาะคอลัมน์ A ถึง E ตามเทมเพลต');
                    }
                    $values[$column[1]] = $value;
                }

                $fields = array_values(array_replace(array_fill_keys(['A', 'B', 'C', 'D', 'E'], ''), $values));
                if ($index === 0) {
                    if ($fields !== self::HEADERS || $row->getAttribute('r') !== '1') {
                        $this->invalid('หัวคอลัมน์ Excel แถวแรกไม่ตรงกับเทมเพลต กรุณาดาวน์โหลดเทมเพลตแล้วกรอกใหม่');
                    }
                } elseif ($values !== []) {
                    $entry = array_combine(self::KEYS, $fields);
                    $entry['date'] = $this->date($entry['date'], $calendar1904);
                    $data[] = $entry;
                }
            }
            if (! $data) {
                $this->invalid('ไม่พบรายการสอนในไฟล์ Excel');
            }

            return $data;
        } finally {
            $zip->close();
        }
    }

    private function xml(ZipArchive $zip, string $name): DOMXPath
    {
        $stat = $zip->statName($name);
        if (! $stat || $stat['size'] < 1 || $stat['size'] > self::MAX_XML_BYTES || $stat['encryption_method'] !== 0) {
            $this->invalid();
        }
        $xml = @$zip->getFromName($name, self::MAX_XML_BYTES);
        if (! $xml || strlen($xml) !== $stat['size'] || str_contains($xml, "\0") ||
            stripos($xml, '<!DOCTYPE') !== false || substr_count($xml, '<') > 50_000) {
            $this->invalid();
        }
        $document = new DOMDocument;
        if (! $document->loadXML($xml, LIBXML_NONET | LIBXML_NOERROR | LIBXML_NOWARNING) || $document->doctype) {
            $this->invalid();
        }
        $xpath = new DOMXPath($document, false);
        $xpath->registerNamespace('x', 'http://schemas.openxmlformats.org/spreadsheetml/2006/main');

        return $xpath;
    }

    /** @param list<string> $strings */
    private function cell(DOMXPath $sheet, DOMElement $cell, array $strings): string
    {
        $value = trim($sheet->evaluate('string(x:v)', $cell));
        $type = $cell->getAttribute('t');
        if ($type === 'inlineStr') {
            $inline = $sheet->query('x:is', $cell)->item(0);

            return $inline ? $this->text($sheet, $inline) : '';
        }
        if ($type === 's') {
            return $strings[$value] ?? $this->invalid();
        }
        if (! in_array($type, ['', 'n', 'str', 'd'], true)) {
            $this->invalid('กรุณาตรวจข้อมูลในเซลล์ '.$cell->getAttribute('r').' และกรอกเฉพาะข้อความ ตัวเลข หรือวันที่');
        }

        return $value;
    }

    private function text(DOMXPath $xpath, DOMElement $item): string
    {
        $text = '';
        foreach ($xpath->query('x:t | x:r/x:t', $item) as $part) {
            $text .= $part->textContent;
        }

        return trim($text);
    }

    private function date(string $value, bool $calendar1904): string
    {
        if (preg_match('/^\d{1,7}(?:\.0+)?$/D', $value) && (int) $value <= 2_958_465) {
            $base = new DateTimeImmutable($calendar1904 ? '1904-01-01' : '1899-12-30');

            return $base->modify('+'.(int) $value.' days')->format('Y-m-d');
        }

        return preg_replace('/^(\d{4}-\d{2}-\d{2})T00:00:00(?:\.0+)?Z?$/D', '$1', $value);
    }

    private function invalid(string $message = 'อ่านไฟล์ Excel ไม่ได้ กรุณาใช้ไฟล์ .xlsx ตามเทมเพลตที่ไม่ติดรหัสผ่าน'): never
    {
        throw ValidationException::withMessages(['file' => $message]);
    }
}
