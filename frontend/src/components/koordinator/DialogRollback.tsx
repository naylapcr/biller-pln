import ConfirmDialog from '@/components/ui/ConfirmDialog';
import { formatNumber } from '@/lib/format';

interface DialogRollbackProps {
    batch: { nomor: string; modul_label: string; baris: number | null; file_name: string } | null;
    processing: boolean;
    onClose: () => void;
    onConfirm: () => void;
}

/** 04.4b Konfirmasi rollback, dipakai Portal Unggah dan Detail Batch. */
export default function DialogRollback({ batch, processing, onClose, onConfirm }: DialogRollbackProps) {
    return (
        <ConfirmDialog
            open={batch !== null}
            onOpenChange={(v) => !v && onClose()}
            chip={{ label: 'BATALKAN COMMIT BATCH · PERIODE TERBUKA', tone: 'waiting' }}
            garis="kuning"
            title={batch ? `Batalkan commit ${batch.nomor} (${batch.modul_label})?` : ''}
            description={
                batch
                    ? `Seluruh ${formatNumber(batch.baris ?? 0)} baris batch ini dikeluarkan dari skor, tetapi TIDAK dihapus: batch kembali berstatus Siap Commit dan bisa di-commit ulang dari halaman ini. Batch sebelumnya dipulihkan bila ada. Untuk sebagian saja, pakai tombol Batalkan per baris.`
                    : ''
            }
            confirmLabel="Ya, Batalkan Commit"
            tone="destructive"
            processing={processing}
            onConfirm={onConfirm}
        >
            <div className="rounded-10 bg-pln-yellow-row px-3 py-2.5 text-[11px] leading-[17px] text-[#92400e]">
                <p className="font-mono font-bold break-all">Berkas: {batch?.file_name}</p>
                <p>Aksi dicatat otomatis ke Audit Trail (ROLLBACK_BATCH).</p>
            </div>
        </ConfirmDialog>
    );
}
