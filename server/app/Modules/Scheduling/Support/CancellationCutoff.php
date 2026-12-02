<?php

namespace App\Modules\Scheduling\Support;

use App\Models\BusinessSetting;

/**
 * The configured cancellation/reschedule cutoff, resolved once per request.
 *
 * The memo is process-static for the same reason BusinessClock's timezone memo
 * is: one list request can render 15 bookings, and each row asks both action
 * predicates for a reason. Without this, every row would run its own
 * business_settings SELECT. The memo is cleared whenever a BusinessSetting is
 * saved and at the start of every test, so a changed cutoff is re-read on the
 * next request rather than served stale.
 */
class CancellationCutoff
{
    public const SETTING_KEY = 'cancellation_cutoff_minutes';

    public const DEFAULT_MINUTES = 120;

    private static ?int $resolvedMinutes = null;

    public function minutes(): int
    {
        return self::$resolvedMinutes ??= (int) BusinessSetting::getValue(
            self::SETTING_KEY,
            self::DEFAULT_MINUTES,
        );
    }

    public static function clearMemo(): void
    {
        self::$resolvedMinutes = null;
    }
}
