import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

export const authGuard: CanActivateFn = (route, state) => {
  const router = inject(Router);
  const userId = localStorage.getItem('userId');
  if (!userId) {
    // Redirect to the login page if the user is not authenticated
    router.navigate(['/login']);
    return false;
  } else {
    return true;
  }
};
