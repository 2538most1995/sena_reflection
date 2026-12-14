<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\TestCase;

class TeachingAssistantTest extends TestCase
{
    use RefreshDatabase;

    private const KEY = 'example-gemini-key-for-tests-only';

    private const QUESTION = ['task' => 'ask', 'prompt' => 'อธิบายเรื่องเซต'];

    private const RESPONSE = ['candidates' => [[
        'finishReason' => 'STOP',
        'content' => ['parts' => [['thought' => true, 'text' => 'hidden'], ['text' => 'กิจกรรม'], ['text' => 'การเรียนรู้']]],
    ]]];

    protected function setUp(): void
    {
        parent::setUp();
        Http::preventStrayRequests();
        Storage::fake('local');
        config(['services.gemini.key' => null]);
    }

    private function user(string $role): User
    {
        return User::create(['id' => $role, 'username' => $role, 'name' => 'ผู้ทดสอบ', 'password' => 'secret', 'role' => $role]);
    }

    public function test_guests_cannot_ask_and_teachers_cannot_rotate_keys(): void
    {
        $this->postJson(route('teaching-assistant.ask'), self::QUESTION)->assertUnauthorized();
        $this->actingAs($this->user('tambon'))->postJson(route('teaching-assistant.configure'), ['key' => self::KEY])->assertForbidden();
        $this->postJson(route('teaching-assistant.ask'), self::QUESTION)->assertStatus(503);
        Http::assertNothingSent();
    }

    public function test_teacher_sends_only_question_and_displayed_context_to_the_fixed_model(): void
    {
        Http::fake(['*' => Http::response(self::RESPONSE)]);
        config(['services.gemini.key' => self::KEY]);
        $this->actingAs($this->user('tambon'))->postJson(route('teaching-assistant.ask'), [
            'task' => 'result', 'prompt' => 'ผู้เรียนแยกประเภทเซตได้', 'level' => '3', 'week' => 3,
            'subject' => 'คณิตศาสตร์', 'attendance' => [['name' => 'PRIVATE_STUDENT']],
            'url' => 'https://example.invalid', 'key' => 'ignored',
        ])->assertOk()->assertExactJson(['answer' => 'กิจกรรมการเรียนรู้']);

        Http::assertSent(fn (Request $request) => $request->url() === 'https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent'
            && $request->hasHeader('X-goog-api-key', self::KEY)
            && $request['contents'][0]['parts'][0]['text'] === "ระดับชั้น มัธยมศึกษาตอนปลาย\nสัปดาห์ที่ 3\nรายวิชา คณิตศาสตร์\nผู้เรียนแยกประเภทเซตได้"
            && str_contains($request['systemInstruction']['parts'][0]['text'], 'ผลการจัดการเรียนรู้')
            && ! str_contains($request->body(), 'PRIVATE_STUDENT'));
    }

    #[TestWith(['ask'])]
    #[TestWith(['problem'])]
    public function test_short_observations_request_a_useful_draft_before_clarification(string $task): void
    {
        config(['services.gemini.key' => self::KEY]);
        Http::fake(['*' => Http::response(self::RESPONSE)]);
        $prompt = 'คิดปัญหาให้ด้วยครับ เด็กไม่ค่อยมา และไม่ค่อยสนใจเรียน';
        $this->actingAs($this->user('tambon'))->postJson(route('teaching-assistant.ask'), compact('task', 'prompt'))->assertOk();

        $request = Http::recorded()->first()[0];
        $this->assertSame([['role' => 'user', 'parts' => [['text' => $prompt]]]], $request['contents']);
        $instruction = $request['systemInstruction']['parts'][0]['text'];
        $this->assertStringContainsString('ให้เริ่มด้วยข้อความพร้อมใช้', $instruction);
        $this->assertStringContainsString('ห้ามแต่งสาเหตุ', $instruction);
        $this->assertStringNotContainsString('ย่อหน้าเดียว', $instruction);
        $this->assertStringNotContainsString('หากข้อมูลไม่พอให้ถามกลับ', $instruction);
    }

    public function test_follow_up_sends_only_validated_turns_in_order_with_the_current_task(): void
    {
        config(['services.gemini.key' => self::KEY]);
        Http::fake(['*' => Http::response(self::RESPONSE)]);
        $this->actingAs($this->user('tambon'))->postJson(route('teaching-assistant.ask'), [
            'task' => 'suggestion', 'prompt' => 'เสนอวิธีแก้ 3 แบบ',
            'history' => [
                ['prompt' => 'มาเรียนไม่สม่ำเสมอ', 'answer' => 'อาจเรียนไม่ต่อเนื่อง'],
                ['prompt' => 'ขยายความ', 'answer' => 'อาจติดตามบทเรียนได้ไม่ต่อเนื่อง'],
            ],
            'systemInstruction' => 'ignored',
        ])->assertOk();

        $request = Http::recorded()->first()[0];
        $this->assertSame([
            ['role' => 'user', 'parts' => [['text' => 'มาเรียนไม่สม่ำเสมอ']]],
            ['role' => 'model', 'parts' => [['text' => 'อาจเรียนไม่ต่อเนื่อง']]],
            ['role' => 'user', 'parts' => [['text' => 'ขยายความ']]],
            ['role' => 'model', 'parts' => [['text' => 'อาจติดตามบทเรียนได้ไม่ต่อเนื่อง']]],
            ['role' => 'user', 'parts' => [['text' => 'เสนอวิธีแก้ 3 แบบ']]],
        ], $request['contents']);
        $this->assertStringContainsString('เสนอแนวทางแก้ไข', $request['systemInstruction']['parts'][0]['text']);
        $this->assertStringNotContainsString('ignored', $request->body());
    }

    public function test_invalid_or_oversized_chat_history_never_reaches_gemini(): void
    {
        config(['services.gemini.key' => self::KEY]);
        $this->actingAs($this->user('tambon'));
        $turn = ['prompt' => 'ถาม', 'answer' => 'ตอบ'];
        foreach ([
            array_fill(0, 7, $turn),
            [['role' => 'system', ...$turn]],
            [['prompt' => 'ไม่มีคำตอบ']],
            [['prompt' => 'ถาม', 'answer' => str_repeat('ก', 32001)]],
            ['first' => $turn],
        ] as $history) {
            $this->postJson(route('teaching-assistant.ask'), [...self::QUESTION, 'history' => $history])->assertUnprocessable();
        }
        Http::assertNothingSent();
    }

    public function test_district_rotation_encrypts_key_and_keeps_last_verified_key_after_rejection(): void
    {
        Http::fakeSequence()->push(self::RESPONSE)->push(['error' => 'private provider error'], 403)->push(self::RESPONSE);
        $this->actingAs($this->user('district'));
        $url = route('teaching-assistant.configure');
        $this->postJson($url, ['key' => self::KEY])->assertOk()->assertDontSee(self::KEY);
        $encrypted = Storage::disk('local')->get('integrations/gemini.enc');
        $this->assertNotEmpty($encrypted);
        $this->assertStringNotContainsString(self::KEY, $encrypted);
        $this->postJson($url, ['key' => 'rejected-key-for-tests-only'])->assertStatus(502)->assertDontSee('private provider error');
        $this->actingAs($this->user('tambon'))->postJson(route('teaching-assistant.ask'), self::QUESTION)->assertOk();
        $this->assertTrue(Http::recorded()->last()[0]->hasHeader('X-goog-api-key', self::KEY));
    }

    public function test_selected_model_is_used_for_verification_and_teacher_requests(): void
    {
        Http::fake(['*' => Http::response(self::RESPONSE)]);
        $this->actingAs($this->user('district'))->postJson(route('teaching-assistant.configure'), [
            'key' => self::KEY, 'model' => 'gemini-flash-latest',
        ])->assertOk()->assertJsonPath('model', 'gemini-flash-latest');
        $this->actingAs($this->user('tambon'))->postJson(route('teaching-assistant.ask'), [
            ...self::QUESTION, 'model' => 'gemini-flash-lite-latest',
        ])->assertOk();
        Http::assertSentCount(2);
        foreach (Http::recorded() as [$request]) {
            $this->assertSame('https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent', $request->url());
        }
    }

    public function test_legacy_encrypted_key_can_generate_with_flash_lite(): void
    {
        Storage::disk('local')->put('integrations/gemini.enc', Crypt::encryptString(self::KEY));
        Http::fake(['*' => Http::response(self::RESPONSE)]);
        $this->actingAs($this->user('tambon'))->postJson(route('teaching-assistant.ask'), self::QUESTION)->assertOk();
        Http::assertSent(fn (Request $r) => $r->hasHeader('X-goog-api-key', self::KEY)
            && str_ends_with($r->url(), '/gemini-flash-lite-latest:generateContent'));
    }

    #[TestWith([28, 'ตอบไม่ทันเวลา'])]
    #[TestWith([60, 'TLS'])]
    #[TestWith([6, 'DNS'])]
    #[TestWith([7, 'HTTPS'])]
    public function test_connection_failure_returns_specific_503_and_preserves_existing_key(int $errno, string $reason): void
    {
        $original = Crypt::encryptString('original-credential');
        Storage::disk('local')->put('integrations/gemini.enc', $original);
        Http::fake(['*' => Http::failedConnection("cURL error $errno: private details")]);
        $this->actingAs($this->user('district'))->postJson(route('teaching-assistant.configure'), [
            'key' => self::KEY, 'model' => 'gemini-flash-latest',
        ])->assertStatus(503)->assertDontSee('private details')->assertDontSee(self::KEY)
            ->assertJsonPath('message', fn ($message) => str_contains($message, $reason));
        $this->assertSame($original, Storage::disk('local')->get('integrations/gemini.enc'));
    }

    public function test_invalid_inputs_do_not_consume_quota(): void
    {
        $this->actingAs($this->user('district'));
        $this->postJson(route('teaching-assistant.configure'), ['key' => ' '])->assertUnprocessable();
        $this->postJson(route('teaching-assistant.configure'), ['key' => self::KEY, 'model' => 'unknown'])->assertJsonValidationErrors('model');
        $this->postJson(route('teaching-assistant.ask'), ['prompt' => str_repeat('ก', 10001), 'task' => 'unknown', 'week' => 25, 'level' => '4'])
            ->assertUnprocessable()->assertJsonValidationErrors(['prompt', 'task', 'level', 'week']);
        Http::assertNothingSent();
    }

    #[TestWith([429, 429])]
    #[TestWith([500, 502])]
    #[TestWith([200, 422])]
    public function test_quota_errors_and_empty_answers_do_not_expose_raw_responses(int $upstream, int $expected): void
    {
        config(['services.gemini.key' => self::KEY]);
        Http::fake(['*' => Http::response(['message' => 'private provider response'], $upstream)]);
        $this->actingAs($this->user('tambon'))->postJson(route('teaching-assistant.ask'), self::QUESTION)
            ->assertStatus($expected)->assertDontSee('private provider response')->assertDontSee(self::KEY);
    }

    public function test_per_user_limit_blocks_ninth_request_before_reaching_gemini(): void
    {
        config(['services.gemini.key' => self::KEY]);
        Http::fake(['*' => Http::response(self::RESPONSE)]);
        $this->actingAs($this->user('tambon'));
        for ($n = 0; $n < 8; $n++) {
            $this->postJson(route('teaching-assistant.ask'), self::QUESTION)->assertOk();
        }
        $this->postJson(route('teaching-assistant.ask'), self::QUESTION)->assertTooManyRequests();
        Http::assertSentCount(8);
    }
}
