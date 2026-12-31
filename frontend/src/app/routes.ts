import { inject } from '@angular/core';
import { Routes } from '@angular/router';
import { Data } from './core/data';
import { adminGuard, authGuard } from './core/session';

const T = (s: string) => `${s} · Ogaspendio`;
export const routes: Routes = [
  { path: 'entrar', title: T('Entrar'), loadComponent: () => import('./pages/auth.page').then((m) => m.AuthPage) },
  { path: '', canActivate: [authGuard], resolve: { _: () => inject(Data).open() }, children: [
    { path: 'nuevo/:kind', title: T('Apuntar'), loadComponent: () => import('./pages/entry.page').then((m) => m.EntryPage) },
    { path: 'movimiento/:id', title: T('Modificar'), loadComponent: () => import('./pages/entry.page').then((m) => m.EntryPage) },
    { path: '', loadComponent: () => import('./ui/shell').then((m) => m.Shell), children: [
      { path: '', pathMatch: 'full', title: 'Ogaspendio', loadComponent: () => import('./pages/home.page').then((m) => m.HomePage) },
      { path: 'movimientos', title: T('Movimientos'), loadComponent: () => import('./pages/moves.page').then((m) => m.MovesPage) },
      { path: 'etiquetar', title: T('Etiquetar'), loadComponent: () => import('./pages/label.page').then((m) => m.LabelPage) },
      { path: 'ogacount', title: T('Ogacount'), loadComponent: () => import('./pages/ogacount.page').then((m) => m.OgacountPage) },
      { path: 'banco', title: T('Importar del banco'), loadComponent: () => import('./pages/bank.page').then((m) => m.BankPage) },
      { path: 'tags', title: T('Tags'), loadComponent: () => import('./pages/tags.page').then((m) => m.TagsPage) },
      { path: 'tags/nuevo/:kind', title: T('Nuevo tag'), loadComponent: () => import('./pages/tag.page').then((m) => m.TagPage) },
      { path: 'tags/:id', title: T('Tag'), loadComponent: () => import('./pages/tag.page').then((m) => m.TagPage) },
      { path: 'historico', title: T('Histórico'), loadComponent: () => import('./pages/history.page').then((m) => m.HistoryPage) },
      { path: 'datos', title: T('Importar y exportar'), loadComponent: () => import('./pages/exchange.page').then((m) => m.ExchangePage) },
      { path: 'cuentas', title: T('Cuentas'), loadComponent: () => import('./pages/wallets.page').then((m) => m.WalletsPage) },
      { path: 'cuentas/nueva', title: T('Nueva cuenta'), loadComponent: () => import('./pages/wallet.page').then((m) => m.WalletPage) },
      { path: 'cuentas/:id', title: T('Cuenta'), loadComponent: () => import('./pages/wallet.page').then((m) => m.WalletPage) },
      { path: 'recurrentes', title: T('Recurrentes'), loadComponent: () => import('./pages/rules.page').then((m) => m.RulesPage) },
      { path: 'recurrentes/nuevo', title: T('Nuevo recurrente'), loadComponent: () => import('./pages/rule.page').then((m) => m.RulePage) },
      { path: 'recurrentes/:id', title: T('Recurrente'), loadComponent: () => import('./pages/rule.page').then((m) => m.RulePage) },
      { path: 'presupuestos', title: T('Presupuestos'), loadComponent: () => import('./pages/budgets.page').then((m) => m.BudgetsPage) },
      { path: 'estadisticas', title: T('Estadísticas'), loadComponent: () => import('./pages/stats.page').then((m) => m.StatsPage) },
      { path: 'ajustes', title: T('Ajustes'), loadComponent: () => import('./pages/settings.page').then((m) => m.SettingsPage) },
      { path: 'cuenta', title: T('Mi cuenta'), loadComponent: () => import('./pages/account.page').then((m) => m.AccountPage) },
      { path: 'admin/uso', title: T('Uso'), canActivate: [adminGuard], loadComponent: () => import('./pages/usage.page').then((m) => m.UsagePage) },
      { path: 'admin', title: T('Administración'), canActivate: [adminGuard], loadComponent: () => import('./pages/admin.page').then((m) => m.AdminPage) },
    ] },
  ] },
  { path: '**', redirectTo: '' },
];
