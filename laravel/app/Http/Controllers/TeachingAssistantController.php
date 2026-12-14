<?php

namespace App\Http\Controllers;

use App\Services\TeachingAssistant;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class TeachingAssistantController extends Controller
{
    public function ask(Request $request, TeachingAssistant $assistant): JsonResponse
    {
        $input = $request->validate([
            'task' => ['required', 'in:ask,result,problem,suggestion'],
            'prompt' => ['required', 'string', 'max:10000'],
            'history' => ['sometimes', 'array', 'list', 'max:6'],
            'history.*' => ['array:prompt,answer'],
            'history.*.prompt' => ['required', 'string', 'max:10000'],
            'history.*.answer' => ['required', 'string', 'max:32000'],
            'level' => ['nullable', 'string', 'in:1,2,3'],
            'week' => ['nullable', 'integer', 'between:1,20'],
            'subject' => ['nullable', 'string', 'max:150'],
        ], [
            'prompt.*' => 'กรุณาระบุคำถามหรือข้อมูลการสอนไม่เกิน 10,000 ตัวอักษร',
            'history.*' => 'ประวัติการสนทนาไม่ถูกต้อง กรุณาเริ่มบทสนทนาใหม่',
            'task.*' => 'กรุณาเลือกงานที่ต้องการให้ AI ช่วย',
            'level.*' => 'กรุณาตรวจสอบระดับชั้น',
            'week.*' => 'กรุณาเลือกสัปดาห์ที่ 1–20',
            'subject.*' => 'ชื่อวิชาต้องไม่เกิน 150 ตัวอักษร',
        ]);

        return response()->json(['answer' => $assistant->answer($input)])->header('Cache-Control', 'private, no-store');
    }

    public function configure(Request $request, TeachingAssistant $assistant): JsonResponse
    {
        abort_unless($request->user()->isDistrict(), 403);
        $input = $request->validate([
            'key' => ['required', 'string', 'regex:/^[A-Za-z0-9._-]{20,256}$/D'],
            'model' => ['sometimes', 'required', 'string', Rule::in(TeachingAssistant::MODELS)],
        ], [
            'model.*' => 'กรุณาเลือกโมเดล Gemini ที่รองรับ',
            'key.*' => 'กรุณาตรวจสอบรูปแบบ API Key',
        ]);
        $model = $input['model'] ?? TeachingAssistant::DEFAULT_MODEL;
        $assistant->configure($input['key'], $model);

        return response()->json(['message' => 'ทดสอบและบันทึกคีย์ Gemini สำเร็จแล้ว', 'model' => $model])->header('Cache-Control', 'no-store');
    }
}
