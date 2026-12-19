import { Info } from 'lucide-react';

import PanelTransparansi from '@/components/biller/PanelTransparansi';
import StatusChip from '@/components/ui/StatusChip';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { formatNumber, formatPercent, formatTanggalWaktu } from '@/lib/format';
import { metaKategori, warnaSkor } from '@/lib/status';
import { cn } from '@/lib/utils';
import type { SkorBiller } from '@/types';

function RingkasanMetrik({ label, nilai, keterangan, warna = 'text-ink' }: { label: string; nilai: string; keterangan: string; warna?: string }) {
    return (
        <div className="flex flex-col gap-0.5 rounded-xl border border-line bg-canvas px-4 py-3">
            <p className="text-xs font-medium text-muted-ink">{label}</p>
            <p className={cn('mt-0.5 text-lg leading-6 font-bold whitespace-nowrap tabular-nums', warna)}>{nilai}</p>
            <p className="text-[11px] leading-4 text-muted-ink">{keterangan}</p>
        </div>
    );
}

/** Label peringkat: Top 5 Teratas, Top 5 Terbawah, atau posisi dari jumlah biller. */
export function labelPeringkat(peringkat: number | null, jumlah: number) {
    if (peringkat === null) return `dari ${jumlah} Biller`;
    if (peringkat <= 5) return 'Top 5 Teratas';
    if (jumlah > 10 && peringkat > jumlah - 5) return 'Top 5 Terbawah';
    return `dari ${jumlah} Biller`;
}

/**
 * Kartu skor akhir Biller (01.1): skor 0–100 dengan formula, peringkat, kategori, kehadiran, dan
 * bonus Hari J. Skor akhir dibatasi maksimal 100.
 */
export default function KartuSkorSaya({ skor }: { skor: SkorBiller }) {
    const a = skor.aturan;
    const ambang =
        skor.kategori === 'Baik' ? `Ambang ≥ ${formatNumber(a?.ambang_grade_a ?? 85, 1)}` : skor.kategori === 'Perlu Pendampingan' ? `Ambang < ${formatNumber(a?.ambang_kritis ?? 65, 1)}` : `Baik ≥ ${formatNumber(a?.ambang_grade_a ?? 85, 1)}`;
    const bonus = skor.bonus_hari_j;
    const hadir = skor.kehadiran;
    const bobot = hadir ? (a?.bobot_kehadiran ?? 10) : 0;

    return (
        <section className="flex flex-col gap-5 rounded-2xl border border-line bg-white p-5 shadow-kartu sm:p-6 xl:flex-row xl:items-center xl:justify-between">
            <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                    <p className="text-xs font-medium text-muted-ink">Skor Akhir · BLTH {skor.periode}</p>
                    {skor.is_final && <StatusChip label="Final" tone="neutral" />}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
                    <p className="flex items-baseline gap-1.5">
                        <span className={cn('text-[44px] leading-none font-extrabold tracking-tight tabular-nums', warnaSkor(skor.kategori))}>{formatNumber(skor.final_score, 1)}</span>
                        <span className="text-sm font-medium text-muted-ink">/ 100</span>
                    </p>
                    <StatusChip {...metaKategori(skor.kategori)} />
                </div>
                <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    {skor.dihitung_at && <p className="text-xs text-muted-ink">Dihitung {formatTanggalWaktu(skor.dihitung_at)}</p>}
                    <Dialog>
                        <DialogTrigger className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-canvas px-2.5 py-1 text-xs font-medium text-ink-soft transition-colors hover:bg-line-row">
                            <Info className="size-3.5" aria-hidden />
                            Cara hitung skor
                        </DialogTrigger>
                        <DialogContent className="sm:max-w-[620px]">
                            <DialogHeader>
                                <DialogTitle>Cara Hitung Skor Periode {skor.periode}</DialogTitle>
                                <DialogDescription>
                                    Skor akhir = {formatNumber(100 - bobot)}% rata-rata modul{hadir ? ` + ${formatNumber(bobot)}% kehadiran` : ''} + bonus Hari J, paling tinggi 100.
                                </DialogDescription>
                            </DialogHeader>
                            <PanelTransparansi skor={skor} />
                        </DialogContent>
                    </Dialog>
                </div>
            </div>
            <div className="grid w-full grid-cols-2 gap-3 sm:grid-cols-4 xl:w-auto xl:min-w-[540px]">
                <RingkasanMetrik
                    label="Peringkat"
                    nilai={`#${skor.peringkat ?? '–'} / ${skor.jumlah_biller}`}
                    keterangan={labelPeringkat(skor.peringkat, skor.jumlah_biller)}
                />
                <RingkasanMetrik
                    label="Kehadiran"
                    nilai={hadir ? formatPercent(hadir.nilai, 1) : '–'}
                    keterangan={hadir ? `${hadir.hadir}/${hadir.hari} hari hadir` : 'Belum ada absensi'}
                />
                <RingkasanMetrik
                    label="Kategori"
                    nilai={metaKategori(skor.kategori).label}
                    keterangan={ambang}
                    warna={warnaSkor(skor.kategori)}
                />
                <RingkasanMetrik
                    label="Bonus Hari J"
                    nilai={`+${formatNumber(bonus.nilai, 1)}`}
                    keterangan={bonus.jml_plg > 0 ? `${formatPercent(bonus.persen_tuntas, 0)} tuntas` : 'Tidak ada Hari J'}
                />
            </div>
        </section>
    );
}
