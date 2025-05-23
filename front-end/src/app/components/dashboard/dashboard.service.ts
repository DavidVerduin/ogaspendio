import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { forkJoin, map, Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { ISpend } from '../../interfaces/spend';
import { SpendsService } from '../../services/spends/spends.service';
import { CategoriesService } from '../../services/categories/categories.service';
import { ICategory } from '../../interfaces/category';

@Injectable({
  providedIn: 'root'
})
export class DashBoardService {
  private spendsService = inject(SpendsService);
  private categoriesService = inject(CategoriesService);

  getSpendsByCategories(): Observable<ICategoryWithSpends[]> {
    return forkJoin([
      this.spendsService.getAll(),
      this.categoriesService.getAll()
    ]).pipe(
      map(([spends, categories]) => {
        const categoryMap = categories.reduce((acc, category) => {
          acc[category.id] = { ...category, spends: [] };
          return acc;
        }, {} as { [key: string]: ICategoryWithSpends });

        spends.forEach(spend => {
          if (categoryMap[spend.categoryId]) {
            categoryMap[spend.categoryId].spends.push(spend);
          }
        });

        return Object.values(categoryMap).filter(category => category.spends.length > 0);
      })
    );
  }
}

export interface ICategoryWithSpends extends ICategory {
  spends: ISpend[];
}