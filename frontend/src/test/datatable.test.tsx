import { render, screen } from '@testing-library/react'
import { AxiosError } from 'axios'
import { DataTable, type Column } from '@/components/common/DataTable'
import { PortalProvider } from '@/context/PortalContext'

type Row = { id: number; name: string }
const rows: Row[] = [{ id: 1, name: 'Asha' }, { id: 2, name: 'Bala' }]
const columns: Column<Row>[] = [{ key: 'n', header: 'Name', cell: (r) => `cell:${r.name}` }]
const card = (r: Row) => <span>card:{r.name}</span>

describe('DataTable', () => {
  it('renders a table on the desktop admin portal', () => {
    render(<PortalProvider kind="admin"><DataTable<Row> columns={columns} rows={rows} mobileCard={card} /></PortalProvider>)
    expect(screen.getByRole('table')).toBeInTheDocument()
    expect(screen.getByText('cell:Asha')).toBeInTheDocument()
  })
  it('renders tappable cards in the mobile admin shell', () => {
    render(<PortalProvider kind="admin-mobile"><DataTable<Row> columns={columns} rows={rows} mobileCard={card} /></PortalProvider>)
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.getByText('card:Bala')).toBeInTheDocument()
  })
  it('shows loading, empty and error states', () => {
    const { rerender } = render(<DataTable<Row> columns={columns} rows={undefined} loading mobileCard={card} />)
    expect(document.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(0)
    rerender(<DataTable<Row> columns={columns} rows={[]} mobileCard={card} />)
    expect(screen.getByText('Nothing here yet')).toBeInTheDocument()
    rerender(<DataTable<Row> columns={columns} rows={undefined} error={new AxiosError('Network Error')} mobileCard={card} />)
    expect(screen.getByText(/Couldn’t load/)).toBeInTheDocument()
  })
})
