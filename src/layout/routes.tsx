import type { ComponentType } from 'react'
import {
  ArrowLeftRight, CalendarCheck, History as HistoryIcon, Inbox as InboxIcon, LayoutDashboard, LineChart,
  MoreHorizontal, Receipt, Settings as SettingsIcon, Upload, Wallet, type LucideIcon,
} from 'lucide-react'
import Overview from '../pages/Overview'
import Import from '../pages/Import'
import Inbox from '../pages/Inbox'
import Transactions from '../pages/Transactions'
import Budget from '../pages/Budget'
import Transfers from '../pages/Transfers'
import Balance from '../pages/Balance'
import YearSettlement from '../pages/YearSettlement'
import History from '../pages/History'
import Settings from '../pages/Settings'
import More from '../pages/More'

export interface RouteDef {
  path: string
  title: string
  /** Kort navn til navigation */
  nav: string
  icon: LucideIcon
  page: ComponentType
  viewer: boolean
  /** Vis månedsvælgeren i topbaren */
  month: boolean
}

export const ROUTES: RouteDef[] = [
  { path: '/', title: 'Overblik', nav: 'Overblik', icon: LayoutDashboard, page: Overview, viewer: true, month: true },
  { path: '/import', title: 'Importér posteringer', nav: 'Importér', icon: Upload, page: Import, viewer: false, month: false },
  { path: '/indbakke', title: 'Indbakke', nav: 'Indbakke', icon: InboxIcon, page: Inbox, viewer: false, month: false },
  { path: '/posteringer', title: 'Posteringer', nav: 'Posteringer', icon: Receipt, page: Transactions, viewer: false, month: true },
  { path: '/budget', title: 'Budget', nav: 'Budget', icon: Wallet, page: Budget, viewer: false, month: false },
  { path: '/overforsler', title: 'Overførsler', nav: 'Overførsler', icon: ArrowLeftRight, page: Transfers, viewer: true, month: true },
  { path: '/saldo', title: 'Saldo', nav: 'Saldo', icon: LineChart, page: Balance, viewer: true, month: false },
  { path: '/aar', title: 'Årsopgørelse', nav: 'Årsopgørelse', icon: CalendarCheck, page: YearSettlement, viewer: false, month: false },
  { path: '/historik', title: 'Historik', nav: 'Historik', icon: HistoryIcon, page: History, viewer: false, month: false },
  { path: '/indstillinger', title: 'Indstillinger', nav: 'Indstillinger', icon: SettingsIcon, page: Settings, viewer: true, month: false },
]

export const MORE_ROUTE: RouteDef = {
  path: '/mere', title: 'Mere', nav: 'Mere', icon: MoreHorizontal, page: More, viewer: true, month: false,
}

/** Bundnavigation på mobil (admin). */
export const BOTTOM_ADMIN = ['/', '/indbakke', '/budget', '/overforsler']
export const BOTTOM_VIEWER = ['/', '/overforsler', '/saldo', '/indstillinger']

export function routesFor(viewer: boolean): RouteDef[] {
  return ROUTES.filter((r) => !viewer || r.viewer)
}

export function findRoute(path: string, viewer: boolean): RouteDef {
  if (path === MORE_ROUTE.path) return MORE_ROUTE
  return routesFor(viewer).find((r) => r.path === path) ?? ROUTES[0]
}
