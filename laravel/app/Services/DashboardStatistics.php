<?php

namespace App\Services;

use App\Models\TeachingRecord;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class DashboardStatistics
{
    private const GENERATION = 'sena:dashboard:statistics:v1';

    /**
     * @param  array<string, mixed>  $filters
     * @param  array{year: string, semester: string}  $activeTerm
     * @return array{summary: array<string, int>, availableWeeks: list<int>, olderRecordCount: int}
     */
    public function forDashboard(Builder $records, User $user, array $filters, array $activeTerm): array
    {
        $ttl = (int) config('cache.dashboard_seconds');
        if ($ttl < 1 || ! empty($filters['search'])) {
            return $this->compute($records, $user, $filters, $activeTerm);
        }

        ksort($filters);
        $key = rescue(static function () use ($user, $filters, $activeTerm): string {
            $generation = Cache::remember(self::GENERATION, 3600, static fn (): string => (string) Str::uuid());

            return self::GENERATION.':'.hash('sha256', serialize([
                $generation, $user->id, $user->role, $user->tambon, $filters, $activeTerm['year'], $activeTerm['semester'],
            ]));
        }, null, false);
        if ($key === null) {
            return $this->compute($records, $user, $filters, $activeTerm);
        }

        $cached = rescue(static fn () => Cache::get($key), null, false);
        if (is_array($cached)) {
            return $cached;
        }
        $summary = $this->compute($records, $user, $filters, $activeTerm);
        rescue(static fn () => Cache::put($key, $summary, $ttl), false, false);

        return $summary;
    }

    public static function invalidateAfterCommit(): void
    {
        if ((int) config('cache.dashboard_seconds') > 0) {
            DB::afterCommit(static function (): void {
                // A cache outage must never make a committed submission look like a failed write.
                rescue(static fn () => Cache::forget(self::GENERATION), false, false);
            });
        }
    }

    private function compute(Builder $records, User $user, array $filters, array $activeTerm): array
    {
        $availableWeeks = TeachingRecord::query()->visibleTo($user)
            ->when($filters['year'] ?? null, fn (Builder $q, $year) => $q->where('year', $year))
            ->when($filters['semester'] ?? null, fn (Builder $q, $semester) => $q->where('semester', $semester))
            ->select('week')->distinct()->orderBy('week')->pluck('week')->all();

        $olderPeriods = TeachingRecord::query()->visibleTo($user)->select('year', 'semester')->selectRaw('COUNT(*) AS records')
            ->groupBy('year', 'semester')->get()->filter(function ($period) use ($activeTerm): bool {
                return app(AcademicTermService::class)->normalize($period->semester.'/'.$period->year) !== null
                    && [(int) $period->year, (int) $period->semester] < [(int) $activeTerm['year'], (int) $activeTerm['semester']];
            });

        return [
            'summary' => $this->summary($records),
            'availableWeeks' => $availableWeeks,
            'olderRecordCount' => (int) $olderPeriods->sum('records'),
        ];
    }

    /** @return array<string, int> */
    private function summary(Builder $records): array
    {
        $periods = (clone $records)->select(['year', 'semester', 'week'])
            ->selectRaw('COUNT(*) AS record_count, SUM(total) AS total_students, SUM(present) AS total_present')
            ->groupBy('year', 'semester', 'week');
        $summary = DB::query()->fromSub($periods, 'visible_periods')->selectRaw(
            'COALESCE(SUM(record_count), 0) AS record_count, COUNT(*) AS week_count, COALESCE(SUM(total_students), 0) AS total_students, COALESCE(SUM(total_present), 0) AS total_present'
        )->first();

        $unique = $summary->record_count ? (clone $records)
            ->join('record_attendance as ra', 'ra.record_id', '=', 'records.id')
            ->where('ra.present', true)
            ->whereRaw("TRIM(ra.student_id) <> ''")
            ->distinct()->count(DB::raw('TRIM(ra.student_id)')) : 0;

        return [
            'record_count' => (int) $summary->record_count,
            'week_count' => (int) $summary->week_count,
            'total_students' => (int) $summary->total_students,
            'total_present' => (int) $summary->total_present,
            'unique_present_students' => $unique,
        ];
    }
}
