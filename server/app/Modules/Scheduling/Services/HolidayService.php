<?php

namespace App\Modules\Scheduling\Services;

use App\Models\ServiceBooking;
use App\Modules\Scheduling\Exceptions\HolidayBookingConflictException;
use App\Modules\Scheduling\Support\BusinessClock;

class HolidayService
{
    public function __construct(
        private readonly BusinessClock $businessClock,
    ) {}

    public function assertNoActiveBookingsOnDate(string $date): void
    {
        $localDay = $this->businessClock->localDate($date);
        $dayStart = $localDay->copy()->setTimezone(config('app.timezone'));
        $dayEnd = $localDay->copy()->addDay()->setTimezone(config('app.timezone'));

        $query = ServiceBooking::query()
            ->active()
            ->overlappingWith($dayStart, $dayEnd)
            ->orderBy('scheduled_slot_start');

        $count = (clone $query)->count();

        if ($count === 0) {
            return;
        }

        $bookings = $query
            ->limit(50)
            ->get(['id', 'scheduled_slot_start', 'scheduled_slot_end', 'status', 'recipient_name', 'phone', 'service_id'])
            ->map(fn (ServiceBooking $booking): array => [
                'id' => $booking->id,
                'scheduled_slot_start' => $booking->scheduled_slot_start?->toIso8601String(),
                'scheduled_slot_end' => $booking->scheduled_slot_end?->toIso8601String(),
                'status' => $booking->status,
                'recipient_name' => $booking->recipient_name,
                'phone' => $booking->phone,
                'service_id' => $booking->service_id,
            ])
            ->all();

        throw new HolidayBookingConflictException(
            bookingsCount: $count,
            bookings: $bookings,
            message: "This day has {$count} active booking(s). Reschedule or cancel them before blocking the day.",
        );
    }
}
