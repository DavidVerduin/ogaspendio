import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '../../environments/environment';
import { Observable } from 'rxjs';
import { IICon } from '../../interfaces/icon';

@Injectable({
  providedIn: 'root'
})
export class IconsService {
  private httpClient = inject(HttpClient);
  private API_URL: string = `${environment.API_BASE_URL}/icons`;

  public getAll(): Observable<IICon[]> {
    return this.httpClient.get<IICon[]>(this.API_URL);
  }
}
