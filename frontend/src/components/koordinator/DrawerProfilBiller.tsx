import { LoaderCircle, X } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';

import TrenSkor, { ChipSelisih } from '@/components/shared/TrenSkor';
import StatusChip from '@/components/ui/StatusChip';
import UserAvatar from '@/components/ui/UserAvatar';
import { formatNumber, formatPercent, formatTanggal } from '@/lib/format';
import { metaKategori, warnaSkor } from '@/lib/status';
import { cn } from '@/lib/utils';
import type { HistoriPasca, Kesalahan, SkorBiller, TitikTren } from '@/types';

export interface DetailBiller {
    skor: SkorBiller;
    tren: TitikTren[];
    kesalahan: Kesalahan[];
    histori: HistoriPasca[];
}

/** Satu bagian drawer: judul biasa (bukan kapital), angka ringkas di kanan, dipisah garis tipis. */
function Bagian({ judul, kanan, children }: { judul: string; kanan?: ReactNode; children: ReactNode }) {
    return (
        <section className="grid gap-2.5 border-t border-line pt-4">
            <div className="flex items-baseline justify-between gap-3">
                <h3 className="text-[13px] font-bold text-ink">{judul}</h3>
                {kanan}
            </div>
            {children}
        </section>
    );
}

/** Baris angka: label dan keterangan di kiri, nilai di kanan; persen diberi garis kemajuan tipis. */
function Angka({ label, nilai, keterangan, persen }: { label: string; nilai: string; keterangan?: string; persen?: number | null }) {
    return (
        <div>
            <div className="flex items-baseline justify-between gap-3">
                <span className="text-xs text-slate-mid">{label}</span>
                <span className="text-[13px] font-semibold text-ink tabular-nums">{nilai}</span>
            </div>
            {persen !== undefined && persen !== null && (
                <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-line">
                    <div className="h-full rounded-full bg-pln-blue" style={{ width: `${Math.max(0, Math.min(100, persen))}%` }} />
                </div>
            )}
            {keterangan && <p className="mt-1 text-[11px] text-muted-ink">{keterangan}</p>}
        </div>
    );
}

const nilaiModul = (n: number | null | undefined) => <span className="text-[13px] font-bold text-pln-blue tabular-nums">{formatNumber(n, 1)}</span>;

/**
 * Drawer profil biller (02.2): skor dan peringkat, rincian pascabayar, prabayar, kehadiran, bonus Hari J,
 * kesalahan, tren 4 periode, dan riwayat baca terbaru. Di ≥ 1280 px menjadi panel di kanan tabel,
 * di bawahnya menutup layar.
 */
export default function DrawerProfilBiller({ onClose, detail }: { onClose: () => void; detail: DetailBiller | null }) {
    useEffect(() => {
        const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
        window.addEventListener('keydown', esc);
        return () => window.removeEventListener('keydown', esc);
    }, [onClose]);

    const s = detail?.skor;
    const pasca = s?.nilai_per_modul.pascabayar;
    const pra = s?.nilai_per_modul.prabayar;
    const hadir = s?.kehadiran;
    const kategori = metaKategori(s?.kategori ?? null);

    return (
        <aside
            role="dialog"
            aria-label="Profil biller"
            className="fixed inset-x-3 inset-y-4 z-40 flex flex-col gap-4 overflow-y-auto rounded-2xl border border-line bg-white p-5 shadow-[0_0_0_100vmax_rgb(15_23_42/0.35)] xl:sticky xl:inset-auto xl:top-[100px] xl:z-10 xl:max-h-[calc(100dvh-120px)] xl:shadow-kartu"
        >
            <div className="flex items-start gap-3">
                {s && <UserAvatar name={s.biller.nama} size={40} />}
                <div className="min-w-0 flex-1">
                    <p className="text-base leading-5 font-bold text-ink">{s?.biller.nama ?? 'Memuat…'}</p>
                    {s && (
                        <p className="mt-0.5 text-[11px] break-words text-muted-ink">
                            <span className="font-mono">{s.biller.login_acmt}</span> · Kode {s.biller.kode_petugas}
                            {s.biller.nip && ` · NIP ${s.biller.nip}`}
                            {s.biller.wilayah && ` · ${s.biller.wilayah}`}
                        </p>
                    )}
                </div>
                <button type="button" onClick={onClose} aria-label="Tutup profil" className="-mt-1 -mr-2 inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-ink hover:bg-canvas">
                    <X className="size-4" />
                </button>
            </div>

            {!s ? (
                <div className="flex h-40 items-center justify-center text-muted-ink">
                    <LoaderCircle className="animate-spin" />
                </div>
            ) : (
                <>
                    <div className="flex items-end justify-between gap-3">
                        <div>
                            <p className="text-[11px] text-muted-ink">Skor akhir · BLTH {s.periode}</p>
                            <div className="mt-0.5 flex items-center gap-2">
                                <span className={cn('text-[30px] leading-9 font-extrabold tabular-nums', warnaSkor(s.kategori))}>{formatNumber(s.final_score, 1)}</span>
                                <StatusChip {...kategori} />
                            </div>
                        </div>
                        <p className="pb-1.5 text-right text-xs text-slate-mid">
                            Peringkat <span className="font-bold text-ink">{s.peringkat ?? '–'}</span> dari {s.jumlah_biller}
                        </p>
                    </div>

                    {pasca && (
                        <Bagian judul="Pascabayar" kanan={nilaiModul(pasca.nilai)}>
                            <Angka label="Realisasi" nilai={formatPercent(pasca.realisasi)} persen={pasca.realisasi} keterangan={`${formatNumber(pasca.terbaca)} dari ${formatNumber(pasca.jml_plg)} pelanggan terbaca`} />
                            <Angka label="Eviden foto" nilai={formatPercent(pasca.eviden)} persen={pasca.eviden} keterangan={`${formatNumber(pasca.foto)} foto berhasil`} />
                            <Angka
                                label="Kecepatan baca"
                                nilai={`${formatNumber(pasca.kecepatan.plg_per_jam, 1)} plg/jam`}
                                persen={pasca.kecepatan.nilai}
                                keterangan={`Standar ${formatNumber(s.aturan?.sla_plg_per_jam ?? 33.3, 1)} plg/jam · ${formatNumber(pasca.kecepatan.hari_aktif)} hari aktif`}
                            />
                        </Bagian>
                    )}

                    <Bagian judul="Prabayar" kanan={pra ? nilaiModul(pra.nilai) : <span className="text-xs text-muted-ink">Tidak ada data</span>}>
                        {pra && (
                            <>
                                <Angka label="Normal & terjadwal" nilai={formatPercent(pra.realisasi)} persen={pra.realisasi} keterangan={`${formatNumber(pra.normal_terjadwal)} dari ${formatNumber(pra.pemeriksaan)} pemeriksaan`} />
                                <Angka label="Koordinat valid" nilai={formatPercent(pra.eviden)} persen={pra.eviden} keterangan={`${formatNumber(pra.koordinat_valid)} titik di dalam wilayah`} />
                            </>
                        )}
                    </Bagian>

                    <Bagian judul="Kehadiran & bonus">
                        <Angka
                            label="Nilai kehadiran"
                            nilai={hadir ? formatNumber(hadir.nilai, 1) : '–'}
                            keterangan={hadir ? `Hadir ${formatNumber(hadir.hadir)} dari ${formatNumber(hadir.hari)} hari kerja · izin/sakit ${formatNumber(hadir.izin + hadir.sakit)} · alpa ${formatNumber(hadir.alpa)}` : 'Belum ada catatan absensi di bulan kerja'}
                        />
                        <Angka
                            label="Bonus Hari J"
                            nilai={`+${formatNumber(s.bonus_hari_j.nilai, 1)}`}
                            keterangan={s.bonus_hari_j.jml_plg > 0 ? `${formatNumber(s.bonus_hari_j.terbaca)} dari ${formatNumber(s.bonus_hari_j.jml_plg)} pelanggan Hari J terbaca` : 'Tidak ada pelanggan Hari J'}
                        />
                    </Bagian>

                    <Bagian judul="Kesalahan baca" kanan={<span className="text-xs text-muted-ink">mengurangi nilai pascabayar</span>}>
                        <div className="grid grid-cols-2 gap-3">
                            <Angka label="Baca Ulang" nilai={`${formatNumber(pasca?.baca_ulang.kasus_salah ?? 0)} kasus`} keterangan={pasca ? `${formatPercent(pasca.baca_ulang.rasio * 100, 2)} dari terbaca` : undefined} />
                            <Angka label="Koreksi AP2T" nilai={`${formatNumber(pasca?.ap2t.kasus_salah ?? 0)} kasus`} keterangan={pasca ? `${formatPercent(pasca.ap2t.rasio * 100, 2)} dari terbaca` : undefined} />
                        </div>
                        {detail.kesalahan.length > 0 && (
                            <ul className="divide-y divide-line rounded-10 border border-line">
                                {detail.kesalahan.slice(0, 8).map((k) => (
                                    <li key={k.id} className="px-3 py-2">
                                        <div className="flex items-baseline justify-between gap-3">
                                            <span className="font-mono text-[11px] text-ink">{k.idpel}</span>
                                            <span className={cn('text-right text-[11px] font-semibold', k.dihitung ? 'text-pln-red' : 'text-muted-ink')}>{k.dihitung ? k.hasil_label : 'Tidak dihitung'}</span>
                                        </div>
                                        <p className="mt-0.5 text-[10px] text-muted-ink">
                                            {k.sumber} · {k.kode_rbm ?? '–'} · stan {formatNumber(k.stan_awal)} → {formatNumber(k.stan_bu)}
                                        </p>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </Bagian>

                    <Bagian judul="Tren skor" kanan={<ChipSelisih data={detail.tren.map((t) => ({ label: t.label, nilai: t.final_score }))} />}>
                        <TrenSkor data={detail.tren} />
                    </Bagian>

                    <Bagian judul="Riwayat baca terbaru">
                        {detail.histori.length === 0 ? (
                            <p className="text-[11px] text-muted-ink">Belum ada data pascabayar.</p>
                        ) : (
                            <ul className="divide-y divide-line">
                                {detail.histori.map((h) => (
                                    <li key={h.id} className="flex items-center justify-between gap-3 py-2 first:pt-0">
                                        <div className="min-w-0">
                                            <p className="text-xs font-medium text-ink-soft">
                                                Hari {h.hari_baca} · <span className="font-mono text-[11px]">{h.kode_rbm}</span>
                                            </p>
                                            <p className="text-[10px] text-muted-ink">
                                                {formatTanggal(h.mulai_at, 'd MMM')} · {formatNumber(h.terbaca)} dari {formatNumber(h.jml_plg)} pelanggan
                                            </p>
                                        </div>
                                        <span className="shrink-0 text-xs font-semibold text-ink tabular-nums">{h.plg_per_jam === null ? '–' : `${formatNumber(h.plg_per_jam, 1)} /jam`}</span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </Bagian>
                </>
            )}
        </aside>
    );
}
