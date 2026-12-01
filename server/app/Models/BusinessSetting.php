<?php

namespace App\Models;

use App\Modules\Scheduling\Support\BusinessClock;
use App\Modules\Scheduling\Support\CancellationCutoff;
use Illuminate\Database\Eloquent\Model;

class BusinessSetting extends Model
{
    protected $fillable = ['key', 'value', 'type', 'updated_by'];

    protected $casts = [
        'value' => 'string',
    ];

    /**
     * Any saved setting invalidates the memoised timezone and cancellation
     * cutoff, so an admin change is re-read (once) on the next request and
     * never served stale.
     */
    protected static function booted(): void
    {
        static::saved(function () {
            BusinessClock::clearMemo();
            CancellationCutoff::clearMemo();
        });
    }

    public static function getValue(string $key, mixed $default = null): mixed
    {
        $setting = static::where('key', $key)->first();

        if (! $setting) {
            return $default;
        }

        return match ($setting->type) {
            'integer' => (int) $setting->value,
            'boolean' => (bool) $setting->value,
            'json' => json_decode($setting->value, true),
            default => $setting->value,
        };
    }
}
