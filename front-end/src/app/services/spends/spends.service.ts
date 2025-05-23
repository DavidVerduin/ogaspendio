import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { forkJoin, map, Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { ISpend, ISpendPost } from '../../interfaces/spend';

@Injectable({
  providedIn: 'root'
})
export class SpendsService {
  private httpClient = inject(HttpClient);
  private API_URL: string = `${environment.API_BASE_URL}/spends`;

  getAll(): Observable<ISpend[]> {
    const userId = localStorage.getItem('userId');
    if (!userId) {
      throw new Error('User ID not found in local storage');
    }
    return this.httpClient.get<ISpend[]>(`${this.API_URL}?userId=${userId}`);
  }

  getById(id: string): Observable<ISpend> {
    return this.httpClient.get<ISpend>(`${this.API_URL}/${id}`);
  }

  create(spend: ISpendPost): Observable<ISpend> {
    return this.httpClient.post<ISpend>(this.API_URL, spend);
  }

  edit(id: string, spend: ISpend): Observable<ISpend> {
    return this.httpClient.put<ISpend>(`${this.API_URL}/${id}`, spend);
  }

  delete(id: string): Observable<void> {
    return this.httpClient.delete<void>(`${this.API_URL}/${id}`);
  }

  deleteByCategoryId(id: string): Observable<void> {
    return this.httpClient.delete<void>(`${this.API_URL}?categoryId=${id}`);
  }
}
