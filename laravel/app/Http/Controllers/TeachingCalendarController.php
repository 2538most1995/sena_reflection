<?php

namespace App\Http\Controllers;

use App\Services\AcademicTermService;
use App\Services\EducationLevelService;
use App\Services\TeachingCalendarImport;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

class TeachingCalendarController extends Controller
{
    private function scope(Request $request): array
    {
        return $request->validate([
            'year' => AcademicTermService::yearRules(),
            'semester' => ['required', 'in:1,2,3'],
            'level' => ['required', Rule::in(array_keys(EducationLevelService::NAMES))],
        ], [
            'year.*' => 'กรุณาระบุปีการศึกษา พ.ศ. 4 หลัก',
            'semester.*' => 'กรุณาเลือกภาคเรียน',
            'level.*' => 'กรุณาเลือกระดับชั้น',
        ]);
    }

    public function show(Request $request): JsonResponse
    {
        $calendar = DB::table('teaching_calendars')->where($this->scope($request))->first();

        return response()->json([
            'entries' => $calendar ? json_decode($calendar->entries, true, 8, JSON_THROW_ON_ERROR) : [],
            'version' => (int) ($calendar->version ?? 0),
            'today' => now('Asia/Bangkok')->toDateString(),
        ])->header('Cache-Control', 'private, no-store');
    }

    public function template(Request $request, string $format): BinaryFileResponse
    {
        abort_unless($request->user()->isDistrict(), 403);

        return response()->download(resource_path("templates/teaching-calendar.$format"), "teaching-calendar.$format");
    }

    public function upload(Request $request, TeachingCalendarImport $import): JsonResponse
    {
        abort_unless($request->user()->isDistrict(), 403);
        $scope = $this->scope($request);
        $data = $request->validate([
            'file' => ['required', 'file', 'max:2048'],
            'mode' => ['required', 'in:preview,publish'],
            'version' => ['required', 'integer', 'min:0', 'max:2147483646'],
        ], ['file.*' => 'กรุณาเลือกไฟล์ JSON หรือ Excel ขนาดไม่เกิน 2 MB']);
        $entries = $import->parse($data['file'], (int) $scope['year']);
        $version = (int) $data['version'];
        if ($data['mode'] === 'preview') {
            return response()->json(compact('entries', 'version'));
        }

        // Each term and level is one atomic publication. Never overwrite a concurrent edit.
        $values = [
            'entries' => json_encode($entries, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR),
            'version' => $version + 1,
            'published_by' => $request->user()->id,
            'updated_at' => now(),
        ];
        if ($version === 0) {
            try {
                $saved = DB::table('teaching_calendars')->insert([...$scope, ...$values, 'created_at' => now()]);
            } catch (UniqueConstraintViolationException) {
                $saved = false;
            }
        } else {
            $saved = DB::table('teaching_calendars')->where($scope)->where('version', $version)->update($values);
        }
        if (! $saved) {
            return response()->json(['message' => 'มีผู้เผยแพร่ปฏิทินใหม่แล้ว กรุณาโหลดอีกครั้งก่อนนำเข้า'], 409);
        }

        return response()->json(['entries' => $entries, 'version' => $version + 1]);
    }
}
