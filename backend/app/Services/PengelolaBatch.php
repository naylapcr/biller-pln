<?php

namespace App\Services;

use App\Enums\Modul;
use App\Enums\StatusBatch;
use App\Enums\TingkatIssue;
use App\Exceptions\KonflikBatch;
use App\Jobs\ParseUploadJob;
use App\Models\Period;
use App\Models\StagingRow;
use App\Models\UploadBatch;
use App\Models\User;
use App\Parsers\HasilParsing;
use App\Parsers\KonteksParsing;
use App\Parsers\PembacaBerkas;
use App\Parsers\PenguraiBerkas;
use Illuminate\Contracts\Cache\Lock;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Throwable;

/**
 * Siklus batch unggahan (PRD bagian 4):
 * unggah → parse ke staging → validasi → pratinjau → commit atau batal → (rollback).
 * Data masuk tabel final dan skor hanya lewat commit batch yang lolos validasi.
 */
class PengelolaBatch
{
    public function __construct(
        private readonly PenguraiBerkas $pengurai,
        private readonly PenulisFakta $penulis,
        private readonly PenghitungSkor $skor,
    ) {}

    /** Langkah 1–2: simpan berkas asli, buat batch, jalankan parsing di antrean. */
    public function unggah(UploadedFile $berkas, Period $periode, ?Modul $modul, User $oleh): UploadBatch
    {
        if (! $periode->terbuka()) {
            throw new KonflikBatch("Periode {$periode->kode} sudah ditutup.");
        }

        $id = (string) Str::uuid();
        $ekstensi = strtolower($berkas->getClientOriginalExtension() ?: 'xlsx');
        $path = "{$periode->kode}/".($modul?->value ?? 'otomatis')."/{$id}.{$ekstensi}";
        // Disk S3 memakai 'throw' => false: gagal simpan hanya mengembalikan false, jadi wajib dicek.
        if (Storage::disk($this->disk())->putFileAs(dirname($path), $berkas, basename($path)) === false) {
            $alasan = $this->cobaSimpanLangsung($path, $berkas);
            if ($alasan !== null) {
                throw new KonflikBatch('Berkas gagal disimpan ke penyimpanan (Supabase Storage), jadi belum diproses. '
                    ."Alasan dari penyimpanan: {$alasan}. "
                    .'Periksa pengaturan penyimpanan di server, lalu unggah ulang.');
            }
        }

        $batch = UploadBatch::create([
            'id' => $id,
            'unggahan_id' => $id,
            'period_id' => $periode->id,
            'modul' => $modul,
            'modul_diminta' => $modul,
            'file_name' => $berkas->getClientOriginalName(),
            'storage_path' => $path,
            'checksum_sha256' => hash_file('sha256', $berkas->getRealPath()),
            'status' => StatusBatch::Diproses,
            'diunggah_oleh' => $oleh->id,
        ]);

        Audit::catat(Audit::UPLOAD_FILE, $batch, null, ['periode' => $periode->kode, 'modul' => $modul?->value, 'file' => $batch->file_name], $oleh->id);
        ParseUploadJob::dispatch($batch->id);

        return $batch;
    }

    /**
     * Ulangi simpan langsung lewat Flysystem agar galatnya terlihat (disk memakai 'throw' => false).
     * Mengembalikan null bila percobaan ulang berhasil, atau alasan singkat dari penyimpanan bila gagal.
     */
    private function cobaSimpanLangsung(string $path, UploadedFile $berkas): ?string
    {
        // Tanpa kunci, AWS SDK malah mencari kredensial ke 169.254.169.254 dan galatnya menyesatkan.
        $cfg = (array) config("filesystems.disks.{$this->disk()}");
        if (($cfg['driver'] ?? null) === 's3') {
            $kosong = array_keys(array_filter([
                'SUPABASE_S3_KEY' => blank($cfg['key'] ?? null),
                'SUPABASE_S3_SECRET' => blank($cfg['secret'] ?? null),
                'SUPABASE_S3_REGION' => blank($cfg['region'] ?? null),
                'AWS_BUCKET' => blank($cfg['bucket'] ?? null),
                'AWS_ENDPOINT' => blank($cfg['endpoint'] ?? null),
            ]));
            if ($kosong) {
                return 'variabel ini kosong di server: '.implode(', ', $kosong);
            }
        }

        $aliran = null;
        try {
            $aliran = fopen($berkas->getRealPath(), 'rb');
            Storage::disk($this->disk())->getDriver()->writeStream($path, $aliran);

            return null;
        } catch (Throwable $e) {
            report($e);
            // Cari galat AWS (kode + pesan, tanpa kunci rahasia) di rantai galat; bila tidak ada, pakai galat terdalam.
            for ($g = $e; $g; $g = $g->getPrevious()) {
                if (method_exists($g, 'getAwsErrorCode') && $g->getAwsErrorCode()) {
                    $status = method_exists($g, 'getStatusCode') && $g->getStatusCode() ? " (HTTP {$g->getStatusCode()})" : '';

                    return trim($g->getAwsErrorCode().$status.' '.(method_exists($g, 'getAwsErrorMessage') ? (string) $g->getAwsErrorMessage() : ''));
                }
                $e = $g;
            }

            return class_basename($e).': '.Str::limit($e->getMessage(), 220);
        } finally {
            if (is_resource($aliran)) {
                fclose($aliran);
            }
        }
    }

    /** Langkah 3–4: parse setiap sheet yang dikenali ke staging dan validasi. Satu batch per modul. */
    public function proses(UploadBatch $pertama): void
    {
        $mulai = microtime(true);
        $pertama->loadMissing('period');

        try {
            $berkas = new PembacaBerkas($this->pathLokal($pertama), (int) config('sipermon.baris_per_potongan'));
            $deteksi = array_values(array_filter(
                $this->pengurai->deteksi($berkas),
                fn ($d) => $pertama->modul_diminta === null || $d['modul'] === $pertama->modul_diminta,
            ));

            if (! $deteksi) {
                $hasil = new HasilParsing($pertama->modul_diminta ?? Modul::PascabayarTunggal, '-');
                $hasil->error(null, 'HEADER_MISMATCH', $pertama->modul_diminta
                    ? "Tidak ada sheet {$pertama->modul_diminta->label()} di berkas ini (judul dan header tidak cocok)."
                    : 'Tidak ada sheet yang dikenali. Pastikan berkas adalah ekspor ACMT dengan judul dan header asli.');
                $this->simpanHasil($pertama, $hasil, $mulai);

                return;
            }

            $ctx = KonteksParsing::untuk($pertama->period->kode);
            foreach ($deteksi as $i => $d) {
                $batch = $i === 0 ? $pertama : $pertama->replicate(['id', 'modul', 'sheet', 'ringkasan', 'status']);
                $batch->modul = $d['modul'];
                $batch->sheet = $d['sheet'];
                $batch->status = StatusBatch::Diproses;
                $batch->save();

                $this->simpanHasil($batch, $this->pengurai->urai($berkas, $d['sheet'], $d['modul'], $ctx), $mulai);
            }
        } catch (Throwable $e) {
            report($e);
            $hasil = new HasilParsing($pertama->modul ?? Modul::PascabayarTunggal, $pertama->sheet ?? '-');
            $hasil->error(null, 'GAGAL_PROSES', 'Berkas gagal diproses: '.Str::limit($e->getMessage(), 300));
            $this->simpanHasil($pertama, $hasil, $mulai);
        }
    }

    private function simpanHasil(UploadBatch $batch, HasilParsing $hasil, float $mulai): void
    {
        // DUPLICATE_FILE_HASH: berkas yang sama sudah di-commit untuk modul ini.
        $kembar = $batch->modul === null ? null : UploadBatch::query()->committed()
            ->where('checksum_sha256', $batch->checksum_sha256)
            ->where('modul', $batch->modul->value)
            ->whereKeyNot($batch->id)
            ->first();
        if ($kembar) {
            $hasil->error(null, 'DUPLICATE_FILE_HASH', "Berkas yang sama sudah di-commit pada {$kembar->committed_at?->format('d/m/Y H:i')} ({$kembar->file_name}).");
        }

        DB::transaction(function () use ($batch, $hasil) {
            $batch->stagingRows()->delete();
            $batch->issues()->delete();

            $sekarang = now();
            foreach (array_chunk($hasil->baris, 500) as $potongan) {
                StagingRow::insert(array_map(fn ($b) => [
                    'batch_id' => $batch->id,
                    'sheet' => $hasil->sheet,
                    'row_number' => $b['row_number'],
                    'data' => json_encode($b['data'], JSON_UNESCAPED_UNICODE),
                    'created_at' => $sekarang,
                ], $potongan));
            }
            foreach (array_chunk($hasil->issues, 500) as $potongan) {
                DB::table('upload_row_issues')->insert(array_map(fn ($i) => [
                    ...$i,
                    'nilai' => $i['nilai'] === null ? null : json_encode($i['nilai'], JSON_UNESCAPED_UNICODE),
                    'batch_id' => $batch->id,
                    'created_at' => $sekarang,
                ], $potongan));
            }

            $batch->update([
                'status' => $hasil->adaError() ? StatusBatch::Gagal : StatusBatch::SiapCommit,
                'ringkasan' => $hasil->ringkasan + [
                    'issues' => [
                        'error' => $hasil->jumlah(TingkatIssue::Error),
                        'warning' => $hasil->jumlah(TingkatIssue::Warning),
                        'info' => $hasil->jumlah(TingkatIssue::Info),
                        'per_kode' => $hasil->jumlahPerKode(),
                    ],
                ],
            ]);
        });

        Log::info('sipermon.batch.diproses', [
            'batch_id' => $batch->id,
            'modul' => $hasil->modul->value,
            'baris' => count($hasil->baris),
            'issues' => count($hasil->issues),
            'durasi_detik' => round(microtime(true) - $mulai, 2),
        ]);
    }

    /** Langkah 6–7: tulis ke tabel final dalam satu transaksi, gantikan batch lama, hitung ulang skor. */
    public function commit(UploadBatch $batch, User $oleh): UploadBatch
    {
        $batch->loadMissing('period');
        $this->pastikanPeriodeTerbuka($batch);
        if ($batch->status !== StatusBatch::SiapCommit) {
            throw new KonflikBatch("Batch berstatus {$batch->status->label()} tidak bisa di-commit.");
        }

        $lama = $this->dalamKunci($batch, function () use ($batch) {
            return DB::transaction(function () use ($batch) {
                $this->kunciDb($batch);
                $batch->refresh();
                if ($batch->status !== StatusBatch::SiapCommit) {
                    throw new KonflikBatch('Batch sudah diproses oleh permintaan lain.');
                }

                $lama = UploadBatch::query()->committed()
                    ->where('period_id', $batch->period_id)
                    ->where('modul', $batch->modul->value)
                    ->lockForUpdate()
                    ->first();
                if ($lama) {
                    $this->penulis->hapus($lama);
                    $lama->update(['status' => StatusBatch::Digantikan, 'superseded_by' => $batch->id]);
                }

                // Baris yang pernah dibatalkan satu per satu tetap di luar tabel final saat commit ulang.
                $jumlah = $this->penulis->tulis($batch, $this->tanpaBarisDibatalkan($batch, $this->dataStaging($batch)));
                $batch->update([
                    'status' => StatusBatch::Committed,
                    'committed_at' => now(),
                    'ringkasan' => array_merge($batch->ringkasan ?? [], ['baris_ditulis' => $jumlah]),
                ]);
                $batch->stagingRows()->delete();

                return $lama;
            });
        });

        $this->skor->hitung($batch->period);
        Audit::catat(Audit::COMMIT_BATCH, $batch, $lama ? ['batch_digantikan' => $lama->id] : null, [
            'periode' => $batch->period->kode, 'modul' => $batch->modul->value, 'baris' => $batch->ringkasan['baris_ditulis'] ?? null,
        ], $oleh->id);

        return $batch->refresh();
    }

    /** Batalkan batch yang belum di-commit. */
    public function batal(UploadBatch $batch, User $oleh): void
    {
        if (! in_array($batch->status, [StatusBatch::SiapCommit, StatusBatch::Gagal], true)) {
            throw new KonflikBatch("Batch berstatus {$batch->status->label()} tidak bisa dibatalkan.");
        }

        DB::transaction(function () use ($batch) {
            $batch->stagingRows()->delete();
            $batch->update(['status' => StatusBatch::Dibatalkan]);
        });
        Audit::catat(Audit::CANCEL_BATCH, $batch, null, ['modul' => $batch->modul?->value], $oleh->id);
    }

    /**
     * Batalkan commit (rollback) tanpa menghapus data: data batch dikeluarkan dari tabel final, lalu batch
     * kembali ke Siap Commit (berkas asli diurai ulang ke staging) sehingga bisa di-commit ulang dari web.
     * Batch yang dulu digantikannya dipulihkan (bila ada). Hanya selama periode terbuka.
     */
    public function rollback(UploadBatch $batch, User $oleh): ?UploadBatch
    {
        $mulai = microtime(true);
        $batch->loadMissing('period');
        $this->pastikanPeriodeTerbuka($batch);
        if ($batch->status !== StatusBatch::Committed) {
            throw new KonflikBatch('Hanya batch yang sudah di-commit yang bisa dibatalkan commit-nya.');
        }
        $ctx = KonteksParsing::untuk($batch->period->kode);

        // Urai ulang berkas di luar transaksi (bisa memakan waktu): batch ini untuk staging, batch sebelumnya untuk dipulihkan.
        try {
            $hasilIni = $this->pengurai->urai(new PembacaBerkas($this->pathLokal($batch), (int) config('sipermon.baris_per_potongan')), $batch->sheet, $batch->modul, $ctx);
        } catch (Throwable $e) {
            report($e);
            throw new KonflikBatch('Berkas asli batch ini tidak bisa dibaca ulang, jadi commit tidak dapat dibatalkan. Batalkan per baris saja.');
        }

        $sebelumnya = UploadBatch::query()
            ->where('superseded_by', $batch->id)
            ->where('status', StatusBatch::Digantikan->value)
            ->first();
        $dataSebelumnya = null;
        if ($sebelumnya) {
            try {
                $hasil = $this->pengurai->urai(
                    new PembacaBerkas($this->pathLokal($sebelumnya), (int) config('sipermon.baris_per_potongan')),
                    $sebelumnya->sheet,
                    $sebelumnya->modul,
                    $ctx,
                );
            } catch (Throwable $e) {
                report($e);
                throw new KonflikBatch('Berkas asli batch sebelumnya tidak bisa dibaca ulang, jadi commit tidak dapat dibatalkan. Batalkan per baris saja.');
            }
            $dataSebelumnya = iterator_to_array($this->tanpaBarisDibatalkan($sebelumnya, array_column($hasil->baris, 'data')), false);
        }

        $this->dalamKunci($batch, fn () => DB::transaction(function () use ($batch, $sebelumnya, $dataSebelumnya) {
            $this->kunciDb($batch);
            $this->penulis->hapus($batch);
            $batch->update(['status' => StatusBatch::Diproses, 'committed_at' => null]);

            if ($sebelumnya) {
                $this->penulis->tulis($sebelumnya, $dataSebelumnya);
                $sebelumnya->update(['status' => StatusBatch::Committed, 'superseded_by' => null]);
            }
        }));

        // Kembalikan ke staging; daftar baris yang dibatalkan tetap disimpan di ringkasan batch.
        $simpan = array_intersect_key($batch->ringkasan ?? [], array_flip(['dibatalkan']));
        $this->simpanHasil($batch, $hasilIni, $mulai);
        $batch->refresh()->update(['ringkasan' => array_merge($batch->ringkasan ?? [], $simpan)]);

        $this->skor->hitung($batch->period);
        Audit::catat(Audit::ROLLBACK_BATCH, $batch, ['status' => 'committed'], [
            'status' => $batch->status->value, 'batch_dipulihkan' => $sebelumnya?->id,
        ], $oleh->id);

        return $sebelumnya?->refresh();
    }

    /**
     * Batalkan satu baris data batch committed tanpa menghapusnya: baris dikeluarkan dari tabel final
     * (tidak ikut skor) dan isinya disimpan di ringkasan batch agar bisa di-commit ulang.
     *
     * @return array<string, mixed> isi baris yang dibatalkan
     *
     * @throws KonflikBatch
     */
    public function batalkanBaris(UploadBatch $batch, int $barisId, string $alasan, User $oleh): array
    {
        $this->pastikanCommitted($batch);

        $baris = $this->dalamKunci($batch, fn () => DB::transaction(function () use ($batch, $barisId, $alasan, $oleh) {
            $this->kunciDb($batch);
            $baris = $this->penulis->hapusBaris($batch, $barisId);
            if ($baris === null) {
                throw new KonflikBatch('Baris tidak ditemukan atau sudah dibatalkan.');
            }
            $ringkasan = $batch->refresh()->ringkasan ?? [];
            $ringkasan['dibatalkan'] = [...($ringkasan['dibatalkan'] ?? []), [
                'kunci' => (string) Str::uuid(),
                'tanda' => PenulisFakta::tanda($batch->modul, $baris),
                'data' => array_diff_key($baris, ['id' => true]),
                'alasan' => $alasan,
                'oleh' => $oleh->nama,
                'waktu' => now()->toIso8601String(),
            ]];
            $batch->update(['ringkasan' => $ringkasan]);

            return $baris;
        }));

        $this->skor->hitung($batch->period);
        Audit::catat(Audit::CANCEL_ROW, $batch, array_diff_key($baris, ['raw' => true]), [
            'tabel' => PenulisFakta::tabel($batch->modul), 'baris_id' => $barisId, 'alasan' => $alasan,
        ], $oleh->id);

        return $baris;
    }

    /**
     * Commit ulang satu baris yang sebelumnya dibatalkan: baris kembali ke tabel final dan ikut skor.
     *
     * @return array<string, mixed> isi baris
     *
     * @throws KonflikBatch
     */
    public function commitUlangBaris(UploadBatch $batch, string $kunci, User $oleh): array
    {
        $this->pastikanCommitted($batch);

        $entri = $this->dalamKunci($batch, fn () => DB::transaction(function () use ($batch, $kunci) {
            $this->kunciDb($batch);
            $ringkasan = $batch->refresh()->ringkasan ?? [];
            $daftar = $ringkasan['dibatalkan'] ?? [];
            $i = array_search($kunci, array_column($daftar, 'kunci'), true);
            if ($i === false) {
                throw new KonflikBatch('Baris tidak ditemukan atau sudah di-commit ulang.');
            }
            $entri = $daftar[$i];
            $this->penulis->tulisUlangBaris($batch, $entri['data']);
            array_splice($daftar, $i, 1);
            $ringkasan['dibatalkan'] = $daftar;
            $batch->update(['ringkasan' => $ringkasan]);

            return $entri;
        }));

        $this->skor->hitung($batch->period);
        Audit::catat(Audit::RECOMMIT_ROW, $batch, ['alasan_batal' => $entri['alasan']], array_diff_key($entri['data'], ['raw' => true]), $oleh->id);

        return $entri['data'];
    }

    private function pastikanCommitted(UploadBatch $batch): void
    {
        $batch->loadMissing('period');
        $this->pastikanPeriodeTerbuka($batch);
        if ($batch->status !== StatusBatch::Committed) {
            throw new KonflikBatch('Baris hanya bisa dibatalkan atau di-commit ulang pada batch yang berstatus Committed.');
        }
    }

    /**
     * Lewati baris yang pernah dibatalkan satu per satu (dicocokkan lewat tanda barisnya).
     *
     * @param  iterable<array<string, mixed>>  $data
     * @return \Generator<array<string, mixed>>
     */
    private function tanpaBarisDibatalkan(UploadBatch $batch, iterable $data): \Generator
    {
        $sisa = array_count_values(array_column($batch->ringkasan['dibatalkan'] ?? [], 'tanda'));
        foreach ($data as $d) {
            $t = PenulisFakta::tanda($batch->modul, $d);
            if (($sisa[$t] ?? 0) > 0) {
                $sisa[$t]--;

                continue;
            }
            yield $d;
        }
    }

    /** @return \Generator<array<string, mixed>> */
    private function dataStaging(UploadBatch $batch): \Generator
    {
        foreach ($batch->stagingRows()->orderBy('row_number')->lazyById(1000) as $row) {
            yield $row->data;
        }
    }

    private function pastikanPeriodeTerbuka(UploadBatch $batch): void
    {
        if (! $batch->period->terbuka()) {
            throw new KonflikBatch("Periode {$batch->period->kode} sudah ditutup; data terkunci.");
        }
    }

    /** Hanya satu commit/rollback per (periode, modul) yang boleh berjalan. */
    private function dalamKunci(UploadBatch $batch, callable $fn): mixed
    {
        /** @var Lock $kunci */
        $kunci = Cache::lock("sipermon:commit:{$batch->period_id}:{$batch->modul->value}", 120);
        if (! $kunci->get()) {
            throw new KonflikBatch('Commit lain untuk periode dan modul ini sedang berjalan. Coba lagi sebentar.');
        }

        try {
            return $fn();
        } finally {
            $kunci->release();
        }
    }

    /** PostgreSQL: advisory lock transaksi sebagai pengaman tambahan antarserver. */
    private function kunciDb(UploadBatch $batch): void
    {
        if (DB::getDriverName() === 'pgsql') {
            DB::select('SELECT pg_advisory_xact_lock(?, hashtext(?))', [$batch->period_id, $batch->modul->value]);
        }
    }

    private function disk(): string
    {
        return (string) config('sipermon.disk_unggahan');
    }

    /** Path lokal berkas asli; berkas di penyimpanan jarak jauh (Supabase/S3) diunduh ke folder sementara. */
    private function pathLokal(UploadBatch $batch): string
    {
        $disk = Storage::disk($this->disk());
        if (config("filesystems.disks.{$this->disk()}.driver") === 'local') {
            return $disk->path($batch->storage_path);
        }

        $tmp = storage_path('app/tmp/'.basename($batch->storage_path));
        if (! is_file($tmp) || filesize($tmp) === 0) {
            $aliran = $disk->readStream($batch->storage_path);
            if (! $aliran) {
                throw new \RuntimeException('Berkas asli tidak ditemukan di penyimpanan (kemungkinan gagal tersimpan saat diunggah). Unggah ulang berkasnya.');
            }
            @mkdir(dirname($tmp), 0775, true);
            file_put_contents($tmp, $aliran);
        }

        return $tmp;
    }
}
