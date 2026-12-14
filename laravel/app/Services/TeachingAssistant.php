<?php

namespace App\Services;

use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;

class TeachingAssistant
{
    private const URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent';

    private const KEY_FILE = 'integrations/gemini.enc';

    private const INSTRUCTIONS = [
        'ask' => 'ตอบคำถามของครูอย่างกระชับ ชัดเจน และนำไปใช้ได้จริง',
        'result' => 'ร่างเฉพาะผลการจัดการเรียนรู้ โดยยึดกิจกรรมและสิ่งที่ครูสังเกตได้จริง',
        'problem' => 'เรียบเรียงเฉพาะปัญหาและอุปสรรคที่ครูระบุ ใช้ภาษาสุภาพและไม่ตีตราผู้เรียน',
        'suggestion' => 'เสนอแนวทางปรับการสอนที่ปฏิบัติได้จริงตามข้อมูลของครู',
    ];

    private function key(): string
    {
        $encrypted = Storage::disk('local')->get(self::KEY_FILE);
        if ($encrypted === null) {
            return trim((string) config('services.gemini.key'));
        }
        try {
            return Crypt::decryptString($encrypted);
        } catch (DecryptException) {
            return '';
        }
    }

    public function configure(#[\SensitiveParameter] string $key): void
    {
        // Only replace a working credential after the new one has been tested.
        $this->generate($key, 'ตอบสั้น ๆ เป็นภาษาไทย', 'ตอบว่า พร้อม');
        if (! Storage::disk('local')->put(self::KEY_FILE, Crypt::encryptString($key), 'private')) {
            $this->fail('บันทึกคีย์ไม่ได้ กรุณาตรวจสิทธิ์เขียนพื้นที่จัดเก็บของระบบ', 503);
        }
    }

    public function answer(array $input): string
    {
        $key = $this->key();
        if ($key === '') {
            $this->fail('ยังไม่ได้ตั้งค่า Gemini กรุณาแจ้งผู้ดูแลอำเภอให้ตั้งค่าที่เมนูจัดการระบบ', 503);
        }
        $task = $input['task'];
        $instruction = 'คุณเป็นผู้ช่วยครู ตอบเป็นข้อความภาษาไทยธรรมดา ไม่ใช้ Markdown ไม่ระบุข้อมูลส่วนบุคคล '.self::INSTRUCTIONS[$task];
        if ($task !== 'ask') {
            $instruction .= ' เขียนเป็นย่อหน้าเดียวโดยไม่ใส่ชื่อหัวข้อ ห้ามแต่งเหตุการณ์ สถิติ หรือผลการเรียนที่ไม่ได้ระบุ หากข้อมูลไม่พอให้ถามกลับ';
        }
        $context = [];
        if (isset($input['level'])) {
            $context[] = 'ระดับชั้น '.EducationLevelService::NAMES[$input['level']];
        }
        if (isset($input['week'])) {
            $context[] = 'สัปดาห์ที่ '.$input['week'];
        }
        if (isset($input['subject'])) {
            $context[] = 'รายวิชา '.$input['subject'];
        }
        $context[] = $input['prompt'];

        return $this->generate($key, $instruction, implode("\n", $context));
    }

    private function generate(#[\SensitiveParameter] string $key, string $instruction, string $prompt): string
    {
        try {
            $response = Http::acceptJson()->withoutRedirecting()->connectTimeout(5)->timeout(35)
                ->withHeaders(['X-goog-api-key' => $key])
                ->post(self::URL, [
                    'systemInstruction' => ['parts' => [['text' => $instruction]]],
                    'contents' => [['role' => 'user', 'parts' => [['text' => $prompt]]]],
                    'generationConfig' => ['maxOutputTokens' => 4096],
                ]);
        } catch (ConnectionException) {
            $this->fail('เชื่อมต่อ Gemini ไม่สำเร็จ กรุณาลองอีกครั้ง', 503);
        }

        if ($response->status() === 429) {
            $this->fail('Gemini ใช้งานครบโควตาชั่วคราว กรุณาลองใหม่ภายหลัง', 429);
        }
        if (in_array($response->status(), [400, 401, 403], true)) {
            $this->fail('Gemini ปฏิเสธคำขอ กรุณาให้ผู้ดูแลตรวจสอบคีย์และสิทธิ์ใช้งาน', 502);
        }
        if (! $response->successful()) {
            $this->fail('Gemini ไม่พร้อมใช้งาน กรุณาลองอีกครั้ง', 502);
        }
        $candidate = $response->json('candidates.0');
        if (($candidate['finishReason'] ?? 'STOP') !== 'STOP') {
            $this->fail('Gemini ไม่สามารถตอบได้ครบถ้วน กรุณาปรับคำถามให้สั้นและชัดเจนขึ้น', 422);
        }
        $text = '';
        foreach ((array) ($candidate['content']['parts'] ?? []) as $part) {
            if (empty($part['thought']) && is_string($part['text'] ?? null)) {
                $text .= $part['text'];
            }
        }
        if (trim($text) === '') {
            $this->fail('ไม่ได้รับคำตอบจาก Gemini กรุณาปรับคำถามแล้วลองใหม่', 422);
        }

        return trim($text);
    }

    private function fail(string $message, int $status): never
    {
        throw new HttpResponseException(response()->json(compact('message'), $status)->header('Cache-Control', 'no-store'));
    }
}
