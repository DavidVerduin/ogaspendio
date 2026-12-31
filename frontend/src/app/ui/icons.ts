import { ArrowLeftRight, History, ArrowLeft, Baby, Banknote, Beer, Bike, BookOpen, Briefcase, Bus, Cake, Calendar, Camera, Car, ChevronLeft, ChevronRight, CircleAlert, CircleHelp, Clapperboard, Cloud, CloudOff, Coffee, Coins, CreditCard, Delete, Droplets, Dumbbell, Flame, Flower2, Fuel, Gamepad2, Gift, GraduationCap, Hammer, HandCoins, Headphones, HeartPulse, House, IceCreamCone, Landmark, Laptop, Lightbulb, LogOut, Minus, Music, Palette, PawPrint, Pencil, PiggyBank, Pill, Pizza, Plane, Plus, Receipt, Redo2, RefreshCw, Scissors, Settings, Shapes, Shield, Shirt, ShoppingBag, ShoppingCart, Smartphone, Sofa, Sprout, Stethoscope, Ticket, TrainFront, Trash2, TrendingUp, Undo2, User, Users, Utensils, Wallet, Wifi, Wrench, X, type IconNode, Search, List, ChevronUp, ChevronDown, Archive, Repeat, ChartColumn, Gauge, Pause, Play, Tags, Check, ListChecks,
} from 'lucide';

/** Los que se pueden elegir para tags y cuentas. El nombre se guarda en los datos: no lo cambies. */
export const PICKABLE: Record<string, IconNode> = {
  'shopping-cart': ShoppingCart, utensils: Utensils, pizza: Pizza, coffee: Coffee, beer: Beer, 'ice-cream': IceCreamCone, house: House, sofa: Sofa, lightbulb: Lightbulb, droplets: Droplets, flame: Flame, wifi: Wifi, smartphone: Smartphone, receipt: Receipt, hammer: Hammer, wrench: Wrench,
  bus: Bus, train: TrainFront, car: Car, fuel: Fuel, bike: Bike, plane: Plane, 'heart-pulse': HeartPulse, stethoscope: Stethoscope, pill: Pill, dumbbell: Dumbbell, scissors: Scissors, shirt: Shirt, 'shopping-bag': ShoppingBag, clapperboard: Clapperboard, music: Music, headphones: Headphones, gamepad: Gamepad2, ticket: Ticket, book: BookOpen,
  graduation: GraduationCap, palette: Palette, camera: Camera, laptop: Laptop, gift: Gift, cake: Cake, baby: Baby, users: Users, 'paw-print': PawPrint, flower: Flower2, sprout: Sprout, shapes: Shapes, briefcase: Briefcase, 'piggy-bank': PiggyBank, coins: Coins, 'hand-coins': HandCoins, banknote: Banknote, 'trending-up': TrendingUp, landmark: Landmark, wallet: Wallet, 'credit-card': CreditCard,
};
/** Iconos de la interfaz. */
export const ICONS: Record<string, IconNode> = {
  ...PICKABLE, calendar: Calendar, back: ArrowLeft, 'circle-help': CircleHelp, out: LogOut, settings: Settings, shield: Shield, user: User, close: X, home: House, next: ChevronRight, prev: ChevronLeft, cloud: Cloud, offline: CloudOff, sync: RefreshCw, alert: CircleAlert,
  plus: Plus, minus: Minus, erase: Delete, undo: Undo2, redo: Redo2, trash: Trash2, edit: Pencil, search: Search, list: List, up: ChevronUp, down: ChevronDown, archive: Archive, history: History, exchange: ArrowLeftRight, repeat: Repeat, gauge: Gauge, chart: ChartColumn, pause: Pause, play: Play, tags: Tags, check: Check, select: ListChecks,
};
