import { Component, inject, signal } from '@angular/core';
import { ICategoryPost } from '../../../interfaces/category';
import { FormGroup, FormControl, Validators, ReactiveFormsModule } from '@angular/forms';
import { Router, ActivatedRoute } from '@angular/router';
import { CategoriesService } from '../../../services/categories/categories.service';
import { IconsService } from '../../../services/icons/icons.service';
import { IICon } from '../../../interfaces/icon';
import { NgSelectModule } from '@ng-select/ng-select';

@Component({
  selector: 'app-category-form',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    NgSelectModule
  ],
  templateUrl: './category-form.component.html',
  styleUrl: './category-form.component.scss'
})
export class CategoryFormComponent {
  private router = inject(Router);
  private activadeRoute = inject(ActivatedRoute);
  private categoriesService = inject(CategoriesService);
  private iconsService = inject(IconsService);

  public form = new FormGroup({
    categoryName: new FormControl<string | null>(null, [
      Validators.required
    ]),
    iconFilter: new FormControl<string | null>(null),
    iconId: new FormControl<string | null>(null, [
      Validators.required
    ]),
    color: new FormControl<string | null>(null, [
      Validators.required
    ]),
  });
  public categoryId = signal<number | null>(null);
  private icons = signal<IICon[]>([]);
  public filteredIcons = signal<IICon[]>([]);

  ngOnInit(): void {
    this.iconsService.getAll().subscribe({
      next: (icons) => {
        this.icons.set(icons);
        this.filteredIcons.set(icons);
      },
      error: (err) => console.error(err)
    });

    this.activadeRoute.params.subscribe({
      next: (params) => {
        if(params['id']) {
          this.categoryId.set(Number(params['id']));
          this.categoriesService.getById(params['id']).subscribe({
            next: (spend) => {
              this.form.patchValue({
                categoryName: spend.name,
                iconId: String(spend.icon),
                color: spend.color
              });
            },
            error: (err) => console.error(err)
          });
        }
      }
    });

    this.form.get('iconFilter')?.valueChanges.subscribe({
      next: (value) => {
        const icons = this.icons().filter(icon => icon.name.indexOf(String(value)) !== -1);
        this.filteredIcons.set(icons);
      }
    });
  }

  public submit(): void {
    if(this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const category: ICategoryPost = {
      name: this.form.value.categoryName!,
      icon: this.form.value.iconId!,
      color: this.form.value.color!,
    }

    if(this.categoryId()) {
      this.categoriesService.edit(this.activadeRoute.snapshot.params['id'], {
        ...category,
        id: this.activadeRoute.snapshot.params['id']
      }).subscribe({
        next: () => {
          this.router.navigate(['/dashboard']);
        },
        error: (err) => console.error(err)
      });
    } else {
      this.categoriesService.create(category).subscribe({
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

}
