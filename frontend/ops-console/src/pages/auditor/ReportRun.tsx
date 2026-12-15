import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Download, Maximize2, Minimize2 } from 'lucide-react';
import { apiErrorMessage } from '@damp/web-shared/api';
import { reportsApi } from '@damp/web-shared/api/reports';
import { formatDateTime, humanize, useAsync } from '@damp/web-shared/lib';
import { Button, Callout, Card, CardHeader, ErrorState, KeyValueList, MonoRef, PageHeader, Pagination, Skeleton, StatusBadge } from '@damp/web-shared/ui';
import { BackLink } from '../../components/Detail';

const RUN_PAGE_SIZES = [50, 100, 250, 500];

const summaryValue = (v: unknown) => (Array.isArray(v) ? `${v.length} items` : typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v ?? '—'));

/** One report run, full width: every stored row, the CSV, and a browser full-screen view of the table. */
export default function ReportRun() {
  const { runId = '' } = useParams();
  const run = useAsync(() => reportsApi.run(runId), [runId]);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(RUN_PAGE_SIZES[0]);
  const [fullscreen, setFullscreen] = useState(false);
  const tableCard = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sync = () => setFullscreen(document.fullscreenElement === tableCard.current);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);

  const r = run.data;
  const columns = r?.result?.columns ?? [];
  const all = r?.result?.rows ?? [];
  const rows = all.slice((page - 1) * pageSize, page * pageSize);
  const summary = Object.entries(r?.result?.summary ?? {}).map(([k, v]) => ({ label: humanize(k), value: summaryValue(v) }));

  const download = async () => {
    setDownloading(true);
    setDownloadError(null);
    try {
      await reportsApi.downloadCsv(runId);
    } catch (err) {
      setDownloadError(apiErrorMessage(err));
    } finally {
      setDownloading(false);
    }
  };
  const toggleFullscreen = () => (fullscreen ? document.exitFullscreen() : tableCard.current?.requestFullscreen());

  return (
    <>
      <BackLink to="/reports">Reports</BackLink>
      <PageHeader eyebrow="Report run" title={r ? humanize(r.kind) : 'Report run'} description={<MonoRef value={runId} />} />
      {run.error ? (
        <Card><ErrorState message={apiErrorMessage(run.error)} onRetry={run.reload} /></Card>
      ) : !r ? (
        <Skeleton className="h-64 w-full" />
      ) : (
        <div className="flex flex-col gap-5">
          {r.error && <Callout tone="danger" title="This run failed">{r.error}</Callout>}
          {downloadError && <Callout tone="danger">{downloadError}</Callout>}
          <Card>
            <KeyValueList
              items={[
                { label: 'Status', value: <StatusBadge status={r.status} /> },
                { label: 'Started', value: formatDateTime(r.startedAt) },
                { label: 'Finished', value: formatDateTime(r.finishedAt) },
                { label: 'Rows', value: r.rowCount },
                { label: 'Result hash', value: <MonoRef value={r.resultHash} /> },
                ...summary,
              ]}
            />
          </Card>
          {columns.length > 0 && (
            <div ref={tableCard} className={fullscreen ? 'h-dvh overflow-auto bg-canvas p-4' : undefined}>
              <Card>
                <CardHeader
                  title="Results"
                  actions={
                    <div className="flex flex-wrap gap-2">
                      {document.fullscreenEnabled && (
                        <Button size="sm" variant="secondary" icon={fullscreen ? <Minimize2 className="size-4" aria-hidden /> : <Maximize2 className="size-4" aria-hidden />} onClick={toggleFullscreen}>
                          {fullscreen ? 'Exit full screen' : 'Full screen'}
                        </Button>
                      )}
                      {r.status === 'COMPLETE' && (
                        <Button size="sm" icon={<Download className="size-4" aria-hidden />} loading={downloading} onClick={download}>
                          Download CSV
                        </Button>
                      )}
                    </div>
                  }
                />
                <div className={`overflow-auto rounded-[12px] border border-line ${fullscreen ? 'max-h-[calc(100dvh-14rem)]' : 'max-h-[70dvh]'}`}>
                  <table className="w-full border-collapse text-[12.5px]">
                    <thead className="sticky top-0 bg-canvas">
                      <tr>
                        {columns.map((c) => (
                          <th key={c} scope="col" className="px-3 py-2 text-left font-bold whitespace-nowrap text-muted">{c}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row, i) => (
                        <tr key={(page - 1) * pageSize + i} className="border-t border-line">
                          {columns.map((c) => (
                            <td key={c} className="px-3 py-1.5 font-mono whitespace-nowrap text-ink">{summaryCell(row[c])}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pagination page={page} pageSize={pageSize} total={all.length} onPageChange={setPage} pageSizeOptions={RUN_PAGE_SIZES} onPageSizeChange={(n) => { setPageSize(n); setPage(1); }} />
              </Card>
            </div>
          )}
        </div>
      )}
    </>
  );
}

const summaryCell = (v: unknown) => (typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v ?? ''));
