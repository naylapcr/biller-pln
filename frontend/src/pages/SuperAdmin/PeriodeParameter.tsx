import { Head, router, useForm, usePage } from '@inertiajs/react';
import { Calendar, LoaderCircle, LocateFixed, Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';

import { ChipSyarat, type SyaratTutup } from '@/components/superadmin/KartuKesiapanTutup';
import ModalTutupPeriode from '@/components/superadmin/ModalTutupPeriode';
import PeriodeTerkunci, { type RingkasanFinal } from '@/components/superadmin/PeriodeTerkunci';
import EmptyState from '@/components/ui/EmptyState';
import FormDialog from '@/components/ui/FormDialog';
import FormField from '@/components/ui/FormField';
import Kartu from '@/components/ui/Kartu';
import Notice from '@/components/ui/Notice';
import PageHeader from '@/components/ui/PageHeader';
import StatusChip from '@/components/ui/StatusChip';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { layoutSuperAdmin } from '@/layouts/SuperAdminLayout/SuperAdminLayout';
import { formatNumber, formatTanggal, formatTanggalWaktu } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { PageProps } from '@/types';

interface Parameter {
    w_realisasi: number;
    w_eviden: number;
    w_kecepatan: number;
    jam_kerja_per_hari: number;
    sla_plg_per_jam: number;
    toleransi_kwh: number;
    kdbaca_normal: string[];
    prabayar_mulai: number;
    prabayar_selesai: number;
    bobot_bonus_j: number;
    bobot_kehadiran: number;
    nilai_izin_tanpa_foto: number;
    nilai_terlambat: number;
    jam_masuk: string;
    jam_pulang: string;
    kantor_lat: number | null;
    kantor_lng: number | null;
    radius_absen_m: number;
    ambang_grade_a: number;
    ambang_kritis: number;
    jumlah_top: number;
    jumlah_bottom: number;
}

type Props = PageProps<{
    daftar: { kode: string; nama: string; terbuka: boolean }[];
    periode: {
        kode: string;
        nama: string;
        terbuka: boolean;
        ditutup_at: string | null;
        penutup: string | null;
        jadwal_prabayar: [string, string];
        batch_committed: string[];
        jumlah_skor: number;
    } | null;
    parameter: Parameter | null;
    kesiapan: SyaratTutup[];
    ringkasanFinal: RingkasanFinal | null;
    diubah: Record<string, { oleh: string | null; waktu: string | null }>;
}>;

/** Satu baris pengaturan vertikal: label dan keterangan di kiri, isian kompak di kanan. */
function BarisPengaturan({
    id,
    label,
    keterangan,
    error,
    dot,
    lebar = 'sm:w-44',
    children,
}: {
    id?: string;
    label: string;
    keterangan?: ReactNode;
    error?: string;
    dot?: string;
    lebar?: string;
    children: ReactNode;
}) {
    return (
        <div className="flex flex-col gap-2 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
            <div className="min-w-0 flex-1">
                {id ? (
                    <label htmlFor={id} className="flex items-center gap-2 text-[13px] font-semibold text-ink">
                        {dot && <span className={cn('h-2 w-2 shrink-0 rounded-full', dot)} />}
                        {label}
                    </label>
                ) : (
                    <p className="flex items-center gap-2 text-[13px] font-semibold text-ink">
                        {dot && <span className={cn('h-2 w-2 shrink-0 rounded-full', dot)} />}
                        {label}
                    </p>
                )}
                {keterangan && <p className="mt-0.5 text-xs leading-relaxed text-muted-ink">{keterangan}</p>}
                {error && <p className="mt-1 text-xs font-medium text-error-ink">{error}</p>}
            </div>
            <div className={cn('shrink-0', lebar)}>{children}</div>
        </div>
    );
}

/** 03.4 Periode & Parameter, dan 04.2 Periode Ditutup. */
export default function PeriodeParameter() {
    const { daftar, periode, parameter, kesiapan, ringkasanFinal, diubah } = usePage<Props>().props;
    const [tutup, setTutup] = useState(false);
    const [buka, setBuka] = useState(false);
    const [hitung, setHitung] = useState(false);

    if (!periode || !parameter) {
        return (
            <>
                <Head title="Periode & Parameter" />
                <PageHeader title="Periode & Parameter" />
                <EmptyState icon={Calendar} title="Belum ada periode" action={<Button onClick={() => setBuka(true)}>Buka Periode</Button>}>
                    Buka periode BLTH pertama. Parameter diisi otomatis dari nilai bawaan sistem.
                </EmptyState>
                <DialogBukaPeriode open={buka} onOpenChange={setBuka} />
            </>
        );
    }

    const pilihPeriode = (
        <NativeSelect className="w-52" aria-label="Periode" value={periode.kode} onChange={(e) => router.get(route('pengaturan.periode.index'), { periode: e.target.value })}>
            {daftar.map((p) => (
                <option key={p.kode} value={p.kode}>
                    BLTH {p.kode} · {p.terbuka ? 'Terbuka' : 'Ditutup'}
                </option>
            ))}
        </NativeSelect>
    );

    if (!periode.terbuka) {
        return (
            <>
                <Head title={`Periode ${periode.kode}`} />
                <PageHeader
                    title={`BLTH ${periode.kode} · ${periode.nama}`}
                    description={`Ditutup pada ${formatTanggalWaktu(periode.ditutup_at)} oleh ${periode.penutup ?? '–'} (Super Admin)`}
                    actions={
                        <>
                            {pilihPeriode}
                            <StatusChip label="Periode Terkunci" tone="neutral" className="bg-line text-slate-ink" />
                            <Button variant="success" asChild>
                                <a href={route('pengaturan.periode.unduh', { kode: periode.kode, format: 'xlsx' })}>Ekspor Laporan Final XLSX</a>
                            </Button>
                            <Button asChild>
                                <a href={route('pengaturan.periode.unduh', { kode: periode.kode, format: 'pdf' })}>Ekspor PDF Resmi</a>
                            </Button>
                        </>
                    }
                />
                <div className="grid gap-[18px]">
                    <PeriodeTerkunci
                        kode={periode.kode}
                        nama={periode.nama}
                        jumlah={periode.jumlah_skor}
                        bobot={`${formatNumber(parameter.w_realisasi)}/${formatNumber(parameter.w_eviden)}/${formatNumber(parameter.w_kecepatan)} · Kehadiran ${formatNumber(parameter.bobot_kehadiran ?? 0)}% · Bonus J +${formatNumber(parameter.bobot_bonus_j, 1)} · Ambang ${formatNumber(parameter.ambang_grade_a)}/${formatNumber(parameter.ambang_kritis)}`}
                        ringkasan={ringkasanFinal}
                    />
                </div>
            </>
        );
    }

    return (
        <>
            <Head title="Periode & Parameter" />
            <PageHeader
                title="Periode & Parameter"
                description="Atur periode BLTH dan bobot penilaian kinerja biller. Perubahan parameter otomatis menghitung ulang skor."
                actions={
                    <>
                        <Button
                            variant="secondary"
                            disabled={hitung}
                            onClick={() =>
                                router.post(route('pengaturan.periode.recalculate', periode.kode), {}, { preserveScroll: true, onStart: () => setHitung(true), onFinish: () => setHitung(false) })
                            }
                        >
                            {hitung && <LoaderCircle className="animate-spin" />}
                            Hitung Ulang Skor
                        </Button>
                        <Button variant="secondary" onClick={() => setBuka(true)}>
                            <Plus />
                            Buka Periode
                        </Button>
                    </>
                }
            />

            <div className="grid max-w-3xl gap-5">
                <section className="grid gap-2 rounded-2xl border border-line bg-white px-5 py-4 shadow-kartu">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2.5">
                            <span className="text-xs font-medium text-muted-ink">Periode Aktif</span>
                            <span className="text-[15px] font-bold text-ink">
                                BLTH {periode.kode} ({periode.nama})
                            </span>
                            <StatusChip titik label="Terbuka" tone="success" />
                        </div>
                        {daftar.length > 1 && pilihPeriode}
                    </div>
                    <p className="text-xs text-muted-ink">Rumus skor: (100% − b) × rata-rata modul + b × kehadiran + bonus Hari J (maks. 100).</p>
                </section>

                <FormParameter key={periode.kode} kode={periode.kode} parameter={parameter} jadwal={periode.jadwal_prabayar} diubah={diubah} />

                <section className="grid gap-3.5 rounded-2xl border border-error-line bg-white p-5 shadow-kartu">
                    <div>
                        <h2 className="text-section-title text-ink">Penutupan Periode BLTH {periode.kode}</h2>
                        <p className="mt-0.5 text-xs text-muted-ink">Setelah ditutup, skor final dikunci dan unggah data, rollback, serta ubah parameter tidak dapat dilakukan lagi.</p>
                    </div>
                    <ChipSyarat syarat={kesiapan} />
                    <div className="flex justify-end border-t border-line pt-3.5">
                        <Button variant="destructive" onClick={() => setTutup(true)}>
                            Tutup Periode & Kunci Final
                        </Button>
                    </div>
                </section>
            </div>

            <ModalTutupPeriode open={tutup} onOpenChange={setTutup} kode={periode.kode} syarat={kesiapan} />
            <DialogBukaPeriode open={buka} onOpenChange={setBuka} />
        </>
    );
}

PeriodeParameter.layout = layoutSuperAdmin;

/** Empat kartu pengaturan vertikal dengan satu bar simpan terpadu di bagian bawah. */
function FormParameter({ kode, parameter, jadwal, diubah }: { kode: string; parameter: Parameter; jadwal: [string, string]; diubah: Props['diubah'] }) {
    const form = useForm({
        ...parameter,
        kdbaca_normal: parameter.kdbaca_normal.join(', '),
        kantor_lat: parameter.kantor_lat === null ? '' : String(parameter.kantor_lat),
        kantor_lng: parameter.kantor_lng === null ? '' : String(parameter.kantor_lng),
    });
    const [lokasiSaya, setLokasiSaya] = useState<{ memuat: boolean; pesan: string | null }>({ memuat: false, pesan: null });
    const pakaiLokasiSaya = () => {
        if (!('geolocation' in navigator)) {
            setLokasiSaya({ memuat: false, pesan: 'Browser ini tidak mendukung lokasi.' });
            return;
        }
        setLokasiSaya({ memuat: true, pesan: null });
        navigator.geolocation.getCurrentPosition(
            (p) => {
                form.setData((d) => ({ ...d, kantor_lat: p.coords.latitude.toFixed(7), kantor_lng: p.coords.longitude.toFixed(7) }));
                setLokasiSaya({ memuat: false, pesan: `Titik terisi (akurasi ±${Math.round(p.coords.accuracy)} m). Tekan "Simpan Parameter" agar berlaku untuk absensi.` });
            },
            () => setLokasiSaya({ memuat: false, pesan: 'Lokasi tidak didapat. Izinkan akses lokasi lalu coba lagi.' }),
            { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
        );
    };

    const total = Number(form.data.w_realisasi) + Number(form.data.w_eviden) + Number(form.data.w_kecepatan);
    const totalPas = Math.abs(total - 100) <= 0.01;
    // Titik kantor baru berlaku setelah disimpan; tampilkan statusnya agar tidak terlewat.
    const titikTersimpan = parameter.kantor_lat !== null && parameter.kantor_lng !== null;
    const beda = (isi: unknown, simpan: number | null) =>
        String(isi ?? '').trim() === '' ? simpan !== null : simpan === null || Math.abs(Number(isi) - simpan) > 1e-7;
    const titikBerubah = beda(form.data.kantor_lat, parameter.kantor_lat) || beda(form.data.kantor_lng, parameter.kantor_lng);
    const adaGalat = Object.keys(form.errors).length > 0;

    const isian = (k: keyof Parameter, opsi: { step?: string; satuan?: string; className?: string } = {}) => (
        <div className="relative">
            <Input
                id={k}
                type="number"
                step={opsi.step ?? 'any'}
                title={diubah[k] ? `Diubah ${diubah[k].oleh} · ${formatTanggalWaktu(diubah[k].waktu)}` : undefined}
                className={cn(
                    '[appearance:textfield] font-mono font-semibold tabular-nums [&::-webkit-inner-spin-button]:appearance-none',
                    opsi.satuan ? 'pr-16' : 'pr-3',
                    opsi.className,
                )}
                value={String(form.data[k as keyof typeof form.data] ?? '')}
                onChange={(e) => form.setData(k as never, e.target.value as never)}
            />
            {opsi.satuan && <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 font-mono text-[11px] text-muted-ink">{opsi.satuan}</span>}
        </div>
    );

    const barisAngka = (
        k: keyof Parameter,
        label: string,
        opsi: { step?: string; satuan?: string; keterangan?: ReactNode; dot?: string; lebar?: string } = {},
    ) => (
        <BarisPengaturan
            id={k}
            label={label}
            keterangan={opsi.keterangan}
            error={form.errors[k as keyof typeof form.errors]}
            dot={opsi.dot}
            lebar={opsi.lebar}
        >
            {isian(k, { step: opsi.step, satuan: opsi.satuan })}
        </BarisPengaturan>
    );

    const simpan = () => {
        form.transform((d) => ({
            ...d,
            kdbaca_normal: String(d.kdbaca_normal).split(',').map((s) => s.trim()).filter(Boolean),
            kantor_lat: String(d.kantor_lat).trim() === '' ? null : d.kantor_lat,
            kantor_lng: String(d.kantor_lng).trim() === '' ? null : d.kantor_lng,
        }));
        form.put(route('pengaturan.periode.rules', kode), { preserveScroll: true });
    };

    return (
        <form
            className="grid gap-5"
            onSubmit={(e) => {
                e.preventDefault();
                simpan();
            }}
        >
            {adaGalat && (
                <Notice tone="danger">
                    Parameter belum tersimpan. Periksa isian bertanda merah: {Object.values(form.errors).join(' ')}
                </Notice>
            )}

            <Kartu
                judul="Bobot & Standar Pascabayar"
                subjudul="Nilai pascabayar dipotong rasio Baca Ulang dan AP2T secara terpisah."
                aksi={<StatusChip label={`Total ${formatNumber(total)}%`} tone={totalPas ? 'success' : 'danger'} />}
            >
                <div className="-mb-1 divide-y divide-line border-t border-line">
                    {barisAngka('w_realisasi', 'Bobot Realisasi / Stan', { satuan: '%' })}
                    {barisAngka('w_eviden', 'Bobot Eviden (Foto)', { satuan: '%' })}
                    {barisAngka('w_kecepatan', 'Bobot Kecepatan', { satuan: '%' })}
                    {barisAngka('sla_plg_per_jam', 'Standar Kecepatan', {
                        satuan: 'plg/jam',
                        keterangan: 'Standar baku 33,3 plg/jam (200 plg ÷ 6 jam).',
                    })}
                    {barisAngka('jam_kerja_per_hari', 'Jam Kerja per Hari', { satuan: 'jam' })}
                    {barisAngka('toleransi_kwh', 'Toleransi Baca Ulang', { satuan: 'kWh' })}
                </div>
                {!totalPas && <p className="text-xs font-medium text-pln-red">Total bobot realisasi, eviden, dan kecepatan harus 100%.</p>}
            </Kartu>

            <Kartu
                judul="Bonus Hari J & Prabayar"
                subjudul={`Jadwal prabayar periode ini: ${formatTanggal(jadwal[0], 'd MMM')} – ${formatTanggal(jadwal[1], 'd MMM yyyy')}.`}
            >
                <div className="-mb-1 divide-y divide-line border-t border-line">
                    {barisAngka('bobot_bonus_j', 'Batas Maks. Bonus Hari J', {
                        satuan: 'poin',
                        keterangan: 'Proporsional terhadap pelanggan Hari J terbaca ÷ total pelanggan biller × 100.',
                    })}
                    <BarisPengaturan
                        id="kdbaca_normal"
                        label="Kode Baca Normal (KDBACA)"
                        keterangan="Pisahkan dengan koma jika lebih dari satu."
                        error={form.errors.kdbaca_normal}
                    >
                        <Input
                            id="kdbaca_normal"
                            className="font-mono font-semibold"
                            value={form.data.kdbaca_normal}
                            onChange={(e) => form.setData('kdbaca_normal', e.target.value)}
                        />
                    </BarisPengaturan>
                    {barisAngka('prabayar_mulai', 'Tanggal Mulai Prabayar', { step: '1', satuan: 'tgl' })}
                    {barisAngka('prabayar_selesai', 'Tanggal Selesai Prabayar', { step: '1', satuan: 'tgl' })}
                </div>
            </Kartu>

            <Kartu
                judul="Kehadiran & Lokasi Kantor"
                subjudul="Kehadiran dihitung dari bulan kerja (bulan sebelum BLTH). Absen hadir hanya diterima di dalam radius kantor."
                aksi={
                    titikBerubah ? (
                        <StatusChip titik tone="waiting" label="Titik belum disimpan" />
                    ) : titikTersimpan ? (
                        <StatusChip titik tone="success" label="Titik tersimpan" />
                    ) : (
                        <StatusChip titik tone="danger" label="Titik belum diatur" />
                    )
                }
            >
                <div className="-mb-1 divide-y divide-line border-t border-line">
                    {barisAngka('bobot_kehadiran', 'Bobot Kehadiran', {
                        satuan: '%',
                        keterangan: 'Komponen b pada rumus skor akhir.',
                    })}
                    {barisAngka('nilai_terlambat', 'Nilai Terlambat / Pulang Cepat', {
                        satuan: '/100',
                        keterangan: 'Berlaku juga bila biller tidak melakukan absen pulang.',
                    })}
                    {barisAngka('nilai_izin_tanpa_foto', 'Nilai Izin / Sakit Tanpa Lampiran', {
                        satuan: '/100',
                        keterangan: 'Izin atau sakit yang melampirkan bukti tetap bernilai 100.',
                    })}
                    <BarisPengaturan
                        id="jam_masuk"
                        label="Jam Masuk"
                        keterangan="Lewat jam ini langsung tercatat terlambat tanpa toleransi."
                        error={form.errors.jam_masuk}
                    >
                        <Input
                            id="jam_masuk"
                            type="time"
                            className="font-mono font-semibold"
                            value={String(form.data.jam_masuk ?? '')}
                            onChange={(e) => form.setData('jam_masuk', e.target.value)}
                        />
                    </BarisPengaturan>
                    <BarisPengaturan id="jam_pulang" label="Jam Pulang" error={form.errors.jam_pulang}>
                        <Input
                            id="jam_pulang"
                            type="time"
                            className="font-mono font-semibold"
                            value={String(form.data.jam_pulang ?? '')}
                            onChange={(e) => form.setData('jam_pulang', e.target.value)}
                        />
                    </BarisPengaturan>
                    {barisAngka('radius_absen_m', 'Radius Absen', { step: '1', satuan: 'm' })}

                    <div className="grid gap-3 py-3.5">
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
                            <div className="min-w-0 flex-1">
                                <p className="text-[13px] font-semibold text-ink">Koordinat Kantor</p>
                                <p className="mt-0.5 text-xs leading-relaxed text-muted-ink">Titik acuan untuk memeriksa radius absen masuk dan pulang.</p>
                                {(form.errors.kantor_lat || form.errors.kantor_lng) && (
                                    <p className="mt-1 text-xs font-medium text-error-ink">{form.errors.kantor_lat ?? form.errors.kantor_lng}</p>
                                )}
                            </div>
                            <div className="grid shrink-0 grid-cols-2 gap-2.5 sm:w-72">
                                <div>
                                    <label htmlFor="kantor_lat" className="mb-1 block text-[11px] font-medium text-muted-ink">
                                        Lintang (lat)
                                    </label>
                                    {isian('kantor_lat', { step: 'any' })}
                                </div>
                                <div>
                                    <label htmlFor="kantor_lng" className="mb-1 block text-[11px] font-medium text-muted-ink">
                                        Bujur (lng)
                                    </label>
                                    {isian('kantor_lng', { step: 'any' })}
                                </div>
                            </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-3">
                            <Button type="button" variant="secondary" size="sm" onClick={pakaiLokasiSaya} disabled={lokasiSaya.memuat}>
                                {lokasiSaya.memuat ? <LoaderCircle className="animate-spin" /> : <LocateFixed />}
                                Pakai Lokasi Saya
                            </Button>
                            {form.data.kantor_lat !== '' && form.data.kantor_lng !== '' && (
                                <a
                                    href={`https://www.google.com/maps/search/?api=1&query=${form.data.kantor_lat},${form.data.kantor_lng}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-xs font-semibold text-pln-blue hover:underline"
                                >
                                    Cek di Google Maps
                                </a>
                            )}
                            <p className={cn('min-w-0 flex-1 basis-56 text-xs', titikBerubah ? 'font-medium text-pln-yellow-ink' : 'text-muted-ink')}>
                                {lokasiSaya.pesan ??
                                    (titikBerubah
                                        ? 'Titik diubah tetapi belum disimpan.'
                                        : titikTersimpan
                                          ? 'Titik kantor aktif untuk absensi.'
                                          : 'Belum diisi: absen hadir ditolak sampai titik kantor disimpan.')}
                            </p>
                        </div>
                    </div>
                </div>
            </Kartu>

            <Kartu
                judul="Ambang Kategori & Peringkat"
                subjudul="Menentukan kategori skor bulanan dan jumlah biller pada daftar teratas serta terbawah."
            >
                <div className="-mb-1 divide-y divide-line border-t border-line">
                    {barisAngka('ambang_grade_a', 'Kategori Baik', {
                        dot: 'bg-success-line',
                        keterangan: 'Skor lebih dari atau sama dengan nilai ini.',
                        lebar: 'sm:w-36',
                    })}
                    <BarisPengaturan
                        label="Kategori Cukup"
                        dot="bg-[#f59e0b]"
                        keterangan="Dihitung otomatis di antara batas Baik dan Perlu Pendampingan."
                        lebar="sm:w-36"
                    >
                        <p className="text-left font-mono text-sm font-semibold tabular-nums text-ink-soft sm:text-right">
                            {formatNumber(Number(form.data.ambang_kritis), 1)} – {formatNumber(Number(form.data.ambang_grade_a) - 0.1, 1)}
                        </p>
                    </BarisPengaturan>
                    {barisAngka('ambang_kritis', 'Perlu Pendampingan', {
                        dot: 'bg-[#ef4444]',
                        keterangan: 'Skor di bawah nilai ini.',
                        lebar: 'sm:w-36',
                    })}
                    {barisAngka('jumlah_top', 'Jumlah Biller Teratas', { step: '1', satuan: 'orang' })}
                    {barisAngka('jumlah_bottom', 'Jumlah Biller Terbawah', { step: '1', satuan: 'orang' })}
                </div>
            </Kartu>

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-white px-5 py-4 shadow-kartu">
                <p className={cn('text-xs', form.isDirty || titikBerubah ? 'font-semibold text-pln-yellow-ink' : 'text-muted-ink')}>
                    {form.isDirty || titikBerubah
                        ? 'Ada perubahan parameter yang belum disimpan.'
                        : 'Menyimpan perubahan otomatis menghitung ulang skor periode terbuka.'}
                </p>
                <Button type="submit" disabled={form.processing}>
                    {form.processing && <LoaderCircle className="animate-spin" />}
                    Simpan Parameter
                </Button>
            </div>
        </form>
    );
}

function DialogBukaPeriode({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
    const form = useForm({ kode: '' });

    return (
        <FormDialog
            open={open}
            onOpenChange={onOpenChange}
            chip={{ label: 'SUPER ADMIN · PERIODE BARU', tone: 'info' }}
            title="Buka Periode Baru"
            description="Parameter disalin dari periode sebelumnya."
            submitLabel="Buka Periode"
            processing={form.processing}
            onSubmit={() => form.post(route('pengaturan.periode.store'), { onSuccess: () => onOpenChange(false) })}
        >
            <FormField id="kode" label="Kode BLTH" required error={form.errors.kode} hint="Contoh 202612">
                <Input id="kode" className="font-mono" inputMode="numeric" maxLength={6} value={form.data.kode} onChange={(e) => form.setData('kode', e.target.value)} />
            </FormField>
        </FormDialog>
    );
}
