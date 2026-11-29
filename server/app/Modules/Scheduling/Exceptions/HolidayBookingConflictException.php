<?php

namespace App\Modules\Scheduling\Exceptions;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use RuntimeException;

class HolidayBookingConflictException extends RuntimeException
{
    /**
     * @param  array<int, array<string, mixed>>  $bookings
     */
    public function __construct(
        private readonly int $bookingsCount,
        private readonly array $bookings,
        string $message,
    ) {
        parent::__construct($message);
    }

    public function render(Request $request): JsonResponse
    {
        return response()->json([
            'message' => $this->getMessage(),
            'bookings_count' => $this->bookingsCount,
            'bookings' => $this->bookings,
        ], 422);
    }
}
