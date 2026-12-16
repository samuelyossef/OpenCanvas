import { useCallback, useEffect, useRef, useState } from "react";

import { WORKBOOK_MIME_TYPE, toXlsxBytes, workbookExportName } from "../lib/canvasWorkbook";
import { downloadWorkbookBytes, getWorkbookBytes, saveWorkbookBytes } from "../lib/workbookStore";
import { toastStore } from "../lib/notifications";
import { XlsxViewerPreview } from "./extend/xlsx-viewer";

/**
 * Mostra a planilha enviada pelo usuário com o arquivo original (todas as abas, mesclagens,
 * formatos e fórmulas com o valor calculado). Edições são guardadas neste navegador e
 * o botão de download exporta o estado atual como .xlsx.
 */
export default function CanvasWorkbookView({ workbookId, workbookName = "", title, readOnly = false }) {
  const [src, setSrc] = useState(null);
  const [missing, setMissing] = useState(false);
  // Última versão editada, usada pelo botão de exportar (o download do viewer usa o arquivo original).
  const latestBytesRef = useRef(null);

  useEffect(() => {
    let objectUrl = null;
    let cancelled = false;
    setSrc(null);
    setMissing(false);

    getWorkbookBytes(workbookId)
      .then((bytes) => {
        if (cancelled) return;
        if (!bytes) {
          setMissing(true);
          return;
        }
        objectUrl = URL.createObjectURL(new Blob([bytes], { type: WORKBOOK_MIME_TYPE }));
        setSrc(objectUrl);
      })
      .catch(() => {
        if (!cancelled) setMissing(true);
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [workbookId]);

  const handleWorkbookChange = useCallback(
    (snapshot) => {
      if (!snapshot) return;
      latestBytesRef.current = snapshot;
      // O viewer já espera 350 ms antes de entregar cada versão; cada versão vai direto ao navegador.
      saveWorkbookBytes(workbookId, snapshot).catch(() => {
        toastStore.add({
          text: "Não consegui guardar as alterações da planilha neste navegador.",
          tone: "error",
          duration: 6000,
        });
      });
    },
    [workbookId]
  );

  const handleExport = useCallback(async () => {
    try {
      // Sem edição nesta sessão, exporta o que está guardado (o arquivo original ou a última versão salva).
      const bytes = latestBytesRef.current || (await getWorkbookBytes(workbookId));
      if (!bytes) {
        toastStore.add({ text: "A planilha ainda não está disponível para exportar.", tone: "warning", duration: 4000 });
        return;
      }
      // Versões editadas já são .xlsx; a original pode ser .csv ou .ods e precisa ser convertida.
      downloadWorkbookBytes(toXlsxBytes(bytes, workbookName), workbookExportName(title), WORKBOOK_MIME_TYPE);
    } catch {
      toastStore.add({ text: "Não consegui exportar a planilha.", tone: "error", duration: 6000 });
    }
  }, [workbookId, title, workbookName]);

  if (missing) {
    return (
      <div className="grid h-full place-items-center px-6 text-center text-sm text-neutral-500">
        A planilha original não está mais guardada neste navegador. Envie o arquivo de novo para abri-la no Canvas.
      </div>
    );
  }

  if (!src) {
    return (
      <div className="grid h-full place-items-center text-sm text-neutral-400">
        Preparando planilha…
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex justify-end border-b border-neutral-200 px-3 py-2">
        <button
          type="button"
          onClick={handleExport}
          className="rounded-md px-3 py-1 text-sm text-neutral-700 hover:bg-neutral-100"
        >
          Exportar .xlsx
        </button>
      </div>
      <div className="min-h-0 flex-1">
        <XlsxViewerPreview
          key={src}
          src={src}
          fileName={workbookExportName(title)}
          onWorkbookChange={readOnly ? undefined : handleWorkbookChange}
          readOnly={readOnly}
          showDownload={false}
          showUpload={false}
          className="h-full! min-h-0 w-full rounded-none border-0"
        />
      </div>
    </div>
  );
}
