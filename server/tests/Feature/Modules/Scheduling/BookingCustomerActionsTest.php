<?php

use App\Models\BusinessSetting;
use App\Models\ServiceBooking;
use App\Models\User;
use App\Modules\Scheduling\Services\BookingService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;

uses(RefreshDatabase::class);

afterEach(function () {
    Carbon::setTestNow();
});

function bookingActionsService(): BookingService
{
    return app(BookingService::class);
}

function bookingActionsBooking(string $status, Carbon $startsAt): ServiceBooking
{
    return ServiceBooking::factory()->create([
        'user_id' => User::factory(),
        'status' => $status,
        'scheduled_slot_start' => $startsAt,
        'scheduled_slot_end' => $startsAt->copy()->addHour(),
    ]);
}

function bookingActionsUseCutoff(int $minutes): void
{
    BusinessSetting::where('key', 'cancellation_cutoff_minutes')
        ->firstOrFail()
        ->update(['value' => (string) $minutes]);
}

test('customerCancelBlockReason returns the unchanged messages in the existing order', function () {
    Carbon::setTestNow('2026-12-01 10:00:00');
    bookingActionsUseCutoff(120);

    $future = Carbon::parse('2026-12-01 20:00:00');

    expect(bookingActionsService()->customerCancelBlockReason(bookingActionsBooking('pending', $future)))
        ->toBeNull()
        ->and(bookingActionsService()->customerCancelBlockReason(bookingActionsBooking('confirmed', $future)))
        ->toBeNull()
        ->and(bookingActionsService()->customerCancelBlockReason(bookingActionsBooking('completed', $future)))
        ->toBe('A completed booking cannot be cancelled.')
        ->and(bookingActionsService()->customerCancelBlockReason(bookingActionsBooking('cancelled', $future)))
        ->toBe('This booking has already been cancelled.')
        ->and(bookingActionsService()->customerCancelBlockReason(bookingActionsBooking('technician_on_the_way', $future)))
        ->toBe('This booking cannot be cancelled because the technician is already on the way.');
});

test('customerCancelBlockReason blocks exactly at slot start minus the cutoff', function () {
    bookingActionsUseCutoff(120);

    $startsAt = Carbon::parse('2026-12-01 12:00:00');

    Carbon::setTestNow('2026-12-01 10:00:00');
    expect(bookingActionsService()->customerCancelBlockReason(bookingActionsBooking('confirmed', $startsAt)))
        ->toBe('Bookings can only be cancelled at least 120 minutes before the scheduled slot.');

    Carbon::setTestNow('2026-12-01 09:59:00');
    expect(bookingActionsService()->customerCancelBlockReason(bookingActionsBooking('confirmed', $startsAt)))
        ->toBeNull();
});

test('customerRescheduleBlockReason returns the unchanged messages in the existing order', function () {
    Carbon::setTestNow('2026-12-01 10:00:00');
    bookingActionsUseCutoff(120);

    $future = Carbon::parse('2026-12-01 20:00:00');

    expect(bookingActionsService()->customerRescheduleBlockReason(bookingActionsBooking('pending', $future)))
        ->toBeNull()
        ->and(bookingActionsService()->customerRescheduleBlockReason(bookingActionsBooking('confirmed', $future)))
        ->toBeNull()
        ->and(bookingActionsService()->customerRescheduleBlockReason(bookingActionsBooking('completed', $future)))
        ->toBe('A completed booking cannot be rescheduled.')
        ->and(bookingActionsService()->customerRescheduleBlockReason(bookingActionsBooking('cancelled', $future)))
        ->toBe('A cancelled booking cannot be rescheduled.')
        ->and(bookingActionsService()->customerRescheduleBlockReason(bookingActionsBooking('technician_on_the_way', $future)))
        ->toBe('This booking cannot be rescheduled because the technician is already on the way.');
});

test('customerRescheduleBlockReason blocks exactly at slot start minus the cutoff', function () {
    bookingActionsUseCutoff(120);

    $startsAt = Carbon::parse('2026-12-01 12:00:00');

    Carbon::setTestNow('2026-12-01 10:00:00');
    expect(bookingActionsService()->customerRescheduleBlockReason(bookingActionsBooking('confirmed', $startsAt)))
        ->toBe('Bookings can only be rescheduled at least 120 minutes before the scheduled slot.');

    Carbon::setTestNow('2026-12-01 09:59:00');
    expect(bookingActionsService()->customerRescheduleBlockReason(bookingActionsBooking('confirmed', $startsAt)))
        ->toBeNull();
});
