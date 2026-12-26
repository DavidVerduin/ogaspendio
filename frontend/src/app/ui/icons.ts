import { ArrowLeft, ChevronLeft, ChevronRight, CircleAlert, CircleHelp, Cloud, CloudOff, House, LogOut, RefreshCw, Settings, Shield, User, X, type IconNode } from 'lucide';

/** Iconos de la interfaz. */
export const ICONS: Record<string, IconNode> = {
  back: ArrowLeft, 'circle-help': CircleHelp, out: LogOut, settings: Settings, shield: Shield, user: User, close: X, home: House, next: ChevronRight, prev: ChevronLeft, cloud: Cloud, offline: CloudOff, sync: RefreshCw, alert: CircleAlert,
};
