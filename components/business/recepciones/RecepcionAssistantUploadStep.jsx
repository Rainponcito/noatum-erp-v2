import React, { useRef } from 'react';
import { Bot, FileUp, Loader2 } from 'lucide-react';
import Button from '@/components/ui/Button';

const ACCEPT = 'application/pdf,image/jpeg,image/png,image/webp';

export default function RecepcionAssistantUploadStep({ file, setFile, onAnalyze, loading, error }) {
  const inputRef = useRef(null);
  return (
    <div className="space-y-5">
      <div className="rounded-2xl border-2 border-blue-100 bg-blue-50 p-5 dark:border-blue-900/50 dark:bg-blue-950/20">
        <div className="flex items-start gap-3">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-blue-600 text-white shadow-sm"><Bot size={22} /></div>
          <div>
            <h4 className="text-base font-extrabold text-slate-900 dark:text-white">Asistente IA de Recepción</h4>
            <p className="mt-1 text-sm font-semibold text-slate-600 dark:text-slate-300">Sube una guía en PDF o imagen. La IA propondrá una recepción editable; nada se guarda automáticamente.</p>
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="flex min-h-[180px] w-full flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-slate-300 bg-white p-6 text-center transition-colors hover:border-blue-500 hover:bg-blue-50/40 dark:border-slate-700 dark:bg-slate-950 dark:hover:border-blue-600 dark:hover:bg-blue-950/20"
      >
        <FileUp size={34} className="text-blue-600 dark:text-blue-300" />
        <span className="text-sm font-extrabold text-slate-800 dark:text-slate-100">Seleccionar guía PDF o imagen</span>
        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">PDF, JPG, PNG o WEBP · máximo 15 MB</span>
        {file && <span className="rounded-full bg-blue-100 px-3 py-1 text-xs font-bold text-blue-700 dark:bg-blue-900/40 dark:text-blue-200">{file.name}</span>}
      </button>
      <input ref={inputRef} type="file" accept={ACCEPT} className="hidden" onChange={(e) => setFile(e.target.files?.[0] || null)} />

      {error && <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm font-bold text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/20 dark:text-rose-300">{error}</div>}

      <div className="flex justify-end gap-3">
        <Button type="button" variant="primary" icon={loading ? Loader2 : Bot} loading={loading} disabled={!file || loading} onClick={onAnalyze}>
          {loading ? 'Analizando…' : 'Analizar guía'}
        </Button>
      </div>
    </div>
  );
}
