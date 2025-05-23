import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '../../environments/environment';
import { map, Observable, tap } from 'rxjs';
import { IUser } from '../../interfaces/user';

@Injectable({
  providedIn: 'root'
})
export class UsersService {
  private httpClient = inject(HttpClient);
  private API_URL: string = `${environment.API_BASE_URL}/users`;

  // map allows us to transform the data emitted by an observable
  // into a different format. In this case, we are transforming the array of users
  // into a single user object if the user exists, or null if it doesn't
  // We are also storing the user id in local storage for later use in auth guard
  public login(userName: string): Observable<IUser | null> {
    return this.httpClient.get<IUser[]>(`${this.API_URL}?name=${userName}`).pipe(
      map(users => {
        if (users.length > 0) {
          const user = users[0];
          localStorage.setItem('userId', user.id.toString());
          return user;
        }
        return null;
      })
    );
  }

  // Tap allows us to perform side effects for notifications or saving data in local storage
  // without modifying the observable chain
  public register(userName: string): Observable<IUser> {
    return this.httpClient.post<IUser>(this.API_URL, { name: userName }).pipe(
      tap(user => {
        localStorage.setItem('userId', user.id.toString());
      })
    );
  }
}
