<?php

namespace App\Modules\Scheduling\Support;

use App\Models\ServiceBooking;
use App\Modules\Scheduling\Services\BookingService;

/**
 * Customer-only response decorator for ServiceBooking.
 *
 * The five action keys are deliberately computed at serialization time rather
 * than appended to the model, so admin booking responses keep their existing
 * byte-compatible shape while customer responses gain the server-authoritative
 * flags. The caller must ensure the service relation is loaded before calling
 * present(), so list responses stay N+1-free.
 */
class CustomerBookingPresenter
{
    public function __construct(
        private readonly BookingService $bookingService,
        private readonly BusinessClock $businessClock,
    ) {}

    /**
     * @return array<string, mixed>
     */
    public function present(ServiceBooking $booking): array
    {
        $cancelBlockedReason = $this->bookingService->customerCancelBlockReason($booking);
        $rescheduleBlockedReason = $this->bookingService->customerRescheduleBlockReason($booking);

        return array_merge($booking->toArray(), [
            'can_cancel' => $cancelBlockedReason === null,
            'can_reschedule' => $rescheduleBlockedReason === null,
            'cancel_blocked_reason' => $cancelBlockedReason,
            'reschedule_blocked_reason' => $rescheduleBlockedReason,
            'business_timezone' => $this->businessClock->timezone(),
        ]);
    }
}
