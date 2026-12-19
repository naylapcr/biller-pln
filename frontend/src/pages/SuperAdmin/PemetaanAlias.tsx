import { Head, useForm, usePage } from '@inertiajs/react';
import { LoaderCircle, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';

import PeriodeSelect from '@/components/shared/PeriodeSelect';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import DataTable, { type ColumnDef } from '@/components/ui/DataTable';
import FormDialog from '@/components/ui/FormDialog';
import FormField from '@/components/ui/FormField';
import Kartu from '@/components/ui/Kartu';
import PageHeader from '@/components/ui/PageHeader';
import SearchInput from '@/components/ui/SearchInput';
import StatCard from '@/components/ui/StatCard';
import StatusChip from '@/components/ui/StatusChip';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { useConfirmAction } from '@/hooks/useConfirmAction';
import { layoutSuperAdmin } from '@/layouts/SuperAdminLayout/SuperAdminLayout';
import { formatNumber, formatTanggal } from '@/lib/format';
import type { Option, PageProps, PeriodeInfo } from '@/types';

interface LoginBelum {
    login: string;
    baris: number;
    per_modul: Record<string, number>;
    batch: { id: string; file_name: string; modul: string | null }[];
}

interface Verifikator {
    login: string;
    baris: number;
    jumlah_biller: number;
    contoh_biller: string[];
}

interface PetaBiller {
    id: number;
    nama: string;
    kode_petugas: string;
    login_acmt: string;
    is_active: boolean;
    aliases: string[];
    baris_pasca: number;
    baris_bu: number;
    baris_pra: number;
    total_baris: number;
}

interface Alias {
    id: number;
    login_acmt: string;
    biller: string | null;
    kode_petugas: string | null;
    berlaku_mulai: string | null;
    aktif: boolean;
}

type Props = PageProps<{
    periode: PeriodeInfo | null;
    periodeOptions: Option[];
    statistik: { terdeteksi: number; terpetakan: number; belum: number; belum_baris: number } | null;
    belum: LoginBelum[];
    verifikator: Verifikator[];
    petaBiller: PetaBiller[];
    billerOptions: Option<number>[];
    aliases: Alias[];
}>;

/** Baris satu login yang belum terpetakan dari berkas unggahan, dengan pilihan biller. */
function BarisPetakan({ login, billerOptions }: { login: LoginBelum; billerOptions: Option<number>[] }) {
    const form = useForm({ login_acmt: login.login, biller_id: '' });
    const galat = form.errors.login_acmt ?? form.errors.biller_id;

    return (
        <form
            className="flex flex-wrap items-center gap-3 rounded-xl border border-pln-yellow-line bg-pln-yellow-row px-4 py-3.5"
            onSubmit={(e) => {
                e.preventDefault();
                form.post(route('pengaturan.pemetaan.store'), { preserveScroll: true });
            }}
        >
            <div className="min-w-0 flex-1 basis-56">
                <p className="font-mono text-[13px] font-bold break-all text-[#92400e]">{login.login}</p>
                <p className="mt-0.5 text-[11px] text-[#92400e]">
                    {formatNumber(login.baris)} baris ({Object.entries(login.per_modul).map(([m, n]) => `${m} ${formatNumber(n)}`).join(', ')}) · {login.batch.map((b) => b.file_name).join(', ')}
                </p>
                {galat && <p className="mt-1 text-[11px] font-semibold text-error-ink">{galat}</p>}
            </div>
            <NativeSelect className="w-full sm:w-64" aria-label={`Biller untuk ${login.login}`} value={form.data.biller_id} onChange={(e) => form.setData('biller_id', e.target.value)}>
                <option value="">Pilih Biller…</option>
                {billerOptions.map((b) => (
                    <option key={b.value} value={b.value}>
                        {b.label}
                    </option>
                ))}
            </NativeSelect>
            <Button type="submit" variant="success" disabled={!form.data.biller_id || form.processing}>
                {form.processing && <LoaderCircle className="animate-spin" />}
                Simpan Alias & Hitung Ulang
            </Button>
        </form>
    );
}

/** Dialog opsional untuk menambahkan alias login ACMT cadangan bagi biller aktif. */
function DialogTambahAlias({
    open,
    onOpenChange,
    billerOptions,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    billerOptions: Option<number>[];
}) {
    const form = useForm({ login_acmt: '', biller_id: '', berlaku_mulai: '' });

    const tutup = (next: boolean) => {
        if (!next) {
            form.reset();
            form.clearErrors();
        }
        onOpenChange(next);
    };

    const simpan = () => {
        form.transform((d) => ({ ...d, berlaku_mulai: d.berlaku_mulai || null }));
        form.post(route('pengaturan.pemetaan.store'), {
            preserveScroll: true,
            onSuccess: () => {
                form.reset();
                form.clearErrors();
                onOpenChange(false);
            },
        });
    };

    return (
        <FormDialog
            open={open}
            onOpenChange={tutup}
            chip={{ label: 'SUPER ADMIN · ALIAS CADANGAN', tone: 'info' }}
            title="Tambah Alias Login ACMT Cadangan"
            description="Hanya digunakan jika biller memakai akun ACMT tambahan atau pengganti sementara yang belum terdaftar. 25 login utama biller sudah otomatis terpetakan."
            submitLabel="Simpan Alias"
            processing={form.processing}
            submitDisabled={!form.data.login_acmt.trim() || !form.data.biller_id}
            onSubmit={simpan}
        >
            <FormField id="alias_login_acmt" label="Login ACMT Baru" required error={form.errors.login_acmt}>
                <Input
                    id="alias_login_acmt"
                    className="font-mono"
                    autoCapitalize="none"
                    placeholder="Contoh: 18111.denni_cadangan"
                    value={form.data.login_acmt}
                    onChange={(e) => form.setData('login_acmt', e.target.value)}
                />
            </FormField>
            <FormField id="alias_biller_id" label="Master Biller" required error={form.errors.biller_id}>
                <NativeSelect
                    id="alias_biller_id"
                    className="[&>select]:h-[37px] [&>select]:bg-canvas"
                    value={form.data.biller_id}
                    onChange={(e) => form.setData('biller_id', e.target.value)}
                >
                    <option value="">Pilih Biller…</option>
                    {billerOptions.map((b) => (
                        <option key={b.value} value={b.value}>
                            {b.label}
                        </option>
                    ))}
                </NativeSelect>
            </FormField>
            <FormField id="alias_berlaku_mulai" label="Berlaku Mulai (Opsional)" error={form.errors.berlaku_mulai}>
                <Input id="alias_berlaku_mulai" type="date" value={form.data.berlaku_mulai} onChange={(e) => form.setData('berlaku_mulai', e.target.value)} />
            </FormField>
        </FormDialog>
    );
}

/** 03.3 Pemetaan Petugas (Super Admin). */
export default function PemetaanAlias() {
    const { periode, periodeOptions, statistik, belum, verifikator, petaBiller, billerOptions, aliases } = usePage<Props>().props;
    const hapusAlias = useConfirmAction<Alias>();
    const [cari, setCari] = useState('');
    const [bukaTambahAlias, setBukaTambahAlias] = useState(false);
    const q = cari.trim().toLowerCase();
    const petaTampil = q
        ? petaBiller.filter(
              (b) =>
                  b.nama.toLowerCase().includes(q) ||
                  b.kode_petugas.toLowerCase().includes(q) ||
                  b.login_acmt.toLowerCase().includes(q) ||
                  b.aliases.some((a) => a.toLowerCase().includes(q)),
          )
        : petaBiller;

    const kolomVerifikator: ColumnDef<Verifikator>[] = [
        { header: 'LOGIN VERIFIKATOR', cell: ({ row }) => <span className="font-mono font-bold">{row.original.login}</span> },
        { header: 'JUMLAH BARIS', cell: ({ row }) => `${formatNumber(row.original.baris)} baris` },
        {
            header: 'CAKUPAN RBM',
            cell: ({ row: { original: v } }) => (
                <span>
                    <span className="font-semibold text-ink">{formatNumber(v.jumlah_biller)} biller</span>
                    {v.contoh_biller.length > 0 && (
                        <span className="block text-[11px] text-muted-ink">
                            {v.contoh_biller.join(', ')}
                            {v.jumlah_biller > v.contoh_biller.length && ` +${v.jumlah_biller - v.contoh_biller.length} lainnya`}
                        </span>
                    )}
                </span>
            ),
        },
        { header: 'STATUS', cell: () => <StatusChip label="Dibebankan ke Pemilik RBM" tone="info" /> },
    ];

    const kolomAlias: ColumnDef<Alias>[] = [
        { header: 'LOGIN ACMT (ALIAS)', cell: ({ row }) => <span className="font-mono font-bold">{row.original.login_acmt}</span> },
        { header: 'BILLER TERPETAKAN', cell: ({ row }) => row.original.biller ?? '–' },
        { header: 'KODE PETUGAS', cell: ({ row }) => <span className="font-mono">{row.original.kode_petugas ?? '–'}</span> },
        { header: 'BERLAKU MULAI', cell: ({ row }) => (row.original.berlaku_mulai ? formatTanggal(row.original.berlaku_mulai, 'dd MMM yyyy') : '–') },
        { header: 'STATUS', cell: ({ row }) => (row.original.aktif ? <StatusChip label="Terpetakan ✓" tone="success" /> : <StatusChip label="Biller nonaktif" tone="neutral" />) },
        {
            id: 'aksi',
            header: 'AKSI',
            meta: { className: 'w-28 text-right' },
            cell: ({ row: { original: a } }) => (
                <Button variant="reject" size="sm" onClick={() => hapusAlias.ask(a)}>
                    <Trash2 />
                    Hapus
                </Button>
            ),
        },
    ];

    const kolomBiller: ColumnDef<PetaBiller>[] = [
        {
            header: 'NAMA BILLER',
            cell: ({ row: { original: b } }) => (
                <span className="font-semibold text-ink">
                    {b.nama}
                    {!b.is_active && <span className="ml-1.5 text-[10px] font-medium text-muted-ink">(Nonaktif)</span>}
                </span>
            ),
        },
        { header: 'KODE PETUGAS', cell: ({ row }) => <span className="font-mono font-bold">{row.original.kode_petugas}</span> },
        { header: 'LOGIN ACMT UTAMA', cell: ({ row }) => <span className="font-mono">{row.original.login_acmt}</span> },
        {
            header: 'ALIAS',
            cell: ({ row: { original: b } }) =>
                b.aliases.length === 0 ? (
                    '—'
                ) : (
                    <div className="flex flex-wrap gap-1">
                        {b.aliases.map((a) => (
                            <span key={a} className="rounded-full bg-sky-tint px-2 py-0.5 font-mono text-[10px] text-sky-ink">
                                {a}
                            </span>
                        ))}
                    </div>
                ),
        },
        {
            header: `DATA BLTH ${periode?.kode ?? '–'}`,
            cell: ({ row: { original: b } }) =>
                b.total_baris > 0 ? (
                    <span className="whitespace-nowrap text-[11px] tabular-nums">
                        Pasca {formatNumber(b.baris_pasca)} · BU {formatNumber(b.baris_bu)} · Pra {formatNumber(b.baris_pra)}
                    </span>
                ) : (
                    '–'
                ),
        },
        {
            header: 'STATUS',
            cell: ({ row: { original: b } }) =>
                b.total_baris > 0 ? <StatusChip label="Cocok ✓" tone="success" /> : <StatusChip label="Belum ada data" tone="neutral" />,
        },
    ];

    return (
        <>
            <Head title="Pemetaan Petugas" />
            <PageHeader
                title="Pemetaan Petugas"
                description="Pantau kecocokan login ACMT 25 biller pada periode berjalan · Alias cadangan otomatis menghitung ulang skor periode terbuka"
                actions={
                    <>
                        <PeriodeSelect value={periode?.kode} options={periodeOptions} />
                        <StatusChip titik label={belum.length ? `${belum.length} Login Belum Terpetakan` : 'Semua Terpetakan'} tone={belum.length ? 'waiting' : 'success'} />
                    </>
                }
            />
            <div className="grid gap-4">
                {statistik && (
                    <div className="grid gap-3.5 sm:grid-cols-3">
                        <StatCard label="Login ACMT Terdeteksi" value={`${formatNumber(statistik.terdeteksi)} Login`} caption={`Dari data committed BLTH ${periode?.kode ?? '–'}`} />
                        <StatCard
                            label="Terpetakan ke Biller"
                            value={`${formatNumber(statistik.terpetakan)} Login`}
                            valueClassName="text-success"
                            caption={`${formatNumber(aliases.length)} alias aktif · ${formatNumber(verifikator.length)} verifikator non-biller`}
                        />
                        <StatCard
                            label="Belum Terpetakan"
                            value={`${formatNumber(statistik.belum)} Login`}
                            valueClassName={statistik.belum ? 'text-amber' : 'text-success'}
                            caption={statistik.belum ? `${formatNumber(statistik.belum_baris)} baris belum masuk skor` : 'Semua baris masuk skor'}
                        />
                    </div>
                )}

                {belum.length > 0 && (
                    <Kartu
                        judul="Login ACMT Belum Terpetakan"
                        subjudul="Setiap alias yang disimpan otomatis menautkan data Pascabayar, Baca Ulang, dan Prabayar pada periode terbuka, lalu menghitung ulang skor biller."
                        className="border-[1.5px] border-[#f59e0b]"
                    >
                        {belum.map((b) => (
                            <BarisPetakan key={b.login} login={b} billerOptions={billerOptions} />
                        ))}
                    </Kartu>
                )}

                <Kartu
                    judul="Pemantauan Pemetaan Master Biller"
                    subjudul={`Ringkasan kecocokan kode petugas, login utama, dan alias dengan data committed BLTH ${periode?.kode ?? '–'}.`}
                    aksi={
                        <>
                            <SearchInput className="w-full sm:w-64" value={cari} onChange={setCari} placeholder="Cari nama, kode, atau login…" />
                            <StatusChip label={`${formatNumber(petaTampil.length)} Biller`} tone="info" />
                            <Button variant="secondary" size="sm" onClick={() => setBukaTambahAlias(true)}>
                                <Plus />
                                Tambah Alias
                            </Button>
                        </>
                    }
                >
                    <DataTable columns={kolomBiller} data={petaTampil} getRowId={(b) => String(b.id)} empty="Tidak ada biller yang cocok." minLebar={780} />
                </Kartu>

                {aliases.length > 0 && (
                    <Kartu judul="Alias Login ACMT Aktif" subjudul="Akun ACMT tambahan/pengganti yang ditautkan ke salah satu biller.">
                        <DataTable columns={kolomAlias} data={aliases} getRowId={(a) => String(a.id)} minLebar={720} />
                    </Kartu>
                )}

                {verifikator.length > 0 && (
                    <Kartu
                        judul="Petugas Verifikasi Non-Biller (Baca Ulang)"
                        subjudul="Login ini muncul sebagai petugas verifikasi di rekap Baca Ulang dan tidak perlu dipetakan ke satu biller. Kasus otomatis dibebankan ke pemilik KODE RBM (pembaca pertama)."
                    >
                        <DataTable columns={kolomVerifikator} data={verifikator} getRowId={(v) => v.login} minLebar={640} />
                    </Kartu>
                )}
            </div>

            <DialogTambahAlias open={bukaTambahAlias} onOpenChange={setBukaTambahAlias} billerOptions={billerOptions} />

            <ConfirmDialog
                open={hapusAlias.open}
                onOpenChange={(v) => !v && hapusAlias.close()}
                chip={{ label: 'SUPER ADMIN · HAPUS ALIAS', tone: 'waiting' }}
                garis="kuning"
                title={`Hapus alias ${hapusAlias.target?.login_acmt ?? ''}?`}
                description="Data login ini pada periode terbuka akan kembali berstatus belum terpetakan dan skor dihitung ulang otomatis."
                confirmLabel="Ya, Hapus Alias"
                tone="destructive"
                processing={hapusAlias.processing}
                onConfirm={() => hapusAlias.target && hapusAlias.run('delete', route('pengaturan.alias.destroy', hapusAlias.target.id))}
            />
        </>
    );
}

PemetaanAlias.layout = layoutSuperAdmin;
