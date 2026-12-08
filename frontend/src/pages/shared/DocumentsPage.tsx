import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Eye, FileImage, FileText } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { DataTable, type Column } from '@/components/common/DataTable'
import { FilterSelect, SearchInput, Segmented, Toolbar } from '@/components/common/Filters'
import { PageHeader, Panel } from '@/components/common/PageHeader'
import { Pagination } from '@/components/common/Pagination'
import { EmptyState } from '@/components/common/States'
import { StatusBadge } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/context/AuthContext'
import { usePortal } from '@/context/PortalContext'
import { DocumentPreviewDialog } from '@/features/documents/DocumentDialogs'
import { useEmployeeOptions } from '@/hooks/useLookups'
import { useUrlState } from '@/hooks/useUrlState'
import { documentsApi } from '@/services/endpoints'
import type { CustomerDocument } from '@/types'
import { DOC_STATUS, DOC_TYPES } from '@/utils/constants'
import { fileSize, smartDateTime } from '@/utils/format'

type Bucket = '' | 'PENDING' | 'APPROVED' | 'REJECTED'
const DEFAULTS = { status: 'PENDING', search: '', doc_type: '', employee: '' }

export default function DocumentsPage() {
  const { isAdmin } = useAuth()
  const { to } = usePortal()
  const [f, setF] = useUrlState(DEFAULTS)
  const [preview, setPreview] = useState<CustomerDocument | null>(null)
  const { options: employees } = useEmployeeOptions()
  const params = { ...f, page_size: 25 }
  const list = useQuery({ queryKey: ['documents', params], queryFn: () => documentsApi.list(params), placeholderData: keepPreviousData })
  const counts = useQuery({ queryKey: ['documents', 'counts'], queryFn: () => documentsApi.counts() })
  const c = counts.data ?? {}

  const columns = useMemo<Column<CustomerDocument>[]>(() => [
    {
      key: 'doc', header: 'Document', cell: (d) => (
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-lg bg-muted text-muted-foreground">{d.is_image ? <FileImage className="size-4" /> : <FileText className="size-4" />}</span>
          <div><div className="font-medium">{d.doc_type_display}</div><div className="max-w-56 truncate text-xs text-muted-foreground">{d.original_name} · {fileSize(d.size)}</div></div>
        </div>
      ),
    },
    { key: 'cust', header: 'Customer', cell: (d) => <Link to={to(`/leads/${d.lead}`)} onClick={(e) => e.stopPropagation()} className="font-medium hover:underline">{d.lead_name}</Link> },
    ...(isAdmin ? [{ key: 'by', header: 'Uploaded by', cell: (d: CustomerDocument) => d.uploaded_by_name ?? '—' }] : []),
    { key: 'when', header: 'Uploaded', cell: (d) => <span className="whitespace-nowrap text-muted-foreground">{smartDateTime(d.created_at)}</span> },
    { key: 'status', header: 'Status', cell: (d) => <div><StatusBadge options={DOC_STATUS} value={d.status} />{d.status === 'REJECTED' && d.remarks && <div className="mt-0.5 max-w-52 truncate text-xs text-rose-600">{d.remarks}</div>}</div> },
    { key: 'act', header: '', className: 'text-right', cell: (d) => <Button size="sm" variant={isAdmin && d.status === 'PENDING' ? 'default' : 'outline'} onClick={(e) => { e.stopPropagation(); setPreview(d) }}><Eye /> {isAdmin && d.status === 'PENDING' ? 'Review' : 'View'}</Button> },
  ], [isAdmin, to])

  return (
    <div className="space-y-5">
      <PageHeader title="Documents" description={isAdmin ? 'Verify customer documents. Approving the last required document moves waiting applications forward automatically.' : 'Documents you collected and their verification status.'} />
      <Panel bodyClassName="p-0">
        <div className="border-b p-3">
          <Segmented<Bucket> value={f.status as Bucket} onChange={(v) => setF({ status: v })} items={[
            { value: 'PENDING', label: 'Pending', count: c.PENDING ?? 0 },
            { value: 'REJECTED', label: 'Rejected', count: c.REJECTED ?? 0 },
            { value: 'APPROVED', label: 'Approved', count: c.APPROVED ?? 0 },
            { value: '', label: 'All' },
          ]} />
        </div>
        <Toolbar>
          <SearchInput value={f.search} onChange={(v) => setF({ search: v })} placeholder="Search customer or file…" />
          <FilterSelect value={f.doc_type} onChange={(v) => setF({ doc_type: v })} options={DOC_TYPES} placeholder="Type" allLabel="All types" />
          {isAdmin && <FilterSelect value={f.employee} onChange={(v) => setF({ employee: v })} options={employees} placeholder="Employee" allLabel="All employees" />}
        </Toolbar>
        <DataTable
          columns={columns}
          rows={list.data?.results}
          loading={list.isLoading || list.isFetching}
          error={list.error}
          onRetry={list.refetch}
          onRowClick={setPreview}
          empty={<EmptyState icon={FileText} title={f.status === 'PENDING' ? 'No documents waiting for verification' : 'No documents'} />}
          mobileCard={(d) => (
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate font-medium">{d.doc_type_display} · {d.lead_name}</div>
                <div className="text-xs text-muted-foreground">{smartDateTime(d.created_at)}{isAdmin && d.uploaded_by_name ? ` · ${d.uploaded_by_name}` : ''}</div>
              </div>
              <StatusBadge options={DOC_STATUS} value={d.status} />
            </div>
          )}
        />
        {list.data && <Pagination page={list.data.page} totalPages={list.data.total_pages} count={list.data.count} pageSize={list.data.page_size} onChange={(p) => setF({ page: String(p) })} />}
      </Panel>
      <DocumentPreviewDialog doc={preview} onOpenChange={(o) => !o && setPreview(null)} />
    </div>
  )
}
