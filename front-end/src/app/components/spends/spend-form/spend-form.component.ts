import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { SpendsService } from '../../../services/spends/spends.service';
import { ISpendPost } from '../../../interfaces/spend';
import { CategoriesService } from '../../../services/categories/categories.service';
import { ICategory } from '../../../interfaces/category';
import { NgSelectModule } from '@ng-select/ng-select';

@Component({
  selector: 'app-spend-form',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    NgSelectModule
  ],
  templateUrl: './spend-form.component.html',
  styleUrl: './spend-form.component.scss'
})
export class SpendFormComponent implements OnInit {
  private router = inject(Router);
  private activadeRoute = inject(ActivatedRoute);
  private categoriesService = inject(CategoriesService);
  private spendsService = inject(SpendsService);

  public form = new FormGroup({
    spendName: new FormControl<string | null>(null, [
      Validators.required
    ]),
    dateTime: new FormControl<any | null>(this.transformDateToString(new Date()), [
      Validators.required
    ]),
    category: new FormControl<string | null>('1', [
      Validators.required
    ]),
    amount: new FormControl<number | null>(null, [
      Validators.required
    ]),
  });
  public spendId = signal<number | null>(null);
  public categories = signal<ICategory[]>([]);
  public typeCategories = computed<string[]>(() => {
    return this.categories().map(cat => (typeof cat.id))
  });


  ngOnInit(): void {
    this.categoriesService.getAll().subscribe({
      next: (categories) => {
        this.categories.set(categories);
      },
      error: (err) => console.error(err)
    });

    this.activadeRoute.params.subscribe({
      next: (params) => {
        if(params['id']) {
          this.spendId.set(Number(params['id']));
          this.spendsService.getById(params['id']).subscribe({
            next: (spend) => {
              this.form.setValue({
                spendName: spend.name,
                dateTime: this.transformDateToString(new Date(spend.dateTime)),
                category: String(spend.categoryId ),
                amount: spend.amount
              });
            },
            error: (err) => console.error(err)
          });
        }
      }
    });
  }

  public submit(): void {
    if(this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const spend: ISpendPost = {
      name: this.form.value.spendName!,
      dateTime: this.transformDateStringToDate(this.form.value.dateTime!).getTime(),
      categoryId: this.form.value.category!,
      amount: this.form.value.amount!,
      userId: localStorage.getItem('userId')!
    }

    if(this.spendId()) {
      this.spendsService.edit(this.activadeRoute.snapshot.params['id'], {
        ...spend,
        id: this.activadeRoute.snapshot.params['id']
      }).subscribe({
        next: () => {
          this.router.navigate(['/dashboard']);
        },
        error: (err) => console.error(err)
      });
    } else {
      this.spendsService.create(spend).subscribe({
        next: () => {
          this.router.navigate(['/dashboard']);
        },
        error: (err) => console.error(err)
      });
    }

  }

  public cancel(): void {
    this.router.navigate(['/dashboard']);
  }

  private transformDateToString(date: Date): string {
    const options: Intl.DateTimeFormatOptions = {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    };
    return date.toLocaleDateString('es-ES', options).split('/').reverse().join('-');
  }

  private transformDateStringToDate(date: string): Date {
    const [year, month, day] = date.split('-').map(Number);
    return new Date(year, month - 1, day);
  }
}
