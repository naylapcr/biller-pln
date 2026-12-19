import { useForm } from '@inertiajs/react';
import { useEffect } from 'react';

import ConfirmDialog from '@/components/ui/ConfirmDialog';
import FormField from '@/components/ui/FormField';
import { Input } from '@/components/ui/input';

interface DialogRollbackBarisProps {
    batchId: string;
    /** Baris yang akan di-rollback; null = dialog tertutup. */
    baris: { id: number; label: string } | null;
    onClose: () => void;
}

/** Konfirmasi pembatalan satu baris data batch committed, dengan alasan wajib (CANCEL_ROW). Baris tidak dihapus. */
export default function DialogRollbackBaris({ batchId, baris, onClose }: DialogRollbackBarisProps) {
    const form = useForm({ alasan: '' });

    useEffect(() => {
        if (baris) form.reset();
        form.clearErrors();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [baris?.id]);

    const kirim = () => {
        if (!baris) return;
        form.post(route('unggah.baris.batal', [batchId, baris.id]), { preserveScroll: true, onSuccess: onClose });
    };

    return (
        <ConfirmDialog
            open={baris !== null}
            onOpenChange={(v) => !v && onClose()}
            chip={{ label: 'BATALKAN SATU BARIS · PERIODE TERBUKA', tone: 'waiting' }}
            garis="kuning"
            title="Batalkan baris ini?"
            description="Baris ini dikeluarkan dari skor tetapi TIDAK dihapus: tetap tersimpan di batch dan bisa di-commit ulang kapan saja selama periode terbuka. Baris lain tidak berubah. Skor seluruh biller dihitung ulang otomatis."
            confirmLabel="Ya, Batalkan Baris Ini"
            tone="destructive"
            processing={form.processing}
            onConfirm={kirim}
        >
            <div className="grid gap-3">
                <p className="rounded-10 bg-pln-yellow-row px-3 py-2.5 font-mono text-[11px] leading-[17px] font-bold break-all text-[#92400e]">{baris?.label}</p>
                <FormField id="alasan_rollback" label="Alasan Pembatalan" required error={form.errors.alasan} hint="Dicatat ke Audit Trail (CANCEL_ROW).">
                    <Input
                        id="alasan_rollback"
                        autoFocus
                        maxLength={300}
                        placeholder="Contoh: Baris ganda, sudah tercatat di hari baca lain"
                        value={form.data.alasan}
                        onChange={(e) => form.setData('alasan', e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), kirim())}
                    />
                </FormField>
            </div>
        </ConfirmDialog>
    );
}
