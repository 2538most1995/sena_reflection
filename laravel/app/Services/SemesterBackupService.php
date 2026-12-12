<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\QueryException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Throwable;
use ZipArchive;

class SemesterBackupService
{
    public const MAX_BYTES = 2 * 1024 * 1024 * 1024;

    private const MAX_DATA_BYTES = 64 * 1024 * 1024;

    // Reserve room for the signed file inventory and ZIP entry headers as well as data.json.
    private const MAX_ASSET_BYTES = self::MAX_BYTES - self::MAX_DATA_BYTES - SemesterBackupPresentation::MAX_BYTES - 8 * 1024 * 1024;

    private const TABLES = ['weekly_submissions', 'records', 'record_images', 'record_attendance', 'record_document_layouts', 'documents', 'document_assets', 'document_versions', 'record_revisions'];

    private const TABLE_LABELS = [
        'weekly_submissions' => 'บันทึกประจำสัปดาห์', 'records' => 'บันทึกหลังสอน',
        'record_images' => 'รูปกิจกรรม', 'record_attendance' => 'รายชื่อเข้าเรียน',
        'record_document_layouts' => 'รูปแบบเอกสาร', 'documents' => 'เอกสารจัดหน้า',
        'document_assets' => 'ไฟล์ประกอบเอกสาร', 'document_versions' => 'ประวัติเอกสาร',
        'record_revisions' => 'ฉบับย้อนหลังของบันทึก',
    ];

    private const JSON_COLUMNS = ['settings', 'content', 'class_groups', 'content_json', 'page_settings_json', 'objects_json', 'binding_snapshot', 'snapshot_json', 'snapshot'];

    public function index(int $page = 1): array
    {
        $periods = DB::table('records as period_records')->select('year', 'semester')->selectRaw('COUNT(*) AS records')->groupBy('year', 'semester');
        foreach (['record_attendance' => 'attendance', 'record_images' => 'images'] as $table => $alias) {
            $periods->selectSub(DB::table($table.' as child')->join('records as source', 'source.id', '=', 'child.record_id')->selectRaw('COUNT(*)')
                ->whereColumn('source.year', 'period_records.year')->whereColumn('source.semester', 'period_records.semester'), $alias);
        }
        $periods->selectSub(DB::table('teaching_drafts as draft')->selectRaw('COUNT(*)')->where('draft.status', 'active')->where(function (Builder $query): void {
            $query->where(fn (Builder $scope): Builder => $scope->whereColumn('draft.year', 'period_records.year')->whereColumn('draft.semester', 'period_records.semester'))
                ->orWhereExists(fn (Builder $source): Builder => $source->selectRaw('1')->from('records as source')->whereColumn('source.id', 'draft.source_record_id')->whereColumn('source.year', 'period_records.year')->whereColumn('source.semester', 'period_records.semester'));
        }), 'active_drafts');
        $semesters = $periods->orderByDesc('year')->orderByDesc('semester')->get()->map(static fn ($period): array => ['year' => (string) $period->year, 'semester' => (string) $period->semester,
            'records' => (int) $period->records, 'attendance' => (int) $period->attendance, 'images' => (int) $period->images, 'active_drafts' => (int) $period->active_drafts])->all();

        $uploadLimit = min(self::MAX_BYTES, UploadedFile::getMaxFilesize());
        $backups = DB::table('semester_backups')->orderByDesc('created_at')->orderByDesc('id')->paginate(30, ['*'], 'backup_page', $page);

        return ['semesters' => $semesters, 'backups' => $backups->getCollection()->map(fn ($backup): array => $this->resource($backup))->all(),
            'backupPagination' => ['page' => $backups->currentPage(), 'last_page' => $backups->lastPage(), 'total' => $backups->total(), 'per_page' => $backups->perPage()],
            'limits' => ['max_upload_mb' => round($uploadLimit / 1024 / 1024, 2), 'max_archive_mb' => self::MAX_BYTES / 1024 / 1024]];
    }

    public function preflight(string $year, string $semester): array
    {
        $tables = $this->capture($year, $semester);
        $inventory = $this->fileInventory($tables, false);

        return [
            'counts' => $this->counts($tables), 'available_files' => count($inventory['files']),
            'missing_files' => $inventory['missing_files'], 'total_bytes' => $inventory['total_bytes'],
            'fits_limit' => $inventory['total_bytes'] <= self::MAX_ASSET_BYTES && count($inventory['files']) <= 20000,
            'fingerprint' => $this->inventoryFingerprint($tables, $inventory),
        ];
    }

    public function create(User $user, string $year, string $semester, bool $allowMissing = false, ?string $expectedFingerprint = null): array
    {
        if (! class_exists(ZipArchive::class)) {
            $this->fail('เซิร์ฟเวอร์ยังไม่ได้เปิด PHP ZIP กรุณาเปิดส่วนขยายนี้ก่อนสำรองข้อมูล');
        }
        $id = (string) Str::uuid();
        $relative = 'semester-backups/'.$id.'.zip';
        $disk = Storage::disk('local');
        $disk->makeDirectory('semester-backups');
        try {
            $manifest = DB::transaction(function () use ($year, $semester, $relative, $allowMissing, $expectedFingerprint): array {
                $tables = $this->capture($year, $semester, true);
                if ($tables['records'] === []) {
                    $this->fail('ไม่พบบันทึกในภาคเรียนที่เลือก');
                }
                $inventory = $this->fileInventory($tables);
                if ($expectedFingerprint !== null && ! hash_equals($expectedFingerprint, $this->inventoryFingerprint($tables, $inventory))) {
                    $this->fail('ข้อมูลหรือรูปเปลี่ยนหลังตรวจรายการ กรุณาตรวจภาคเรียนอีกครั้งก่อนสำรอง');
                }
                $files = [];
                foreach ($inventory['files'] as $index => $file) {
                    $files[] = [...$file, 'entry' => SemesterBackupPresentation::imageEntry($index, $file['mime'])];
                }
                if ($inventory['missing_files'] !== [] && ! $allowMissing) {
                    $this->fail('พบรูปต้นฉบับที่สูญหาย กรุณาตรวจรายการและยืนยันสำรองเฉพาะไฟล์ที่ยังมีอยู่ โดยเก็บรายงานไฟล์ที่ขาดไว้ใน ZIP');
                }
                $data = $this->json($tables);
                if (strlen($data) > self::MAX_DATA_BYTES) {
                    $this->fail('ข้อมูลภาคเรียนมีขนาดเกิน 64 MB กรุณาแบ่งชุดข้อมูลก่อนสำรอง');
                }
                $presentation = app(SemesterBackupPresentation::class)->build($tables, $files, $inventory['missing_files'], $year, $semester);
                $readableFiles = [];
                foreach ($presentation as $entry => $contents) {
                    $readableFiles[] = ['entry' => $entry, 'size' => strlen($contents), 'sha256' => hash('sha256', $contents)];
                }
                $manifest = ['format' => 'sena-semester-backup', 'version' => 3, 'created_at' => now()->toIso8601String(),
                    'scope' => ['year' => $year, 'semester' => $semester], 'counts' => $this->counts($tables),
                    'data_sha256' => hash('sha256', $data), 'fingerprint' => $this->fingerprint($tables),
                    'files' => $files, 'missing_files' => $inventory['missing_files'], 'readable_files' => $readableFiles,
                    'legacy_scope' => ! preg_match('/^25[0-9]{2}$/D', $year) || ! in_array($semester, ['1', '2'], true),
                    'identities' => $this->identities($tables)];
                $manifest['signature'] = $this->signature($manifest);
                $zip = new ZipArchive;
                if ($zip->open(Storage::disk('local')->path($relative), ZipArchive::CREATE | ZipArchive::EXCL) !== true) {
                    $this->fail('สร้างไฟล์สำรองไม่สำเร็จ');
                }
                try {
                    $zip->addFromString('manifest.json', $this->json($manifest));
                    $zip->addFromString('data.json', $data);
                    foreach ($presentation as $entry => $contents) {
                        if (! $zip->addFromString($entry, $contents)) {
                            $this->fail('เขียนเอกสารภาษาไทยในชุดสำรองไม่สำเร็จ');
                        }
                    }
                    foreach ($files as $file) {
                        if (! $zip->addFile($this->physicalPath($file['disk'], $file['path']), $file['entry'])) {
                            $this->fail('อ่านรูปภาพเพื่อสำรองไม่สำเร็จ');
                        }
                        // JPEG/PNG/WebP are already compressed; storing avoids expensive recompression on small hosting.
                        $zip->setCompressionName($file['entry'], ZipArchive::CM_STORE);
                    }
                } finally {
                    if (! $zip->close()) {
                        $this->fail('บันทึกไฟล์ ZIP ไม่สำเร็จ');
                    }
                }

                return $manifest;
            });
            $this->read($disk->path($relative));
            $this->catalog($id, $user, $relative, $manifest, 'ready');

            return $this->resource($this->find($id));
        } catch (Throwable $exception) {
            $disk->delete($relative);
            throw $exception;
        }
    }

    public function import(User $user, UploadedFile $upload): array
    {
        $manifest = $this->read($upload->getRealPath())['manifest'];
        $id = (string) Str::uuid();
        $relative = 'semester-backups/'.$id.'.zip';
        if (! Storage::disk('local')->putFileAs('semester-backups', $upload, $id.'.zip')) {
            $this->fail('เก็บไฟล์ที่นำเข้าไม่สำเร็จ');
        }
        try {
            $this->catalog($id, $user, $relative, $manifest, 'imported');

            return $this->resource($this->find($id));
        } catch (Throwable $exception) {
            Storage::disk('local')->delete($relative);
            throw $exception;
        }
    }

    /** Chunk uploads are already inside private storage, so move instead of duplicating a large ZIP. */
    public function importStaged(User $user, string $path): array
    {
        $root = realpath(Storage::disk('local')->path('semester-backup-uploads'));
        $real = realpath($path);
        if ($root === false || $real === false || ! str_starts_with($real, $root.DIRECTORY_SEPARATOR) || is_link($path)) {
            $this->fail('ที่อยู่ไฟล์อัปโหลดไม่ถูกต้อง');
        }
        $manifest = $this->read($path)['manifest'];
        $id = (string) Str::uuid();
        $relative = 'semester-backups/'.$id.'.zip';
        Storage::disk('local')->makeDirectory('semester-backups');
        $target = Storage::disk('local')->path($relative);
        if (! rename($path, $target)) {
            $this->fail('ย้ายไฟล์สำรองที่อัปโหลดไม่สำเร็จ');
        }
        try {
            $this->catalog($id, $user, $relative, $manifest, 'imported');

            return $this->resource($this->find($id));
        } catch (Throwable $exception) {
            rename($target, $path);
            throw $exception;
        }
    }

    public function inspect(string $id): array
    {
        $backup = $this->find($id);
        $bundle = $this->verified($backup);
        $closeoutBlockers = $this->archiveBlockers($backup, $bundle['tables'], $bundle['manifest']['files'], null, $bundle['manifest']['missing_files'] ?? [], true);
        $draftReview = $this->draftReview($backup, $bundle['tables']);
        $blockers = $closeoutBlockers;
        if ($draftReview['count'] > 0) {
            $blockers[] = 'ยังมีฉบับร่างที่กำลังใช้งาน ให้เจ้าของพักร่าง หรือเลือกพักร่างพร้อมล้างภาคเรียนโดยเก็บงานส่วนตัวไว้';
        }
        $conflicts = $this->restoreConflicts($bundle['tables'], $bundle['manifest']);

        $storage = $backup->status === 'archived'
            ? app(SemesterBackupStorageService::class)->inspect($this->storageFiles($bundle), fn (string $disk, string $path): string => $this->physicalPath($disk, $path))
            : null;

        $alreadyArchived = $backup->status === 'archived' && ! DB::table('records')->whereIn('id', array_column($bundle['tables']['records'], 'id'))->exists();

        return ['backup' => $this->resource($backup), 'can_archive' => $blockers === [], 'can_restore' => $conflicts === [], 'blockers' => $blockers, 'conflicts' => $conflicts,
            'can_closeout' => $alreadyArchived || $closeoutBlockers === [], 'closeout_blockers' => $alreadyArchived ? [] : $closeoutBlockers, 'draft_review' => $draftReview,
            'missing_files' => $bundle['manifest']['missing_files'] ?? [], 'storage' => $storage];
    }

    /** Releasing originals is a separate, explicit step after a verified downloaded archive. */
    public function releaseFiles(string $id): array
    {
        return $this->withStorageLock(fn (): array => $this->releaseFilesLocked($id));
    }

    private function releaseFilesLocked(string $id): array
    {
        return DB::transaction(function () use ($id): array {
            $backup = $this->find($id, true);
            if ($backup->status !== 'archived' || $backup->downloaded_at === null) {
                $this->fail('ต้องดาวน์โหลด ZIP และเก็บภาคเรียนออกจากระบบก่อนคืนพื้นที่รูปต้นฉบับ');
            }
            $bundle = $this->verified($backup);
            if (DB::table('records')->whereIn('id', array_column($bundle['tables']['records'], 'id'))->exists()) {
                $this->fail('มีบันทึกในชุดนี้กลับมาใช้งานแล้ว จึงยังคืนพื้นที่ไม่ได้');
            }

            return app(SemesterBackupStorageService::class)->release($this->storageFiles($bundle), fn (string $disk, string $path): string => $this->physicalPath($disk, $path));
        }, 3);
    }

    /** Close a downloaded backup, retaining private work; optionally offload the server ZIP after cleanup. */
    public function closeout(string $id, ?string $pauseDraftFingerprint = null, bool $offloadZip = false): array
    {
        $result = $this->withStorageLock(function () use ($id, $pauseDraftFingerprint): array {
            $paused = 0;
            $entry = $this->find($id);
            if ($entry->downloaded_at === null) {
                $this->fail('กรุณาดาวน์โหลด ZIP ให้เสร็จและเก็บไว้นอกเซิร์ฟเวอร์ก่อนล้างข้อมูล');
            }
            if ($entry->status !== 'archived') {
                $paused = $this->archiveRecords($id, $pauseDraftFingerprint);
            } else {
                $bundle = $this->verified($entry);
                if (DB::table('records')->whereIn('id', array_column($bundle['tables']['records'], 'id'))->exists()) {
                    $this->fail('มีข้อมูลในชุดนี้ถูกนำกลับแล้ว กรุณาสำรองฉบับล่าสุดก่อนล้างข้อมูล');
                }
            }
            $backup = $this->resource($this->find($id));
            try {
                $storage = $this->releaseFilesLocked($id);

                return ['backup' => $backup, 'paused_drafts' => $paused, 'storage' => $storage, 'cleanup_error' => null];
            } catch (Throwable $exception) {
                report($exception);

                // Records remain recoverable from the ZIP. Retrying closeout only retries safe file cleanup.
                return ['backup' => $backup, 'paused_drafts' => $paused, 'storage' => null,
                    'cleanup_error' => 'นำบันทึกออกจากระบบแล้ว แต่คืนพื้นที่รูปยังไม่สำเร็จ กรุณากดตรวจและคืนพื้นที่รูปเพื่อตรวจสาเหตุและลองใหม่ ZIP และร่างที่พักไว้ยังอยู่ครบ'];
            }
        });

        $result['server_zip_removed'] = false;
        $result['offload_error'] = null;
        if ($offloadZip && $result['cleanup_error'] === null && ($result['storage']['failed_count'] ?? 0) === 0) {
            try {
                // Acquire the shared lock again through offload(), after cleanup has released it.
                $result['backup'] = $this->offload($id);
                $result['server_zip_removed'] = true;
            } catch (Throwable $exception) {
                report($exception);
                $result['offload_error'] = 'ล้างบันทึกและคืนพื้นที่รูปแล้ว แต่ ZIP สำเนาบนเซิร์ฟเวอร์ยังอยู่ กรุณากดลบ ZIP บนเซิร์ฟเวอร์เพื่อลองใหม่';
            }
        }

        return $result;
    }

    /** Keep the catalog as an offline reminder; importing the downloaded ZIP restores access. */
    public function offload(string $id): array
    {
        return $this->withStorageLock(function () use ($id): array {
            DB::transaction(function () use ($id): void {
                $backup = $this->find($id, true);
                if ($backup->downloaded_at === null) {
                    $this->fail('ต้องดาวน์โหลดและเก็บ ZIP ไว้นอกเซิร์ฟเวอร์ก่อนลบสำเนาบนเซิร์ฟเวอร์');
                }
                if ($backup->status === 'offline') {
                    return;
                }
                $this->verified($backup);
                if (! Storage::disk('local')->delete($backup->storage_path)) {
                    $this->fail('ลบ ZIP บนเซิร์ฟเวอร์ไม่สำเร็จ ข้อมูลต้นฉบับยังอยู่');
                }
                DB::table('semester_backups')->where('id', $id)->update(['status' => 'offline', 'updated_at' => now()]);
            });

            return $this->resource($this->find($id));
        });
    }

    public function archive(string $id): array
    {
        $this->archiveRecords($id);

        return $this->resource($this->find($id));
    }

    private function archiveRecords(string $id, ?string $pauseDraftFingerprint = null): int
    {
        return DB::transaction(function () use ($id, $pauseDraftFingerprint): int {
            $backup = $this->find($id, true);
            $bundle = $this->verified($backup);
            $tables = $bundle['tables'];
            $current = $this->capture($backup->year, $backup->semester, true);
            $drafts = $this->activeDrafts($backup->year, $backup->semester, array_column($tables['records'], 'id'))->orderBy('id')->lockForUpdate()->get();
            $paused = 0;
            if ($pauseDraftFingerprint !== null) {
                if (! hash_equals($this->draftFingerprint($drafts->all()), $pauseDraftFingerprint)) {
                    $this->fail('ร่างเปลี่ยนหลังตรวจรายการ กรุณาตรวจและยืนยันพักร่างอีกครั้ง');
                }
                $paused = $drafts->count();
                foreach ($drafts as $draft) {
                    DB::table('teaching_drafts')->where('id', $draft->id)->where('status', 'active')->where('lock_version', $draft->lock_version)
                        ->update(['status' => 'paused', 'lock_version' => DB::raw('lock_version + 1'), 'updated_at' => now()]);
                }
            }
            $blockers = $this->archiveBlockers($backup, $tables, $bundle['manifest']['files'], $current, $bundle['manifest']['missing_files'] ?? []);
            if ($blockers !== []) {
                $this->fail(implode(' ', $blockers));
            }
            foreach (array_reverse(self::TABLES) as $table) {
                $key = $table === 'record_document_layouts' ? 'record_id' : 'id';
                foreach (array_chunk(array_column($tables[$table], $key), 500) as $ids) {
                    if ($table === 'weekly_submissions' && DB::table('records')->whereIn('weekly_submission_id', $ids)->exists()) {
                        $this->fail('มีบันทึกใหม่อ้างถึงชุดส่งงานนี้ระหว่างเก็บภาคเรียน กรุณาสำรองใหม่');
                    }
                    $query = DB::table($table)->whereIn($key, $ids);
                    if (str_starts_with($table, 'record_')) {
                        $query->whereIn('record_id', array_column($tables['records'], 'id'));
                    }
                    $query->delete();
                }
            }
            DB::table('semester_backups')->where('id', $id)->update(['status' => 'archived', 'archived_at' => now(), 'updated_at' => now()]);
            DashboardStatistics::invalidateAfterCommit();

            return $paused;
        }, 3);
    }

    public function restore(string $id): array
    {
        return $this->withStorageLock(fn (): array => $this->restoreLocked($id));
    }

    private function withStorageLock(\Closure $operation): array
    {
        $disk = Storage::disk('local');
        $disk->makeDirectory('semester-backups');
        $lock = @fopen($disk->path('semester-backups/.restore.lock'), 'c+b');
        if ($lock === false) {
            $this->fail('เปิดพื้นที่ล็อกการนำกลับไม่สำเร็จ กรุณาตรวจสิทธิ์ private storage');
        }
        if (! flock($lock, LOCK_EX | LOCK_NB)) {
            fclose($lock);
            $this->fail('มีการนำข้อมูลกลับที่กำลังทำงานอยู่ กรุณารอให้เสร็จก่อนลองใหม่');
        }
        try {
            return $operation();
        } finally {
            flock($lock, LOCK_UN);
            fclose($lock);
        }
    }

    private function restoreLocked(string $id): array
    {
        $written = [];
        try {
            DB::transaction(function () use ($id, &$written): void {
                $backup = $this->find($id, true);
                $bundle = $this->verified($backup);
                $conflicts = $this->restoreConflicts($bundle['tables'], $bundle['manifest']);
                if ($conflicts !== []) {
                    $this->fail(implode(' ', $conflicts));
                }
                $zip = new ZipArchive;
                $zip->open(Storage::disk('local')->path($backup->storage_path));
                try {
                    foreach ($bundle['manifest']['files'] as $file) {
                        $target = $this->physicalPath($file['disk'], $file['path']);
                        if (is_file($target)) {
                            if (! hash_equals($file['sha256'], hash_file('sha256', $target))) {
                                $this->fail('มีไฟล์เดิมชื่อเดียวกันแต่เนื้อหาต่างกัน จึงนำเข้าทับไม่ได้');
                            }

                            continue;
                        }
                        $directory = dirname($target);
                        if (! is_dir($directory) && ! mkdir($directory, 0750, true) && ! is_dir($directory)) {
                            $this->fail('สร้างโฟลเดอร์รูปภาพไม่สำเร็จ');
                        }
                        $stream = $zip->getStream($file['entry']);
                        $output = @fopen($target, 'x+b');
                        if ($stream === false || $output === false) {
                            if (is_resource($stream)) {
                                fclose($stream);
                            }
                            $this->fail('สร้างไฟล์รูปภาพไม่สำเร็จ');
                        }
                        $written[] = $target;
                        try {
                            $copied = stream_copy_to_stream($stream, $output);
                        } finally {
                            fclose($stream);
                            fclose($output);
                        }
                        if ($copied !== $file['size'] || ! hash_equals($file['sha256'], hash_file('sha256', $target))) {
                            $this->fail('ตรวจสอบรูปภาพที่กู้คืนไม่ผ่าน');
                        }
                    }
                } finally {
                    $zip->close();
                }
                $mysql = in_array(DB::connection()->getDriverName(), ['mysql', 'mariadb'], true);
                $mode = $mysql ? (string) DB::selectOne('SELECT @@SESSION.sql_mode AS mode')->mode : null;
                try {
                    if ($mysql) {
                        DB::statement('SET SESSION sql_mode = ?', [implode(',', array_unique([...array_filter(explode(',', $mode)), 'NO_AUTO_VALUE_ON_ZERO']))]);
                    }
                    foreach (self::TABLES as $table) {
                        foreach (array_chunk($bundle['tables'][$table], 100) as $rows) {
                            DB::table($table)->insert($rows);
                        }
                    }
                } finally {
                    if ($mysql) {
                        DB::statement('SET SESSION sql_mode = ?', [$mode]);
                    }
                }
                DB::table('semester_backups')->where('id', $id)->update(['status' => 'restored', 'restored_at' => now(), 'updated_at' => now()]);
                DashboardStatistics::invalidateAfterCommit();
            });
        } catch (Throwable $exception) {
            foreach ($written as $path) {
                @unlink($path);
            }
            if ($exception instanceof QueryException && in_array((string) $exception->getCode(), ['23000', '23505'], true)) {
                $this->fail('มีข้อมูลที่ขัดแย้งเกิดขึ้นระหว่างนำกลับ ระบบยกเลิกการนำกลับทั้งหมดโดยไม่เขียนทับข้อมูลเดิม กรุณาตรวจสอบอีกครั้ง');
            }
            throw $exception;
        }

        return $this->resource($this->find($id));
    }

    public function downloadPath(string $id): string
    {
        $backup = $this->find($id);
        $this->verified($backup);
        DB::table('semester_backups')->where('id', $id)->update(['downloaded_at' => now(), 'updated_at' => now()]);

        return Storage::disk('local')->path($backup->storage_path);
    }

    public function find(string $id, bool $lock = false): object
    {
        $query = DB::table('semester_backups')->where('id', $id);
        $backup = ($lock ? $query->lockForUpdate() : $query)->first();
        abort_unless($backup, 404);

        return $backup;
    }

    private function capture(string $year, string $semester, bool $lock = false): array
    {
        $fetch = function (Builder $query, string $key = 'id') use ($lock): array {
            $query->orderBy($key);

            $rows = ($lock ? $query->lockForUpdate() : $query)->get()->map(static fn ($row): array => (array) $row)->all();
            usort($rows, fn (array $left, array $right): int => strcmp($this->json($left), $this->json($right)));

            return $rows;
        };
        $tables = [];
        $tables['weekly_submissions'] = $fetch(DB::table('weekly_submissions')->where('year', $year)->where('semester', $semester));
        $tables['records'] = $fetch(DB::table('records')->where('year', $year)->where('semester', $semester));
        $ids = array_column($tables['records'], 'id');
        foreach (['record_images', 'record_attendance', 'record_document_layouts', 'record_revisions'] as $table) {
            $tables[$table] = $fetch(DB::table($table)->whereIn('record_id', $ids), $table === 'record_document_layouts' ? 'record_id' : 'id');
        }
        $documentIds = [];
        foreach ($tables['record_revisions'] as $revision) {
            $snapshot = json_decode($revision['snapshot'], true, 512, JSON_THROW_ON_ERROR);
            if (isset($snapshot['advanced_document']['id'])) {
                $documentIds[] = $snapshot['advanced_document']['id'];
            }
        }
        $tables['documents'] = $fetch(DB::table('documents')->where(function (Builder $query) use ($ids, $documentIds): void {
            $query->whereIn('binding_key', array_map(static fn ($id): string => 'record:'.$id, $ids))->orWhereIn('id', $documentIds);
        }));
        foreach ($tables['documents'] as $document) {
            $binding = json_decode($document['binding_snapshot'] ?? 'null', true);
            if (($binding['kind'] ?? '') !== 'record' || ! in_array($binding['record_id'] ?? '', $ids, true)) {
                $this->fail('ประวัติเอกสารอ้างถึงเอกสารส่วนตัวหรือข้อมูลนอกภาคเรียน กรุณาตรวจสอบก่อนสำรอง');
            }
        }
        $documentIds = array_column($tables['documents'], 'id');
        foreach (['document_assets', 'document_versions'] as $table) {
            $tables[$table] = $fetch(DB::table($table)->whereIn('document_id', $documentIds));
        }
        $submissionIds = array_column($tables['weekly_submissions'], 'id');
        if (DB::table('records')->whereIn('weekly_submission_id', $submissionIds)->whereNotIn('id', $ids)->exists()) {
            $this->fail('การส่งบันทึกบางชุดอ้างถึงข้อมูลนอกภาคเรียน ต้องแก้ข้อมูลให้สอดคล้องกันก่อนสำรอง');
        }
        $this->validateRelations($tables);

        return array_replace(array_fill_keys(self::TABLES, []), $tables);
    }

    private function assetPaths(array $tables): array
    {
        $paths = [];
        $addImage = function (string $stored) use (&$paths): void {
            $path = RecordImageAssets::normalizeStoredPath($stored);
            if ($path === null || (! str_starts_with($path, 'storage/') && ! str_starts_with($path, 'uploads/'))) {
                $this->fail('พบที่อยู่รูปภาพที่ไม่รองรับในชุดข้อมูลสำรอง');
            }
            $disk = str_starts_with($path, 'storage/') ? 'public' : 'legacy';
            $relative = $disk === 'public' ? substr($path, 8) : $path;
            $paths[$disk.':'.$relative] = ['disk' => $disk, 'path' => $relative];
        };
        foreach ($tables['record_images'] as $image) {
            $addImage($image['file_path']);
        }
        foreach ($tables['record_revisions'] as $revision) {
            $snapshot = json_decode($revision['snapshot'], true, 512, JSON_THROW_ON_ERROR);
            foreach ($snapshot['images'] ?? [] as $image) {
                $addImage($image['file_path']);
            }
        }
        foreach ($tables['document_assets'] as $asset) {
            if (! str_starts_with($asset['storage_path'], 'documents/'.$asset['document_id'].'/')) {
                $this->fail('ที่อยู่ไฟล์เอกสารไม่ตรงกับเจ้าของ');
            }
            $paths['local:'.$asset['storage_path']] = ['disk' => 'local', 'path' => $asset['storage_path']];
        }
        ksort($paths);

        return array_values($paths);
    }

    private function fileInventory(array $tables, bool $enforceLimits = true): array
    {
        $files = [];
        $missing = [];
        $bytes = 0;
        foreach ($this->assetPaths($tables) as $file) {
            $path = $this->physicalPath($file['disk'], $file['path']);
            if (! file_exists($path)) {
                $missing[] = [...$file, 'reason' => 'missing'];

                continue;
            }
            if (! is_file($path) || ! is_readable($path)) {
                $this->fail('อ่านไฟล์ต้นฉบับไม่ได้ กรุณาตรวจสิทธิ์ไฟล์ก่อนสำรอง');
            }
            $size = filesize($path);
            $mime = (new \finfo(FILEINFO_MIME_TYPE))->file($path);
            if ($size > 20 * 1024 * 1024 || ! in_array($mime, ['image/jpeg', 'image/png', 'image/webp', 'image/gif'], true)) {
                $this->fail('รูปภาพไม่รองรับหรือมีขนาดเกิน 20 MB');
            }
            $bytes += $size;
            if ($enforceLimits && ($bytes > self::MAX_ASSET_BYTES || count($files) >= 20000)) {
                $this->fail('ชุดสำรองมีขนาดเกินขีดจำกัด 2 GB หรือมีไฟล์เกิน 20,000 ไฟล์');
            }
            $files[] = [...$file, 'entry' => 'files/'.count($files), 'size' => $size, 'sha256' => hash_file('sha256', $path), 'mime' => $mime];
        }

        return ['files' => $files, 'missing_files' => $missing, 'total_bytes' => $bytes];
    }

    /** No ZIP extraction: member names are never used as filesystem destinations. */
    private function read(string $path): array
    {
        if (! class_exists(ZipArchive::class) || ! is_file($path) || filesize($path) > self::MAX_BYTES) {
            $this->fail('ไม่รองรับไฟล์สำรองนี้ หรือไฟล์ใหญ่เกิน 2 GB');
        }
        $zip = new ZipArchive;
        if ($zip->open($path, ZipArchive::RDONLY) !== true) {
            $this->fail('เปิดไฟล์ ZIP สำรองไม่ได้');
        }
        try {
            if ($zip->numFiles > 20002 + count(SemesterBackupPresentation::ENTRIES)) {
                $this->fail('จำนวนไฟล์ในชุดสำรองมากเกินกำหนด');
            }
            $seen = [];
            $total = 0;
            for ($index = 0; $index < $zip->numFiles; $index++) {
                $stat = $zip->statIndex($index);
                $name = $stat['name'];
                if (isset($seen[$name]) || ! preg_match('~^(manifest\.json|data\.json|files/[0-9]+|images/[0-9]{6}\.(jpg|png|webp|gif)|index\.html|README-TH\.txt|records\.csv|attendance\.csv|missing-files\.csv)$~D', $name)
                    || $stat['size'] > self::MAX_DATA_BYTES || ($name === 'manifest.json' && $stat['size'] > 4 * 1024 * 1024)
                    || ($stat['encryption_method'] ?? 0) !== 0) {
                    $this->fail('รายการไฟล์ใน ZIP ไม่ถูกต้อง');
                }
                $seen[$name] = true;
                $total += $stat['size'];
                if ($total > self::MAX_BYTES) {
                    $this->fail('ขนาดข้อมูลเมื่อคลาย ZIP เกิน 2 GB');
                }
            }
            $manifestBytes = $zip->getFromName('manifest.json');
            $data = $zip->getFromName('data.json');
            if ($manifestBytes === false || strlen($manifestBytes) > 4 * 1024 * 1024 || $data === false || strlen($data) > self::MAX_DATA_BYTES) {
                $this->fail('ไฟล์สำรองไม่มี manifest หรือข้อมูลที่สมบูรณ์');
            }
            $manifest = json_decode($manifestBytes, true, 512, JSON_THROW_ON_ERROR);
            if (! is_array($manifest) || array_is_list($manifest)) {
                $this->fail('โครงสร้าง manifest ของไฟล์สำรองไม่ถูกต้อง');
            }
            $signature = $manifest['signature'] ?? '';
            unset($manifest['signature']);
            if (($manifest['format'] ?? '') !== 'sena-semester-backup' || ! in_array($manifest['version'] ?? 0, [1, 2, 3], true)
                || ! is_string($signature) || ! hash_equals($this->signature($manifest), $signature)) {
                $this->fail('ไฟล์สำรองไม่ใช่ของระบบนี้ ลายเซ็นไม่ถูกต้อง หรือ APP_KEY ต่างจากระบบที่สร้างไฟล์');
            }
            $manifest['signature'] = $signature;
            if (! hash_equals($manifest['data_sha256'] ?? '', hash('sha256', $data))) {
                $this->fail('ข้อมูลสำรองเสียหาย: checksum ไม่ตรง');
            }
            $tables = json_decode($data, true, 512, JSON_THROW_ON_ERROR);
            $this->validateTables($tables, $manifest);
            $readableFiles = $manifest['readable_files'] ?? [];
            if (! is_array($manifest['files'] ?? null) || ! array_is_list($manifest['files']) || count($manifest['files']) > 20000
                || ! is_array($readableFiles) || ! array_is_list($readableFiles)
                || (($manifest['version'] < 3) && $readableFiles !== [])) {
                $this->fail('รายการไฟล์ใน manifest ไม่ถูกต้อง');
            }
            if (count($seen) !== count($manifest['files']) + count($readableFiles) + 2) {
                $this->fail('จำนวนไฟล์สำรองไม่ตรงกับ manifest');
            }
            $targets = [];
            $claimed = ['manifest.json' => true, 'data.json' => true];
            foreach ($manifest['files'] as $file) {
                $this->physicalPath($file['disk'], $file['path']);
                $target = $file['disk'].':'.$file['path'];
                $entryPattern = $manifest['version'] === 3 ? '~^images/[0-9]{6}\.(jpg|png|webp|gif)$~D' : '~^files/[0-9]+$~D';
                if (isset($targets[$target]) || isset($claimed[$file['entry']]) || ! isset($seen[$file['entry']]) || ! preg_match($entryPattern, $file['entry'])) {
                    $this->fail('ไฟล์รูปภาพในชุดสำรองซ้ำหรือขาดหาย');
                }
                $claimed[$file['entry']] = true;
                $targets[$target] = true;
                $stream = $zip->getStream($file['entry']);
                if ($stream === false) {
                    $this->fail('อ่านไฟล์รูปภาพใน ZIP ไม่ได้');
                }
                $hash = hash_init('sha256');
                $size = hash_update_stream($hash, $stream);
                fclose($stream);
                if ($size !== $file['size'] || ! hash_equals($file['sha256'], hash_final($hash))) {
                    $this->fail('รูปภาพสำรองเสียหาย: checksum ไม่ตรง');
                }
            }
            $readableEntries = [];
            $readableBytes = 0;
            foreach ($readableFiles as $file) {
                if (! is_string($file['entry'] ?? null) || ! in_array($file['entry'], SemesterBackupPresentation::ENTRIES, true)
                    || isset($claimed[$file['entry']]) || ! isset($seen[$file['entry']])
                    || ! is_int($file['size'] ?? null) || $file['size'] < 0 || $file['size'] > SemesterBackupPresentation::MAX_BYTES
                    || ! is_string($file['sha256'] ?? null) || ! preg_match('/^[a-f0-9]{64}$/D', $file['sha256'])) {
                    $this->fail('เอกสารภาษาไทยในชุดสำรองไม่ถูกต้อง');
                }
                $contents = $zip->getFromName($file['entry']);
                if ($contents === false || strlen($contents) !== $file['size'] || ! hash_equals($file['sha256'], hash('sha256', $contents))) {
                    $this->fail('เอกสารภาษาไทยในชุดสำรองเสียหาย: checksum ไม่ตรง');
                }
                $readableBytes += strlen($contents);
                if ($readableBytes > SemesterBackupPresentation::MAX_BYTES) {
                    $this->fail('เอกสารสำหรับเปิดอ่านมีขนาดเกินขีดจำกัด');
                }
                $claimed[$file['entry']] = true;
                $readableEntries[] = $file['entry'];
            }
            if ($manifest['version'] === 3) {
                sort($readableEntries);
                $expectedReadable = SemesterBackupPresentation::ENTRIES;
                sort($expectedReadable);
                if ($readableEntries !== $expectedReadable) {
                    $this->fail('เอกสารสำหรับเปิดอ่านในชุดสำรองไม่ครบ');
                }
            }
            if (array_diff_key($seen, $claimed) !== []) {
                $this->fail('มีไฟล์ที่ไม่ได้ระบุใน manifest');
            }
            foreach ($manifest['missing_files'] ?? [] as $file) {
                if (($manifest['version'] ?? 1) < 2 || ($file['reason'] ?? '') !== 'missing') {
                    $this->fail('รายงานไฟล์ต้นฉบับที่ขาดไม่ถูกต้อง');
                }
                $this->physicalPath($file['disk'], $file['path']);
                $target = $file['disk'].':'.$file['path'];
                if (isset($targets[$target])) {
                    $this->fail('รายงานไฟล์ต้นฉบับซ้ำกับไฟล์สำรอง');
                }
                $targets[$target] = true;
            }
            $expectedTargets = array_map(static fn (array $file): string => $file['disk'].':'.$file['path'], $this->assetPaths($tables));
            $actualTargets = array_keys($targets);
            sort($expectedTargets);
            sort($actualTargets);
            if ($expectedTargets !== $actualTargets) {
                $this->fail('ไฟล์สำรองและรายงานไฟล์ที่ขาดไม่ครอบคลุมรูปทั้งหมดในข้อมูล');
            }

            return compact('manifest', 'tables');
        } catch (\JsonException|\TypeError $exception) {
            $this->fail('โครงสร้างไฟล์สำรองไม่ถูกต้อง');
        } finally {
            $zip->close();
        }
    }

    private function validateTables(array $tables, array $manifest): void
    {
        if (array_diff(self::TABLES, array_keys($tables)) !== [] || array_diff(array_keys($tables), self::TABLES) !== []
            || ! $this->validBackupScope($manifest)) {
            $this->fail('ตารางหรือภาคเรียนในไฟล์สำรองไม่ถูกต้อง');
        }
        foreach (self::TABLES as $table) {
            $columns = Schema::getColumnListing($table);
            foreach ($tables[$table] as $row) {
                $optionalLegacyColumns = $table === 'records' ? ['class_groups'] : [];
                if (! is_array($row) || array_diff(array_keys($row), $columns) !== [] || array_diff($columns, array_keys($row), $optionalLegacyColumns) !== []) {
                    $this->fail('โครงสร้างฐานข้อมูลไม่ตรงกับไฟล์สำรอง กรุณาอัปเดตระบบให้เป็นรุ่นเดียวกัน');
                }
                foreach ($row as $key => $value) {
                    if (! is_scalar($value) && $value !== null) {
                        $this->fail('ค่าข้อมูลในตารางไม่ถูกต้อง');
                    }
                    if (in_array($key, self::JSON_COLUMNS, true) && $value !== null) {
                        json_decode($value, true, 512, JSON_THROW_ON_ERROR);
                    }
                }
            }
        }
        $recordIds = array_column($tables['records'], 'id');
        $documentIds = array_column($tables['documents'], 'id');
        foreach (['records', 'weekly_submissions'] as $table) {
            foreach ($tables[$table] as $row) {
                if ((string) $row['year'] !== $manifest['scope']['year'] || (string) $row['semester'] !== $manifest['scope']['semester']) {
                    $this->fail('ข้อมูลมีรายการนอกภาคเรียนที่ระบุ');
                }
            }
        }
        foreach (['record_images', 'record_attendance', 'record_document_layouts', 'record_revisions'] as $table) {
            foreach ($tables[$table] as $row) {
                if (! in_array($row['record_id'], $recordIds, true)) {
                    $this->fail('ข้อมูลลูกอ้างถึงบันทึกนอกชุดสำรอง');
                }
            }
        }
        foreach (['document_assets', 'document_versions'] as $table) {
            foreach ($tables[$table] as $row) {
                if (! in_array($row['document_id'], $documentIds, true)) {
                    $this->fail('ไฟล์หรือประวัติเอกสารอ้างถึงเอกสารนอกชุดสำรอง');
                }
            }
        }
        foreach ($tables['documents'] as $document) {
            $binding = json_decode($document['binding_snapshot'] ?? 'null', true);
            if (($binding['kind'] ?? '') !== 'record' || ! in_array($binding['record_id'] ?? '', $recordIds, true)
                || ($document['binding_key'] !== null && $document['binding_key'] !== 'record:'.$binding['record_id'])) {
                $this->fail('เอกสารในชุดสำรองไม่ได้ผูกกับบันทึกในภาคเรียน');
            }
        }
        $this->validateRelations($tables);
        if (! hash_equals($manifest['fingerprint'], $this->fingerprint($tables)) || $manifest['counts'] !== $this->counts($tables)) {
            $this->fail('จำนวนหรือรหัสตรวจสอบข้อมูลไม่ตรงกับ manifest');
        }
    }

    private function validBackupScope(array $manifest): bool
    {
        $year = $manifest['scope']['year'] ?? null;
        $semester = $manifest['scope']['semester'] ?? null;
        if (! is_string($year) || ! is_string($semester)) {
            return false;
        }
        if (($manifest['version'] ?? 1) === 1) {
            return (bool) preg_match('/^[0-9]{4}$/D', $year) && in_array($semester, ['1', '2'], true);
        }
        if (($manifest['legacy_scope'] ?? false) === true) {
            return (bool) preg_match('~^[0-9/]{1,10}$~D', $year) && (bool) preg_match('~^[0-9/]{1,10}$~D', $semester);
        }

        return (bool) preg_match('/^25[0-9]{2}$/D', $year) && in_array($semester, ['1', '2'], true);
    }

    private function inventoryFingerprint(array $tables, array $inventory): string
    {
        return hash('sha256', $this->fingerprint($tables).$this->json($inventory));
    }

    /** ZIP member names changed in v3; original paths and bytes must still match exactly. */
    private function sameFileInventory(array $archived, array $current): bool
    {
        $withoutEntries = static fn (array $files): array => array_map(static function (array $file): array {
            unset($file['entry']);

            return $file;
        }, $files);

        return $withoutEntries($archived) === $withoutEntries($current);
    }

    private function storageFiles(array $bundle): array
    {
        $aliases = [];
        foreach ($bundle['tables']['document_assets'] as $asset) {
            $key = 'local:'.$asset['storage_path'];
            $aliases[$key]['asset_ids'][] = (string) $asset['id'];
            $aliases[$key]['urls'][] = '/api/documents/'.$asset['document_id'].'/assets/'.$asset['id'];
        }
        $addImage = function (array $image, string $recordId) use (&$aliases): void {
            $normalized = RecordImageAssets::normalizeStoredPath($image['file_path']);
            $key = str_starts_with($normalized ?? '', 'storage/') ? 'public:'.substr($normalized, 8) : 'legacy:'.$normalized;
            $assetKey = hash('sha256', json_encode([$recordId, (string) $image['id'], (string) $image['file_path']], JSON_THROW_ON_ERROR));
            $aliases[$key]['urls'][] = '/records/'.$recordId.'/image-files/'.$assetKey;
            $aliases[$key]['urls'][] = '/records/'.$recordId.'/images/'.$image['id'];
        };
        foreach ($bundle['tables']['record_images'] as $image) {
            $addImage($image, (string) $image['record_id']);
        }
        foreach ($bundle['tables']['record_revisions'] as $revision) {
            $snapshot = json_decode($revision['snapshot'], true, 512, JSON_THROW_ON_ERROR);
            foreach ($snapshot['images'] ?? [] as $image) {
                $addImage($image, (string) $revision['record_id']);
            }
        }

        return array_map(static fn (array $file): array => [...$file,
            'asset_ids' => array_values(array_unique($aliases[$file['disk'].':'.$file['path']]['asset_ids'] ?? [])),
            'urls' => array_values(array_unique($aliases[$file['disk'].':'.$file['path']]['urls'] ?? [])),
        ], $bundle['manifest']['files']);
    }

    private function validateRelations(array $tables): void
    {
        $submissionIds = array_column($tables['weekly_submissions'], 'id');
        foreach ($tables['records'] as $record) {
            if ($record['weekly_submission_id'] !== null && ! in_array($record['weekly_submission_id'], $submissionIds, true)) {
                $this->fail('ข้อมูลบันทึกอ้างถึงชุดส่งงานนอกภาคเรียน');
            }
        }
        $documentIds = array_column($tables['documents'], 'id');
        foreach ($tables['record_revisions'] as $revision) {
            $snapshot = json_decode($revision['snapshot'], true, 512, JSON_THROW_ON_ERROR);
            if (isset($snapshot['advanced_document']['id']) && ! in_array($snapshot['advanced_document']['id'], $documentIds, true)) {
                $this->fail('ไม่พบเอกสารต้นฉบับที่ประวัติการพิมพ์อ้างถึง จึงยังสำรองให้ครบไม่ได้');
            }
        }
    }

    private function verified(object $backup): array
    {
        $path = Storage::disk('local')->path($backup->storage_path);
        if (! is_file($path) || ! hash_equals($backup->sha256, hash_file('sha256', $path))) {
            $this->fail('ไฟล์สำรองบนเซิร์ฟเวอร์สูญหายหรือเสียหาย กรุณานำเข้าจากสำเนาที่ดาวน์โหลดไว้');
        }

        return $this->read($path);
    }

    private function archiveBlockers(object $backup, array $tables, array $files, ?array $current = null, array $missing = [], bool $ignoreDrafts = false): array
    {
        $blockers = [];
        if ($backup->downloaded_at === null) {
            $blockers[] = 'กรุณาดาวน์โหลดและเก็บไฟล์สำรองไว้นอกระบบก่อนเก็บภาคเรียน';
        }
        $current ??= $this->capture($backup->year, $backup->semester);
        $inventory = $this->fileInventory($current);
        if (! hash_equals($backup->fingerprint, $this->fingerprint($current))) {
            $blockers[] = 'ข้อมูลเปลี่ยนหลังสำรอง กรุณาสร้างชุดสำรองใหม่';
        } elseif (! $this->sameFileInventory($files, $inventory['files'])) {
            $blockers[] = 'รูปภาพหรือไฟล์เอกสารเปลี่ยนหลังสำรอง กรุณาสร้างชุดสำรองใหม่';
        }
        if ($missing !== $inventory['missing_files']) {
            $blockers[] = 'สถานะไฟล์ที่เคยสูญหายเปลี่ยนหลังสำรอง กรุณาสำรองใหม่';
        }
        $ids = array_column($tables['records'], 'id');
        if (! $ignoreDrafts && $this->activeDrafts($backup->year, $backup->semester, $ids)->exists()) {
            $blockers[] = 'ยังมีฉบับร่างที่กำลังใช้งานในภาคเรียนนี้หรือผูกกับบันทึกนี้ ให้เจ้าของบันทึกให้เสร็จก่อน';
        }
        $activeExports = DB::table('export_jobs')->where(function (Builder $query): void {
            $query->where('status', 'processing')->orWhere(fn (Builder $queued): Builder => $queued->where('status', 'queued')->where('expires_at', '>', now()));
        })->get(['manifest']);
        foreach ($activeExports as $job) {
            if (array_intersect(array_column(json_decode($job->manifest, true) ?? [], 'record_id'), $ids) !== []) {
                $blockers[] = 'มีงานส่งออกที่กำลังใช้บันทึกภาคเรียนนี้ กรุณารอให้งานเสร็จ';
                break;
            }
        }

        return $blockers;
    }

    private function restoreConflicts(array $tables, array $manifest): array
    {
        $conflicts = [];
        foreach (self::TABLES as $table) {
            $key = $table === 'record_document_layouts' ? 'record_id' : 'id';
            if (in_array($table, ['record_images', 'record_attendance'], true)) {
                if (DB::table($table)->whereIn('record_id', array_column($tables['records'], 'id'))->exists()) {
                    $conflicts[] = 'มีข้อมูลลูกของบันทึกเดิมใน '.$table.' แล้ว';
                }
                $uniqueId = collect(Schema::getIndexes($table))->contains(static fn (array $index): bool => ($index['primary'] || $index['unique']) && $index['columns'] === ['id']);
                if (! $uniqueId) {
                    continue;
                }
            }
            foreach (array_chunk(array_column($tables[$table], $key), 500) as $ids) {
                if (DB::table($table)->whereIn($key, $ids)->exists()) {
                    $conflicts[] = 'มี'.self::TABLE_LABELS[$table].'ที่ใช้รหัสเดียวกันแล้ว ระบบจะไม่นำเข้าทับ';
                    break;
                }
            }
        }
        foreach ($tables['weekly_submissions'] as $row) {
            if (DB::table('weekly_submissions')->where('tambon', $row['tambon'])->where('year', $row['year'])->where('semester', $row['semester'])->where('week', $row['week'])->exists()) {
                $conflicts[] = 'มีการส่งบันทึกในสัปดาห์และตำบลเดียวกันแล้ว';
                break;
            }
        }
        foreach ($tables['documents'] as $row) {
            if ($row['binding_key'] !== null && DB::table('documents')->where('binding_key', $row['binding_key'])->exists()) {
                $conflicts[] = 'มีเอกสารผูกกับบันทึกเดียวกันแล้ว';
                break;
            }
            if ($row['source_record_id'] !== null && DB::table('documents')->where('user_id', $row['user_id'])->where('source_record_id', $row['source_record_id'])->exists()) {
                $conflicts[] = 'มีเอกสารของผู้สร้างและบันทึกต้นทางเดียวกันแล้ว ระบบจะไม่นำเข้าทับ';
                break;
            }
        }
        foreach ($manifest['identities']['users'] as $identity) {
            if (! DB::table('users')->where('id', $identity['id'])->where('username', $identity['username'])->exists()) {
                $conflicts[] = 'บัญชีผู้สร้างข้อมูลเดิมไม่อยู่ในระบบหรือรหัสบัญชีถูกใช้ใหม่ กรุณากู้คืนบัญชีเดิมก่อน';
                break;
            }
        }
        foreach ($manifest['identities']['tambons'] as $tambon) {
            if (! DB::table('tambons')->where('id', $tambon)->exists()) {
                $conflicts[] = 'ไม่พบตำบลเดิมในระบบ กรุณาสร้างตำบลรหัสเดิมก่อน';
                break;
            }
        }

        return array_values(array_unique($conflicts));
    }

    private function activeDrafts(string $year, string $semester, array $ids): Builder
    {
        return DB::table('teaching_drafts')->where('status', 'active')->where(function (Builder $query) use ($year, $semester, $ids): void {
            $query->where(fn (Builder $scope): Builder => $scope->where('year', $year)->where('semester', $semester))->orWhereIn('source_record_id', $ids);
        });
    }

    private function draftReview(object $backup, array $tables): array
    {
        $drafts = $this->activeDrafts($backup->year, $backup->semester, array_column($tables['records'], 'id'))->orderBy('id')->get();

        return ['count' => $drafts->count(), 'fingerprint' => $this->draftFingerprint($drafts->all())];
    }

    /** Return only a digest to district; private content never leaves the service. */
    private function draftFingerprint(array $drafts): string
    {
        return hash('sha256', $this->json($drafts));
    }

    /** Only allow image locations already used by the application, never arbitrary paths. */
    private function physicalPath(string $disk, string $path): string
    {
        $prefix = match ($disk) {
            'local' => 'documents/', 'public' => 'records/', 'legacy' => 'uploads/', default => ''
        };
        if ($prefix === '' || ! str_starts_with($path, $prefix) || str_contains($path, '\\') || str_contains($path, "\0")
            || in_array('..', explode('/', $path), true) || ! preg_match('~\.(jpe?g|png|webp|gif)$~iD', $path)) {
            $this->fail('ที่อยู่ไฟล์รูปภาพไม่ปลอดภัยหรือไม่รองรับ');
        }
        $root = $disk === 'legacy' ? dirname(base_path()) : Storage::disk($disk)->path('');
        $root = rtrim($root, DIRECTORY_SEPARATOR);
        $target = $root.DIRECTORY_SEPARATOR.$path;
        $ancestor = $target;
        while (! file_exists($ancestor) && ! is_link($ancestor) && $ancestor !== dirname($ancestor)) {
            $ancestor = dirname($ancestor);
        }
        $realRoot = realpath($root);
        $realAncestor = realpath($ancestor);
        if ($realRoot === false || $realAncestor === false || ($realAncestor !== $realRoot && ! str_starts_with($realAncestor, $realRoot.DIRECTORY_SEPARATOR))) {
            $this->fail('ที่อยู่ไฟล์อยู่นอกพื้นที่เก็บข้อมูล');
        }
        $relative = '';
        foreach (explode('/', $path) as $part) {
            $relative .= DIRECTORY_SEPARATOR.$part;
            if (is_link($root.$relative)) {
                $this->fail('ไม่รองรับไฟล์หรือโฟลเดอร์รูปภาพที่เป็น symbolic link');
            }
        }

        return $target;
    }

    private function identities(array $tables): array
    {
        $userIds = [];
        foreach ($tables as $rows) {
            foreach ($rows as $row) {
                foreach (['created_by', 'updated_by', 'user_id', 'submitted_by'] as $key) {
                    if (! empty($row[$key])) {
                        $userIds[] = $row[$key];
                    }
                }
            }
        }

        return ['users' => DB::table('users')->whereIn('id', array_unique($userIds))->orderBy('id')->get(['id', 'username'])->map(static fn ($row): array => (array) $row)->all(),
            'tambons' => array_values(array_unique(array_column($tables['records'], 'tambon')))];
    }

    private function counts(array $tables): array
    {
        return ['records' => count($tables['records']), 'attendance' => count($tables['record_attendance']), 'images' => count($tables['record_images']), 'documents' => count($tables['documents']), 'revisions' => count($tables['record_revisions'])];
    }

    private function fingerprint(array $tables): string
    {
        foreach ($tables['records'] ?? [] as $index => $record) {
            if (($record['class_groups'] ?? null) === null) {
                unset($tables['records'][$index]['class_groups']);
            }
        }

        return hash('sha256', $this->json($tables));
    }

    private function signature(array $manifest): string
    {
        if (trim((string) config('app.key')) === '') {
            $this->fail('ระบบยังไม่มี APP_KEY ที่ใช้ลงลายเซ็นสำรองข้อมูล');
        }

        return hash_hmac('sha256', $this->json($manifest), (string) config('app.key'));
    }

    private function catalog(string $id, User $user, string $relative, array $manifest, string $status): void
    {
        $path = Storage::disk('local')->path($relative);
        DB::table('semester_backups')->insert(['id' => $id, 'year' => $manifest['scope']['year'], 'semester' => $manifest['scope']['semester'], 'status' => $status,
            'created_by' => $user->id, 'storage_path' => $relative, 'sha256' => hash_file('sha256', $path), 'fingerprint' => $manifest['fingerprint'],
            'counts' => $this->json([...$manifest['counts'], 'missing_files' => count($manifest['missing_files'] ?? []), 'asset_files' => count($manifest['files']), 'format_version' => $manifest['version']]), 'size_bytes' => filesize($path), 'created_at' => now(), 'updated_at' => now()]);
    }

    private function resource(object $backup): array
    {
        return ['id' => $backup->id, 'year' => $backup->year, 'semester' => $backup->semester, 'status' => $backup->status,
            'counts' => json_decode($backup->counts, true), 'size_bytes' => (int) $backup->size_bytes, 'created_at' => $backup->created_at,
            'archived_at' => $backup->archived_at, 'restored_at' => $backup->restored_at, 'downloaded_at' => $backup->downloaded_at,
            'download_url' => route('semester-backups.download', $backup->id, false),
            'archive_confirmation' => 'ARCHIVE '.$backup->semester.'/'.$backup->year, 'restore_confirmation' => 'RESTORE '.$backup->semester.'/'.$backup->year,
            'release_confirmation' => 'RELEASE '.$backup->semester.'/'.$backup->year, 'offload_confirmation' => 'OFFLOAD '.$backup->semester.'/'.$backup->year,
            'closeout_confirmation' => 'CLOSE '.$backup->semester.'/'.$backup->year];
    }

    private function json(array $value): string
    {
        return json_encode($value, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    }

    private function fail(string $message): never
    {
        throw ValidationException::withMessages(['archive' => $message]);
    }
}
