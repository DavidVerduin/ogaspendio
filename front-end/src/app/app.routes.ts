import { Routes } from '@angular/router';
import { DashboardComponent } from './components/dashboard/dashboard.component';
import { SpendFormComponent } from './components/spends/spend-form/spend-form.component';
import { LoginComponent } from './components/login/login.component';
import { authGuard } from './guards/auth.guard';
import { CategoryFormComponent } from './components/categories/category-form/category-form.component';
import { SpendListComponent } from './components/spends/spend-list/spend-list.component';

export const routes: Routes = [
  {path: '', redirectTo: 'dashboard', pathMatch: 'full'},
  {path: 'dashboard', component: DashboardComponent, canActivate: [authGuard]},
  {path: 'spends/list', component: SpendListComponent, canActivate: [authGuard]},
  {path: 'spends/create', component: SpendFormComponent, canActivate: [authGuard]},
  {path: 'spends/:id', component: SpendFormComponent, canActivate: [authGuard]},
  {path: 'categories/create', component: CategoryFormComponent, canActivate: [authGuard]},
  {path: 'categories/:id', component: CategoryFormComponent, canActivate: [authGuard]},
  {path: 'login', component: LoginComponent},
  {path: '**', redirectTo: 'dashboard'}
];
