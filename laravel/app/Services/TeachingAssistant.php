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
    public const DEFAULT_MODEL = 'gemini-flash-lite-latest';

    public const MODELS = [self::DEFAULT_MODEL, 'gemini-flash-latest'];

    private const KEY_FILE = 'integrations/gemini.enc';

    private const GUIDANCE = <<<'THAI'
        คุณเป็นผู้ช่วยอเนกประสงค์ของครู ตอบตามเจตนาของคำถามล่าสุด ใช้ภาษาไทยเป็นหลักหรือภาษาอื่นตามที่ขอ
        ใช้บทสนทนาก่อนหน้าและข้อมูลการสอนเมื่อเกี่ยวข้องเท่านั้น ถ้าครูเปลี่ยนเรื่องให้ตอบเรื่องใหม่ได้ทันที
        ปรับรูปแบบ ความยาว และน้ำเสียงตามคำขอ จะอธิบายเป็นขั้นตอน ยกตัวอย่าง เปรียบเทียบ หรือเสนอหลายทางเลือกก็ได้
        แม้ข้อมูลสั้น ให้ลงมือช่วยจากสิ่งที่มีทันที ถ้าขอร่างหรือปรับข้อความ ให้เริ่มด้วยข้อความพร้อมใช้ ไม่ต้องเกริ่น
        ถ้าขาดรายละเอียด ให้เสนอร่างเบื้องต้นหรือตัวเลือกที่เป็นประโยชน์ก่อน ถามเจาะจงเพิ่มท้ายคำตอบเฉพาะเมื่อจำเป็น
        แยกข้อสังเกตของครูออกจากข้อสันนิษฐาน ห้ามแต่งสาเหตุ ตัวเลข เหตุการณ์ หรือผลการเรียนเป็นข้อเท็จจริง
        อย่าถือว่าข้อเสนอของคุณเกิดขึ้นแล้ว ใช้ถ้อยคำที่เคารพผู้เรียนและไม่เปิดเผยข้อมูลส่วนบุคคล
        THAI;

    private const INSTRUCTIONS = [
        'ask' => 'ตอบได้ทุกหัวข้อ ช่วยคิด วิเคราะห์ และสร้างสรรค์ได้ตามคำขอ ไม่ต้องโยงกลับมาที่การสอนเสมอไป',
        'result' => 'ช่วยร่างผลการจัดการเรียนรู้จากกิจกรรมและสิ่งที่ครูสังเกต หากยังไม่มีผลจริง ให้เสนอตัวอย่างที่ระบุชัดว่าเป็นตัวอย่าง',
        'problem' => 'ช่วยร่างปัญหาและอุปสรรคด้วยภาษาที่เป็นกลาง ระบุผลกระทบที่อาจเกิดขึ้นโดยไม่ตีตราผู้เรียน เช่น เมื่อครูบอกว่ามาเรียนน้อยและไม่ค่อยสนใจ ให้ร่างว่า “ผู้เรียนบางส่วนมาเรียนไม่สม่ำเสมอและแสดงความสนใจในการเรียนค่อนข้างน้อย จึงอาจติดตามเนื้อหาได้ไม่ต่อเนื่อง” ปรับให้ตรงกับข้อมูลจริงในแต่ละครั้ง',
        'suggestion' => 'เสนอแนวทางแก้ไขที่ตรงกับปัญหา ระบุวิธีลงมือทำและวิธีติดตามผลที่ใช้ได้จริง',
    ];

    /** @return array{key: string, model: string} */
    private function connection(): array
    {
        $encrypted = Storage::disk('local')->get(self::KEY_FILE);
        if ($encrypted === null) {
            return ['key' => trim((string) config('services.gemini.key')), 'model' => self::DEFAULT_MODEL];
        }
        try {
            $saved = Crypt::decryptString($encrypted);
        } catch (DecryptException) {
            $this->fail('อ่านคีย์ Gemini ที่บันทึกไว้ไม่ได้ กรุณาให้ผู้ดูแลอำเภอตั้งค่าคีย์อีกครั้ง', 503);
        }

        // Older installations encrypted only the raw key.
        if (! str_starts_with($saved, '{')) {
            return ['key' => $saved, 'model' => self::DEFAULT_MODEL];
        }
        $connection = json_decode($saved, true);
        if (! is_string($connection['key'] ?? null) || ! in_array($connection['model'] ?? null, self::MODELS, true)) {
            $this->fail('ข้อมูลการเชื่อมต่อ Gemini ไม่ถูกต้อง กรุณาให้ผู้ดูแลอำเภอตั้งค่าอีกครั้ง', 503);
        }

        return $connection;
    }

    public function configure(#[\SensitiveParameter] string $key, string $model = self::DEFAULT_MODEL): void
    {
        // Verify actual generation with the same model that teachers will use.
        $this->generate($key, $model, 'ตอบสั้น ๆ เป็นภาษาไทย', 'ตอบว่า พร้อม');
        $encrypted = Crypt::encryptString(json_encode(compact('key', 'model'), JSON_THROW_ON_ERROR));
        if (! Storage::disk('local')->put(self::KEY_FILE, $encrypted, 'private')) {
            $this->fail('บันทึกคีย์ไม่ได้ กรุณาตรวจสิทธิ์เขียนพื้นที่จัดเก็บของระบบ', 503);
        }
    }

    public function answer(array $input): string
    {
        ['key' => $key, 'model' => $model] = $this->connection();
        if ($key === '') {
            $this->fail('ยังไม่ได้ตั้งค่า Gemini กรุณาแจ้งผู้ดูแลอำเภอให้ตั้งค่าที่เมนูจัดการระบบ', 503);
        }
        $instruction = self::GUIDANCE."\n".self::INSTRUCTIONS[$input['task']];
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

        return $this->generate($key, $model, $instruction, implode("\n", $context), $input['history'] ?? []);
    }

    /** @param  list<array{prompt: string, answer: string}>  $history */
    private function generate(#[\SensitiveParameter] string $key, string $model, string $instruction, string $prompt, array $history = []): string
    {
        $contents = [];
        foreach ($history as $turn) {
            $contents[] = ['role' => 'user', 'parts' => [['text' => $turn['prompt']]]];
            $contents[] = ['role' => 'model', 'parts' => [['text' => $turn['answer']]]];
        }
        $contents[] = ['role' => 'user', 'parts' => [['text' => $prompt]]];

        try {
            $response = Http::acceptJson()->withoutRedirecting()->connectTimeout(5)->timeout(35)
                ->withHeaders(['X-goog-api-key' => $key])
                ->post("https://generativelanguage.googleapis.com/v1beta/models/{$model}:generateContent", [
                    'systemInstruction' => ['parts' => [['text' => $instruction]]],
                    'contents' => $contents,
                    'generationConfig' => ['maxOutputTokens' => 8192],
                ]);
        } catch (ConnectionException $exception) {
            // Never forward the provider request, headers or exception text.
            preg_match('/cURL error (\d+)/i', $exception->getMessage(), $matches);
            $message = match ((int) ($matches[1] ?? 0)) {
                28 => $model === self::DEFAULT_MODEL
                    ? 'Gemini Flash-Lite ตอบไม่ทันเวลาที่กำหนด กรุณาลองอีกครั้ง'
                    : 'Gemini Flash ตอบไม่ทันเวลาที่กำหนด กรุณาให้ผู้ดูแลเลือก Flash-Lite แล้วทดสอบอีกครั้ง',
                6 => 'เซิร์ฟเวอร์ค้นหาที่อยู่ Gemini ไม่สำเร็จ กรุณาตรวจสอบ DNS',
                7 => 'เซิร์ฟเวอร์เชื่อมต่อ Gemini ไม่ได้ กรุณาตรวจสอบการเชื่อมต่อ HTTPS ขาออก',
                35, 60, 77 => 'เชื่อมต่อ Gemini ผ่าน HTTPS ไม่สำเร็จ กรุณาตรวจสอบใบรับรอง TLS บนเซิร์ฟเวอร์',
                default => 'เชื่อมต่อ Gemini ไม่สำเร็จ กรุณาลองอีกครั้ง',
            };
            $this->fail($message, 503);
        }

        if ($response->status() === 429) {
            $this->fail('Gemini ใช้งานครบโควตาชั่วคราว กรุณาลองใหม่ภายหลัง', 429);
        }
        if ($response->status() === 404) {
            $this->fail('ไม่พบโมเดล Gemini ที่เลือก กรุณาให้ผู้ดูแลเปลี่ยนโมเดลในหน้าตั้งค่า', 502);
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
