<?php

namespace Tests\Feature;

use App\Models\Tambon;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Hash;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\TestCase;

class TeachingCalendarTest extends TestCase
{
    use RefreshDatabase;

    private const SCOPE = ['year' => '2569', 'semester' => '2', 'level' => '3'];

    private const LESSON = ['week' => 3, 'date' => '2026-11-15', 'subject' => 'คณิตศาสตร์', 'code' => 'พค31001', 'topic' => 'เซต / การให้เหตุผล'];

    private function account(string $role): User
    {
        $tambon = $role === 'tambon' ? Tambon::create(['id' => 't1', 'name' => 'เสนา']) : null;

        return User::create(['id' => $role, 'name' => $role, 'username' => $role, 'role' => $role, 'password' => Hash::make('secret'), 'tambon' => $tambon?->id]);
    }

    private function publication(array $entries, int $version = 0): array
    {
        return [...self::SCOPE, 'mode' => 'publish', 'version' => $version,
            'file' => UploadedFile::fake()->createWithContent('calendar.json', json_encode($entries, JSON_THROW_ON_ERROR))];
    }

    public function test_guests_cannot_read_and_teachers_cannot_publish_or_download_admin_templates(): void
    {
        $this->getJson(route('teaching-calendar.show', self::SCOPE))->assertUnauthorized();
        $this->postJson(route('teaching-calendar.upload'))->assertUnauthorized();
        $this->actingAs($this->account('tambon'));
        $this->get(route('teaching-calendar.template', 'xlsx'))->assertForbidden();
        $this->postJson(route('teaching-calendar.upload'), $this->publication([self::LESSON]))->assertForbidden();
        $this->assertDatabaseCount('teaching_calendars', 0);
    }

    #[TestWith(['xlsx'])]
    #[TestWith(['json'])]
    public function test_district_can_preview_then_publish_the_downloaded_template_for_teachers(string $format): void
    {
        $this->actingAs($this->account('district'));
        $response = $this->get(route('teaching-calendar.template', $format))->assertOk()->assertDownload("teaching-calendar.$format");
        $file = UploadedFile::fake()->createWithContent("teaching-calendar.$format", file_get_contents($response->baseResponse->getFile()->getPathname()));
        $data = [...self::SCOPE, 'file' => $file, 'version' => 0];
        $expected = [['week' => 1, 'date' => '2026-11-01', 'subject' => 'ปฐมนิเทศ', 'code' => '', 'topic' => 'ชี้แจงหลักสูตรและวิธีเรียน']];
        $this->postJson(route('teaching-calendar.upload'), [...$data, 'mode' => 'preview'])->assertOk()->assertJsonPath('entries', $expected);
        $this->assertDatabaseCount('teaching_calendars', 0);
        $this->postJson(route('teaching-calendar.upload'), [...$data, 'mode' => 'publish'])->assertOk()->assertJsonPath('version', 1);
        $this->actingAs($this->account('tambon'))->getJson(route('teaching-calendar.show', self::SCOPE))
            ->assertOk()->assertJsonPath('entries', $expected)->assertJsonMissingPath('published_by');
        foreach (['level' => '2', 'year' => '2570', 'semester' => '1'] as $key => $value) {
            $this->getJson(route('teaching-calendar.show', [...self::SCOPE, $key => $value]))->assertOk()->assertJsonPath('entries', []);
        }
    }

    public function test_separate_calendars_allow_multiple_lessons_per_week_and_prevent_stale_replacement(): void
    {
        $this->actingAs($this->account('district'));
        $url = route('teaching-calendar.upload');
        $next = [...self::LESSON, 'week' => 20, 'date' => '08/03/2570'];
        $this->postJson($url, $this->publication([$next, self::LESSON, [...self::LESSON, 'topic' => 'ทบทวน']]))
            ->assertOk()->assertJsonCount(3, 'entries')->assertJsonPath('entries.0.week', 3)->assertJsonPath('entries.2.date', '2027-03-08');
        $this->postJson($url, [...$this->publication([self::LESSON]), 'level' => '1'])->assertOk();
        $this->postJson($url, $this->publication([self::LESSON]))->assertConflict();
        $this->postJson($url, $this->publication([$next], 1))->assertOk()->assertJsonPath('version', 2);
        $this->postJson($url, $this->publication([self::LESSON], 1))->assertConflict();
        $this->getJson(route('teaching-calendar.show', self::SCOPE))->assertJsonCount(1, 'entries')->assertJsonPath('entries.0.week', 20);
        $this->getJson(route('teaching-calendar.show', [...self::SCOPE, 'level' => '1']))->assertJsonPath('entries', [self::LESSON]);
    }

    public static function invalidFiles(): iterable
    {
        yield 'invalid JSON' => ['json', '['];
        yield 'invalid workbook' => ['xlsx', 'not an Excel file'];
        yield 'wrong extension' => ['xls', 'example'];
        yield 'empty calendar' => ['json', '[]'];
        foreach (['week' => 21, 'date' => '31/02/2570', 'topic' => ' ', 'subject' => [], 'level' => '1', 'code' => false] as $key => $value) {
            yield $key => ['json', json_encode([self::LESSON, [...self::LESSON, $key => $value]])];
        }
        yield 'duplicate' => ['json', json_encode([self::LESSON, self::LESSON])];
    }

    #[DataProvider('invalidFiles')]
    public function test_invalid_file_returns_422_and_keeps_published_entries(string $format, string $content): void
    {
        $this->actingAs($this->account('district'));
        $url = route('teaching-calendar.upload');
        $this->postJson($url, $this->publication([self::LESSON]))->assertOk();
        $this->postJson($url, [...self::SCOPE, 'mode' => 'publish', 'version' => 1, 'file' => UploadedFile::fake()->createWithContent("calendar.$format", $content)])
            ->assertUnprocessable()->assertJsonValidationErrors('file');
        $this->getJson(route('teaching-calendar.show', self::SCOPE))->assertJsonPath('entries', [self::LESSON])->assertJsonPath('version', 1);
    }

    public function test_invalid_level_term_and_year_are_rejected_with_422(): void
    {
        $this->actingAs($this->account('district'))->postJson(route('teaching-calendar.upload'), [
            ...$this->publication([self::LESSON]), 'level' => '4', 'semester' => '5', 'year' => '2026',
        ])->assertUnprocessable()->assertJsonValidationErrors(['year', 'semester', 'level']);
    }
}
