import { Component, inject, OnInit, output, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { NgSelectModule } from '@ng-select/ng-select';
import { ICategory } from '../../../../interfaces/category';
import { CategoriesService } from '../../../../services/categories/categories.service';

@Component({
  selector: 'app-spend-filter-form',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    NgSelectModule
  ],
  templateUrl: './spend-filter-form.component.html',
  styleUrl: './spend-filter-form.component.scss'
})
export class SpendFilterFormComponent implements OnInit {
  public onFormChange = output<ISpendFilterForm>();

  private categoriesService = inject(CategoriesService);

  public form = new FormGroup({
    spendName: new FormControl<string | null>(null),
    day: new FormControl<number | null>(null),
    month: new FormControl<number | null>(null),
    year: new FormControl<number | null>(null),
    categoryId: new FormControl<string | null>(null),
  })

  public categories = signal<ICategory[]>([]);

  public ngOnInit(): void {
    this.categoriesService.getAll().subscribe((categories) => {
      this.categories.set(categories || []);
    });

    this.form.valueChanges.subscribe(() => {
      this.onFormChange.emit({
        spendName: this.form.value.spendName || null,
        day: this.form.value.day || null,
        month: this.form.value.month || null,
        year: this.form.value.year || null,
        categoryId: this.form.value.categoryId || null,
      });
    });
  }
}

export interface ISpendFilterForm {
  spendName: string | null;
  day: number | null;
  month: number | null;
  year: number | null;
  categoryId: string | null;
}