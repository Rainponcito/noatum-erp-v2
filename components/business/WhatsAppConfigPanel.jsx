import React, { useState, useEffect } from 'react';
import { MessageCircle, Save, Loader2 } from 'lucide-react';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Field from '@/components/ui/Field';
import TextArea from '@/components/ui/TextArea';

// Panel de Administración para elegir a quién se avisa por WhatsApp
// cuando se sube una guía de despacho a chequear (ver
// app/api/guias-despacho/route.js → sendWhatsAppNotification). Los
// números se guardan en la base (whatsapp_configuracion); las
// credenciales de Twilio en sí son secretas y viven solo en variables
// de entorno del servidor (TWILIO_ACCOUNT_SID/TWILIO_AUTH_TOKEN/
// TWILIO_WHATSAPP_FROM) — no se editan desde acá.
export default function WhatsAppConfigPanel({ showToast }) {
  const [numeros, setNumeros] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch('/api/whatsapp-config');
        const data = await res.json();
        setNumeros((data.destinatarios || []).join('\n'));
      } catch {
        showToast?.('No se pudo cargar la configuración de WhatsApp', 'error');
      } finally {
        setLoading(false);
      }
    })();
  }, [showToast]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const destinatarios = numeros.split(/\r?\n/).map((n) => n.trim()).filter(Boolean);
      const res = await fetch('/api/whatsapp-config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ destinatarios, activo: true }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Error al guardar');
      showToast?.('Destinatarios de WhatsApp actualizados.');
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card padding="p-5" className="space-y-4 max-w-xl">
      <div className="flex items-center gap-2.5">
        <div className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-600 text-white"><MessageCircle size={18} /></div>
        <div>
          <p className="text-sm font-extrabold text-slate-800 dark:text-slate-100">Notificaciones de WhatsApp</p>
          <p className="text-[11px] font-semibold text-slate-450">Avisa cuando se sube una guía nueva a chequear (vía Twilio).</p>
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-6"><Loader2 className="animate-spin text-blue-500" size={22} /></div>
      ) : (
        <>
          <Field label="Números destino" hint="Uno por línea, formato internacional. Ej: +56912345678">
            <TextArea value={numeros} onChange={(e) => setNumeros(e.target.value)} placeholder={'+56912345678\n+56998765432'} />
          </Field>
          <div className="flex justify-end">
            <Button type="button" variant="primary" icon={saving ? Loader2 : Save} loading={saving} onClick={handleSave}>
              {saving ? 'Guardando…' : 'Guardar'}
            </Button>
          </div>
          <p className="text-[11px] font-semibold text-slate-450">
            Requiere las variables de entorno TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN y TWILIO_WHATSAPP_FROM configuradas en Vercel. Sin eso, la guía se sube igual pero no se envía el aviso.
          </p>
        </>
      )}
    </Card>
  );
}
