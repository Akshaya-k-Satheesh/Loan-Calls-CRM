import { KeyRound, LogOut, Smartphone, Monitor } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { NameAvatar } from '@/components/common/Avatar'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useAuth } from '@/context/AuthContext'
import { usePortal } from '@/context/PortalContext'

export function UserMenu({ compact }: { compact?: boolean }) {
  const { user, logout, isAdmin } = useAuth()
  const { to, kind } = usePortal()
  const navigate = useNavigate()
  if (!user) return null
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex items-center gap-2 rounded-lg p-1 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">
        <NameAvatar name={user.full_name} />
        {!compact && (
          <span className="hidden min-w-0 sm:block">
            <span className="block truncate text-sm font-medium leading-tight">{user.full_name}</span>
            <span className="block text-xs text-muted-foreground">{isAdmin ? 'Administrator' : user.employee_code}</span>
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel className="font-normal">
          <div className="text-sm font-medium">{user.full_name}</div>
          <div className="truncate text-xs text-muted-foreground">{user.email}</div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to={to('/settings')}>
            <KeyRound /> Profile & password
          </Link>
        </DropdownMenuItem>
        {isAdmin && kind === 'admin' && (
          <DropdownMenuItem asChild>
            <Link to="/admin-mobile">
              <Smartphone /> Open mobile admin
            </Link>
          </DropdownMenuItem>
        )}
        {isAdmin && kind === 'admin-mobile' && (
          <DropdownMenuItem asChild>
            <Link to="/admin">
              <Monitor /> Desktop admin
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          onClick={async () => {
            await logout()
            navigate('/login', { replace: true })
          }}
        >
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
