import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '../../environments/environment';
import { forkJoin, Observable } from 'rxjs';
import { ICategory, ICategoryPost } from '../../interfaces/category';
import { SpendsService } from '../spends/spends.service';

@Injectable({
  providedIn: 'root'
})
export class CategoriesService {
  private httpClient = inject(HttpClient);
  private spendsService = inject(SpendsService);
  private API_URL: string = `${environment.API_BASE_URL}/categories`;

  public getAll(): Observable<ICategory[]> {
    return this.httpClient.get<ICategory[]>(this.API_URL);
  }

  public getById(id: string): Observable<ICategory> {
    return this.httpClient.get<ICategory>(`${this.API_URL}/${id}`);
  }

  public create(category: ICategoryPost): Observable<ICategory> {
    return this.httpClient.post<ICategory>(this.API_URL, category);
  }

  public delete(id: string): Observable<[void, void]> {
    // We need to delete all spends that belong to this category
    return forkJoin([
      this.httpClient.delete<void>(`${this.API_URL}/${id}`),
      this.spendsService.deleteByCategoryId(id)
    ]);
  }

  public edit(id: string, category: ICategory): Observable<ICategory> {
    return this.httpClient.put<ICategory>(`${this.API_URL}/${id}`, category);
  }
}
