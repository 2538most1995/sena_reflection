import { AppLink as Link } from '@/components/app-link'
import { appRouter as router } from '@/lib/app-router'
import { appUrl } from '@/lib/app-url'
import { usePage } from '@inertiajs/react'
import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import {
  Archive,
  BookOpenText,
  CaretDown,
  ChartLineUp,
  ClockCounterClockwise,
  Database,
  FileText,
  GraduationCap,
  NotePencil,
  Plus,
  SidebarSimple,
  SignOut,
  SlidersHorizontal,
  SquaresFour,
  UserCircle,
} from '@phosphor-icons/react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { ThemeToggle } from '@/components/theme-toggle'
import { FlashAlertBridge } from '@/components/flash-messages'
import { cn } from '@/lib/utils'
import { appPathname } from '@/lib/app-url'
import type { SharedProps } from '@/types'

type NavItem = {
  href: string
  label: string
  shortLabel: string
  icon: React.ElementType
  match: (url: string) => boolean
}

const primaryItems: NavItem[] = [
  { href: '/', label: 'ภาพรวม', shortLabel: 'ภาพรวม', icon: SquaresFour, match: (url) => url === '/' || (url.startsWith('/records') && !url.startsWith('/records/create')) },
  { href: '/records/create', label: 'สร้างบันทึก', shortLabel: 'สร้าง', icon: NotePencil, match: (url) => url.startsWith('/records/create') || url.startsWith('/teaching-drafts') },
  { href: '/documents', label: 'เอกสารและพิมพ์', shortLabel: 'เอกสาร', icon: FileText, match: (url) => url.startsWith('/documents') },
  { href: '/students', label: 'ข้อมูลนักศึกษา', shortLabel: 'นักศึกษา', icon: GraduationCap, match: (url) => url.startsWith('/students') },
  { href: '/attendance-analysis', label: 'วิเคราะห์การเข้าเรียน', shortLabel: 'เข้าเรียน', icon: ChartLineUp, match: (url) => url.startsWith('/attendance-analysis') },
]

const adminItems: NavItem[] = [
  { href: '/admin', label: 'จัดการระบบ', shortLabel: 'ระบบ', icon: SlidersHorizontal, match: (url) => url === '/admin' },
  { href: '/admin/semester-backups', label: 'สำรองภาคเรียน', shortLabel: 'สำรอง', icon: Archive, match: (url) => url.startsWith('/admin/semester-backups') },
  { href: '/admin/student-api', label: 'เชื่อมต่อ SDL API', shortLabel: 'SDL API', icon: Database, match: (url) => url.startsWith('/admin/student-api') },
]

export function BrandMark({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const dims = size === 'sm' ? 'size-7 rounded-lg' : size === 'lg' ? 'size-10 rounded-xl' : 'size-8 rounded-xl'
  const iconSize = size === 'sm' ? 16 : size === 'lg' ? 22 : 18
  return (
    <span className={cn('grid shrink-0 place-items-center bg-gradient-to-br from-blue-600 to-blue-700 text-white shadow-[0_3px_10px_rgba(37,99,235,0.24)]', dims)} aria-hidden="true">
      <BookOpenText size={iconSize} weight="duotone" />
    </span>
  )
}

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className={cn('focus-ring flex shrink-0 items-center gap-2 rounded-xl', compact && 'justify-center')} aria-label="SENA Reflection หน้าหลัก">
      <BrandMark size={compact ? 'sm' : 'md'} />
      {!compact && (
        <span className="min-w-0 leading-tight max-[22rem]:hidden">
          <b className="block truncate text-[13px] font-semibold tracking-[-0.015em] text-foreground">SENA Reflection</b>
          <small className="block truncate text-[10.5px] text-muted-foreground">สกร.อำเภอเสนา</small>
        </span>
      )}
    </Link>
  )
}

function UserAvatar({ name, avatarPath, size = 'sm' }: { name?: string | null; avatarPath?: string | null; size?: 'sm' | 'md' }) {
  const initials = (name || 'U').trim().slice(0, 1)
  return (
    <span className={cn('grid shrink-0 place-items-center overflow-hidden rounded-full border border-blue-200/70 bg-blue-50 font-semibold text-blue-700 dark:border-blue-900/70 dark:bg-blue-950/70 dark:text-blue-300', size === 'sm' ? 'size-7 text-[11px]' : 'size-8 text-xs')}>
      {avatarPath ? <img src={appUrl(avatarPath)} alt="" className="size-full object-cover" /> : initials}
    </span>
  )
}

function SidebarNav({ pathname, district, compact }: { pathname: string; district: boolean; compact: boolean }) {
  const renderLink = ({ href, label, icon: Icon, match }: NavItem) => {
    const active = match(pathname)
    return (
      <Link
        key={href}
        href={href}
        prefetch="hover"
        title={compact ? label : undefined}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'focus-ring group flex items-center gap-2.5 rounded-xl text-[12.5px] transition-all duration-150',
          compact ? 'justify-center px-2 py-2' : 'px-2.5 py-2',
          active
            ? 'bg-blue-50/95 font-semibold text-blue-600 shadow-[inset_0_0_0_1px_rgba(37,99,235,0.12)] dark:bg-blue-950/60 dark:text-blue-400 dark:shadow-[inset_0_0_0_1px_rgba(59,130,246,0.22)]'
            : 'font-medium text-muted-foreground hover:bg-muted/75 hover:text-foreground',
        )}
      >
        <Icon size={17} weight={active ? 'duotone' : 'regular'} className={cn('shrink-0 transition-transform duration-150', !active && 'group-hover:scale-105')} />
        {!compact && <span className="truncate">{label}</span>}
      </Link>
    )
  }

  return (
    <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-2.5 py-3" aria-label="เมนูหลัก">
      <div className="grid gap-0.5">{primaryItems.map(renderLink)}</div>
      {district && (
        <>
          <div className={cn('my-2.5 border-t border-border/70', compact ? 'mx-1' : 'mx-1.5')} />
          {!compact && <span className="px-2.5 pb-1 text-[10.5px] font-semibold tracking-wide text-muted-foreground/80">ระบบและผู้ดูแล</span>}
          <div className="grid gap-0.5">{adminItems.map(renderLink)}</div>
        </>
      )}
    </nav>
  )
}

export function AppShell({ children, wide = false }: { children: React.ReactNode; wide?: boolean }) {
  const { url, props } = usePage<SharedProps>()
  const pathname = appPathname(url)
  const user = props?.auth?.user
  const district = user?.role === 'district'
  const logout = () => router.post('/logout')
  const isCreatePage = pathname === '/records/create'
  const [collapsed, setCollapsed] = useState<boolean>(() => wide)

  const currentSection = [...primaryItems, ...(district ? adminItems : [])].find((item) => item.match(pathname))
  const mobileBottomItems: NavItem[] = district
    ? [primaryItems[0], primaryItems[1], primaryItems[2], primaryItems[4], adminItems[0]]
    : [primaryItems[0], primaryItems[1], primaryItems[2], primaryItems[3], primaryItems[4]]

  return (
    <div className="flex min-h-[100dvh] bg-background text-[13px]">
      <FlashAlertBridge />
      <a href="#main-content" className="fixed left-3 top-3 z-50 -translate-y-20 rounded-xl bg-foreground px-4 py-2 text-xs font-semibold text-background focus:translate-y-0">ข้ามไปยังเนื้อหา</a>

      {/* Slim Desktop Collapsible Left Sidebar */}
      <aside
        className={cn(
          'sticky top-0 hidden h-[100dvh] shrink-0 flex-col border-r border-border/80 bg-card transition-[width] duration-200 lg:flex',
          collapsed ? 'w-[64px]' : 'w-[202px] xl:w-[218px]',
        )}
      >
        <div className={cn('flex h-16 shrink-0 items-center border-b border-border/70', collapsed ? 'justify-center px-2' : 'justify-between px-3.5')}>
          <Brand compact={collapsed} />
        </div>

        <SidebarNav pathname={pathname} district={district} compact={collapsed} />

        {/* Compact Sidebar User Footer */}
        <div className={cn('shrink-0 border-t border-border/70 p-2.5', collapsed && 'flex justify-center')}>
          <Link
            href="/profile"
            title={collapsed ? user?.name || 'โปรไฟล์' : undefined}
            className={cn('focus-ring flex items-center gap-2 rounded-xl p-1.5 transition-colors hover:bg-muted/75', collapsed && 'justify-center')}
          >
            <UserAvatar name={user?.name} avatarPath={user?.avatar_path} />
            {!collapsed && (
              <span className="min-w-0 flex-1 leading-tight">
                <b className="block truncate text-[11.5px] font-semibold text-foreground">{user?.name}</b>
                <small className="block truncate text-[10px] text-muted-foreground">{district ? 'ผู้ดูแลระดับอำเภอ' : 'ผู้ใช้ระดับตำบล'}</small>
              </span>
            )}
          </Link>
        </div>
      </aside>

      {/* Main Column (No overflow-hidden so sticky .de-action-bar at top:65px works cleanly) */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-border/80 bg-card/90 backdrop-blur-md">
          <div className={cn('mx-auto flex h-14 items-center gap-2.5 px-3.5 sm:px-5 lg:h-16 lg:px-6', wide ? 'max-w-none' : 'max-w-[1440px]')}>
            <button
              type="button"
              onClick={() => setCollapsed((current) => !current)}
              className="focus-ring hidden size-8 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-transparent text-muted-foreground transition-colors hover:border-border/80 hover:bg-muted/70 hover:text-foreground lg:inline-flex"
              aria-label={collapsed ? 'ขยายแถบเมนูด้านซ้าย' : 'ย่อแถบเมนูด้านซ้าย'}
              title={collapsed ? 'ขยายแถบเมนู' : 'ย่อแถบเมนู'}
            >
              <SidebarSimple size={18} weight="duotone" />
            </button>

            <div className="min-w-0 lg:hidden">
              <Brand />
            </div>

            {currentSection && (
              <div className="hidden items-center gap-2 text-xs text-muted-foreground lg:flex">
                <span className="h-3.5 w-px bg-border" aria-hidden="true" />
                <span className="font-medium text-foreground/85">{currentSection.label}</span>
              </div>
            )}

            <div className="ml-auto flex shrink-0 items-center gap-1.5 max-[22rem]:gap-0.5">
              {!isCreatePage && (
                <Button asChild size="sm" className="h-8 gap-1 rounded-xl px-3 text-xs font-semibold max-[22rem]:size-8 max-[22rem]:p-0">
                  <Link href="/records/create">
                    <Plus size={14} weight="bold" />
                    <span className="hidden sm:inline">สร้างบันทึก</span>
                    <span className="sm:hidden max-[22rem]:sr-only">สร้าง</span>
                  </Link>
                </Button>
              )}
              <ThemeToggle />
              <DropdownMenu.Root>
                <DropdownMenu.Trigger asChild>
                  <button className="focus-ring flex cursor-pointer items-center gap-1.5 rounded-xl border border-transparent p-1 pr-2 text-left transition-colors duration-150 hover:border-border/80 hover:bg-muted/70" aria-label="เมนูบัญชี">
                    <UserAvatar name={user?.name} avatarPath={user?.avatar_path} />
                    <span className="hidden max-w-32 leading-tight xl:block">
                      <b className="block truncate text-[11.5px] font-semibold text-foreground">{user?.name}</b>
                      <small className="block truncate text-[10px] text-muted-foreground">{district ? 'ผู้ดูแลระดับอำเภอ' : 'ผู้ใช้ระดับตำบล'}</small>
                    </span>
                    <CaretDown size={12} className="text-muted-foreground" />
                  </button>
                </DropdownMenu.Trigger>
                <DropdownMenu.Portal>
                  <DropdownMenu.Content align="end" sideOffset={8} className="z-50 min-w-52 rounded-2xl border border-border bg-popover p-1.5 text-popover-foreground shadow-xl">
                    <DropdownMenu.Label className="px-2.5 py-1.5">
                      <b className="block truncate text-xs font-semibold text-foreground">{user?.name}</b>
                      <small className="block truncate text-[10.5px] font-normal text-muted-foreground">{user?.username}</small>
                    </DropdownMenu.Label>
                    <DropdownMenu.Separator className="my-1 h-px bg-border/80" />
                    <DropdownMenu.Item asChild>
                      <Link href="/teaching-drafts/manage" className="flex cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-xs outline-none hover:bg-accent focus:bg-accent">
                        <ClockCounterClockwise size={16} weight="duotone" className="text-primary" />จัดการร่างของฉัน
                      </Link>
                    </DropdownMenu.Item>
                    <DropdownMenu.Item asChild>
                      <Link href="/profile" className="flex cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-xs outline-none hover:bg-accent focus:bg-accent">
                        <UserCircle size={16} weight="duotone" className="text-primary" />โปรไฟล์และรหัสผ่าน
                      </Link>
                    </DropdownMenu.Item>
                    <DropdownMenu.Separator className="my-1 h-px bg-border/80" />
                    <DropdownMenu.Item onSelect={logout} className="flex cursor-pointer items-center gap-2 rounded-xl px-2.5 py-2 text-xs text-destructive outline-none hover:bg-destructive/10 focus:bg-destructive/10">
                      <SignOut size={16} weight="duotone" />ออกจากระบบ
                    </DropdownMenu.Item>
                  </DropdownMenu.Content>
                </DropdownMenu.Portal>
              </DropdownMenu.Root>
            </div>
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className={cn('mx-auto w-full scroll-mt-16 flex-1 px-3.5 py-4 pb-24 sm:px-5 sm:py-5 lg:px-6 lg:pb-8', wide ? 'max-w-none' : 'max-w-[1440px]')}>
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav aria-label="เมนูลัดด้านล่าง" className="fixed inset-x-0 bottom-0 z-30 border-t border-border/80 bg-card/95 px-2 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden">
        <div className="mx-auto grid max-w-md grid-cols-5 gap-1 py-1.5">
          {mobileBottomItems.map(({ href, shortLabel, icon: Icon, match }) => {
            const active = match(pathname)
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'focus-ring flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[10.5px] transition-colors',
                  active ? 'bg-blue-50/90 font-semibold text-blue-600 dark:bg-blue-950/60 dark:text-blue-400' : 'font-medium text-muted-foreground hover:text-foreground',
                )}
              >
                <Icon size={19} weight={active ? 'duotone' : 'regular'} />
                <span className="truncate">{shortLabel}</span>
              </Link>
            )
          })}
        </div>
      </nav>
    </div>
  )
}

export function PageHeader({ title, description, action }: { title: string; description?: string; action?: React.ReactNode }) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:mb-6 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-lg font-bold tracking-[-0.025em] text-foreground sm:text-xl">{title}</h1>
        {description && <p className="mt-0.5 max-w-[65ch] text-xs leading-5 text-muted-foreground sm:text-[13px]">{description}</p>}
      </div>
      {action}
    </div>
  )
}
