import { Component, inject } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { UsersService } from '../../services/users/users.service';
import { Router } from '@angular/router';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './login.component.html',
  styleUrl: './login.component.scss'
})
export class LoginComponent {
  private userService = inject(UsersService);
  private router = inject(Router);

  public form = new FormGroup({
    name: new FormControl<string | null>(null, [
      Validators.required, Validators.minLength(3), Validators.maxLength(20)
    ]),
  });

  public submit(): void {
    if(this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    // Try to login. If not registered, register the user and then go to dashboard
    this.userService.login(this.form.value.name!).subscribe({
      next: (user) => {
        if(user) {
          this.router.navigate(['/dashboard']);
        } else {
          this.userService.register(this.form.value.name!).subscribe({
            next: () => this.router.navigate(['/dashboard']),
            error: (err) => console.error(err)
          });
        }
      },
      error: (err) => console.error(err)
    });
  }
}
