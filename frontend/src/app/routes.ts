import { Routes } from '@angular/router';
import { adminGuard, authGuard } from './core/session';

export const routes: Routes = [
  { path: 'entrar', title: 'Entrar · Ogaspendio', loadComponent: () => import('./pages/auth.page').then((m) => m.AuthPage) },
  { path: '', canActivate: [authGuard], children: [
    { path: '', pathMatch: 'full', title: 'Ogaspendio', loadComponent: () => import('./pages/home.page').then((m) => m.HomePage) },
    { path: 'cuenta', title: 'Mi cuenta · Ogaspendio', loadComponent: () => import('./pages/account.page').then((m) => m.AccountPage) },
    { path: 'admin', title: 'Administración · Ogaspendio', canActivate: [adminGuard], loadComponent: () => import('./pages/admin.page').then((m) => m.AdminPage) },
  ] },
  { path: '**', redirectTo: '' },
];
