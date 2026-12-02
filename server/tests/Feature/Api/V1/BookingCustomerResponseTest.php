<?php

use App\Models\Address;
use App\Models\BusinessSetting;
use App\Models\Role;
use App\Models\Service;
use App\Models\ServiceBooking;
use App\Models\User;
use App\Modules\Scheduling\Support\BusinessClock;
use Illuminate\Foundation\Http\Middleware\ValidateCsrfToken;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;

uses(RefreshDatabase::class);

beforeEach(function () {
    $this->withoutMiddleware(ValidateCsrfToken::class);

    $this->customer = User::factory()->create([
        'role_id' => Role::where('slug', 'customer')->first()->id,
    ]);
    $this->otherCustomer = User::factory()->create([
        'role_id' => Role::where('slug', 'customer')->first()->id,
    ]);
    $this->admin = User::factory()->create([
        'role_id' => Role::where('slug', 'admin')->first()->id,
    ]);
});

function bookingResponsePayload(Service $service, Address $address): array
{
    $start = now()->addDays(2)->startOfHour();

    return [
        'service_id' => $service->id,
        'scheduled_slot_start' => $start->format('Y-m-d H:i:s'),
        'scheduled_slot_end' => $start->copy()->addHour()->format('Y-m-d H:i:s'),
        'address_id' => $address->id,
        'issue_type' => 'hardware',
        'device_type' => 'laptop',
        'brand' => 'Dell',
        'model' => 'XPS 15',
        'problem_description' => 'Printer keeps jamming during long jobs.',
    ];
}

function bookingResponseTimezone(string $timezone): void
{
    BusinessSetting::where('key', 'business_timezone')
        ->firstOrFail()
        ->update(['value' => $timezone]);
}

function bookingResponseBooking(User $user, Service $service, Address $address, string $status = 'confirmed'): ServiceBooking
{
    $start = now()->addHours(5)->startOfHour();

    return ServiceBooking::factory()->create([
        'user_id' => $user->id,
        'service_id' => $service->id,
        'address_id' => $address->id,
        'status' => $status,
        'scheduled_slot_start' => $start,
        'scheduled_slot_end' => $start->copy()->addHour(),
    ]);
}

test('customer list and show include eager-loaded service and the five action keys', function () {
    bookingResponseTimezone('Asia/Karachi');

    $service = Service::factory()->create([
        'is_published' => true,
        'name' => 'AC Repair',
    ]);
    $address = Address::factory()->create(['user_id' => $this->customer->id]);
    $booking = bookingResponseBooking($this->customer, $service, $address);

    $list = $this->actingAs($this->customer)->getJson('/api/v1/bookings');

    $list->assertOk()
        ->assertJsonPath('bookings.data.0.id', $booking->id)
        ->assertJsonPath('bookings.data.0.service.id', $service->id)
        ->assertJsonPath('bookings.data.0.service.name', 'AC Repair')
        ->assertJsonPath('bookings.data.0.can_cancel', true)
        ->assertJsonPath('bookings.data.0.can_reschedule', true)
        ->assertJsonPath('bookings.data.0.cancel_blocked_reason', null)
        ->assertJsonPath('bookings.data.0.reschedule_blocked_reason', null)
        ->assertJsonPath('bookings.data.0.business_timezone', 'Asia/Karachi');

    $show = $this->actingAs($this->customer)->getJson("/api/v1/bookings/{$booking->id}");

    $show->assertOk()
        ->assertJsonPath('booking.service.id', $service->id)
        ->assertJsonPath('booking.service.name', 'AC Repair')
        ->assertJsonPath('booking.can_cancel', true)
        ->assertJsonPath('booking.can_reschedule', true)
        ->assertJsonPath('booking.cancel_blocked_reason', null)
        ->assertJsonPath('booking.reschedule_blocked_reason', null)
        ->assertJsonPath('booking.business_timezone', 'Asia/Karachi');
});

test('customer create response includes service and the five action keys', function () {
    bookingResponseTimezone('Asia/Karachi');

    $service = Service::factory()->create([
        'is_published' => true,
        'name' => 'Laptop Repair',
    ]);
    $address = Address::factory()->create(['user_id' => $this->customer->id]);

    $response = $this->actingAs($this->customer)
        ->postJson('/api/v1/bookings', bookingResponsePayload($service, $address));

    $response->assertCreated()
        ->assertJsonPath('booking.service.id', $service->id)
        ->assertJsonPath('booking.service.name', 'Laptop Repair')
        ->assertJsonPath('booking.can_cancel', true)
        ->assertJsonPath('booking.can_reschedule', true)
        ->assertJsonPath('booking.cancel_blocked_reason', null)
        ->assertJsonPath('booking.reschedule_blocked_reason', null)
        ->assertJsonPath('booking.business_timezone', 'Asia/Karachi');
});

test('customer cancel response includes service and reflects the cancelled state', function () {
    bookingResponseTimezone('Asia/Karachi');

    $service = Service::factory()->create([
        'is_published' => true,
        'name' => 'Router Repair',
    ]);
    $address = Address::factory()->create(['user_id' => $this->customer->id]);
    $booking = bookingResponseBooking($this->customer, $service, $address);

    $response = $this->actingAs($this->customer)
        ->postJson("/api/v1/bookings/{$booking->id}/cancel");

    $response->assertOk()
        ->assertJsonPath('booking.status', 'cancelled')
        ->assertJsonPath('booking.service.id', $service->id)
        ->assertJsonPath('booking.service.name', 'Router Repair')
        ->assertJsonPath('booking.can_cancel', false)
        ->assertJsonPath('booking.cancel_blocked_reason', 'This booking has already been cancelled.')
        ->assertJsonPath('booking.can_reschedule', false)
        ->assertJsonPath('booking.reschedule_blocked_reason', 'A cancelled booking cannot be rescheduled.')
        ->assertJsonPath('booking.business_timezone', 'Asia/Karachi');
});

test('customer reschedule response includes service and the five action keys', function () {
    bookingResponseTimezone('Asia/Karachi');

    $service = Service::factory()->create([
        'is_published' => true,
        'name' => 'Printer Repair',
    ]);
    $address = Address::factory()->create(['user_id' => $this->customer->id]);
    $booking = bookingResponseBooking($this->customer, $service, $address);

    $newStart = now()->addHours(8)->startOfHour();
    $newEnd = $newStart->copy()->addHour();

    $response = $this->actingAs($this->customer)
        ->postJson("/api/v1/bookings/{$booking->id}/reschedule", [
            'scheduled_slot_start' => $newStart->toIso8601String(),
            'scheduled_slot_end' => $newEnd->toIso8601String(),
        ]);

    $response->assertCreated()
        ->assertJsonPath('booking.status', 'confirmed')
        ->assertJsonPath('booking.rescheduled_from_id', $booking->id)
        ->assertJsonPath('booking.service.id', $service->id)
        ->assertJsonPath('booking.service.name', 'Printer Repair')
        ->assertJsonPath('booking.can_cancel', true)
        ->assertJsonPath('booking.can_reschedule', true)
        ->assertJsonPath('booking.cancel_blocked_reason', null)
        ->assertJsonPath('booking.reschedule_blocked_reason', null)
        ->assertJsonPath('booking.business_timezone', 'Asia/Karachi');
});

test('admin booking list and show do not contain the customer action keys', function () {
    $service = Service::factory()->create(['is_published' => true]);
    $address = Address::factory()->create(['user_id' => $this->customer->id]);
    $booking = bookingResponseBooking($this->customer, $service, $address);

    $customerList = $this->actingAs($this->customer)->getJson('/api/v1/bookings');
    $customerShow = $this->actingAs($this->customer)->getJson("/api/v1/bookings/{$booking->id}");

    $customerList->assertOk()
        ->assertJsonPath('bookings.data.0.can_cancel', true);
    $customerShow->assertOk()
        ->assertJsonPath('booking.can_cancel', true);

    $list = $this->actingAs($this->admin)->getJson('/api/v1/admin/bookings');
    $show = $this->actingAs($this->admin)->getJson("/api/v1/admin/bookings/{$booking->id}");

    $list->assertOk();
    $show->assertOk();

    $keys = [
        'can_cancel',
        'can_reschedule',
        'cancel_blocked_reason',
        'reschedule_blocked_reason',
        'business_timezone',
    ];

    foreach ($keys as $key) {
        $this->assertArrayNotHasKey($key, $list->json('bookings.data.0'));
        $this->assertArrayNotHasKey($key, $show->json('booking'));
    }
});

test('guest gets 401 on all five customer booking endpoints', function () {
    $this->postJson('/api/v1/bookings', [])->assertStatus(401);
    $this->getJson('/api/v1/bookings')->assertStatus(401);
    $this->getJson('/api/v1/bookings/1')->assertStatus(401);
    $this->postJson('/api/v1/bookings/1/cancel')->assertStatus(401);
    $this->postJson('/api/v1/bookings/1/reschedule', [
        'scheduled_slot_start' => now()->addHours(8)->toIso8601String(),
        'scheduled_slot_end' => now()->addHours(9)->toIso8601String(),
    ])->assertStatus(401);
});

test('foreign bookings still return 404 for show, cancel and reschedule', function () {
    $service = Service::factory()->create(['is_published' => true]);
    $address = Address::factory()->create(['user_id' => $this->otherCustomer->id]);
    $booking = bookingResponseBooking($this->otherCustomer, $service, $address);

    $this->actingAs($this->customer)
        ->getJson("/api/v1/bookings/{$booking->id}")
        ->assertStatus(404);

    $this->actingAs($this->customer)
        ->postJson("/api/v1/bookings/{$booking->id}/cancel")
        ->assertStatus(404);

    $this->actingAs($this->customer)
        ->postJson("/api/v1/bookings/{$booking->id}/reschedule", [
            'scheduled_slot_start' => now()->addHours(8)->toIso8601String(),
            'scheduled_slot_end' => now()->addHours(9)->toIso8601String(),
        ])
        ->assertStatus(404);

    expect($booking->fresh()->status)->toBe('confirmed');
});

test('customer list query count is the same for one and fifteen bookings and reads cutoff once', function () {
    $service = Service::factory()->create(['is_published' => true]);
    $address = Address::factory()->create(['user_id' => $this->customer->id]);
    bookingResponseBooking($this->customer, $service, $address);

    $measure = function () {
        BusinessClock::clearMemo();
        BusinessSetting::where('key', 'cancellation_cutoff_minutes')
            ->firstOrFail()
            ->update(['value' => '121']);
        BusinessSetting::where('key', 'cancellation_cutoff_minutes')
            ->firstOrFail()
            ->update(['value' => '120']);

        $this->actingAs($this->customer);

        DB::flushQueryLog();
        DB::enableQueryLog();

        $response = $this->getJson('/api/v1/bookings');
        $queries = DB::getQueryLog();

        DB::disableQueryLog();

        return [$response, $queries];
    };

    [$oneResponse, $oneQueries] = $measure();

    $oneResponse->assertOk()
        ->assertJsonCount(1, 'bookings.data')
        ->assertJsonStructure(['bookings' => ['data' => [['service' => ['id', 'name']]]]]);

    ServiceBooking::factory()->count(14)->create([
        'user_id' => $this->customer->id,
        'service_id' => $service->id,
        'address_id' => $address->id,
    ]);

    [$fifteenResponse, $fifteenQueries] = $measure();

    $fifteenResponse->assertOk()
        ->assertJsonCount(15, 'bookings.data')
        ->assertJsonStructure(['bookings' => ['data' => [['service' => ['id', 'name']]]]]);

    $countCutoffReads = fn (array $queries): int => collect($queries)->filter(
        fn (array $query): bool => str_contains($query['sql'] ?? $query['query'] ?? '', 'business_settings')
            && ($query['bindings'][0] ?? null) === 'cancellation_cutoff_minutes',
    )->count();

    expect($countCutoffReads($oneQueries))->toBe(1)
        ->and($countCutoffReads($fifteenQueries))->toBe(1)
        ->and(count($oneQueries))->toBe(count($fifteenQueries));
});
