<?php

namespace App\Http\Controllers;

use App\Jobs\MarkAbsentJob;
use App\Jobs\PurgeStagingJob;
use App\Services\LayananAbsensi;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Pengganti scheduler (`php artisan schedule:run`) untuk hosting tanpa cron server, misalnya Vercel.
 * Vercel Cron memanggil rute ini dengan header `Authorization: Bearer <CRON_SECRET>`. Tanpa kunci yang
 * benar, atau bila CRON_SECRET belum diisi, rute membalas 404 seolah-olah tidak ada.
 */
class CronController extends Controller
{
    /** Catat alpa hari ini (WIB) untuk Biller dan Koordinator yang belum absen. */
    public function catatAlpa(Request $request): JsonResponse
    {
        $this->izinkan($request);
        MarkAbsentJob::dispatchSync();

        return response()->json(['ok' => true, 'tugas' => 'catat-alpa', 'tanggal' => LayananAbsensi::hariIni()->toDateString()]);
    }

    /** Hapus staging batch yang sudah selesai dan staging berumur lebih dari 30 hari. */
    public function bersihkanStaging(Request $request): JsonResponse
    {
        $this->izinkan($request);
        PurgeStagingJob::dispatchSync();

        return response()->json(['ok' => true, 'tugas' => 'bersihkan-staging']);
    }

    private function izinkan(Request $request): void
    {
        $rahasia = (string) config('sipermon.cron_secret');

        abort_if($rahasia === '' || ! hash_equals('Bearer '.$rahasia, (string) $request->header('Authorization')), 404);
    }
}
