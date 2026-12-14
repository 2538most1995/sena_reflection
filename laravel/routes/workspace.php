<?php

use App\Http\Controllers\DraftImageController;
use App\Http\Controllers\DraftLifecycleController;
use App\Http\Controllers\RecordCreateController;
use App\Http\Controllers\TeachingAssistantController;
use App\Http\Controllers\TeachingCalendarController;
use App\Http\Controllers\TeachingDraftController;
use Illuminate\Support\Facades\Route;

Route::middleware('auth')->group(function (): void {
    Route::post('/teaching-assistant', [TeachingAssistantController::class, 'ask'])->middleware('throttle:teaching-ai')->name('teaching-assistant.ask');
    Route::post('/admin/teaching-assistant', [TeachingAssistantController::class, 'configure'])->middleware('throttle:teaching-ai')->name('teaching-assistant.configure');

    Route::get('/teaching-calendar', [TeachingCalendarController::class, 'show'])->name('teaching-calendar.show');
    Route::get('/admin/teaching-calendar/template/{format}', [TeachingCalendarController::class, 'template'])->whereIn('format', ['json', 'xlsx'])->name('teaching-calendar.template');
    Route::post('/admin/teaching-calendar', [TeachingCalendarController::class, 'upload'])->middleware('throttle:30,1')->name('teaching-calendar.upload');

    Route::get('/record-options/workspace', [RecordCreateController::class, 'options'])->name('record-options.workspace');

    Route::get('/teaching-drafts', [TeachingDraftController::class, 'index'])->name('teaching-drafts.index');
    Route::post('/teaching-drafts', [TeachingDraftController::class, 'store'])->name('teaching-drafts.store');
    Route::get('/teaching-drafts/manage', [DraftLifecycleController::class, 'index'])->name('teaching-drafts.manage');
    Route::post('/teaching-drafts/{teachingDraft}/pause', [DraftLifecycleController::class, 'pause'])->name('teaching-drafts.pause');
    Route::post('/teaching-drafts/{teachingDraft}/resume', [DraftLifecycleController::class, 'resume'])->name('teaching-drafts.resume');
    Route::get('/teaching-drafts/{teachingDraft}', [TeachingDraftController::class, 'show'])->name('teaching-drafts.show');
    Route::patch('/teaching-drafts/{teachingDraft}', [TeachingDraftController::class, 'update'])->name('teaching-drafts.update');
    Route::delete('/teaching-drafts/{teachingDraft}', [DraftLifecycleController::class, 'destroy'])->name('teaching-drafts.destroy');
    Route::post('/teaching-drafts/{teachingDraft}/preview', [TeachingDraftController::class, 'preview'])->middleware('throttle:document-previews')->name('teaching-drafts.preview');
    Route::post('/teaching-drafts/{teachingDraft}/finalize', [TeachingDraftController::class, 'finalize'])->name('teaching-drafts.finalize');

    Route::post('/teaching-drafts/{teachingDraft}/images', [DraftImageController::class, 'store'])->middleware('throttle:30,1')->name('teaching-drafts.images.store');
    Route::get('/teaching-drafts/{teachingDraft}/images/{draftImage}', [DraftImageController::class, 'show'])->name('teaching-drafts.images.show');
    Route::delete('/teaching-drafts/{teachingDraft}/images/{draftImage}', [DraftImageController::class, 'destroy'])->name('teaching-drafts.images.destroy');
    Route::patch('/teaching-drafts/{teachingDraft}/images/reorder', [DraftImageController::class, 'reorder'])->name('teaching-drafts.images.reorder');
});
