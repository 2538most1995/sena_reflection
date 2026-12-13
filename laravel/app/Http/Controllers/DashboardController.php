<?php

namespace App\Http\Controllers;

use App\Models\Tambon;
use App\Models\TeachingRecord;
use App\Services\ActiveAcademicTermService;
use App\Services\DashboardStatistics;
use App\Services\DraftService;
use App\Services\RecordImageAssets;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class DashboardController extends Controller
{
    public function __invoke(Request $request, ActiveAcademicTermService $activeTerms, DraftService $draftService, DashboardStatistics $statistics, RecordImageAssets $assets): Response
    {
        $filters = $request->validate([
            'year' => ['nullable', 'string', 'max:10'],
            'semester' => ['nullable', 'in:1,2,3'],
            'week' => ['nullable', 'integer', 'between:1,60'],
            'tambon' => ['nullable', 'string', 'max:20'],
            'search' => ['nullable', 'string', 'max:100'],
            'scope' => ['nullable', 'in:current,selected,all'],
        ]);

        $activeTerm = $activeTerms->resolve();
        if (($filters['scope'] ?? null) === 'all') {
            unset($filters['year'], $filters['semester']);
        } elseif (! $request->filled('year') && ! $request->filled('semester')) {
            $filters = [...$filters, 'year' => $activeTerm['year'], 'semester' => $activeTerm['semester'], 'scope' => 'current'];
        } else {
            $filters['scope'] = ($filters['year'] ?? null) === $activeTerm['year'] && ($filters['semester'] ?? null) === $activeTerm['semester'] && ($filters['scope'] ?? null) === 'current' ? 'current' : 'selected';
        }

        $user = $request->user();
        $base = TeachingRecord::query()->visibleTo($user);
        $this->applyFilters($base, $filters, $user->isDistrict());

        $stats = $statistics->forDashboard($base, $user, $filters, $activeTerm);

        $records = (clone $base)
            ->select(['id', 'weekly_submission_id', 'tambon', 'week', 'date', 'level', 'semester', 'year', 'subject', 'subject_code', 'class_group_code', 'class_name', 'total', 'present', 'created_by', 'created_at'])
            ->addSelect(['tambon_name' => Tambon::select('name')->whereColumn('tambons.id', 'records.tambon')])
            ->withCount('images')
            ->orderByDesc('date')
            ->orderByDesc('created_at')
            ->paginate(30, total: $stats['summary']['record_count'])
            ->appends(array_filter($filters, static fn ($value): bool => $value !== null && $value !== ''));

        $photos = $assets->weeklyReferences($base, $records);
        $records->through(function (TeachingRecord $record) use ($photos): array {
            $payload = $record->toArray();
            $payload['date'] = $record->date?->format('Y-m-d');
            $payload['tambon_relation'] = ['id' => $record->tambon, 'name' => $record->tambon_name];
            unset($payload['tambon_name']);
            if (isset($photos[$record->id])) {
                $payload['weekly_photos'] = array_values($photos[$record->id]);
            }

            return $payload;
        });

        $records->setCollection($records->getCollection()->values());

        // This list is intentionally not cached. It is small, while the legacy
        // application used the generic "tambons:list" key for a different shape.
        $tambonOptions = $user->isDistrict()
            ? Tambon::query()->orderBy('name')->get(['id', 'name'])
            : collect();

        $drafts = $draftService->activeSummaries($user, 6, $filters);

        return Inertia::render('dashboard', [
            'records' => $records,
            'summary' => $stats['summary'],
            'availableWeeks' => $stats['availableWeeks'],
            'tambonOptions' => $tambonOptions,
            'filters' => $filters,
            'activeTerm' => $activeTerm,
            'olderRecordCount' => $stats['olderRecordCount'],
            'drafts' => $drafts,
            'weeklyDefaults' => [
                'year' => $activeTerm['year'],
                'semester' => $activeTerm['semester'],
                'date' => now()->format('Y-m-d'),
            ],
        ]);
    }

    private function applyFilters(Builder $query, array $filters, bool $district): void
    {
        $query
            ->when($filters['year'] ?? null, fn (Builder $q, $value) => $q->where('year', $value))
            ->when($filters['semester'] ?? null, fn (Builder $q, $value) => $q->where('semester', $value))
            ->when($filters['week'] ?? null, fn (Builder $q, $value) => $q->where('week', $value))
            ->when($district && ($filters['tambon'] ?? null), fn (Builder $q) => $q->where('tambon', $filters['tambon']))
            ->when($filters['search'] ?? null, function (Builder $q, string $search) {
                $escaped = addcslashes($search, '%_\\');
                $q->where(fn (Builder $inner) => $inner
                    ->where('subject', 'like', "%{$escaped}%")
                    ->orWhere('subject_code', 'like', "{$escaped}%"));
            });
    }
}
