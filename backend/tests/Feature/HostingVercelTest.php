<?php

use App\Jobs\MarkAbsentJob;
use App\Jobs\PurgeStagingJob;
use Illuminate\Http\Middleware\TrustProxies;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\Route;

test('rute cron tersembunyi bila CRON_SECRET belum diisi atau kunci salah', function () {
    Bus::fake();

    config(['sipermon.cron_secret' => null]);
    $this->get('/cron/catat-alpa')->assertNotFound();
    $this->get('/cron/catat-alpa', ['Authorization' => 'Bearer '])->assertNotFound();

    config(['sipermon.cron_secret' => 'rahasia-panjang']);
    $this->get('/cron/catat-alpa')->assertNotFound();
    $this->get('/cron/bersihkan-staging', ['Authorization' => 'Bearer salah'])->assertNotFound();

    Bus::assertNothingDispatched();
});

test('Vercel Cron dengan kunci benar menjalankan catat alpa dan bersihkan staging', function () {
    Bus::fake();
    config(['sipermon.cron_secret' => 'rahasia-panjang']);

    $this->get('/cron/catat-alpa', ['Authorization' => 'Bearer rahasia-panjang'])
        ->assertOk()->assertJson(['ok' => true, 'tugas' => 'catat-alpa']);
    $this->get('/cron/bersihkan-staging', ['Authorization' => 'Bearer rahasia-panjang'])
        ->assertOk()->assertJson(['ok' => true, 'tugas' => 'bersihkan-staging']);

    Bus::assertDispatchedSync(MarkAbsentJob::class);
    Bus::assertDispatchedSync(PurgeStagingJob::class);
});

test('di balik proxy tepercaya Laravel mengenali HTTPS dan IP asli pengguna, tanpa proxy header palsu diabaikan', function () {
    Route::get('/_uji-proksi', fn (Request $r) => ['https' => $r->secure(), 'ip' => $r->ip()]);
    $header = ['X-Forwarded-Proto' => 'https', 'X-Forwarded-For' => '203.0.113.7'];

    // Tanpa TRUSTED_PROXIES (laptop/lokal): header bisa dipalsukan pengguna, jadi tidak dipercaya.
    $this->get('/_uji-proksi', $header)->assertExactJson(['https' => false, 'ip' => '127.0.0.1']);

    // Vercel (TRUSTED_PROXIES=*): header dari proxy Vercel dipercaya.
    TrustProxies::at('*');
    try {
        $this->get('/_uji-proksi', $header)->assertExactJson(['https' => true, 'ip' => '203.0.113.7']);
    } finally {
        TrustProxies::flushState();
    }
});
