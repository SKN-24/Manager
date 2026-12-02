
import { Injectable } from '@angular/core';

import {
  HttpClient,
  HttpHeaders
} from '@angular/common/http';

import { Observable, firstValueFrom, map } from 'rxjs';

import { auth } from './firebase';


export interface BackendHealth {
  status: string;
  message: string;
  backend?: string;
  database?: string;
}


@Injectable({
  providedIn: 'root'
})
export class ApiService {

  private readonly baseUrl = 'https://manager-1-nhyh.onrender.com';

  constructor(
    private http: HttpClient
  ) {}


  // ==========================================
  // FIREBASE AUTHENTICATION HEADERS
  // ==========================================

  private async getAuthHeaders(): Promise<HttpHeaders> {

    const currentUser = auth.currentUser;

    if (!currentUser) {
      throw new Error(
        'Please log in before accessing the backend.'
      );
    }

    const token = await currentUser.getIdToken();

    return new HttpHeaders({
      Authorization: `Bearer ${token}`
    });
  }


  // ==========================================
  // BACKEND HEALTH CHECK
  // ==========================================

  checkBackend(): Observable<BackendHealth> {

    return this.http
      .get<BackendHealth>(
        `${this.baseUrl}/api/health`
      )
      .pipe(
        map((response: BackendHealth) => ({
          status:
            response.status === 'success' &&
            response.database === 'Connected'
              ? 'Connected'
              : 'Offline',

          message: response.message,
          backend: response.backend,
          database: response.database
        }))
      );
  }


  // ==========================================
  // GET REQUEST
  // ==========================================

  async get<T>(endpoint: string): Promise<T> {

    const headers = await this.getAuthHeaders();

    return await firstValueFrom(
      this.http.get<T>(
        `${this.baseUrl}${endpoint}`,
        { headers }
      )
    );
  }


  // ==========================================
  // POST REQUEST
  // ==========================================

  async post<T>(
    endpoint: string,
    data: unknown
  ): Promise<T> {

    const headers = await this.getAuthHeaders();

    return await firstValueFrom(
      this.http.post<T>(
        `${this.baseUrl}${endpoint}`,
        data,
        { headers }
      )
    );
  }


  // ==========================================
  // PUT REQUEST
  // ==========================================

  async put<T>(
    endpoint: string,
    data: unknown
  ): Promise<T> {

    const headers = await this.getAuthHeaders();

    return await firstValueFrom(
      this.http.put<T>(
        `${this.baseUrl}${endpoint}`,
        data,
        { headers }
      )
    );
  }


  // ==========================================
  // DELETE REQUEST
  // ==========================================

  async delete<T>(endpoint: string): Promise<T> {

    const headers = await this.getAuthHeaders();

    return await firstValueFrom(
      this.http.delete<T>(
        `${this.baseUrl}${endpoint}`,
        { headers }
      )
    );
  }

}
