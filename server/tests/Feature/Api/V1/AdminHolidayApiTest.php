<?php

use App\Models\BusinessHour;
use App\Models\BusinessSetting;
use App\Models\Holiday;
use App\Models\Role;
use App\Models\Service;
use App\Models\ServiceBooking;
use App\Models\User;
use App\Modules\Scheduling\Services\BookingService;
use Illuminate\Foundation\Http\Middleware\ValidateCsrfToken;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;

uses(RefreshDatabase::class);

beforeEach(function () {
    $this->withoutMiddleware(ValidateCsrfToken::class);

    $this->admin = User::factory()->create([
        'role_id' => Role::where('slug', 'admin')->first()->id,
    ]);
    $this->customer = User::factory()->create([
        'role_id' => Role::where('slug', 'customer')->first()->id,
    ]);
});

test('guest gets 401 on admin holiday endpoints', function () {
    $holiday = Holiday::factory()->create(['date' => '2026-12-25']);

    $this->getJson('/api/v1/admin/holidays')->assertStatus(401);
    $this->postJson('/api/v1/admin/holidays', [])->assertStatus(401);
    $this->getJson("/api/v1/admin/holidays/{$holiday->id}")->assertStatus(401);
    $this->putJson("/api/v1/admin/holidays/{$holiday->id}", [])->assertStatus(401);
    $this->deleteJson("/api/v1/admin/holidays/{$holiday->id}")->assertStatus(401);
});

test('customer gets 403 on admin holiday endpoints', function () {
    $holiday = Holiday::factory()->create(['date' => '2026-12-25']);

    $this->actingAs($this->customer)->getJson('/api/v1/admin/holidays')->assertStatus(403);
    $this->actingAs($this->customer)->postJson('/api/v1/admin/holidays', [])->assertStatus(403);
    $this->actingAs($this->customer)->getJson("/api/v1/admin/holidays/{$holiday->id}")->assertStatus(403);
    $this->actingAs($this->customer)->putJson("/api/v1/admin/holidays/{$holiday->id}", [])->assertStatus(403);
    $this->actingAs($this->customer)->deleteJson("/api/v1/admin/holidays/{$holiday->id}")->assertStatus(403);
});

test('admin can list holidays', function () {
    Holiday::factory()->create(['date' => '2026-12-25', 'reason' => 'Christmas']);
    Holiday::factory()->create(['date' => '2026-12-31', 'reason' => 'Year End']);

    $response = $this->actingAs($this->admin)->getJson('/api/v1/admin/holidays');

    $response->assertOk()
        ->assertJsonStructure(['holidays' => [['id', 'date', 'reason']]]);
    expect($response->json('holidays'))->toHaveCount(2);
});

test('admin can create, show, update, and delete a holiday', function () {
    $create = $this->actingAs($this->admin)->postJson('/api/v1/admin/holidays', [
        'date' => '2027-01-01',
        'reason' => 'New Year',
    ]);

    $create->assertStatus(201)
        ->assertJsonPath('holiday.date', '2027-01-01')
        ->assertJsonPath('holiday.reason', 'New Year');

    $id = $create->json('holiday.id');

    $this->actingAs($this->admin)
        ->getJson("/api/v1/admin/holidays/{$id}")
        ->assertOk()
        ->assertJsonPath('holiday.id', $id)
        ->assertJsonPath('holiday.date', '2027-01-01');

    $this->actingAs($this->admin)
        ->putJson("/api/v1/admin/holidays/{$id}", [
            'date' => '2027-01-02',
            'reason' => 'Moved Holiday',
        ])
        ->assertOk()
        ->assertJsonPath('holiday.date', '2027-01-02')
        ->assertJsonPath('holiday.reason', 'Moved Holiday');

    $list = $this->actingAs($this->admin)->getJson('/api/v1/admin/holidays');
    $list->assertOk();
    expect($list->json('holidays.0.date'))->toBe('2027-01-02');

    $this->actingAs($this->admin)
        ->deleteJson("/api/v1/admin/holidays/{$id}")
        ->assertOk()
        ->assertJsonPath('message', 'Holiday deleted.');

    $this->assertDatabaseMissing('holidays', ['id' => $id]);
});

test('holiday validation rejects invalid payloads', function () {
    $this->actingAs($this->admin)
        ->postJson('/api/v1/admin/holidays', [])
        ->assertStatus(422)
        ->assertJsonValidationErrors(['date']);

    $this->actingAs($this->admin)
        ->postJson('/api/v1/admin/holidays', [
            'date' => 'not-a-date',
        ])
        ->assertStatus(422)
        ->assertJsonValidationErrors(['date']);

    $this->actingAs($this->admin)
        ->postJson('/api/v1/admin/holidays', [
            'date' => '2027/01/01',
        ])
        ->assertStatus(422)
        ->assertJsonValidationErrors(['date']);
});

test('holiday duplicate date is rejected', function () {
    Holiday::factory()->create(['date' => '2027-03-23']);

    $this->actingAs($this->admin)
        ->postJson('/api/v1/admin/holidays', [
            'date' => '2027-03-23',
            'reason' => 'Duplicate',
        ])
        ->assertStatus(422)
        ->assertJsonValidationErrors(['date']);
});

test('holiday unknown id returns 404', function () {
    $this->actingAs($this->admin)->getJson('/api/v1/admin/holidays/999999')->assertStatus(404);
    $this->actingAs($this->admin)->putJson('/api/v1/admin/holidays/999999', ['date' => '2027-01-01'])->assertStatus(404);
    $this->actingAs($this->admin)->deleteJson('/api/v1/admin/holidays/999999')->assertStatus(404);
});

test('holiday created via API removes slots for that date', function () {
    $service = Service::factory()->create([
        'slug' => 'api-holiday-service',
        'duration_minutes' => 60,
        'is_published' => true,
    ]);

    $date = now()->addDays(4);
    $dayOfWeek = (int) $date->dayOfWeek;

    BusinessHour::factory()->create([
        'day_of_week' => $dayOfWeek,
        'opens_at' => '09:00:00',
        'closes_at' => '11:00:00',
        'is_closed' => false,
    ]);

    $before = $this->getJson('/api/v1/services/api-holiday-service/availability?date='.$date->toDateString());
    $before->assertOk();
    expect(count($before->json('slots')))->toBeGreaterThan(0);

    $this->actingAs($this->admin)->postJson('/api/v1/admin/holidays', [
        'date' => $date->toDateString(),
        'reason' => 'Test Holiday',
    ])->assertStatus(201);

    $after = $this->getJson('/api/v1/services/api-holiday-service/availability?date='.$date->toDateString());
    $after->assertOk();
    expect($after->json('slots'))->toBe([]);
});

test('holiday update keeping same date and changing reason returns 200', function () {
    $holiday = Holiday::factory()->create(['date' => '2027-05-01', 'reason' => 'Old']);

    $this->actingAs($this->admin)
        ->putJson("/api/v1/admin/holidays/{$holiday->id}", [
            'date' => '2027-05-01',
            'reason' => 'New Reason',
        ])
        ->assertOk()
        ->assertJsonPath('holiday.date', '2027-05-01')
        ->assertJsonPath('holiday.reason', 'New Reason');
});

test('holiday date with whitespace or datetime string is rejected', function () {
    $this->actingAs($this->admin)
        ->postJson('/api/v1/admin/holidays', [
            'date' => ' 2027-01-01 ',
            'reason' => 'Whitespace',
        ])
        ->assertStatus(422)
        ->assertJsonValidationErrors(['date']);

    $this->actingAs($this->admin)
        ->postJson('/api/v1/admin/holidays', [
            'date' => '2027-01-01 00:00:00',
            'reason' => 'Datetime',
        ])
        ->assertStatus(422)
        ->assertJsonValidationErrors(['date']);
});

test('holiday create, update, and delete write audit logs', function () {
    $create = $this->actingAs($this->admin)->postJson('/api/v1/admin/holidays', [
        'date' => '2027-06-01',
        'reason' => 'Audit Holiday',
    ])->assertStatus(201);

    $id = $create->json('holiday.id');

    $this->assertDatabaseHas('audit_logs', [
        'entity' => 'Holiday',
        'entity_id' => $id,
        'action' => 'created',
        'actor_id' => $this->admin->id,
    ]);

    $this->actingAs($this->admin)->putJson("/api/v1/admin/holidays/{$id}", [
        'date' => '2027-06-02',
        'reason' => 'Audit Holiday Updated',
    ])->assertOk();

    $this->assertDatabaseHas('audit_logs', [
        'entity' => 'Holiday',
        'entity_id' => $id,
        'action' => 'updated',
        'actor_id' => $this->admin->id,
    ]);

    $this->actingAs($this->admin)->deleteJson("/api/v1/admin/holidays/{$id}")->assertOk();

    $this->assertDatabaseHas('audit_logs', [
        'entity' => 'Holiday',
        'entity_id' => $id,
        'action' => 'deleted',
        'actor_id' => $this->admin->id,
    ]);
});

// ��� holiday block by active bookings (BE7c) �������������������������������

test('holiday create is blocked by active pending booking with message count and bookings list', function () {
    BusinessSetting::query()->updateOrCreate(
        ['key' => 'business_timezone'],
        ['value' => 'Asia/Karachi', 'type' => 'string', 'group' => 'scheduling']
    );

    $booking = ServiceBooking::factory()->create([
        'status' => 'pending',
        'scheduled_slot_start' => '2027-07-10 09:00:00',
        'scheduled_slot_end' => '2027-07-10 10:00:00',
    ]);

    $response = $this->actingAs($this->admin)->postJson('/api/v1/admin/holidays', [
        'date' => '2027-07-10',
        'reason' => 'Blocked day',
    ]);

    $response->assertStatus(422)
        ->assertJsonPath('message', 'This day has 1 active booking(s). Reschedule or cancel them before blocking the day.')
        ->assertJsonPath('bookings_count', 1)
        ->assertJsonCount(1, 'bookings')
        ->assertJsonPath('bookings.0.id', $booking->id)
        ->assertJsonPath('bookings.0.status', 'pending')
        ->assertJsonPath('bookings.0.recipient_name', $booking->recipient_name)
        ->assertJsonPath('bookings.0.phone', $booking->phone)
        ->assertJsonPath('bookings.0.service_id', $booking->service_id);

    expect($response->json('bookings.0.scheduled_slot_start'))->not->toBeNull()
        ->and($response->json('bookings.0.scheduled_slot_end'))->not->toBeNull();

    $this->assertDatabaseMissing('holidays', ['date' => '2027-07-10']);
});

test('holiday create is blocked by confirmed and technician_on_the_way bookings', function () {
    BusinessSetting::query()->updateOrCreate(
        ['key' => 'business_timezone'],
        ['value' => 'Asia/Karachi', 'type' => 'string', 'group' => 'scheduling']
    );

    ServiceBooking::factory()->confirmed()->create([
        'scheduled_slot_start' => '2027-07-11 09:00:00',
        'scheduled_slot_end' => '2027-07-11 10:00:00',
    ]);

    $this->actingAs($this->admin)->postJson('/api/v1/admin/holidays', [
        'date' => '2027-07-11',
    ])->assertStatus(422)->assertJsonPath('bookings_count', 1);

    ServiceBooking::factory()->technicianOnTheWay()->create([
        'scheduled_slot_start' => '2027-07-12 09:00:00',
        'scheduled_slot_end' => '2027-07-12 10:00:00',
    ]);

    $this->actingAs($this->admin)->postJson('/api/v1/admin/holidays', [
        'date' => '2027-07-12',
    ])->assertStatus(422)->assertJsonPath('bookings_count', 1);
});

test('holiday create is not blocked by cancelled or completed bookings', function () {
    BusinessSetting::query()->updateOrCreate(
        ['key' => 'business_timezone'],
        ['value' => 'Asia/Karachi', 'type' => 'string', 'group' => 'scheduling']
    );

    ServiceBooking::factory()->cancelled()->create([
        'scheduled_slot_start' => '2027-07-13 09:00:00',
        'scheduled_slot_end' => '2027-07-13 10:00:00',
    ]);
    ServiceBooking::factory()->completed()->create([
        'scheduled_slot_start' => '2027-07-13 11:00:00',
        'scheduled_slot_end' => '2027-07-13 12:00:00',
    ]);

    $this->actingAs($this->admin)->postJson('/api/v1/admin/holidays', [
        'date' => '2027-07-13',
        'reason' => 'Allowed',
    ])->assertStatus(201);

    $this->assertDatabaseHas('holidays', ['date' => '2027-07-13']);
});

test('holiday create is not blocked when booking is on a different day', function () {
    BusinessSetting::query()->updateOrCreate(
        ['key' => 'business_timezone'],
        ['value' => 'Asia/Karachi', 'type' => 'string', 'group' => 'scheduling']
    );

    ServiceBooking::factory()->confirmed()->create([
        'scheduled_slot_start' => '2027-07-15 09:00:00',
        'scheduled_slot_end' => '2027-07-15 10:00:00',
    ]);

    $this->actingAs($this->admin)->postJson('/api/v1/admin/holidays', [
        'date' => '2027-07-16',
    ])->assertStatus(201);
});

test('holiday block uses business timezone day boundaries and straddling midnight blocks both days', function () {
    BusinessSetting::query()->updateOrCreate(
        ['key' => 'business_timezone'],
        ['value' => 'Asia/Karachi', 'type' => 'string', 'group' => 'scheduling']
    );

    // 02:00 Asia/Karachi on 2027-07-20 is 21:00 UTC on 2027-07-19.
    ServiceBooking::factory()->confirmed()->create([
        'scheduled_slot_start' => '2027-07-19 21:00:00',
        'scheduled_slot_end' => '2027-07-19 22:00:00',
    ]);

    $this->actingAs($this->admin)->postJson('/api/v1/admin/holidays', [
        'date' => '2027-07-20',
    ])->assertStatus(422)->assertJsonPath('bookings_count', 1);

    $this->actingAs($this->admin)->postJson('/api/v1/admin/holidays', [
        'date' => '2027-07-19',
    ])->assertStatus(201);

    // 23:30-00:30 Asia/Karachi straddles midnight: blocks both local days.
    ServiceBooking::factory()->confirmed()->create([
        'scheduled_slot_start' => '2027-07-21 18:30:00', // 23:30 PKT
        'scheduled_slot_end' => '2027-07-21 19:30:00',   // 00:30 PKT next day
    ]);

    $this->actingAs($this->admin)->postJson('/api/v1/admin/holidays', [
        'date' => '2027-07-21',
    ])->assertStatus(422)->assertJsonPath('bookings_count', 1);

    $this->actingAs($this->admin)->postJson('/api/v1/admin/holidays', [
        'date' => '2027-07-22',
    ])->assertStatus(422)->assertJsonPath('bookings_count', 1);
});

test('holiday update moving to a blocked date is rejected but same date reason update is allowed', function () {
    BusinessSetting::query()->updateOrCreate(
        ['key' => 'business_timezone'],
        ['value' => 'Asia/Karachi', 'type' => 'string', 'group' => 'scheduling']
    );

    $holiday = Holiday::factory()->create(['date' => '2027-08-01', 'reason' => 'Old']);
    ServiceBooking::factory()->confirmed()->create([
        'scheduled_slot_start' => '2027-08-02 09:00:00',
        'scheduled_slot_end' => '2027-08-02 10:00:00',
    ]);

    $this->actingAs($this->admin)->putJson("/api/v1/admin/holidays/{$holiday->id}", [
        'date' => '2027-08-02',
        'reason' => 'Move to blocked day',
    ])->assertStatus(422)->assertJsonPath('bookings_count', 1);

    $this->actingAs($this->admin)->putJson("/api/v1/admin/holidays/{$holiday->id}", [
        'date' => '2027-08-01',
        'reason' => 'Updated reason only',
    ])->assertOk()->assertJsonPath('holiday.reason', 'Updated reason only');
});

test('holiday delete is always allowed and blocked create writes no audit log', function () {
    BusinessSetting::query()->updateOrCreate(
        ['key' => 'business_timezone'],
        ['value' => 'Asia/Karachi', 'type' => 'string', 'group' => 'scheduling']
    );

    $holiday = Holiday::factory()->create(['date' => '2027-08-10']);
    ServiceBooking::factory()->confirmed()->create([
        'scheduled_slot_start' => '2027-08-11 09:00:00',
        'scheduled_slot_end' => '2027-08-11 10:00:00',
    ]);

    $response = $this->actingAs($this->admin)->postJson('/api/v1/admin/holidays', [
        'date' => '2027-08-11',
        'reason' => 'Should be blocked',
    ]);

    $response->assertStatus(422);
    $this->assertDatabaseMissing('audit_logs', [
        'entity' => 'Holiday',
        'action' => 'created',
        'actor_id' => $this->admin->id,
        'metadata->date' => '2027-08-11',
    ]);

    $this->actingAs($this->admin)->deleteJson("/api/v1/admin/holidays/{$holiday->id}")
        ->assertOk();
});

test('after rescheduling booking away the holiday can be created', function () {
    BusinessSetting::query()->updateOrCreate(
        ['key' => 'business_timezone'],
        ['value' => 'Asia/Karachi', 'type' => 'string', 'group' => 'scheduling']
    );

    $service = Service::factory()->create(['is_published' => true]);
    $booking = ServiceBooking::factory()->confirmed()->create([
        'service_id' => $service->id,
        'scheduled_slot_start' => '2027-08-20 09:00:00',
        'scheduled_slot_end' => '2027-08-20 10:00:00',
    ]);

    $this->actingAs($this->admin)->postJson('/api/v1/admin/holidays', [
        'date' => '2027-08-20',
    ])->assertStatus(422);

    app(BookingService::class)->rescheduleBooking(
        $this->admin,
        $booking,
        Carbon::parse('2027-08-21 09:00:00', 'UTC'),
        Carbon::parse('2027-08-21 10:00:00', 'UTC'),
        isAdmin: true,
        reason: 'Move away for holiday'
    );

    $this->actingAs($this->admin)->postJson('/api/v1/admin/holidays', [
        'date' => '2027-08-20',
    ])->assertStatus(201);
});

test('holiday block bookings list is capped at 50', function () {
    BusinessSetting::query()->updateOrCreate(
        ['key' => 'business_timezone'],
        ['value' => 'Asia/Karachi', 'type' => 'string', 'group' => 'scheduling']
    );

    ServiceBooking::factory()->count(55)->create([
        'status' => 'confirmed',
        'scheduled_slot_start' => '2027-09-01 09:00:00',
        'scheduled_slot_end' => '2027-09-01 10:00:00',
    ]);

    $response = $this->actingAs($this->admin)->postJson('/api/v1/admin/holidays', [
        'date' => '2027-09-01',
    ]);

    $response->assertStatus(422)
        ->assertJsonPath('bookings_count', 55)
        ->assertJsonCount(50, 'bookings');
});
