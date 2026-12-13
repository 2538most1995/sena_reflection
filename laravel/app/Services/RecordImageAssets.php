<?php

namespace App\Services;

use App\Models\RecordImage;
use App\Models\TeachingRecord;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\Storage;

class RecordImageAssets
{
    private const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

    private const MAX_THUMBNAIL_SIDE = 640;

    /** Keep image viewing independent of Eloquent/client primary-key casts. */
    public function assetKey(RecordImage $image): string
    {
        return hash('sha256', json_encode([
            (string) $image->record_id,
            (string) $image->getRawOriginal($image->getKeyName()),
            (string) $image->file_path,
        ], JSON_THROW_ON_ERROR));
    }

    /**
     * Key each album by its first visible record to avoid repeating URLs in the page payload.
     *
     * @param  Builder<TeachingRecord>  $base
     * @param  iterable<TeachingRecord>  $records
     */
    public function weeklyReferences(Builder $base, iterable $records): array
    {
        // A week can straddle record pages. Fetch its photo references once, with the
        // same visibility and filters as the list, without reading image files here.
        $fields = ['year', 'semester', 'week', 'tambon'];
        $weeks = [];
        foreach ($records as $record) {
            $scope = $record->only($fields);
            $weeks[json_encode($scope, JSON_THROW_ON_ERROR)] ??= ['id' => $record->id, 'scope' => $scope];
        }
        if (! $weeks) {
            return [];
        }
        $photos = [];
        $visible = (clone $base)->select(['id', 'year', 'semester', 'week', 'tambon', 'date', 'level'])
            ->where(function (Builder $query) use ($weeks) {
                foreach ($weeks as $week) {
                    $query->orWhere(fn (Builder $match) => $match->where($week['scope']));
                }
            });
        $images = RecordImage::query()->joinSub($visible, 'weekly', 'weekly.id', '=', 'record_images.record_id')
            ->select(['record_images.id', 'record_id', 'file_path', 'weekly.year', 'weekly.semester', 'weekly.week', 'weekly.tambon', 'weekly.date', 'weekly.level'])
            ->orderBy('weekly.date')->orderBy('record_id')->orderBy('record_images.id')->cursor();
        foreach ($images as $image) {
            $scope = $image->only($fields);
            $scope['week'] = (int) $scope['week'];
            $first = $weeks[json_encode($scope, JSON_THROW_ON_ERROR)]['id'];
            $path = self::normalizeStoredPath((string) $image->file_path) ?? $image->file_path;
            $photos[$first][$path] ??= [
                'url' => route('records.image-files.show', [$image->record_id, $this->assetKey($image)], false),
                'date' => $image->date ? substr($image->date, 0, 10) : null,
                'level' => $image->level,
            ];
        }

        return $photos;
    }

    /** Normalize shared legacy/print image paths without requiring Laravel to boot. */
    public static function normalizeStoredPath(string $storedPath): ?string
    {
        $normalized = preg_replace('/[?#].*$/', '', trim($storedPath)) ?? '';
        $normalized = str_replace('\\', '/', rawurldecode($normalized));
        if (preg_match('~(?:^|/)(uploads|storage)/(.+)$~', $normalized, $matches)) {
            $normalized = $matches[1].'/'.$matches[2];
        }
        $relative = ltrim($normalized, '/');
        if ($relative === '' || str_contains($relative, "\0") || in_array('..', explode('/', $relative), true)) {
            return null;
        }

        return $relative;
    }

    /** Resolve legacy and Laravel images locally without fetching external URLs. */
    public function resolve(string $storedPath): ?string
    {
        $relative = self::normalizeStoredPath($storedPath);
        if ($relative === null) {
            return null;
        }

        $candidates = str_starts_with($relative, 'storage/')
            ? [Storage::disk('public')->path(substr($relative, 8))]
            : [dirname(base_path()).'/'.$relative, public_path($relative)];
        $allowedRoots = array_filter(array_map('realpath', [Storage::disk('public')->path(''), dirname(base_path()), public_path()]));
        foreach ($candidates as $candidate) {
            $realPath = realpath($candidate);
            if ($realPath === false || ! is_file($realPath) || ! is_readable($realPath)) {
                continue;
            }
            foreach ($allowedRoots as $allowedRoot) {
                if (str_starts_with($realPath, $allowedRoot.DIRECTORY_SEPARATOR)) {
                    return $realPath;
                }
            }
        }

        return null;
    }

    /** Embed authenticated record thumbnails so deployment rewrites cannot break them. */
    public function previewSrc(string $storedPath): ?string
    {
        $path = $this->resolve($storedPath);
        if ($path === null || filesize($path) > self::MAX_IMAGE_BYTES) {
            return null;
        }
        $dimensions = @getimagesize($path);
        $mime = $dimensions['mime'] ?? '';
        if (! $dimensions || ! in_array($mime, ['image/jpeg', 'image/png', 'image/gif', 'image/webp'], true)) {
            return null;
        }
        $bytes = file_get_contents($path);
        if ($bytes === false) {
            return null;
        }
        if (max($dimensions[0], $dimensions[1]) > self::MAX_THUMBNAIL_SIDE
            && $dimensions[0] * $dimensions[1] <= 16_000_000
            && function_exists('imagecreatefromstring')) {
            $thumbnailBytes = $this->thumbnail($bytes, $dimensions[0], $dimensions[1]);
            if ($thumbnailBytes !== null) {
                $bytes = $thumbnailBytes;
                $mime = 'image/jpeg';
            }
        }

        return 'data:'.$mime.';base64,'.base64_encode($bytes);
    }

    public function smallPreview(string $path): ?string
    {
        if (! function_exists('imagecreatefromstring') || filesize($path) > self::MAX_IMAGE_BYTES) {
            return null;
        }
        $size = @getimagesize($path);
        if (! $size || max($size[0], $size[1]) <= 112 || $size[0] * $size[1] > 16_000_000) {
            return null;
        }
        $bytes = file_get_contents($path);

        return $bytes === false ? null : $this->thumbnail($bytes, $size[0], $size[1], 112);
    }

    private function thumbnail(string $bytes, int $width, int $height, int $side = self::MAX_THUMBNAIL_SIDE): ?string
    {
        $source = @imagecreatefromstring($bytes);
        if ($source === false) {
            return null;
        }
        $scale = $side / max($width, $height);
        $thumbnail = imagecreatetruecolor(max(1, (int) round($width * $scale)), max(1, (int) round($height * $scale)));
        if ($thumbnail === false) {
            return null;
        }
        imagefill($thumbnail, 0, 0, imagecolorallocate($thumbnail, 255, 255, 255));
        imagecopyresampled($thumbnail, $source, 0, 0, 0, 0, imagesx($thumbnail), imagesy($thumbnail), $width, $height);
        ob_start();
        try {
            if (! imagejpeg($thumbnail, null, 88)) {
                return null;
            }

            return (string) ob_get_contents();
        } finally {
            ob_end_clean();
            unset($thumbnail, $source);
        }
    }
}
